// WebDesks Trade — edge checks shared by the Pages Functions that guard
// /trade/app/, /trade/admin/ and /api/trade/*.
//
// An unlocked session is a 256-bit random token issued by the database
// (trade_unlock / trade_set_code). The browser hands it to /api/trade/session,
// which stores it in an HttpOnly, Secure, SameSite=Strict, __Host- cookie.
// Every request for the terminal's files then re-checks that token with the
// database (trade_cookie_check), so locking, suspending or removing a member
// takes effect on their very next request.

export const COOKIE = '__Host-wdtrade';
const TOKEN = /^[0-9a-f]{64}$/;
let cfgCache = null;

// Public Supabase URL + anon key (Pages env vars, else supabase-config.js).
export async function config(request, env = {}) {
    if (cfgCache) return cfgCache;
    const key = env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY;
    if (env.SUPABASE_URL && /^https:/.test(env.SUPABASE_URL) && key) return (cfgCache = { url: env.SUPABASE_URL.replace(/\/$/, ''), key });
    const configUrl = new URL('/supabase-config.js', request.url);
    const res = env.ASSETS ? await env.ASSETS.fetch(configUrl) : await fetch(configUrl);
    const js = await res.text();
    const url = (js.match(/url:\s*['"]([^'"]+)['"]/) || [])[1];
    const anon = (js.match(/anonKey:\s*['"]([^'"]+)['"]/) || [])[1];
    if (!url || !anon || !/^https:/.test(url)) throw new Error('no supabase config');
    return (cfgCache = { url: url.replace(/\/$/, ''), key: anon });
}

export function readCookie(request) {
    const raw = request.headers.get('Cookie') || '';
    for (const part of raw.split(/;\s*/)) {
        const i = part.indexOf('=');
        if (i > 0 && part.slice(0, i) === COOKIE) {
            const v = part.slice(i + 1);
            return TOKEN.test(v) ? v : null;
        }
    }
    return null;
}

export async function rpc(request, env, fn, args) {
    const { url, key } = await config(request, env);
    const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) throw new Error(`rpc ${fn} ${res.status}`);
    return res.json();
}

// → { ok, role } for the request's cookie. Fails closed.
export async function checkToken(request, env, token = readCookie(request)) {
    if (!token) return { ok: false };
    try {
        const r = await rpc(request, env, 'trade_cookie_check', { p_token: token });
        return r && r.ok === true ? { ok: true, role: r.role === 'owner' ? 'owner' : 'member', token } : { ok: false };
    } catch (e) {
        return { ok: false, error: true };
    }
}

export const sessionCookie = token => `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800`;
export const clearCookie = () => `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;

// Headers for everything private: never cached, never indexed, never framed.
export const PRIVATE_HEADERS = {
    'Cache-Control': 'no-store, max-age=0',
    'Pragma': 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin'
};

export function json(body, status = 200, extra = {}) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...PRIVATE_HEADERS, ...extra } });
}

// Same-origin check for state-changing requests (on top of SameSite=Strict).
export function sameOrigin(request) {
    const origin = request.headers.get('Origin');
    if (!origin) return false;
    try { return new URL(origin).host === new URL(request.url).host; } catch (e) { return false; }
}

// ── Public launch helpers ────────────────────────────────────

// Same headers as PRIVATE_HEADERS minus noindex, for public market data.
export const PUBLIC_HEADERS = {
    'Cache-Control': 'no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin'
};
export function publicJson(body, status = 200, extra = {}) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...PUBLIC_HEADERS, 'X-Robots-Tag': 'noindex', ...extra } });
}

// The signed-in WebDesks account behind "Authorization: Bearer <jwt>", checked
// with Supabase Auth (cached for a minute per token). → user id or null.
const users = new Map();
export function bearer(request) {
    const a = request.headers.get('Authorization') || '';
    return /^Bearer [\w-]+\.[\w-]+\.[\w-]*$/.test(a) ? a.slice(7) : '';
}
export async function verifyUser(request, env) {
    const jwt = bearer(request);
    if (!jwt) return null;
    const hit = users.get(jwt);
    if (hit && hit.until > Date.now()) return hit.id;
    try {
        const { url, key } = await config(request, env);
        const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: 'Bearer ' + jwt }, signal: AbortSignal.timeout(5000) });
        if (!res.ok) return null;
        const u = await res.json();
        if (!u || typeof u.id !== 'string') return null;
        if (users.size > 2000) users.clear();
        users.set(jwt, { id: u.id, until: Date.now() + 60000 });
        return u.id;
    } catch (e) { return null; }
}

// Fair use: at most `max` requests per `ms` per connection (per edge isolate).
// Cheap, best-effort protection so one client can't hammer the upstreams.
const hits = new Map();
export function throttle(request, bucket, max, ms = 60000) {
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local';
    const k = bucket + ':' + ip, now = Date.now();
    let h = hits.get(k);
    if (!h || now - h.t > ms) { h = { t: now, n: 0 }; hits.set(k, h); }
    h.n++;
    if (hits.size > 5000) for (const [kk, v] of hits) if (now - v.t > ms) hits.delete(kk);
    return h.n > max ? Math.ceil((h.t + ms - now) / 1000) : 0;
}

// Shared edge cache (across isolates in a Cloudflare location): one upstream
// call serves everyone asking for the same thing within `ttl` seconds.
export async function sharedCache(request, key, ttl, produce) {
    const c = typeof caches !== 'undefined' && caches.default;
    const ck = new URL('/__trade-cache/' + encodeURIComponent(key), request.url).toString();
    if (c) {
        try { const r = await c.match(ck); if (r) return await r.json(); } catch (e) { }
    }
    const body = await produce();
    if (c && body && body.ok) {
        try { await c.put(ck, new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${Math.max(1, Math.round(ttl))}` } })); } catch (e) { }
    }
    return body;
}
