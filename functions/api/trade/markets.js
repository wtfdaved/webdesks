// /api/trade/markets — the live 15-minute Bitcoin event contracts (the
// "Bitcoin up or down in 15 minutes" markets Robinhood offers through its
// prediction-markets hub, listed on Kalshi as series KXBTC15M).
//
// Public since Trade opened to everyone (the contracts list is one of the
// basic panels guests see). It fetches one fixed public endpoint — it is not
// a general proxy — and returns a trimmed copy with prices in dollars.
// Fair use: answers are shared through the edge cache, and each connection
// gets at most 120 requests a minute.
import { publicJson as json, throttle, sharedCache } from '../../../lib/trade-guard.js';

const API = 'https://api.elections.kalshi.com/trade-api/v2/markets';
const SERIES = { btc15: 'KXBTC15M', btch: 'KXBTCD' };
const cache = new Map();

const dollars = (m, k) => {
    const d = m[k + '_dollars'];
    if (d != null && d !== '' && isFinite(+d)) return +d;
    const c = m[k];
    return c != null && isFinite(+c) ? +c / 100 : null;
};
const num = v => (v != null && v !== '' && isFinite(+v) ? +v : null);

function trim(m) {
    return {
        ticker: String(m.ticker || '').slice(0, 64),
        event: String(m.event_ticker || '').slice(0, 64),
        title: String(m.title || '').slice(0, 200),
        subtitle: String(m.yes_sub_title || m.subtitle || '').slice(0, 200),
        status: String(m.status || '').slice(0, 20),
        open_time: m.open_time || null,
        close_time: m.close_time || null,
        strike_type: String(m.strike_type || '').slice(0, 30),
        floor_strike: num(m.floor_strike),
        cap_strike: num(m.cap_strike),
        yes_bid: dollars(m, 'yes_bid'), yes_ask: dollars(m, 'yes_ask'),
        no_bid: dollars(m, 'no_bid'), no_ask: dollars(m, 'no_ask'),
        last: dollars(m, 'last_price'),
        volume: num(m.volume_fp != null ? m.volume_fp : m.volume),
        open_interest: num(m.open_interest_fp != null ? m.open_interest_fp : m.open_interest),
        result: String(m.result || '').slice(0, 10),
        expiration_value: num(m.expiration_value)
    };
}

export async function onRequest({ request }) {
    if (request.method !== 'GET') return json({ ok: false }, 405);
    const wait = throttle(request, 'markets', 120);
    if (wait) return json({ ok: false, error: 'Too many requests — slow down a little.' }, 429, { 'Retry-After': String(wait) });

    const q = new URL(request.url).searchParams;
    const series = SERIES[q.get('series')] || SERIES.btc15;
    const status = q.get('status') === 'settled' ? 'settled' : 'open';
    const key = series + ':' + status;
    const hit = cache.get(key);
    const ttl = status === 'open' ? 3000 : 60000;
    if (hit && Date.now() - hit.t < ttl) return json(hit.body);

    const body = await sharedCache(request, 'markets:' + key, ttl / 1000, async () => {
        try {
            const u = new URL(API);
            u.searchParams.set('series_ticker', series);
            u.searchParams.set('status', status);
            u.searchParams.set('limit', status === 'open' ? (series === SERIES.btch ? '200' : '60') : '40');
            const res = await fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
            if (!res.ok) return { ok: false, error: 'markets ' + res.status };
            const data = await res.json();
            const markets = (Array.isArray(data.markets) ? data.markets : []).map(trim);
            return { ok: true, series, status, at: Date.now(), markets };
        } catch (e) {
            return { ok: false, error: 'markets unavailable' };
        }
    });
    if (!body.ok) return json(body, 502);
    cache.set(key, { t: Date.now(), body });
    return json(body);
}
