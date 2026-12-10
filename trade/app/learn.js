/* ═══════════════════════════════════════════════════════════════
   WebDesks Trade — Learn: hover explanations, panel help, a searchable
   glossary and a short guided tour. Everything here is static text
   (set with textContent), so nothing from the network is ever rendered.
   ═══════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    // What each panel is for and how to read it (the ⓘ next to every title).
    const PANEL = {
        chart: 'BTC price candles. Each bar is one period (1m / 5m / 15m / 1h): green closed higher, red lower. The dashed blue line is this window’s strike (its opening price). Toggle overlays with the chips; scroll to zoom, drag to pan, double-click to reset.',
        rec: 'The single best thing to do right now, according to the model: which contract side to buy, at what price, how sure it is (the gold bars) and how much to risk. If nothing is cheap enough it shows the fair prices instead. The reasons explain why; “Ticket” checks it in detail and “Log it” saves it to your journal.',
        forecast: 'Where the model expects BTC to finish this window. The shaded fan is the likely range (darker = more likely); the line is the path so far. The chips summarise the 50% / 80% ranges, the market’s view and how far price must move to flip the call.',
        window: 'The current 15-minute window: its strike (opening price), where price is now, time left and the chance it closes above the strike. The small line chart is how that chance moved during the window (blue = model, gold dashed = market).',
        position: 'Trades you logged that are still open, valued live: what they are worth now, the model’s odds they pay, and whether holding or selling is better.',
        checklist: 'Eight quick checks before you trade: edge after fees, timing, risk limits, timeframes, signals, volatility, model vs history and spread (plus late-flip risk near the close). Green light = nearly all pass.',
        contracts: 'The open 15-minute “Bitcoin up or down” contracts with their Yes bid/ask, the model’s probability and the edge on each side (model probability minus price, after fees).',
        kbook: 'Kalshi’s order book for this window’s contract. Kalshi lists only bids, so “Buy UP” prices are 100¢ minus the DOWN bids (and vice versa). The chips show what 10 / 50 / 100 contracts would really cost by walking the book.',
        kflow: 'Who is buying which side of this window’s contract on Kalshi over the last 5 minutes, by contracts taken at the ask. A strong lean against the model is a warning sign.',
        hourly: 'The same model applied to Kalshi’s hourly Bitcoin strikes: the chance BTC is above each strike at the hourly close, the Yes/No asks and the side with the best edge.',
        book: 'The BTC-USD order book from the exchange feed: resting buy orders (bids, green) and sell orders (asks, red). Group levels with the $ buttons. Big resting orders are called “walls”.',
        depth: 'The order book as a picture: cumulative size of bids (left) and asks (right) around the price. The bar underneath compares buying vs selling size close to the price.',
        tape: 'Every trade as it happens (time & sales). Green = buyer took the ask, red = seller hit the bid. Highlighted rows are unusually large trades.',
        ladder: 'The model’s chance that BTC closes above each nearby price at the end of this window. Use it to see how likely a move of a given size is.',
        levels: 'Key prices traders watch: today’s and yesterday’s highs/lows, the last hour’s range and the biggest order-book walls. These also show on the chart (Levels & walls).',
        heat: 'The model’s P(UP) for every combination of time left (across) and distance from the strike (up/down). The white line is this window so far; the dot is now.',
        flips: 'How often price crosses the strike in a window’s last minutes. Live counts for this window, plus history: how often the side ahead gets overtaken, by minutes left and by how far ahead it is. Late flips are the main way “sure things” lose.',
        kscore: 'A scoreboard of the model against the Kalshi market at minutes 5 and 10 of settled windows: who called it right more often, who was better calibrated (lower Brier), the best blend of the two and what betting the model when they disagree has paid.',
        whatif: 'Drag the sliders to ask “what if BTC were here with this much time left?” and see the model’s odds. The table shows the price BTC needs for 60–90% UP.',
        timing: 'How accurate the model has been by minutes left in the window, from the backtest, plus your own results by when you entered. Use it to find the best time to trade.',
        vol: 'How fast BTC is moving now compared with what is normal for this hour. Higher volatility = wider ranges and less certain calls.',
        outlook: 'Early read on the next window: the likely strike area and which way the trend leans.',
        mtf: 'Trend on four timeframes (1m, 5m, 15m, 1h) using RSI and moving averages. When most agree, the checklist’s timeframe check passes.',
        signals: 'The individual indicators the model blends (trend, momentum, order flow, book imbalance…), each scored from bearish to bullish.',
        backtest: 'The model replayed on recent history: at minutes 5 and 10 of past windows, how often it was right and how well its probabilities matched reality.',
        journal: 'Every trade you logged with its result. Contract trades settle themselves from the official result (or an estimate until it is published). Export with CSV.',
        recap: 'Today at a glance: profit or loss, best and worst trade, green-light trades vs the rest, and how the model did. “Copy” puts it on your clipboard.',
        calendar: 'Your profit or loss for each day of the month.',
        discipline: 'Your daily goal and loss limit, how trades did by checklist verdict at entry, and a discipline score for sticking to the plan.',
        edge: 'Where your profits actually come from: results by side, by entry time and by the edge you had when you entered.',
        history: 'The last windows as up/down chips, streaks, average moves and how often the model called them right.',
        paper: 'An automatic paper trader that takes every pick the model makes, so you can see how following it blindly would have done (no money involved).',
        ticket: 'Check a trade before placing it on Robinhood: pick a side, price and size to see the model’s odds, break-even, edge, payoff, a suggested size, the checklist and the real fill on the Kalshi book. “Alert at price” tells you when the ask gets there.',
        risk: 'Your safety limits for today: daily loss limit, maximum trades and a cool-down after losing streaks. When one trips, suggested sizes drop to zero.',
        sizer: 'Size a spot BTC trade from your entry, stop and target so you only risk the percentage of your bankroll you choose.',
        alerts: 'Price alerts for BTC and contracts, plus smart alerts (model confidence, model vs market gaps, green-light checklist and late flips).',
        lab: 'Where the model trains itself. Self-learning odds: a small model that learns from every finished window how to correct the base odds, and is only used once it has proven better on windows it had not seen yet. Strategy lab: 27 rules (which odds, how much edge, when to enter) paper-trade every window at the real Kalshi price, so you can see which approach actually makes money. No real money is used.',
        health: 'How fresh every data source is. If prices or contracts stop updating, picks and alerts pause automatically so you never act on stale numbers.'
    };

    // Short definitions for labels found across the terminal. Matched against
    // the label text of stat tiles, table headers and header stats.
    const TERMS = {
        'bid': 'The highest price someone is currently willing to pay.',
        'ask': 'The lowest price someone is currently willing to sell at. You buy at the ask.',
        'spread': 'The gap between the best ask and the best bid. A wide spread costs you more to get in and out.',
        '24h high': 'The highest BTC price in the last 24 hours.',
        '24h low': 'The lowest BTC price in the last 24 hours.',
        '24h vol': 'How much BTC traded on the exchange in the last 24 hours.',
        'win prob': 'The model’s chance that this side of the contract pays $1.',
        'edge': 'Model probability minus the price you pay (after fees). Positive edge means the contract looks cheap compared with the model.',
        'ev / contract': 'Expected value: what each contract earns on average if the model’s probability is right (win × payout − cost).',
        'size': 'Suggested number of contracts: a fraction of the Kelly bet, capped at your risk % of bankroll.',
        'suggested size': 'A fraction of the Kelly bet, capped at your risk % of bankroll. Zero when the risk guard has tripped.',
        'model odds': 'The model’s chance that the side you chose pays $1.',
        'break-even': 'The win rate you need for this price to pay off after fees.',
        'if right': 'What you make if the contract pays $1.',
        'if wrong': 'What you lose if the contract expires worthless.',
        'cost': 'Total you pay for these contracts, including fees.',
        'fill': 'Whether your price would buy now (at or above the ask) or wait as a limit order.',
        'open (strike)': 'The BTC price at the start of the window. UP pays if the settlement price is at or above it.',
        'now': 'The latest BTC price.',
        'change': 'How far price is from the strike right now.',
        'time left': 'Minutes until the window closes. The last minute is averaged for settlement.',
        'typical 15-min move': 'How much BTC usually moves in 15 minutes right now (one standard deviation, σ).',
        'likely close range': 'Where the window will probably settle (about 80% of the time).',
        'fair up': 'What an UP contract is worth according to the model.',
        'fair down': 'What a DOWN contract is worth according to the model.',
        'buy up below': 'Buy UP only below this price — that leaves your minimum edge after fees.',
        'buy down below': 'Buy DOWN only below this price — that leaves your minimum edge after fees.',
        'contract': 'Which event contract the row is about and when it closes.',
        'yes bid/ask': 'Best bid and ask for the Yes (UP) side, in cents.',
        'model': 'The model’s probability for this row.',
        'edge y': 'Edge if you buy Yes (UP) at the ask.',
        'edge n': 'Edge if you buy No (DOWN) at the ask.',
        'strike': 'The price the contract is measured against.',
        'yes / no ask': 'What it costs to buy Yes or No right now.',
        'best': 'The side with the best edge after fees.',
        'trades': 'How many trades this covers.',
        'win': 'The share of those trades that won.',
        'avg / contract': 'Average profit or loss per contract.',
        'when they disagree by': 'Only windows where the model and market differed by at least this much.',
        'close ≥': 'A closing price level.',
        'distance': 'How far that level is from the current price.',
        'p(above)': 'The model’s chance BTC closes above this level.',
        'p(below)': 'The model’s chance BTC closes below this level.',
        'model today': 'How often the model’s call was right in today’s windows.',
        'worst': 'Your worst trade today.',
        'avg flips · last 5 min': 'On average, how many times price changed side of the strike in a window’s last 5 minutes.',
        'windows with a late flip': 'The share of windows where price crossed the strike at least once in the last 5 minutes.',
        'avg strike touches': 'How many of the last 5 one-minute bars touched the strike, on average.',
        'live 15-min σ': 'How much BTC is moving right now, as a typical 15-minute move.',
        'usual this hour': 'The typical 15-minute move at this time of day.',
        'model uses': 'The volatility the model is using — a blend of the two.',
        'brier': 'A score for probability forecasts: the average squared error. Lower is better; 0.25 is a coin flip.',
        'kelly': 'A formula for bet size that grows money fastest in theory; it is risky at full size, so only a fraction is used.',
        'trades today': 'Trades logged today vs your daily maximum.',
        'today’s p&l': 'Profit or loss from today’s settled trades.',
        'losing streak': 'Losses in a row. Too many triggers a cool-down.',
        'r:r': 'Reward-to-risk: how much you stand to gain for every $1 you risk.',
        'breakeven win %': 'How often this trade must win to break even at that R:R.',
        'notional': 'The full dollar value of the position.',
        'risk': 'What you lose if the stop is hit.',
        'reward': 'What you make if the target is hit.',
        'win rate': 'The share of settled trades that made money.',
        'net p&l': 'Total profit or loss of settled trades.'
    };
    const KEYS = Object.keys(TERMS).sort((a, b) => b.length - a.length);
    const norm = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const termFor = text => { const t = norm(text); if (!t) return ''; if (TERMS[t]) return TERMS[t]; const k = KEYS.find(k => t.startsWith(k + ' ') || t.startsWith(k + '(') || t === k); return k ? TERMS[k] : ''; };

    let on = true;
    try { on = localStorage.getItem('wdLearn') !== '0'; } catch (e) { }

    // ── Tooltip ───────────────────────────────────────────────
    const tip = document.createElement('div');
    tip.className = 'ltip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
    const tipT = document.createElement('b'), tipB = document.createElement('span');
    tip.append(tipT, tipB);
    let cur = null, timer = 0;
    // The explanation for an element (or nothing).
    function explain(el) {
        if (!el || !el.closest) return null;
        const hint = el.closest('.hint');
        if (hint) { const p = hint.closest('[data-p]'); return p && PANEL[p.dataset.p] ? { el: hint, t: p.dataset.title || '', b: PANEL[p.dataset.p] } : null; }
        const d = el.closest('[data-tip]');
        if (d) return { el: d, t: d.dataset.tipTitle || '', b: d.dataset.tip };
        if (!on) return null;
        const kv = el.closest('.kv, .t-stat');
        if (kv) { const s = kv.querySelector('small'); const b = s && termFor(s.textContent); if (b) return { el: kv, t: s.textContent.replace(/\s*·.*$/, ''), b }; }
        const th = el.closest('th');
        if (th) { const b = termFor(th.textContent); if (b) return { el: th, t: th.textContent, b }; }
        return null;
    }
    function show(x) {
        cur = x.el; shownAt = Date.now();
        tipT.textContent = x.t; tipT.hidden = !x.t; tipB.textContent = x.b;
        tip.hidden = false; tip.classList.remove('in');
        const r = x.el.getBoundingClientRect(), w = Math.min(320, innerWidth - 20);
        tip.style.maxWidth = w + 'px';
        const tw = tip.offsetWidth, th = tip.offsetHeight;
        let left = Math.round(r.left + r.width / 2 - tw / 2), top = Math.round(r.top - th - 10);
        if (top < 8) top = Math.round(r.bottom + 10);
        left = Math.max(10, Math.min(innerWidth - tw - 10, left));
        tip.style.left = left + 'px'; tip.style.top = top + 'px';
        requestAnimationFrame(() => tip.classList.add('in'));
    }
    function hide() { clearTimeout(timer); cur = null; tip.hidden = true; tip.classList.remove('in'); }
    // Hover only where a real pointer can hover; touch screens use taps (below).
    const canHover = () => matchMedia('(hover: hover)').matches;
    document.addEventListener('mouseover', e => {
        if (!canHover()) return;
        const x = explain(e.target);
        if (!x) { if (cur && !cur.contains(e.target)) hide(); return; }
        if (x.el === cur) return;
        clearTimeout(timer);
        timer = setTimeout(() => show(x), x.el.classList.contains('hint') ? 80 : 380);
    });
    document.addEventListener('mouseout', e => {
        if (!canHover()) return; if (cur && !cur.contains(e.relatedTarget)) hide(); else if (!cur) clearTimeout(timer);
    });
    document.addEventListener('focusin', e => { const x = explain(e.target); if (x && x.el.classList.contains('hint')) show(x); });
    document.addEventListener('focusout', e => { if (cur && e.target.closest && e.target.closest('.hint') === cur) hide(); });
    // Touch: tap an ⓘ (or a labelled tile) to read it; tap anywhere else to close.
    document.addEventListener('click', e => {
        const x = explain(e.target);
        if (x && (x.el.classList.contains('hint') || matchMedia('(hover: none)').matches)) {
            if (x.el.classList.contains('hint')) { e.preventDefault(); e.stopPropagation(); }
            // A tap focuses the ⓘ first (which opens it) — only a later tap closes it.
            if (cur === x.el) { if (Date.now() - shownAt > 350) hide(); return; }
            return show(x);
        }
        if (cur) hide();
    }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) hide(); });
    let shownAt = 0;
    // Scrolling closes it — but not the scroll that brings a tapped ⓘ into view.
    addEventListener('scroll', () => { if (cur && Date.now() - shownAt > 400) hide(); }, true);

    // ── ⓘ next to every panel title ───────────────────────────
    function hints() {
        document.querySelectorAll('[data-p] > .pn-h h2').forEach(h2 => {
            const p = h2.closest('[data-p]');
            // Placed after the title (not inside it): some titles are rewritten live.
            if (!PANEL[p.dataset.p] || h2.parentElement.querySelector(':scope > .hint')) return;
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'hint'; b.textContent = 'i';
            b.setAttribute('aria-label', 'What is “' + (p.dataset.title || p.dataset.p) + '”?');
            h2.after(b);
        });
    }

    // ── Glossary (searchable) ─────────────────────────────────
    function glossary() {
        const K = window.K;
        const items = [
            ...Object.entries(PANEL).map(([id, b]) => { const p = document.querySelector(`[data-p="${id}"]`); return { t: (p && p.dataset.title) || id, b, kind: 'Panel' }; }),
            ...Object.entries(TERMS).map(([k, b]) => ({ t: k.charAt(0).toUpperCase() + k.slice(1), b, kind: 'Term' }))
        ].filter((x, i, a) => a.findIndex(y => y.t.toLowerCase() === x.t.toLowerCase()) === i).sort((a, b) => a.t.localeCompare(b.t));
        const body = document.createElement('div');
        const inp = document.createElement('input');
        inp.className = 'inp'; inp.placeholder = 'Search terms and panels…'; inp.setAttribute('aria-label', 'Search the glossary');
        const list = document.createElement('div'); list.className = 'gl-list';
        const draw = () => {
            const q = norm(inp.value);
            list.textContent = '';
            const hits = items.filter(x => !q || norm(x.t + ' ' + x.b).includes(q));
            if (!hits.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'Nothing matches.'; list.appendChild(p); return; }
            hits.forEach(x => {
                const d = document.createElement('div'); d.className = 'gl-item';
                const h = document.createElement('b'); h.textContent = x.t;
                const k = document.createElement('small'); k.textContent = x.kind;
                const p = document.createElement('p'); p.textContent = x.b;
                d.append(h, k, p); list.appendChild(d);
            });
        };
        inp.oninput = draw; draw();
        const note = document.createElement('p'); note.className = 'small dim'; note.style.margin = '0 0 10px';
        note.textContent = 'Hover any label with a dotted underline, or tap the ⓘ next to a panel title, to see these in place.';
        body.append(note, inp, list);
        return K.modal({ title: 'Glossary', body, wide: true, actions: [{ label: 'Close' }] });
    }

    // ── Guided tour ───────────────────────────────────────────
    const STEPS = [
        { sel: '#tabs', t: 'Five tabs', b: 'Trade is your cockpit. Market has the order books and Kalshi data, Analysis explains the model, Journal tracks your results, and Plan has the ticket, risk limits and alerts.' },
        { sel: '[data-p="rec"]', t: 'Best position now', b: 'The model’s single best move right now, how confident it is and how much to risk. “Ticket” checks it in detail before you place it on Robinhood.' },
        { sel: '[data-p="chart"]', t: 'The chart', b: 'The dashed blue line is the strike. UP pays if the window settles at or above it.' },
        { sel: '#wclock', t: 'The window clock', b: 'Time left in this 15-minute window and the model’s current call. The last minute is averaged for settlement.' },
        { sel: '[data-p="checklist"]', t: 'Pre-trade checklist', b: 'Eight checks before you trade. Green light means nearly all pass — trades with a green light are tracked separately in your recap.' },
        { sel: '.hint', t: 'Learn as you go', b: 'Tap ⓘ next to any panel title for what it does, and hover labels with a dotted underline for definitions. Ctrl/⌘ K searches every panel and action.' }
    ];
    function tour(onDone) {
        let i = 0;
        const ov = document.createElement('div'); ov.className = 'tour';
        const spot = document.createElement('div'); spot.className = 'tour-spot';
        const card = document.createElement('div'); card.className = 'tour-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true');
        const h = document.createElement('b'), p = document.createElement('p'), foot = document.createElement('div');
        foot.className = 'tour-foot';
        const step = document.createElement('small'), skip = document.createElement('button'), back = document.createElement('button'), next = document.createElement('button');
        skip.className = 'btn sm ghost'; skip.textContent = 'Skip'; back.className = 'btn sm'; back.textContent = 'Back'; next.className = 'btn sm primary';
        foot.append(step, skip, back, next); card.append(h, p, foot); ov.append(spot, card); document.body.appendChild(ov);
        const done = () => { ov.remove(); removeEventListener('resize', place); document.removeEventListener('keydown', key, true); try { localStorage.setItem('wdTourDone', '1'); } catch (e) { } if (onDone) onDone(); };
        function place() {
            const s = STEPS[i], el = [...document.querySelectorAll(s.sel)].find(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed');
            h.textContent = s.t; p.textContent = s.b; step.textContent = `${i + 1} / ${STEPS.length}`;
            back.disabled = i === 0; next.textContent = i === STEPS.length - 1 ? 'Done' : 'Next';
            if (!el) { spot.style.cssText = 'display:none'; card.style.cssText = 'left:50%;top:40%;transform:translate(-50%,-50%)'; return; }
            const r = el.getBoundingClientRect();
            if (r.top < 0 || r.bottom > innerHeight) { el.scrollIntoView({ block: 'center' }); return requestAnimationFrame(place); }
            const pad = 8, rect = { l: r.left - pad, t: r.top - pad, w: r.width + pad * 2, h: Math.min(r.height + pad * 2, innerHeight - 20) };
            spot.style.cssText = `display:block;left:${rect.l}px;top:${rect.t}px;width:${rect.w}px;height:${rect.h}px`;
            const cw = Math.min(340, innerWidth - 24);
            card.style.width = cw + 'px';
            const ch = card.offsetHeight;
            let top = rect.t + rect.h + 12; if (top + ch > innerHeight - 10) top = rect.t - ch - 12; if (top < 10) top = Math.max(10, innerHeight / 2 - ch / 2);
            const left = Math.max(12, Math.min(innerWidth - cw - 12, rect.l + rect.w / 2 - cw / 2));
            card.style.left = left + 'px'; card.style.top = top + 'px'; card.style.transform = 'none';
        }
        const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(); } else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next.click(); } else if (e.key === 'ArrowLeft') back.click(); };
        skip.onclick = done; back.onclick = () => { if (i > 0) { i--; place(); } };
        next.onclick = () => { if (i < STEPS.length - 1) { i++; place(); } else done(); };
        ov.addEventListener('click', e => { if (e.target === ov) done(); });
        addEventListener('resize', place); document.addEventListener('keydown', key, true);
        place(); next.focus();
    }

    function setOn(v) {
        on = !!v;
        try { localStorage.setItem('wdLearn', on ? '1' : '0'); } catch (e) { }
        document.documentElement.classList.toggle('learn', on);
        if (!on) hide();
    }

    function start() {
        document.body.appendChild(tip);
        document.documentElement.classList.toggle('learn', on);
        hints();
    }
    window.LEARN = { start, hints, glossary, tour, setOn, get on() { return on; }, tourDone: () => { try { return localStorage.getItem('wdTourDone') === '1'; } catch (e) { return true; } }, PANEL, TERMS };
})();
