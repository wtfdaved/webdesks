// /api/inbox — the site's contact form and "request Trade access" form.
//
// POST JSON { kind: 'contact' | 'trade_access', email, name?, subject?, message?,
//             website (honeypot, must be empty), t (ms the form was open) }
//
// Every message is stored in the database (site_inbox, readable only by the
// owner in /trade/admin/ → Inbox) and, when an email service is configured,
// also sent to hello@webdesks.app with Reply-To set to the sender:
//   • RESEND_API_KEY (+ optional MAIL_FROM, a sender on a domain verified in Resend), or
//   • a Cloudflare Email Routing send_email binding named SEND_EMAIL.
// Spam protection: same-origin only, small JSON bodies, a hidden honeypot field,
// a minimum time on the form, and per-IP / per-email / daily limits in the database.
import { config } from '../../lib/trade-guard.js';
import { INBOX, sendMail, mailConfigured, ackMail } from '../../lib/mail.js';

const EMAIL = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/;
const H = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: H });
const oneLine = (v, max) => String(v == null ? '' : v).replace(/[\r\n\t\u2028\u2029]+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

async function sha256(text) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function emailText(m) {
    const lines = m.kind === 'trade_access'
        ? ['Someone asked for access to WebDesks Trade.', '', `Email: ${m.email}`, m.message ? `Note: ${m.message}` : '', '', 'Review it in /trade/admin/ → Inbox. If they have a WebDesks account you can grant access there.']
        : ['New message from the WebDesks contact form.', '', `From: ${m.name || '(no name)'} <${m.email}>`, `Topic: ${m.subject || '(none)'}`, '', m.message || ''];
    return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n');
}
function emailSubject(m) {
    return m.kind === 'trade_access' ? `Trade access request — ${m.email}` : `Contact: ${m.subject || 'message'} — ${m.name || m.email}`;
}

export async function onRequest({ request, env }) {
    if (request.method !== 'POST') return reply({ ok: false, error: 'Method not allowed' }, 405);
    // Same-origin only: browsers always send Origin on a cross-site POST.
    const origin = request.headers.get('Origin');
    let sameSite = true;
    if (origin) { try { sameSite = new URL(origin).host === new URL(request.url).host; } catch (e) { sameSite = false; } }
    if (!sameSite) return reply({ ok: false, error: 'Forbidden' }, 403);
    if (!/^application\/json/i.test(request.headers.get('Content-Type') || '')) return reply({ ok: false, error: 'Bad request' }, 415);
    const len = +(request.headers.get('Content-Length') || 0);
    if (len > 12000) return reply({ ok: false, error: 'Message too long' }, 413);
    let b;
    try { const t = await request.text(); if (t.length > 12000) return reply({ ok: false, error: 'Message too long' }, 413); b = JSON.parse(t); } catch (e) { return reply({ ok: false, error: 'Bad request' }, 400); }
    if (!b || typeof b !== 'object') return reply({ ok: false, error: 'Bad request' }, 400);

    const m = {
        kind: b.kind === 'trade_access' ? 'trade_access' : b.kind === 'contact' ? 'contact' : '',
        email: oneLine(b.email, 254).toLowerCase(),
        name: oneLine(b.name, 100),
        subject: oneLine(b.subject, 140),
        message: String(b.message == null ? '' : b.message).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 4000)
    };
    if (!m.kind) return reply({ ok: false, error: 'Bad request' }, 400);
    if (!EMAIL.test(m.email)) return reply({ ok: false, error: 'Please enter a valid email address.' }, 400);
    if (m.kind === 'contact' && m.message.length < 5) return reply({ ok: false, error: 'Please write a message.' }, 400);
    // Bots: fill the hidden field, or submit instantly. Pretend success so they learn nothing.
    if (b.website || !(+b.t >= 2500)) return reply({ ok: true });

    const ip = request.headers.get('CF-Connecting-IP') || '';
    const day = new Date().toISOString().slice(0, 10);
    const ipHash = ip ? (await sha256(`${env.INBOX_SALT || 'webdesks-inbox'}|${day}|${ip}`)).slice(0, 32) : null;

    // 1) Store (the record of truth). Signed-in senders are linked to their account.
    let stored = null, err = null;
    try {
        const cfg = await config(request, env);
        const auth = request.headers.get('Authorization');
        const res = await fetch(`${cfg.url}/rest/v1/rpc/site_inbox_submit`, {
            method: 'POST',
            headers: { apikey: cfg.key, Authorization: auth && /^Bearer [\w.-]+$/.test(auth) ? auth : `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_kind: m.kind, p_email: m.email, p_name: m.name || null, p_subject: m.subject || null, p_message: m.message || null, p_ip_hash: ipHash }),
            signal: AbortSignal.timeout(8000)
        });
        const j = await res.json().catch(() => null);
        if (res.ok && j && j.ok) stored = j; else if (res.ok && j && j.error) return reply({ ok: false, error: j.error }, 429);
        else err = 'store';
    } catch (e) { err = 'store'; }
    if (stored && stored.duplicate) return reply({ ok: true, duplicate: true });

    // 2) Email the inbox (Reply-To the sender), then record how it went.
    const sent = mailConfigured(env) ? await sendMail(env, { to: INBOX, replyTo: m.email, subject: emailSubject(m), text: emailText(m) }) : { ok: false, error: 'email not configured' };
    const emailed = sent.ok;
    const cfg = stored && stored.id ? await config(request, env).catch(() => null) : null;
    const call = (fn, args) => cfg ? fetch(`${cfg.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(5000) }).then(r => r.ok ? r.json().catch(() => null) : null).catch(() => null) : Promise.resolve(null);
    if (cfg && mailConfigured(env)) await call('site_inbox_notify_result', { p_id: stored.id, p_ok: emailed, p_error: sent.error || null });
    // 3) A short confirmation to the sender (fixed text; once per address per day).
    if (cfg && mailConfigured(env)) {
        const claim = await call('site_inbox_ack_claim', { p_id: stored.id });
        if (claim && claim.ok) {
            const a = ackMail(claim.kind);
            const r = await sendMail(env, { to: claim.email, replyTo: INBOX, subject: a.subject, text: a.text });
            await call('site_inbox_ack_result', { p_id: stored.id, p_ok: r.ok, p_error: r.error || null });
        }
    }
    if (!stored && !emailed) return reply({ ok: false, error: 'We couldn’t send that right now — please email hello@webdesks.app.' }, 502);
    return reply({ ok: true });
}
