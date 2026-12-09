// Guards WebDesks Trade. /trade/ itself is the lock screen and is public;
// the terminal (/trade/app/) and the admin area (/trade/admin/) are only
// served to a browser holding a live unlocked-session cookie, and the admin
// area only to the owner. Everything else gets the lock screen.
import { checkToken, PRIVATE_HEADERS } from '../../lib/trade-guard.js';

const GATED = /^\/trade\/(app|admin)(\/|$)/;

export async function onRequest(context) {
    const { request, env, next } = context;
    const url = new URL(request.url);
    const path = url.pathname;
    // Judge the path the way an asset lookup might read it: decoded, single
    // slashes, any case — so /trade/%61pp/ or /trade//APP/ can't slip past.
    let norm = path;
    try { norm = decodeURIComponent(path); } catch (e) { return new Response('Bad request', { status: 400, headers: PRIVATE_HEADERS }); }
    norm = norm.replace(/\/{2,}/g, '/').toLowerCase();
    if (norm !== path && GATED.test(norm)) return new Response('Not found', { status: 404, headers: PRIVATE_HEADERS });

    if (!GATED.test(path)) {
        const res = await next();
        return withHeaders(res);
    }
    // Folder URLs need their trailing slash so relative files resolve.
    if (/^\/trade\/(app|admin)$/.test(path)) return Response.redirect(url.origin + path + '/', 302);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: PRIVATE_HEADERS });

    const area = path.startsWith('/trade/admin') ? 'admin' : 'app';
    const s = await checkToken(request, env);
    if (!s.ok || (area === 'admin' && s.role !== 'owner')) {
        const accept = request.headers.get('Accept') || '';
        if (accept.includes('text/html')) {
            const to = new URL('/trade/', url.origin);
            to.searchParams.set('next', area);
            return new Response(null, { status: 302, headers: { Location: to.pathname + to.search, ...PRIVATE_HEADERS } });
        }
        return new Response('Locked', { status: 401, headers: PRIVATE_HEADERS });
    }
    return withHeaders(await next());
}

function withHeaders(res) {
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(PRIVATE_HEADERS)) out.headers.set(k, v);
    return out;
}
