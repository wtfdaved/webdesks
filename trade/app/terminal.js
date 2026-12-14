// ═══════════════════════════════════════════════════════════════
// WebDesks Trade — the BTC 15-minute terminal.
// Wires FEED (live data) → TA (analysis) → the panels.
// Open to everyone: guests get the basic panels (their preferences stay on
// this device); signed-in accounts get every tool, and their settings,
// journal, alerts and labs are saved to the account (trade_my_data /
// trade_my_data_put). No access code.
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

    const DEFAULTS = { breakMin: 60, bankroll: 1000, riskPct: 2, brokerFee: 0.01, minEdge: 0.04, kellyFrac: 0.25, autoLock: 15, sound: true, notify: false, blend: 0.25, endAlert: true, edgeAlert: true, dailyLossPct: 5, maxTrades: 12, coolLosses: 3, coolMin: 30, dailyGoal: 0, autoCal: true, seasonal: true, consensus: false, selfLearn: true, tabTitle: true, bookGroup: 1, ov: { ema9: true, ema21: true, vwap: false, bb: false, levels: true } };
    const S = {
        role: 'member', guest: true, data: { settings: { ...DEFAULTS, ov: { ...DEFAULTS.ov } }, journal: [], alerts: [], scorecard: [], paper: [] },
        gran: 900, series: {}, settledMk: [], settles: new Map(), avg: null, volProf: null, cal: null,
        markets: [], mkErr: '', trades: [], ptrack: [], win: null, model: null, rec: null, lastBestKey: '', sizeSide: 'long'
    };
    const set = () => S.data.settings;
    const ov = () => set().ov || (set().ov = { ...DEFAULTS.ov });

    // ── Persistence ────────────────────────────────────────────
    // Accounts: saved to the account. Guests: preferences on this device only.
    const GUEST_KEY = 'wdTradeGuest';
    const readGuest = () => { try { const d = JSON.parse(localStorage.getItem(GUEST_KEY) || 'null'); return d && typeof d === 'object' && !Array.isArray(d) ? d : null; } catch (e) { return null; } };
    const save = K.debounce(async () => {
        if (S.guest) { try { localStorage.setItem(GUEST_KEY, JSON.stringify({ settings: S.data.settings })); } catch (e) { } return; }
        try { await TR.rpc('trade_my_data_put', { p_data: S.data }); }
        catch (e) { K.toast(e.code === '28000' ? 'Signed out — sign in again to keep saving.' : 'Couldn’t save: ' + e.message, 4000); }
    }, 1200);

    // ── Guests: member tools are one free account away ─────────
    // Basic panels (no account): price, chart, window, forecast, contracts,
    // order book, depth, tape, ladder, levels, signals, confluence, history,
    // health. Everything else is a member tool.
    const MEMBER_PANELS = new Set(['rec', 'position', 'checklist', 'kbook', 'kflow', 'hourly', 'heat', 'flips', 'kscore', 'whatif', 'timing', 'vol', 'outlook', 'backtest', 'journal', 'recap', 'lab', 'calendar', 'discipline', 'edge', 'paper', 'ticket', 'risk', 'sizer', 'alerts']);
    const NEXT = encodeURIComponent('/trade/app/');
    const joinUrl = () => `/login?next=${NEXT}&mode=signup`, signInUrl = () => `/login?next=${NEXT}`;
    function joinPrompt(what) {
        if (S.blocked) return K.toast('Trade’s member tools aren’t available on your account.', 5000);
        K.modal({
            title: what ? `${what} is a member tool` : 'Get every tool — free', wide: true,
            body: `<p style="margin-top:0">You’re using the free basic terminal: live price, chart, window clock, the model’s odds, contracts, order book and signals. A <b>free WebDesks account</b> adds:</p>
                <ul class="terms-list"><li><b>Best position now</b>, the pre-trade checklist and the trade ticket</li><li><b>Journal</b> that settles itself, P&amp;L calendar, edge report and daily recap by email</li><li><b>Alerts</b> — price, probability, flip and contract-price alerts</li><li><b>Kalshi order book &amp; flow</b>, hourly strikes and model vs market</li><li><b>Labs</b> — paper autopilot, backtest, strategy and self-learning model lab</li><li>Risk guard, position sizer, goals — all saved to your account on every device</li></ul>
                <p class="small dim">No access code, no card. Your current layout and preferences come with you.</p>`,
            actions: [{ label: 'Sign in', value: 'in' }, { label: 'Create free account', primary: true, value: 'up' }]
        }).then(v => { if (v === 'up') location.href = joinUrl(); else if (v === 'in') location.href = signInUrl(); });
    }
    // Wrap an action that needs an account.
    const member = (fn, what) => (...a) => (S.guest || S.blocked ? joinPrompt(what) : fn(...a));
    function lockPanels() {
        $$('[data-p]').forEach(el => {
            if (!MEMBER_PANELS.has(el.dataset.p) || $('.pn-lock', el)) return;
            el.classList.add('pn-locked');
            const body = $('.pn-b', el) || el;
            body.setAttribute('aria-hidden', 'true');
            const blurb = (window.LEARN && LEARN.PANEL && LEARN.PANEL[el.dataset.p]) || '';
            const ov = h(`<div class="pn-lock"><span class="pn-lock-ic">${I('lock', 'sm')}</span><b>${esc(el.dataset.title || '')}</b><p>${esc(blurb.split(/(?<=\.)\s/)[0] || 'A member tool.')}</p><div class="row gap"><a class="btn sm primary" href="${joinUrl()}">Create free account</a><a class="btn sm" href="${signInUrl()}">Sign in</a></div></div>`);
            el.appendChild(ov);
        });
    }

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
        if (set().tabTitle === false) document.title = `${fmt(t.price, 0)} · BTC · WebDesks Trade`;   // the live title (call + time left) is set by tabTitle()
        if (t.open24) { const c = t.price / t.open24 - 1, el = $('#chg'); el.className = 'chg num ' + (c >= 0 ? 'cu' : 'cd'); el.innerHTML = `${esc(signed(c, v => pct(v, 2)))}<span class="chg-24"> 24h</span>`; }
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
        el.querySelector('em').textContent = st === 'live' ? 'Live' + lat : st === 'stale' ? 'Stale' : st === 'down' ? 'Retry' : '…';
        $('#chart-src').textContent = FEED.src ? 'Data: ' + FEED.src : '';
        $('#book-src').textContent = FEED.src || '';
    }

    // ── Candle chart ───────────────────────────────────────────
    let chart;
    const OV = [
        { key: 'ema9', label: 'EMA 9', color: '#ffbd59' },
        { key: 'ema21', label: 'EMA 21', color: '#7d95ff' },
        { key: 'vwap', label: 'VWAP', color: '#d48cff' },
        { key: 'bb', label: 'Bollinger', color: 'rgba(255,255,255,.5)' },
        { key: 'levels', label: 'Levels & walls', color: '#5fd1c9' }
    ];
    function seriesFor(g) {
        if (g === 60) return FEED.c1;
        if (g === 300) return TA.resample(FEED.c1, 300);
        return S.series[g] || [];
    }
    async function loadSeries(g) {
        if (g <= 300) return;
        const rows = await FEED.candles(g, g === 900 ? 4 : 1).catch(() => []);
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
        const d = seriesFor(S.gran), o = ov();
        const closes = d.map(c => c.c);
        // VWAP anchored at the start of the UTC day (whole range for 1h bars).
        const dayStart = Math.floor(Date.now() / 86400000) * 86400;
        const anchor = S.gran >= 3600 ? 0 : Math.max(0, d.findIndex(c => c.t >= dayStart));
        const vw = new Array(anchor).fill(NaN).concat(TA.vwap(d.slice(anchor)));
        const bb = TA.bollinger(closes, 20, 2);
        const overlays = [
            { key: 'bb', on: o.bb, band: [bb.upper, bb.lower], fit: false },
            { key: 'bbm', color: 'rgba(255,255,255,.22)', dash: [2, 4], width: 1, on: o.bb, values: bb.mid, fit: false },
            { key: 'vwap', color: '#d48cff', dash: [6, 4], width: 1.3, on: o.vwap, values: vw, fit: false },
            { key: 'ema21', color: '#7d95ff', width: 1.5, on: o.ema21, values: TA.ema(closes, 21) },
            { key: 'ema9', color: '#ffbd59', width: 1.5, on: o.ema9, values: TA.ema(closes, 9) }
        ];
        const lines = [];
        if (S.win && S.win.open) lines.push({ kind: 'open', price: S.win.open, color: '#6f8cff', ink: '#fff', label: 'STRIKE · WINDOW OPEN' });
        // Only the levels that matter right now: the 4 nearest, plus the biggest wall per side.
        const px0 = FEED.last ? FEED.last.price : 0, isWall = l => l.kind && l.kind.startsWith('wall');
        const narrow = ($('#cv-candles').clientWidth || 900) < 620;
        const near = (S.levels || []).filter(l => !isWall(l)).sort((a, b) => Math.abs(a.price - px0) - Math.abs(b.price - px0)).slice(0, narrow ? 2 : 4);
        const bigWall = side => (S.levels || []).filter(l => l.kind === 'wall-' + side).sort((a, b) => (b.weight || 0) - (a.weight || 0))[0];
        if (o.levels) [...near, ...(narrow ? [] : [bigWall('bid'), bigWall('ask')])].filter(Boolean).forEach(l => {
            const wall = l.kind && l.kind.startsWith('wall');
            lines.push({ kind: wall ? 'wall' : 'level', price: l.price, weight: l.weight, label: l.name, color: l.kind === 'wall-bid' ? '#34d27b' : l.kind === 'wall-ask' ? '#ff5b5b' : '#5fd1c9' });
        });
        S.data.alerts.filter(a => a.on && a.kind !== 'contract').forEach(a => lines.push({ kind: 'alert', price: a.price, color: '#ffbd59', ink: '#1d1916' }));
        if (FEED.last) {
            // Tag colour follows the current candle (up/down on its open), not each tick.
            const lc = d[d.length - 1], up = lc ? FEED.last.price >= lc.o : true;
            const barEnd = (Math.floor(Date.now() / 1000 / S.gran) + 1) * S.gran;
            lines.push({ kind: 'last', price: FEED.last.price, color: up ? '#34d27b' : '#ff5b5b', ink: '#0d1410', sub: mmss((barEnd - Date.now() / 1000) / 60) });
        }
        chart.set({ data: d, overlays, lines, gran: S.gran, window: S.win ? { start: S.win.start, end: S.win.end } : null });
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
    const fmtSize = v => (v >= 0.0001 ? fmt(v, 4) : v > 0 ? '<0.0001' : '0');
    // Group price levels into buckets of g dollars (bids round down, asks up).
    function grouped(levels, g, side) {
        if (!(g > 0.01)) return levels.slice(0, LEVELS).map(x => [x[0], x[1]]);
        const out = [];
        for (const [p, sz] of levels) {
            const k = side === 'b' ? Math.floor(p / g + 1e-9) * g : Math.ceil(p / g - 1e-9) * g;
            const last = out[out.length - 1];
            if (last && last[0] === k) last[1] += sz;
            else { if (out.length === LEVELS) break; out.push([k, sz]); }
        }
        return out;
    }
    function bookShell() {
        const side = (cls, title) => `<div class="lad ${cls}"><div class="lad-h"><span>${title}</span><span>Size</span><span>Total</span></div>${Array.from({ length: LEVELS }, () => '<div class="lad-r"><i></i><span></span><span></span><span></span></div>').join('')}</div>`;
        $('#book').innerHTML = side('b', 'Bid') + side('a', 'Ask');
    }
    // Each row has its own size bar (one level, not the running total). The
    // bars glide to their new length and the scale only drifts, so nothing
    // blinks when the book refreshes.
    let bookScale = 0;
    function renderBook(b) {
        depth.set({ bids: b.bids, asks: b.asks });
        if (!$('#book .lad')) bookShell();
        const g = set().bookGroup || 1, dp = g >= 1 ? 0 : 2;
        const bids = grouped(b.bids, g, 'b'), asks = grouped(b.asks, g, 'a');
        const mxNow = Math.max(1e-9, ...bids.map(x => x[1]), ...asks.map(x => x[1]));
        bookScale = bookScale ? Math.max(mxNow * 0.6, bookScale * 0.85 + mxNow * 0.15) : mxNow;
        const fill = (cls, arr) => { let cum = 0; $$(`#book .lad.${cls} .lad-r`).forEach((row, i) => {
            const x = arr[i], sp = row.children;
            if (!x) { sp[1].textContent = sp[2].textContent = sp[3].textContent = ''; sp[0].style.transform = 'scaleX(0)'; return; }
            cum += x[1];
            sp[1].textContent = fmt(x[0], dp); sp[2].textContent = fmtSize(x[1]); sp[3].textContent = fmt(cum, 3);
            sp[0].style.transform = `scaleX(${Math.min(1, x[1] / bookScale).toFixed(3)})`;
        }); };
        fill('b', bids); fill('a', asks);
        if (b.bids[0] && b.asks[0]) $('#book-spr').textContent = 'Spread ' + usd(b.asks[0][0] - b.bids[0][0]);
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
        const rows = S.trades.slice(0, 14);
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
        trackFlip(w, price, op.price, now);
        const closes = FEED.c1.map(c => c.c);
        if (closes.length) closes[closes.length - 1] = price;
        let ewma = TA.ewmaVol(closes.slice(-240));
        if (!(ewma > 0)) ewma = 0.0008;
        ewma = Math.max(ewma, 0.00015);
        // Forecast σ: live EWMA blended with what this time of day usually does.
        const sigma = set().seasonal ? Math.max(TA.blendSigma(ewma, S.volProf, now), 0.00015) : ewma;
        const cal = set().autoCal ? S.cal : null;
        const sigs = TA.signals({ closes1m: closes, candles1m: FEED.c1, price, book: FEED.book, flow: flow(), sigma });
        const score = TA.composite(sigs);
        const drift = TA.driftFrom(score, sigma);
        // Inside the settlement minute, use the part of the average already seen.
        const avg = S.avg && S.avg.end === w.end && S.avg.samples.length ? TA.mean(S.avg.samples) : NaN;
        const inAvg = w.left <= 1;
        // The model, step by step (each step is shown in the forecast's breakdown):
        // price & volatility → + signals → + self-calibration → + self-learning → + history.
        const pA = TA.probAbove(price, op.price, w.left, sigma), pB = TA.probAbove(price, op.price, w.left, sigma, drift), pC = TA.calibrate(pB, cal);
        const L = learnState(), learnOn = !!(L && L.promoted && set().selfLearn !== false);
        const lc = closes.slice(-241);
        const learnP = (K, minutes) => TA.learnPredict(L.w, TA.learnFeatures(TA.probAbove(price, K, minutes, sigma), minutes, lc, sigma, ewma));
        const pLearn = L && w.left >= 1 ? learnP(op.price, w.left) : NaN;
        const pSettle = inAvg ? TA.settleProb(avg, w.left * 60, price, op.price, sigma, drift) : NaN;
        const pModelBase = inAvg ? pSettle : pC;
        const pModel = inAvg ? pSettle : learnOn && isFinite(pLearn) ? pLearn : pC;
        const emp = TA.empiricalAbove(closes, price, op.price, w.left);
        const blend = isFinite(emp.p) && w.left >= 1 ? set().blend : 0;
        const mix = p => TA.clamp(blend ? (1 - blend) * p + blend * emp.p : p, 0.001, 0.999);
        const pRaw = mix(pModel), pBase = mix(pModelBase), pL = isFinite(pLearn) ? mix(pLearn) : NaN;
        // Consensus: lean the odds toward the market by the weight the scoreboard found best.
        const mk0 = curMarket(w), mid0 = midOf(mk0);
        const pCons = TA.consensus(pRaw, mid0, S.consW);
        const pUp = set().consensus && !inAvg ? pCons : pRaw;
        const probAt = (K, minutes = w.left) => {
            // The learned correction was trained on 15-minute windows, so it is only used inside one.
            const pm = learnOn && minutes >= 1 && minutes <= 15 ? learnP(K, minutes) : TA.calibrate(TA.probAbove(price, K, minutes, sigma, drift), cal);
            if (!blend) return pm;
            const e = TA.empiricalAbove(closes, price, K, minutes);
            return isFinite(e.p) ? (1 - blend) * pm + blend * e.p : pm;
        };
        const atr = TA.atr(FEED.c1.slice(-60), 14);
        const steps = inAvg ? [] : [
            { k: 'Price vs strike, time left & volatility', p: pA, tip: 'Pure maths: how far price is from the strike, how much time is left and how much BTC usually moves.' },
            { k: 'Signals (trend, momentum, order flow)', p: pB, tip: 'The indicators nudge the expected direction (drift).' },
            ...(cal && cal.use ? [{ k: 'Self-calibration', p: pC, tip: 'Adjusted by how over- or under-confident the backtest showed it to be.' }] : []),
            ...(learnOn ? [{ k: 'Self-learning', p: pLearn, tip: 'The learned correction from settled windows (only used once it tests better).' }] : []),
            ...(blend ? [{ k: 'Similar past stretches', p: pRaw, tip: 'Blended with what actually happened in similar situations in recent history.' }] : []),
            ...(set().consensus && isFinite(mid0) ? [{ k: 'Consensus with the market', p: pCons, tip: 'Leaned toward the Kalshi price by the scoreboard’s best weight.' }] : [])
        ];
        const model = { now, w, price, sigma, ewma, cal, avg, inAvg, sigs, score, drift, pModel, emp, pUp, pRaw, pCons, pMkt: mid0, probAt, pBase, pL, pLearn, learnOn, steps, atr1m: atr[atr.length - 1], regime: TA.regime(ewma, S.volProf, now) };
        // P(up) track for the sparkline + scorecard snapshots.
        if (!S.ptrack.length || S.ptrack[0].start !== w.start) S.ptrack = [{ start: w.start }];
        S.ptrack.push({ x: w.elapsed / 15, y: pUp, m: mid0, d: price - op.price });
        if (S.ptrack.length > 1000) S.ptrack.splice(1, 1);
        snap(w, pRaw, op.price, mid0);
        model.flip = flipInfo(model);
        return model;
    }

    // ── Scorecard: how well does the model call windows? ───────
    function snap(w, p, open, mid) {
        const sc = S.data.scorecard;
        let r = sc.find(x => x.start === w.start);
        if (!r) { r = { start: w.start, open }; sc.push(r); if (sc.length > 300) sc.splice(0, sc.length - 300); }
        r.open = open;
        if (w.elapsed >= 5 && r.p5 == null) { r.p5 = +p.toFixed(4); if (isFinite(mid)) r.m5 = +mid.toFixed(4); save(); }
        if (w.elapsed >= 10 && r.p10 == null) { r.p10 = +p.toFixed(4); if (isFinite(mid)) r.m10 = +mid.toFixed(4); save(); }
    }
    function onWindowEnd(win, price) {
        if (S.avg && S.avg.end === win.end && S.avg.samples.length >= 20) S.settles.set(win.end, TA.mean(S.avg.samples));
        const r = S.data.scorecard.find(x => x.start === win.start);
        const est = S.settles.get(win.end);
        const c = FEED.c1.find(c => c.t * 1000 === win.end - 60000);
        if (r) {
            r.close = isFinite(est) ? est : c ? TA.settleEstimate(null, c) : price; r.up = r.close >= r.open;
            if (S.flip && S.flip.start === win.start) { r.x3 = flipsSince(S.flip, win.end - 180000); r.x5 = flipsSince(S.flip, win.end - 300000); }
            save();
        }
        S.lastBestKey = '';
        setTimeout(settleAll, 3000);
    }
    const curMarket = w => S.markets.find(m => /15M/i.test(m.ticker) && Math.abs(Date.parse(m.close_time) - w.end) < 90000);
    const midOf = mk => (mk && mk.yes_bid > 0 && mk.yes_ask > 0 ? (mk.yes_bid + mk.yes_ask) / 2 : NaN);
    // Per-second samples of the price through each window's settlement minute
    // (gaps filled with the last price), so the average is time-weighted.
    function sampleAvg(price, nowMs) {
        const w = TA.windowOf(nowMs);
        if (w.left > 1) return;
        if (!S.avg || S.avg.end !== w.end) S.avg = { end: w.end, samples: [], sec: -1, last: price };
        const A = S.avg, sec = Math.floor(nowMs / 1000);
        if (sec === A.sec) { A.last = price; return; }
        if (A.sec >= 0) for (let k = A.sec + 1; k < sec && A.samples.length < 60; k++) A.samples.push(A.last);
        if (A.samples.length < 60) A.samples.push(price);
        A.sec = sec; A.last = price;
    }

    // ── Settling trades automatically ──────────────────────────
    // Official result from the exchange when it is published (matched by
    // ticker, or by the 15-minute contract closing at that time); until then
    // our own estimate of the settlement average. Estimates are re-checked
    // against the official result and corrected if they differ.
    function windowResult(end, strike, ticker) {
        const off = S.settledMk.find(m => (ticker && m.ticker === ticker) || (/15M/i.test(m.ticker) && Math.abs(Date.parse(m.close_time) - end) < 60000));
        if (off && (off.result === 'yes' || off.result === 'no')) return { up: off.result === 'yes', value: off.expiration_value, src: 'official' };
        if (Date.now() < end + 2500 || !(strike > 0)) return null;
        let est = S.settles.get(end);
        if (!isFinite(est)) { const c = FEED.c1.find(c => c.t * 1000 === end - 60000); est = c ? TA.settleEstimate(null, c) : NaN; }
        return isFinite(est) ? { up: est >= strike, value: est, src: 'estimate' } : null;
    }
    const tEnd = t => t.end || (t.window ? t.window + 900000 : t.start ? t.start + 900000 : 0);
    function settleAll() {
        const now = Date.now();
        let changed = false;
        const one = (t, paper) => {
            const end = tEnd(t);
            if (!end || now < end + 2500 || (t.kind && t.kind !== 'contract')) return;
            if (t.result === 'void' || t.src === 'official') return;
            if (t.result && !paper && (!t.src || t.src === 'manual')) return;      // you settled it yourself
            if (t.result && now > end + 12 * 3600000) return;                      // stop re-checking old estimates
            const r = windowResult(end, t.strike || t.open, t.ticker);
            if (!r) { if (!t.result && now > end + 3 * 3600000) { t.result = 'void'; changed = true; } return; }
            const res = (t.side === 'yes') === r.up ? 'won' : 'lost';
            if (t.result === res && t.src === r.src) return;
            const flipped = t.result && t.result !== res;
            t.result = res; t.src = r.src; t.settledAt = t.settledAt || now; changed = true;
            if (isFinite(r.value)) t.close = +(+r.value).toFixed(2);
            if (paper) t.pnl = +(res === 'won' ? 1 - t.cost : -t.cost).toFixed(4);
            else {
                const p = TA.pnlOf(t);
                K.toast(`${flipped ? 'Corrected: ' : ''}${t.label || 'Trade'} ${res === 'won' ? 'won' : 'lost'} ${usd(p)}${r.src === 'official' ? ' · official' : ' · estimate, confirming'}`, 5000);
                if (!flipped) beep(res === 'won' ? 990 : 440, 180);
            }
        };
        S.data.journal.forEach(j => one(j, false));
        S.data.paper.forEach(t => one(t, true));
        if (changed) { save(); renderJournal(); renderRisk(); renderPaper(); renderEdge(); }
    }
    // Official results: fetched while any trade is waiting on one.
    async function loadSettled() {
        const now = Date.now();
        const waiting = [...S.data.journal, ...S.data.paper].some(t => (t.kind || 'contract') === 'contract' && tEnd(t) && now > tEnd(t) && now < tEnd(t) + 12 * 3600000 && t.src !== 'official' && t.result !== 'void' && !(t.result && t.src === 'manual'));
        // Also every 5 minutes for the model-vs-market scoreboard.
        if (document.hidden || (!waiting && now - (S.settledAt || 0) < 300000)) return;
        S.settledAt = now;
        try { S.settledMk = await FEED.markets('settled'); S.ts.st = Date.now(); settleAll(); } catch (e) { }
    }
    // Spot trades with a stop or target close themselves when price gets there.
    function spotExits(price) {
        let changed = false;
        for (const j of S.data.journal) {
            if (j.kind !== 'spot' || j.exit > 0 || !(j.stop > 0 || j.target > 0)) continue;
            const long = j.side !== 'short';
            const stop = j.stop > 0 && (long ? price <= j.stop : price >= j.stop), tgt = j.target > 0 && (long ? price >= j.target : price <= j.target);
            if (!stop && !tgt) continue;
            j.exit = stop ? j.stop : j.target; j.exitWhy = stop ? 'stop' : 'target'; j.src = 'auto'; j.settledAt = Date.now(); changed = true;
            K.toast(`${j.label} hit its ${j.exitWhy} at ${fmt(j.exit, 0)} · ${usd(TA.pnlOf(j))}`, 5000); beep(stop ? 440 : 990, 180);
        }
        if (changed) { save(); renderJournal(); renderRisk(); renderEdge(); }
    }

    // ── Contracts ──────────────────────────────────────────────
    const probYesRaw = (m, model) => {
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
    const probYes = (m, model) => {
        const p = probYesRaw(m, model);
        if (!set().consensus || !isFinite(p)) return p;
        return TA.consensus(p, midOf(m), S.consW);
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
            S.mkErr = ''; S.ts.mk = Date.now();
        } catch (e) {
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
    // The top reasons stay visible; the rest fold away (kept open if you open them),
    // so the tile stays the same size and fits beside the chart.
    S.whyOpen = false;
    const whyList = items => `<ul class="why">${items.slice(0, 2).map(x => `<li>${x}</li>`).join('')}</ul>${items.length > 2 ? `<details class="why-more" ${S.whyOpen ? 'open' : ''}><summary>${S.whyOpen ? 'Fewer reasons' : `${items.length - 2} more reasons`}</summary><ul class="why">${items.slice(2).map(x => `<li>${x}</li>`).join('')}</ul></details>` : ''}`;
    document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('fc-more')) S.fcMore = e.target.open; }, true);
    document.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('why-more')) { S.whyOpen = e.target.open; const sm = e.target.querySelector('summary'); if (sm) sm.textContent = S.whyOpen ? 'Fewer reasons' : sm.textContent; } }, true);
    const shown = id => { if (document.hidden) return false; const el = document.querySelector(`[data-p="${id}"]`); return !!el && !el.hidden && el.parentElement && el.parentElement.dataset.page === S.page; };
    const flipCk = m => (m && m.flip && m.w.left <= 5 ? { n: m.flip.n, hold: m.flip.hold, lead: m.flip.lead } : null);
    function renderRec(model, ranked) {
        const el = $('#rec');
        if (!model) { el.className = 'rec'; el.innerHTML = '<div class="empty">Waiting for live prices…</div>'; S.rec = null; return; }
        const st = set(), w = model.w, p = model.pUp;
        const fee = TA.exchangeFee(0.5, 100) / 100 + st.brokerFee;
        const topSigs = model.sigs.slice().sort((a, b) => Math.abs(b.score * b.weight) - Math.abs(a.score * a.weight)).slice(0, 2);
        const why = [
            `${signed(model.price - S.win.open, v => usd(v, 0))} from the open with ${mmss(w.left)} left; 15-min σ ≈ ${usd(model.price * model.sigma * Math.sqrt(15), 0)}.`,
            `Model ${pct(model.pModel, 0)}${isFinite(model.emp.p) ? `, last ${model.emp.n} similar stretches ${pct(model.emp.p, 0)}` : ''} → ${pct(p, 0)} UP.`,
            ...topSigs.map(s => `${s.name}: ${s.note.toLowerCase()} (${s.value}).`),
            ...(model.regime ? [`Volatility ${model.regime.label.toLowerCase()} (×${fmt(model.regime.ratio, 2)} vs usual for this hour)${model.cal && model.cal.use ? '; probabilities self-calibrated' : ''}${S.mtf && S.mtf.total ? `; timeframes ${S.mtf.side === 'flat' ? 'mixed' : S.mtf.agree + '/' + S.mtf.total + ' ' + (S.mtf.side === 'up' ? 'bullish' : 'bearish')}` : ''}.`] : [])
        ];
        const fl = model.flip;
        // Always one line (so the tile never grows mid-window): history early on, live odds of holding late.
        if (fl && w.left <= 5 && w.left >= 1 && fl.n >= 10 && fl.lead) why.push(`Late flips: leaders ${fmt(fl.bps, 1)} bp ahead with ${fl.L} min left held ${pct(fl.hold, 0)} of ${fl.n} windows; ${fl.x3} flip${fl.x3 === 1 ? '' : 's'} in the last 3 min so far.`);
        else if (S.lf && S.lf.n) why.push(`Late flips: ${fmt(S.lf.avgFlips, 1)} per window in the last ${S.lf.lastMin} min lately (${pct(S.lf.anyFlip, 0)} of windows flip); tracked live from 5:00 left.`);
        const warn = S.stale ? `Data is stale (${S.stale}) — don’t trade on these numbers until it updates.` : w.elapsed < 0.5 ? 'Window just opened — the strike may still be setting.' : w.left < 1 ? 'Settlement averaging is under way (last 60 s) — see the settlement tracker; new entries rarely pay after fees.' : '';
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
                ${whyList([...why.map(esc), `Kelly ${pct(e.kelly, 0)} × ${st.kellyFrac} capped at ${st.riskPct}% of ${usd(st.bankroll, 0)} → ${usd(qty * e.cost)} at risk.`, esc(spot)])}`;
            S.rec = { kind: 'contract', ticker: /15M/i.test(r.m.ticker) && Math.abs(Date.parse(r.m.close_time) - w.end) < 90000 ? r.m.ticker : '', label: sideName(r.m, side) + ' · ' + mkLabel(r.m), side, price: e.price, cost: e.cost, q: e.q, qty };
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
            ${whyList([...why.map(esc), esc(spot)])}`;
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
        const mk = curMarket(w);
        $('#p-mkt').textContent = mk && mk.yes_bid > 0 && mk.yes_ask > 0 ? `market ${pct((mk.yes_bid + mk.yes_ask) / 2, 0)}` : '';
        renderSettle(model);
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
        for (let i = -5; i <= 5; i++) strikes.add(c + i * step);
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
        const pend = js.filter(j => j.kind === 'contract' && !j.result).length;
        const done = js.filter(j => pnlOf(j) != null);
        const net = done.reduce((s, j) => s + pnlOf(j), 0);
        const wins = done.filter(j => pnlOf(j) > 0).length;
        $('#jstats').innerHTML = `<div class="win-grid num" style="margin-bottom:8px"><div class="kv"><small>Trades${pend ? ` · ${pend} open` : ''}</small><b>${js.length}</b></div><div class="kv"><small>Win rate</small><b>${done.length ? pct(wins / done.length, 0) : '—'}</b></div><div class="kv"><small>Net P&amp;L</small><b class="${net >= 0 ? 'up' : 'down'}">${done.length ? usd(net) : '—'}</b></div></div>`;
        const cap = S.jAll ? 60 : 8;
        $('#journal').innerHTML = js.length ? js.slice(0, cap).map(j => {
            const p = pnlOf(j);
            return `<div class="sig" data-j="${esc(j.id)}"><div><b>${esc(j.label || (j.side + ' ' + j.kind))}</b> <span class="num dim">${j.kind === 'contract' ? `${j.qty} × ${usd(j.cost)}` : `${fmt(j.qty, 5)} ₿ @ ${fmt(j.entry, 0)}`}</span><small>${esc(new Date(j.t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}${j.q ? ` · model ${pct(j.q, 0)}` : ''}${j.strike ? ` · strike ${fmt(j.strike, 0)}` : ''}${j.close ? ` → ${fmt(j.close, 0)}` : ''}${j.exitWhy ? ` · hit ${j.exitWhy}` : ''}${j.note ? ' · ' + esc(j.note) : ''}</small></div>
                <div style="text-align:right">${p != null ? `<b class="num ${p >= 0 ? 'up' : 'down'}">${usd(p)}</b>${srcTag(j)}` : j.kind === 'contract' ? `${tEnd(j) ? `<span class="pill" title="Settles automatically at the window close">auto ${esc(etTime(tEnd(j)))}</span>` : ''}<button class="icon-btn xs" data-won title="Mark won">${I('check', 'sm')}</button><button class="icon-btn xs" data-lost title="Mark lost">${I('x', 'sm')}</button>` : `${j.stop > 0 || j.target > 0 ? `<span class="pill" title="Closes itself at the stop or target">auto ${j.stop > 0 ? 'S ' + fmt(j.stop, 0) : ''}${j.target > 0 ? ' T ' + fmt(j.target, 0) : ''}</span>` : ''}<button class="btn sm" data-exit>Exit</button>`}<button class="icon-btn xs" data-del title="Delete">${I('trash-2', 'sm')}</button></div></div>`;
        }).join('') + (js.length > 8 ? `<button class="btn sm ghost j-more" data-jall>${S.jAll ? 'Show fewer' : `Show all ${Math.min(js.length, 60)}`}</button>` : '') : '<p class="empty">No trades yet. “Log it” saves the current recommendation.</p>';
    }
    document.addEventListener('click', e => { if (e.target.closest('[data-jall]')) { S.jAll = !S.jAll; resetRatchet(); renderJournal(); } });
    document.addEventListener('click', async e => {
        const row = e.target.closest('[data-j]'); if (!row) return;
        const j = S.data.journal.find(x => x.id === row.dataset.j); if (!j) return;
        if (e.target.closest('[data-won]')) { j.result = 'won'; j.src = 'manual'; j.settledAt = Date.now(); }
        else if (e.target.closest('[data-lost]')) { j.result = 'lost'; j.src = 'manual'; j.settledAt = Date.now(); }
        else if (e.target.closest('[data-exit]')) { const v = await K.prompt('Exit price', FEED.last ? FEED.last.price.toFixed(2) : '', 'Price you closed at', 'number'); if (!(+v > 0)) return; j.exit = +v; j.src = 'manual'; j.settledAt = Date.now(); }
        else if (e.target.closest('[data-del]')) {
            const before = S.data.journal.slice();
            S.data.journal = S.data.journal.filter(x => x !== j);
            undoToast('Trade deleted', () => { S.data.journal = before; save(); renderJournal(); renderRisk(); renderEdge(); renderCalendar(); posKey = ''; });
        }
        else return;
        save(); renderJournal(); renderRisk(); renderEdge(); renderCalendar(); posKey = '';
    });
    const srcTag = t => (t.src === 'official' ? ' <span class="tag ok" title="Official exchange result">✓ official</span>' : t.src === 'estimate' ? ' <span class="tag" title="From the live settlement average — will be checked against the official result">est.</span>' : t.src === 'auto' ? ' <span class="tag">auto</span>' : '');
    async function addJournal(pre = {}) {
        const v = await K.modal({
            title: 'Log a trade', body: `<div class="form-grid">
                <div><label class="lbl">Type</label><select class="inp" id="j-kind"><option value="contract" ${pre.kind !== 'spot' ? 'selected' : ''}>15-min contract</option><option value="spot" ${pre.kind === 'spot' ? 'selected' : ''}>Spot BTC</option></select></div>
                <div><label class="lbl">Side</label><select class="inp" id="j-side"><option value="yes">UP / Yes</option><option value="no" ${pre.side === 'no' ? 'selected' : ''}>DOWN / No</option><option value="long">Long</option><option value="short">Short</option></select></div>
                <div><label class="lbl">Price paid (contract ¢ as 0.xx, or BTC price)</label><input class="inp num" id="j-price" type="number" step="0.01" value="${pre.price > 0 ? (+pre.price).toFixed(2) : ''}"></div>
                <div><label class="lbl">Quantity (contracts or ₿)</label><input class="inp num" id="j-qty" type="number" step="any" value="${pre.qty || ''}"></div>
                <div><label class="lbl">Spot stop (optional)</label><input class="inp num" id="j-stop" type="number" step="0.01" value="${pre.stop > 0 ? (+pre.stop).toFixed(2) : ''}"></div>
                <div><label class="lbl">Spot target (optional)</label><input class="inp num" id="j-tgt" type="number" step="0.01" value="${pre.target > 0 ? (+pre.target).toFixed(2) : ''}"></div>
            </div><label class="lbl">Note</label><input class="inp" id="j-note" maxlength="140" value="${esc(pre.label || '')}">
            <p class="note">Contracts settle themselves when this window closes (${esc(S.win ? etTime(S.win.end) : '—')} ET, strike ${S.win ? fmt(S.win.open, 2) : '—'}): first from the live settlement average, then confirmed with the exchange’s official result. Spot trades close themselves at the stop or target.</p>`,
            actions: [{ label: 'Cancel' }, {
                label: 'Save', primary: true, value: b => {
                    const kind = $('#j-kind', b).value, price = +$('#j-price', b).value, qty = +$('#j-qty', b).value;
                    if (!(price > 0) || !(qty > 0)) { K.toast('Enter a price and quantity.'); return false; }
                    if (kind === 'contract' && price >= 1) { K.toast('Contract prices are between 0.01 and 0.99.'); return false; }
                    const side = $('#j-side', b).value;
                    if (kind === 'contract' && side !== 'yes' && side !== 'no') { K.toast('For a contract choose UP or DOWN.'); return false; }
                    if (kind === 'spot' && side !== 'long' && side !== 'short') { K.toast('For spot choose Long or Short.'); return false; }
                    const fee = kind === 'contract' ? TA.exchangeFee(price, 100) / 100 + set().brokerFee : 0;
                    const v = { id: K.uid(), t: Date.now(), kind, side, qty, entry: price, cost: kind === 'contract' ? price + fee : price, q: pre.q || null, label: kind === 'contract' ? (side === 'yes' ? 'UP' : 'DOWN') + ' contract' : side + ' BTC', note: $('#j-note', b).value.slice(0, 140), window: S.win ? S.win.start : null };
                    if (kind === 'contract' && S.win) { v.end = S.win.end; v.strike = S.win.open; v.minute = +((Date.now() - S.win.start) / 60000).toFixed(2); if (pre.ticker) v.ticker = pre.ticker; else { const m = curMarket(S.win); if (m) v.ticker = m.ticker; } }
                    // Discipline tracking: the checklist verdict and risk-guard state at entry.
                    const ckv = pre.ck || (S.ck && S.ckSide === side ? S.ck.verdict : null);
                    if (kind === 'contract' && ckv) v.ck = ckv;
                    if (S.risk && S.risk.state !== 'ok') v.guard = true;
                    if (kind === 'spot') { const st = +$('#j-stop', b).value, tg = +$('#j-tgt', b).value; if (st > 0) v.stop = st; if (tg > 0) v.target = tg; }
                    return v;
                }
            }]
        });
        if (!v) return;
        S.data.journal.push(v);
        if (S.data.journal.length > 2000) S.data.journal.shift();
        save(); renderJournal(); renderRisk(); renderDiscipline(); posKey = '';
    }
    function journalCsv() {
        const rows = [['time', 'kind', 'side', 'qty', 'entry', 'cost', 'exit', 'result', 'settled_by', 'strike', 'settle_price', 'pnl', 'model_prob', 'note']];
        S.data.journal.forEach(j => rows.push([new Date(j.t).toISOString(), j.kind, j.side, j.qty, j.entry, j.cost, j.exit || '', j.result || '', j.src || '', j.strike || '', j.close || '', pnlOf(j) == null ? '' : pnlOf(j).toFixed(2), j.q || '', j.note || '']));
        // Prefix cells that a spreadsheet would treat as a formula.
        const cell = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
        K.download(new Blob([rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }), 'webdesks-trade-journal.csv');
    }

    // ── Alerts ─────────────────────────────────────────────────
    function renderAlerts() {
        const st = set();
        $('#alerts').innerHTML = (S.data.alerts.length ? S.data.alerts.map(a => a.kind === 'contract' ? `<div class="sig" data-a="${esc(a.id)}"><div><b class="num">${a.side === 'yes' ? 'UP' : 'DOWN'} ask ≤ ${cents(a.price)}</b><small>${a.on ? (Date.now() < a.end ? 'Armed · until ' + esc(etTime(a.end)) : 'Expired') : 'Triggered ' + esc(new Date(a.hit).toLocaleTimeString())}</small></div><div style="text-align:right"><button class="icon-btn xs" data-adel>${I('trash-2', 'sm')}</button></div></div>` : `<div class="sig" data-a="${esc(a.id)}"><div><b class="num">${a.dir === 'above' ? '≥' : '≤'} ${fmt(a.price, 2)}</b><small>${a.on ? 'Armed' : 'Triggered ' + esc(new Date(a.hit).toLocaleTimeString())}</small></div><div style="text-align:right">${a.on ? '' : `<button class="btn sm" data-rearm>Re-arm</button>`}<button class="icon-btn xs" data-adel>${I('trash-2', 'sm')}</button></div></div>`).join('') : '<p class="empty">No price alerts.</p>') +
            `<label class="check"><input type="checkbox" id="al-end" ${st.endAlert ? 'checked' : ''}> Beep 1 minute before each window closes</label>
             <label class="check"><input type="checkbox" id="al-edge" ${st.edgeAlert ? 'checked' : ''}> Alert when a contract shows ${cents(Math.max(st.minEdge, 0.06))}+ edge</label>` + smartUi();
        $('#al-end').onchange = e => { st.endAlert = e.target.checked; save(); };
        $('#al-edge').onchange = e => { st.edgeAlert = e.target.checked; save(); };
    }
    document.addEventListener('click', e => {
        const row = e.target.closest('[data-a]'); if (!row) return;
        const a = S.data.alerts.find(x => x.id === row.dataset.a); if (!a) return;
        if (e.target.closest('[data-adel]')) { const before = S.data.alerts.slice(); S.data.alerts = S.data.alerts.filter(x => x !== a); undoToast('Alert deleted', () => { S.data.alerts = before; save(); renderAlerts(); chartDirty = true; }); }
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
            if (!a.on || a.kind === 'contract') return;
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
                ${f('s-break', 'Take-a-break reminder after (minutes on screen, 0 = off)', st.breakMin, 5, 0, 600)}
                ${f('s-dloss', 'Risk guard: daily loss limit (% of bankroll, 0 = off)', st.dailyLossPct, 0.5, 0, 100)}${f('s-maxt', 'Risk guard: max trades per day (0 = off)', st.maxTrades, 1, 0, 500)}
                ${f('s-cooln', 'Risk guard: cool down after this many losses in a row (0 = off)', st.coolLosses, 1, 0, 20)}${f('s-coolm', 'Cool-down length (minutes)', st.coolMin, 5, 0, 1440)}
            </div>
            <label class="check"><input type="checkbox" id="s-cal" ${st.autoCal ? 'checked' : ''}> Self-calibrate the model from its backtest (only applied when it tests better)</label>
            <label class="check"><input type="checkbox" id="s-seas" ${st.seasonal ? 'checked' : ''}> Blend in time-of-day volatility</label>
            <label class="check"><input type="checkbox" id="s-learnm" ${st.selfLearn !== false ? 'checked' : ''}> Self-learning odds: use them once they test better than the base model (see Model lab)</label>
            <label class="check"><input type="checkbox" id="s-title" ${st.tabTitle !== false ? 'checked' : ''}> Show price, call and time left in the browser tab title</label>
            <label class="check"><input type="checkbox" id="s-cons" ${st.consensus ? 'checked' : ''}> Consensus odds: lean the model toward the Kalshi market by the weight the scoreboard found best</label>
            <label class="check"><input type="checkbox" id="s-sound" ${st.sound ? 'checked' : ''}> Sounds</label>
            <label class="check"><input type="checkbox" id="s-learn" ${LEARN.on ? 'checked' : ''}> Explain labels when I hover them (dotted underline)</label>
            <label class="check"><input type="checkbox" id="s-dense" ${$('#app').classList.contains('dense') ? 'checked' : ''}> Compact layout — tighter tiles (on by itself for short screens)</label>
            <label class="check"><input type="checkbox" id="s-notify" ${st.notify ? 'checked' : ''}> Desktop notifications when this tab is in the background</label>
            <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
            ${S.guest ? `<p class="small dim" style="margin:0">You’re using Trade without an account, so these settings stay on this device. <a href="${joinUrl()}">Create a free account</a> to save them everywhere and unlock every tool.</p>` : `<div class="row gap" style="margin-bottom:8px"><button class="btn sm" id="s-exp">${I('download', 'sm')} Export backup</button><button class="btn sm" id="s-imp">${I('upload', 'sm')} Restore backup</button></div>
            <div class="row gap"><button class="btn sm" id="s-2fa">${I('shield-check', 'sm')} Security center</button></div>`}`,
            onOpen: b => {
                if (S.guest) return;
                $('#s-exp', b).onclick = exportBackup; $('#s-imp', b).onclick = importBackup;
                $('#s-2fa', b).onclick = () => window.open('/secure/', '_blank', 'noopener');
            },
            actions: [{ label: 'Cancel' }, {
                label: 'Save', primary: true, value: b => {
                    const n = (id, lo, hi, d) => { const x = +$(id, b).value; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
                    return {
                        bankroll: n('#s-bank', 1, 1e9, st.bankroll), riskPct: n('#s-risk', 0.1, 100, st.riskPct), kellyFrac: n('#s-kelly', 0.05, 1, st.kellyFrac),
                        minEdge: n('#s-edge', 0, 0.5, st.minEdge), brokerFee: n('#s-fee', 0, 0.5, st.brokerFee), blend: n('#s-blend', 0, 0.6, st.blend),
                        breakMin: Math.round(n('#s-break', 0, 600, st.breakMin)), sound: $('#s-sound', b).checked, notify: $('#s-notify', b).checked,
                        dailyLossPct: n('#s-dloss', 0, 100, st.dailyLossPct), maxTrades: Math.round(n('#s-maxt', 0, 500, st.maxTrades)), coolLosses: Math.round(n('#s-cooln', 0, 20, st.coolLosses)), coolMin: n('#s-coolm', 0, 1440, st.coolMin),
                        autoCal: $('#s-cal', b).checked, seasonal: $('#s-seas', b).checked, consensus: $('#s-cons', b).checked,
                        selfLearn: $('#s-learnm', b).checked, tabTitle: $('#s-title', b).checked, density: $('#s-dense', b).checked === $('#app').classList.contains('dense') ? st.density : $('#s-dense', b).checked ? 'compact' : 'comfortable', learn: $('#s-learn', b).checked
                    };
                }
            }]
        });
        if (!v) return;
        LEARN.setOn(v.learn); delete v.learn;
        Object.assign(st, v);
        setDensity(st.density); resetRatchet();
        if (st.notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
        save(); $('#sizer').dataset.ready = ''; renderSizer(); renderAlerts(); renderRisk();
        K.toast('Settings saved');
    }
    // ── Keyboard ───────────────────────────────────────────────
    function keys(e) {
        if (e.key === 'Escape' && S.focus && !$('.modal')) return setFocus(false);
        if (e.key === 'Escape' && S.editing && !$('.modal')) return setEditing(false);
        if (e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey || $('.modal')) return;
        if (e.shiftKey && /^Digit[1-5]$/.test(e.code)) return setPage(PAGES[+e.code.slice(5) - 1]);
        const k = e.key.toLowerCase();
        if (k === '[' || k === ']') return stepPage(k === ']' ? 1 : -1);
        if (k === 'f') return setFocus(!S.focus);
        const g = { 1: 60, 2: 300, 3: 900, 4: 3600 }[k];
        if (g) return setGran(g);
        if (k === 's') return settings();
        if (k === 'j') return member(addJournal, 'The journal')();
        if (k === 'a') return member(addAlert, 'Alerts')();
        if (k === 'e') return setEditing(!S.editing);
        if (k === 'g') return LEARN.glossary();
        if (k === '?') return K.modal({ title: 'Keyboard shortcuts', body: `<table class="tbl"><tbody>${[['1 – 4', 'Chart: 1m / 5m / 15m / 1h'], ['S', 'Settings'], ['J', 'Log a trade'], ['A', 'Add a price alert'], ['Shift + 1 – 5', 'Tabs: Trade / Market / Analysis / Journal / Plan'], ['[ ]', 'Previous / next tab'], ['F', 'Focus view'], ['E', 'Customize layout'], ['Ctrl / ⌘ + K', 'Command palette: jump to any panel or action'], ['G', 'Glossary'], ['Wheel / drag', 'Zoom / pan the chart · double-click to reset']].map(r => `<tr><td><kbd>${r[0]}</kbd></td><td>${r[1]}</td></tr>`).join('')}</tbody></table>` });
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
        P.push({ id: K.uid(), start: w.start, end: w.end, t: Date.now(), ticker: m.ticker, side, price: e.price, cost: +e.cost.toFixed(4), q: +e.q.toFixed(4), open: m.floor_strike > 0 ? m.floor_strike : S.win.open, minute: +w.elapsed.toFixed(2) });
        if (P.length > 1000) P.splice(0, P.length - 1000);
        save();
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
        $('#paper-list').innerHTML = S.data.paper.slice(-8).reverse().map(t => `<div class="sig"><div><b>${t.side === 'yes' ? 'UP' : 'DOWN'} @ ${cents(t.price)}</b> <span class="dim num">model ${pct(t.q, 0)}</span><small>${esc(etTime(t.start))}–${esc(etTime(t.end))} ET · open ${fmt(t.open, 0)}${t.close ? ' → ' + fmt(t.close, 0) : ''}</small></div><div style="text-align:right" class="num">${t.result === 'won' || t.result === 'lost' ? `<b class="${t.pnl >= 0 ? 'up' : 'down'}">${usd(t.pnl)}</b>${srcTag(t)}` : `<span class="pill">${t.result === 'void' ? 'no data' : 'open'}</span>`}</div></div>`).join('') || '<p class="empty">The autopilot logs the model’s pick in each window that has an edge. Keep the terminal open to build a record.</p>';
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
    const wallMem = new Map();
    function renderLevels() {
        if (!FEED.last) return;
        const px = FEED.last.price;
        const lv = TA.keyLevels(FEED.c1, S.series[900] || [], Date.now());
        // Walls are remembered for 45 s so they don't blink as the book refreshes.
        const now = Date.now();
        TA.walls(FEED.book, px, 0.006, 3).forEach(w => wallMem.set(w.side + w.price, { ...w, seen: now }));
        for (const [k, v] of wallMem) if (now - v.seen > 45000 || Math.abs(v.price / px - 1) > 0.008) wallMem.delete(k);
        const pick = side => [...wallMem.values()].filter(w => w.side === side).sort((a, b) => b.size - a.size).slice(0, 2);
        const ws = [...pick('bid'), ...pick('ask')], wmax = Math.max(1e-9, ...ws.map(w => w.size));
        const walls = ws.map(w => ({ name: (w.side === 'bid' ? 'Bid wall ' : 'Ask wall ') + fmt(w.size, 1) + ' ₿', price: w.price, kind: 'wall-' + w.side, weight: w.size / wmax, age: now - w.seen }));
        S.levels = [...lv, ...walls];
        chartDirty = true;
        const rows = S.levels.slice().sort((a, b) => b.price - a.price);
        const nearest = rows.reduce((m, l) => (Math.abs(l.price - px) < Math.abs((m || { price: Infinity }).price - px) ? l : m), null);
        $('#levels').innerHTML = rows.length ? `<table class="tbl num"><thead><tr><th>Level</th><th>Price</th><th>Distance</th></tr></thead><tbody>${rows.map(l => `<tr class="${l === nearest ? 'hl' : ''}"><td>${l.kind && l.kind.startsWith('wall') ? (l.kind === 'wall-bid' ? '🟩 ' : '🟥 ') : ''}${esc(l.name)}</td><td>${fmt(l.price, l.kind && l.kind.startsWith('wall') ? 2 : 0)}${l.age > 5000 ? ` <span class="small dim">${Math.round(l.age / 1000)}s ago</span>` : ''}</td><td class="${l.price >= px ? 'down' : 'up'}">${signed(l.price - px, v => fmt(v, 0))}</td></tr>`).join('')}</tbody></table><p class="note">Walls are resting orders ≥ 4× the typical size within ±0.6%. Price often stalls at these — and S/R near the strike makes a window harder to call.</p>` : '<p class="empty">Gathering levels…</p>';
    }

    // ══ Feature: instant backtest & calibration ═══════════════
    function renderBacktest() {
        const bt = TA.backtest(FEED.c1, [5, 10], 60, set().seasonal ? S.volProf : null);
        S.cal = TA.fitCalibration(bt.samples || []);
        S.btSamples = new Map((bt.samples || []).map(x => [x.w * 900 + ':' + x.cp, x]));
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
            ${calNote(S.cal)}
            <p class="note">Replays the volatility model at minutes 5 and 10 of every complete window in the 1-minute history. Brier 0.250 = coin flip; lower is better.</p>`;
    }

    function calNote(c) {
        if (!c || !c.n) return '';
        if (c.n < 80) return '<p class="note">Self-calibration starts once 80+ calls are in the backtest.</p>';
        const on = c.use && set().autoCal;
        const what = c.a < 0.95 ? 'pulls its probabilities towards 50% (it was over-confident)' : c.a > 1.05 ? 'stretches its probabilities (it was under-confident)' : 'barely changes them';
        return `<div class="sig"><div><b>Self-calibration</b> <span class="pill ${on ? 'ok' : ''}">${on ? 'On' : c.use ? 'Off in settings' : 'Not needed'}</span><small>${c.use ? `Out-of-sample Brier ${fmt(c.raw, 3)} → ${fmt(c.cal, 3)}; the live model ${what}${Math.abs(c.b) > 0.05 ? ` and corrects a ${c.b > 0 ? 'down' : 'up'}-side bias` : ''}.` : `Re-fitting didn’t beat the raw model on unseen windows (Brier ${fmt(c.raw, 3)}), so it’s left as is.`}</small></div><span class="num dim">×${fmt(c.a, 2)}</span></div>`;
    }

    // ══ Feature: settlement tracker ═══════════════════════════
    function renderSettle(model) {
        const el = $('#settle');
        if (!model) return;
        const w = model.w, K0 = S.win.open;
        if (model.inAvg) {
            const n = S.avg && S.avg.end === w.end ? S.avg.samples.length : 0, a = model.avg;
            const secLeft = Math.max(0, Math.round(w.left * 60)), seen = 60 - secLeft;
            const need = secLeft > 0 && isFinite(a) ? (60 * K0 - seen * a) / secLeft : NaN;
            el.className = 'settle on';
            el.innerHTML = `<div class="settle-h"><b>Settlement minute</b><span class="num">${seen}/60 s averaged</span></div>
                <div class="settle-bar"><i style="width:${seen / 60 * 100}%"></i></div>
                <div class="win-grid num"><div class="kv"><small>Average so far</small><b class="${a >= K0 ? 'up' : 'down'}">${isFinite(a) ? fmt(a, 2) : '—'}</b></div>
                <div class="kv"><small>vs strike</small><b class="${a >= K0 ? 'up' : 'down'}">${isFinite(a) ? signed(a - K0, v => usd(v, 0)) : '—'}</b></div>
                <div class="kv"><small>Rest must average</small><b>${isFinite(need) ? (need > model.price ? '≥ ' : '≤ ') + fmt(need, 0) : '—'}</b></div></div>
                <p class="note">${n < seen - 5 ? 'Joined mid-minute: the part before you opened the terminal uses the current price. ' : ''}P(UP) now uses the exact averaging math with the ${seen} s already locked in.</p>`;
        } else {
            const last = [...S.settles.entries()].pop();
            el.className = 'settle';
            el.innerHTML = `<div class="settle-h"><span class="dim">Settles on the average of ${esc(etTime(w.end - 60000))}–${esc(etTime(w.end))} ET · starts in ${mmss(w.left - 1)}</span>${last ? `<span class="num dim">last: ${fmt(last[1], 0)}</span>` : ''}</div>`;
        }
    }

    // ══ Feature: volatility regime & time of day ══════════════
    let volBars = null;
    const etHourOf = utcH => { const d = new Date(); d.setUTCHours(utcH, 0, 0, 0); return +d.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }); };
    function renderVol() {
        const prof = S.volProf, m = S.model;
        if (!prof || !(prof.base > 0) || !m) { $('#volreg').innerHTML = '<p class="empty">Building the volatility profile…</p>'; return; }
        const px = m.price, rg = m.regime, h = new Date().getUTCHours();
        const usd15 = s => usd(px * s * Math.sqrt(15), 0);
        const pill = $('#vol-state');
        pill.className = 'pill ' + (!rg ? '' : rg.label === 'Quiet' ? '' : rg.label === 'Normal' ? 'ok' : 'warn');
        pill.textContent = rg ? `${rg.label} ×${fmt(rg.ratio, 2)}` : '—';
        const next = prof.factor[(h + 1) % 24] / prof.factor[h];
        const vals = new Array(24).fill(0), labs = new Array(24).fill('');
        for (let u = 0; u < 24; u++) { const e = etHourOf(u); vals[e] = prof.hours[u]; }
        [0, 6, 12, 18].forEach(e => (labs[e] = e === 0 ? '12a' : e === 12 ? '12p' : e < 12 ? e + 'a' : e - 12 + 'p'));
        // Built once; afterwards only the numbers and bars change (no canvas rebuild).
        if (!$('#cv-vol')) {
            $('#volreg').innerHTML = `<div class="win-grid num">
                <div class="kv"><small>Live 15-min σ</small><b id="v-live">—</b></div>
                <div class="kv"><small>Usual this hour</small><b id="v-usual">—</b></div>
                <div class="kv"><small>Model uses</small><b id="v-used">—</b></div></div>
                <canvas class="cv vbars" id="cv-vol" aria-label="Volatility by hour of day, New York time"></canvas>
                <p class="note" id="v-note"></p>`;
            volBars = CH.bars($('#cv-vol'));
        }
        $('#v-live').textContent = usd15(m.ewma); $('#v-usual').textContent = rg ? usd15(rg.usual) : '—'; $('#v-used').textContent = usd15(m.sigma);
        $('#v-note').textContent = `${!rg ? '' : rg.label === 'Quiet' ? 'Quieter than usual: price is less likely to cross the strike, so the side already ahead deserves more weight.' : rg.label === 'Normal' ? 'Normal for this hour.' : 'Busier than usual: leads can flip quickly — be choosier about late entries close to the strike.'} ${next > 1.25 ? `The next hour is usually ${fmt(next, 1)}× as volatile.` : next < 0.8 ? 'The next hour is usually calmer.' : ''} Bars: typical volatility by hour (ET), now in gold.`;
        volBars.set({ values: vals, labels: labs, hi: etHourOf(h) });
    }

    // ══ Feature: probability heatmap ══════════════════════════
    let heat = null;
    function renderHeat() {
        const m = S.model;
        if (!m || !heat) return;
        const open = S.win.open, range = Math.max(20, 2.2 * m.price * m.sigma * Math.sqrt(15));
        heat.set({
            range,
            prob: (d, left) => left < 1 ? TA.probAbove(open + d, open, left, m.sigma) : TA.calibrate(TA.probAbove(open + d, open, left, m.sigma), m.cal),
            now: { left: m.w.left, dist: m.price - open },
            path: S.ptrack.slice(1).filter(p => isFinite(p.d)).map(p => ({ left: 15 - p.x * 15, dist: p.d }))
        });
    }

    // ══ Feature: your edge report ═════════════════════════════
    function renderEdge() {
        const src = S.edgeSrc || 'journal';
        const trades = src === 'paper'
            ? S.data.paper.filter(t => t.result === 'won' || t.result === 'lost').map(t => ({ q: t.side === 'yes' ? t.q : t.q, price: t.price, cost: t.cost, won: t.result === 'won', pnl: t.pnl, side: t.side, minute: t.minute != null ? t.minute : (t.t - t.start) / 60000, t: t.t }))
            : S.data.journal.filter(j => j.kind === 'contract' && ['won', 'lost', 'sold'].includes(j.result)).map(j => ({ q: j.q, price: j.entry, cost: j.cost, won: TA.pnlOf(j) > 0, pnl: TA.pnlOf(j), side: j.side, minute: j.minute, t: j.t }));
        const box = $('#edge');
        if (!trades.length) { box.innerHTML = `<p class="empty">${src === 'paper' ? 'No settled autopilot picks yet.' : 'No settled contract trades yet — log trades and they settle themselves.'}</p>`; return; }
        const r = TA.edgeReport(trades), a = r.all;
        const pf = v => (v === Infinity ? '∞' : isFinite(v) ? fmt(v, 2) : '—');
        const tbl = (title, rows) => rows.length ? `<tr class="grp"><td colspan="4">${title}</td></tr>` + rows.map(g => `<tr><td>${esc(g.label)}</td><td>${g.n}</td><td>${pct(g.win, 0)}${isFinite(g.q) ? ` <span class="dim">/ ${pct(g.q, 0)}</span>` : ''}</td><td class="${g.pnl >= 0 ? 'up' : 'down'}">${usd(g.pnl)}</td></tr>`).join('') : '';
        const gap = a.win - a.q;
        box.innerHTML = `<div class="win-grid num">
            <div class="kv"><small>Settled</small><b>${a.n}</b></div>
            <div class="kv"><small>Win rate</small><b>${pct(a.win, 0)}</b></div>
            <div class="kv"><small>Net P&amp;L</small><b class="${a.pnl >= 0 ? 'up' : 'down'}">${usd(a.pnl)}</b></div>
            <div class="kv"><small>Per trade</small><b class="${a.exp >= 0 ? 'up' : 'down'}">${usd(a.exp)}</b></div>
            <div class="kv"><small>Profit factor</small><b>${pf(a.pf)}</b></div>
            <div class="kv"><small>Max drawdown</small><b class="down">${usd(-r.maxDD)}</b></div></div>
            <table class="tbl num" style="margin-top:8px"><thead><tr><th>Group</th><th>n</th><th>Won / model</th><th>P&amp;L</th></tr></thead><tbody>
            ${tbl('Side', r.side)}${tbl('Model confidence', r.conf)}${tbl('Edge at entry', r.edge)}${tbl('Entry minute', r.minute)}</tbody></table>
            <p class="note">${isFinite(gap) && a.n >= 10 ? (gap < -0.05 ? `You win ${pct(-gap, 0)} less often than the model expected — entries may be late or chasing. ` : gap > 0.05 ? `You beat the model’s odds by ${pct(gap, 0)}. ` : 'Results track the model’s odds. ') : ''}Look for groups with a negative P&amp;L and stop taking those trades.</p>`;
    }


    // ══ Layout: tabs of equal tiles; move, resize and hide panels ═
    // Saved with your other settings (per member, synced). v2 = tabbed layout.
    const PAGES = ['trade', 'market', 'analysis', 'journal', 'plan'];
    const PAGE_NAME = { trade: 'Trade', market: 'Market', analysis: 'Analysis', journal: 'Journal', plan: 'Plan' };
    const DEF_SIZE = { chart: 'l', contracts: 'w', depth: 'w', levels: 'n', flips: 'w', recap: 'n', health: 'n', lab: 'w', discipline: 'w', heat: 'w', timing: 'w', outlook: 'w', backtest: 'n', journal: 'w', edge: 'w', paper: 'n', ticket: 'l', alerts: 'w', kscore: 'w', hourly: 'w' };
    const SIZES = ['n', 'w', 't', 'l'], SIZE_NAME = { n: '1×1', w: 'Wide', t: 'Tall', l: 'Large' };
    let DEF_LAYOUT = null;
    const readLayout = () => {
        const pages = {}, size = {};
        $$('.page').forEach(pg => { pages[pg.dataset.page] = [...pg.children].filter(c => c.dataset.p).map(c => c.dataset.p); });
        $$('[data-p]').forEach(e => { size[e.dataset.p] = e.dataset.size || 'n'; });
        return { v: 2, pages, hidden: $$('[data-p]').filter(e => e.classList.contains('off') || e.hidden).map(e => e.dataset.p), size };
    };
    function applyLayout(L) {
        if (!L || L.v !== 2) L = DEF_LAYOUT;              // layouts from before tabs start fresh
        const all = new Map($$('[data-p]').map(e => [e.dataset.p, e])), placed = new Set();
        const put = (pg, id) => { const page = $(`.page[data-page="${pg}"]`), el = all.get(id); if (page && el && !placed.has(id)) { page.appendChild(el); placed.add(id); } };
        Object.entries(L.pages || {}).forEach(([pg, ids]) => Array.isArray(ids) && ids.forEach(id => put(pg, id)));
        Object.entries(DEF_LAYOUT.pages).forEach(([pg, ids]) => ids.forEach(id => put(pg, id)));   // panels added since it was saved
        const hidden = new Set(L.hidden || []), size = L.size || {};
        all.forEach((el, id) => {
            el.hidden = !S.editing && hidden.has(id);
            el.classList.toggle('off', !!S.editing && hidden.has(id));
            el.dataset.size = SIZES.includes(size[id]) ? size[id] : DEF_LAYOUT.size[id] || 'n';
            const sb = $('.pn-tools [data-t="size"]', el); if (sb) sb.textContent = SIZE_NAME[el.dataset.size];
        });
        chartDirty = true;
    }
    const saveLayout = () => { set().layout = readLayout(); save(); };
    function toolsFor(el) {
        if ($('.pn-tools', el)) return;
        const t = h('<div class="pn-tools"></div>');
        t.innerHTML = `<span class="grip" title="Drag to move">⠿</span><b>${esc(el.dataset.title || el.dataset.p)}</b>
            <select data-t="page" title="Move to another tab">${PAGES.map(p => `<option value="${p}">${PAGE_NAME[p]}</option>`).join('')}</select>
            <button data-t="up" title="Move earlier">${I('chevron-up', 'sm')}</button><button data-t="down" title="Move later">${I('chevron-down', 'sm')}</button>
            <button data-t="size" title="Tile size: 1×1 → wide → tall → large">${SIZE_NAME[el.dataset.size || 'n']}</button><button data-t="hide" title="Hide / show">${I('eye-off', 'sm')}</button>`;
        el.prepend(t);
    }
    function setEditing(on) {
        S.editing = on;
        const L = readLayout();
        $('#app').classList.toggle('editing', on);
        $('#layout-bar').hidden = !on;
        if (on) $$('[data-p]').forEach(el => { toolsFor(el); $('.pn-tools select', el).value = el.parentElement.dataset.page; });
        applyLayout(L);
        if (!on) saveLayout();
        resetRatchet();
    }
    // Tabs
    function setPage(pg, quiet) {
        if (!PAGES.includes(pg)) pg = 'trade';
        S.page = pg;
        $$('.page').forEach(p => p.classList.toggle('on', p.dataset.page === pg));
        $$('#tabs [data-go]').forEach(b => { b.classList.toggle('on', b.dataset.go === pg); b.setAttribute('aria-current', b.dataset.go === pg ? 'page' : 'false'); });
        try { localStorage.setItem('wdTradePage', pg); } catch (e) { }
        if (!quiet) $('.t-app').scrollTo({ top: 0, behavior: 'instant' in document.documentElement.style ? 'instant' : 'auto' });
        chartDirty = true;
        moveLens(!quiet);
        resetRatchet();
        if (S.redraw) S.redraw();
    }
    const stepPage = d => setPage(PAGES[(PAGES.indexOf(S.page) + d + PAGES.length) % PAGES.length]);
    // Tiles grow to fit their content (nothing scrolls inside a box). So live
    // updates never make the page jump, a tile keeps the tallest height it has
    // needed on this tab; it starts fresh on a tab switch, resize or layout change.
    function ratchet() {
        if (S.editing) return;
        $$('.page.on > .pn:not([hidden])').forEach(el => {
            const h = el.offsetHeight, m = +el.dataset.mh || 0;
            if (h > m + 1) { el.dataset.mh = h; el.style.minHeight = h + 'px'; }
        });
    }
    function resetRatchet() { $$('.pn[data-mh]').forEach(el => { el.style.minHeight = ''; delete el.dataset.mh; }); requestAnimationFrame(ratchet); }
    const fades = ratchet;
    let rzT = 0, rzW = innerWidth;
    addEventListener('resize', () => { if (Math.abs(innerWidth - rzW) < 2) return; rzW = innerWidth; clearTimeout(rzT); rzT = setTimeout(() => { resetRatchet(); moveLens(); }, 150); });
    // The dock's glass lens slides (with a little stretch) to the active tab.
    function moveLens(animate = true) {
        const nav = $('#tabs'), on = $('#tabs [data-go].on'), lens = $('#tabs .lens');
        if (!nav || !on || !lens) return;
        const nr = nav.getBoundingClientRect(), r = on.getBoundingClientRect();
        if (!r.width) return;
        const x = r.left - nr.left, prev = parseFloat(nav.style.getPropertyValue('--lx'));
        nav.classList.toggle('still', !animate);
        nav.style.setProperty('--lx', x + 'px'); nav.style.setProperty('--lw', r.width + 'px');
        if (animate && isFinite(prev) && Math.abs(prev - x) > 4) { lens.classList.remove('go'); void lens.offsetWidth; lens.classList.add('go'); }
    }
    function tabDots() {
        const d = (pg, on, bad) => { const el = $(`#tabs [data-go="${pg}"] .dot`); if (el) { el.classList.toggle('on', !!on); el.classList.toggle('bad', !!bad); } };
        d('market', S.rec && S.rec.kind === 'contract' && S.page !== 'market');
        d('plan', S.risk && S.risk.state !== 'ok', true);
    }

    function nudge(el, dir) {
        const sib = dir < 0 ? el.previousElementSibling : el.nextElementSibling;
        if (sib && sib.dataset.p) el.parentElement.insertBefore(el, dir < 0 ? sib : sib.nextSibling);
    }
    document.addEventListener('click', e => {
        const b = e.target.closest('.pn-tools button'); if (!b || !S.editing) return;
        const el = b.closest('[data-p]'), t = b.dataset.t;
        if (t === 'up' || t === 'down') nudge(el, t === 'up' ? -1 : 1);
        else if (t === 'size') { el.dataset.size = SIZES[(SIZES.indexOf(el.dataset.size || 'n') + 1) % SIZES.length]; b.textContent = SIZE_NAME[el.dataset.size]; }
        else if (t === 'hide') el.classList.toggle('off');
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        saveLayout(); chartDirty = true; resetRatchet();
    });
    document.addEventListener('change', e => {
        const s = e.target.closest('.pn-tools select'); if (!s || !S.editing) return;
        const el = s.closest('[data-p]'), pg = $(`.page[data-page="${s.value}"]`);
        if (!pg || pg === el.parentElement) return;
        pg.appendChild(el);
        saveLayout(); chartDirty = true;
        K.toast(`${el.dataset.title || 'Panel'} moved to ${PAGE_NAME[s.value]}`);
    });
    let drag = null;
    document.addEventListener('pointerdown', e => {
        const g = e.target.closest('.pn-tools .grip'); if (!g || !S.editing) return;
        e.preventDefault();
        drag = { el: g.closest('[data-p]'), at: 0 };
        drag.el.classList.add('dragging');
        try { g.setPointerCapture(e.pointerId); } catch (x) { }
    });
    function dropAt(x, y) {
        drag.el.style.pointerEvents = 'none';
        const under = document.elementFromPoint(x, y);
        drag.el.style.pointerEvents = '';
        if (!under) return;
        const tgt = under.closest('[data-p]');
        if (!tgt || tgt === drag.el || tgt.parentElement !== drag.el.parentElement) return;
        const r = tgt.getBoundingClientRect(), cols = getComputedStyle(tgt.parentElement).gridTemplateColumns.split(' ').length;
        const before = cols > 1 ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
        const ref = before ? tgt : tgt.nextSibling;
        if (ref !== drag.el && ref !== drag.el.nextSibling) { tgt.parentElement.insertBefore(drag.el, ref); drag.at = Date.now(); }
    }
    document.addEventListener('pointermove', e => {
        if (!drag) return;
        const sc = $('.t-app');
        if (e.clientY < 120) sc.scrollTop -= 16; else if (e.clientY > innerHeight - 100) sc.scrollTop += 16;
        if (Date.now() - drag.at < 140) return;
        dropAt(e.clientX, e.clientY);
    });
    const endDrag = e => { if (!drag) return; if (e && e.type === 'pointerup' && e.clientX != null) dropAt(e.clientX, e.clientY); drag.el.classList.remove('dragging'); drag = null; saveLayout(); chartDirty = true; };
    document.addEventListener('pointerup', endDrag);
    document.addEventListener('pointercancel', endDrag);

    // Phone header folds to one row while scrolling down, opens again going up.
    function headerScroll() {
        const sc = $('.t-app'), top = $('#top');
        let last = 0, hold = 0;
        // Folding changes the header's height; ignore the scroll jumps that causes.
        const fold = on => { if (top.classList.contains('compact') === on) return; top.classList.toggle('compact', on); hold = Date.now() + 400; };
        sc.addEventListener('scroll', () => {
            const y = sc.scrollTop;
            if (Date.now() < hold) { last = y; return; }
            if (y < 60) fold(false);
            else if (y > last + 12) fold(true);
            else if (y < last - 24) fold(false);
            last = y;
        }, { passive: true });
    }

    // ══ Model forecast for this window ════════════════════════
    let fan = null;
    function renderForecast(m) {
        if (!m || !fan) return;
        const w = m.w, open = S.win.open, p = m.pUp, up = p >= 0.5, conf = Math.max(p, 1 - p);
        const fc = TA.forecast(m.price, open, w.left, m.sigma, m.drift, m.cal);
        const pill = $('#fc-pill');
        pill.className = 'pill ' + (conf < 0.55 ? '' : up ? 'ok' : 'bad');
        pill.textContent = conf < 0.55 ? 'Toss-up' : (up ? 'UP ' : 'DOWN ') + pct(conf, 0);
        $('#fc-head').innerHTML = `<span class="big ${conf < 0.55 ? '' : up ? 'up' : 'down'}">${conf < 0.55 ? '◆ Too close to call' : up ? '▲ UP favoured' : '▼ DOWN favoured'}</span><span class="dim">${pct(conf, 1)} · ${esc(etTime(w.start))}–${esc(etTime(w.end))} ET</span>`;
        const path = [{ t: w.start, p: open }];
        FEED.c1.forEach(c => { const t = c.t * 1000 + 60000; if (c.t * 1000 >= w.start && t < m.now) path.push({ t, p: c.c }); });
        path.push({ t: m.now, p: m.price });
        fan.set({ start: w.start, end: w.end, now: m.now, path, open, price: m.price, band: (left, z) => { const sd = Math.sqrt(Math.max(TA.effVar(m.sigma, left), 0)), mu = m.drift * left; return [m.price * Math.exp(mu - z * sd), m.price * Math.exp(mu + z * sd)]; } });
        const side = up ? 'UP' : 'DOWN', sideP = q => (up ? q : 1 - q);
        const mk = curMarket(w), mid = mk && mk.yes_bid > 0 && mk.yes_ask > 0 ? (mk.yes_bid + mk.yes_ask) / 2 : NaN;
        const flipP = 1 - conf;
        const sentence = w.left < 1 ? `Settlement averaging is under way — ${model_avg_note(m)}`
            : `The model expects BTC to settle near <b>${fmt(fc.med, 0)}</b>, ${signed(fc.med - open, v => usd(v, 0))} vs the strike. ${conf < 0.55 ? 'Price is sitting on the strike, so this one is close to a coin flip.' : `A move of <b>${signed(fc.flip, v => usd(v, 0))}</b> (${fmt(Math.abs(fc.z), 1)}σ) flips it to ${up ? 'DOWN' : 'UP'} — that happens about <b>${pct(flipP, 0)}</b> of the time.`}`;
        $('#fc-body').innerHTML = `<p class="small" style="margin:6px 0 0">${sentence}</p>
            <div class="fc-chips num">
                <span data-tip="BTC settles inside this range about 80% of the time, according to the model.">80% range <b>${fmt(fc.p80[0], 0)}–${fmt(fc.p80[1], 0)}</b></span>
                ${isFinite(mid) ? `<span data-tip="The Kalshi contract’s mid price, read as the market’s chance of UP, and how far the model differs from it.">Market <b>${pct(mid, 0)}</b> UP · model ${signed(m.pRaw - mid, v => pct(v, 0))}</span><span data-tip="The model and the market blended by the weight the Model vs market scoreboard found most accurate. Turn it on in Settings to let it drive the picks.">Consensus <b>${pct(m.pCons, 0)}</b> UP${set().consensus ? ' · in use' : ''}</span>` : ''}
                ${m.flip && m.w.left <= 5 ? `<span data-tip="Times price crossed the strike in the last 3 minutes, and how often a leader this close has held on at this point.">Late flips <b>${m.flip.x3}</b> (3 min)${m.flip.n >= 10 && m.flip.lead ? ` · held <b>${pct(m.flip.hold, 0)}</b>` : ''}</span>` : S.lf && S.lf.n ? `<span data-tip="Average number of times price crossed the strike in a window’s last 5 minutes lately.">Late flips avg <b>${fmt(S.lf.avgFlips, 1)}</b></span>` : ''}
            </div>
            <details class="fc-more" ${S.fcMore ? 'open' : ''}><summary>More detail</summary><div class="fc-chips num">
                <span data-tip="BTC settles inside this range about half the time.">50% range <b>${fmt(fc.p50[0], 0)}–${fmt(fc.p50[1], 0)}</b></span>
                ${fc.hold.length ? `<span data-tip="The chance of your side if price stays exactly where it is for these many minutes.">If price holds: ${fc.hold.map(x => `${x.left}m <b>${pct(sideP(x.p), 0)}</b>`).join(' · ')} ${side}</span>` : ''}
                <span data-tip="The blended score of all indicators, from −1 (bearish) to +1 (bullish).">Signals <b>${signed(m.score, v => fmt(v, 2))}</b></span>
                ${m.regime ? `<span data-tip="How fast BTC moves now compared with normal for this hour.">Volatility <b>${m.regime.label.toLowerCase()}</b></span>` : ''}
                ${m.cal && m.cal.use ? '<span data-tip="Probabilities are adjusted using the backtest, because that tested more accurate.">Self-calibrated</span>' : ''}
                ${m.learnOn ? '<span data-tip="The self-learning model beats the base model out of sample, so its odds are in use.">Self-learning on</span>' : ''}
            </div>${stepsHtml(m)}</details>`;
        const wc = $('#wc-p');
        wc.className = 'wc-p num ' + (conf < 0.55 ? '' : up ? 'up' : 'down');
        wc.textContent = (up ? '▲ ' : '▼ ') + pct(conf, 0);
    }
    const model_avg_note = m => (isFinite(m.avg) ? `the average so far is ${fmt(m.avg, 2)} (${signed(m.avg - S.win.open, v => usd(v, 0))} vs strike), and P(UP) counts the seconds already locked in.` : 'P(UP) counts the seconds already locked in.');

    // ══ Feature: pre-trade checklist ══════════════════════════
    function renderChecklist(m, ranked) {
        if (!m) return null;
        const best = ranked && ranked.best, mk = best ? best.r.m : curMarket(m.w);
        const side = best ? best.side : m.pUp >= 0.5 ? 'yes' : 'no';
        let edge = NaN, spread = NaN;
        if (mk) {
            const py = probYes(mk, m), q = side === 'yes' ? py : 1 - py;
            const ask = side === 'yes' ? mk.yes_ask : mk.no_ask > 0 ? mk.no_ask : mk.yes_bid > 0 ? 1 - mk.yes_bid : NaN;
            const bid = side === 'yes' ? mk.yes_bid : mk.no_bid > 0 ? mk.no_bid : mk.yes_ask > 0 ? 1 - mk.yes_ask : NaN;
            if (ask > 0 && isFinite(q)) edge = q - ask;
            if (ask > 0 && bid > 0) spread = ask - bid;
        }
        const ck = TA.checklist({ side, edge, minEdge: set().minEdge, left: m.w.left, elapsed: m.w.elapsed, risk: S.risk, mtf: S.mtf, flip: flipCk(m), score: m.score, regime: m.regime, pModel: m.pModel, emp: m.emp.p, spread });
        const label = { go: 'Green light', caution: 'Caution', skip: 'Skip' }[ck.verdict];
        const v = $('#ck-verdict');
        v.className = 'pill ' + (ck.verdict === 'go' ? 'ok' : ck.verdict === 'caution' ? 'warn' : 'bad');
        v.textContent = `${label} · ${ck.score}/${ck.items.length}`;
        $('#checklist').innerHTML = `<p class="small dim" style="margin:0 0 4px">For ${side === 'yes' ? 'UP' : 'DOWN'}${mk ? ' · ' + esc(mkLabel(mk)) : ''}</p>` + ck.items.map(i => `<div class="ck-row"><span class="ic ${i.ok ? 'ok' : 'no'}">${i.ok ? '✓' : '✕'}</span><span>${esc(i.label)}</span><small class="num">${esc(i.note)}</small></div>`).join('') +
            `<p class="note">Edge and the risk guard must pass. 7+ of 8 = green light; 5–6 = only with a strong edge.</p>`;
        $('#ck-badge').innerHTML = `<span class="ck-dots">${ck.items.map(i => `<i class="${i.ok ? 'ok' : 'no'}"></i>`).join('')}</span><span>Checklist <b class="${ck.verdict === 'go' ? 'up' : ck.verdict === 'skip' ? 'down' : ''}">${label}</b> · ${ck.score}/${ck.items.length}</span>`;
        S.ck = ck; S.ckSide = side;
        return ck;
    }

    // ══ Feature: open positions — hold or sell? ═══════════════
    let posKey = '';
    function renderPositions(m) {
        const now = Date.now();
        const open = S.data.journal.filter(j => (j.kind === 'contract' && !j.result && tEnd(j) > now) || (j.kind === 'spot' && !(j.exit > 0)));
        const key = open.map(j => j.id).join(',');
        if (key !== posKey) {
            posKey = key;
            $('#positions').innerHTML = open.length ? open.map(j => `<div class="pos" data-pos="${esc(j.id)}"><div class="pos-h"><b>${esc(j.label || '')} <span class="num dim">${j.kind === 'contract' ? `${j.qty} × ${cents(j.entry)}` : `${fmt(j.qty, 5)} ₿ @ ${fmt(j.entry, 0)}`}</span></b><span class="pill" data-k="act">—</span></div>
                <div class="win-grid num">${j.kind === 'contract'
                    ? '<div class="kv"><small>Model value</small><b data-k="q">—</b></div><div class="kv"><small>Sell now (net)</small><b data-k="bid">—</b></div><div class="kv"><small>P&amp;L if sold</small><b data-k="upl">—</b></div>'
                    : '<div class="kv"><small>Now</small><b data-k="px">—</b></div><div class="kv"><small>Unrealized</small><b data-k="upl">—</b></div><div class="kv"><small>To stop / target</small><b data-k="dist">—</b></div>'}</div>
                <p class="note" data-k="why"></p>${j.kind === 'contract' ? '<button class="btn sm" data-sold>I sold it</button>' : ''}</div>`).join('') : '<p class="empty">No open trades. Contracts you log appear here until their window settles.</p>';
        }
        let tot = 0;
        open.forEach(j => {
            const el = $(`[data-pos="${CSS.escape(j.id)}"]`); if (!el) return;
            const k = n => $(`[data-k="${n}"]`, el), act = k('act');
            if (j.kind === 'spot') {
                const px = FEED.last ? FEED.last.price : NaN, upl = (px - j.entry) * j.qty * (j.side === 'short' ? -1 : 1);
                tot += isFinite(upl) ? upl : 0;
                k('px').textContent = fmt(px, 0);
                k('upl').innerHTML = `<span class="${upl >= 0 ? 'up' : 'down'}">${usd(upl)}</span>`;
                k('dist').textContent = `${j.stop > 0 ? signed(j.stop - px, v => fmt(v, 0)) : '—'} / ${j.target > 0 ? signed(j.target - px, v => fmt(v, 0)) : '—'}`;
                act.className = 'pill'; act.textContent = j.side === 'short' ? 'Short' : 'Long';
                k('why').textContent = j.stop > 0 || j.target > 0 ? 'Closes itself at the stop or target.' : 'No stop set — consider one in the journal entry.';
                return;
            }
            const mk = S.markets.find(x => x.ticker === j.ticker) || (m && tEnd(j) === m.w.end ? curMarket(m.w) : null);
            const py = m && mk ? probYes(mk, m) : m && tEnd(j) === m.w.end ? m.pUp : NaN;
            const q = j.side === 'yes' ? py : 1 - py;
            const bid = !mk ? NaN : j.side === 'yes' ? mk.yes_bid : mk.no_bid > 0 ? mk.no_bid : mk.yes_ask > 0 ? 1 - mk.yes_ask : NaN;
            const a = TA.positionAdvice(isFinite(q) ? q : (m && tEnd(j) === m.w.end ? (j.side === 'yes' ? m.pUp : 1 - m.pUp) : NaN), bid, j.cost, set().brokerFee);
            const inAvg = m && m.inAvg && tEnd(j) === m.w.end;
            const qq = inAvg ? (j.side === 'yes' ? m.pUp : 1 - m.pUp) : a.hold;
            tot += isFinite(a.upl) ? a.upl * j.qty : 0;
            k('q').textContent = cents(qq);
            k('bid').textContent = isFinite(a.exit) ? cents(a.exit) : '—';
            k('upl').innerHTML = isFinite(a.upl) ? `<span class="${a.upl >= 0 ? 'up' : 'down'}">${usd(a.upl * j.qty)}</span>` : '—';
            const action = inAvg ? 'hold' : a.action;
            el.classList.toggle('sell', action !== 'hold');
            act.className = 'pill ' + (action === 'hold' ? 'ok' : 'warn');
            act.textContent = action === 'hold' ? 'Hold' : action === 'sell' ? 'Consider selling' : 'Consider cutting';
            k('why').textContent = !isFinite(a.exit) ? `Model values it at ${cents(qq)}; no bid to sell into right now.` :
                action === 'sell' ? `The market pays ${cents(a.exit)} after fees — more than the ${cents(qq)} the model thinks it’s worth.` :
                action === 'cut' ? `Only a ${pct(qq, 0)} chance left; selling at ${cents(a.exit)} saves something.` :
                `Worth ${cents(qq)} to the model vs ${cents(a.exit)} if sold now — holding has the better expectation (${usd(a.ev * j.qty)} vs cost).`;
        });
        const ps = $('#pos-sum');
        ps.className = 'pill ' + (!open.length ? '' : tot >= 0 ? 'ok' : 'bad');
        ps.textContent = open.length ? `${open.length} open · ${usd(tot)}` : 'None';
    }
    document.addEventListener('click', async e => {
        const b = e.target.closest('[data-sold]'); if (!b) return;
        const j = S.data.journal.find(x => x.id === b.closest('[data-pos]').dataset.pos); if (!j) return;
        const v = await K.prompt('Sold at', '', 'Price per contract you sold at (0.01–0.99)', 'number');
        if (!(+v > 0 && +v < 1)) return;
        j.result = 'sold'; j.exit = +v; j.exitFee = TA.exchangeFee(+v, 100) / 100 + set().brokerFee; j.src = 'manual'; j.settledAt = Date.now();
        posKey = ''; save(); renderJournal(); renderRisk(); renderEdge(); renderCalendar();
        K.toast(`Sold · ${usd(TA.pnlOf(j))}`);
    });

    // ══ Feature: smart alerts ═════════════════════════════════
    const SMART = { pOn: false, pThr: 80, pMin: 4, gapOn: false, gap: 10, goOn: false, flipOn: false, flipMin: 3 };
    const smart = () => (set().smart = { ...SMART, ...(set().smart || {}) });
    function checkSmart(m, ck) {
        if (!m || S.stale) return;
        const sm = smart(), w = m.w, fired = (S.smartFired = S.smartFired && S.smartFired.w === w.start ? S.smartFired : { w: w.start });
        const conf = Math.max(m.pUp, 1 - m.pUp), side = m.pUp >= 0.5 ? 'UP' : 'DOWN';
        if (sm.pOn && !fired.p && conf >= sm.pThr / 100 && w.left >= sm.pMin) { fired.p = 1; notify(`Model ${side} ${pct(conf, 0)}`, `${mmss(w.left)} left in the ${etTime(w.end)} window`); }
        const mk = curMarket(w), mid = mk && mk.yes_bid > 0 && mk.yes_ask > 0 ? (mk.yes_bid + mk.yes_ask) / 2 : NaN;
        if (sm.gapOn && !fired.g && isFinite(mid) && Math.abs(m.pUp - mid) >= sm.gap / 100 && w.left >= 1.5) { fired.g = 1; notify('Model vs market gap', `Model ${pct(m.pUp, 0)} UP, market ${pct(mid, 0)}`); }
        if (sm.goOn && !fired.c && ck && ck.verdict === 'go') { fired.c = 1; notify('Checklist: green light', `${side} · ${ck.score}/${ck.items.length} checks pass`); }
    }
    function smartUi() {
        const sm = smart();
        return `<div class="ck-sep"></div><p class="small" style="margin:10px 0 4px"><b>Smart alerts</b> <span class="dim">(once per window)</span></p>
            <label class="check"><input type="checkbox" data-sm="pOn" ${sm.pOn ? 'checked' : ''}> Model reaches <input class="inp num xs" data-sm="pThr" type="number" min="55" max="99" value="${sm.pThr}">% either way with ≥ <input class="inp num xs" data-sm="pMin" type="number" min="1" max="14" value="${sm.pMin}"> min left</label>
            <label class="check"><input type="checkbox" data-sm="gapOn" ${sm.gapOn ? 'checked' : ''}> Model and market disagree by ≥ <input class="inp num xs" data-sm="gap" type="number" min="3" max="50" value="${sm.gap}">¢</label>
            <label class="check"><input type="checkbox" data-sm="goOn" ${sm.goOn ? 'checked' : ''}> The pre-trade checklist turns green</label>
            <label class="check"><input type="checkbox" data-sm="flipOn" ${sm.flipOn ? 'checked' : ''}> Price flips across the strike with ≤ <input class="inp num xs" data-sm="flipMin" type="number" min="1" max="10" value="${sm.flipMin}"> min left <span class="dim">(every flip)</span></label>`;
    }
    document.addEventListener('change', e => {
        const i = e.target.closest('[data-sm]'); if (!i) return;
        const sm = smart(), k = i.dataset.sm;
        sm[k] = i.type === 'checkbox' ? i.checked : Math.max(+i.min || 0, Math.min(+i.max || 100, +i.value || SMART[k]));
        save();
        if (i.type === 'checkbox' && i.checked && set().notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    });

    // ══ Feature: next-window outlook ══════════════════════════
    function renderOutlook() {
        const m = S.model, c15 = S.series[900];
        if (!m || !c15) return;
        const next = m.w.end, nextEnd = next + 900000;
        $('#nw-title').textContent = `${etTime(next)}–${etTime(nextEnd)} ET`;
        const etH = +new Date(next).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });
        const curSig = Math.log(m.price / S.win.open) / (m.sigma * Math.sqrt(15));
        const o = TA.nextWindow(c15, Date.now(), m.w.elapsed >= 5 ? curSig : NaN, etH);
        if (!o) { $('#outlook').innerHTML = '<p class="empty">Needs a few days of 15-minute history…</p>'; return; }
        const lean = o.lean, d = lean - 0.5;
        const prof = S.volProf, f = prof && prof.base > 0 ? prof.factor[new Date(next).getUTCHours()] / prof.factor[new Date().getUTCHours()] : NaN;
        $('#outlook').innerHTML = `<div class="nw-big"><b class="${Math.abs(d) < 0.03 ? '' : d > 0 ? 'up' : 'down'}">${Math.abs(d) < 0.03 ? '◆ No lean' : d > 0 ? '▲ Slight UP lean' : '▼ Slight DOWN lean'}</b><span class="dim num">${pct(lean, 0)} UP</span></div>
            <table class="tbl num"><thead><tr><th>History says</th><th>n</th><th>Next up</th></tr></thead><tbody>
            <tr><td>All windows</td><td>${o.n}</td><td>${pct(o.base, 0)}</td></tr>
            ${o.rows.map(r => `<tr><td>${esc(r.label)}</td><td>${r.n}</td><td class="${r.n >= 30 && r.p - o.base > 0.03 ? 'up' : r.n >= 30 && o.base - r.p > 0.03 ? 'down' : ''}">${pct(r.p, 0)}</td></tr>`).join('')}</tbody></table>
            <p class="note">${isFinite(f) ? `Next window is usually ${f > 1.15 ? 'busier' : f < 0.87 ? 'calmer' : 'about as volatile'} (×${fmt(f, 2)} vs now). ` : ''}Rates are shrunk towards the average; edges this small are a tie-breaker, not a signal. The live model takes over once the window opens.</p>`;
    }

    // ══ Feature: P&L calendar ═════════════════════════════════
    function renderCalendar() {
        const off = S.calOff || 0, now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + off, 1);
        const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        $('#cal-title').textContent = first.toLocaleDateString([], { month: 'short', year: 'numeric' });
        const by = new Map();
        S.data.journal.forEach(j => { const p = TA.pnlOf(j); if (p == null) return; const d = new Date(j.settledAt || j.t); if (d.getMonth() !== first.getMonth() || d.getFullYear() !== first.getFullYear()) return; const k = d.getDate(); const v = by.get(k) || { pnl: 0, n: 0 }; v.pnl += p; v.n++; by.set(k, v); });
        const vals = [...by.values()], mx = Math.max(1, ...vals.map(v => Math.abs(v.pnl)));
        let cells = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<div class="dh">${d}</div>`).join('');
        for (let i = 0; i < first.getDay(); i++) cells += '<div class="d pad"></div>';
        for (let d = 1; d <= days; d++) {
            const v = by.get(d), a = v ? 0.12 + 0.5 * Math.abs(v.pnl) / mx : 0;
            const today = off === 0 && d === now.getDate();
            cells += `<div class="d${today ? ' today' : ''}" style="${v ? `background:rgba(${v.pnl >= 0 ? '52,210,123' : '255,91,91'},${a.toFixed(2)})` : ''}" title="${v ? `${v.n} trade${v.n > 1 ? 's' : ''} · ${usd(v.pnl)}` : ''}"><span class="dim">${d}</span>${v ? `<b class="num">${Math.abs(v.pnl) >= 1000 ? (v.pnl < 0 ? '−' : '') + '$' + fmt(Math.abs(v.pnl) / 1000, 1) + 'k' : usd(v.pnl, 0)}</b>` : ''}</div>`;
        }
        const tot = TA.sum(vals.map(v => v.pnl)), green = vals.filter(v => v.pnl > 0).length;
        const best = vals.length ? Math.max(...vals.map(v => v.pnl)) : NaN, worst = vals.length ? Math.min(...vals.map(v => v.pnl)) : NaN;
        $('#calendar').innerHTML = `<div class="cal">${cells}</div>
            <div class="win-grid num" style="margin-top:8px"><div class="kv"><small>Month</small><b class="${tot >= 0 ? 'up' : 'down'}">${vals.length ? usd(tot) : '—'}</b></div><div class="kv"><small>Green days</small><b>${vals.length ? `${green}/${vals.length}` : '—'}</b></div><div class="kv"><small>Best / worst</small><b style="font-size:12.5px">${vals.length ? `${usd(best, 0)} / ${usd(worst, 0)}` : '—'}</b></div></div>`;
    }

    // ══ Feature: trade ticket — check any trade before you place it ═
    S.tk = { side: 'yes', price: '', qty: '' };
    const sideAsk = (mk, side) => !mk ? NaN : side === 'yes' ? mk.yes_ask : mk.no_ask > 0 ? mk.no_ask : mk.yes_bid > 0 ? 1 - mk.yes_bid : NaN;
    const sideBid = (mk, side) => !mk ? NaN : side === 'yes' ? mk.yes_bid : mk.no_bid > 0 ? mk.no_bid : mk.yes_ask > 0 ? 1 - mk.yes_ask : NaN;
    function ticketFrom(r) {
        if (!r) return;
        S.tk.side = r.side === 'no' ? 'no' : 'yes';
        S.tk.price = r.price > 0 && r.price < 1 ? String(Math.round(r.price * 100)) : '';
        S.tk.qty = r.qty > 0 ? String(r.qty) : '';
        const box = $('#ticket'); if (!box.dataset.ready) return;
        $('#tk-price').value = S.tk.price; $('#tk-qty').value = S.tk.qty;
        $$('#tk-side button').forEach(b => b.classList.toggle('on', b.dataset.s === S.tk.side));
        renderTicket(S.model);
    }
    function renderTicket(m) {
        const box = $('#ticket');
        if (!box.dataset.ready) {
            box.dataset.ready = '1';
            box.innerHTML = `<div class="seg full" id="tk-side"><button data-s="yes" class="on">▲ UP / Yes</button><button data-s="no">▼ DOWN / No</button></div>
                <div class="tk-row"><div><label for="tk-price">Your price (¢)</label><input class="inp num" id="tk-price" type="number" inputmode="numeric" min="1" max="99" step="1" placeholder="ask"></div>
                <div><label for="tk-qty">Contracts</label><input class="inp num" id="tk-qty" type="number" inputmode="numeric" min="1" step="1" placeholder="suggested"></div></div>
                <p class="small dim" id="tk-mk" style="margin:0 0 8px"></p>
                <div class="tk-out num" id="tk-out"></div>
                <div id="tk-ck" style="margin-top:10px"></div>
                <div class="tk-fill num" id="tk-fill"></div>
                <div class="tk-acts"><button class="btn sm" id="tk-best">Use best</button><button class="btn sm" id="tk-alert" title="Tell me when this side's ask drops to my price">Alert at price</button><button class="btn sm primary" id="tk-log">Log trade</button></div>
                <p class="note">Checks a trade before you place it on Robinhood: the model’s odds for this window, your break-even after fees, the payoff, a Kelly-based size and the checklist at your price.</p>`;
            $('#tk-side').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; S.tk.side = b.dataset.s; $$('#tk-side button').forEach(x => x.classList.toggle('on', x === b)); renderTicket(S.model); };
            $('#tk-price').oninput = e => { S.tk.price = e.target.value; renderTicket(S.model); };
            $('#tk-qty').oninput = e => { S.tk.qty = e.target.value; renderTicket(S.model); };
            $('#tk-best').onclick = () => S.rec ? ticketFrom(S.rec) : K.toast('No pick yet');
            $('#tk-alert').onclick = contractAlert;
            $('#tk-log').onclick = () => {
                const t = S.tkOut; if (!t) return K.toast('Waiting for prices…');
                addJournal({ kind: 'contract', side: S.tk.side, price: t.price, qty: t.qty || '', q: t.q, label: (S.tk.side === 'yes' ? 'UP' : 'DOWN') + ' · ticket', ticker: t.ticker, ck: t.verdict });
            };
        }
        const pill = $('#tk-verdict');
        if (!m) { $('#tk-out').innerHTML = '<p class="empty">Waiting for live prices…</p>'; return; }
        const st = set(), side = S.tk.side, w = m.w, mk = curMarket(w);
        const py = mk ? probYes(mk, m) : NaN, pw = isFinite(py) ? py : m.pUp;
        const q = side === 'yes' ? pw : 1 - pw, ask = sideAsk(mk, side), bid = sideBid(mk, side);
        const typed = +S.tk.price, price = typed >= 1 && typed <= 99 ? typed / 100 : ask > 0 ? ask : NaN;
        const e = isFinite(price) ? TA.evaluate(q, price, st.brokerFee) : null;
        $('#tk-mk').innerHTML = `${mk ? esc(mkLabel(mk)) : 'This window'} · ask ${cents(ask)} · bid ${cents(bid)} · ${mmss(w.left)} left${!(typed >= 1) && ask > 0 ? ' · <span class="dim">using the ask</span>' : ''}`;
        if (!e) { S.tkOut = null; $('#tk-out').innerHTML = '<p class="empty">Enter a price, or wait for the contract’s quotes.</p>'; $('#tk-ck').innerHTML = ''; pill.className = 'pill'; pill.textContent = '—'; return; }
        const guard = S.risk && S.risk.state !== 'ok';
        const kQty = guard ? 0 : Math.max(0, Math.floor(Math.min(st.bankroll * st.kellyFrac * e.kelly, st.bankroll * st.riskPct / 100) / e.cost));
        const qty = +S.tk.qty >= 1 ? Math.floor(+S.tk.qty) : kQty;
        const ck = TA.checklist({ side, edge: e.edge, minEdge: st.minEdge, left: w.left, elapsed: w.elapsed, risk: S.risk, mtf: S.mtf, flip: flipCk(m), score: m.score, regime: m.regime, pModel: m.pModel, emp: m.emp.p, spread: ask > 0 && bid > 0 ? ask - bid : NaN });
        S.tkOut = { price, qty, q, verdict: ck.verdict, ticker: mk ? mk.ticker : '', side, end: w.end };
        renderTicketFill(mk, side, qty, q);
        $('#tk-out').innerHTML = `
            <div class="kv"><small>Model odds</small><b>${pct(q, 0)}</b></div>
            <div class="kv"><small>Break-even</small><b>${pct(e.cost, 0)}</b></div>
            <div class="kv"><small>Edge</small><b class="${e.edge >= st.minEdge ? 'up' : e.edge < 0 ? 'down' : ''}">${signed(e.edge, cents)}</b></div>
            <div class="kv"><small>EV / contract</small><b class="${e.ev >= 0 ? 'up' : 'down'}">${usd(e.ev)}</b></div>
            <div class="kv"><small>If right</small><b class="up">+${usd(qty * (1 - e.cost))}</b></div>
            <div class="kv"><small>If wrong</small><b class="down">−${usd(qty * e.cost)}</b></div>
            <div class="kv"><small>Cost</small><b>${usd(qty * e.cost)}</b></div>
            <div class="kv"><small>Suggested size</small><b>${kQty}</b></div>
            <div class="kv"><small>Fill</small><b style="font-size:12.5px">${!(ask > 0) ? '—' : price >= ask ? 'Now (at ask)' : 'Limit · waits'}</b></div>`;
        const label = { go: 'Green light', caution: 'Caution', skip: 'Skip' }[ck.verdict];
        pill.className = 'pill ' + (ck.verdict === 'go' ? 'ok' : ck.verdict === 'caution' ? 'warn' : 'bad');
        pill.textContent = `${label} · ${ck.score}/${ck.items.length}`;
        const fails = ck.items.filter(i => !i.ok);
        $('#tk-ck').innerHTML = `${guard ? guardBanner(S.risk) : ''}<div class="ck-badge" style="margin:0"><span class="ck-dots">${ck.items.map(i => `<i class="${i.ok ? 'ok' : 'no'}"></i>`).join('')}</span><span>${fails.length ? 'Fails: ' + fails.map(i => esc(i.label.toLowerCase())).join(', ') : 'Every check passes'}</span></div>
            <p class="small dim" style="margin:6px 0 0">${e.ev > 0 ? `Pays ${usd(e.ev)} per contract on average at ${cents(price)}. ` : `At ${cents(price)} this loses ${usd(-e.ev)} per contract on average — the model wants ${cents(Math.max(0, q - st.minEdge - e.fee))} or less. `}${price < ask ? `Below the ask (${cents(ask)}), so it only fills if the market comes to you.` : ''}</p>`;
    }

    // ══ Feature: what-if explorer ═════════════════════════════
    S.wi = { live: true, d: 0, left: 10 };
    function renderWhatIf(m) {
        const box = $('#whatif');
        if (!m) return;
        const s15 = m.price * m.sigma * Math.sqrt(15), span = Math.max(50, Math.ceil(s15 * 3 / 10) * 10);
        if (!box.dataset.ready) {
            box.dataset.ready = '1';
            box.innerHTML = `<div class="wi-big"><b class="num" id="wi-p">—</b><span class="small dim num" id="wi-fair"></span></div>
                <p class="small dim num" id="wi-desc" style="margin:0"></p>
                <div class="wi-s"><div class="lab"><span>BTC vs strike</span><b class="num" id="wi-dv"></b></div><input type="range" id="wi-d" step="1"></div>
                <div class="wi-s"><div class="lab"><span>Minutes left</span><b class="num" id="wi-lv"></b></div><input type="range" id="wi-l" min="0.5" max="15" step="0.25"></div>
                <table class="tbl num" style="margin-top:8px"><thead><tr><th>For UP to be</th><th>BTC needs</th><th>vs now</th></tr></thead><tbody id="wi-need"></tbody></table>
                <p class="note">Same model as the live panels (volatility, drift and calibration). Drag a slider to explore; “Now” snaps back to live.</p>`;
            $('#wi-d').oninput = e => { S.wi.live = false; S.wi.d = +e.target.value; renderWhatIf(S.model); };
            $('#wi-l').oninput = e => { S.wi.live = false; S.wi.left = +e.target.value; renderWhatIf(S.model); };
            $('#wi-now').onclick = () => { S.wi.live = true; renderWhatIf(S.model); };
        }
        const open = S.win.open;
        if (S.wi.live) { S.wi.d = Math.round(m.price - open); S.wi.left = Math.max(0.5, Math.round(m.w.left * 4) / 4); }
        const dIn = $('#wi-d'); dIn.min = -span; dIn.max = span;
        if (document.activeElement !== dIn) dIn.value = TA.clamp(S.wi.d, -span, span);
        if (document.activeElement !== $('#wi-l')) $('#wi-l').value = S.wi.left;
        const px = open + S.wi.d, left = S.wi.left;
        const p = TA.calibrate(TA.probAbove(px, open, left, m.sigma, m.drift), m.cal);
        $('#wi-p').className = 'num ' + (p >= 0.55 ? 'up' : p <= 0.45 ? 'down' : '');
        $('#wi-p').textContent = `${pct(p, 0)} UP`;
        $('#wi-fair').textContent = `fair UP ${cents(p)} · DOWN ${cents(1 - p)}`;
        $('#wi-dv').textContent = signed(S.wi.d, v => usd(v, 0));
        $('#wi-lv').textContent = mmss(left);
        $('#wi-desc').textContent = `${S.wi.live ? 'Live: ' : 'If '}BTC is at ${fmt(px, 0)} with ${mmss(left)} left (${fmt(S.wi.d / Math.max(1e-9, m.price * Math.sqrt(Math.max(TA.effVar(m.sigma, left), 1e-12))), 1)}σ from the strike).`;
        $('#wi-need').innerHTML = [0.6, 0.7, 0.8, 0.9].map(t => {
            const need = TA.priceFor(t, open, left, m.sigma, m.drift, m.cal);
            return `<tr><td>${pct(t, 0)}</td><td>${fmt(need, 0)}</td><td class="${need <= m.price ? 'up' : ''}">${isFinite(need) ? signed(need - m.price, v => usd(v, 0)) : '—'}</td></tr>`;
        }).join('');
    }

    // ══ Feature: when the model is right ══════════════════════
    function renderTiming() {
        const bt = TA.backtest(FEED.c1, [2, 4, 6, 8, 10, 12, 13], 60, set().seasonal ? S.volProf : null);
        const tm = TA.timing(bt.samples || [], S.data.journal);
        const box = $('#timing');
        if (!tm.model.length) { box.innerHTML = '<p class="empty">Needs a few hours of 1-minute history…</p>'; return; }
        $('#tm-sum').textContent = `${Math.round(bt.windows || 0)} windows`;
        const lo = 0.5, hi = Math.max(0.8, ...tm.model.map(r => r.hit));
        const youRows = tm.you.filter(r => r.n);
        box.innerHTML = `<div class="tm-bars num">${tm.model.slice().reverse().map(r => `<div title="${r.n} calls · Brier ${fmt(r.brier, 3)} · confidence ${pct(r.conf, 0)}"><span>${pct(r.hit, 0)}</span><i class="${r.left === tm.bestLeft ? 'best' : ''}" style="height:${Math.max(4, (r.hit - lo) / (hi - lo) * 100).toFixed(0)}%"></i>${r.left}m</div>`).join('')}</div>
            <p class="small dim" style="margin:2px 0 8px">Bars: how often the model’s call was right, by minutes left. <span class="up">Green</span> = where its confidence matches reality best.</p>
            <table class="tbl num"><thead><tr><th>Min left</th><th>Calls</th><th>Right</th><th>It said</th><th>Verdict</th></tr></thead><tbody>${tm.model.slice().reverse().map(r => `<tr${r.left === tm.bestLeft ? ' class="best"' : ''}><td>${r.left}</td><td>${r.n}</td><td>${pct(r.hit, 0)}</td><td>${pct(r.conf, 0)}</td><td class="${Math.abs(r.gap) < 0.04 ? 'up' : r.gap < 0 ? 'down' : 'dim'}">${Math.abs(r.gap) < 0.04 ? 'trust it' : r.gap < 0 ? 'over-confident' : 'too cautious'}</td></tr>`).join('')}</tbody></table>
            <p class="small" style="margin:12px 0 4px"><b>Your entries</b> <span class="dim">(settled contracts, by minutes left when you entered)</span></p>
            ${youRows.length ? `<table class="tbl num"><thead><tr><th>Min left</th><th>Trades</th><th>Won</th><th>P&amp;L</th></tr></thead><tbody>${youRows.map(r => `<tr${tm.bestYou && r.lo === tm.bestYou.lo ? ' class="best"' : ''}><td>${r.lo}–${r.hi}</td><td>${r.n}</td><td>${pct(r.win, 0)}</td><td class="${r.pnl >= 0 ? 'up' : 'down'}">${usd(r.pnl)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Log contract trades to see your best entry timing.</p>'}
            <p class="note">${isFinite(tm.bestLeft) ? `The model is best calibrated with about ${tm.bestLeft} min left. ` : ''}${tm.bestYou && tm.bestYou.pnl > 0 ? `Your trades have done best entered with ${tm.bestYou.lo}–${tm.bestYou.hi} min left. ` : ''}Earlier calls are less certain but contracts are cheaper; late calls are surer but usually priced in.</p>`;
    }

    // ══ Feature: goals & discipline ═══════════════════════════
    function renderDiscipline() {
        const st = set(), d = TA.discipline(S.data.journal, st, Date.now());
        const pill = $('#dc-score');
        pill.className = 'pill ' + (!isFinite(d.score) ? '' : d.score >= 85 ? 'ok' : d.score >= 65 ? 'warn' : 'bad');
        pill.textContent = isFinite(d.score) ? `Discipline ${d.score}` : 'No data yet';
        const pnl = d.today.pnl, goal = d.goal, lim = d.limit;
        const wPos = goal > 0 ? Math.min(50, Math.max(0, pnl) / goal * 50) : 0, wNeg = lim > 0 ? Math.min(50, Math.max(0, -pnl) / lim * 50) : 0;
        const g = d.groups, row = (k, name) => `<tr><td>${name}</td><td>${g[k].n}</td><td>${pct(g[k].win, 0)}</td><td class="${g[k].pnl >= 0 ? 'up' : 'down'}">${g[k].settled ? usd(g[k].pnl) : '—'}</td></tr>`;
        const msg = d.reached ? `<p class="guard" style="background:var(--up-soft);border-color:rgba(52,210,123,.45);color:#b6f2cf">${I('target', 'sm')} Daily goal reached — protecting a green day is a win. Consider stopping here.</p>`
            : S.risk && S.risk.state !== 'ok' ? guardBanner(S.risk) : '';
        const box = $('#discipline');
        const prev = $('[data-dg]', box), focused = prev && document.activeElement === prev;
        if (focused) return;   // don't redraw under the cursor
        box.innerHTML = `${msg}<div class="goal"><div class="lab num"><span>Today <b class="${pnl >= 0 ? 'up' : 'down'}">${usd(pnl)}</b> · ${d.today.trades} trade${d.today.trades === 1 ? '' : 's'}</span><span>${lim > 0 ? `−${usd(lim, 0)}` : 'no limit'} · ${goal > 0 ? `+${usd(goal, 0)}` : 'no goal'}</span></div>
                <div class="track"><u></u><i style="left:${50 - wNeg}%;width:${wNeg}%;background:var(--down)"></i><i style="left:50%;width:${wPos}%;background:var(--up)"></i></div></div>
            <label class="check" style="margin:0 0 8px">Daily profit goal $<input class="inp num xs" data-dg type="number" min="0" step="5" value="${goal || ''}" placeholder="off" style="width:72px"></label>
            <table class="tbl num"><thead><tr><th>Checklist at entry</th><th>Trades</th><th>Won</th><th>P&amp;L</th></tr></thead><tbody>
                ${row('go', '<span class="up">Green light</span>')}${row('caution', '<span style="color:var(--gold)">Caution</span>')}${row('skip', '<span class="down">Skip</span>')}${g.none.n ? row('none', '<span class="dim">Not recorded</span>') : ''}</tbody></table>
            <p class="note">Last 30 days. Discipline = share of trades taken when the checklist wasn’t “Skip” and the risk guard was clear${d.breaks ? ` (${d.breaks} broke the rules)` : ''}. If “Skip” trades lose money, the checklist is doing its job — trust it.</p>`;
    }
    document.addEventListener('change', e => {
        const i = e.target.closest('[data-dg]'); if (!i) return;
        set().dailyGoal = Math.max(0, Math.min(1e7, +i.value || 0)); save();
        i.blur(); renderDiscipline();
    });

    // ══ Feature: focus view — one glance, screen stays awake ══
    let wake = null;
    const keepAwake = () => { try { if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(l => { wake = l; l.addEventListener('release', () => { wake = null; }); }).catch(() => { }); } catch (e) { } };
    function setFocus(on) {
        S.focus = on;
        $('#focus').hidden = !on;
        if (on) { keepAwake(); renderFocus(S.model); $('#focus-x').focus(); }
        else if (wake) { wake.release().catch(() => { }); wake = null; }
    }
    document.addEventListener('visibilitychange', () => { if (S.focus && !document.hidden) keepAwake(); });
    function renderFocus(m) {
        if (!S.focus) return;
        const box = $('#focus-in');
        if (!box.dataset.ready) {
            box.dataset.ready = '1';
            box.innerHTML = `<div class="fo-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="5"/><circle id="fo-ring" cx="50" cy="50" r="45" fill="none" stroke="#5b7bff" stroke-width="5" stroke-linecap="round" stroke-dasharray="282.74" stroke-dashoffset="0" style="transition:stroke-dashoffset 1s linear, stroke .3s"/></svg><div class="c"><small id="fo-wl">Window</small><b class="num" id="fo-left">--:--</b></div></div>
                <div><div class="fo-px num" id="fo-px">—</div><div class="fo-sub num" id="fo-sub"></div></div>
                <div class="fo-bar num"><div class="pu" id="fo-pu" style="width:50%">▲ 50%</div><div class="pd" id="fo-pd">50% ▼</div></div>
                <div class="fo-act" id="fo-act"></div>
                <div class="fo-chips num" id="fo-chips"></div>
                <p class="fo-hint">Your screen stays awake while this is open · Esc or F to close</p>`;
        }
        if (!m) return;
        const w = m.w, open = S.win.open, p = m.pUp, d = m.price - open;
        $('#fo-left').textContent = mmss(w.left);
        $('#fo-wl').textContent = etTime(w.end) + ' close';
        const ring = $('#fo-ring'); ring.setAttribute('stroke-dashoffset', String(282.74 * (w.elapsed / 15))); ring.setAttribute('stroke', w.left < 1 ? '#ffbd59' : '#5b7bff');
        $('#fo-px').textContent = fmt(m.price, 2);
        $('#fo-sub').innerHTML = `<span class="${d >= 0 ? 'up' : 'down'}">${signed(d, v => usd(v, 0))}</span> vs strike ${fmt(open, 2)}`;
        $('#fo-pu').style.width = `${(p * 100).toFixed(1)}%`;
        $('#fo-pu').textContent = `▲ ${pct(p, 0)}`; $('#fo-pd').textContent = `${pct(1 - p, 0)} ▼`;
        const r = S.guest ? null : S.rec, ck = S.ck, act = $('#fo-act');
        if (S.guest) { act.className = 'fo-act'; act.innerHTML = `<span class="dim">Sign in (free) for the best position</span>`; }
        else
        act.className = 'fo-act ' + (r && r.kind === 'contract' ? (r.side === 'yes' ? 'long' : 'short') : '');
        if (!S.guest) act.innerHTML = r ? `<b>${r.kind === 'contract' ? `Buy ${r.side === 'yes' ? 'UP' : 'DOWN'} @ ${cents(r.price)}${r.qty ? ` · ${r.qty}×` : ''}` : esc(r.label.replace(/\s*\(.*\)$/, ''))}</b><span class="small dim">${ck ? `Checklist ${{ go: 'green light', caution: 'caution', skip: 'skip' }[ck.verdict]} · ${ck.score}/${ck.items.length}` : ''}${r.kind === 'contract' ? ` · model ${pct(r.q, 0)}` : ''}</span>` : '<span class="dim">Analysing…</span>';
        const fc = TA.forecast(m.price, open, w.left, m.sigma, m.drift, m.cal), mk = curMarket(w), mid = mk && mk.yes_bid > 0 && mk.yes_ask > 0 ? (mk.yes_bid + mk.yes_ask) / 2 : NaN;
        $('#fo-chips').innerHTML = `<span>80% range <b>${fmt(fc.p80[0], 0)}–${fmt(fc.p80[1], 0)}</b></span>${isFinite(mid) ? `<span>Market <b>${pct(mid, 0)}</b> UP</span><span>Consensus <b>${pct(m.pCons, 0)}</b></span>` : ''}<span>Flip <b>${signed(fc.flip, v => usd(v, 0))}</b></span>${m.flip && m.w.left <= 5 ? `<span>Late flips <b>${m.flip.x3}</b></span>` : S.lf && S.lf.n ? `<span>Late flips avg <b>${fmt(S.lf.avgFlips, 1)}</b></span>` : ''}${$('#pos-sum').textContent !== 'None' ? `<span>Open <b>${esc($('#pos-sum').textContent)}</b></span>` : ''}`;
    }


    // ══ Kalshi: order book, flow, hourly strikes, model vs market ══
    S.kb = null; S.kt = []; S.kTicker = ''; S.kErr = ''; S.consW = 0.5; S.kc = new Map(); S.hourly = []; S.hrErr = ''; S.sb = null;
    async function loadKalshi() {
        if (document.hidden) return;
        const mk = curMarket(TA.windowOf(Date.now()));
        if (!mk) { S.kb = null; S.kt = []; S.kTicker = ''; S.kErr = ''; return; }
        try {
            const [b, t] = await Promise.all([FEED.kalshi('book', mk.ticker), FEED.kalshi('trades', mk.ticker)]);
            S.kTicker = mk.ticker; S.kb = b; S.kt = t.trades || []; S.kErr = ''; S.ts.kb = Date.now();
        } catch (e) { S.kErr = e.locked ? 'Sign in to see the Kalshi book' : 'Kalshi unavailable'; }
    }
    const kbookFor = mk => (mk && S.kb && S.kTicker === mk.ticker ? S.kb : null);

    function renderKbook(m) {
        const box = $('#kbook'), pill = $('#kb-state');
        const mk = m ? curMarket(m.w) : null, b = kbookFor(mk);
        if (!b) { pill.className = 'pill ' + (S.kErr ? 'bad' : ''); pill.textContent = S.kErr || (mk ? 'Loading' : 'No contract'); box.innerHTML = `<p class="empty">${S.kErr ? 'Couldn’t reach Kalshi right now.' : mk ? 'Loading the Kalshi book…' : 'No open 15-minute contract right now.'}</p>`; return; }
        const up = TA.kalshiAsks(b, 'yes').slice(0, 7), dn = TA.kalshiAsks(b, 'no').slice(0, 7);
        const bu = b.yes[0], bd = b.no[0];
        const spread = up[0] && bu ? up[0][0] - bu[0] : NaN;
        const depth = side => TA.sum((side === 'yes' ? b.no : b.yes).map(([, q]) => q));
        const max = Math.max(1, ...up.map(x => x[1]), ...dn.map(x => x[1]));
        pill.className = 'pill ' + (spread <= 0.02 ? 'ok' : spread <= 0.05 ? 'warn' : 'bad');
        pill.textContent = isFinite(spread) ? 'Spread ' + cents(spread) : 'One-sided';
        const col = (rows, side) => `<div class="kb-col ${side}"><div class="kb-h"><span>Buy ${side === 'yes' ? '▲ UP' : '▼ DOWN'}</span><span>Qty</span></div>${rows.length ? rows.map(([p, q]) => `<div class="kb-r"><i style="width:${(q / max * 100).toFixed(1)}%"></i><b>${cents(p)}</b><span>${fmt(q, 0)}</span></div>`).join('') : '<p class="empty">No offers</p>'}</div>`;
        const q = m.w ? probYes(mk, m) : NaN;
        const fills = [10, 50, 100].map(n => {
            const side = S.tk.side, f = TA.bookFill(TA.kalshiAsks(b, side), n), qq = side === 'yes' ? q : 1 - q;
            const e = isFinite(f.avg) && isFinite(qq) ? TA.evaluate(qq, f.avg, set().brokerFee) : null;
            return `<span>${n}× ${side === 'yes' ? 'UP' : 'DOWN'} <b>${isFinite(f.avg) ? fmt(f.avg * 100, 1) + '¢' : '—'}</b>${f.short ? ` <em class="down">${fmt(f.short, 0)} short</em>` : e ? ` <em class="${e.edge >= set().minEdge ? 'up' : e.edge < 0 ? 'down' : 'dim'}">${signed(e.edge, cents)}</em>` : ''}</span>`;
        }).join('');
        box.innerHTML = `<div class="kb num">${col(up, 'yes')}${col(dn, 'no')}</div>
            <div class="fc-chips num"><span>UP bid <b>${bu ? cents(bu[0]) : '—'}</b> · ask <b>${up[0] ? cents(up[0][0]) : '—'}</b></span><span>Offered: UP <b>${fmt(depth('yes'), 0)}</b> · DOWN <b>${fmt(depth('no'), 0)}</b></span></div>
            <div class="fc-chips num kb-fill" title="Average price if you bought this many now, walking the book (side from the trade ticket)">${fills}</div>`;
    }

    function renderKflow(m) {
        const box = $('#kflow'), pill = $('#kf-lean');
        const mk = m ? curMarket(m.w) : null;
        if (!mk || S.kTicker !== mk.ticker) { pill.className = 'pill'; pill.textContent = '—'; box.innerHTML = `<p class="empty">${S.kErr ? 'Couldn’t reach Kalshi right now.' : 'Waiting for Kalshi trades…'}</p>`; return; }
        const f = TA.kflow(S.kt, Date.now(), 300, 250), tot = f.up + f.dn;
        pill.className = 'pill ' + (!tot || Math.abs(f.lean) < 0.15 ? '' : f.lean > 0 ? 'ok' : 'bad');
        pill.textContent = !tot ? 'Quiet' : Math.abs(f.lean) < 0.15 ? 'Balanced' : (f.lean > 0 ? 'Buying UP ' : 'Buying DOWN ') + pct(Math.abs(f.lean), 0);
        const agree = tot && m && Math.abs(f.lean) >= 0.15 && Math.abs(m.pUp - 0.5) > 0.05 ? (f.lean > 0) === (m.pUp > 0.5) : null;
        const last = (S.kt || []).slice().sort((a, b) => b.t - a.t).slice(0, 6);
        box.innerHTML = `<div class="kf-bar num"><div class="pu" style="width:${tot ? (f.up / tot * 100).toFixed(1) : 50}%">▲ ${fmt(f.up, 0)}</div><div class="pd">${fmt(f.dn, 0)} ▼</div></div>
            <div class="fc-chips num"><span>Last 5 min · <b>${f.n}</b> trades</span><span>UP <b>${usd(f.upUsd, 0)}</b> · DOWN <b>${usd(f.dnUsd, 0)}</b></span><span>Big prints <b>${f.big.length}</b></span></div>
            <div class="kf-tape num">${last.length ? last.map(t => `<div class="${t.side === 'yes' ? 'up' : 'down'}"><span class="dim">${esc(new Date(t.t).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }))}</span><b>${t.side === 'yes' ? '▲ UP' : '▼ DOWN'}</b><span>${cents(t.side === 'yes' ? t.yes : 1 - t.yes)}</span><span>${fmt(t.count, 0)}×</span></div>`).join('') : '<p class="empty">No trades yet in this contract.</p>'}</div>
            <p class="small dim" style="margin:8px 0 0">${agree == null ? 'Who is taking each side of this window’s contract on Kalshi, by contracts bought at the ask.' : agree ? 'The crowd is buying the same side the model favours.' : '<span class="down">The crowd is buying against the model</span> — size down or wait for confirmation.'}</p>`;
    }

    async function loadHourly() {
        if (document.hidden) return;
        try {
            const mk = await FEED.markets('open', 'btch');
            const now = Date.now(), live = mk.filter(m => Date.parse(m.close_time) > now + 120000 && (m.floor_strike > 0 || m.cap_strike > 0));
            const next = Math.min(...live.map(m => Date.parse(m.close_time)));
            S.hourly = live.filter(m => Math.abs(Date.parse(m.close_time) - next) < 60000); S.hrErr = '';
        } catch (e) { S.hrErr = 'Hourly contracts unavailable'; }
    }
    function renderHourly(m) {
        const box = $('#hourly');
        if (!S.hourly.length || !m) { $('#hr-close').textContent = ''; box.innerHTML = `<p class="empty">${S.hrErr ? 'Couldn’t load the hourly contracts right now.' : 'Loading the hourly Bitcoin strikes…'}</p>`; return; }
        const close = Date.parse(S.hourly[0].close_time), st = set();
        $('#hr-close').textContent = 'closes ' + etTime(close) + ' ET';
        const K = x => x.floor_strike > 0 ? x.floor_strike : x.cap_strike;
        const rows = S.hourly.slice().sort((a, b) => Math.abs(K(a) - m.price) - Math.abs(K(b) - m.price)).slice(0, 7).sort((a, b) => K(a) - K(b)).map(x => {
            const p = probYes(x, m), y = sideAsk(x, 'yes'), n = sideAsk(x, 'no');
            const ey = isFinite(p) && y > 0 && y < 1 ? TA.evaluate(p, y, st.brokerFee) : null, en = isFinite(p) && n > 0 && n < 1 ? TA.evaluate(1 - p, n, st.brokerFee) : null;
            const best = [ey && { side: 'yes', e: ey, px: y }, en && { side: 'no', e: en, px: n }].filter(Boolean).sort((a, b) => b.e.ev - a.e.ev)[0];
            return { x, p, y, n, best };
        });
        const top = rows.filter(r => r.best && r.best.e.edge >= st.minEdge).sort((a, b) => b.best.e.ev - a.best.e.ev)[0];
        const name = x => (x.strike_type || '').startsWith('less') ? 'below' : x.strike_type === 'between' ? 'in' : 'above';
        box.innerHTML = `<table class="tbl num"><thead><tr><th>Strike</th><th>Model</th><th>Yes / No ask</th><th>Best</th></tr></thead><tbody>${rows.map(r => `<tr class="${r === top ? 'best' : ''}"><td>${name(r.x)} ${fmt(K(r.x), 0)}<br><span class="small dim">${signed(K(r.x) - m.price, v => usd(v, 0))}</span></td><td><b>${pct(r.p, 0)}</b></td><td>${cents(r.y)} / ${cents(r.n)}</td><td class="${r.best && r.best.e.edge >= st.minEdge ? 'up' : r.best && r.best.e.edge < 0 ? 'down' : 'dim'}">${r.best ? `${r.best.side.toUpperCase()} ${signed(r.best.e.edge, cents)}` : '—'}</td></tr>`).join('')}</tbody></table>
            <p class="small dim" style="margin:8px 0 0">${top ? `Best: <b>${top.best.side.toUpperCase()} ${esc(name(top.x))} ${fmt(K(top.x), 0)}</b> at ${cents(top.best.px)} — model ${pct(top.best.side === 'yes' ? top.p : 1 - top.p, 0)}, EV ${usd(top.best.e.ev)} per contract.` : 'No hourly strike clears your minimum edge right now.'} Same model, priced to the hourly close (KXBTCD).</p>`;
    }

    // Model vs market: live snapshots (minutes 5 & 10) plus settled windows
    // replayed from Kalshi's 1-minute quote history against the backtest.
    let kcBusy = false;
    async function loadScoreHistory() {
        if (kcBusy || document.hidden || !S.btSamples) return;
        kcBusy = true;
        try {
            const todo = S.settledMk.filter(x => /15M/i.test(x.ticker) && (x.result === 'yes' || x.result === 'no') && !S.kc.has(x.ticker)).slice(0, 4);
            for (const x of todo) {
                const close = Date.parse(x.close_time) / 1000;
                try { const r = await FEED.kalshi('candles', x.ticker, `&open=${close - 900}&close=${close}`); S.kc.set(x.ticker, r.candles || []); }
                catch (e) { if (e.locked) return; S.kc.set(x.ticker, []); }
            }
        } finally { kcBusy = false; }
        renderKscore();
    }
    function scoreRows() {
        const out = new Map();
        for (const r of S.data.scorecard) {
            if (r.up == null) continue;
            [[5, r.p5, r.m5], [10, r.p10, r.m10]].forEach(([cp, p, mm]) => { if (isFinite(p) && isFinite(mm)) out.set(r.start + ':' + cp, { model: p, market: mm, up: r.up, src: 'live' }); });
        }
        for (const x of S.settledMk) {
            const c = S.kc.get(x.ticker); if (!c || !c.length || !S.btSamples) continue;
            const start = Date.parse(x.close_time) - 900000;
            for (const cp of [5, 10]) {
                const key = start + ':' + cp; if (out.has(key)) continue;
                const smp = S.btSamples.get(Math.round(start / 1000) + ':' + cp); if (!smp) continue;
                const k = c.find(k => k.t === start / 1000 + cp * 60);
                const mm = k ? (k.bid > 0 && k.ask > 0 ? (k.bid + k.ask) / 2 : k.last) : NaN;
                if (isFinite(mm)) out.set(key, { model: smp.p, market: mm, up: x.result === 'yes', src: 'replay' });
            }
        }
        return [...out.values()];
    }
    function renderKscore() {
        const box = $('#kscore'), rows = scoreRows(), sb = TA.scoreboard(rows, set().brokerFee);
        S.sb = sb; S.consW = sb.n >= 20 ? sb.w : 0.5;
        $('#ks-n').textContent = sb.n ? sb.n + ' calls' : '—';
        if (!sb.n) { box.innerHTML = '<p class="empty">Builds up as windows settle: the model’s odds and the Kalshi price at minutes 5 and 10, then who was right.</p>'; return; }
        const better = sb.brierModel < sb.brierMarket;
        const st = sb.strat.find(x => x.n >= 5 && x.avg > 0);
        box.innerHTML = `<div class="ks num">
                <div class="${better ? 'win' : ''}"><small>Model</small><b>${pct(sb.hitModel, 0)}</b><span>Brier ${fmt(sb.brierModel, 3)}</span></div>
                <div class="vs">vs</div>
                <div class="${!better ? 'win' : ''}"><small>Kalshi market</small><b>${pct(sb.hitMarket, 0)}</b><span>Brier ${fmt(sb.brierMarket, 3)}</span></div>
            </div>
            <table class="tbl num"><thead><tr><th>When they disagree by</th><th>Trades</th><th>Win</th><th>Avg / contract</th></tr></thead><tbody>${sb.strat.map(x => `<tr class="${x === st ? 'best' : ''}"><td>≥ ${cents(x.gap)}</td><td>${x.n}</td><td>${pct(x.win, 0)}</td><td class="${x.avg > 0 ? 'up' : x.avg < 0 ? 'down' : 'dim'}">${isFinite(x.avg) ? signed(x.avg, usd) : '—'}</td></tr>`).join('')}</tbody></table>
            <p class="small dim" style="margin:8px 0 0">${sb.n < 20 ? 'Early days — needs 20+ calls before the blend weight is used. ' : ''}Best blend: <b>${pct(sb.w, 0)} model / ${pct(1 - sb.w, 0)} market</b> (Brier ${fmt(sb.brierBlend, 3)}). ${st ? `Backing the model when it disagrees by ${cents(st.gap)}+ has paid ${usd(st.avg)} per contract.` : 'Backing the model against the market hasn’t paid yet — favour trades where both agree.'} Lower Brier = better calibrated.</p>`;
    }

    // Contract price alert: notify once when this side's ask drops to my price.
    async function contractAlert() {
        const t = S.tkOut; if (!t) return K.toast('Waiting for prices…');
        const typed = +S.tk.price;
        const price = typed >= 1 && typed <= 99 ? typed / 100 : t.price;
        if (!(price > 0 && price < 1)) return K.toast('Enter a price first');
        S.data.alerts.push({ id: K.uid(), kind: 'contract', side: t.side, price: +price.toFixed(2), end: t.end, on: true });
        if (S.data.alerts.length > 50) S.data.alerts.shift();
        save(); renderAlerts();
        K.toast(`Alert set: ${t.side === 'yes' ? 'UP' : 'DOWN'} at ${cents(price)} or better this window`);
        if (set().notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    }
    function checkContractAlerts(m) {
        if (!m) return;
        const mk = curMarket(m.w); let hit = false;
        S.data.alerts.forEach(a => {
            if (a.kind !== 'contract' || !a.on) return;
            if (Date.now() >= a.end) { a.on = false; a.hit = a.end; hit = true; return; }
            if (!mk || Math.abs(Date.parse(mk.close_time) - a.end) > 90000) return;
            const ask = sideAsk(mk, a.side);
            if (ask > 0 && ask <= a.price + 1e-9) { a.on = false; a.hit = Date.now(); hit = true; notify(`${a.side === 'yes' ? 'UP' : 'DOWN'} now ${cents(ask)}`, `Your ${cents(a.price)} alert · ${mmss(m.w.left)} left`); }
        });
        if (hit) { save(); renderAlerts(); }
    }

    // Trade ticket: what the order would actually fill at on the Kalshi book.
    function renderTicketFill(mk, side, qty, q) {
        const el = $('#tk-fill'); if (!el) return;
        const b = kbookFor(mk);
        if (!b) { el.innerHTML = ''; return; }
        const n = Math.max(1, qty || 1), f = TA.bookFill(TA.kalshiAsks(b, side), n);
        if (!isFinite(f.avg)) { el.innerHTML = '<span class="dim">No offers on this side of the Kalshi book.</span>'; return; }
        const e = TA.evaluate(q, f.avg, set().brokerFee);
        el.innerHTML = `<span>Book fill for ${fmt(f.filled, 0)}×: avg <b>${fmt(f.avg * 100, 1)}¢</b>, worst ${cents(f.worst)}</span><span class="${e.edge >= set().minEdge ? 'up' : e.edge < 0 ? 'down' : ''}">edge at avg ${signed(e.edge, cents)}</span>${f.short ? `<span class="down">only ${fmt(f.filled, 0)} available</span>` : ''}`;
    }


    // ══ Late flips: how often price crosses the strike near the close ══
    S.lf = null; S.flip = null;
    const FLIP_LAST = 5;
    function flipHistory() { S.lf = TA.lateFlips(FEED.c1, FLIP_LAST); }
    // Called every second from compute(): live crossings of the strike this window.
    function trackFlip(w, price, open, now) {
        if (!S.flip || S.flip.start !== w.start) S.flip = { start: w.start, end: w.end, st: null };
        const r = TA.flipStep(S.flip.st, price, open, now);
        S.flip.st = r.state;
        if (r.flipped) onFlip(r.flipped, w);
    }
    const flipsSince = (f, ms) => (f && f.st ? f.st.crosses.filter(t => t >= ms).length : 0);
    function flipInfo(m) {
        const w = m.w, open = S.win.open, d = m.price - open, bps = Math.abs(d) / open * 1e4;
        const h = TA.flipHold(S.lf, Math.max(w.left, 0.01), bps);
        return { lead: Math.sign(d), bps, n: h.n, hold: h.hold, L: h.L, x3: flipsSince(S.flip, w.end - 180000), x5: flipsSince(S.flip, w.end - 300000), all: S.flip && S.flip.st ? S.flip.st.crosses.length : 0 };
    }
    // Feature: flip alert — tells you the moment price crosses the strike late in a window.
    function onFlip(dir, w) {
        const sm = smart(), left = (w.end - Date.now()) / 60000;
        if (!sm.flipOn || left > sm.flipMin || left < 0) return;
        if (S.flipAlertAt && Date.now() - S.flipAlertAt < 15000) return;
        S.flipAlertAt = Date.now();
        notify(`Flipped to ${dir > 0 ? 'UP' : 'DOWN'}`, `${mmss(left)} left · flip #${flipsSince(S.flip, w.end - sm.flipMin * 60000)} in the last ${sm.flipMin} min`);
    }
    function renderFlips(m) {
        const box = $('#flips'), pill = $('#lf-pill'), lf = S.lf;
        if (!lf || !lf.n) { pill.className = 'pill'; pill.textContent = '—'; box.innerHTML = '<p class="empty">Needs a few hours of 1-minute history…</p>'; return; }
        const fi = m ? flipInfo(m) : null, w = m && m.w;
        const choppy = lf.avgFlips >= 1;
        pill.className = 'pill ' + (fi && fi.x3 >= 2 ? 'bad' : choppy ? 'warn' : 'ok');
        pill.textContent = fi && fi.x3 ? `${fi.x3} flip${fi.x3 > 1 ? 's' : ''} now` : `avg ${fmt(lf.avgFlips, 1)} late`;
        const live = !fi ? '' : w.left > 5 ? `<span>This window: <b>${fi.all}</b> cross${fi.all === 1 ? '' : 'es'} so far · late count starts at 5:00 left</span>`
            : `<span>Last 3 min <b class="${fi.x3 >= 2 ? 'down' : ''}">${fi.x3}</b></span><span>Last 5 min <b>${fi.x5}</b></span>${fi.n >= 10 && fi.lead ? `<span>Leaders ${fmt(fi.bps, 1)} bp ahead with ${fi.L}m left held <b class="${fi.hold < 0.65 ? 'down' : 'up'}">${pct(fi.hold, 0)}</b> (${fi.n})</span>` : ''}`;
        const maxR = Math.max(...lf.recent, 1);
        box.innerHTML = `<div class="lf-top num">
                <div class="kv"><small>Avg flips · last ${lf.lastMin} min</small><b>${fmt(lf.avgFlips, 2)}</b></div>
                <div class="kv"><small>Windows with a late flip</small><b>${pct(lf.anyFlip, 0)}</b></div>
                <div class="kv"><small>Avg strike touches</small><b>${fmt(lf.avgTouches, 1)}</b></div>
            </div>
            <div class="fc-chips num">${live}</div>
            <div class="lf-grid">
                <div><p class="lf-h">Leader overtaken, by minutes left</p>${lf.rev.map(r => `<div class="lf-row num"><span>${r.left} min</span><i><u style="width:${isFinite(r.rate) ? (r.rate * 100).toFixed(0) : 0}%"></u></i><b>${pct(r.rate, 0)}</b></div>`).join('')}</div>
                <div><p class="lf-h">Leader holds with 3 min left, by lead</p>${lf.byDist.map(r => `<div class="lf-row num ${fi && w.left <= 5 && fi.lead && TA.flipBucket(fi.bps) === r.b ? 'on' : ''}"><span>${esc(r.label)}</span><i><u class="g" style="width:${isFinite(r.hold) ? (r.hold * 100).toFixed(0) : 0}%"></u></i><b>${r.n ? pct(r.hold, 0) : '—'}</b></div>`).join('')}</div>
            </div>
            <div class="lf-spark" title="Late flips in the last ${lf.recent.length} windows (oldest → newest)">${lf.recent.map(v => `<i style="height:${(8 + v / maxR * 30).toFixed(0)}px" class="${v >= 2 ? 'hi' : v ? 'mid' : ''}"><span>${v}</span></i>`).join('')}</div>
            <p class="small dim" style="margin:8px 0 0">${lf.n} windows replayed from 1-minute closes (bp = basis points from the strike, 1 bp ≈ ${usd(S.win ? S.win.open / 1e4 : 10, 0)}). Near the close the checklist warns before you back a leader that has often been caught from this far ahead.</p>`;
    }

    // ══ Feature: system health ════════════════════════════════
    // Ages of every data source; stale data blocks picks and alerts.
    S.ts = {};
    function health() {
        const now = Date.now(), ag = t => (t > 0 ? (now - t) / 1000 : Infinity);
        const c = FEED.c1[FEED.c1.length - 1];
        const skew = FEED.serverAt ? (FEED.serverAt.local - FEED.serverAt.at) / 1000 : NaN;
        const rows = [
            { k: 'BTC price', a: ag(FEED.last && FEED.last.at), warn: 5, bad: 15, note: FEED.src || '' },
            { k: 'Order book', a: ag(FEED.book && FEED.book.at), warn: 10, bad: 30, note: FEED.src || '' },
            { k: '1-min candles', a: c ? ag(c.t * 1000 + 60000) : Infinity, warn: 90, bad: 240, note: FEED.c1.length + ' bars' },
            { k: 'Contracts', a: ag(S.ts.mk), warn: 15, bad: 40, note: S.mkErr || S.markets.length + ' open' },
            { k: 'Kalshi book', a: ag(S.ts.kb), warn: 12, bad: 40, note: S.kErr || (S.kTicker ? S.kTicker.split('-').slice(-1)[0] : 'no contract'), opt: !S.kTicker && !S.kErr },
            { k: 'Settled results', a: ag(S.ts.st), warn: 600, bad: 1800, note: S.settledMk.length + ' recent', opt: true }
        ].map(r => ({ ...r, s: r.a <= r.warn ? 'ok' : r.a <= r.bad || r.opt ? 'warn' : 'bad' }));
        const clock = !isFinite(skew) ? 'ok' : Math.abs(skew) > 6 ? 'bad' : Math.abs(skew) > 3 ? 'warn' : 'ok';   // the Date header has 1-s resolution
        const hard = rows.filter(r => r.s === 'bad' && (r.k === 'BTC price' || r.k === 'Contracts'));
        S.stale = hard.length ? hard.map(r => r.k.toLowerCase()).join(' and ') + ' not updating' : clock === 'bad' ? `your device clock is ${fmt(Math.abs(skew), 0)} s off` : '';
        return { rows, skew, clock };
    }
    function renderHealth() {
        const H = health(), pill = $('#hl-pill');
        const bad = H.rows.filter(r => r.s === 'bad').length + (H.clock === 'bad' ? 1 : 0), warn = H.rows.filter(r => r.s === 'warn').length + (H.clock === 'warn' ? 1 : 0);
        pill.className = 'pill ' + (bad ? 'bad' : warn ? 'warn' : 'ok');
        pill.textContent = bad ? (S.stale ? 'Stale — paused' : bad + ' problem' + (bad > 1 ? 's' : '')) : warn ? 'Slow' : 'All good';
        const age = a => (!isFinite(a) ? 'never' : a < 1 ? 'now' : a < 90 ? fmt(a, 0) + ' s ago' : fmt(a / 60, 0) + ' min ago');
        $('#health').innerHTML = `${H.rows.map(r => `<div class="hl-row"><i class="${r.s}"></i><span>${esc(r.k)}</span><b class="num">${age(r.a)}</b><small>${esc(r.note)}</small></div>`).join('')}
            <div class="hl-row"><i class="${H.clock}"></i><span>Device clock</span><b class="num">${isFinite(H.skew) ? signed(H.skew, v => fmt(v, 1) + ' s') : '—'}</b><small>vs server</small></div>
            <p class="small ${S.stale ? 'down' : 'dim'}" style="margin:8px 0 0">${S.stale ? `Paused: ${esc(S.stale)}. Picks, edge alerts and paper trades wait until data is fresh again.` : 'If the price or contracts stop updating, picks and alerts pause automatically so you never trade on stale numbers.'}</p>`;
    }

    // ══ Feature: today's recap ════════════════════════════════
    function recapData() {
        const d = new Date(), start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const js = S.data.journal.filter(j => j.t >= start), done = js.filter(j => pnlOf(j) != null);
        const net = TA.sum(done.map(pnlOf)), wins = done.filter(j => pnlOf(j) > 0).length;
        const sorted = done.slice().sort((a, b) => pnlOf(b) - pnlOf(a));
        const byCk = v => { const a = done.filter(j => (j.ck || 'none') === v); return { n: a.length, pnl: TA.sum(a.map(pnlOf)) }; };
        const sc = S.data.scorecard.filter(r => r.start >= start && r.up != null);
        const call = sc.filter(r => r.p10 != null || r.p5 != null);
        const hit = call.length ? call.filter(r => ((r.p10 != null ? r.p10 : r.p5) >= 0.5) === r.up).length / call.length : NaN;
        const fl = sc.filter(r => r.x3 != null);
        return { js, done, net, wins, best: sorted[0], worst: sorted[sorted.length - 1], go: byCk('go'), other: { n: done.length - byCk('go').n, pnl: net - byCk('go').pnl }, calls: call.length, hit, flips: fl.length ? TA.mean(fl.map(r => r.x3)) : NaN, windows: sc.length };
    }
    function renderRecap() {
        const r = recapData();
        $('#recap').innerHTML = `<div class="nw-big"><b class="num ${r.net >= 0 ? 'up' : 'down'}">${r.done.length ? usd(r.net) : '—'}</b><span class="dim">${r.js.length} trade${r.js.length === 1 ? '' : 's'} today${r.done.length ? ` · ${pct(r.wins / r.done.length, 0)} won` : ''}</span></div>
            <div class="win-grid num">
                <div class="kv"><small>Best</small><b class="up">${r.best && pnlOf(r.best) > 0 ? usd(pnlOf(r.best)) : '—'}</b></div>
                <div class="kv"><small>Worst</small><b class="down">${r.worst && pnlOf(r.worst) < 0 ? usd(pnlOf(r.worst)) : '—'}</b></div>
                <div class="kv"><small>Model today</small><b>${isFinite(r.hit) ? pct(r.hit, 0) : '—'}</b></div>
            </div>
            <div class="fc-chips num"><span>Green-light trades <b>${r.go.n}</b> · ${usd(r.go.pnl)}</span><span>Others <b>${r.other.n}</b> · ${usd(r.other.pnl)}</span>${isFinite(r.flips) ? `<span>Avg late flips <b>${fmt(r.flips, 1)}</b></span>` : ''}<span>Windows <b>${r.windows}</b></span></div>`;
    }
    function recapText() {
        const r = recapData(), d = new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
        return [`WebDesks Trade — ${d}`, `Trades: ${r.js.length} (${r.done.length} settled, ${r.done.length ? Math.round(100 * r.wins / r.done.length) : 0}% won)`, `Net: ${usd(r.net)}`,
            r.best && pnlOf(r.best) > 0 ? `Best: ${r.best.label || ''} ${usd(pnlOf(r.best))}` : '', r.worst && pnlOf(r.worst) < 0 ? `Worst: ${r.worst.label || ''} ${usd(pnlOf(r.worst))}` : '',
            `Green-light trades: ${r.go.n} (${usd(r.go.pnl)}) · others: ${r.other.n} (${usd(r.other.pnl)})`,
            isFinite(r.hit) ? `Model calls right: ${Math.round(r.hit * 100)}% of ${r.calls}` : '', isFinite(r.flips) ? `Avg late flips (last 3 min): ${r.flips.toFixed(1)}` : ''].filter(Boolean).join('\n');
    }
    // Email the recap to your own account address (5 a day).
    async function mailRecap() {
        const b = $('#btn-recap-mail'); if (b) b.disabled = true;
        try {
            const d = new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
            const r = await TR.mail('recap', { subject: `Your WebDesks Trade recap — ${d}`, body: recapText() });
            K.toast(`Recap sent to ${r.to} ✓`, 4000);
        } catch (e) { if (e.message !== 'Locked') K.toast(e.message, 5000); }
        if (b) b.disabled = false;
    }
    async function copyRecap() {
        try { await navigator.clipboard.writeText(recapText()); K.toast('Recap copied ✓'); }
        catch (e) { K.modal({ title: 'Today’s recap', body: `<pre class="recap-pre">${esc(recapText())}</pre>`, actions: [{ label: 'Close' }] }); }
    }

    // ══ Feature: backup & restore ═════════════════════════════
    const BACKUP_KEYS = ['journal', 'alerts', 'scorecard', 'paper'];
    function exportBackup() {
        const data = { app: 'webdesks-trade', v: 1, exportedAt: new Date().toISOString(), settings: S.data.settings };
        BACKUP_KEYS.forEach(k => { data[k] = S.data[k]; });
        data.lab = S.data.lab || {};
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = url; a.download = `webdesks-trade-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
        K.toast('Backup downloaded');
    }
    // Only known keys, plain objects, sane sizes; numbers stay numbers and text is escaped wherever it is shown.
    function cleanBackup(d) {
        if (!d || typeof d !== 'object' || Array.isArray(d) || d.app !== 'webdesks-trade') throw new Error('Not a WebDesks Trade backup');
        const lim = { journal: 2000, alerts: 50, scorecard: 300, paper: 500 }, out = {};
        const plain = o => o && typeof o === 'object' && !Array.isArray(o);
        BACKUP_KEYS.forEach(k => { if (d[k] != null && !Array.isArray(d[k])) throw new Error(`“${k}” should be a list`); out[k] = (d[k] || []).filter(plain).slice(-lim[k]); });
        if (d.settings != null && !plain(d.settings)) throw new Error('Settings are malformed');
        const st = {};
        Object.keys(DEFAULTS).concat(['layout', 'smart', 'termsV', 'termsAt']).forEach(k => { if (d.settings && d.settings[k] !== undefined) st[k] = d.settings[k]; });
        Object.keys(DEFAULTS).forEach(k => { if (st[k] !== undefined && typeof st[k] !== typeof DEFAULTS[k]) delete st[k]; });
        out.settings = st;
        if (d.lab != null && !plain(d.lab)) throw new Error('Model lab data is malformed');
        out.lab = plain(d.lab) ? d.lab : {};
        if (JSON.stringify(out).length > 1.5e6) throw new Error('Backup is too large');
        return out;
    }
    function importBackup() {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
        inp.onchange = async () => {
            const f = inp.files && inp.files[0]; if (!f) return;
            try {
                if (f.size > 2e6) throw new Error('File is too large');
                const d = cleanBackup(JSON.parse(await f.text()));
                if (!await K.confirm('Restore this backup?', `Replaces your journal (${d.journal.length} trades), alerts, scorecard, paper trades and settings with the backup. This can’t be undone — export first if unsure.`, 'Restore')) return;
                BACKUP_KEYS.forEach(k => { S.data[k] = d[k]; });
                S.data.lab = d.lab;
                S.data.settings = { ...DEFAULTS, ...d.settings, ov: { ...DEFAULTS.ov, ...((d.settings && d.settings.ov) || {}) }, termsV: set().termsV, termsAt: set().termsAt };
                await TR.rpc('trade_my_data_put', { p_data: S.data });
                K.toast('Backup restored ✓'); setTimeout(() => location.reload(), 600);
            } catch (e) { K.toast('Couldn’t restore: ' + e.message, 5000); }
        };
        inp.click();
    }

    // ══ Feature: command palette (Ctrl/⌘ K) ═══════════════════
    function commands() {
        const panels = $$('[data-p]').filter(e => !e.hidden).map(e => ({ label: e.dataset.title || e.dataset.p, hint: PAGE_NAME[e.parentElement.dataset.page] || '', icon: 'square-stack', run: () => { setPage(e.parentElement.dataset.page); setTimeout(() => { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); }, 60); } }));
        const acts = [
            ['Focus view', 'F', 'maximize', () => setFocus(true)], ['Settings', 'S', 'settings', settings], ['Log a trade', 'J', 'notebook-pen', member(() => addJournal(), 'The journal')],
            ['Add a price alert', 'A', 'bell', member(addAlert, 'Alerts')], ['Open the trade ticket with the pick', '', 'target', member(() => { if (S.rec) ticketFrom(S.rec); setPage('plan'); }, 'The trade ticket')],
            ['Share this window’s call', '', 'share-2', shareCall],
            ['Customize layout', 'E', 'layout-grid', () => setEditing(true)], ['Copy today’s recap', '', 'copy', member(copyRecap, 'Today’s recap')], ['Email me today’s recap', '', 'mail', member(mailRecap, 'Today’s recap')], ['Export a backup', '', 'download', member(exportBackup, 'Backup')],
            ['Restore from a backup', '', 'upload', member(importBackup, 'Backup')], ['Glossary — every term and panel explained', 'G', 'book-open', LEARN.glossary],
            ['Install as an app', '', 'smartphone', install], [`${S.awake ? 'Let the screen sleep' : 'Keep the screen on'}`, '', 'sun', () => setAwake(!S.awake)],
            ['Take the tour', '', 'sparkles', () => { setPage('trade'); setTimeout(() => LEARN.tour(), 350); }],
            [`Explain on hover: turn ${LEARN.on ? 'off' : 'on'}`, '', 'info', () => { LEARN.setOn(!LEARN.on); K.toast(LEARN.on ? 'Hover explanations on' : 'Hover explanations off'); }],
            [`${$('#app').classList.contains('dense') ? 'Comfortable' : 'Compact'} layout`, '', 'layout-grid', () => { set().density = $('#app').classList.contains('dense') ? 'comfortable' : 'compact'; setDensity(set().density); resetRatchet(); save(); }], ['Risk disclaimer', '', 'shield-alert', () => window.open('/disclaimer', '_blank', 'noopener')],
            ['Buy us a coffee — support WebDesks', '', 'coffee', () => window.open('https://buymeacoffee.com/webdesks', '_blank', 'noopener')],
            ['Terms of use', '', 'info', () => window.open('/trade-terms', '_blank', 'noopener')],
            ...(S.guest ? [['Sign in or create a free account', '', 'log-in', () => joinPrompt()]] : [['Sign out', '', 'log-out', () => K.signOut()]])
        ].map(([label, hint, icon, run]) => ({ label, hint, icon, run }));
        const tabs = PAGES.map((p, i) => ({ label: 'Go to ' + PAGE_NAME[p], hint: 'Shift+' + (i + 1), icon: 'arrow-right', run: () => setPage(p) }));
        return [...acts, ...tabs, ...panels];
    }
    function palette() {
        if ($('.cmdk')) return;
        const all = commands();
        const el = h(`<div class="cmdk" role="dialog" aria-modal="true" aria-label="Command palette"><div class="cmdk-bg"></div><div class="cmdk-card"><div class="cmdk-in">${I('search', 'sm')}<input id="cmdk-q" placeholder="Jump to a panel or run an action…" autocomplete="off" spellcheck="false" aria-label="Search"><kbd>Esc</kbd></div><div class="cmdk-list" role="listbox"></div></div></div>`);
        document.body.appendChild(el);
        const q = $('#cmdk-q', el), list = $('.cmdk-list', el);
        let sel = 0, shown = all;
        const draw = () => {
            const t = q.value.trim().toLowerCase();
            shown = (t ? all.filter(c => (c.label + ' ' + c.hint).toLowerCase().includes(t)) : all).slice(0, 9);
            sel = Math.min(sel, Math.max(0, shown.length - 1));
            list.innerHTML = shown.length ? shown.map((c, i) => `<button role="option" class="${i === sel ? 'on' : ''}" data-ci="${i}" aria-selected="${i === sel}">${I(c.icon, 'sm')}<span>${esc(c.label)}</span><small>${esc(c.hint)}</small></button>`).join('') : '<p class="empty">Nothing matches.</p>';
        };
        const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
        const go = i => { const c = shown[i]; close(); if (c) c.run(); };
        const onKey = e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length); draw(); }
            else if (e.key === 'Enter') { e.preventDefault(); go(sel); }
        };
        document.addEventListener('keydown', onKey, true);
        q.oninput = () => { sel = 0; draw(); };
        list.onclick = e => { const b = e.target.closest('[data-ci]'); if (b) go(+b.dataset.ci); };
        $('.cmdk-bg', el).onclick = close;
        draw(); q.focus();
    }
    document.addEventListener('keydown', e => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!$('.modal')) palette(); }
    });

    // ══ Terms of use: accepted once per version ═══════════════
    const TERMS_V = '2026-12-10';
    async function termsGate() {
        if (set().termsV === TERMS_V) return;
        const v = await K.modal({
            title: 'Before you continue', locked: true, wide: true,
            body: `<p style="margin-top:0">WebDesks Trade is an <b>information tool</b>. It does not place trades, hold money or give financial advice. Its probabilities come from a statistical model and <b>can be wrong</b>; event contracts and crypto can lose all of the money you put in.</p>
                <ul class="terms-list"><li>You make your own trading decisions and are responsible for them and for any taxes.</li><li>You are 18 or older and allowed to trade event contracts and crypto where you live.</li><li>WebDesks is not affiliated with Robinhood, Kalshi, Coinbase or Kraken. Their data can be late or wrong.</li><li>Free to use; information only. The member tools need a free WebDesks account.</li></ul>
                <p>Read the <a href="/disclaimer" target="_blank" rel="noopener">Risk disclaimer</a> and <a href="/trade-terms" target="_blank" rel="noopener">Terms of use</a>.</p>
                <label class="check"><input type="checkbox" id="terms-ok"> I have read and agree to the Terms of use and the Risk disclaimer.</label>`,
            actions: [{ label: 'Leave', value: 'no' }, { label: 'Agree and continue', primary: true, value: b => { if (!$('#terms-ok', b).checked) { K.toast('Tick the box to agree'); return false; } return 'yes'; } }]
        });
        if (v !== 'yes') { location.href = '/trade/'; return new Promise(() => { }); }
        set().termsV = TERMS_V; set().termsAt = new Date().toISOString();
        save.flush();   // record the acceptance at once, not after the usual delay
    }

    // ══ Self-learning model + strategy lab (paper trading) ═════
    // Saved with your data, so learning carries on across sessions and devices.
    const lab = () => { const d = S.data; if (!d.lab || typeof d.lab !== 'object' || Array.isArray(d.lab)) d.lab = {}; const L = d.lab; L.s = L.s && typeof L.s === 'object' ? L.s : {}; L.open = Array.isArray(L.open) ? L.open : []; return L; };
    const learnState = () => { const L = S.data.lab; return L && L.learn && Array.isArray(L.learn.w) ? L.learn : null; };
    // Every minute: learn from windows that finished since last time.
    function learnTick() {
        if (FEED.c1.length < 200) return;
        const L = lab(), before = L.learn;
        const smp = TA.learnSamples(FEED.c1, [2, 4, 6, 8, 10, 12, 13], set().seasonal ? S.volProf : null);
        const st = TA.learnRun(before, smp, set().autoCal ? S.cal : null);
        L.learn = st;
        if (!before || st.n !== before.n) save();
        if (before && !before.promoted && st.promoted) K.toast('The self-learning model now beats the base model — its odds are in use', 5000);
    }
    // Every second: each lab rule may paper-enter this window once.
    function labTick(m) {
        if (!m || S.stale || m.inAvg || !m.w || m.w.elapsed < 0.5) return;
        const L = lab(), w = m.w, mk = curMarket(w); if (!mk) return;
        const asks = { yes: sideAsk(mk, 'yes'), no: sideAsk(mk, 'no') };
        if (!(asks.yes > 0 && asks.yes < 1) && !(asks.no > 0 && asks.no < 1)) return;
        const src = { model: m.pBase, learned: m.pL, consensus: TA.consensus(m.pBase, m.pMkt, S.consW) };
        const have = new Set(L.open.filter(o => o.end === w.end).map(o => o.id));
        let added = 0;
        for (const r of TA.labRules()) {
            if (have.has(r.id) || !isFinite(src[r.src])) continue;
            const e = TA.labEntry(r, w.left, { yes: src[r.src], no: 1 - src[r.src] }, asks, set().brokerFee);
            if (!e) continue;
            L.open.push({ id: r.id, end: w.end, side: e.side, cost: +e.cost.toFixed(4), ticker: mk.ticker, strike: S.win.open });
            added++;
        }
        if (L.open.length > 200) L.open = L.open.slice(-200);
        if (added) save();
    }
    // Every few seconds: settle finished paper trades (official result when published).
    function labSettle() {
        const L = lab(), now = Date.now(); let changed = false;
        L.open = L.open.filter(o => {
            if (now < o.end + 3000) return true;
            const r = windowResult(o.end, o.strike, o.ticker);
            const late = now > o.end + 2 * 3600000;
            if (!r || (r.src !== 'official' && !late)) return now < o.end + 6 * 3600000;   // wait for the official result
            const won = (o.side === 'yes') === r.up;
            L.s[o.id] = TA.labAdd(L.s[o.id], (won ? 1 : 0) - o.cost);
            changed = true;
            return false;
        });
        if (changed) { L.settled = (L.settled || 0) + 1; save(); }
    }
    function renderLab() {
        const box = $('#lab'), pill = $('#lab-pill'), L = lab(), st = L.learn, sc = st ? TA.learnScore(st) : null;
        const on = st && st.promoted && set().selfLearn !== false;
        pill.className = 'pill ' + (on ? 'ok' : st && st.n ? 'warn' : '');
        pill.textContent = !st || !st.n ? 'Starting' : on ? 'Learned odds in use' : st.promoted ? 'Ready (off)' : 'Learning';
        const rows = Object.entries(L.s).map(([id, r]) => ({ id, ...TA.labStats(r), hist: r.hist })).sort((a, b) => (b.n >= 10) - (a.n >= 10) || (b.t || -9) - (a.t || -9) || b.total - a.total);
        const best = TA.labBest(L), trades = rows.reduce((a, r) => a + r.n, 0), open = L.open.filter(o => o.end > Date.now()).length;
        const pctx = v => (isFinite(v) ? (v >= 0 ? '+' : '') + fmt(v * 100, 1) + '%' : '—');
        const learnHtml = !st || !st.n ? '<p class="empty">Learns from every finished 15-minute window in the price history, then keeps learning as new ones settle.</p>' : `
            <div class="win-grid num">
                <div class="kv" data-tip="Window snapshots the learner has trained on (minutes 2–13 of each window), across sessions."><small>Learned from</small><b>${fmt(st.n, 0)}</b></div>
                <div class="kv" data-tip="Brier score of the base model vs the learned odds on the last ${sc.evalN} snapshots, each scored before the learner saw its result. Lower is better."><small>Error (Brier) base → learned</small><b>${fmt(sc.b0, 3)} → <span class="${sc.b1 < sc.b0 ? 'up' : 'down'}">${fmt(sc.b1, 3)}</span></b></div>
                <div class="kv" data-tip="How often each called the right side on those snapshots."><small>Right calls</small><b>${pct(sc.h0, 0)} → ${pct(sc.h1, 0)}</b></div>
            </div>
            <p class="small" style="margin:8px 0 0">${sc.evalN < 200 ? `Testing itself: ${sc.evalN}/200 out-of-sample checks before it may take over.` : st.promoted ? `<b class="up">${pctx(sc.gain)} better</b> than the base model out of sample — ${on ? 'its odds now drive the picks.' : 'switched off in Settings.'}` : `Not better yet (${pctx(sc.gain)}), so the base model stays in charge.`}${TA.learnExplain(st.w).length ? ` It has learned that ${TA.learnExplain(st.w).join('; ')}.` : ''}</p>`;
        const spark = h => { if (!h || h.length < 2) return ''; let c = 0; const pts = h.map(v => (c += v)); const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), sp = hi - lo || 1; return `<svg class="lab-spark" viewBox="0 0 100 24" preserveAspectRatio="none"><line x1="0" x2="100" y1="${(24 - (0 - lo) / sp * 24).toFixed(1)}" y2="${(24 - (0 - lo) / sp * 24).toFixed(1)}"/><polyline points="${pts.map((v, i) => `${(i / (pts.length - 1) * 100).toFixed(1)},${(24 - (v - lo) / sp * 24).toFixed(1)}`).join(' ')}" class="${c >= 0 ? 'pos' : 'neg'}"/></svg>`; };
        const grade = g => ({ strong: '<span class="pill ok">Strong</span>', promising: '<span class="pill warn">Promising</span>', losing: '<span class="pill bad">Losing</span>', noise: '<span class="pill">Could be luck</span>', early: '<span class="pill">Too early</span>' })[g] || '';
        box.innerHTML = `<p class="lab-h">Self-learning odds</p>${learnHtml}
            <p class="lab-h" style="margin-top:14px">Strategy lab · paper trades</p>
            <div class="fc-chips num"><span>Rules tested <b>27</b></span><span>Paper trades settled <b>${trades}</b></span><span>Open this window <b>${open}</b></span></div>
            ${rows.length ? `<table class="tbl num lab-tbl"><thead><tr><th>Rule</th><th>Trades</th><th>Win</th><th>Avg / contract</th><th>Total</th><th></th></tr></thead><tbody>${rows.slice(0, 6).map(r => `<tr class="${best && r.id === best.id ? 'best' : ''}"><td>${esc(TA.labLabel(r.id))}${spark(r.hist)}</td><td>${r.n}</td><td>${pct(r.win, 0)}</td><td class="${r.avg > 0 ? 'up' : r.avg < 0 ? 'down' : ''}">${signed(r.avg, usd)}</td><td class="${r.total > 0 ? 'up' : r.total < 0 ? 'down' : ''}">${signed(r.total, usd)}</td><td>${grade(r.grade)}</td></tr>`).join('')}</tbody></table>`
                : '<p class="empty">The lab paper-trades 27 rules every window (which odds, how much edge, when to enter) at the real Kalshi ask. Results appear as windows settle.</p>'}
            <div class="lab-foot">${best ? `<p class="small" style="margin:0">Best so far: <b>${esc(TA.labLabel(best.id))}</b> — ${signed(best.avg, usd)} per contract over ${best.n} trades (${best.grade === 'strong' ? 'unlikely to be luck' : 'could still be luck'}).</p><button class="btn sm" id="lab-apply" data-tip="Sets your minimum edge to this rule’s, and switches consensus / learned odds to match its odds source.">Use its settings</button>` : '<p class="small dim" style="margin:0">Hypothetical results with no real money; fees included. A rule needs 15+ trades and a positive average to be named best.</p>'}</div>`;
        const ap = $('#lab-apply'); if (ap) ap.onclick = () => applyLab(best);
    }
    async function applyLab(best) {
        if (!best) return;
        const [src, e, t] = best.id.split('|'), st = set();
        if (!await K.confirm('Use this rule’s settings?', `Minimum edge → ${Math.round(e * 100)}¢${src === 'consensus' ? ', consensus odds on' : src === 'learned' ? ', learned odds on' : ', consensus odds off'}. Its entry timing (“${t}”) is a guide — you still decide when to trade.`, 'Apply', false)) return;
        st.minEdge = +e; if (src === 'consensus') st.consensus = true; else st.consensus = false; if (src === 'learned') st.selfLearn = true;
        st.labTiming = t; save(); K.toast('Applied ✓'); renderLab();
    }

    // ══ Feature: why this probability ═════════════════════════
    function stepsHtml(m) {
        if (!m || !m.steps || !m.steps.length) return '';
        let prev = null;
        return `<div class="steps-why"><p class="lab-h" style="margin:10px 0 4px">How the model got to ${pct(m.pUp, 1)} UP</p>${m.steps.map(s => { const d = prev == null ? null : s.p - prev; prev = s.p; return `<div class="sw-row num" data-tip="${esc(s.tip)}"><span>${esc(s.k)}</span><b>${pct(s.p, 1)}</b><em class="${d == null ? 'dim' : d > 0.0005 ? 'up' : d < -0.0005 ? 'down' : 'dim'}">${d == null ? 'start' : signed(d * 100, v => fmt(v, 1)) + ' pts'}</em></div>`; }).join('')}</div>`;
    }

    // ══ Feature: live tab title ═══════════════════════════════
    // Price, call and time left in the browser tab / app switcher.
    function tabTitle(m) {
        if (set().tabTitle === false || !m || !FEED.last) return;
        const p = m.pUp, t = `${fmt(m.price, 0)} ${p >= 0.5 ? '▲' : '▼'}${Math.round(Math.max(p, 1 - p) * 100)}% · ${mmss(m.w.left)} — Trade`;
        if (document.title !== t) document.title = t;
    }

    // ══ Feature: keep the screen awake ════════════════════════
    let awakeLock = null;
    async function setAwake(on) {
        S.awake = on;
        try {
            if (on && 'wakeLock' in navigator && document.visibilityState === 'visible') { awakeLock = await navigator.wakeLock.request('screen'); awakeLock.addEventListener('release', () => { awakeLock = null; }); }
            else if (!on && awakeLock) { await awakeLock.release(); awakeLock = null; }
        } catch (e) { if (on) K.toast('This browser can’t keep the screen on'); }
    }
    document.addEventListener('visibilitychange', () => { if (S.awake && document.visibilityState === 'visible' && !awakeLock) setAwake(true); });

    // ══ Feature: install as an app ════════════════════════════
    let installEvt = null;
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
    const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    async function install() {
        if (standalone()) return K.toast('Already installed ✓');
        if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { } installEvt = null; return; }
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        K.modal({ title: 'Install Trade as an app', body: `<p style="margin-top:0">It opens full-screen from your home screen, without the browser bars — more room for the terminal.</p><ol class="terms-list">${ios ? '<li>Tap the <b>Share</b> button in Safari.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li>' : '<li>Open your browser’s menu (⋮).</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li>'}</ol><p class="small dim">You still unlock it with your code; nothing private is stored in the app.</p>`, actions: [{ label: 'OK' }] });
    }

    // ══ Feature: undo deletes ═════════════════════════════════
    let undoT = 0;
    function undoToast(msg, restore) {
        $$('.undo-toast').forEach(e => e.remove()); clearTimeout(undoT);
        const el = h(`<div class="undo-toast" role="status"><span>${esc(msg)}</span><button class="btn sm">Undo</button></div>`);
        document.body.appendChild(el);
        $('button', el).onclick = () => { restore(); el.remove(); clearTimeout(undoT); K.toast('Restored'); };
        undoT = setTimeout(() => el.remove(), 7000);
    }

    // ══ Phones: a tidy header with a menu ═════════════════════
    function menu() {
        if ($('.sheet')) return;
        const items = [
            ['glossary', 'book-open', 'Glossary', 'Every term and panel explained'],
            ['focus', 'maximize', 'Focus view', 'Big clock, price and the pick'],
            ['awake', 'sun', S.awake ? 'Let the screen sleep' : 'Keep the screen on', 'While the terminal is open'],
            ['install', 'smartphone', 'Install as an app', 'Full-screen from your home screen'],
            ['layout', 'layout-grid', 'Customize layout', 'Move, resize and hide panels'],
            ['tour', 'sparkles', 'Take the tour', 'A quick walk-through'],
            ['share', 'share-2', 'Share the call', 'Send this window’s odds to a friend'],
            ...(S.role === 'owner' ? [['admin', 'users', 'Admin', 'Users, access and the waitlist']] : []),
            ['settings', 'settings', 'Settings', 'Bankroll, risk, alerts, backup'],
            ['coffee', 'coffee', 'Buy us a coffee', 'Helps pay for data and hosting'],
            S.guest ? ['account', 'log-in', 'Sign in', 'Free account — unlocks every tool'] : ['account', 'log-out', 'Sign out', 'Sign out of WebDesks on this device']
        ];
        const el = h(`<div class="sheet" role="dialog" aria-modal="true" aria-label="Menu"><div class="sheet-bg"></div><div class="sheet-card"><div class="sheet-grab"></div><div class="sheet-grid">${items.map(([k, ic, t, d]) => `<button data-m="${k}" title="${esc(d)}">${I(ic, 'sm')}<b>${esc(t)}</b></button>`).join('')}</div></div></div>`);
        document.body.appendChild(el);
        requestAnimationFrame(() => el.classList.add('open'));
        const close = () => { el.classList.remove('open'); setTimeout(() => el.remove(), 220); };
        $('.sheet-bg', el).onclick = close;
        el.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
        el.onclick = e => {
            const b = e.target.closest('[data-m]'); if (!b) return;
            close();
            const k = b.dataset.m;
            ({ glossary: LEARN.glossary, focus: () => setFocus(true), awake: () => { setAwake(!S.awake); K.toast(S.awake ? 'Screen stays on' : 'Screen can sleep'); }, install, layout: () => setEditing(true), tour: () => { setPage('trade'); setTimeout(() => LEARN.tour(), 300); }, admin: () => { location.href = '/trade/admin/'; }, coffee: () => window.open('https://buymeacoffee.com/webdesks', '_blank', 'noopener'), settings, share: shareCall, account: () => (S.guest ? joinPrompt() : K.signOut()) })[k]();
        };
        $('button', el).focus();
    }


    // ══ Compact layout (smaller screens) ══════════════════════
    // 'auto' (default) goes compact on short screens, e.g. a 768 px-tall laptop.
    function setDensity(d) { const on = d === 'compact' || (d !== 'comfortable' && innerHeight < 820); $('#app').classList.toggle('dense', on); chartDirty = true; }
    addEventListener('resize', () => { if (set().density !== 'compact' && set().density !== 'comfortable') setDensity(set().density); });

    // ══ Phones: swipe left/right to change tab ════════════════
    function swipeTabs() {
        let x0 = 0, y0 = 0, t0 = 0, ok = false;
        const pages = $('#pages');
        pages.addEventListener('touchstart', e => {
            const t = e.touches[0];
            // Not on things that use horizontal drags themselves.
            ok = e.touches.length === 1 && !S.editing && !e.target.closest('canvas, input, textarea, select, .seg, .legend, .t-stats, .tbl, .pn-tools');
            x0 = t.clientX; y0 = t.clientY; t0 = Date.now();
        }, { passive: true });
        pages.addEventListener('touchend', e => {
            if (!ok) return;
            const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
            if (Date.now() - t0 < 600 && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.5) stepPage(dx < 0 ? 1 : -1);
        }, { passive: true });
    }

    // ══ Feature: share the call ═══════════════════════════════
    // This window's odds as a short message with a link — native share sheet
    // on phones, clipboard elsewhere. Free for everyone.
    async function shareCall() {
        const m = S.model;
        if (!m || !S.win || !isFinite(m.pUp)) return K.toast('Still loading — try again in a moment');
        const p = m.pUp, up = p >= 0.5;
        const text = `Bitcoin 15-min window closing ${etTime(S.win.end)} ET: the WebDesks Trade model says ${Math.round(Math.max(p, 1 - p) * 100)}% ${up ? 'UP ▲' : 'DOWN ▼'} (BTC ${usd(m.price, 0)} vs strike ${usd(S.win.open, 0)}, ${mmss(m.w.left)} left). Information only, not financial advice.`;
        const url = location.origin + '/trade/?ref=share';
        try {
            if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'WebDesks Trade', text, url }); return; }
            await navigator.clipboard.writeText(text + ' ' + url);
            K.toast('Copied — paste it anywhere ✓');
        } catch (e) {
            if (e && e.name === 'AbortError') return;
            K.modal({ title: 'Share this call', body: `<pre class="recap-pre">${esc(text + '\n' + url)}</pre>`, actions: [{ label: 'Close' }] });
        }
    }

    // ══ Feature: take-a-break reminder ════════════════════════
    // After N minutes with the terminal on screen (default 60; Settings), a
    // gentle nudge to step away. Counts only while the tab is visible.
    function breakReminder() {
        let seen = 0, last = Date.now();
        setInterval(() => {
            const now = Date.now(), step = Math.min(now - last, 60000); last = now;
            if (document.hidden) return;
            seen += step;
            const lim = (+set().breakMin || 0) * 60000;
            if (!lim || seen < lim || $('.modal')) return;
            seen = 0;
            K.modal({
                title: 'Time for a break?',
                body: `<p style="margin-top:0">You’ve had the terminal open for ${Math.round(lim / 60000)} minutes. Short breaks help you trade with a clear head — the next window will still be here.</p><p class="small dim">Change or switch off this reminder in Settings.</p>`,
                actions: [{ label: 'Keep going' }, { label: 'Take a break', primary: true, value: 'brk' }]
            }).then(v => { if (v === 'brk') setFocus(false); });
        }, 15000);
    }

    // ── Boot ───────────────────────────────────────────────────
    const applyData = d => {
        if (!d || typeof d !== 'object' || Array.isArray(d)) return;
        S.data.settings = { ...DEFAULTS, ...(d.settings && typeof d.settings === 'object' ? d.settings : {}) };
        S.data.settings.ov = { ...DEFAULTS.ov, ...((d.settings && d.settings.ov) || {}) };
        ['journal', 'alerts', 'scorecard', 'paper'].forEach(k => { if (Array.isArray(d[k])) S.data[k] = d[k]; });
        if (d.lab && typeof d.lab === 'object' && !Array.isArray(d.lab)) S.data.lab = d.lab;
    };
    // The owner can pause Trade for everyone (Admin → Safety → Trade: Off).
    function pausedScreen() {
        $('#boot').hidden = true;
        document.body.appendChild(h(`<section class="gate"><div class="gate-card glass">
            <div class="brand big"><span class="logo trade-logo">₿</span><span class="brand-txt">Trade<small>by WebDesks</small></span></div>
            <h1>Back soon.</h1>
            <p class="lead">WebDesks Trade is paused for a little while. Your account and saved data are safe — please check back later.</p>
            <div class="gate-actions"><a class="btn primary lg wide" href="/">Back to WebDesks</a></div></div></section>`));
    }
    async function boot() {
        const acc = await TR.open();
        S.user = acc.user; S.role = acc.owner ? 'owner' : 'member';
        S.blocked = !!acc.user && !acc.memberTools;
        S.guest = !acc.memberTools;
        if (acc.paused) return pausedScreen();
        FEED.auth = () => (S.guest ? Promise.resolve('') : TR.jwt());
        const local = readGuest();
        if (S.guest) applyData(local);
        else {
            try {
                const d = await TR.rpc('trade_my_data');
                // First visit with an account: bring the guest layout and preferences along.
                if ((!d || !d.settings) && local && local.settings) { applyData(local); S.carried = true; }
                else applyData(d);
            } catch (e) { K.toast('Couldn’t load your saved data: ' + e.message, 4000); }
        }

        await termsGate();
        if (S.carried) { save(); try { localStorage.removeItem(GUEST_KEY); } catch (e) { } setTimeout(() => K.toast('Welcome! Your layout and preferences came with you ✓', 5000), 1200); }
        $('#boot').hidden = true; $('#app').hidden = false;
        // Each panel = fixed header + a body that scrolls inside the tile.
        $$('[data-p]').forEach(el => { const b = h('<div class="pn-b"></div>'); [...el.children].filter(c => !c.classList.contains('pn-h')).forEach(c => b.appendChild(c)); el.appendChild(b); el.dataset.size = DEF_SIZE[el.dataset.p] || 'n'; });
        DEF_LAYOUT = readLayout();
        LEARN.start();
        applyLayout(set().layout || DEF_LAYOUT);
        $$('#tabs [data-go]').forEach(b => { $('.ti', b).innerHTML = I(b.dataset.ic); });
        $('#btn-recap').innerHTML = `${I('copy', 'sm')} Copy`; $('#btn-recap').onclick = copyRecap;
        $('#btn-recap-mail').innerHTML = `${I('mail', 'sm')} Email me`; $('#btn-recap-mail').onclick = mailRecap;
        $('#btn-cmdk').innerHTML = I('search'); $('#btn-cmdk').onclick = palette;
        $('#btn-learn').innerHTML = I('book-open'); $('#btn-learn').onclick = LEARN.glossary;
        $('#btn-more').innerHTML = I('ellipsis'); $('#btn-more').onclick = menu;
        setDensity(set().density);
        swipeTabs();
        $('#tabs').onclick = e => { const b = e.target.closest('[data-go]'); if (b) setPage(b.dataset.go); };
        let pg0 = 'trade'; try { pg0 = localStorage.getItem('wdTradePage') || 'trade'; } catch (e) { }
        setPage(pg0, true);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => moveLens(false));
        setTimeout(() => moveLens(false), 400);
        $('#btn-focus').innerHTML = I('maximize'); $('#btn-focus').onclick = () => setFocus(true);
        $('#focus-x').innerHTML = I('x'); $('#focus-x').onclick = () => setFocus(false);
        $('#btn-ticket-rec').onclick = () => { if (S.rec) ticketFrom(S.rec); setPage('plan'); };
        headerScroll();
        $('#btn-layout').innerHTML = I('layout-grid'); $('#btn-layout').onclick = () => setEditing(!S.editing);
        $('#lb-done').onclick = () => setEditing(false);
        $('#lb-reset').onclick = async () => { if (!await K.confirm('Reset the layout?', 'Every panel goes back to its original place and size, and hidden panels come back.', 'Reset', false)) return; set().layout = null; applyLayout(DEF_LAYOUT); saveLayout(); };
        $('#cal-prev').innerHTML = I('chevron-left', 'sm'); $('#cal-next').innerHTML = I('chevron-right', 'sm');
        $('#cal-prev').onclick = () => { S.calOff = (S.calOff || 0) - 1; renderCalendar(); };
        $('#cal-next').onclick = () => { S.calOff = Math.min(0, (S.calOff || 0) + 1); renderCalendar(); };
        const acct = $('#btn-lock');
        if (S.guest) {
            acct.innerHTML = I('log-in'); acct.title = S.blocked ? 'Member tools aren’t available on your account' : 'Sign in — a free account unlocks every tool'; acct.setAttribute('aria-label', 'Sign in'); acct.onclick = () => joinPrompt();
            const j = $('#btn-join'); if (j && !S.blocked) { j.hidden = false; j.onclick = () => joinPrompt(); }
            lockPanels();
        } else {
            acct.innerHTML = I('log-out'); acct.title = 'Sign out (' + (S.user && S.user.email || '') + ')'; acct.setAttribute('aria-label', 'Sign out');
            acct.onclick = async () => { if (await K.confirm('Sign out?', 'You can keep using the basic terminal without an account.', 'Sign out', false)) K.signOut(); };
        }
        $('#btn-share').innerHTML = I('share-2'); $('#btn-share').onclick = shareCall;
        breakReminder();
        $('#btn-settings').innerHTML = I('settings'); $('#btn-settings').onclick = settings;
        if (S.role === 'owner') { const a = $('#admin-link'); a.hidden = false; a.innerHTML = I('users'); }
        $('#legend').innerHTML = OV.map(o => `<button data-ov="${o.key}" class="${ov()[o.key] ? 'on' : ''}"><i style="background:${o.color}"></i>${o.label}</button>`).join('');
        $('#legend').onclick = e => { const b = e.target.closest('[data-ov]'); if (!b) return; const o = ov(); o[b.dataset.ov] = !o[b.dataset.ov]; b.classList.toggle('on', o[b.dataset.ov]); chartDirty = true; renderChart(); save(); };
        $$('#bgroup button').forEach(b => b.classList.toggle('on', +b.dataset.g === (set().bookGroup || 1)));
        $('#bgroup').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; set().bookGroup = +b.dataset.g; $$('#bgroup button').forEach(x => x.classList.toggle('on', x === b)); bookScale = 0; if (FEED.book.bids.length) renderBook(FEED.book); save(); };
        $('#edge-src').onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; S.edgeSrc = b.dataset.e; $$('#edge-src button').forEach(x => x.classList.toggle('on', x === b)); renderEdge(); };
        $('#tf').onclick = e => { const b = e.target.closest('[data-g]'); if (b) setGran(+b.dataset.g); };
        $('#drange').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; $$('#drange button').forEach(x => x.classList.toggle('on', x === b)); depth.set({ range: +b.dataset.r }); };
        $('#sz-side').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; S.sizeSide = b.dataset.s; $$('#sz-side button').forEach(x => x.classList.toggle('on', x === b)); $('#sizer').dataset.ready = ''; renderSizer(); };
        $('#btn-log-rec').onclick = () => { const r = S.rec; if (!r) return addJournal(); addJournal({ kind: 'contract', side: r.side, price: r.price > 0 ? r.price : '', qty: r.qty || '', q: r.q, label: r.label, ticker: r.ticker, ck: S.ck && S.ckSide === r.side ? S.ck.verdict : null }); };
        $('#btn-jadd').onclick = () => addJournal();
        $('#btn-jcsv').onclick = journalCsv;
        $('#btn-aadd').onclick = addAlert;
        document.addEventListener('keydown', keys);

        chart = CH.candles($('#cv-candles'), { onHover: tip, defaultVisible: () => fitBars(S.gran === 60 ? 120 : 96) });
        heat = CH.heat($('#cv-heat'), { onHover: d => { $('#heat-tip').textContent = d ? `${fmt(d.left, 1)} min left, ${signed(d.dist, v => usd(v, 0))} vs strike → ${pct(d.p, 0)} UP` : ''; } });
        depth = CH.depth($('#cv-depth'), { onHover: d => { $('#dtip').textContent = d ? `${fmt(d.price, 0)} (${signed(d.pct, v => fmt(v, 2) + '%')}) · ${fmt(d.cum, 2)} ₿ ${d.side === 'bid' ? 'bid' : 'offered'}` : ''; } });
        spark = CH.spark($('#cv-ptrack'));
        fan = CH.fan($('#cv-fan'));
        chart.set({ visible: fitBars(96) });

        FEED.on('status', feedPill);
        FEED.on('tick', t => { header(t); if (!S.sizerFilled) { S.sizerFilled = true; $('#sizer').dataset.ready = ''; renderSizer(); } sampleAvg(t.price, Date.now()); checkAlerts(t.price); spotExits(t.price); [900, 3600].forEach(g => liveBar(g, t.price)); chartDirty = true; });
        FEED.on('trade', onTrade);
        FEED.on('book', renderBook);
        FEED.on('candles', () => { chartDirty = true; });
        const profile = () => { S.volProf = TA.volProfile(S.series[900] || [], FEED.c1); };
        FEED.on('history', () => { profile(); renderBacktest(); renderTiming(); renderHistory(); flipHistory(); learnTick(); });
        renderJournal(); renderAlerts(); renderEdge();

        await Promise.all([FEED.start(), loadSeries(900), loadSeries(3600), loadMarkets()]);
        profile();
        renderSizer();

        // Render loops: chart & tape 4×/s, analysis 1×/s, contracts every 5 s, candles every minute.
        setInterval(() => { if (shown('chart')) renderChart(); if (shown('tape')) renderTape(); feedPill(); }, 250);
        const analyse = () => {
            renderClock();
            S.risk = TA.riskStatus(S.data.journal, set(), Date.now());
            health();
            const m = compute();
            S.model = m;
            const ranked = renderMarkets(m);
            renderWindow(m); renderRec(m, ranked);
            if (shown('signals')) renderSignals(m);
            if (shown('ladder')) renderLadder(m);
            if (shown('heat')) renderHeat();
            const ck = renderChecklist(m, ranked); renderForecast(m); renderPositions(m); checkSmart(m, ck);
            renderTicket(m); renderFocus(m); checkContractAlerts(m); labTick(m); tabTitle(m);
            if (shown('whatif')) renderWhatIf(m);
            if (shown('kbook')) renderKbook(m);
            if (shown('kflow')) renderKflow(m);
            if (shown('hourly')) renderHourly(m);
            if (shown('flips')) renderFlips(m);
            if (shown('health')) renderHealth();
            tabDots(); fades();
        };
        analyse(); setInterval(analyse, 1000);
        if (!LEARN.tourDone()) setTimeout(() => { if (!$('.modal') && !S.focus) { setPage('trade'); setTimeout(() => LEARN.tour(), 300); } }, 1500);
        renderHistory(); setInterval(renderHistory, 15000);
        const slow = () => {
            settleAll(); labSettle(); renderPaper(); renderRisk(); renderMtf(); renderLevels(); renderKscore();
            [['vol', renderVol], ['edge', renderEdge], ['outlook', renderOutlook], ['calendar', renderCalendar], ['discipline', renderDiscipline], ['recap', renderRecap], ['lab', renderLab]].forEach(([id, f]) => { if (shown(id)) f(); });
        };
        // Opening a tab draws its panels straight away.
        S.redraw = () => { analyse(); slow(); renderHistory(); chartDirty = true; if (shown('chart')) renderChart(); if (shown('tape')) renderTape(); };
        slow(); setInterval(slow, 5000);
        const tests = () => { renderBacktest(); renderTiming(); flipHistory(); learnTick(); };
        tests(); setInterval(tests, 60000);
        setInterval(loadMarkets, 5000);
        // Kalshi book/flow and hourly strikes feed member panels only.
        if (!S.guest) { loadKalshi(); setInterval(loadKalshi, 3000); loadHourly(); setInterval(loadHourly, 15000); }
        loadSettled().then(loadScoreHistory); setInterval(loadScoreHistory, 30000);
        setInterval(loadSettled, 60000);
        setInterval(() => { if (S.series[900]) profile(); }, 600000);
        setInterval(() => { if (!document.hidden) Promise.all([loadSeries(900), loadSeries(3600)]).then(() => { chartDirty = true; }); }, 60000);
    }

    const run = () => boot().catch(e => { console.error(e); K.toast(e.message, 6000); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
