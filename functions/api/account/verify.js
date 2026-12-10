// /api/account/verify — prove you own your account's email address.
//   POST { action: 'send' }                 → emails a 6-digit code, returns a ticket
//   POST { action: 'check', ticket, code }  → if the code is right, marks you verified
// Needs your own signed-in session (Authorization). The code is never stored
// anywhere readable: the ticket carries an HMAC of it, made with a key only the
// edge and the database know. Five guesses per code; one code a minute, five a day.
import { config, sameOrigin, json } from '../../../lib/trade-guard.js';
import { sendMail, mailConfigured } from '../../../lib/mail.js';
import { verifyKey, sign, same } from '../../../lib/verify.js';

async function call(cfg, jwt, path, body) {
    const res = await fetch(cfg.url + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { apikey: cfg.key, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(6000)
    });
    const j = await res.json().catch(() => null);
    if (!res.ok) { const e = new Error('denied'); e.status = res.status; throw e; }
    return j;
}
const mask = e => e.replace(/^(.)(.*)(.@)/, (m, a, b, c) => a + '•'.repeat(Math.min(6, b.length)) + c);

export async function onRequest({ request, env }) {
    if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
    if (!sameOrigin(request)) return json({ ok: false, error: 'Forbidden' }, 403);
    const auth = request.headers.get('Authorization') || '';
    const jwt = /^Bearer [\w-]+\.[\w-]+\.[\w-]*$/.test(auth) ? auth.slice(7) : '';
    if (!jwt) return json({ ok: false, error: 'Sign in first.' }, 401);
    const key = await verifyKey(env);
    if (!key || !mailConfigured(env)) return json({ ok: false, error: 'Email verification isn’t available right now.' }, 503);
    let b; try { const t = await request.text(); if (t.length > 2000) throw 0; b = JSON.parse(t); } catch (e) { return json({ ok: false, error: 'Bad request' }, 400); }

    try {
        const cfg = await config(request, env);
        const me = await call(cfg, jwt, '/auth/v1/user');
        const uid = me && me.id, email = me && String(me.email || '').toLowerCase();
        if (!uid || !email) return json({ ok: false, error: 'Sign in first.' }, 401);

        if (b.action === 'send') {
            const ok = await call(cfg, jwt, '/rest/v1/rpc/site_verify_send_ok', {});
            if (!ok || !ok.ok) return json({ ok: false, verified: !!(ok && ok.verified), error: (ok && ok.error) || 'Not now' }, 429);
            const n = new Uint32Array(1); crypto.getRandomValues(n);
            const code = String(n[0] % 1000000).padStart(6, '0');
            const exp = Math.floor(Date.now() / 1000) + 15 * 60;
            const ticket = `${uid}.${exp}.${await sign(key, `code|${uid}|${email}|${exp}|${code}`)}`;
            const r = await sendMail(env, {
                to: email, subject: `${code.slice(0, 3)} ${code.slice(3)} is your WebDesks code`,
                text: `Hi,\n\nYour WebDesks verification code is:\n\n    ${code.slice(0, 3)} ${code.slice(3)}\n\nEnter it on webdesks.app within 15 minutes to confirm this email address belongs to you.\n\nIf you didn’t ask for this, you can ignore this email — nothing changes.\n\n— WebDesks`
            });
            if (!r.ok) return json({ ok: false, error: 'Couldn’t send the email — try again in a minute.' }, 502);
            return json({ ok: true, ticket, to: mask(email) });
        }
        if (b.action === 'check') {
            const code = String(b.code || '').replace(/\D/g, '');
            const parts = String(b.ticket || '').split('.');
            if (code.length !== 6 || parts.length !== 3 || parts[0] !== uid || !/^\d+$/.test(parts[1]) || !/^[0-9a-f]{64}$/.test(parts[2])) return json({ ok: false, error: 'Enter the 6-digit code from the email.' }, 400);
            if (+parts[1] < Date.now() / 1000) return json({ ok: false, error: 'That code has expired — send a new one.' }, 400);
            const att = await call(cfg, jwt, '/rest/v1/rpc/site_verify_attempt', {});
            if (!att || !att.ok) return json({ ok: false, error: (att && att.error) || 'Send a new code.' }, 429);
            const want = await sign(key, `code|${uid}|${email}|${parts[1]}|${code}`);
            if (!same(want, parts[2])) return json({ ok: false, error: 'That code isn’t right — check the email and try again.' }, 400);
            const ts = Math.floor(Date.now() / 1000);
            const r = await call(cfg, jwt, '/rest/v1/rpc/site_verify_mark', { p_ts: ts, p_proof: await sign(key, `mark|${uid}|${email}|${ts}`) });
            if (!r || !r.ok) return json({ ok: false, error: (r && r.error) || 'Not accepted.' }, 400);
            return json({ ok: true });
        }
        return json({ ok: false, error: 'Bad request' }, 400);
    } catch (e) {
        return json({ ok: false, error: e.status === 401 ? 'Sign in first.' : 'Something went wrong' }, e.status === 401 ? 401 : 502);
    }
}
