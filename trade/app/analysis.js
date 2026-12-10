// ═══════════════════════════════════════════════════════════════
// WebDesks Trade — analysis engine (no DOM, no network; unit-tested).
//
//   • indicators: EMA, SMA, RSI, MACD, Bollinger, VWAP, ATR
//   • volatility: EWMA per-minute realised volatility from 1-minute closes
//   • window probability: P(BTC settles at or above K when the 15-minute
//     window closes), lognormal with an optional signal drift, and the
//     settlement's 60-second averaging (CF Benchmarks BRTI) taken into account
//   • empirical cross-check from the last few hours' own price moves
//   • signals → a composite score, and contract evaluation (edge, EV after
//     fees, Kelly) → a recommendation
// ═══════════════════════════════════════════════════════════════
(function (root) {
    const TA = {};

    // ── Basics ─────────────────────────────────────────────────
    TA.sum = a => a.reduce((s, v) => s + v, 0);
    TA.mean = a => (a.length ? TA.sum(a) / a.length : NaN);
    TA.std = a => { if (a.length < 2) return 0; const m = TA.mean(a); return Math.sqrt(TA.sum(a.map(v => (v - m) ** 2)) / (a.length - 1)); };
    TA.clamp = (v, a, b) => Math.min(b, Math.max(a, v));

    // Standard normal CDF (Abramowitz–Stegun 7.1.26 on erf, |error| < 1.5e-7).
    TA.normCdf = x => {
        const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
        const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
        return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
    };

    // ── Indicators (arrays aligned with input; NaN until warmed up) ─
    TA.sma = (a, n) => a.map((_, i) => (i < n - 1 ? NaN : TA.mean(a.slice(i - n + 1, i + 1))));
    TA.ema = (a, n) => {
        const k = 2 / (n + 1), out = new Array(a.length).fill(NaN);
        let prev = NaN;
        for (let i = 0; i < a.length; i++) {
            if (i === n - 1) prev = TA.mean(a.slice(0, n));
            else if (i >= n) prev = a[i] * k + prev * (1 - k);
            out[i] = prev;
        }
        return out;
    };
    // Wilder's RSI.
    TA.rsi = (a, n = 14) => {
        const out = new Array(a.length).fill(NaN);
        if (a.length <= n) return out;
        let g = 0, l = 0;
        for (let i = 1; i <= n; i++) { const d = a[i] - a[i - 1]; if (d > 0) g += d; else l -= d; }
        g /= n; l /= n;
        out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
        for (let i = n + 1; i < a.length; i++) {
            const d = a[i] - a[i - 1];
            g = (g * (n - 1) + Math.max(d, 0)) / n;
            l = (l * (n - 1) + Math.max(-d, 0)) / n;
            out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
        }
        return out;
    };
    TA.macd = (a, f = 12, s = 26, sig = 9) => {
        const ef = TA.ema(a, f), es = TA.ema(a, s);
        const line = a.map((_, i) => ef[i] - es[i]);
        const first = line.findIndex(v => !isNaN(v));
        const sl = first < 0 ? line.map(() => NaN) : new Array(first).fill(NaN).concat(TA.ema(line.slice(first), sig));
        return { line, signal: sl, hist: line.map((v, i) => v - sl[i]) };
    };
    TA.bollinger = (a, n = 20, k = 2) => {
        const mid = TA.sma(a, n);
        const sd = a.map((_, i) => (i < n - 1 ? NaN : Math.sqrt(TA.mean(a.slice(i - n + 1, i + 1).map(v => (v - mid[i]) ** 2)))));
        return { mid, upper: mid.map((m, i) => m + k * sd[i]), lower: mid.map((m, i) => m - k * sd[i]) };
    };
    // Candles: {t, o, h, l, c, v}. VWAP anchored at the first candle given.
    TA.vwap = candles => { let pv = 0, vv = 0; return candles.map(c => { const tp = (c.h + c.l + c.c) / 3; pv += tp * c.v; vv += c.v; return vv ? pv / vv : tp; }); };
    TA.atr = (candles, n = 14) => {
        const tr = candles.map((c, i) => (i === 0 ? c.h - c.l : Math.max(c.h - c.l, Math.abs(c.h - candles[i - 1].c), Math.abs(c.l - candles[i - 1].c))));
        const out = new Array(candles.length).fill(NaN);
        if (candles.length < n) return out;
        let a = TA.mean(tr.slice(0, n)); out[n - 1] = a;
        for (let i = n; i < tr.length; i++) { a = (a * (n - 1) + tr[i]) / n; out[i] = a; }
        return out;
    };
    // Aggregate candles into larger buckets (e.g. 1m → 5m). Bucket start = floor(t / sec).
    TA.resample = (candles, sec) => {
        const out = [];
        for (const c of candles) {
            const b = Math.floor(c.t / sec) * sec, last = out[out.length - 1];
            if (last && last.t === b) { last.h = Math.max(last.h, c.h); last.l = Math.min(last.l, c.l); last.c = c.c; last.v += c.v; }
            else out.push({ t: b, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v });
        }
        return out;
    };

    // ── Volatility ─────────────────────────────────────────────
    TA.logReturns = closes => { const r = []; for (let i = 1; i < closes.length; i++) if (closes[i] > 0 && closes[i - 1] > 0) r.push(Math.log(closes[i] / closes[i - 1])); return r; };
    // EWMA (RiskMetrics) volatility of 1-minute log returns → σ per minute.
    TA.ewmaVol = (closes, lambda = 0.97) => {
        const r = TA.logReturns(closes);
        if (r.length < 5) return NaN;
        let v = TA.mean(r.slice(0, Math.min(20, r.length)).map(x => x * x));
        for (const x of r) v = lambda * v + (1 - lambda) * x * x;
        return Math.sqrt(v);
    };

    // ── Window probability ─────────────────────────────────────
    // Settlement is the average price over the window's final 60 seconds,
    // which shrinks the variance of the last minute to a third. With τ
    // minutes left: effective variance = σ²(τ − 2/3) for τ ≥ 1, σ²τ³/3 inside
    // the averaging minute.
    TA.effVar = (sigma, minutes) => {
        const t = Math.max(0, minutes);
        return sigma * sigma * (t >= 1 ? t - 2 / 3 : (t * t * t) / 3);
    };
    // P(settle ≥ K). drift = expected log-return per minute (from signals).
    TA.probAbove = (S, K, minutes, sigma, drift = 0) => {
        if (!(S > 0) || !(K > 0)) return NaN;
        const v = TA.effVar(sigma, minutes);
        const mu = drift * Math.max(0, minutes);
        if (!(v > 0)) return S + S * mu >= K ? 1 : 0;
        return TA.normCdf((Math.log(S / K) + mu - v / 2) / Math.sqrt(v));
    };
    // Price that has probability p of being exceeded (for ranges).
    TA.quantile = (S, minutes, sigma, z) => S * Math.exp(z * Math.sqrt(Math.max(TA.effVar(sigma, minutes), 0)));
    // Empirical: of every past stretch of `minutes` minutes in these 1-minute
    // closes, how often did price rise by at least ln(K/S)?
    TA.empiricalAbove = (closes, S, K, minutes) => {
        const m = Math.max(1, Math.round(minutes));
        const need = Math.log(K / S);
        let n = 0, hit = 0;
        for (let i = 0; i + m < closes.length; i++) { n++; if (Math.log(closes[i + m] / closes[i]) >= need) hit++; }
        return n >= 30 ? { p: (hit + 0.5) / (n + 1), n } : { p: NaN, n };
    };

    // ── Window timing (quarter hours, aligned in UTC = aligned in ET) ─
    TA.windowOf = (ms, minutes = 15) => {
        const len = minutes * 60000, start = Math.floor(ms / len) * len;
        return { start, end: start + len, left: (start + len - ms) / 60000, elapsed: (ms - start) / 60000 };
    };

    // ── Signals ────────────────────────────────────────────────
    // ctx: { closes1m, candles1m, price, windowOpen, book:{bids,asks}, flow:{buy,sell}, sigma }
    // Each signal scores −1 (bearish) … +1 (bullish) with a weight and a note.
    TA.signals = ctx => {
        const out = [];
        const c = ctx.closes1m || [];
        const last = arr => { for (let i = arr.length - 1; i >= 0; i--) if (!isNaN(arr[i])) return arr[i]; return NaN; };
        if (c.length >= 30) {
            const e9 = last(TA.ema(c, 9)), e21 = last(TA.ema(c, 21));
            const gap = (e9 - e21) / ctx.price;
            const sc = TA.clamp(gap / (2 * (ctx.sigma || 0.0008)), -1, 1);
            out.push({ key: 'trend', name: 'Trend (EMA 9/21, 1m)', score: sc, weight: 0.22, value: (gap * 1e4).toFixed(1) + ' bp', note: sc > 0.15 ? 'Fast average above slow — uptrend' : sc < -0.15 ? 'Fast average below slow — downtrend' : 'Averages flat — no clear trend' });
            const r = last(TA.rsi(c, 14));
            // Momentum in the middle, mean reversion at the extremes.
            const rs = r > 75 ? -(r - 75) / 25 : r < 25 ? (25 - r) / 25 : (r - 50) / 50;
            out.push({ key: 'rsi', name: 'RSI 14 (1m)', score: TA.clamp(rs, -1, 1), weight: 0.12, value: r.toFixed(0), note: r > 75 ? 'Overbought — pullback risk' : r < 25 ? 'Oversold — bounce risk' : r >= 55 ? 'Bullish momentum' : r <= 45 ? 'Bearish momentum' : 'Neutral' });
            const m = TA.macd(c);
            const h = last(m.hist), hp = m.hist[m.hist.length - 2];
            const ms = TA.clamp(h / (ctx.price * (ctx.sigma || 0.0008) * 0.5), -1, 1);
            out.push({ key: 'macd', name: 'MACD histogram (1m)', score: ms, weight: 0.14, value: h.toFixed(1), note: (h > 0 ? 'Positive' : 'Negative') + (h > hp ? ', rising' : ', falling') });
        }
        if (c.length >= 6) {
            const r5 = Math.log(ctx.price / c[c.length - 6]);
            const sc = TA.clamp(r5 / (2.2 * (ctx.sigma || 0.0008)), -1, 1);
            out.push({ key: 'mom', name: '5-minute momentum', score: sc, weight: 0.14, value: (r5 * 100).toFixed(3) + '%', note: sc > 0.2 ? 'Buyers pushing' : sc < -0.2 ? 'Sellers pushing' : 'Quiet' });
        }
        if (ctx.book && ctx.book.bids && ctx.book.bids.length && ctx.book.asks.length) {
            const im = TA.bookImbalance(ctx.book, ctx.price, 0.001);
            out.push({ key: 'book', name: 'Order book (±0.1%)', score: TA.clamp(im * 1.6, -1, 1), weight: 0.16, value: (im * 100).toFixed(0) + '%', note: im > 0.12 ? 'More bids than asks near price' : im < -0.12 ? 'More asks than bids near price' : 'Balanced' });
        }
        if (ctx.flow && ctx.flow.buy + ctx.flow.sell > 0) {
            const f = (ctx.flow.buy - ctx.flow.sell) / (ctx.flow.buy + ctx.flow.sell);
            out.push({ key: 'flow', name: 'Trade flow (last 2 min)', score: TA.clamp(f * 1.4, -1, 1), weight: 0.14, value: (f * 100).toFixed(0) + '%', note: f > 0.1 ? 'Aggressive buying' : f < -0.1 ? 'Aggressive selling' : 'Two-way' });
        }
        if (ctx.candles1m && ctx.candles1m.length > 20) {
            const vw = TA.vwap(ctx.candles1m.slice(-60));
            const d = (ctx.price - vw[vw.length - 1]) / ctx.price;
            const sc = TA.clamp(d / (3 * (ctx.sigma || 0.0008)), -1, 1);
            out.push({ key: 'vwap', name: 'Price vs 1-hour VWAP', score: sc, weight: 0.08, value: (d * 1e4).toFixed(1) + ' bp', note: d > 0 ? 'Above VWAP' : 'Below VWAP' });
        }
        return out;
    };
    // (bid size − ask size) / total within ±band of price.
    TA.bookImbalance = (book, price, band = 0.001) => {
        const lo = price * (1 - band), hi = price * (1 + band);
        const b = TA.sum(book.bids.filter(x => x[0] >= lo).map(x => x[1]));
        const a = TA.sum(book.asks.filter(x => x[0] <= hi).map(x => x[1]));
        return a + b > 0 ? (b - a) / (a + b) : 0;
    };
    // Weighted composite in −1 … +1.
    TA.composite = sigs => { const w = TA.sum(sigs.map(s => s.weight)); return w ? TA.sum(sigs.map(s => s.score * s.weight)) / w : 0; };
    // Signals tilt the model only slightly: at most ±0.12σ of drift per minute.
    TA.driftFrom = (score, sigma) => TA.clamp(score, -1, 1) * 0.12 * (sigma || 0);

    // ── Contracts ──────────────────────────────────────────────
    // Exchange trading fee for event contracts: ceil(0.07 × C × P × (1 − P)) to the cent.
    TA.exchangeFee = (price, contracts = 1) => Math.ceil(0.07 * contracts * price * (1 - price) * 100 - 1e-9) / 100;
    // Evaluate buying one contract at `price` that pays $1 with probability q.
    // brokerFee = per-contract commission on top of the exchange fee.
    TA.evaluate = (q, price, brokerFee = 0.01) => {
        if (!(price > 0 && price < 1) || isNaN(q)) return null;
        const fee = TA.exchangeFee(price, 100) / 100 + brokerFee;
        const cost = price + fee;
        const ev = q - cost;
        const kelly = cost < 1 ? (q - cost) / (1 - cost) : 0;
        return { q, price, fee, cost, edge: q - price, ev, roi: ev / cost, kelly: Math.max(0, kelly), breakeven: cost };
    };
    // markets: [{ticker, title, strike, side info...}], model(strike) → P(above)
    // → best candidate plus all evaluated rows.
    TA.rankContracts = (markets, probAboveFn, opts = {}) => {
        const minEdge = opts.minEdge != null ? opts.minEdge : 0.04;
        const rows = [];
        for (const m of markets) {
            const pUp = probAboveFn(m);
            if (isNaN(pUp)) continue;
            const yes = m.yes_ask > 0 && m.yes_ask < 1 ? TA.evaluate(pUp, m.yes_ask, opts.brokerFee) : null;
            const noAsk = m.no_ask > 0 && m.no_ask < 1 ? m.no_ask : (m.yes_bid > 0 && m.yes_bid < 1 ? 1 - m.yes_bid : null);
            const no = noAsk ? TA.evaluate(1 - pUp, noAsk, opts.brokerFee) : null;
            rows.push({ m, pUp, yes, no });
        }
        let best = null;
        for (const r of rows) for (const side of ['yes', 'no']) {
            const e = r[side];
            if (e && e.edge >= minEdge && e.ev > 0 && (!best || e.ev > best.e.ev)) best = { r, side, e };
        }
        return { rows, best };
    };

    // ── Spot plan (for buying/selling BTC itself) ──────────────
    // ATR-based stop and target sized to the 15-minute horizon.
    TA.spotPlan = (price, score, atr1m, minutes = 15) => {
        const unit = (atr1m || price * 0.0008) * Math.sqrt(Math.max(minutes, 1));
        const dir = score > 0.18 ? 'long' : score < -0.18 ? 'short' : 'flat';
        if (dir === 'flat') return { dir, entry: price };
        const s = dir === 'long' ? 1 : -1;
        return { dir, entry: price, stop: price - s * unit * 0.8, target: price + s * unit * 1.4, rr: 1.4 / 0.8 };
    };
    // Position size from risk: units = (bankroll × risk%) / |entry − stop|.
    TA.size = (bankroll, riskPct, entry, stop) => {
        const per = Math.abs(entry - stop);
        if (!(per > 0) || !(bankroll > 0)) return { units: 0, notional: 0, risk: 0 };
        const risk = bankroll * riskPct / 100;
        const units = risk / per;
        return { units, notional: units * entry, risk };
    };

    // History of finished windows from 1m candles: [{start, open, close, up}]
    TA.windowHistory = (candles1m, minutes = 15) => {
        const len = minutes * 60, by = new Map();
        for (const c of candles1m) {
            const b = Math.floor(c.t / len) * len;
            const w = by.get(b);
            if (!w) by.set(b, { start: b, open: c.o, close: c.c, high: c.h, low: c.l, n: 1 });
            else { w.close = c.c; w.high = Math.max(w.high, c.h); w.low = Math.min(w.low, c.l); w.n++; }
        }
        return [...by.values()].filter(w => w.n >= minutes - 1).map(w => ({ ...w, up: w.close >= w.open, move: (w.close - w.open) / w.open }));
    };

    // ── Multi-timeframe trend ──────────────────────────────────
    // One timeframe's trend in −1 … +1 from EMA 9/21 spread (in ATRs), price
    // vs EMA 21, the EMA 21 slope and RSI.
    TA.trendScore = candles => {
        if (!candles || candles.length < 30) return null;
        const c = candles.map(x => x.c), n = c.length;
        const e9 = TA.ema(c, 9), e21 = TA.ema(c, 21), r = TA.rsi(c, 14), a = TA.atr(candles, 14);
        const atr = a[n - 1] > 0 ? a[n - 1] : Math.abs(c[n - 1]) * 0.001;
        const spread = TA.clamp((e9[n - 1] - e21[n - 1]) / atr, -1.5, 1.5) / 1.5;
        const side = TA.clamp((c[n - 1] - e21[n - 1]) / atr, -1, 1);
        const slope = TA.clamp((e21[n - 1] - e21[n - 4]) / atr, -1, 1);
        const rs = TA.clamp((r[n - 1] - 50) / 25, -1, 1);
        const score = TA.clamp(spread * 0.35 + side * 0.25 + slope * 0.2 + rs * 0.2, -1, 1);
        return { score, rsi: r[n - 1], dir: score > 0.15 ? 'up' : score < -0.15 ? 'down' : 'flat' };
    };
    // → { rows:[{label, ...trendScore}], score, agree } where agree counts frames on the majority side.
    TA.confluence = frames => {
        const rows = frames.map(f => ({ label: f.label, ...(TA.trendScore(f.candles) || { score: NaN, rsi: NaN, dir: 'n/a' }) })).filter(r => r.dir !== 'n/a');
        if (!rows.length) return { rows, score: 0, agree: 0, side: 'flat' };
        const up = rows.filter(r => r.dir === 'up').length, dn = rows.filter(r => r.dir === 'down').length;
        const score = TA.mean(rows.map(r => r.score));
        return { rows, score, agree: Math.max(up, dn), side: up > dn ? 'up' : dn > up ? 'down' : 'flat', total: rows.length };
    };

    // ── Key levels & order-book walls ──────────────────────────
    // c1 = 1-minute candles, c15 = 15-minute candles (seconds timestamps).
    TA.keyLevels = (c1, c15, nowMs) => {
        const out = [];
        const add = (name, price, kind) => { if (price > 0) out.push({ name, price, kind }); };
        const win = TA.windowOf(nowMs);
        const done = TA.windowHistory(c1).filter(w => w.start * 1000 < win.start);
        const pw = done[done.length - 1];
        if (pw) { add('Prev 15m high', pw.high, 'res'); add('Prev 15m low', pw.low, 'sup'); }
        const h1 = c1.filter(c => c.t * 1000 >= nowMs - 3600000);
        if (h1.length > 10) { add('1h high', Math.max(...h1.map(c => c.h)), 'res'); add('1h low', Math.min(...h1.map(c => c.l)), 'sup'); }
        const day = Math.floor(nowMs / 86400000) * 86400;
        const today = (c15 || []).filter(c => c.t >= day), yday = (c15 || []).filter(c => c.t >= day - 86400 && c.t < day);
        if (today.length) add('Today open (UTC)', today[0].o, 'pivot');
        if (yday.length > 40) { add('Yesterday high', Math.max(...yday.map(c => c.h)), 'res'); add('Yesterday low', Math.min(...yday.map(c => c.l)), 'sup'); }
        return out;
    };
    // Resting orders much larger than their neighbours within ±range of price.
    TA.walls = (book, price, range = 0.006, k = 2) => {
        if (!book || !book.bids || !book.bids.length || !price) return [];
        const lv = [...book.bids.map(x => ({ price: x[0], size: x[1], side: 'bid' })), ...book.asks.map(x => ({ price: x[0], size: x[1], side: 'ask' }))]
            .filter(x => Math.abs(x.price / price - 1) <= range && x.size > 0);
        if (lv.length < 8) return [];
        const sizes = lv.map(x => x.size).sort((a, b) => a - b), med = sizes[Math.floor(sizes.length / 2)];
        const floor = Math.max(med * 4, sizes[Math.floor(sizes.length * 0.9)]);
        const pick = side => lv.filter(x => x.side === side && x.size >= floor).sort((a, b) => b.size - a.size).slice(0, k);
        return [...pick('bid'), ...pick('ask')];
    };

    // ── Instant backtest of the window model ───────────────────
    // Replays every complete 15-minute window in the 1-minute history: at
    // minutes 5 and 10, what P(up) would the volatility model have given,
    // and was it right? → { n, hit, brier, buckets }
    TA.backtest = (c1, checkpoints = [5, 10], minHistory = 60, prof = null) => {
        const idx = new Map(c1.map((c, i) => [c.t, i]));
        const samples = [];
        for (const w of TA.windowHistory(c1)) {
            const i0 = idx.get(w.start);
            if (i0 == null || i0 < minHistory || i0 + 14 >= c1.length) continue;
            if (c1[i0 + 14].t !== w.start + 840) continue; // gap in the data
            const open = c1[i0].o, up = TA.settleEstimate(null, c1[i0 + 14]) >= open;
            for (const cp of checkpoints) {
                const j = i0 + cp - 1;
                const closes = c1.slice(Math.max(0, j - 240), j + 1).map(c => c.c);
                const sigma = Math.max(TA.blendSigma(TA.ewmaVol(closes) || 0, prof, c1[j].t * 1000), 0.00015);
                const p = TA.probAbove(c1[j].c, open, 15 - cp, sigma);
                if (isFinite(p)) samples.push({ p, up, cp, w: w.start / 900 });
            }
        }
        const n = samples.length;
        if (!n) return { n: 0, hit: NaN, brier: NaN, buckets: [] };
        const hit = samples.filter(s => (s.p >= 0.5) === s.up).length / n;
        const brier = TA.mean(samples.map(s => (s.p - (s.up ? 1 : 0)) ** 2));
        // Calibration by confidence: |p − 0.5| buckets, folded so 30% UP = 70% DOWN.
        const edges = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0001];
        const buckets = [];
        for (let b = 0; b < edges.length - 1; b++) {
            const inB = samples.filter(s => { const c = Math.max(s.p, 1 - s.p); return c >= edges[b] && c < edges[b + 1]; });
            if (!inB.length) continue;
            buckets.push({ lo: edges[b], hi: Math.min(edges[b + 1], 1), n: inB.length, pred: TA.mean(inB.map(s => Math.max(s.p, 1 - s.p))), act: inB.filter(s => (s.p >= 0.5) === s.up).length / inB.length });
        }
        return { n, windows: n / checkpoints.length, hit, brier, buckets, samples };
    };

    // ── Settlement averaging (inside the final minute) ─────────
    // The contract settles on the average price of the last 60 s. Once that
    // minute starts, part of the average is already known. obsAvg = mean of
    // the prices seen so far in the averaging minute, secLeft = seconds to
    // the close, S = price now, sigma = σ per minute. → P(settle avg ≥ K)
    TA.settleProb = (obsAvg, secLeft, S, K, sigma, drift = 0) => {
        const r = TA.clamp(secLeft, 0, 60), m = 60 - r;
        const a = m > 0 && obsAvg > 0 ? obsAvg : S;
        if (r <= 0) return a >= K ? 1 : 0;
        const need = (60 * K - m * a) / r;               // future average needed
        const mu = S * (1 + (drift * r) / 120);           // drift over half the remaining time
        const sd = S * sigma * Math.sqrt(r / 180);        // sd of the average of the rest of the path
        if (!(sd > 0)) return mu >= need ? 1 : 0;
        return 1 - TA.normCdf((need - mu) / sd);
    };
    // Estimated settlement value: observed average, else the last 1-minute candle's mean.
    TA.settleEstimate = (samples, lastCandle) => {
        if (samples && samples.length >= 20) return TA.mean(samples);
        if (lastCandle) return (lastCandle.o + lastCandle.h + lastCandle.l + lastCandle.c) / 4;
        return NaN;
    };

    // ── Self-calibration (Platt scaling on the backtest) ───────
    const logit = p => { const q = TA.clamp(p, 1e-4, 1 - 1e-4); return Math.log(q / (1 - q)); };
    const sigm = z => 1 / (1 + Math.exp(-z));
    // Fit q = sigmoid(a·logit(p) + b) to [{p, up}] by Newton's method, with a
    // light pull towards a = 1, b = 0 (no change) so small samples stay sane.
    const plattFit = (samples, lambda) => {
        let a = 1, b = 0;
        for (let it = 0; it < 30; it++) {
            let ga = 2 * lambda * (a - 1), gb = 2 * lambda * b, haa = 2 * lambda, hab = 0, hbb = 2 * lambda;
            for (const s of samples) {
                const x = logit(s.p), q = sigm(a * x + b), y = s.up ? 1 : 0, w = q * (1 - q);
                ga += (q - y) * x; gb += q - y; haa += w * x * x; hab += w * x; hbb += w;
            }
            const det = haa * hbb - hab * hab;
            if (!(Math.abs(det) > 1e-12)) break;
            const da = (hbb * ga - hab * gb) / det, db = (haa * gb - hab * ga) / det;
            a = TA.clamp(a - da, 0.25, 2.5); b = TA.clamp(b - db, -1.5, 1.5);
            if (Math.abs(da) + Math.abs(db) < 1e-7) break;
        }
        return { a, b };
    };
    const brierOf = (samples, f) => TA.mean(samples.map(s => (f(s.p) - (s.up ? 1 : 0)) ** 2));
    TA.calibrate = (p, cal) => (cal && cal.use && isFinite(p) ? sigm(cal.a * logit(p) + cal.b) : p);
    // → { a, b, n, raw, cal, use }. `use` only when it beats the raw model on
    // windows it was not fitted on (two-fold, split by window).
    TA.fitCalibration = (samples, lambda = 4) => {
        const n = samples ? samples.length : 0;
        if (n < 80) return { a: 1, b: 0, n, raw: NaN, cal: NaN, use: false };
        const A = samples.filter(s => s.w % 2 === 0), B = samples.filter(s => s.w % 2 === 1);
        const fa = plattFit(A, lambda), fb = plattFit(B, lambda);
        const raw = brierOf(samples, p => p);
        const cv = (TA.sum(B.map(s => (sigm(fa.a * logit(s.p) + fa.b) - (s.up ? 1 : 0)) ** 2)) + TA.sum(A.map(s => (sigm(fb.a * logit(s.p) + fb.b) - (s.up ? 1 : 0)) ** 2))) / n;
        const all = plattFit(samples, lambda);
        return { a: all.a, b: all.b, n, raw, cal: cv, use: cv < raw - 0.0005 };
    };

    // ── Volatility regime & time-of-day profile ────────────────
    // c15 = 15-minute candles (days of them), c1 = 1-minute candles.
    // Relative volatility of each UTC hour from the 15-minute returns, scaled
    // to the 1-minute σ of the whole 1-minute history (so units match the
    // live EWMA σ). → { base, hours[24] (σ/min), factor[24], n }
    TA.volProfile = (c15, c1) => {
        const by = Array.from({ length: 24 }, () => ({ s: 0, n: 0 }));
        let s = 0, n = 0;
        for (const c of c15 || []) {
            if (!(c.o > 0 && c.c > 0)) continue;
            const r = Math.log(c.c / c.o), h = new Date(c.t * 1000).getUTCHours();
            by[h].s += r * r; by[h].n++; s += r * r; n++;
        }
        const r1 = TA.logReturns((c1 || []).map(c => c.c));
        const base = r1.length > 60 ? Math.sqrt(TA.mean(r1.map(x => x * x))) : NaN;
        const all = n ? s / n : NaN;
        const factor = by.map(b => (b.n >= 6 && all > 0 ? Math.sqrt((b.s / b.n) / all) : 1));
        return { base, factor, hours: factor.map(f => base * f), n };
    };
    // Volatility forecast for the rest of the window: EWMA blended with what
    // this time of day usually does. w = weight of the seasonal estimate.
    TA.blendSigma = (ewma, prof, nowMs, w = 0.3) => {
        if (!prof || !(prof.base > 0) || !(ewma > 0)) return ewma;
        const seas = prof.hours[new Date(nowMs).getUTCHours()];
        return seas > 0 ? Math.sqrt((1 - w) * ewma * ewma + w * seas * seas) : ewma;
    };
    // Regime: live σ vs the usual for this hour.
    TA.regime = (ewma, prof, nowMs) => {
        if (!prof || !(prof.base > 0) || !(ewma > 0)) return null;
        const usual = prof.hours[new Date(nowMs).getUTCHours()];
        const ratio = ewma / usual;
        const label = ratio < 0.65 ? 'Quiet' : ratio < 1.35 ? 'Normal' : ratio < 2 ? 'Active' : 'Extreme';
        return { ratio, usual, label };
    };

    // ── Performance breakdown of settled trades ────────────────
    // trades: [{ q (model prob), price, cost, won, pnl, side, minute, t }]
    TA.edgeReport = trades => {
        const stat = a => {
            const n = a.length, wins = a.filter(t => t.won).length, pnl = TA.sum(a.map(t => t.pnl));
            const gw = TA.sum(a.filter(t => t.pnl > 0).map(t => t.pnl)), gl = -TA.sum(a.filter(t => t.pnl < 0).map(t => t.pnl));
            const qa = a.filter(t => t.q > 0);
            return { n, win: n ? wins / n : NaN, pnl, exp: n ? pnl / n : NaN, pf: gl > 0 ? gw / gl : gw > 0 ? Infinity : NaN, q: qa.length ? TA.mean(qa.map(t => t.q)) : NaN, paid: n ? TA.mean(a.map(t => t.price)) : NaN };
        };
        const sorted = trades.slice().sort((a, b) => a.t - b.t);
        let eq = 0, peak = 0, dd = 0;
        for (const t of sorted) { eq += t.pnl; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq); }
        const group = (fn, labels) => labels.map(l => ({ label: l, ...stat(trades.filter(t => fn(t) === l)) })).filter(g => g.n);
        const conf = t => (!(t.q > 0) ? 'No model' : t.q < 0.6 ? '50–60%' : t.q < 0.7 ? '60–70%' : t.q < 0.8 ? '70–80%' : '80%+');
        const edge = t => (!(t.q > 0) ? 'No model' : t.q - t.price < 0 ? 'Negative' : t.q - t.price < 0.05 ? '0–5¢' : t.q - t.price < 0.1 ? '5–10¢' : '10¢+');
        const minute = t => (t.minute == null ? 'Unknown' : t.minute < 5 ? 'Min 0–5' : t.minute < 10 ? 'Min 5–10' : 'Min 10–15');
        return {
            all: stat(trades), maxDD: dd,
            side: group(t => (t.side === 'yes' ? 'UP' : 'DOWN'), ['UP', 'DOWN']),
            conf: group(conf, ['50–60%', '60–70%', '70–80%', '80%+', 'No model']),
            edge: group(edge, ['Negative', '0–5¢', '5–10¢', '10¢+', 'No model']),
            minute: group(minute, ['Min 0–5', 'Min 5–10', 'Min 10–15', 'Unknown'])
        };
    };

    // ── Window forecast ────────────────────────────────────────
    // Where the settlement price is likely to land, how far price has to go to
    // flip the call, and what P(UP) becomes if price just sits here.
    TA.forecast = (price, open, left, sigma, drift = 0, cal = null) => {
        const sd = Math.sqrt(Math.max(TA.effVar(sigma, left), 0));
        const mu = drift * Math.max(0, left);
        const med = price * Math.exp(mu);
        const band = z => [price * Math.exp(mu - z * sd), price * Math.exp(mu + z * sd)];
        const p = TA.calibrate(TA.probAbove(price, open, left, sigma, drift), cal);
        // σ-distance to the strike and the move that flips the favourite.
        const z = sd > 0 ? (Math.log(price / open) + mu) / sd : 0;
        const hold = [10, 5, 2, 1].filter(m => m < left - 0.2).map(m => ({ left: m, p: TA.calibrate(TA.probAbove(price, open, m, sigma, 0), cal) }));
        return { p, med, sd, z, flip: open - price, p50: band(0.6745), p80: band(1.2816), p95: band(1.96), hold };
    };

    // ── Next-window outlook (from 15-minute history) ───────────
    // Up-rates conditioned on what just happened, with counts so you can see
    // how much each one is worth. Shrunk towards the base rate (8 pseudo-obs).
    TA.nextWindow = (c15, nowMs, curMoveSig = NaN, etHour = null) => {
        const rows = (c15 || []).filter(c => c.o > 0 && c.c > 0 && c.t * 1000 < TA.windowOf(nowMs).start);
        if (rows.length < 200) return null;
        const r = rows.map(c => Math.log(c.c / c.o));
        const sd = Math.sqrt(TA.mean(r.map(x => x * x))) || 1e-9;
        const up = rows.map(c => c.c >= c.o);
        const base = up.filter(Boolean).length / up.length;
        const shrink = (k, n) => (k + 8 * base) / (n + 8);
        const cond = pred => { let n = 0, k = 0; for (let i = 1; i < rows.length; i++) if (pred(i)) { n++; if (up[i]) k++; } return { n, p: n ? shrink(k, n) : NaN, raw: n ? k / n : NaN }; };
        const bucket = x => (x > 1 ? 'big up' : x > 0 ? 'up' : x > -1 ? 'down' : 'big down');
        const out = { base, n: rows.length, rows: [] };
        if (isFinite(curMoveSig)) {
            const b = bucket(curMoveSig);
            out.rows.push({ label: `After a “${b}” window (like this one so far)`, ...cond(i => bucket(r[i - 1] / sd) === b) });
        }
        // Streak of the last finished windows (plus this one if it is decided).
        let streak = 0; const last = up[up.length - 1];
        for (let i = up.length - 1; i >= 0 && up[i] === last; i--) streak++;
        if (streak >= 2) out.rows.push({ label: `After ${Math.min(streak, 4)}+ ${last ? 'ups' : 'downs'} in a row`, ...cond(i => { if (i < streak) return false; for (let k = 1; k <= Math.min(streak, 4); k++) if (up[i - k] !== last) return false; return true; }) });
        if (etHour != null) {
            const hourOf = t => +new Date(t * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });
            const hrs = rows.map(c => hourOf(c.t));
            out.rows.push({ label: `Windows starting in the ${etHour}:00 ET hour`, ...cond(i => hrs[i] === etHour) });
        }
        const strong = out.rows.filter(x => x.n >= 30 && Math.abs(x.p - 0.5) >= 0.04);
        out.lean = strong.length ? TA.mean(strong.map(x => x.p)) : base;
        return out;
    };

    // ── Pre-trade checklist ────────────────────────────────────
    // ctx: { side:'yes'|'no', edge, minEdge, left, elapsed, risk, mtf, score,
    //        regime, pModel, emp, spread } → { items:[{ok, label, note}], score, verdict }
    TA.checklist = c => {
        const dir = c.side === 'yes' ? 1 : -1, items = [];
        const add = (ok, label, note) => items.push({ ok, label, note });
        add(c.edge >= c.minEdge, 'Edge after fees', isFinite(c.edge) ? `${(c.edge * 100).toFixed(0)}¢ vs ${(c.minEdge * 100).toFixed(0)}¢ needed` : 'no contract price');
        add(c.left >= 2 && c.elapsed >= 0.5, 'Timing', c.left < 2 ? 'under 2 min left — fees eat late entries' : c.elapsed < 0.5 ? 'strike still setting' : `${c.left.toFixed(1)} min left`);
        add(!c.risk || c.risk.state === 'ok', 'Risk guard', !c.risk || c.risk.state === 'ok' ? 'clear' : c.risk.reason);
        add(!c.mtf || !c.mtf.total || c.mtf.side === 'flat' || (c.mtf.side === 'up') === (dir > 0), 'Timeframes', !c.mtf || !c.mtf.total ? 'n/a' : c.mtf.side === 'flat' ? 'mixed' : `${c.mtf.agree}/${c.mtf.total} ${c.mtf.side}`);
        add(Math.sign(c.score || 0) !== -dir || Math.abs(c.score || 0) < 0.15, 'Signals', `composite ${(c.score || 0) >= 0 ? '+' : ''}${(c.score || 0).toFixed(2)}`);
        add(!c.regime || c.regime.label !== 'Extreme', 'Volatility', c.regime ? `${c.regime.label.toLowerCase()} ×${c.regime.ratio.toFixed(2)}` : 'n/a');
        add(!isFinite(c.emp) || Math.abs(c.pModel - c.emp) < 0.12, 'Model vs history', isFinite(c.emp) ? `${Math.round(c.pModel * 100)}% vs ${Math.round(c.emp * 100)}%` : 'no history');
        add(!isFinite(c.spread) || c.spread <= 0.04, 'Contract spread', isFinite(c.spread) ? `${Math.round(c.spread * 100)}¢` : 'n/a');
        // Late-flip risk (only near the close, with enough history): backing the side in front
        // when leaders that close, that late, have often been overtaken.
        if (c.flip && c.flip.n >= 15 && c.left <= 5) add(!(c.flip.lead === dir && c.flip.hold < 0.65), 'Late-flip risk', `leaders this close held ${Math.round(c.flip.hold * 100)}% (${c.flip.n})`);
        const score = items.filter(i => i.ok).length, n = items.length;
        const verdict = !items[0].ok || !items[2].ok ? 'skip' : score >= n - 1 ? 'go' : score >= n - 3 ? 'caution' : 'skip';
        return { items, score, verdict };
    };

    // ── Open position: hold or sell? ───────────────────────────
    // q = model's chance this side pays $1, bid = what the market pays now.
    TA.positionAdvice = (q, bid, cost, brokerFee = 0.01) => {
        const fee = bid > 0 && bid < 1 ? TA.exchangeFee(bid, 100) / 100 + brokerFee : 0;
        const exit = bid > 0 ? bid - fee : NaN;
        const action = !isFinite(exit) ? 'hold' : exit > q + 0.02 ? 'sell' : q < 0.25 && exit > 0.05 && exit > q ? 'cut' : 'hold';
        return { exit, hold: q, action, upl: isFinite(exit) ? exit - cost : NaN, ev: q - cost };
    };

    // ── Trade results & risk guard ─────────────────────────────
    TA.pnlOf = j => {
        if (j.kind === 'contract') return j.result === 'won' ? j.qty * (1 - j.cost) : j.result === 'lost' ? -j.qty * j.cost : j.result === 'sold' && j.exit > 0 ? j.qty * (j.exit - (j.exitFee || 0) - j.cost) : null;
        if (j.exit > 0) return (j.exit - j.entry) * j.qty * (j.side === 'short' ? -1 : 1);
        return null;
    };
    // st: { bankroll, dailyLossPct, maxTrades, coolLosses, coolMin }
    // → { state: 'ok'|'cool'|'stop', reason, today:{trades, pnl}, streak, coolUntil, limit }
    TA.riskStatus = (journal, st, nowMs) => {
        const d = new Date(nowMs), startDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const today = journal.filter(j => j.t >= startDay);
        const pnl = TA.sum(today.map(j => TA.pnlOf(j) || 0));
        const settled = journal.filter(j => TA.pnlOf(j) != null).sort((a, b) => b.t - a.t);
        let streak = 0; for (const j of settled) { if (TA.pnlOf(j) < 0) streak++; else break; }
        const limit = st.bankroll * (st.dailyLossPct || 0) / 100;
        const coolUntil = st.coolLosses > 0 && streak >= st.coolLosses && settled.length ? (settled[0].settledAt || settled[0].t) + (st.coolMin || 0) * 60000 : 0;
        let state = 'ok', reason = '';
        if (limit > 0 && pnl <= -limit) { state = 'stop'; reason = 'Daily loss limit reached'; }
        else if (st.maxTrades > 0 && today.length >= st.maxTrades) { state = 'stop'; reason = 'Max trades for today reached'; }
        else if (coolUntil > nowMs) { state = 'cool'; reason = `${streak} losses in a row — cooling down`; }
        return { state, reason, today: { trades: today.length, pnl }, streak, coolUntil, limit };
    };

    // ── What-if: the BTC price that gives a target P(UP) ───────
    // Bisection on the full model (drift + calibration), so it matches what the panels show.
    TA.priceFor = (target, K, minutes, sigma, drift = 0, cal = null) => {
        const f = S => TA.calibrate(TA.probAbove(S, K, minutes, sigma, drift), cal);
        let lo = K * 0.8, hi = K * 1.2;
        if (!(f(lo) < target && f(hi) > target)) return NaN;
        for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (f(mid) < target) lo = mid; else hi = mid; }
        return (lo + hi) / 2;
    };

    // ── When is the model right? (by minutes left) ─────────────
    // samples: backtest samples {p, up, cp}. journal: your trades (minute = entry minute).
    // → { model:[{left, n, hit, brier, conf, gap}], you:[{lo, hi, n, win, pnl}], bestLeft, bestYou }
    TA.timing = (samples, journal = []) => {
        const by = new Map();
        (samples || []).forEach(s => { if (!by.has(s.cp)) by.set(s.cp, []); by.get(s.cp).push(s); });
        const model = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([cp, a]) => {
            const conf = TA.mean(a.map(s => Math.max(s.p, 1 - s.p)));
            const hit = a.filter(s => (s.p >= 0.5) === s.up).length / a.length;
            return { left: 15 - cp, n: a.length, hit, conf, gap: hit - conf, brier: TA.mean(a.map(s => (s.p - (s.up ? 1 : 0)) ** 2)) };
        });
        // Best-calibrated checkpoint with enough calls (smallest |hit − confidence|).
        const ok = model.filter(r => r.n >= 20);
        const bestLeft = ok.length ? ok.reduce((a, b) => (Math.abs(b.gap) < Math.abs(a.gap) ? b : a)).left : NaN;
        const buckets = [[0, 3], [3, 6], [6, 9], [9, 12], [12, 15]];
        const done = journal.filter(j => j.kind === 'contract' && isFinite(j.minute) && TA.pnlOf(j) != null);
        const you = buckets.map(([lo, hi]) => {
            const a = done.filter(j => 15 - j.minute > lo && 15 - j.minute <= hi);
            return { lo, hi, n: a.length, win: a.length ? a.filter(j => TA.pnlOf(j) > 0).length / a.length : NaN, pnl: TA.sum(a.map(TA.pnlOf)) };
        });
        const good = you.filter(r => r.n >= 3);
        const bestYou = good.length ? good.reduce((a, b) => (b.pnl > a.pnl ? b : a)) : null;
        return { model, you, bestLeft, bestYou, trades: done.length };
    };

    // ── Goals & discipline ─────────────────────────────────────
    // Trades carry the checklist verdict at entry (ck) and whether the risk
    // guard was tripped (guard). → today's P&L vs goal/limit, results by verdict,
    // and a discipline score: % of tagged trades taken on go/caution with the guard clear.
    TA.discipline = (journal, st, nowMs) => {
        const d = new Date(nowMs), day0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const today = journal.filter(j => j.t >= day0);
        const pnl = TA.sum(today.map(j => TA.pnlOf(j) || 0));
        const goal = st.dailyGoal > 0 ? st.dailyGoal : 0;
        const limit = st.bankroll * (st.dailyLossPct || 0) / 100;
        const recent = journal.filter(j => j.t >= nowMs - 30 * 86400000);
        const groups = {};
        ['go', 'caution', 'skip', 'none'].forEach(k => {
            const a = recent.filter(j => (j.ck || 'none') === k), s = a.filter(j => TA.pnlOf(j) != null);
            groups[k] = { n: a.length, settled: s.length, win: s.length ? s.filter(j => TA.pnlOf(j) > 0).length / s.length : NaN, pnl: TA.sum(s.map(TA.pnlOf)) };
        });
        const tagged = recent.filter(j => j.ck);
        const followed = tagged.filter(j => j.ck !== 'skip' && !j.guard).length;
        const score = tagged.length ? Math.round(100 * followed / tagged.length) : NaN;
        const breaks = recent.filter(j => j.ck === 'skip' || j.guard).length;
        return { today: { pnl, trades: today.length }, goal, limit, reached: goal > 0 && pnl >= goal, groups, score, tagged: tagged.length, breaks };
    };


    // ── Late flips: how often price crosses the strike near the close ──
    // Replays complete windows in 1-minute history. For the last `lastMin`
    // minutes: flips = changes of side between minute closes (the final side is
    // the settlement), touches = minutes whose range spans the strike. Also the
    // side leading with L minutes left and how far ahead it was, so we can ask
    // "how often does a leader this close, this late, hold on?"
    const FLIP_BPS = [0, 3, 8, 20, Infinity];
    TA.flipBucket = bps => { for (let i = 0; i < FLIP_BPS.length - 1; i++) if (bps < FLIP_BPS[i + 1]) return i; return FLIP_BPS.length - 2; };
    TA.flipBucketLabel = i => (FLIP_BPS[i + 1] === Infinity ? `≥ ${FLIP_BPS[i]} bp` : `${FLIP_BPS[i]}–${FLIP_BPS[i + 1]} bp`);
    TA.lateFlips = (c1, lastMin = 5) => {
        const idx = new Map((c1 || []).map((c, i) => [c.t, i])), wins = [];
        for (const w of TA.windowHistory(c1 || [])) {
            const i0 = idx.get(w.start);
            if (i0 == null || i0 + 14 >= c1.length || c1[i0 + 14].t !== w.start + 840) continue;
            const open = c1[i0].o, fin = TA.settleEstimate(null, c1[i0 + 14]) - open;
            if (!fin) continue;
            const up = fin > 0;
            const sideAt = k => Math.sign(c1[i0 + k - 1].c - open); // after minute k (1…14)
            let prev = 0, flips = 0, touches = 0;
            for (let k = 15 - lastMin; k <= 15; k++) {
                const s = k === 15 ? (up ? 1 : -1) : sideAt(k);
                if (k > 15 - lastMin) {
                    if (s && prev && s !== prev) flips++;
                    const c = c1[i0 + k - 1];
                    if (c.l <= open && c.h >= open) touches++;
                }
                if (s) prev = s;
            }
            const lead = {};
            for (let L = 1; L <= 5; L++) { const c = c1[i0 + 14 - L]; lead[L] = { s: Math.sign(c.c - open), bps: Math.abs(c.c - open) / open * 1e4 }; }
            wins.push({ start: w.start, flips, touches, up, lead });
        }
        const n = wins.length;
        if (!n) return { n: 0, wins };
        const rev = [5, 4, 3, 2, 1].map(L => {
            const a = wins.filter(x => x.lead[L].s);
            const r = a.filter(x => (x.lead[L].s > 0) !== x.up).length;
            return { left: L, n: a.length, rate: a.length ? r / a.length : NaN };
        });
        const byDist = [];
        for (let b = 0; b < FLIP_BPS.length - 1; b++) {
            const a = wins.filter(x => x.lead[3].s && TA.flipBucket(x.lead[3].bps) === b);
            byDist.push({ b, label: TA.flipBucketLabel(b), n: a.length, hold: a.length ? a.filter(x => (x.lead[3].s > 0) === x.up).length / a.length : NaN });
        }
        return {
            n, wins, lastMin, rev, byDist,
            avgFlips: TA.mean(wins.map(x => x.flips)), anyFlip: wins.filter(x => x.flips > 0).length / n,
            avgTouches: TA.mean(wins.map(x => x.touches)), recent: wins.slice(-16).map(x => x.flips)
        };
    };
    // Of past windows where the leader with `left` minutes to go was this far
    // ahead (same distance bucket), how many did the leader hold? → {n, hold}
    TA.flipHold = (lf, left, bps) => {
        if (!lf || !lf.n) return { n: 0, hold: NaN };
        const L = Math.max(1, Math.min(5, Math.ceil(left))), b = TA.flipBucket(bps);
        const a = lf.wins.filter(x => x.lead[L].s && TA.flipBucket(x.lead[L].bps) === b);
        return { n: a.length, hold: a.length ? a.filter(x => (x.lead[L].s > 0) === x.up).length / a.length : NaN, L, b };
    };
    // Live: count side changes of price vs strike. A small dead-band (default
    // 0.2 bp) stops ticks sitting on the strike from counting as flips.
    // state = {side, crosses:[ms]} → returns {state, flipped}
    TA.flipStep = (state, price, open, nowMs, band = 0.00002) => {
        const st = state || { side: 0, crosses: [] };
        const d = (price - open) / open, s = d > band ? 1 : d < -band ? -1 : 0;
        let flipped = 0;
        if (s && st.side && s !== st.side) { st.crosses.push(nowMs); flipped = s; }
        if (s) st.side = s;
        return { state: st, flipped };
    };


    // ══ Self-learning layer ═══════════════════════════════════
    // A small logistic model that learns how to correct the volatility model's
    // P(UP) from things it can see in 1-minute data. It starts as "no change"
    // (weights = [0, 1, 0…]) and learns online, one settled window snapshot at a
    // time. Every sample is scored BEFORE the model learns from it (prequential
    // testing), so its track record is honest out-of-sample evidence.
    TA.LEARN_NAMES = ['bias', 'base odds', 'odds × time left', '5-min momentum', '15-min momentum', 'heat vs normal', 'odds × heat'];
    TA.LEARN_W0 = () => [0, 1, 0, 0, 0, 0, 0];
    const clip = (v, a) => Math.max(-a, Math.min(a, isFinite(v) ? v : 0));
    // p0: base P(UP); left: minutes left; closes: 1-min closes ending at "now";
    // sigma: per-minute σ the model uses; ewma: live per-minute σ.
    TA.learnFeatures = (p0, left, closes, sigma, ewma) => {
        const n = closes.length, c = closes[n - 1], s = Math.max(sigma, 1e-6);
        const l0 = logit(TA.clamp(p0, 0.01, 0.99));
        const m5 = n > 5 ? Math.log(c / closes[n - 6]) / (s * Math.sqrt(5)) : 0;
        const m15 = n > 15 ? Math.log(c / closes[n - 16]) / (s * Math.sqrt(15)) : 0;
        const heat = ewma > 0 ? Math.log(ewma / s) : 0;
        return [1, l0, l0 * left / 15, clip(m5, 4), clip(m15, 4), clip(heat, 2), l0 * clip(heat, 2)];
    };
    TA.learnPredict = (w, x) => sigm(x.reduce((a, v, i) => a + v * (w[i] || 0), 0));
    // One SGD step (log-loss, light L2 pulling toward "no change").
    TA.learnStep = (w, x, y, lr = 0.02, l2 = 1e-4) => {
        const p = TA.learnPredict(w, x), g = p - (y ? 1 : 0), w0 = TA.LEARN_W0();
        return w.map((wi, i) => wi - lr * (g * x[i] + l2 * (wi - w0[i])));
    };
    // Replays complete windows: at each checkpoint, the base model's odds and
    // the features, plus the result. Sorted oldest first. → [{t, cp, p0, x, up}]
    TA.learnSamples = (c1, checkpoints = [2, 4, 6, 8, 10, 12, 13], prof = null, minHistory = 60) => {
        const idx = new Map((c1 || []).map((c, i) => [c.t, i])), out = [];
        for (const w of TA.windowHistory(c1 || [])) {
            const i0 = idx.get(w.start);
            if (i0 == null || i0 < minHistory || i0 + 14 >= c1.length || c1[i0 + 14].t !== w.start + 840) continue;
            const open = c1[i0].o, up = TA.settleEstimate(null, c1[i0 + 14]) >= open;
            for (const cp of checkpoints) {
                const j = i0 + cp - 1;
                const closes = c1.slice(Math.max(0, j - 240), j + 1).map(c => c.c);
                const ewma = TA.ewmaVol(closes) || 0;
                const sigma = Math.max(TA.blendSigma(ewma, prof, c1[j].t * 1000), 0.00015);
                const p0 = TA.probAbove(c1[j].c, open, 15 - cp, sigma);
                if (!isFinite(p0)) continue;
                out.push({ t: w.start, cp, p0, up, x: TA.learnFeatures(p0, 15 - cp, closes, sigma, ewma) });
            }
        }
        return out.sort((a, b) => a.t - b.t || a.cp - b.cp);
    };
    // Continual learning over new samples. st = saved state (or null).
    // Each sample: score base (optionally calibrated) and learned odds, then learn.
    // → new state { w, lastT, n, recent:[[b0, b1, h0, h1]] (last 600), promoted }
    TA.learnRun = (st, samples, cal = null, keep = 600) => {
        const S = st && Array.isArray(st.w) && st.w.length === 7 ? { ...st, w: st.w.slice(), recent: (st.recent || []).slice() } : { w: TA.LEARN_W0(), lastT: 0, n: 0, recent: [] };
        for (const s of samples) {
            if (s.t <= S.lastT) continue;
            const y = s.up ? 1 : 0, pb = TA.calibrate(s.p0, cal), pl = TA.learnPredict(S.w, s.x);
            S.recent.push([+((pb - y) ** 2).toFixed(5), +((pl - y) ** 2).toFixed(5), (pb >= 0.5) === s.up ? 1 : 0, (pl >= 0.5) === s.up ? 1 : 0]);
            S.w = TA.learnStep(S.w, s.x, y);
            S.n++;
        }
        const ts = samples.map(s => s.t);
        if (ts.length) S.lastT = Math.max(S.lastT || 0, ...ts);
        if (S.recent.length > keep) S.recent = S.recent.slice(-keep);
        S.w = S.w.map(v => +v.toFixed(5));
        return Object.assign(S, TA.learnScore(S));
    };
    // Track record of the last samples, and whether the learned odds have earned
    // their place: at least 200 scored samples and ≥ 0.5% lower Brier than the base.
    TA.learnScore = st => {
        const r = (st && st.recent) || [], n = r.length;
        if (!n) return { evalN: 0, b0: NaN, b1: NaN, h0: NaN, h1: NaN, gain: NaN, promoted: false };
        const m = k => TA.mean(r.map(x => x[k]));
        const b0 = m(0), b1 = m(1);
        return { evalN: n, b0, b1, h0: m(2), h1: m(3), gain: b0 > 0 ? (b0 - b1) / b0 : 0, promoted: n >= 200 && b1 < b0 * 0.995 };
    };
    // What the learner has picked up, in words (largest effects first).
    TA.learnExplain = w => {
        const d = (w || []).map((v, i) => ({ i, name: TA.LEARN_NAMES[i], v, dv: v - TA.LEARN_W0()[i] })).filter(x => x.i > 0 && Math.abs(x.dv) > 0.02);
        return d.sort((a, b) => Math.abs(b.dv) - Math.abs(a.dv)).slice(0, 3).map(x => {
            if (x.i === 1) return x.dv > 0 ? 'the base odds are too timid — it leans harder' : 'the base odds are overconfident — it softens them';
            if (x.i === 2) return x.dv > 0 ? 'early odds deserve more trust than the base gives' : 'early odds deserve less trust — wait for later in the window';
            if (x.i === 3) return x.dv > 0 ? 'the last 5 minutes’ move tends to continue' : 'the last 5 minutes’ move tends to fade';
            if (x.i === 4) return x.dv > 0 ? 'the 15-minute trend tends to continue' : 'the 15-minute trend tends to reverse';
            if (x.i === 5) return x.dv > 0 ? 'when markets run hot, UP has been likelier' : 'when markets run hot, DOWN has been likelier';
            return x.dv > 0 ? 'hot markets make its calls more reliable' : 'hot markets make its calls less reliable';
        });
    };

    // ══ Strategy lab: paper-trading rules side by side ════════
    // Each rule = odds source × minimum edge × when in the window it may enter.
    // At most one entry per window per rule, at the real contract ask; settled
    // on the official result. Nothing is real money.
    TA.LAB_SOURCES = ['model', 'learned', 'consensus'];
    TA.LAB_EDGES = [0.03, 0.06, 0.10];
    TA.LAB_TIMES = { early: [8, 13], mid: [3, 8], late: [1, 3] };
    TA.labRules = () => { const r = []; TA.LAB_SOURCES.forEach(src => TA.LAB_EDGES.forEach(e => Object.keys(TA.LAB_TIMES).forEach(t => r.push({ id: `${src}|${e}|${t}`, src, edge: e, time: t })))); return r; };
    TA.labLabel = id => { const [src, e, t] = id.split('|'); return `${src === 'model' ? 'Model' : src === 'learned' ? 'Learned' : 'Consensus'} · edge ≥ ${Math.round(e * 100)}¢ · ${t}`; };
    // Should this rule enter now? q: {yes, no} probabilities from its source;
    // asks: {yes, no}. → {side, price, cost, q} or null
    TA.labEntry = (rule, left, q, asks, brokerFee = 0.01) => {
        const [lo, hi] = TA.LAB_TIMES[rule.time];
        if (!(left >= lo && left < hi)) return null;
        let best = null;
        for (const side of ['yes', 'no']) {
            const e = TA.evaluate(q[side], asks[side], brokerFee);
            if (e && e.edge >= rule.edge && e.ev > 0 && (!best || e.ev > best.ev)) best = { side, price: asks[side], cost: e.cost, q: q[side], ev: e.ev };
        }
        return best;
    };
    // Add a settled result to a rule's record. rec = {n, w, pnl, sq, peak, cum, dd, hist:[]}
    TA.labAdd = (rec, pnl) => {
        const r = rec ? { ...rec, hist: (rec.hist || []).slice() } : { n: 0, w: 0, pnl: 0, sq: 0, peak: 0, cum: 0, dd: 0, hist: [] };
        r.n++; if (pnl > 0) r.w++;
        r.pnl = +(r.pnl + pnl).toFixed(4); r.sq = +(r.sq + pnl * pnl).toFixed(4);
        r.cum = r.pnl; r.peak = Math.max(r.peak, r.cum); r.dd = +Math.max(r.dd, r.peak - r.cum).toFixed(4);
        r.hist.push(+pnl.toFixed(3)); if (r.hist.length > 60) r.hist.shift();
        return r;
    };
    // Summary with a t-statistic: how sure we are the average isn't luck.
    TA.labStats = rec => {
        if (!rec || !rec.n) return { n: 0 };
        const avg = rec.pnl / rec.n, varr = rec.n > 1 ? Math.max(0, (rec.sq - rec.n * avg * avg) / (rec.n - 1)) : NaN;
        const t = rec.n > 1 && varr > 0 ? avg / Math.sqrt(varr / rec.n) : NaN;
        return { n: rec.n, win: rec.w / rec.n, avg, total: rec.pnl, dd: rec.dd, t, grade: !(rec.n >= 20) ? 'early' : t >= 2 ? 'strong' : t >= 1 ? 'promising' : t <= -1 ? 'losing' : 'noise' };
    };
    // Best rule: enough trades, positive average, ranked by t (then average).
    TA.labBest = (lab, minN = 15) => {
        const rows = Object.entries((lab && lab.s) || {}).map(([id, r]) => ({ id, ...TA.labStats(r) })).filter(r => r.n >= minN && r.avg > 0);
        return rows.sort((a, b) => (b.t || 0) - (a.t || 0) || b.avg - a.avg)[0] || null;
    };

    // ── Kalshi order book ──────────────────────────────────────
    // Kalshi lists only bids: YES bids and NO bids. Buying YES at the ask = matching
    // a NO bid at (1 − price), so YES asks are the NO bids flipped (and vice versa).
    // book: {yes:[[p,q]...], no:[[p,q]...]} (bids, best first) → asks for a side.
    TA.kalshiAsks = (book, side) => ((book && book[side === 'yes' ? 'no' : 'yes']) || []).map(([p, q]) => [+(1 - p).toFixed(4), q]).sort((a, b) => a[0] - b[0]);
    // Walk the asks to fill qty contracts → { filled, avg, worst, cost, short }.
    TA.bookFill = (asks, qty) => {
        let left = qty, cost = 0, worst = NaN;
        for (const [p, q] of asks || []) { if (left <= 0) break; const take = Math.min(left, q); cost += take * p; left -= take; worst = p; }
        const filled = qty - Math.max(0, left);
        return { filled, avg: filled ? cost / filled : NaN, worst, cost, short: Math.max(0, left) };
    };

    // ── Kalshi trade flow ──────────────────────────────────────
    // trades: [{t, yes, count, side}] (side = taker). → contracts and $ bought on
    // each side within `sec` seconds, the lean (−1 … +1, + = buying UP), big prints.
    TA.kflow = (trades, nowMs, sec = 300, big = 500) => {
        const a = (trades || []).filter(t => t.t >= nowMs - sec * 1000);
        let up = 0, dn = 0, upUsd = 0, dnUsd = 0;
        a.forEach(t => { if (t.side === 'yes') { up += t.count; upUsd += t.count * t.yes; } else { dn += t.count; dnUsd += t.count * (1 - t.yes); } });
        const tot = up + dn;
        return { n: a.length, up, dn, upUsd, dnUsd, lean: tot ? (up - dn) / tot : 0, big: a.filter(t => t.count * (t.side === 'yes' ? t.yes : 1 - t.yes) >= big) };
    };

    // ── Model vs market scoreboard ─────────────────────────────
    // rows: [{model, market, up}] — the model's and the market's P(UP) at the same
    // minute of settled windows. → accuracy of each, the best blend weight for the
    // model, and what "trade when they disagree by ≥ gap" would have made per contract.
    TA.scoreboard = (rows, brokerFee = 0.01) => {
        const r = (rows || []).filter(x => isFinite(x.model) && isFinite(x.market) && x.market > 0 && x.market < 1);
        const n = r.length;
        if (!n) return { n: 0 };
        const brier = f => TA.mean(r.map(x => (f(x) - (x.up ? 1 : 0)) ** 2));
        const hit = f => r.filter(x => (f(x) >= 0.5) === x.up).length / n;
        let w = 0.5, best = Infinity;
        for (let k = 0; k <= 20; k++) { const ww = k / 20, b = brier(x => ww * x.model + (1 - ww) * x.market); if (b < best - 1e-12) { best = b; w = ww; } }
        const strat = [0.05, 0.1, 0.15].map(gap => {
            const t = r.filter(x => Math.abs(x.model - x.market) >= gap);
            const pnl = t.map(x => {
                const yes = x.model > x.market, price = TA.clamp(yes ? x.market + 0.01 : 1 - x.market + 0.01, 0.01, 0.99);
                const cost = price + TA.exchangeFee(price, 100) / 100 + brokerFee;
                return (yes === x.up ? 1 : 0) - cost;
            });
            return { gap, n: t.length, pnl: TA.sum(pnl), avg: t.length ? TA.mean(pnl) : NaN, win: t.length ? pnl.filter(v => v > 0).length / t.length : NaN };
        });
        return { n, brierModel: brier(x => x.model), brierMarket: brier(x => x.market), hitModel: hit(x => x.model), hitMarket: hit(x => x.market), w, brierBlend: best, strat };
    };
    // Blend of model and market (weight from the scoreboard; 0.5 until there is history).
    TA.consensus = (model, market, w = 0.5) => (isFinite(market) && market > 0 && market < 1 ? TA.clamp(w * model + (1 - w) * market, 0.001, 0.999) : model);

    if (typeof module === 'object' && module.exports) module.exports = TA;
    else root.TA = TA;
})(typeof window !== 'undefined' ? window : globalThis);
