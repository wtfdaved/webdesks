// /api/trade/mail — email sent on purpose from WebDesks Trade.
//
// POST JSON { action, ... } from the terminal or the admin area.
//   status            owner: is email set up, recent sends and failures
//   test              owner: send a test email to hello@webdesks.app
//   reply / welcome   owner: email an inbox sender (id) or an account (user)
//   recap             any signed-in account: email yourself today's recap (5 a day)
//
// Owner actions need all three: a same-site request, the HttpOnly
// unlocked-session cookie, and the owner's own Supabase session (two-step) in
// Authorization. Since Trade opened to the public, "recap" needs only a
// same-site request and the person's own Supabase session. The database
// checks the role, picks the recipient (never the client) and rate-limits;
// every send is logged.
import { readCookie, sameOrigin, config, json } from '../../../lib/trade-guard.js';
import { INBOX, sendMail, mailConfigured, mailVia, mailFrom, oneLine } from '../../../lib/mail.js';
import { verifyKey, keyFingerprint } from '../../../lib/verify.js';

async function rpc(request, env, jwt, fn, args) {
    const { url, key } = await config(request, env);
    const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args), signal: AbortSignal.timeout(6000)
    });
    const j = await res.json().catch(() => null);
    if (!res.ok) { const e = new Error((j && j.message) || 'denied'); e.status = res.status; throw e; }
    return j;
}

export async function onRequest({ request, env }) {
    if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
    if (!sameOrigin(request)) return json({ ok: false, error: 'Forbidden' }, 403);
    const token = readCookie(request);
    const auth = request.headers.get('Authorization') || '';
    const jwt = /^Bearer [\w-]+\.[\w-]+\.[\w-]*$/.test(auth) ? auth.slice(7) : '';
    if (!jwt) return json({ ok: false, error: 'locked' }, 401);
    let b;
    try { const t = await request.text(); if (t.length > 16000) return json({ ok: false, error: 'Too long' }, 413); b = JSON.parse(t); } catch (e) { return json({ ok: false, error: 'Bad request' }, 400); }
    const action = b && b.action;
    const id = Number.isSafeInteger(b.id) && b.id > 0 ? b.id : null;
    const user = typeof b.user === 'string' && /^[0-9a-f-]{36}$/.test(b.user) ? b.user : null;
    const subject = oneLine(b.subject, 180);
    const text = String(b.body == null ? '' : b.body).replace(/\r\n?/g, '\n').slice(0, 8000);

    // Owner tools still need the unlocked admin session.
    if (action !== 'recap' && !token) return json({ ok: false, error: 'locked' }, 401);
    try {
        if (action === 'status') {
            const log = await rpc(request, env, jwt, 'site_admin_mail_log', { p_token: token, p_limit: 30 });
            // Pair email verification: hand the edge-derived key to the database
            // (owner session only) when it's missing or has changed.
            let verify = { available: false, paired: false };
            const key = await verifyKey(env);
            if (key && mailConfigured(env)) {
                const trust = await rpc(request, env, jwt, 'site_admin_trust', { p_token: token }).catch(() => null);
                const fp = await keyFingerprint(key);
                if (trust && trust.paired_fp !== fp) await rpc(request, env, jwt, 'site_admin_verify_pair', { p_token: token, p_key: key }).catch(() => null);
                verify = { available: true, paired: !!trust };
            }
            return json({ ok: true, configured: mailConfigured(env), via: mailVia(env), from: mailFrom(env), inbox: INBOX, verify, ...log });
        }
        if (action === 'nudge') {
            // "Please verify your email" to up to 50 accounts.
            const users = Array.isArray(b.users) ? b.users.filter(u => typeof u === 'string' && /^[0-9a-f-]{36}$/.test(u)).slice(0, 50) : [];
            if (!users.length) return json({ ok: false, error: 'Choose some accounts.' }, 400);
            if (!mailConfigured(env)) return json({ ok: false, error: 'Email isn’t set up yet.' }, 503);
            let sent = 0, failed = 0, skipped = 0;
            for (const u of users) {
                const p = await rpc(request, env, jwt, 'site_admin_mail_prepare', { p_token: token, p_kind: 'nudge', p_inbox: null, p_user: u }).catch(() => null);
                if (!p || !p.ok) { skipped++; continue; }
                const subj = 'Please confirm your WebDesks email';
                const r = await sendMail(env, { to: p.to, replyTo: INBOX, subject: subj, text: `Hi${p.name && p.name !== p.to ? ' ' + p.name : ''},\n\nWe’re making sure every WebDesks account belongs to a real person. Please confirm your email address — it takes a few seconds:\n\n1. Open https://webdesks.app/?verify=1 and sign in.\n2. Press “Send code”, then enter the 6-digit code we email you.\n\nAccounts that aren’t confirmed may lose access to member features.\n\nThanks,\nWebDesks` });
                await rpc(request, env, jwt, 'site_admin_mail_done', { p_token: token, p_kind: 'nudge', p_to: p.to, p_subject: subj, p_ok: r.ok, p_error: r.error || null, p_inbox: null }).catch(() => null);
                if (r.ok) sent++; else failed++;
            }
            return json({ ok: true, sent, failed, skipped });
        }
        if (action === 'test' || action === 'reply' || action === 'welcome') {
            const p = await rpc(request, env, jwt, 'site_admin_mail_prepare', { p_token: token, p_kind: action, p_inbox: action === 'test' ? null : id, p_user: action === 'test' ? null : user });
            if (!p || !p.ok) return json({ ok: false, error: (p && p.error) || 'Not allowed' }, 400);
            const mail = action === 'test'
                ? { subject: 'WebDesks email test ✓', text: `This is a test from WebDesks Trade → Admin → Inbox.\n\nIf you can read this, email from the site works: new-message alerts, confirmations to senders and replies all go out through ${mailVia(env) || 'your mail service'} from ${mailFrom(env)}.\n\nSent ${new Date().toUTCString()}.` }
                : { subject, text };
            if (!mail.subject || mail.text.trim().length < 2) return json({ ok: false, error: 'Write a subject and a message.' }, 400);
            const r = mailConfigured(env) ? await sendMail(env, { to: p.to, replyTo: INBOX, subject: mail.subject, text: mail.text }) : { ok: false, error: 'email not configured' };
            await rpc(request, env, jwt, 'site_admin_mail_done', { p_token: token, p_kind: action, p_to: p.to, p_subject: mail.subject, p_ok: r.ok, p_error: r.error || null, p_inbox: action === 'test' ? null : id });
            return json(r.ok ? { ok: true, to: p.to } : { ok: false, error: r.error === 'email not configured' ? 'Email isn’t set up yet — add RESEND_API_KEY in Cloudflare.' : 'Couldn’t send: ' + r.error }, r.ok ? 200 : 502);
        }
        if (action === 'recap') {
            const p = await rpc(request, env, jwt, 'trade_open_mail_prepare', {});
            if (!p || !p.ok) return json({ ok: false, error: (p && p.error) || 'Not allowed' }, 400);
            const subj = oneLine(subject || 'Your WebDesks Trade recap', 180);
            if (text.trim().length < 2) return json({ ok: false, error: 'Nothing to send yet.' }, 400);
            const r = mailConfigured(env) ? await sendMail(env, { to: p.to, replyTo: INBOX, subject: subj, text: text + '\n\n— Sent from WebDesks Trade. Information only, not financial advice.' }) : { ok: false, error: 'email not configured' };
            await rpc(request, env, jwt, 'trade_open_mail_done', { p_subject: subj, p_ok: r.ok, p_error: r.error || null });
            return json(r.ok ? { ok: true, to: p.to } : { ok: false, error: r.error === 'email not configured' ? 'Email isn’t set up on this site yet.' : 'Couldn’t send: ' + r.error }, r.ok ? 200 : 502);
        }
        return json({ ok: false, error: 'Bad request' }, 400);
    } catch (e) {
        if (/owner only/.test(e.message)) return json({ ok: false, error: 'Only the owner can do that.' }, 403);
        if (/isn’t available/.test(e.message)) return json({ ok: false, error: 'Trade isn’t available on your account.' }, 403);
        const locked = e.status === 401 || /locked|not signed in|two-step/.test(e.message);
        return json({ ok: false, error: locked ? 'locked' : 'Something went wrong' }, locked ? 401 : 403);
    }
}
