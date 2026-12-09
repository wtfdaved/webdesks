// ═══════════════════════════════════════════════════════════════
// WebDesks Trade — the BTC 15-minute terminal.
// Wires FEED (live data) → TA (analysis) → the panels. Member data
// (settings, journal, alerts, model scorecard) is saved through the
// code-gated database functions (trade_get_data / trade_put_data).
// ═══════════════════════════════════════════════════════════════
(() => {
    const { $, $$, esc, I, h } = K;
    const fmt = (v, d = 0) => (isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
    const usd = (v, d = 2) => (isFinite(v) ? (v < 0 ? '−$' : '$') + fmt(Math.abs(v), d) : '—');
    const pct = (v, d = 1) => (isFinite(v) ? fmt(v * 100, d) + '%' : '—');
    const cents = v => (isFinite(v) ? Math.round(v * 100) + '¢' : '—');
    const signed = (v, f) => (v > 0 ? '+' : v < 0 ? '−' : '') + f(Math.abs(v));
    const mmss = min => { const s = Math.max(0, Math.round(min * 60)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const etTime = ms => new Date(ms).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });

    const DEFAULTS = { bankroll: 1000, riskPct: 2, brokerFee: 0.01, minEdge: 0.04, kellyFrac: 0.25, autoLock: 15, sound: true, notify: false, blend: 0.25, endAlert: true, edgeAlert: true, dailyLossPct: 5, maxTrades: 12, coolLosses: 3, coolMin: 30 };
    const S = {
        role: 'member', data: { settings: { ...DEFAULTS }, journal: [], alerts: [], scorecard: [], paper: [] },
        gran: 900, series: {}, ov: { ema9: true, ema21: true, vwap: true, bb: false, levels: true },
        markets: [], mkErr: '', trades: [], ptrack: [], win: null, model: null, rec: null, lastBestKey: '', sizeSide: 'long'
    };
    const set = () => S.data.settings;

    // ── Persistence ────────────────────────────────────────────
    const save = K.debounce(async () => {
        try { await TR.rpc('trade_put_data', { p_token: TR.token(), p_data: S.data }); }
        catch (e) { if (e.code === '28000') TR.lock('expired'); else K.toast('Couldn’t save: ' + e.message, 4000); }
    }, 1200);

    // ── Sound & notifications ──────────────────────────────────
    let actx = null;
    const beep = (f = 880, ms = 160) => {
        if (!set().sound) return;
        try {
            actx = actx || new AudioContext();
            const o = actx.createOscillator(), g = actx.createGain();
            o.frequency.value = f; o.connect(g); g.connect(actx.destination);
            g.gain.setValueAtTime(0.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + ms / 1000);
            o.start(); o.stop(actx.currentTime + ms / 1000);
        } catch (e) { }
    };
    const notify = (title, body) => {
        K.toast(title + (body ? ' — ' + body : ''), 5000);
        beep(); setTimeout(() => beep(1175), 180);
        if (set().notify && 'Notification' in window && Notification.permission === 'granted' && document.hidden) { try { new Notification(title, { body, icon: '/trade/icon.svg', tag: 'wdtrade' }); } catch (e) { } }
    };

    // ── Header ─────────────────────────────────────────────────
    let lastPx = null, flashT = null;
    function header(t) {
        const px = $('#px');
        px.textContent = fmt(t.price, 2);
        if (lastPx != null && t.price !== lastPx) {
            px.classList.remove('flash-up', 'flash-down'); px.classList.add(t.price > lastPx ? 'flash-up' : 'flash-down');
            clearTimeout(flashT); flashT = setTimeout(() => px.classList.remove('flash-up', 'flash-down'), 600);
        }
        lastPx = t.price;
        document.title = `${fmt(t.price, 0)} · BTC · WebDesks Trade`;
        if (t.open24) { const c = t.price / t.open24 - 1; $('#chg').innerHTML = `<span class="${c >= 0 ? 'up' : 'down'}">${signed(c, v => pct(v, 2))}</span> <span class="dim">24h</span>`; }
        if (t.bid) $('#bid').textContent = fmt(t.bid, 2);
        if (t.ask) $('#ask').textContent = fmt(t.ask, 2);
        if (t.bid && t.ask) $('#spr').textContent = usd(t.ask - t.bid) + ' · ' + fmt((t.ask - t.bid) / t.price * 1e4, 2) + 'bp';
        if (t.high24) $('#hi').textContent = fmt(t.high24, 0);
        if (t.low24) $('#lo').textContent = fmt(t.low24, 0);
        if (t.vol24) $('#vol').textContent = fmt(t.vol24, 0) + ' ₿';
    }
    function feedPill() {
        const el = $('#feed'), st = FEED.status;
        el.className = 'feed ' + (st === 'live' ? 'live' : st === 'stale' ? 'stale' : st === 'down' ? 'down' : '');
        const lat = FEED.latency != null && FEED.latency < 10000 ? ` · ${FEED.latency} ms` : '';
        el.querySelector('span').textContent = (st === 'live' ? 'Live' : st === 'stale' ? 'Stale' : st === 'down' ? 'Reconnecting' : 'Connecting') + (FEED.src ? ' · ' + FEED.src : '') + (st === 'live' ? lat : '');
        $('#chart-src').textContent = FEED.src ? 'Data: ' + FEED.src : '';
        $('#book-src').textContent = FEED.src || '';
    }

    // ── Candle chart ───────────────────────────────────────────
    let chart;
    const OV = [
        { key: 'ema9', label: 'EMA 9', color: '#ffbd59' },
        { key: 'ema21', label: 'EMA 21', color: '#8fa6ff' },
        { key: 'vwap', label: 'VWAP', color: '#d48cff', dash: [5, 3] },
        { key: 'bb', label: 'Bollinger', color: 'rgba(255,255,255,.35)' },
        { key: 'levels', label: 'Levels & walls', color: '#5fd1c9' }
    ];
    function seriesFor(g) {
        if (g === 60) return FEED.c1;
        if (g === 300) return TA.resample(FEED.c1, 300);
        return S.series[g] || [];
    }
    async function loadSeries(g) {
        if (g <= 300) return;
        const rows = await FEED.candles(g, 1).catch(() => []);
        if (rows.length) S.series[g] = rows;
    }
    // Fold the live price into the last bar of a fetched series.
    function liveBar(g, price) {
        const arr = S.series[g];
        if (!arr || !arr.length || !price) return;
        const t = Math.floor(Date.now() / 1000 / g) * g, last = arr[arr.length - 1];
        if (last.t === t) { last.c = price; last.h = Math.max(last.h, price); last.l = Math.min(last.l, price); }
        else if (t > last.t) arr.push({ t, o: last.c, h: Math.max(last.c, price), l: Math.min(last.c, price), c: price, v: 0 });
    }
    let chartDirty = true;
    function renderChart() {
        if (!chartDirty) return; chartDirty = false;
        const d = seriesFor(S.gran);
        const closes = d.map(c => c.c);
        // VWAP anchored at the start of the UTC day (whole range for 1h bars).
        const dayStart = Math.floor(Date.now() / 86400000) * 86400;
        const anchor = S.gran >= 3600 ? 0 : Math.max(0, d.findIndex(c => c.t >= dayStart));
        const vw = new Array(anchor).fill(NaN).concat(TA.vwap(d.slice(anchor)));
        const bb = TA.bollinger(closes, 20, 2);
        const vals = { ema9: TA.ema(closes, 9), ema21: TA.ema(closes, 21), vwap: vw };
        const overlays = OV.filter(o => o.key !== 'bb' && o.key !== 'levels').map(o => ({ ...o, on: S.ov[o.key], values: vals[o.key] }));
        overlays.push({ key: 'bbu', color: 'rgba(255,255,255,.3)', on: S.ov.bb, values: bb.upper }, { key: 'bbl', color: 'rgba(255,255,255,.3)', on: S.ov.bb, values: bb.lower }, { key: 'bbm', color: 'rgba(255,255,255,.15)', dash: [2, 3], on: S.ov.bb, values: bb.mid });
        const lines = [];
        if (S.win && S.win.open) lines.push({ price: S.win.open, color: '#5b7bff', ink: '#fff', label: 'Window open', dash: [6, 4] });
        if (S.ov.levels) (S.levels || []).forEach(l => lines.push({ price: l.price, color: l.kind === 'wall-bid' ? 'rgba(52,210,123,.75)' : l.kind === 'wall-ask' ? 'rgba(255,91,91,.75)' : 'rgba(95,209,201,.7)', label: l.name, dash: l.kind && l.kind.startsWith('wall') ? [8, 3] : [2, 6] }));
        S.data.alerts.filter(a => a.on).forEach(a => lines.push({ price: a.price, color: '#ffbd59', label: 'Alert ' + (a.dir === 'above' ? '≥' : '≤'), dash: [2, 4] }));
        if (FEED.last) lines.push({ price: FEED.last.price, color: FEED.last.dir < 0 ? '#ff5b5b' : '#34d27b', dash: [1, 3] });
        chart.set({ data: d, overlays, lines, gran: S.gran });
    }
    function tip(c) {
        const el = $('#tip');
        if (!c) { el.innerHTML = ''; return; }
        const ch = c.c / c.o - 1;
        el.innerHTML = `<span>${new Date(c.t * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span><span>O <b>${fmt(c.o, 2)}</b></span><span>H <b>${fmt(c.h, 2)}</b></span><span>L <b>${fmt(c.l, 2)}</b></span><span>C <b>${fmt(c.c, 2)}</b></span><span class="${ch >= 0 ? 'up' : 'down'}">${signed(ch, v => pct(v, 3))}</span><span>Vol <b>${fmt(c.v, 2)}</b></span>`;
    }

    // ── Depth & book ───────────────────────────────────────────
    let depth;
    // The ladder is built once and updated in place; each row carries its own
    // full-width depth shade (bids grow from the middle leftwards, asks rightwards).
    const LEVELS = 12;
    const fmtSize = v => (v >= 0.001 ? fmt(v, 4) : v > 0 ? v.toFixed(6) : '0');
    function bookShell() {
        const side = (cls, title) => `<div class="lad ${cls}"><div class="lad-h"><span>${title}</span><span>Size</span><span>Total</span></div>${Array.from({ length: LEVELS }, () => '<div class="lad-r"><span></span><span></span><span></span></div>').join('')}</div>`;
        $('#book').innerHTML = side('b', 'Bid') + side('a', 'Ask');
    }
    function renderBook(b) {
        depth.set({ bids: b.bids, asks: b.asks });
        if (!$('#book .lad')) bookShell();
        const bids = b.bids.slice(0, LEVELS), asks = b.asks.slice(0, LEVELS);
        let cb = 0, ca = 0;
        const bc = bids.map(x => (cb += x[1])), ac = asks.map(x => (ca += x[1]));
        const mx = Math.max(cb, ca) || 1;
        const fill = (cls, arr, cum, dir, col) => $$(`#book .lad.${cls} .lad-r`).forEach((row, i) => {
            const x = arr[i], sp = row.children;
            if (!x) { sp[0].textContent = sp[1].textContent = sp[2].textContent = ''; row.style.background = 'none'; return; }
            sp[0].textContent = fmt(x[0], 2); sp[1].textContent = fmtSize(x[1]); sp[2].textContent = fmt(cum[i], 3);
            const w = Math.round(cum[i] / mx * 1000) / 10;
            row.style.background = `linear-gradient(${dir}, ${col} ${w}%, transparent ${w}%)`;
        });
        fill('b', bids, bc, 'to left', 'var(--up-soft)');
        fill('a', asks, ac, 'to right', 'var(--down-soft)');
        const price = FEED.last ? FEED.last.price : (b.bids[0] && b.asks[0] ? (b.bids[0][0] + b.asks[0][0]) / 2 : 0);
        if (price) {
            const lo = price * 0.999, hi = price * 1.001;
            const bs = b.bids.filter(x => x[0] >= lo).reduce((s, x) => s + x[1], 0), as = b.asks.filter(x => x[0] <= hi).reduce((s, x) => s + x[1], 0);
            const share = bs + as ? bs / (bs + as) : 0.5;
            $('#imb-b').style.width = share * 100 + '%';
            $('#imb-l').textContent = fmt(bs, 2) + ' ₿ bids';
            $('#imb-r').textContent = fmt(as, 2) + ' ₿ asks';
        }
    }

    // ── Tape & flow ────────────────────────────────────────────
    function onTrade(t) {
        S.trades.unshift(t);
        if (S.trades.length > 400) S.trades.length = 400;
    }
    function flow(sec = 120) {
        const since = Date.now() - sec * 1000;
        let buy = 0, sell = 0;
        for (const t of S.trades) { if (t.time < since) break; if (t.side === 'buy') buy += t.size; else sell += t.size; }
        return { buy, sell };
    }
    function renderTape() {
        const rows = S.trades.slice(0, 60);
        $('#tape').innerHTML = rows.length ? rows.map(t => `<div class="${t.size * t.price > 50000 ? 'big' : ''}"><span class="dim">${new Date(t.time).toLocaleTimeString([], { hour12: false })}</span><span class="${t.side === 'buy' ? 'up' : 'down'}">${fmt(t.price, 2)}</span><span style="text-align:right">${fmt(t.size, 5)}${t.size * t.price > 50000 ? ' 🐋' : ''}</span></div>`).join('') : '<p class="empty">Waiting for trades…</p>';
        const f = flow();
        const tot = f.buy + f.sell;
        $('#flow').innerHTML = tot ? `2m: <span class="up">${fmt(f.buy, 2)}</span> / <span class="down">${fmt(f.sell, 2)}</span> ₿` : '';
    }

    // ── The model ──────────────────────────────────────────────
    function windowOpen(w) {
        // Prefer the strike of the live contract for this window.
        const m = S.markets.find(m => m.close_time && Math.abs(Date.parse(m.close_time) - w.end) < 90000 && m.floor_strike > 0);
        if (m) return { price: m.floor_strike, src: 'Contract strike' };
        const c = FEED.c1.find(c => c.t * 1000 === w.start);
        if (c) return { price: c.o, src: 'Coinbase 1m open' };
        if (S.win && S.win.start === w.start && S.win.open) return { price: S.win.open, src: S.win.src };
        return FEED.last ? { price: FEED.last.price, src: 'First tick' } : null;
    }
    function compute() {
        if (!FEED.last) return null;
        const now = Date.now(), w = TA.windowOf(now), price = FEED.last.price;
        const prevStart = S.win && S.win.start;
        const op = windowOpen(w);
        if (!op) return null;
        if (prevStart && prevStart !== w.start) onWindowEnd(S.win, price);
        S.win = { start: w.start, end: w.end, open: op.price, src: op.src };
        const closes = FEED.c1.map(c => c.c);
        if (closes.length) closes[closes.length - 1] = price;
        let sigma = TA.ewmaVol(closes.slice(-240));
        if (!(sigma > 0)) sigma = 0.0008;
        sigma = Math.max(sigma, 0.00015);
        const sigs = TA.signals({ closes1m: closes, candles1m: FEED.c1, price, book: FEED.book, flow: flow(), sigma });
        const score = TA.composite(sigs);
        const drift = TA.driftFrom(score, sigma);
        const pModel = TA.probAbove(price, op.price, w.left, sigma, drift);
        const emp = TA.empiricalAbove(closes, price, op.price, w.left);
        const blend = isFinite(emp.p) && w.left >= 1 ? set().blend : 0;
        const pUp = TA.clamp(blend ? (1 - blend) * pModel + blend * emp.p : pModel, 0.001, 0.999);
        const probAt = (K, minutes = w.left) => {
            const pm = TA.probAbove(price, K, minutes, sigma, drift);
            if (!blend) return pm;
            const e = TA.empiricalAbove(closes, price, K, minutes);
            return isFinite(e.p) ? (1 - blend) * pm + blend * e.p : pm;
        };
        const atr = TA.atr(FEED.c1.slice(-60), 14);
        const model = { now, w, price, sigma, sigs, score, drift, pModel, emp, pUp, probAt, atr1m: atr[atr.length - 1] };
        // P(up) track for the sparkline + scorecard snapshots.
        if (!S.ptrack.length || S.ptrack[0].start !== w.start) S.ptrack = [{ start: w.start }];
        S.ptrack.push({ x: w.elapsed / 15, y: pUp });
        if (S.ptrack.length > 1000) S.ptrack.splice(1, 1);
        snap(w, pUp, op.price);
        return model;
    }

    // ── Scorecard: how well does the model call windows? ───────
    function snap(w, p, open) {
        const sc = S.data.scorecard;
        let r = sc.find(x => x.start === w.start);
        if (!r) { r = { start: w.start, open }; sc.push(r); if (sc.length > 300) sc.splice(0, sc.length - 300); }
        r.open = open;
        if (w.elapsed >= 5 && r.p5 == null) { r.p5 = +p.toFixed(4); save(); }
        if (w.elapsed >= 10 && r.p10 == null) { r.p10 = +p.toFixed(4); save(); }
    }
    function onWindowEnd(win, price) {
        const r = S.data.scorecard.find(x => x.start === win.start);
        // Close = last 1m candle of that window when available.
        const c = FEED.c1.find(c => c.t * 1000 === win.end - 60000);
        if (r) { r.close = c ? c.c : price; r.up = r.close >= r.open; save(); }
        S.lastBestKey = '';
        setTimeout(settlePaper, 4000);
    }

    // ── Contracts ──────────────────────────────────────────────
    const probYes = (m, model) => {
        const close = Date.parse(m.close_time);
        if (!isFinite(close)) return NaN;
        const mins = (close - model.now) / 60000;
        // Inside the final minute the price is being averaged for settlement: no new entries.
        if (mins < 1) return NaN;
        let K1 = m.floor_strike, K2 = m.cap_strike;
        const st = (m.strike_type || '').toLowerCase();
        if (!(K1 > 0) && !(K2 > 0)) { if (S.win && Math.abs(close - S.win.end) < 90000) K1 = S.win.open; else return NaN; }
        if (st === 'between' && K1 > 0 && K2 > 0) return model.probAt(K1, mins) - model.probAt(K2, mins);
        if (st.startsWith('less')) return 1 - model.probAt(K2 > 0 ? K2 : K1, mins);
        return model.probAt(K1 > 0 ? K1 : K2, mins);
    };
    const mkLabel = m => {
        if (/15M/i.test(m.ticker)) return 'Up/Down · closes ' + etTime(Date.parse(m.close_time));
        return (m.subtitle || m.title || m.ticker) + ' · ' + etTime(Date.parse(m.close_time));
    };
    const sideName = (m, side) => (/15M/i.test(m.ticker) ? (side === 'yes' ? 'UP (Yes)' : 'DOWN (No)') : side.toUpperCase());
    async function loadMarkets() {
        if (document.hidden) return;
        try {
            const mk = await FEED.markets('open');
            S.markets = mk.filter(m => Date.parse(m.close_time) > Date.now()).sort((a, b) => Date.parse(a.close_time) - Date.parse(b.close_time)).slice(0, 12);
            S.mkErr = '';
        } catch (e) {
            if (e.locked) return TR.lock('expired');
            S.mkErr = 'Contracts unavailable';
        }
    }
    function renderMarkets(model) {
        const pill = $('#mk-status');
        const live = S.markets.filter(m => m.yes_ask > 0 || m.yes_bid > 0);
        pill.className = 'pill ' + (S.mkErr ? 'bad' : live.length ? 'ok' : 'warn');
        pill.textContent = S.mkErr || (live.length ? live.length + ' open' : 'No quotes');
        if (!model) return null;
        const ranked = TA.rankContracts(S.markets, m => probYes(m, model), { minEdge: set().minEdge, brokerFee: set().brokerFee });
        const bestT = ranked.best && ranked.best.r.m.ticker;
        $('#markets').innerHTML = ranked.rows.length ? `<table class="tbl num"><thead><tr><th>Contract</th><th>Yes bid/ask</th><th>Model</th><th>Edge Y</th><th>Edge N</th></tr></thead><tbody>${ranked.rows.map(r => {
            const ey = r.yes ? r.yes.edge : NaN, en = r.no ? r.no.edge : NaN;
            const cls = e => (e >= set().minEdge ? 'up' : e < 0 ? 'down' : 'dim');
            return `<tr class="${r.m.ticker === bestT ? 'best' : ''}" title="${esc(r.m.title)}"><td>${esc(mkLabel(r.m))}${r.m.floor_strike ? `<br><span class="small dim">strike ${fmt(r.m.floor_strike, 2)}</span>` : ''}</td><td>${cents(r.m.yes_bid)} / ${cents(r.m.yes_ask)}</td><td><b>${pct(r.pUp, 0)}</b></td><td class="${cls(ey)}">${isFinite(ey) ? signed(ey, cents) : '—'}</td><td class="${cls(en)}">${isFinite(en) ? signed(en, cents) : '—'}</td></tr>`;
        }).join('')}</tbody></table>` : `<p class="empty">${S.mkErr ? 'Couldn’t load the contracts right now — the fair prices in “Best position” still apply.' : 'No open 15-minute contracts right now.'}</p>`;
        return ranked;
    }

    // ── Recommendation ─────────────────────────────────────────
    function confidence(model, edge) {
        let c = 0;
        const d = Math.abs(model.pUp - 0.5);
        c += d > 0.25 ? 2 : d > 0.12 ? 1 : 0;
        c += edge >= 0.1 ? 2 : edge >= 0.05 ? 1 : 0;
        const agree = Math.sign(model.score) === Math.sign(model.pUp - 0.5) && Math.abs(model.score) > 0.15;
        if (agree) c += 1;
        if (model.w.left < 1 || model.w.elapsed < 0.5) c -= 1;
        return Math.max(1, Math.min(5, c));
    }
    function renderRec(model, ranked) {
        const el = $('#rec');
        if (!model) { el.className = 'rec'; el.innerHTML = '<div class="empty">Waiting for live prices…</div>'; S.rec = null; return; }
        const st = set(), w = model.w, p = model.pUp;
        const fee = TA.exchangeFee(0.5, 100) / 100 + st.brokerFee;
        const topSigs = model.sigs.slice().sort((a, b) => Math.abs(b.score * b.weight) - Math.abs(a.score * a.weight)).slice(0, 2);
        const why = [
            `${signed(model.price - S.win.open, v => usd(v, 0))} from the open with ${mmss(w.left)} left; 15-min σ ≈ ${usd(model.price * model.sigma * Math.sqrt(15), 0)}.`,
            `Model ${pct(model.pModel, 0)}${isFinite(model.emp.p) ? `, last ${model.emp.n} similar stretches ${pct(model.emp.p, 0)}` : ''} → ${pct(p, 0)} UP.`,
            ...topSigs.map(s => `${s.name}: ${s.note.toLowerCase()} (${s.value}).`)
        ];
        const warn = w.elapsed < 0.5 ? 'Window just opened — the strike may still be setting.' : w.left < 1 ? 'Settlement averaging is under way (last 60 s) — new entries are a coin-flip on fees.' : '';
        const confBars = n => `<span class="conf">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
        const plan = TA.spotPlan(model.price, model.score + (p - 0.5) * 1.2, model.atr1m, Math.max(w.left, 5));
        const spot = plan.dir === 'flat' ? 'Spot BTC: no clear edge — stay flat.' :
            `Spot BTC: ${plan.dir === 'long' ? 'buy' : 'sell / stay out'} near ${fmt(plan.entry, 0)}, stop ${fmt(plan.stop, 0)}, target ${fmt(plan.target, 0)} (R:R ${plan.rr.toFixed(1)}).`;
        S.plan = plan;

        if (ranked && ranked.best) {
            const { r, side, e } = ranked.best;
            const kStake = st.bankroll * st.kellyFrac * e.kelly, cap = st.bankroll * st.riskPct / 100;
            const guard = S.risk && S.risk.state !== 'ok' ? S.risk : null;
            const qty = guard ? 0 : Math.max(0, Math.floor(Math.min(kStake, cap) / e.cost));
            const conf = confidence(model, e.edge);
            if (!warn && w.elapsed >= 1) paperOpen(r.m, side, e, w);
            el.className = 'rec ' + (guard ? '' : side === 'yes' ? 'long' : 'short');
            el.innerHTML = `${guard ? guardBanner(guard) : ''}<div class="act">${guard ? 'Model pick: ' : ''}Buy ${esc(sideName(r.m, side))} @ ${cents(e.price)}${confBars(conf)}</div>
                <div class="small dim">${esc(mkLabel(r.m))}</div>
                <div class="rec-nums num">
                    <div class="kv"><small>Win prob</small><b>${pct(e.q, 0)}</b></div>
                    <div class="kv"><small>Edge</small><b class="up">${signed(e.edge, cents)}</b></div>
                    <div class="kv"><small>EV / contract</small><b>${usd(e.ev)}</b></div>
                    <div class="kv"><small>Size</small><b>${qty} × ${usd(e.cost)}</b></div>
                </div>
                ${warn ? `<p class="err">${esc(warn)}</p>` : ''}
                <ul class="why">${why.map(x => `<li>${esc(x)}</li>`).join('')}<li>Kelly ${pct(e.kelly, 0)} × ${st.kellyFrac} capped at ${st.riskPct}% of ${usd(st.bankroll, 0)} → ${usd(qty * e.cost)} at risk.</li><li>${esc(spot)}</li></ul>`;
            S.rec = { kind: 'contract', ticker: r.m.ticker, label: sideName(r.m, side) + ' · ' + mkLabel(r.m), side, price: e.price, cost: e.cost, q: e.q, qty };
            const key = r.m.ticker + side;
            if (!guard && st.edgeAlert && key !== S.lastBestKey && e.edge >= Math.max(st.minEdge, 0.06) && !warn) notify('Edge found', `Buy ${sideName(r.m, side)} @ ${cents(e.price)} · model ${pct(e.q, 0)}`);
            S.lastBestKey = key;
            return;
        }
        // No contract edge: show fair value and the prices that would be worth taking.
        const upMax = p - st.minEdge - fee, dnMax = 1 - p - st.minEdge - fee;
        const lean = p >= 0.5 ? 'UP' : 'DOWN';
        const strong = Math.abs(p - 0.5) > 0.12;
        const conf = confidence(model, 0);
        el.className = 'rec ' + (strong ? (p >= 0.5 ? 'long' : 'short') : '');
        el.innerHTML = `<div class="act">${ranked && ranked.rows.length ? 'No trade — fairly priced' : `Lean ${lean} · ${pct(Math.max(p, 1 - p), 0)}`}${confBars(conf)}</div>
            <div class="small dim">${ranked && ranked.rows.length ? `No contract has ${cents(st.minEdge)}+ of edge after fees. Lean ${lean} ${pct(Math.max(p, 1 - p), 0)}.` : 'Fair value for this window’s Up/Down contracts:'}</div>
            <div class="rec-nums num">
                <div class="kv"><small>Fair UP</small><b>${cents(p)}</b></div>
                <div class="kv"><small>Buy UP below</small><b class="up">${upMax > 0.01 ? cents(upMax) : '—'}</b></div>
                <div class="kv"><small>Fair DOWN</small><b>${cents(1 - p)}</b></div>
                <div class="kv"><small>Buy DOWN below</small><b class="down">${dnMax > 0.01 ? cents(dnMax) : '—'}</b></div>
            </div>
            ${warn ? `<p class="err">${esc(warn)}</p>` : ''}
            <ul class="why">${why.map(x => `<li>${esc(x)}</li>`).join('')}<li>${esc(spot)}</li></ul>`;
        S.rec = { kind: 'fair', label: `Lean ${lean} (fair UP ${cents(p)})`, side: p >= 0.5 ? 'yes' : 'no', price: p >= 0.5 ? upMax : dnMax, q: Math.max(p, 1 - p), qty: 0 };
    }

    // ── Window panel ───────────────────────────────────────────
    let spark;
    function renderWindow(model) {
        if (!model) return;
        const w = model.w, o = S.win.open, px = model.price;
        $('#win-title').textContent = `Window ${etTime(w.start)}–${etTime(w.end)} ET`;
        $('#strike-src').textContent = S.win.src;
        $('#w-open').textContent = fmt(o, 2);
        $('#w-now').textContent = fmt(px, 2);
        const d = px - o;
        $('#w-chg').innerHTML = `<span class="${d >= 0 ? 'up' : 'down'}">${signed(d, v => usd(v, 0))} · ${signed(d / o, v => pct(v, 3))}</span>`;
        $('#w-left').textContent = mmss(w.left);
        $('#w-vol').textContent = usd(px * model.sigma * Math.sqrt(15), 0);
        const lo = TA.quantile(px, w.left, model.sigma, -1), hi = TA.quantile(px, w.left, model.sigma, 1);
        $('#w-rng').textContent = `${fmt(lo, 0)} – ${fmt(hi, 0)}`;
        const p = model.pUp;
        $('#p-up').style.width = Math.max(14, Math.min(86, p * 100)) + '%';
        $('#p-up').textContent = '▲ ' + pct(p, 1);
        $('#p-dn').textContent = pct(1 - p, 1) + ' ▼';
        $('#p-parts').textContent = `model ${pct(model.pModel, 0)}${isFinite(model.emp.p) ? ` · history ${pct(model.emp.p, 0)}` : ''} · drift ${signed(model.score, v => fmt(v, 2))}`;
        spark.set(S.ptrack.slice(1));
    }
    function renderClock() {
        const w = TA.windowOf(Date.now());
        $('#wleft').textContent = mmss(w.left);
        $('#wlabel').textContent = etTime(w.end) + ' close';
        $('#ring').setAttribute('stroke-dashoffset', String(94.25 * (w.elapsed / 15)));
        $('#ring').setAttribute('stroke', w.left < 1 ? '#ffbd59' : '#5b7bff');
        $('#wclock').classList.toggle('hot', w.left < 1);
        $('#clock').textContent = new Date().toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour12: false }) + ' ET';
        if (set().endAlert && w.left <= 1 && w.left > 0.98 && S._endAlerted !== w.start) { S._endAlerted = w.start; beep(660, 220); }
    }

    // ── Signals ────────────────────────────────────────────────
    function renderSignals(model) {
        if (!model) return;
        const meter = s => { const w = Math.abs(s) * 50; return `<div class="meter"><i style="${s >= 0 ? `left:50%;width:${w}%;background:var(--up)` : `left:${50 - w}%;width:${w}%;background:var(--down)`}"></i></div>`; };
        $('#signals').innerHTML = model.sigs.map(s => `<div class="sig"><div>${esc(s.name)} <span class="num dim">${esc(s.value)}</span><small>${esc(s.note)}</small></div>${meter(s.score)}</div>`).join('') +
            `<div class="sig"><div><b>Composite</b><small>Tilts the model by ${signed(model.drift / model.sigma, v => fmt(v, 2))}σ per minute</small></div>${meter(model.score)}</div>`;
        const t = $('#sig-total');
        t.className = 'pill ' + (model.score > 0.15 ? 'ok' : model.score < -0.15 ? 'bad' : '');
        t.textContent = model.score > 0.15 ? 'Bullish ' + fmt(model.score, 2) : model.score < -0.15 ? 'Bearish ' + fmt(model.score, 2) : 'Neutral ' + fmt(model.score, 2);
    }

    // ── Probability ladder ─────────────────────────────────────
    function renderLadder(model) {
        if (!model) return;
        const px = model.price, w = model.w;
        const sd = px * Math.sqrt(Math.max(TA.effVar(model.sigma, w.left), 1e-12));
        const step = [10, 25, 50, 100, 250, 500, 1000].find(s => s >= sd / 2.5) || 1000;
        const c = Math.round(px / step) * step;
        const strikes = new Set([S.win.open]);
        for (let i = -7; i <= 7; i++) strikes.add(c + i * step);
        const rows = [...strikes].sort((a, b) => b - a).map(K => ({ K, p: model.probAt(K) }));
        $('#ladder').innerHTML = `<table class="tbl num"><thead><tr><th>Close ≥</th><th>Distance</th><th>P(above)</th><th>P(below)</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.K === S.win.open ? 'hl' : ''}"><td>${fmt(r.K, r.K === S.win.open ? 2 : 0)}${r.K === S.win.open ? ' <span class="small dim">open</span>' : ''}</td><td class="${r.K >= px ? 'down' : 'up'}">${signed(r.K - px, v => fmt(v, 0))}</td><td><span class="pbar" style="width:${Math.round(r.p * 50)}px"></span>${pct(r.p, 1)}</td><td>${pct(1 - r.p, 1)}</td></tr>`).join('')}</tbody></table>`;
    }

    // ── Window history & scorecard ─────────────────────────────
    function renderHistory() {
        const hist = TA.windowHistory(FEED.c1).filter(x => x.start * 1000 < TA.windowOf(Date.now()).start);
        const last = hist.slice(-24);
        let streak = 0, sdir = null;
        for (let i = hist.length - 1; i >= 0; i--) { if (sdir === null) sdir = hist[i].up; if (hist[i].up === sdir) streak++; else break; }
        const ups = a => a.length ? a.filter(x => x.up).length / a.length : NaN;
        const avgMove = last.length ? last.reduce((s, x) => s + Math.abs(x.close - x.open), 0) / last.length : NaN;
        const avgRange = last.length ? last.reduce((s, x) => s + (x.high - x.low), 0) / last.length : NaN;
        const sc = S.data.scorecard.filter(r => r.close != null && (r.p10 != null || r.p5 != null));
        const brier = sc.length ? sc.reduce((s, r) => { const p = r.p10 != null ? r.p10 : r.p5; return s + (p - (r.up ? 1 : 0)) ** 2; }, 0) / sc.length : NaN;
        const hits = sc.length ? sc.filter(r => { const p = r.p10 != null ? r.p10 : r.p5; return (p >= 0.5) === r.up; }).length / sc.length : NaN;
        $('#hist').innerHTML = `<div class="chips">${last.map(x => `<span class="chip ${x.up ? 'u' : 'd'}" title="${esc(etTime(x.start * 1000))} ET · ${signed(x.move, v => pct(v, 2))}">${x.up ? '▲' : '▼'}</span>`).join('') || '<span class="empty">Loading…</span>'}</div>
            <div class="win-grid num">
                <div class="kv"><small>Up rate (${last.length})</small><b>${pct(ups(last), 0)}</b></div>
                <div class="kv"><small>Up rate (${hist.length})</small><b>${pct(ups(hist), 0)}</b></div>
                <div class="kv"><small>Streak</small><b class="${sdir ? 'up' : 'down'}">${streak ? streak + (sdir ? ' ▲' : ' ▼') : '—'}</b></div>
                <div class="kv"><small>Avg |move|</small><b>${usd(avgMove, 0)}</b></div>
                <div class="kv"><small>Avg range</small><b>${usd(avgRange, 0)}</b></div>
                <div class="kv" title="How often the model's call at minute 10 (or 5) was right, from windows this terminal watched"><small>Model hit rate</small><b>${sc.length ? pct(hits, 0) + ` <span class="small dim">n=${sc.length}</span>` : '—'}</b></div>
            </div>
            <p class="note">Model Brier score ${isFinite(brier) ? fmt(brier, 3) : '—'} (lower is better; 0.250 = coin flip). Builds up while the terminal is open.</p>`;
    }

    // ── Position sizer ─────────────────────────────────────────
    function renderSizer(fill) {
        const box = $('#sizer'), st = set();
        if (!box.dataset.ready || fill) {
            const px = FEED.last ? FEED.last.price : 0;
            const pl = S.plan && S.plan.dir !== 'flat' ? S.plan : null;
            const side = pl ? pl.dir : S.sizeSide;
            S.sizeSide = side; $$('#sz-side button').forEach(b => b.classList.toggle('on', b.dataset.s === side));
            const a = atrUnit(px);
            box.innerHTML = `<div class="form-grid">
                <div><label class="lbl">Entry</label><input class="inp num" id="sz-e" type="number" step="0.01" value="${(pl ? pl.entry : px).toFixed(2)}"></div>
                <div><label class="lbl">Stop</label><input class="inp num" id="sz-s" type="number" step="0.01" value="${(pl ? pl.stop : px - (side === 'long' ? 1 : -1) * a).toFixed(2)}"></div>
                <div><label class="lbl">Target</label><input class="inp num" id="sz-t" type="number" step="0.01" value="${(pl ? pl.target : px + (side === 'long' ? 1 : -1) * a * 1.75).toFixed(2)}"></div>
                <div><label class="lbl">Risk % of ${usd(st.bankroll, 0)}</label><input class="inp num" id="sz-r" type="number" step="0.1" min="0.1" max="100" value="${st.riskPct}"></div>
            </div><div id="sz-out" class="win-grid num" style="margin-top:10px"></div>
            <div class="row gap" style="margin-top:8px"><button class="btn sm" id="sz-plan">Use model plan</button><button class="btn sm" id="sz-now">Entry = now</button></div>`;
            box.dataset.ready = '1';
            $$('input', box).forEach(i => (i.oninput = () => renderSizer()));
            $('#sz-plan', box).onclick = () => { if (!S.plan || S.plan.dir === 'flat') return K.toast('No directional plan right now.'); renderSizer(true); };
            $('#sz-now', box).onclick = () => { if (FEED.last) { $('#sz-e').value = FEED.last.price.toFixed(2); renderSizer(); } };
        }
        const e = +$('#sz-e').value, s = +$('#sz-s').value, t = +$('#sz-t').value, r = +$('#sz-r').value;
        const z = TA.size(st.bankroll, r, e, s);
        const dir = S.sizeSide === 'long' ? 1 : -1;
        const bad = (s - e) * dir >= 0 || (t - e) * dir <= 0;
        const rr = Math.abs(t - e) / Math.abs(e - s);
        $('#sz-out').innerHTML = bad ? `<p class="err" style="grid-column:1/-1">For a ${S.sizeSide}, the stop must be ${dir > 0 ? 'below' : 'above'} entry and the target ${dir > 0 ? 'above' : 'below'}.</p>` :
            `<div class="kv"><small>Size</small><b>${fmt(z.units, 5)} ₿</b></div><div class="kv"><small>Notional</small><b>${usd(z.notional, 0)}</b></div><div class="kv"><small>R:R</small><b>${fmt(rr, 2)}</b></div>
             <div class="kv"><small>Risk</small><b class="down">${usd(z.risk, 2)}</b></div><div class="kv"><small>Reward</small><b class="up">${usd(z.units * Math.abs(t - e), 2)}</b></div><div class="kv"><small>Breakeven win %</small><b>${pct(1 / (1 + rr), 0)}</b></div>`;
    }
    const atrUnit = px => { const a = TA.atr(FEED.c1.slice(-60), 14); const v = a[a.length - 1]; return (v > 0 ? v : px * 0.0008) * Math.sqrt(15) * 0.8; };

    // ── Journal ────────────────────────────────────────────────
    const pnlOf = TA.pnlOf;
    function renderJournal() {
        const js = S.data.journal.slice().sort((a, b) => b.t - a.t);
        const done = js.filter(j => pnlOf(j) != null);
        const net = done.reduce((s, j) => s + pnlOf(j), 0);
        const wins = done.filter(j => pnlOf(j) > 0).length;
        $('#jstats').innerHTML = `<div class="win-grid num" style="margin-bottom:8px"><div class="kv"><small>Trades</small><b>${js.length}</b></div><div class="kv"><small>Win rate</small><b>${done.length ? pct(wins / done.length, 0) : '—'}</b></div><div class="kv"><small>Net P&amp;L</small><b class="${net >= 0 ? 'up' : 'down'}">${done.length ? usd(net) : '—'}</b></div></div>`;
        $('#journal').innerHTML = js.length ? js.slice(0, 50).map(j => {
            const p = pnlOf(j);
            return `<div class="sig" data-j="${esc(j.id)}"><div><b>${esc(j.label || (j.side + ' ' + j.kind))}</b> <span class="num dim">${j.kind === 'contract' ? `${j.qty} × ${usd(j.cost)}` : `${fmt(j.qty, 5)} ₿ @ ${fmt(j.entry, 0)}`}</span><small>${esc(new Date(j.t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}${j.q ? ` · model ${pct(j.q, 0)}` : ''}${j.note ? ' · ' + esc(j.note) : ''}</small></div>
                <div style="text-align:right">${p != null ? `<b class="num ${p >= 0 ? 'up' : 'down'}">${usd(p)}</b>` : j.kind === 'contract' ? `<button class="icon-btn xs" data-won title="Won">${I('check', 'sm')}</button><button class="icon-btn xs" data-lost title="Lost">${I('x', 'sm')}</button>` : `<button class="btn sm" data-exit>Exit</button>`}<button class="icon-btn xs" data-del title="Delete">${I('trash-2', 'sm')}</button></div></div>`;
        }).join('') : '<p class="empty">No trades yet. “Log it” saves the current recommendation.</p>';
    }
    document.addEventListener('click', async e => {
        const row = e.target.closest('[data-j]'); if (!row) return;
        const j = S.data.journal.find(x => x.id === row.dataset.j); if (!j) return;
        if (e.target.closest('[data-won]')) { j.result = 'won'; j.settledAt = Date.now(); }
        else if (e.target.closest('[data-lost]')) { j.result = 'lost'; j.settledAt = Date.now(); }
        else if (e.target.closest('[data-exit]')) { const v = await K.prompt('Exit price', FEED.last ? FEED.last.price.toFixed(2) : '', 'Price you closed at', 'number'); if (!(+v > 0)) return; j.exit = +v; j.settledAt = Date.now(); }
        else if (e.target.closest('[data-del]')) { if (!await K.confirm('Delete this trade?', 'It will be removed from your journal.')) return; S.data.journal = S.data.journal.filter(x => x !== j); }
        else return;
        save(); renderJournal(); renderRisk();
    });
    async function addJournal(pre = {}) {
        const v = await K.modal({
            title: 'Log a trade', body: `<div class="form-grid">
                <div><label class="lbl">Type</label><select class="inp" id="j-kind"><option value="contract" ${pre.kind !== 'spot' ? 'selected' : ''}>15-min contract</option><option value="spot" ${pre.kind === 'spot' ? 'selected' : ''}>Spot BTC</option></select></div>
                <div><label class="lbl">Side</label><select class="inp" id="j-side"><option value="yes">UP / Yes</option><option value="no" ${pre.side === 'no' ? 'selected' : ''}>DOWN / No</option><option value="long">Long</option><option value="short">Short</option></select></div>
                <div><label class="lbl">Price paid (contract ¢ as 0.xx, or BTC price)</label><input class="inp num" id="j-price" type="number" step="0.01" value="${pre.price > 0 ? (+pre.price).toFixed(2) : ''}"></div>
                <div><label class="lbl">Quantity (contracts or ₿)</label><input class="inp num" id="j-qty" type="number" step="any" value="${pre.qty || ''}"></div>
            </div><label class="lbl">Note</label><input class="inp" id="j-note" maxlength="140" value="${esc(pre.label || '')}">`,
            actions: [{ label: 'Cancel' }, {
                label: 'Save', primary: true, value: b => {
                    const kind = $('#j-kind', b).value, price = +$('#j-price', b).value, qty = +$('#j-qty', b).value;
                    if (!(price > 0) || !(qty > 0)) { K.toast('Enter a price and quantity.'); return false; }
                    if (kind === 'contract' && price >= 1) { K.toast('Contract prices are between 0.01 and 0.99.'); return false; }
                    const side = $('#j-side', b).value;
                    const fee = kind === 'contract' ? TA.exchangeFee(price, 100) / 100 + set().brokerFee : 0;
                    return { id: K.uid(), t: Date.now(), kind, side, qty, entry: price, cost: kind === 'contract' ? price + fee : price, q: pre.q || null, label: kind === 'contract' ? (side === 'yes' ? 'UP' : 'DOWN') + ' contract' : side + ' BTC', note: $('#j-note', b).value.slice(0, 140), window: S.win ? S.win.start : null };
                }
            }]
        });
        if (!v) return;
        S.data.journal.push(v);
        if (S.data.journal.length > 2000) S.data.journal.shift();
        save(); renderJournal();
    }
    function journalCsv() {
        const rows = [['time', 'kind', 'side', 'qty', 'entry', 'cost', 'exit', 'result', 'pnl', 'model_prob', 'note']];
        S.data.journal.forEach(j => rows.push([new Date(j.t).toISOString(), j.kind, j.side, j.qty, j.entry, j.cost, j.exit || '', j.result || '', pnlOf(j) == null ? '' : pnlOf(j).toFixed(2), j.q || '', j.note || '']));
        // Prefix cells that a spreadsheet would treat as a formula.
        const cell = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
        K.download(new Blob([rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }), 'webdesks-trade-journal.csv');
    }

    // ── Alerts ─────────────────────────────────────────────────
    function renderAlerts() {
        const st = set();
        $('#alerts').innerHTML = (S.data.alerts.length ? S.data.alerts.map(a => `<div class="sig" data-a="${esc(a.id)}"><div><b class="num">${a.dir === 'above' ? '≥' : '≤'} ${fmt(a.price, 2)}</b><small>${a.on ? 'Armed' : 'Triggered ' + esc(new Date(a.hit).toLocaleTimeString())}</small></div><div style="text-align:right">${a.on ? '' : `<button class="btn sm" data-rearm>Re-arm</button>`}<button class="icon-btn xs" data-adel>${I('trash-2', 'sm')}</button></div></div>`).join('') : '<p class="empty">No price alerts.</p>') +
            `<label class="check"><input type="checkbox" id="al-end" ${st.endAlert ? 'checked' : ''}> Beep 1 minute before each window closes</label>
             <label class="check"><input type="checkbox" id="al-edge" ${st.edgeAlert ? 'checked' : ''}> Alert when a contract shows ${cents(Math.max(st.minEdge, 0.06))}+ edge</label>`;
        $('#al-end').onchange = e => { st.endAlert = e.target.checked; save(); };
        $('#al-edge').onchange = e => { st.edgeAlert = e.target.checked; save(); };
    }
    document.addEventListener('click', e => {
        const row = e.target.closest('[data-a]'); if (!row) return;
        const a = S.data.alerts.find(x => x.id === row.dataset.a); if (!a) return;
        if (e.target.closest('[data-adel]')) S.data.alerts = S.data.alerts.filter(x => x !== a);
        else if (e.target.closest('[data-rearm]')) { a.on = true; a.dir = FEED.last && FEED.last.price < a.price ? 'above' : 'below'; }
        else return;
        save(); renderAlerts(); chartDirty = true;
    });
    async function addAlert() {
        const px = FEED.last ? FEED.last.price : 0;
        const v = await K.prompt('Price alert', px ? Math.round(px + 100).toString() : '', 'Alert when BTC reaches this price', 'number');
        if (!(+v > 0)) return;
        S.data.alerts.push({ id: K.uid(), price: +v, dir: +v >= px ? 'above' : 'below', on: true });
        if (S.data.alerts.length > 50) S.data.alerts.shift();
        save(); renderAlerts(); chartDirty = true;
        if (set().notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    }
    function checkAlerts(price) {
        let hit = false;
        S.data.alerts.forEach(a => {
            if (!a.on) return;
            if ((a.dir === 'above' && price >= a.price) || (a.dir === 'below' && price <= a.price)) { a.on = false; a.hit = Date.now(); hit = true; notify(`BTC ${a.dir === 'above' ? 'above' : 'below'} ${fmt(a.price, 0)}`, 'Now ' + fmt(price, 2)); }
        });
        if (hit) { save(); renderAlerts(); chartDirty = true; }
    }

    // ── Settings ───────────────────────────────────────────────
    async function settings() {
        const st = set();
        const f = (id, label, v, step, min, max) => `<div><label class="lbl" for="${id}">${label}</label><input class="inp num" id="${id}" type="number" step="${step}" min="${min}" max="${max}" value="${v}"></div>`;
        const v = await K.modal({
            title: 'Settings', wide: true, body: `<div class="form-grid">
                ${f('s-bank', 'Bankroll ($)', st.bankroll, 1, 1, 1e9)}${f('s-risk', 'Max risk per trade (% of bankroll)', st.riskPct, 0.1, 0.1, 100)}
                ${f('s-kelly', 'Kelly fraction (0.25 = quarter Kelly)', st.kellyFrac, 0.05, 0.05, 1)}${f('s-edge', 'Minimum edge to trade ($, 0.04 = 4¢)', st.minEdge, 0.01, 0, 0.5)}
                ${f('s-fee', 'Your fee per contract ($, on top of the exchange fee)', st.brokerFee, 0.005, 0, 0.5)}${f('s-blend', 'Weight of history vs model (0–0.6)', st.blend, 0.05, 0, 0.6)}
                ${f('s-lock', 'Auto-lock after idle (minutes, max 30)', st.autoLock, 1, 1, 30)}
                ${f('s-dloss', 'Risk guard: daily loss limit (% of bankroll, 0 = off)', st.dailyLossPct, 0.5, 0, 100)}${f('s-maxt', 'Risk guard: max trades per day (0 = off)', st.maxTrades, 1, 0, 500)}
                ${f('s-cooln', 'Risk guard: cool down after this many losses in a row (0 = off)', st.coolLosses, 1, 0, 20)}${f('s-coolm', 'Cool-down length (minutes)', st.coolMin, 5, 0, 1440)}
            </div>
            <label class="check"><input type="checkbox" id="s-sound" ${st.sound ? 'checked' : ''}> Sounds</label>
            <label class="check"><input type="checkbox" id="s-notify" ${st.notify ? 'checked' : ''}> Desktop notifications when this tab is in the background</label>
            <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
            <div class="row gap"><button class="btn sm" id="s-code">${I('key-round', 'sm')} Change access code</button><button class="btn sm" id="s-2fa">${I('shield-check', 'sm')} Security center</button></div>`,
            onOpen: b => {
                $('#s-code', b).onclick = changeCode;
                $('#s-2fa', b).onclick = () => window.open('/secure/', '_blank', 'noopener');
            },
            actions: [{ label: 'Cancel' }, {
                label: 'Save', primary: true, value: b => {
                    const n = (id, lo, hi, d) => { const x = +$(id, b).value; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
                    return {
                        bankroll: n('#s-bank', 1, 1e9, st.bankroll), riskPct: n('#s-risk', 0.1, 100, st.riskPct), kellyFrac: n('#s-kelly', 0.05, 1, st.kellyFrac),
                        minEdge: n('#s-edge', 0, 0.5, st.minEdge), brokerFee: n('#s-fee', 0, 0.5, st.brokerFee), blend: n('#s-blend', 0, 0.6, st.blend),
                        autoLock: Math.round(n('#s-lock', 1, 30, st.autoLock)), sound: $('#s-sound', b).checked, notify: $('#s-notify', b).checked,
                        dailyLossPct: n('#s-dloss', 0, 100, st.dailyLossPct), maxTrades: Math.round(n('#s-maxt', 0, 500, st.maxTrades)), coolLosses: Math.round(n('#s-cooln', 0, 20, st.coolLosses)), coolMin: n('#s-coolm', 0, 1440, st.coolMin)
                    };
                }
            }]
        });
        if (!v) return;
        Object.assign(st, v);
        if (st.notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
        TR.autoLock(st.autoLock);
        save(); $('#sizer').dataset.ready = ''; renderSizer(); renderAlerts(); renderRisk();
        K.toast('Settings saved');
    }
    async function changeCode() {
        const v = await K.modal({
            title: 'Change access code', body: `<label class="lbl">Current code</label><input class="inp" id="cc-old" type="password" autocomplete="current-password" maxlength="128">
                <label class="lbl">New code (8+ characters)</label><input class="inp" id="cc-new" type="password" autocomplete="new-password" maxlength="128">
                <label class="lbl">New code again</label><input class="inp" id="cc-new2" type="password" autocomplete="new-password" maxlength="128"><p class="err" id="cc-err" hidden></p>
                <p class="note">Other unlocked sessions will be locked.</p>`,
            actions: [{ label: 'Cancel' }, {
                label: 'Change code', primary: true, value: async b => {
                    const err = $('#cc-err', b), a = $('#cc-new', b).value;
                    if (a !== $('#cc-new2', b).value) { err.textContent = 'The new codes don’t match.'; err.hidden = false; return false; }
                    try {
                        const r = await TR.rpc('trade_change_code', { p_token: TR.token(), p_current: $('#cc-old', b).value, p_new: a });
                        if (!r.ok) { err.textContent = r.error; err.hidden = false; return false; }
                        return true;
                    } catch (e) { err.textContent = e.message; err.hidden = false; return false; }
                }
            }]
        });
        if (v) K.toast('Access code changed ✓');
    }

    // ── Keyboard ───────────────────────────────────────────────
    function keys(e) {
        if (e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey || $('.modal')) return;
        const k = e.key.toLowerCase();
        const g = { 1: 60, 2: 300, 3: 900, 4: 3600 }[k];
        if (g) return setGran(g);
        if (k === 'l') return TR.lock('locked');
        if (k === 's') return settings();
        if (k === 'j') return addJournal();
        if (k === 'a') return addAlert();
        if (k === '?') return K.modal({ title: 'Keyboard shortcuts', body: `<table class="tbl"><tbody>${[['1 – 4', 'Chart: 1m / 5m / 15m / 1h'], ['L', 'Lock now'], ['S', 'Settings'], ['J', 'Log a trade'], ['A', 'Add a price alert'], ['Wheel / drag', 'Zoom / pan the chart · double-click to reset']].map(r => `<tr><td><kbd>${r[0]}</kbd></td><td>${r[1]}</td></tr>`).join('')}</tbody></table>` });
    }
    // Keep candles readable on narrow screens (~9 px per bar minimum).
    const fitBars = n => Math.max(30, Math.min(n, Math.round(($('#cv-candles').clientWidth || 900) / 9)));
    async function setGran(g) {
        S.gran = g;
        $$('#tf button').forEach(b => b.classList.toggle('on', +b.dataset.g === g));
        chart.set({ visible: fitBars(g === 60 ? 120 : 96), offset: 0 });
        if (g > 300 && !S.series[g]) await loadSeries(g);
        chartDirty = true; renderChart();
    }


    // ══ Feature: risk guard ═══════════════════════════════════
    const guardBanner = g => `<p class="guard">${I('shield-alert', 'sm')} Risk guard: ${esc(g.reason)}${g.state === 'cool' ? ` until ${esc(new Date(g.coolUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}` : ' — no new trades today'}. Size set to 0.</p>`;
    function renderRisk() {
        const r = TA.riskStatus(S.data.journal, set(), Date.now()), st = set();
        S.risk = r;
        const bar = (v, max, bad) => `<div class="meter"><i style="left:0;width:${max > 0 ? Math.min(100, v / max * 100) : 0}%;background:${bad ? 'var(--down)' : 'var(--gold)'}"></i></div>`;
        const pill = $('#risk-state');
        pill.className = 'pill ' + (r.state === 'ok' ? 'ok' : r.state === 'cool' ? 'warn' : 'bad');
        pill.textContent = r.state === 'ok' ? 'Clear to trade' : r.state === 'cool' ? 'Cooling down' : 'Stopped for today';
        const loss = Math.max(0, -r.today.pnl);
        $('#risk').innerHTML = `${r.state !== 'ok' ? guardBanner(r) : ''}
            <div class="sig"><div>Today’s P&amp;L <b class="num ${r.today.pnl >= 0 ? 'up' : 'down'}">${usd(r.today.pnl)}</b><small>${r.limit > 0 ? `Stop at −${usd(r.limit, 0)} (${st.dailyLossPct}% of bankroll)` : 'No daily loss limit'}</small></div>${bar(loss, r.limit, loss >= r.limit && r.limit > 0)}</div>
            <div class="sig"><div>Trades today <b class="num">${r.today.trades}${st.maxTrades > 0 ? ' / ' + st.maxTrades : ''}</b><small>${st.maxTrades > 0 ? 'Overtrading cap' : 'No cap'}</small></div>${bar(r.today.trades, st.maxTrades, st.maxTrades > 0 && r.today.trades >= st.maxTrades)}</div>
            <div class="sig"><div>Losing streak <b class="num">${r.streak}</b><small>${st.coolLosses > 0 ? `${st.coolMin} min pause after ${st.coolLosses} in a row` : 'No cool-down'}</small></div>${bar(r.streak, st.coolLosses || 0, r.state === 'cool')}</div>
            <p class="note">Counts the trades you log in the journal. Change the limits in Settings (S).</p>`;
    }

    // ══ Feature: paper-trading autopilot ══════════════════════
    // Every window where the model finds an edge, it "buys" one contract at
    // the ask (fees included) and settles it at the window close — a running,
    // honest record of what following the recommendations would have made.
    function paperOpen(m, side, e, w) {
        const P = S.data.paper;
        if (P.some(t => t.start === w.start)) return;
        P.push({ id: K.uid(), start: w.start, end: w.end, t: Date.now(), ticker: m.ticker, side, price: e.price, cost: +e.cost.toFixed(4), q: +e.q.toFixed(4), open: S.win.open });
        if (P.length > 1000) P.splice(0, P.length - 1000);
        save();
    }
    function settlePaper() {
        let changed = false;
        for (const t of S.data.paper) {
            if (t.result || Date.now() < t.end + 1000) continue;
            const c = FEED.c1.find(c => c.t * 1000 === t.end - 60000);
            if (c && Date.now() > t.end + 3000) {
                const up = c.c >= t.open, won = t.side === 'yes' ? up : !up;
                t.close = c.c; t.result = won ? 'won' : 'lost'; t.pnl = +(won ? 1 - t.cost : -t.cost).toFixed(4); changed = true;
            } else if (Date.now() > t.end + 3 * 3600000) { t.result = 'void'; changed = true; }
        }
        if (changed) save();
    }
    let paperSpark = null;
    function renderPaper() {
        const done = S.data.paper.filter(t => t.result === 'won' || t.result === 'lost').sort((a, b) => a.start - b.start);
        const open = S.data.paper.filter(t => !t.result);
        const wins = done.filter(t => t.result === 'won').length;
        const pnl = TA.sum(done.map(t => t.pnl)), staked = TA.sum(done.map(t => t.cost));
        const avgEdge = done.length ? TA.mean(done.map(t => t.q - t.price)) : NaN;
        $('#paper-stats').innerHTML = `<div class="win-grid num">
            <div class="kv"><small>Picks settled</small><b>${done.length}</b></div>
            <div class="kv"><small>Win rate</small><b>${done.length ? pct(wins / done.length, 0) : '—'}</b></div>
            <div class="kv"><small>P&amp;L / contract</small><b class="${pnl >= 0 ? 'up' : 'down'}">${done.length ? usd(pnl) : '—'}</b></div>
            <div class="kv"><small>ROI</small><b class="${pnl >= 0 ? 'up' : 'down'}">${staked ? signed(pnl / staked, v => pct(v, 1)) : '—'}</b></div>
            <div class="kv"><small>Avg model edge</small><b>${isFinite(avgEdge) ? signed(avgEdge, cents) : '—'}</b></div>
            <div class="kv"><small>Open</small><b>${open.length ? open.map(t => (t.side === 'yes' ? 'UP ' : 'DOWN ') + cents(t.price)).join(', ') : '—'}</b></div></div>`;
        // Equity curve, scaled into 0–1 for the sparkline.
        let eq = 0; const pts = done.map(t => (eq += t.pnl));
        const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
        if (!paperSpark) paperSpark = CH.spark($('#cv-paper'));
        paperSpark.set(pts.length > 1 ? pts.map((v, i) => ({ x: i / (pts.length - 1), y: (v - lo) / span })) : []);
        $('#paper-list').innerHTML = S.data.paper.slice(-8).reverse().map(t => `<div class="sig"><div><b>${t.side === 'yes' ? 'UP' : 'DOWN'} @ ${cents(t.price)}</b> <span class="dim num">model ${pct(t.q, 0)}</span><small>${esc(etTime(t.start))}–${esc(etTime(t.end))} ET · open ${fmt(t.open, 0)}${t.close ? ' → ' + fmt(t.close, 0) : ''}</small></div><div style="text-align:right" class="num">${t.result === 'won' || t.result === 'lost' ? `<b class="${t.pnl >= 0 ? 'up' : 'down'}">${usd(t.pnl)}</b>` : `<span class="pill">${t.result === 'void' ? 'no data' : 'open'}</span>`}</div></div>`).join('') || '<p class="empty">The autopilot logs the model’s pick in each window that has an edge. Keep the terminal open to build a record.</p>';
    }

    // ══ Feature: multi-timeframe confluence ═══════════════════
    function renderMtf() {
        const cf = TA.confluence([
            { label: '1m', candles: FEED.c1.slice(-120) },
            { label: '5m', candles: TA.resample(FEED.c1, 300).slice(-120) },
            { label: '15m', candles: (S.series[900] || []).slice(-120) },
            { label: '1h', candles: (S.series[3600] || []).slice(-120) }
        ]);
        S.mtf = cf;
        const meter = s => { const w = Math.abs(s) * 50; return `<div class="meter"><i style="${s >= 0 ? `left:50%;width:${w}%;background:var(--up)` : `left:${50 - w}%;width:${w}%;background:var(--down)`}"></i></div>`; };
        const pill = $('#mtf-sum');
        pill.className = 'pill ' + (cf.agree >= 3 && cf.side !== 'flat' ? (cf.side === 'up' ? 'ok' : 'bad') : '');
        pill.textContent = cf.total ? (cf.side === 'flat' ? 'Mixed' : `${cf.agree}/${cf.total} ${cf.side === 'up' ? 'bullish' : 'bearish'}`) : '—';
        $('#mtf').innerHTML = cf.rows.map(r => `<div class="sig"><div><b>${r.label}</b> <span class="${r.dir === 'up' ? 'up' : r.dir === 'down' ? 'down' : 'dim'}">${r.dir === 'up' ? '▲ up' : r.dir === 'down' ? '▼ down' : '◆ flat'}</span> <span class="dim num">RSI ${fmt(r.rsi, 0)}</span></div>${meter(r.score)}</div>`).join('') +
            `<p class="note">${cf.agree >= 3 && cf.side !== 'flat' ? `Timeframes line up ${cf.side === 'up' ? 'bullish' : 'bearish'} — ${cf.side === 'up' ? 'UP' : 'DOWN'} picks have the wind behind them.` : 'Timeframes disagree — expect chop; demand more edge.'}</p>`;
    }

    // ══ Feature: key levels & order-book walls ════════════════
    function renderLevels() {
        if (!FEED.last) return;
        const px = FEED.last.price;
        const lv = TA.keyLevels(FEED.c1, S.series[900] || [], Date.now());
        const walls = TA.walls(FEED.book, px).map(w => ({ name: (w.side === 'bid' ? 'Bid wall ' : 'Ask wall ') + fmt(w.size, 2) + ' ₿', price: w.price, kind: 'wall-' + w.side }));
        S.levels = [...lv, ...walls];
        chartDirty = true;
        const rows = S.levels.slice().sort((a, b) => b.price - a.price);
        const nearest = rows.reduce((m, l) => (Math.abs(l.price - px) < Math.abs((m || { price: Infinity }).price - px) ? l : m), null);
        $('#levels').innerHTML = rows.length ? `<table class="tbl num"><thead><tr><th>Level</th><th>Price</th><th>Distance</th></tr></thead><tbody>${rows.map(l => `<tr class="${l === nearest ? 'hl' : ''}"><td>${l.kind && l.kind.startsWith('wall') ? (l.kind === 'wall-bid' ? '🟩 ' : '🟥 ') : ''}${esc(l.name)}</td><td>${fmt(l.price, l.kind && l.kind.startsWith('wall') ? 2 : 0)}</td><td class="${l.price >= px ? 'down' : 'up'}">${signed(l.price - px, v => fmt(v, 0))}</td></tr>`).join('')}</tbody></table><p class="note">Walls are resting orders ≥ 4× the typical size within ±0.6%. Price often stalls at these — and S/R near the strike makes a window harder to call.</p>` : '<p class="empty">Gathering levels…</p>';
    }

    // ══ Feature: instant backtest & calibration ═══════════════
    function renderBacktest() {
        const bt = TA.backtest(FEED.c1);
        const box = $('#backtest');
        if (!bt.n) { box.innerHTML = '<p class="empty">Needs a few hours of 1-minute history…</p>'; return; }
        $('#bt-sum').textContent = `${Math.round(bt.windows)} windows`;
        box.innerHTML = `<div class="win-grid num">
            <div class="kv"><small>Hit rate</small><b>${pct(bt.hit, 0)}</b></div>
            <div class="kv"><small>Brier score</small><b class="${bt.brier < 0.2 ? 'up' : bt.brier > 0.24 ? 'down' : ''}">${fmt(bt.brier, 3)}</b></div>
            <div class="kv"><small>Calls tested</small><b>${bt.n}</b></div></div>
            <table class="tbl num" style="margin-top:8px"><thead><tr><th>Model said</th><th>Calls</th><th>Right</th><th>Calibration</th></tr></thead><tbody>${bt.buckets.map(b => {
                const gap = b.act - b.pred;
                return `<tr><td>${pct(b.lo, 0)}–${pct(b.hi, 0)}</td><td>${b.n}</td><td>${pct(b.act, 0)}</td><td class="${Math.abs(gap) < 0.07 ? 'up' : gap < 0 ? 'down' : 'dim'}">${Math.abs(gap) < 0.07 ? 'on target' : gap < 0 ? 'over-confident' : 'under-confident'}</td></tr>`;
            }).join('')}</tbody></table>
            <p class="note">Replays the volatility model at minutes 5 and 10 of every complete window in the last ~20 h. Brier 0.250 = coin flip; lower is better. If a band says over-confident, ask for more edge there.</p>`;
    }

    // ── Boot ───────────────────────────────────────────────────
    async function boot() {
        const g = await TR.guard();
        S.role = g.role;
        try {
            const d = await TR.rpc('trade_get_data', { p_token: TR.token() });
            if (d && typeof d === 'object') {
                S.data.settings = { ...DEFAULTS, ...(d.settings || {}) };
                ['journal', 'alerts', 'scorecard', 'paper'].forEach(k => { if (Array.isArray(d[k])) S.data[k] = d[k]; });
            }
        } catch (e) { K.toast('Couldn’t load your saved data: ' + e.message, 4000); }
        TR.autoLock(set().autoLock);

        $('#boot').hidden = true; $('#app').hidden = false;
        $('#btn-lock').innerHTML = I('lock'); $('#btn-lock').onclick = () => TR.lock('locked');
        $('#btn-settings').innerHTML = I('settings'); $('#btn-settings').onclick = settings;
        if (S.role === 'owner') { const a = $('#admin-link'); a.hidden = false; a.innerHTML = I('users'); }
        $('#legend').innerHTML = OV.map(o => `<button data-ov="${o.key}" class="${S.ov[o.key] ? 'on' : ''}"><i style="background:${o.color}"></i>${o.label}</button>`).join('');
        $('#legend').onclick = e => { const b = e.target.closest('[data-ov]'); if (!b) return; S.ov[b.dataset.ov] = !S.ov[b.dataset.ov]; b.classList.toggle('on'); chartDirty = true; renderChart(); };
        $('#tf').onclick = e => { const b = e.target.closest('[data-g]'); if (b) setGran(+b.dataset.g); };
        $('#drange').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; $$('#drange button').forEach(x => x.classList.toggle('on', x === b)); depth.set({ range: +b.dataset.r }); };
        $('#sz-side').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; S.sizeSide = b.dataset.s; $$('#sz-side button').forEach(x => x.classList.toggle('on', x === b)); $('#sizer').dataset.ready = ''; renderSizer(); };
        $('#btn-log-rec').onclick = () => { const r = S.rec; if (!r) return addJournal(); addJournal({ kind: 'contract', side: r.side, price: r.price > 0 ? r.price : '', qty: r.qty || '', q: r.q, label: r.label }); };
        $('#btn-jadd').onclick = () => addJournal();
        $('#btn-jcsv').onclick = journalCsv;
        $('#btn-aadd').onclick = addAlert;
        document.addEventListener('keydown', keys);

        chart = CH.candles($('#cv-candles'), { onHover: tip });
        depth = CH.depth($('#cv-depth'), { onHover: d => { $('#dtip').textContent = d ? `${fmt(d.price, 0)} (${signed(d.pct, v => fmt(v, 2) + '%')}) · ${fmt(d.cum, 2)} ₿ ${d.side === 'bid' ? 'bid' : 'offered'}` : ''; } });
        spark = CH.spark($('#cv-ptrack'));
        chart.set({ visible: fitBars(96) });

        FEED.on('status', feedPill);
        FEED.on('tick', t => { header(t); if (!S.sizerFilled) { S.sizerFilled = true; $('#sizer').dataset.ready = ''; renderSizer(); } checkAlerts(t.price); [900, 3600].forEach(g => liveBar(g, t.price)); chartDirty = true; });
        FEED.on('trade', onTrade);
        FEED.on('book', renderBook);
        FEED.on('candles', () => { chartDirty = true; });
        renderJournal(); renderAlerts();

        await Promise.all([FEED.start(), loadSeries(900), loadSeries(3600), loadMarkets()]);
        renderSizer();

        // Render loops: chart & tape 4×/s, analysis 1×/s, contracts every 5 s, candles every minute.
        setInterval(() => { renderChart(); renderTape(); feedPill(); }, 250);
        const analyse = () => {
            renderClock();
            S.risk = TA.riskStatus(S.data.journal, set(), Date.now());
            const m = compute();
            S.model = m;
            const ranked = renderMarkets(m);
            renderWindow(m); renderRec(m, ranked); renderSignals(m); renderLadder(m);
        };
        analyse(); setInterval(analyse, 1000);
        renderHistory(); setInterval(renderHistory, 15000);
        const slow = () => { settlePaper(); renderPaper(); renderRisk(); renderMtf(); renderLevels(); };
        slow(); setInterval(slow, 5000);
        renderBacktest(); setInterval(renderBacktest, 60000);
        setInterval(loadMarkets, 5000);
        setInterval(() => { if (!document.hidden) Promise.all([loadSeries(900), loadSeries(3600)]).then(() => { chartDirty = true; }); }, 60000);
    }

    const run = () => boot().catch(e => { console.error(e); K.toast(e.message, 6000); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
