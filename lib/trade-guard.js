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
