// ═══════════════════════════════════════════════════════════════
// WebDesks Trade — canvas charts (window.CH): candlesticks with volume and
// overlays, the order-book depth chart and a small line sparkline.
// Crisp on retina, resize-aware, wheel/pinch zoom and drag to pan.
// ═══════════════════════════════════════════════════════════════
(() => {
    const CH = window.CH = {};
    const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const COL = () => ({ up: css('--up') || '#34d27b', down: css('--down') || '#ff5b5b', grid: 'rgba(255,255,255,.06)', axis: '#857c75', text: '#f6f3ef', accent: '#5b7bff', gold: '#ffbd59' });
    const fmt = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    CH.fmt = fmt;

    function setup(canvas) {
        const ctx = canvas.getContext('2d');
        const st = { w: 0, h: 0, dpr: 1 };
        const fit = () => {
            const r = canvas.getBoundingClientRect();
            st.dpr = Math.min(window.devicePixelRatio || 1, 2);
            st.w = Math.max(10, r.width); st.h = Math.max(10, r.height);
            canvas.width = Math.round(st.w * st.dpr); canvas.height = Math.round(st.h * st.dpr);
            ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
        };
        fit();
        return { ctx, st, fit };
    }
    const niceStep = (range, target) => {
        const raw = range / target, p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p;
        return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
    };

    // ── Candlesticks ───────────────────────────────────────────
    // opts.onHover(candle|null)
    CH.candles = (canvas, opts = {}) => {
        const { ctx, st, fit } = setup(canvas);
        const S = { data: [], overlays: [], lines: [], visible: 96, offset: 0, hover: null, gran: 900 };
        const R = 64, B = 22, VOLH = 0.16;
        let raf = 0;
        const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
        function view() {
            const n = S.data.length, vis = Math.min(S.visible, n);
            const end = Math.max(vis, n - S.offset), start = Math.max(0, end - vis);
            return { start, end, vis };
        }
        function paint() {
            const c = COL(), W = st.w, H = st.h;
            ctx.clearRect(0, 0, W, H);
            if (!S.data.length) { ctx.fillStyle = c.axis; ctx.font = '12px Inter'; ctx.fillText('Loading candles…', 12, 24); return; }
            const { start, end } = view();
            const rows = S.data.slice(start, end);
            const pw = W - R, ph = H - B, vh = ph * VOLH, chH = ph - vh - 6;
            let lo = Infinity, hi = -Infinity, vmax = 0;
            rows.forEach(r => { lo = Math.min(lo, r.l); hi = Math.max(hi, r.h); vmax = Math.max(vmax, r.v); });
            S.overlays.forEach(o => { if (!o.on) return; for (let i = start; i < end; i++) { const v = o.values[i]; if (v > 0) { lo = Math.min(lo, v); hi = Math.max(hi, v); } } });
            S.lines.forEach(l => { if (l.price > 0 && l.price > lo - (hi - lo) * 0.3 && l.price < hi + (hi - lo) * 0.3) { lo = Math.min(lo, l.price); hi = Math.max(hi, l.price); } });
            const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
            const y = p => 6 + (hi - p) / (hi - lo) * (chH - 6);
            const slot = pw / Math.max(rows.length, 1), bw = Math.max(1, Math.min(14, slot * 0.68));
            const x = i => (i - start) * slot + slot / 2;
            // Grid + price axis
            ctx.font = '11px Inter'; ctx.textBaseline = 'middle';
            const step = niceStep(hi - lo, 6);
            for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
                const yy = Math.round(y(p)) + 0.5;
                ctx.strokeStyle = c.grid; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke();
                ctx.fillStyle = c.axis; ctx.fillText(fmt(p, step < 1 ? 2 : 0), pw + 6, yy);
            }
            // Time axis
            ctx.textBaseline = 'alphabetic';
            const every = Math.max(1, Math.ceil(80 / slot));
            rows.forEach((r, i) => {
                if ((start + i) % every) return;
                const d = new Date(r.t * 1000);
                const lab = S.gran >= 3600 && d.getHours() === 0 ? d.toLocaleDateString([], { month: 'short', day: 'numeric' }) : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                ctx.fillStyle = c.axis; ctx.fillText(lab, x(start + i) - 14, H - 6);
                ctx.strokeStyle = c.grid; ctx.beginPath(); ctx.moveTo(Math.round(x(start + i)) + .5, 0); ctx.lineTo(Math.round(x(start + i)) + .5, ph); ctx.stroke();
            });
            // Volume
            rows.forEach((r, i) => {
                const vh2 = vmax ? r.v / vmax * vh : 0;
                ctx.fillStyle = r.c >= r.o ? 'rgba(52,210,123,.28)' : 'rgba(255,91,91,.28)';
                ctx.fillRect(x(start + i) - bw / 2, ph - vh2, bw, vh2);
            });
            // Candles
            rows.forEach((r, i) => {
                const xx = x(start + i), upC = r.c >= r.o;
                ctx.strokeStyle = ctx.fillStyle = upC ? c.up : c.down;
                ctx.beginPath(); ctx.moveTo(Math.round(xx) + .5, y(r.h)); ctx.lineTo(Math.round(xx) + .5, y(r.l)); ctx.stroke();
                const top = y(Math.max(r.o, r.c)), hh = Math.max(1, Math.abs(y(r.o) - y(r.c)));
                ctx.fillRect(xx - bw / 2, top, bw, hh);
            });
            // Overlays
            S.overlays.forEach(o => {
                if (!o.on) return;
                ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 1.3; ctx.setLineDash(o.dash || []);
                ctx.beginPath(); let pen = false;
                for (let i = start; i < end; i++) { const v = o.values[i]; if (!(v > 0)) { pen = false; continue; } if (!pen) { ctx.moveTo(x(i), y(v)); pen = true; } else ctx.lineTo(x(i), y(v)); }
                ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
            });
            // Horizontal lines (window open, alerts, last price)
            // Labels that would overlap one already drawn are skipped (lines still show).
            const placed = [];
            S.lines.forEach(l => {
                if (!(l.price > lo && l.price < hi)) return;
                const yy = Math.round(y(l.price)) + .5;
                ctx.strokeStyle = l.color; ctx.setLineDash(l.dash || [4, 4]); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke(); ctx.setLineDash([]);
                ctx.fillStyle = l.color; ctx.fillRect(pw, yy - 9, R, 18);
                ctx.fillStyle = l.ink || '#111'; ctx.font = '600 11px Inter'; ctx.textBaseline = 'middle';
                ctx.fillText(fmt(l.price, 0), pw + 5, yy); ctx.textBaseline = 'alphabetic';
                if (l.label && !placed.some(p => Math.abs(p - yy) < 13)) { placed.push(yy); ctx.fillStyle = l.color; ctx.font = '600 10.5px Inter'; ctx.fillText(l.label, 6, yy - 4); }
            });
            // Crosshair
            if (S.hover) {
                const { mx, my } = S.hover;
                if (mx < pw && my < ph) {
                    ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.setLineDash([3, 3]);
                    ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, ph); ctx.moveTo(0, my); ctx.lineTo(pw, my); ctx.stroke(); ctx.setLineDash([]);
                    const p = hi - (my - 6) / (chH - 6) * (hi - lo);
                    if (my < chH) { ctx.fillStyle = '#3a332e'; ctx.fillRect(pw, my - 9, R, 18); ctx.fillStyle = c.text; ctx.font = '11px Inter'; ctx.textBaseline = 'middle'; ctx.fillText(fmt(p, 0), pw + 5, my); ctx.textBaseline = 'alphabetic'; }
                }
            }
        }
        const idxAt = mx => { const { start, end } = view(); const slot = (st.w - R) / Math.max(end - start, 1); return Math.min(end - 1, Math.max(start, start + Math.floor(mx / slot))); };
        canvas.addEventListener('pointermove', e => {
            const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
            if (drag) { const slot = (st.w - R) / Math.max(view().vis, 1); const d = Math.round((mx - drag.x) / slot); S.offset = Math.max(0, Math.min(S.data.length - 10, drag.off + d)); }
            S.hover = { mx, my };
            if (opts.onHover && S.data.length) opts.onHover(S.data[idxAt(mx)]);
            draw();
        });
        canvas.addEventListener('pointerleave', () => { S.hover = null; drag = null; if (opts.onHover) opts.onHover(null); draw(); });
        let drag = null;
        canvas.addEventListener('pointerdown', e => { const r = canvas.getBoundingClientRect(); drag = { x: e.clientX - r.left, off: S.offset }; canvas.setPointerCapture(e.pointerId); });
        canvas.addEventListener('pointerup', () => { drag = null; });
        canvas.addEventListener('wheel', e => { e.preventDefault(); S.visible = Math.max(20, Math.min(300, Math.round(S.visible * (e.deltaY > 0 ? 1.12 : 0.89)))); draw(); }, { passive: false });
        canvas.addEventListener('dblclick', () => { S.visible = 96; S.offset = 0; draw(); });
        new ResizeObserver(() => { fit(); draw(); }).observe(canvas);
        return {
            set(d) { Object.assign(S, d); draw(); },
            get state() { return S; },
            draw
        };
    };

    // ── Depth chart ────────────────────────────────────────────
    CH.depth = (canvas, opts = {}) => {
        const { ctx, st, fit } = setup(canvas);
        const S = { bids: [], asks: [], range: 0.005, hover: null, mid: 0 };
        let raf = 0;
        const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
        function curves() {
            const mid = S.bids.length && S.asks.length ? (S.bids[0][0] + S.asks[0][0]) / 2 : 0;
            const lo = mid * (1 - S.range), hi = mid * (1 + S.range);
            let cb = 0, ca = 0;
            const b = S.bids.filter(x => x[0] >= lo).map(x => [x[0], cb += x[1]]);
            const a = S.asks.filter(x => x[0] <= hi).map(x => [x[0], ca += x[1]]);
            return { mid, lo, hi, b, a, max: Math.max(cb, ca) };
        }
        function paint() {
            const c = COL(), W = st.w, H = st.h, R = 54, B = 20;
            ctx.clearRect(0, 0, W, H);
            const k = curves(); S.mid = k.mid;
            if (!k.mid || !k.max) { ctx.fillStyle = c.axis; ctx.font = '12px Inter'; ctx.fillText('Waiting for the order book…', 12, 24); return; }
            const pw = W - R, ph = H - B;
            const x = p => (p - k.lo) / (k.hi - k.lo) * pw;
            const y = v => ph - v / (k.max * 1.08) * (ph - 8);
            ctx.font = '11px Inter';
            // grid
            const ys = niceStep(k.max, 4);
            for (let v = ys; v < k.max * 1.08; v += ys) { const yy = Math.round(y(v)) + .5; ctx.strokeStyle = c.grid; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke(); ctx.fillStyle = c.axis; ctx.textBaseline = 'middle'; ctx.fillText(fmt(v, v < 10 ? 1 : 0) + ' ₿', pw + 6, yy); }
            ctx.textBaseline = 'alphabetic';
            const xs = niceStep(k.hi - k.lo, 6);
            for (let p = Math.ceil(k.lo / xs) * xs; p <= k.hi; p += xs) { if (x(p) < 20 || x(p) > pw - 20) continue; ctx.fillStyle = c.axis; ctx.fillText(fmt(p, 0), x(p) - 18, H - 5); }
            const side = (pts, col, fill, dir) => {
                if (!pts.length) return;
                ctx.beginPath(); ctx.moveTo(x(pts[0][0]), ph);
                pts.forEach((p, i) => { const xx = x(p[0]); if (i) ctx.lineTo(xx, y(pts[i - 1][1])); ctx.lineTo(xx, y(p[1])); });
                const edge = dir < 0 ? 0 : pw; ctx.lineTo(edge, y(pts[pts.length - 1][1])); ctx.lineTo(edge, ph); ctx.closePath();
                ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.stroke(); ctx.lineWidth = 1;
            };
            side(k.b, c.up, 'rgba(52,210,123,.18)', -1);
            side(k.a, c.down, 'rgba(255,91,91,.18)', 1);
            ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x(k.mid), 0); ctx.lineTo(x(k.mid), ph); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = c.text; ctx.font = '600 11px Inter'; ctx.fillText('Mid ' + fmt(k.mid, 2), Math.min(pw - 90, x(k.mid) + 6), 14);
            if (S.hover && S.hover.mx < pw) {
                const p = k.lo + S.hover.mx / pw * (k.hi - k.lo);
                const isBid = p < k.mid, pts = isBid ? k.b : k.a;
                let cum = 0; for (const q of pts) { if (isBid ? q[0] >= p : q[0] <= p) cum = q[1]; }
                ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.moveTo(S.hover.mx, 0); ctx.lineTo(S.hover.mx, ph); ctx.stroke();
                if (opts.onHover) opts.onHover({ price: p, cum, side: isBid ? 'bid' : 'ask', pct: (p / k.mid - 1) * 100 });
            }
        }
        canvas.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); S.hover = { mx: e.clientX - r.left }; draw(); });
        canvas.addEventListener('pointerleave', () => { S.hover = null; if (opts.onHover) opts.onHover(null); draw(); });
        new ResizeObserver(() => { fit(); draw(); }).observe(canvas);
        return { set(d) { Object.assign(S, d); draw(); }, get state() { return S; } };
    };

    // ── Sparkline (0–1 values, e.g. P(up) through the window) ──
    CH.spark = (canvas) => {
        const { ctx, st, fit } = setup(canvas);
        let pts = [];
        const paint = () => {
            const W = st.w, H = st.h, c = COL();
            ctx.clearRect(0, 0, W, H);
            ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(0, H / 2 + .5); ctx.lineTo(W, H / 2 + .5); ctx.stroke(); ctx.setLineDash([]);
            if (pts.length < 2) return;
            ctx.beginPath();
            pts.forEach((p, i) => { const xx = p.x * W, yy = (1 - p.y) * (H - 4) + 2; i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); });
            const last = pts[pts.length - 1].y;
            ctx.strokeStyle = last >= 0.5 ? c.up : c.down; ctx.lineWidth = 1.6; ctx.stroke(); ctx.lineWidth = 1;
        };
        new ResizeObserver(() => { fit(); paint(); }).observe(canvas);
        return { set(p) { pts = p; paint(); } };
    };
})();
