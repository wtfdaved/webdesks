// /api/trade/session — turns an unlocked-session token into the HttpOnly
// cookie that lets the browser load /trade/app/ and /trade/admin/.
//   POST   {token}  → verifies it with the database, sets the cookie
//   DELETE          → locks: revokes the session and clears the cookie
//   GET             → { ok, role } for the current cookie
import { checkToken, readCookie, rpc, sessionCookie, clearCookie, json, sameOrigin } from '../../../lib/trade-guard.js';

export async function onRequest({ request, env }) {
    if (request.method === 'GET') {
        const s = await checkToken(request, env);
        return json({ ok: s.ok, role: s.ok ? s.role : undefined });
    }
    if (!sameOrigin(request)) return json({ ok: false, error: 'bad origin' }, 403);

    if (request.method === 'POST') {
        let body = null;
        try { body = await request.json(); } catch (e) { }
        const token = body && typeof body.token === 'string' ? body.token : '';
        const s = await checkToken(request, env, /^[0-9a-f]{64}$/.test(token) ? token : null);
        if (!s.ok) return json({ ok: false, error: s.error ? 'Couldn’t reach the database.' : 'Session not valid.' }, s.error ? 503 : 401, { 'Set-Cookie': clearCookie() });
        return json({ ok: true, role: s.role }, 200, { 'Set-Cookie': sessionCookie(token) });
    }
    if (request.method === 'DELETE') {
        const token = readCookie(request);
        if (token) { try { await rpc(request, env, 'trade_lock', { p_token: token }); } catch (e) { } }
        return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
    }
    return json({ ok: false }, 405);
}
