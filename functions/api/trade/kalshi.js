// /api/trade/kalshi — Kalshi market data for one Bitcoin contract:
//   ?kind=book&ticker=…     the contract's order book (YES and NO bids)
//   ?kind=trades&ticker=…   its latest trades
//   ?kind=candles&ticker=…  1-minute history of its quotes (bid/ask/last)
//
// Only for unlocked members (cookie checked with the database). Tickers are
// limited to the Bitcoin series and only these fixed public endpoints are
// called — it is not a general proxy. Responses are trimmed and cached.
import { checkToken, json } from '../../../lib/trade-guard.js';

const BASE = 'https://api.elections.kalshi.com/trade-api/v2';
const TICKER = /^(KXBTC15M|KXBTCD|KXBTC)-[A-Z0-9.]{1,40}(-[A-Z0-9.]{1,20}){0,2}$/;
const cache = new Map();
const num = v => (v != null && v !== '' && isFinite(+v) ? +v : null);
// Kalshi prices: dollars ("0.4200") in *_dollars fields, cents in the older ones.
const usd = (o, k) => { if (!o) return null; const d = num(o[k + '_dollars']); if (d != null) return d; const c = num(o[k]); return c != null ? c / 100 : null; };

function levels(ob, side) {
    // Newer: orderbook_fp.{yes,no}_dollars = [["0.42","120.00"]]; older: orderbook.{yes,no} = [[42, 120]].
    const fp = ob && ob[side + '_dollars'];
    const raw = Array.isArray(fp) ? fp.map(([p, q]) => [num(p), num(q)]) : Array.isArray(ob && ob[side]) ? ob[side].map(([p, q]) => [num(p) / 100, num(q)]) : [];
    return raw.filter(([p, q]) => p > 0 && p < 1 && q > 0).sort((a, b) => b[0] - a[0]).slice(0, 40);
}

async function upstream(path) {
    const res = await fetch(BASE + path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw Object.assign(new Error('kalshi ' + res.status), { status: res.status });
    return res.json();
}

export async function onRequest({ request, env }) {
    if (request.method !== 'GET') return json({ ok: false }, 405);
    const s = await checkToken(request, env);
    if (!s.ok) return json({ ok: false, error: 'locked' }, 401);

    const q = new URL(request.url).searchParams;
    const kind = q.get('kind'), ticker = String(q.get('ticker') || '').toUpperCase();
    if (!['book', 'trades', 'candles'].includes(kind) || !TICKER.test(ticker)) return json({ ok: false, error: 'bad request' }, 400);
    const series = ticker.split('-')[0];
    // The candle range is part of the key, so one request can't pin another range's answer.
    const key = kind + ':' + ticker + (kind === 'candles' ? ':' + (q.get('open') | 0) + ':' + (q.get('close') | 0) : '');
    const hit = cache.get(key);
    if (hit && Date.now() < hit.until) return json(hit.body);

    try {
        let body, ttl = 2500;
        if (kind === 'book') {
            const d = await upstream(`/markets/${encodeURIComponent(ticker)}/orderbook?depth=40`);
            const ob = d.orderbook_fp || d.orderbook || {};
            body = { ok: true, ticker, at: Date.now(), yes: levels(ob, 'yes'), no: levels(ob, 'no') };
        } else if (kind === 'trades') {
            const d = await upstream(`/markets/trades?ticker=${encodeURIComponent(ticker)}&limit=100`);
            const trades = (Array.isArray(d.trades) ? d.trades : []).map(t => ({
                t: Date.parse(t.created_time) || null,
                yes: usd(t, 'yes_price'),
                count: num(t.count_fp != null ? t.count_fp : t.count),
                side: t.taker_side === 'no' ? 'no' : 'yes'
            })).filter(t => t.t && t.yes > 0 && t.count > 0);
            body = { ok: true, ticker, at: Date.now(), trades };
            ttl = 3000;
        } else {
            // History of the contract's own window (15-minute contracts) or the last 3 hours.
            const end = Math.floor(Date.now() / 1000);
            let start = end - 3 * 3600;
            const close = num(q.get('close')), open = num(q.get('open'));
            if (open && close && close > open && close - open <= 6 * 3600) start = Math.floor(open);
            const stop = close ? Math.min(end, Math.floor(close) + 60) : end;
            const d = await upstream(`/series/${series}/markets/${encodeURIComponent(ticker)}/candlesticks?start_ts=${start}&end_ts=${stop}&period_interval=1`);
            const candles = (Array.isArray(d.candlesticks) ? d.candlesticks : []).map(c => ({
                t: num(c.end_period_ts),
                bid: usd(c.yes_bid, 'close'), ask: usd(c.yes_ask, 'close'), last: usd(c.price, 'close'),
                vol: num(c.volume_fp != null ? c.volume_fp : c.volume), oi: num(c.open_interest_fp != null ? c.open_interest_fp : c.open_interest)
            })).filter(c => c.t);
            body = { ok: true, ticker, at: Date.now(), candles };
            // A finished market never changes: keep it for hours.
            ttl = close && close < end - 120 ? 6 * 3600e3 : 20000;
        }
        if (cache.size > 300) cache.clear();
        cache.set(key, { until: Date.now() + ttl, body });
        return json(body);
    } catch (e) {
        return json({ ok: false, error: 'kalshi unavailable' }, e.status === 404 ? 404 : 502);
    }
}
