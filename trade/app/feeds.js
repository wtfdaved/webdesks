// ═══════════════════════════════════════════════════════════════
// WebDesks Trade — live market data (window.FEED).
//
// Robinhood doesn't publish a public market-data feed, so the terminal reads
// the deepest public BTC-USD books directly from the browser:
//   • Coinbase Exchange — WebSocket ticker (every trade), REST order book
//     (top 50 levels, polled) and REST candles. Primary.
//   • Kraken — WebSocket v2 ticker, trades, book and candles. Automatic
//     fail-over when Coinbase is unreachable or silent.
// The 15-minute event contracts come from /api/trade/markets (public); the
// Kalshi book/flow/history from /api/trade/kalshi (signed-in accounts).
// Events: FEED.on('tick'|'trade'|'book'|'status'|'candles', fn)
// ═══════════════════════════════════════════════════════════════
(() => {
    const F = window.FEED = { src: null, status: 'connecting', last: null, book: { bids: [], asks: [] }, c1: [], latency: null };
    const subs = {};
    F.on = (ev, fn) => (subs[ev] = subs[ev] || []).push(fn);
    const emit = (ev, d) => (subs[ev] || []).forEach(fn => { try { fn(d); } catch (e) { console.error(e); } });
    const setStatus = s => { if (F.status !== s) { F.status = s; emit('status', s); } };

    const CB = 'https://api.exchange.coinbase.com/products/BTC-USD';
    const getJSON = async (url, ms = 8000) => { const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(r.status); return r.json(); };

    // ── Candles ────────────────────────────────────────────────
    // {t (s), o, h, l, c, v}, oldest first.
    const cbCandles = async (gran, pages = 1) => {
        let end = Math.floor(Date.now() / 1000), all = [];
        for (let p = 0; p < pages; p++) {
            const start = end - gran * 300;
            const rows = await getJSON(`${CB}/candles?granularity=${gran}&start=${new Date(start * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`);
            all = all.concat(rows.map(r => ({ t: r[0], l: +r[1], h: +r[2], o: +r[3], c: +r[4], v: +r[5] })));
            end = start;
        }
        const seen = new Set();
        return all.filter(c => !seen.has(c.t) && seen.add(c.t)).sort((a, b) => a.t - b.t);
    };
    const krCandles = async gran => {
        const j = await getJSON(`https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=${gran / 60}`);
        const k = Object.keys(j.result || {}).find(x => x !== 'last');
        return (j.result[k] || []).map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[6] }));
    };
    // gran in seconds: 60, 300, 900, 3600
    F.candles = async (gran, pages = 1) => {
        try { return await cbCandles(gran, pages); }
        catch (e) { try { return await krCandles(gran); } catch (e2) { return gran === 60 ? F.c1.slice() : []; } }
    };

    // Keep the live 1-minute series up to date from trades.
    const addTrade = (price, size, ms) => {
        const t = Math.floor(ms / 60000) * 60;
        const c1 = F.c1, last = c1[c1.length - 1];
        if (last && last.t === t) { last.h = Math.max(last.h, price); last.l = Math.min(last.l, price); last.c = price; last.v += size; }
        else if (!last || t > last.t) { c1.push({ t, o: last ? last.c : price, h: price, l: price, c: price, v: size }); if (c1.length > 4000) c1.shift(); emit('candles', c1); }
    };

    const tick = d => {
        const prev = F.last && F.last.price;
        F.last = Object.assign(F.last || {}, d, { at: Date.now(), dir: prev == null ? 0 : Math.sign(d.price - prev) || (F.last && F.last.dir) || 0 });
        if (d.time) F.latency = Math.max(0, Date.now() - d.time);
        setStatus('live');
        emit('tick', F.last);
    };
    const trade = tr => { addTrade(tr.price, tr.size, tr.time); emit('trade', tr); };

    // ── Coinbase ───────────────────────────────────────────────
    let ws = null, bookT = null, fails = 0, watchdog = null;
    function coinbase() {
        F.src = 'Coinbase';
        try { ws = new WebSocket('wss://ws-feed.exchange.coinbase.com'); } catch (e) { return failover(); }
        const opened = setTimeout(() => { if (ws && ws.readyState !== 1) { try { ws.close(); } catch (e) { } } }, 8000);
        ws.onopen = () => { clearTimeout(opened); fails = 0; ws.send(JSON.stringify({ type: 'subscribe', product_ids: ['BTC-USD'], channels: ['ticker', 'heartbeat'] })); };
        ws.onmessage = e => {
            let m; try { m = JSON.parse(e.data); } catch (x) { return; }
            if (m.type !== 'ticker') return;
            const time = m.time ? Date.parse(m.time) : Date.now();
            const price = +m.price, size = +m.last_size || 0;
            tick({ price, bid: +m.best_bid, ask: +m.best_ask, open24: +m.open_24h, high24: +m.high_24h, low24: +m.low_24h, vol24: +m.volume_24h, time });
            if (size) trade({ price, size, side: m.side === 'sell' ? 'sell' : 'buy', time, id: m.trade_id });
        };
        ws.onclose = () => { clearTimeout(opened); if (F.src !== 'Coinbase') return; setStatus('down'); fails++; if (fails >= 2) failover(); else setTimeout(coinbase, 1500); };
        ws.onerror = () => { };
        pollBook();
    }
    async function pollBook() {
        clearTimeout(bookT);
        if (F.src !== 'Coinbase') return;
        if (!document.hidden) {
            try {
                const b = await getJSON(`${CB}/book?level=2`, 5000);
                F.book = { bids: b.bids.map(x => [+x[0], +x[1]]), asks: b.asks.map(x => [+x[0], +x[1]]), at: Date.now() };
                emit('book', F.book);
            } catch (e) { }
        }
        bookT = setTimeout(pollBook, 1500);
    }

    // ── Kraken (fail-over) ─────────────────────────────────────
    let kb = { bids: new Map(), asks: new Map() }, krBookEmit = 0;
    function failover() {
        if (F.src === 'Kraken') return;
        F.src = 'Kraken';
        clearTimeout(bookT);
        try { if (ws) ws.close(); } catch (e) { }
        kraken();
    }
    function kraken() {
        try { ws = new WebSocket('wss://ws.kraken.com/v2'); } catch (e) { setStatus('down'); return; }
        ws.onopen = () => {
            ['ticker', 'trade'].forEach(ch => ws.send(JSON.stringify({ method: 'subscribe', params: { channel: ch, symbol: ['BTC/USD'] } })));
            ws.send(JSON.stringify({ method: 'subscribe', params: { channel: 'book', symbol: ['BTC/USD'], depth: 100 } }));
        };
        ws.onmessage = e => {
            let m; try { m = JSON.parse(e.data); } catch (x) { return; }
            if (!m.channel || !m.data) return;
            if (m.channel === 'ticker') {
                const d = m.data[0];
                tick({ price: +d.last, bid: +d.bid, ask: +d.ask, open24: d.last - d.change, high24: +d.high, low24: +d.low, vol24: +d.volume });
            } else if (m.channel === 'trade') {
                for (const t of m.data) {
                    const time = Date.parse(t.timestamp) || Date.now();
                    trade({ price: +t.price, size: +t.qty, side: t.side, time, id: t.trade_id });
                    tick({ price: +t.price, time });
                }
            } else if (m.channel === 'book') {
                const d = m.data[0];
                if (m.type === 'snapshot') kb = { bids: new Map(), asks: new Map() };
                (d.bids || []).forEach(x => (x.qty ? kb.bids.set(+x.price, +x.qty) : kb.bids.delete(+x.price)));
                (d.asks || []).forEach(x => (x.qty ? kb.asks.set(+x.price, +x.qty) : kb.asks.delete(+x.price)));
                if (Date.now() - krBookEmit > 500) {
                    krBookEmit = Date.now();
                    F.book = { bids: [...kb.bids].sort((a, b) => b[0] - a[0]).slice(0, 100), asks: [...kb.asks].sort((a, b) => a[0] - b[0]).slice(0, 100), at: Date.now() };
                    emit('book', F.book);
                }
            }
        };
        ws.onclose = () => { if (F.src !== 'Kraken') return; setStatus('down'); setTimeout(() => { F.src = null; coinbase(); }, 5000); };
    }

    // ── Start ──────────────────────────────────────────────────
    F.start = async () => {
        try { F.c1 = await F.candles(60, 4); } catch (e) { F.c1 = []; }
        emit('candles', F.c1);
        coinbase();
        // Then backfill ~2.5 days of 1-minute history for the backtest,
        // calibration and the empirical model (12 pages, in the background).
        setTimeout(async () => {
            const more = await cbCandles(60, 12).catch(() => null);
            if (!more || more.length <= F.c1.length) return;
            const byT = new Map(more.map(c => [c.t, c]));
            F.c1.forEach(c => byT.set(c.t, c));
            F.c1 = [...byT.values()].sort((a, b) => a.t - b.t).slice(-4000);
            emit('candles', F.c1); emit('history', F.c1);
        }, 2500);
        // Silent feed for 20 s → stale; 45 s → switch source.
        watchdog = setInterval(() => {
            if (!F.last) return;
            const age = Date.now() - F.last.at;
            if (age > 20000) setStatus('stale');
            if (age > 45000 && F.src === 'Coinbase') failover();
        }, 5000);
        // Refill the 1-minute series every 5 minutes (corrects gaps).
        setInterval(async () => {
            const fresh = await F.candles(60, 1).catch(() => null);
            if (fresh && fresh.length) {
                const byT = new Map(F.c1.map(c => [c.t, c]));
                fresh.forEach(c => { if (c.t < Math.floor(Date.now() / 60000) * 60) byT.set(c.t, c); });
                F.c1 = [...byT.values()].sort((a, b) => a.t - b.t).slice(-4000);
                emit('candles', F.c1);
            }
        }, 300000);
    };

    // ── Event contracts (public edge endpoint) ─────────────────
    F.markets = async (status = 'open', series = 'btc15') => {
        const r = await fetch(`/api/trade/markets?series=${series}&status=${status}`, { credentials: 'same-origin', cache: 'no-store' });
        if (r.status === 401) { const e = new Error('locked'); e.locked = true; throw e; }
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || 'markets unavailable');
        // Server time vs this device's clock (the window timer depends on the device clock).
        // (The response body can be cached, so use the live Date header, not j.at.)
        const sd = Date.parse(r.headers.get('date') || '');
        if (sd > 0) F.serverAt = { at: sd, local: Date.now() };
        return j.markets;
    };

    // ── Kalshi data for one Bitcoin contract (signed-in accounts) ──
    // F.auth: set by the terminal → the account's access token, or '' for guests.
    F.auth = async () => '';
    F.kalshi = async (kind, ticker, extra = '') => {
        const jwt = await F.auth();
        if (!jwt) { const e = new Error('sign in'); e.locked = true; throw e; }
        const r = await fetch(`/api/trade/kalshi?kind=${kind}&ticker=${encodeURIComponent(ticker)}${extra}`, { credentials: 'same-origin', cache: 'no-store', headers: { Authorization: 'Bearer ' + jwt } });
        if (r.status === 401) { const e = new Error('locked'); e.locked = true; throw e; }
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || 'kalshi unavailable');
        return j;
    };
})();
