// Guards WebDesks Trade.
//
// Since the public launch, the terminal (/trade/app/) and the landing page
// (/trade/) are open to everyone: guests get the basic panels and signed-in
// accounts get the member tools (enforced by the database and the account
// check in /api/trade/kalshi and /api/trade/mail, not here).
//
// Only the owner's admin area (/trade/admin/) is still gated: it is served
// only to a browser holding a live unlocked owner session cookie (two-step +
// access code, set from /trade/unlock/). Everything else under /trade/ gets
// the public headers below.
import { checkToken, PRIVATE_HEADERS } from '../../lib/trade-guard.js';

const GATED = /^\/trade\/admin(\/|$)/;
const PRIVATE = /^\/trade\/(admin|unlock)(\/|$)/;

// Strict policy for every Trade page: scripts from this site only
// (supabase-js is self-hosted in /trade/vendor/), data only from Supabase and
// the public Coinbase / Kraken feeds, never framed.
const CSP = "default-src 'self'; script-src 'self'; connect-src 'self' https://aggqjzjmiyrbrnuenhvu.supabase.co wss://aggqjzjmiyrbrnuenhvu.supabase.co https://api.exchange.coinbase.com wss://ws-feed.exchange.coinbase.com https://api.kraken.com wss://ws.kraken.com; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PUBLIC = {
    'Cache-Control': 'no-cache',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': CSP
};

export async function onRequest(context) {
    const { request, env, next } = context;
    const url = new URL(request.url);
    const path = url.pathname;
    // Judge the path the way an asset lookup might read it: decoded, single
    // slashes, any case — so /trade/%61dmin/ or /trade//ADMIN/ can't slip past.
    let norm = path;
    try { norm = decodeURIComponent(path); } catch (e) { return new Response('Bad request', { status: 400, headers: PRIVATE_HEADERS }); }
    norm = norm.replace(/\/{2,}/g, '/').toLowerCase();
    if (norm !== path && GATED.test(norm)) return new Response('Not found', { status: 404, headers: PRIVATE_HEADERS });

    // Old private links: the lock screen used to live at /trade/?next=…
    if ((path === '/trade/' || path === '/trade') && url.searchParams.get('next') === 'admin') {
        return Response.redirect(url.origin + '/trade/unlock/' + url.search, 302);
    }

    if (!GATED.test(path)) {
        const res = await next();
        return withHeaders(res, PRIVATE.test(path) ? { ...PRIVATE_HEADERS, 'Content-Security-Policy': CSP } : PUBLIC);
    }
    // Folder URLs need their trailing slash so relative files resolve.
    if (path === '/trade/admin') return Response.redirect(url.origin + path + '/', 302);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: PRIVATE_HEADERS });

    const s = await checkToken(request, env);
    if (!s.ok || s.role !== 'owner') {
        const accept = request.headers.get('Accept') || '';
        if (accept.includes('text/html')) {
            return new Response(null, { status: 302, headers: { Location: '/trade/unlock/?next=admin', ...PRIVATE_HEADERS } });
        }
        return new Response('Locked', { status: 401, headers: PRIVATE_HEADERS });
    }
    return withHeaders(await next(), { ...PRIVATE_HEADERS, 'Content-Security-Policy': CSP });
}

function withHeaders(res, headers) {
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    return out;
}
