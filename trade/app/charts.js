// ═══════════════════════════════════════════════════════════════
// WebDesks Trade — canvas charts (window.CH): candlesticks with volume and
// overlays, the order-book depth chart, sparklines, the probability heatmap
// and small bar charts. Crisp on retina, resize-aware, wheel zoom, drag pan.
//
// Nothing here changes colour or jumps on every tick: price tags take the
// colour of the candle (not of the last tick), tags are pushed apart instead
// of stacking, and the depth chart's scale eases instead of snapping.
// ═══════════════════════════════════════════════════════════════
(() => {
    const CH = window.CH = {};
    const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const COL = () => ({ up: css('--up') || '#34d27b', down: css('--down') || '#ff5b5b', grid: 'rgba(255,255,255,.045)', axis: '#8a817a', text: '#f6f3ef', accent: '#6f8cff', gold: '#ffbd59' });
    const fmt = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    CH.fmt = fmt;
    const FONT = 'Inter, system-ui, sans-serif';

    function setup(canvas, paint) {
        const ctx = canvas.getContext('2d');
        const st = { w: 0, h: 0, dpr: 1 };
        const fit = () => {
            const r = canvas.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(10, r.width), h = Math.max(10, r.height);
            if (w === st.w && h === st.h && dpr === st.dpr) return false;
            st.dpr = dpr; st.w = w; st.h = h;
            canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            return true;
        };
        fit();
        // Repaint in the same frame as a resize, so the canvas never shows blank.
        if (paint) new ResizeObserver(() => { if (fit()) paint(); }).observe(canvas);
        return { ctx, st, fit };
    }
    const niceStep = (range, target) => {
        const raw = range / target, p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p;
        return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
    };
    const rrect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
    const alpha = (hex, a) => { const m = /^#([0-9a-f]{6})$/i.exec(hex); if (!m) return hex; const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
    // Spread labels so none overlap: items [{y}] sorted, min gap px, inside [top, bottom].
    const spread = (items, gap, top, bottom) => {
        items.sort((a, b) => a.y - b.y);
        for (let i = 1; i < items.length; i++) if (items[i].ty < items[i - 1].ty + gap) items[i].ty = items[i - 1].ty + gap;
        const over = items.length ? items[items.length - 1].ty - bottom : 0;
        if (over > 0) { items[items.length - 1].ty -= over; for (let i = items.length - 2; i >= 0; i--) if (items[i].ty > items[i + 1].ty - gap) items[i].ty = items[i + 1].ty - gap; }
        items.forEach(it => { it.ty = Math.max(top, it.ty); });
        return items;
    };
    const TIME_STEPS = [60, 300, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800];
    const tzOff = () => new Date().getTimezoneOffset() * 60;

    // ── Candlesticks ───────────────────────────────────────────
    // set({ data, overlays:[{values, color, on, dash, width, band}], lines:[{price, color, label, kind}],
    //       gran, window:{start,end,open} (ms), barLeft (s to bar close) })
    // line kinds: 'open' (strike), 'last', 'alert', 'level', 'wall'.
    CH.candles = (canvas, opts = {}) => {
        const S = { data: [], overlays: [], lines: [], visible: 96, offset: 0, hover: null, gran: 900, window: null };
        const R = 70, B = 24, VOLH = 0.13;
        let raf = 0;
        const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
        const { ctx, st } = setup(canvas, () => paint());
        function view() {
            const n = S.data.length, vis = Math.min(S.visible, n);
            const end = Math.max(vis, n - S.offset), start = Math.max(0, end - vis);
            return { start, end, vis };
        }
        let geo = null;
        function paint() {
            const c = COL(), W = st.w, H = st.h;
            ctx.clearRect(0, 0, W, H);
            if (!S.data.length) { ctx.fillStyle = c.axis; ctx.font = `12px ${FONT}`; ctx.fillText('Loading candles…', 12, 24); return; }
            const { start, end } = view();
            const rows = S.data.slice(start, end);
            const pw = W - R, ph = H - B, vh = ph * VOLH, top = 10, chH = ph - vh - 10;
            // Price range: candles, active overlays, the strike and the last price. Levels never stretch it.
            let lo = Infinity, hi = -Infinity, vmax = 0;
            rows.forEach(r => { lo = Math.min(lo, r.l); hi = Math.max(hi, r.h); vmax = Math.max(vmax, r.v); });
            const span0 = hi - lo;
            S.overlays.forEach(o => { if (!o.on || o.fit === false) return; for (let i = start; i < end; i++) { const v = o.values[i]; if (v > 0 && v > lo - span0 * 0.5 && v < hi + span0 * 0.5) { lo = Math.min(lo, v); hi = Math.max(hi, v); } } });
            S.lines.forEach(l => { if ((l.kind === 'open' || l.kind === 'last') && l.price > 0 && Math.abs(l.price - (lo + hi) / 2) < span0 * 2) { lo = Math.min(lo, l.price); hi = Math.max(hi, l.price); } });
            const pad = (hi - lo) * 0.07 || 1; lo -= pad; hi += pad;
            const y = p => top + (hi - p) / (hi - lo) * (chH - top);
            const slot = pw / Math.max(rows.length, 1), bw = Math.max(1, Math.min(13, slot * 0.64));
            const x = i => (i - start) * slot + slot / 2;
            geo = { start, end, slot, pw, ph, chH, top, lo, hi };

            // Window band: the current 15-minute window, shaded.
            if (S.window && S.gran < 3600) {
                const ws = S.window.start / 1000, we = S.window.end / 1000;
                const i0 = S.data.findIndex(r => r.t + S.gran > ws);
                if (i0 >= 0 && i0 < end) {
                    const x0 = Math.max(0, x(Math.max(i0, start)) - slot / 2);
                    const x1 = Math.min(pw, x(end - 1) + slot / 2 + Math.max(0, (we - (S.data[end - 1].t + S.gran)) / S.gran) * slot);
                    const g = ctx.createLinearGradient(0, 0, 0, ph);
                    g.addColorStop(0, 'rgba(111,140,255,.09)'); g.addColorStop(1, 'rgba(111,140,255,.02)');
                    ctx.fillStyle = g; ctx.fillRect(x0, 0, x1 - x0, ph);
                    ctx.fillStyle = 'rgba(160,178,255,.75)'; ctx.font = `600 10px ${FONT}`; ctx.textBaseline = 'top';
                    if (x1 - x0 > 70) ctx.fillText('THIS WINDOW', x0 + 6, 4);
                    ctx.textBaseline = 'alphabetic';
                }
            }

            // Horizontal grid + price axis.
            ctx.font = `11px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
            const step = niceStep(hi - lo, 6);
            ctx.strokeStyle = c.grid; ctx.lineWidth = 1;
            for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
                const yy = Math.round(y(p)) + 0.5;
                if (yy > chH + 2) continue;
                ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke();
                ctx.fillStyle = c.axis; ctx.fillText(fmt(p, step < 1 ? 2 : 0), W - 6, yy);
            }
            ctx.textAlign = 'left';

            // Time axis on round times (local); 15-minute boundaries on the 1m chart.
            const tstep = TIME_STEPS.find(s => (s / S.gran) * slot >= 74) || 172800;
            ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center'; ctx.fillStyle = c.axis;
            rows.forEach((r, i) => {
                const xx = x(start + i);
                if (S.gran === 60 && r.t % 900 === 0) { ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(Math.round(xx - slot / 2) + .5, top); ctx.lineTo(Math.round(xx - slot / 2) + .5, ph); ctx.stroke(); ctx.setLineDash([]); }
                if ((r.t - tzOff()) % tstep) return;
                if (xx < 24 || xx > pw - 24) return;
                const d = new Date(r.t * 1000);
                const lab = tstep >= 86400 || (S.gran >= 3600 && d.getHours() === 0) ? d.toLocaleDateString([], { month: 'short', day: 'numeric' }) : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                ctx.fillText(lab, xx, H - 7);
            });
            ctx.textAlign = 'left';

            // Volume, faded towards the bottom.
            rows.forEach((r, i) => {
                const h2 = vmax ? r.v / vmax * vh : 0;
                ctx.fillStyle = r.c >= r.o ? 'rgba(52,210,123,.2)' : 'rgba(255,91,91,.2)';
                ctx.fillRect(x(start + i) - bw / 2, ph - h2, bw, h2);
            });

            // Bollinger band as a soft fill.
            S.overlays.filter(o => o.on && o.band).forEach(o => {
                const [u, l] = o.band;
                ctx.beginPath(); let first = true;
                for (let i = start; i < end; i++) if (u[i] > 0) { first ? ctx.moveTo(x(i), y(u[i])) : ctx.lineTo(x(i), y(u[i])); first = false; }
                for (let i = end - 1; i >= start; i--) if (l[i] > 0) ctx.lineTo(x(i), y(l[i]));
                ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,.035)'; ctx.fill();
            });

            // Candles.
            rows.forEach((r, i) => {
                const xx = Math.round(x(start + i)) + .5, upC = r.c >= r.o, col = upC ? c.up : c.down;
                ctx.strokeStyle = alpha(col, .85); ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(xx, y(r.h)); ctx.lineTo(xx, y(r.l)); ctx.stroke();
                const t = y(Math.max(r.o, r.c)), hh = Math.max(1.2, Math.abs(y(r.o) - y(r.c)));
                ctx.fillStyle = col;
                if (bw >= 5) { rrect(ctx, xx - bw / 2, t, bw, hh, Math.min(1.5, hh / 2)); ctx.fill(); }
                else ctx.fillRect(xx - bw / 2, t, bw, hh);
            });

            // Overlay lines.
            ctx.lineJoin = 'round'; ctx.lineCap = 'round';
            S.overlays.forEach(o => {
                if (!o.on || o.band || !o.values) return;
                ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 1.5; ctx.setLineDash(o.dash || []); ctx.globalAlpha = .9;
                ctx.beginPath(); let pen = false;
                for (let i = start; i < end; i++) { const v = o.values[i]; if (!(v > 0)) { pen = false; continue; } if (!pen) { ctx.moveTo(x(i), y(v)); pen = true; } else ctx.lineTo(x(i), y(v)); }
                ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1; ctx.globalAlpha = 1;
            });

            // Levels & walls: faint lines with small labels inside the plot, no axis tags.
            const inView = l => l.price > lo && l.price < hi && y(l.price) < chH;
            const lvl = S.lines.filter(l => (l.kind === 'level' || l.kind === 'wall') && inView(l));
            const labs = [];
            lvl.forEach(l => {
                const yy = Math.round(y(l.price)) + .5;
                if (l.kind === 'wall') {
                    const w = 26 + Math.min(1, l.weight || 0.5) * 60;
                    const g = ctx.createLinearGradient(pw - w, 0, pw, 0); g.addColorStop(0, alpha(l.color, 0)); g.addColorStop(1, alpha(l.color, .55));
                    ctx.fillStyle = g; ctx.fillRect(pw - w, yy - 2.5, w, 5);
                    ctx.strokeStyle = alpha(l.color, .22); ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw - w, yy); ctx.stroke(); ctx.setLineDash([]);
                } else {
                    ctx.strokeStyle = alpha(l.color, .3); ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke(); ctx.setLineDash([]);
                }
                if (l.label) labs.push({ y: yy, ty: yy, l });
            });
            ctx.font = `600 10px ${FONT}`; ctx.textBaseline = 'middle';
            spread(labs, 15, top + 6, chH - 4).forEach(it => {
                const tw = ctx.measureText(it.l.label).width + 10, lx = pw - tw - (it.l.kind === 'wall' ? 92 : 8);
                ctx.fillStyle = 'rgba(29,25,22,.78)'; rrect(ctx, lx, it.ty - 7.5, tw, 15, 7.5); ctx.fill();
                ctx.fillStyle = alpha(it.l.color, .95); ctx.fillText(it.l.label, lx + 5, it.ty + .5);
            });

            // Strike, alerts and the last price: lines plus axis tags, pushed apart.
            const tags = [];
            S.lines.filter(l => (l.kind === 'open' || l.kind === 'alert') && inView(l)).forEach(l => {
                const yy = Math.round(y(l.price)) + .5;
                ctx.strokeStyle = alpha(l.color, l.kind === 'open' ? .9 : .7); ctx.lineWidth = l.kind === 'open' ? 1.2 : 1; ctx.setLineDash(l.kind === 'open' ? [6, 4] : [2, 4]);
                ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
                if (l.kind === 'open') { ctx.font = `700 10px ${FONT}`; ctx.fillStyle = alpha(l.color, .95); ctx.textBaseline = 'bottom'; ctx.fillText(l.label || 'STRIKE', 6, yy - 3); ctx.textBaseline = 'middle'; }
                tags.push({ y: yy, ty: yy, l, h: 18 });
            });
            const last = S.lines.find(l => l.kind === 'last');
            if (last && last.price > lo && last.price < hi) {
                const yy = Math.round(y(last.price)) + .5, xl = x(end - 1) + bw / 2 + 3;
                ctx.strokeStyle = alpha(last.color, .65); ctx.setLineDash([1, 3]); ctx.beginPath(); ctx.moveTo(Math.min(xl, pw), yy); ctx.lineTo(pw, yy); ctx.stroke(); ctx.setLineDash([]);
                tags.push({ y: yy, ty: yy, l: last, h: last.sub ? 30 : 18, last: true });
            }
            // The last-price tag keeps its place; the others move around it.
            const lt = tags.find(t => t.last), others = tags.filter(t => !t.last);
            if (lt) others.forEach(t => { const gap = (lt.h + t.h) / 2 + 2; if (Math.abs(t.ty - lt.ty) < gap) t.ty = t.y < lt.y ? lt.ty - gap : lt.ty + gap; });
            spread(others, 20, 9, chH);
            if (lt) others.forEach(t => { const gap = (lt.h + t.h) / 2 + 2; if (Math.abs(t.ty - lt.ty) < gap) t.ty = t.y < lt.y ? lt.ty - gap : lt.ty + gap; });
            tags.forEach(t => {
                const l = t.l, ty = t.ty;
                if (Math.abs(ty - t.y) > 1) { ctx.strokeStyle = alpha(l.color, .6); ctx.beginPath(); ctx.moveTo(pw - 6, t.y); ctx.lineTo(pw + 2, ty); ctx.stroke(); }
                ctx.fillStyle = l.color; rrect(ctx, pw + 2, ty - t.h / 2, R - 4, t.h, 5); ctx.fill();
                ctx.fillStyle = l.ink || '#111'; ctx.font = `700 11px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
                ctx.fillText(fmt(l.price, l.price < 1000 ? 2 : 0), pw + R / 2, ty - (l.sub ? 6 : 0) + .5);
                if (l.sub) { ctx.font = `600 10px ${FONT}`; ctx.globalAlpha = .8; ctx.fillText(l.sub, pw + R / 2, ty + 7.5); ctx.globalAlpha = 1; }
                ctx.textAlign = 'left';
            });
            ctx.textBaseline = 'alphabetic';

            // Crosshair with price and time chips.
            if (S.hover) {
                const { mx, my } = S.hover;
                if (mx < pw && my < ph) {
                    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.setLineDash([3, 3]);
                    ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, ph); ctx.moveTo(0, my); ctx.lineTo(pw, my); ctx.stroke(); ctx.setLineDash([]);
                    ctx.font = `600 11px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
                    if (my < chH) { const p = hi - (my - top) / (chH - top) * (hi - lo); ctx.fillStyle = '#4a423c'; rrect(ctx, pw + 2, my - 9, R - 4, 18, 5); ctx.fill(); ctx.fillStyle = c.text; ctx.fillText(fmt(p, 0), pw + R / 2, my + .5); }
                    const r = S.data[idxAt(mx)];
                    if (r) { const lab = new Date(r.t * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); const tw = ctx.measureText(lab).width + 14; const cx = Math.min(pw - tw / 2, Math.max(tw / 2, mx)); ctx.fillStyle = '#4a423c'; rrect(ctx, cx - tw / 2, H - 20, tw, 18, 5); ctx.fill(); ctx.fillStyle = c.text; ctx.fillText(lab, cx, H - 11); }
                    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
                }
            }
        }
        const idxAt = mx => { const { start, end } = view(); const slot = (st.w - R) / Math.max(end - start, 1); return Math.min(end - 1, Math.max(start, start + Math.floor(mx / slot))); };
        let drag = null;
        canvas.addEventListener('pointermove', e => {
            const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
            if (drag) { const slot = (st.w - R) / Math.max(view().vis, 1); const d = Math.round((mx - drag.x) / slot); S.offset = Math.max(0, Math.min(S.data.length - 10, drag.off + d)); }
            S.hover = { mx, my };
            if (opts.onHover && S.data.length) opts.onHover(S.data[idxAt(mx)]);
            draw();
        });
        canvas.addEventListener('pointerleave', () => { S.hover = null; drag = null; if (opts.onHover) opts.onHover(null); draw(); });
        canvas.addEventListener('pointerdown', e => { const r = canvas.getBoundingClientRect(); drag = { x: e.clientX - r.left, off: S.offset }; canvas.setPointerCapture(e.pointerId); });
        canvas.addEventListener('pointerup', () => { drag = null; });
        canvas.addEventListener('wheel', e => { e.preventDefault(); S.visible = Math.max(20, Math.min(300, Math.round(S.visible * (e.deltaY > 0 ? 1.12 : 0.89)))); draw(); }, { passive: false });
        canvas.addEventListener('dblclick', () => { S.visible = opts.defaultVisible ? opts.defaultVisible() : 96; S.offset = 0; draw(); });
        return {
            set(d) { Object.assign(S, d); draw(); },
            get state() { return S; },
            draw
        };
    };

    // ── Depth chart ────────────────────────────────────────────
    // The vertical scale eases towards the book's size, so a big order
    // appearing or vanishing doesn't make the whole chart jump.
    CH.depth = (canvas, opts = {}) => {
        const S = { bids: [], asks: [], range: 0.005, hover: null, mid: 0, scale: 0 };
        let raf = 0;
        const draw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
        const { ctx, st } = setup(canvas, () => paint());
        function curves() {
            const mid = S.bids.length && S.asks.length ? (S.bids[0][0] + S.asks[0][0]) / 2 : 0;
            const lo = mid * (1 - S.range), hi = mid * (1 + S.range);
            let cb = 0, ca = 0;
            const b = S.bids.filter(x => x[0] >= lo).map(x => [x[0], cb += x[1]]);
            const a = S.asks.filter(x => x[0] <= hi).map(x => [x[0], ca += x[1]]);
            return { mid, lo, hi, b, a, max: Math.max(cb, ca) };
        }
        function paint() {
            const c = COL(), W = st.w, H = st.h, R = 56, B = 20;
            ctx.clearRect(0, 0, W, H);
            const k = curves(); S.mid = k.mid;
            if (!k.mid || !k.max) { ctx.fillStyle = c.axis; ctx.font = `12px ${FONT}`; ctx.fillText('Waiting for the order book…', 12, 24); return; }
            const target = k.max * 1.12;
            if (!S.scale || S.rangeAt !== S.range) { S.scale = target; S.rangeAt = S.range; }
            else if (Math.abs(target - S.scale) / S.scale > 0.004) { S.scale += (target - S.scale) * 0.18; raf = requestAnimationFrame(paint); }
            const pw = W - R, ph = H - B;
            const x = p => (p - k.lo) / (k.hi - k.lo) * pw;
            const y = v => ph - Math.min(1, v / S.scale) * (ph - 10);
            ctx.font = `11px ${FONT}`;
            const ys = niceStep(S.scale, 4);
            ctx.textAlign = 'right';
            for (let v = ys; v < S.scale; v += ys) { const yy = Math.round(y(v)) + .5; ctx.strokeStyle = c.grid; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke(); ctx.fillStyle = c.axis; ctx.textBaseline = 'middle'; ctx.fillText(fmt(v, v < 10 ? 1 : 0) + ' ₿', W - 4, yy); }
            ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
            const xs = niceStep(k.hi - k.lo, 5);
            for (let p = Math.ceil(k.lo / xs) * xs; p <= k.hi; p += xs) { if (x(p) < 26 || x(p) > pw - 26) continue; ctx.fillStyle = c.axis; ctx.fillText(fmt(p, 0), x(p), H - 5); }
            ctx.textAlign = 'left';
            const side = (pts, col, dir) => {
                if (!pts.length) return;
                ctx.beginPath(); ctx.moveTo(x(pts[0][0]), ph);
                pts.forEach((p, i) => { const xx = x(p[0]); if (i) ctx.lineTo(xx, y(pts[i - 1][1])); ctx.lineTo(xx, y(p[1])); });
                const edge = dir < 0 ? 0 : pw; ctx.lineTo(edge, y(pts[pts.length - 1][1])); ctx.lineTo(edge, ph); ctx.closePath();
                const g = ctx.createLinearGradient(0, 0, 0, ph); g.addColorStop(0, alpha(col, .32)); g.addColorStop(1, alpha(col, .04));
                ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineWidth = 1;
            };
            side(k.b, c.up, -1);
            side(k.a, c.down, 1);
            ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(Math.round(x(k.mid)) + .5, 16); ctx.lineTo(Math.round(x(k.mid)) + .5, ph); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = c.text; ctx.font = `600 11px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('Mid ' + fmt(k.mid, 2), Math.min(pw - 50, Math.max(50, x(k.mid))), 12); ctx.textAlign = 'left';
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
        return { set(d) { Object.assign(S, d); draw(); }, get state() { return S; } };
    };

    // ── Sparkline (0–1 values) ─────────────────────────────────
    // points [{x, y, m?}] — m is an optional second series (market-implied), drawn dashed gold.
    CH.spark = (canvas) => {
        let pts = [];
        const paint = () => {
            const W = st.w, H = st.h, c = COL();
            ctx.clearRect(0, 0, W, H);
            ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(0, H / 2 + .5); ctx.lineTo(W, H / 2 + .5); ctx.stroke(); ctx.setLineDash([]);
            if (pts.length < 2) return;
            const Y = v => (1 - v) * (H - 4) + 2;
            const mk = pts.filter(p => p.m > 0 && p.m < 1);
            if (mk.length > 1) {
                ctx.beginPath(); mk.forEach((p, i) => (i ? ctx.lineTo(p.x * W, Y(p.m)) : ctx.moveTo(p.x * W, Y(p.m))));
                ctx.strokeStyle = alpha(c.gold, .8); ctx.setLineDash([3, 3]); ctx.lineWidth = 1.3; ctx.stroke(); ctx.setLineDash([]);
            }
            const last = pts[pts.length - 1].y, col = last >= 0.5 ? c.up : c.down;
            ctx.beginPath();
            pts.forEach((p, i) => (i ? ctx.lineTo(p.x * W, Y(p.y)) : ctx.moveTo(p.x * W, Y(p.y))));
            ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.lineWidth = 1.7; ctx.stroke(); ctx.lineWidth = 1;
            ctx.lineTo(pts[pts.length - 1].x * W, H); ctx.lineTo(pts[0].x * W, H); ctx.closePath();
            const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, alpha(col, .18)); g.addColorStop(1, alpha(col, 0)); ctx.fillStyle = g; ctx.fill();
        };
        const { ctx, st } = setup(canvas, paint);
        return { set(p) { pts = p; paint(); } };
    };

    // ── Probability heatmap ────────────────────────────────────
    // P(UP) by minutes left (x, 15 → 0) and distance from the strike (y, $).
    // set({ prob(dist, minutesLeft) → p, range ($), now:{left, dist}, path:[{left, dist}] })
    CH.heat = (canvas, opts = {}) => {
        let S = null, hover = null;
        const paint = () => {
            const W = st.w, H = st.h, c = COL();
            ctx.clearRect(0, 0, W, H);
            if (!S || !(S.range > 0)) { ctx.fillStyle = c.axis; ctx.font = `12px ${FONT}`; ctx.fillText('Waiting for the model…', 12, 24); return; }
            const L = 48, B = 20, pw = W - L, ph = H - B, cols = 30, rows = 24;
            const cw = pw / cols, rh = ph / rows;
            const X = left => L + (15 - left) / 15 * pw, Y = d => ph / 2 - d / S.range * (ph / 2);
            for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
                const left = 15 - (i + 0.5) * 15 / cols, d = S.range * (1 - (j + 0.5) * 2 / rows);
                const p = S.prob(d, left);
                const t = Math.abs(p - 0.5) * 2, col = p >= 0.5 ? [52, 210, 123] : [255, 91, 91];
                ctx.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${(0.06 + t * 0.62).toFixed(3)})`;
                ctx.fillRect(L + i * cw, j * rh, Math.ceil(cw) + .5, Math.ceil(rh) + .5);
            }
            // 50% contour guide and axes.
            ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(L, Y(0) + .5); ctx.lineTo(W, Y(0) + .5); ctx.stroke(); ctx.setLineDash([]);
            ctx.font = `10.5px ${FONT}`; ctx.fillStyle = c.axis; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
            [1, 0.5, 0, -0.5, -1].forEach(f => { const d = f * S.range; ctx.fillText((d > 0 ? '+' : d < 0 ? '−' : '') + '$' + fmt(Math.abs(d), 0), L - 5, Math.min(ph - 6, Math.max(6, Y(d)))); });
            ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
            [15, 12, 9, 6, 3, 0].forEach(m => ctx.fillText(m + 'm', Math.min(W - 10, Math.max(L + 10, X(m))), H - 5));
            ctx.textAlign = 'left';
            // This window's path and where it is now.
            if (S.path && S.path.length > 1) {
                ctx.beginPath(); S.path.forEach((p, i) => { const xx = X(p.left), yy = Y(Math.max(-S.range, Math.min(S.range, p.dist))); i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy); });
                ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineWidth = 1;
            }
            if (S.now) {
                const xx = X(S.now.left), yy = Y(Math.max(-S.range, Math.min(S.range, S.now.dist)));
                ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(xx, yy, 4.5, 0, 7); ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
            }
            if (hover && hover.x > L && hover.y < ph) {
                const left = 15 - (hover.x - L) / pw * 15, d = (ph / 2 - hover.y) / (ph / 2) * S.range;
                if (opts.onHover) opts.onHover({ left, dist: d, p: S.prob(d, Math.max(0.01, left)) });
                ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.moveTo(hover.x + .5, 0); ctx.lineTo(hover.x + .5, ph); ctx.moveTo(L, hover.y + .5); ctx.lineTo(W, hover.y + .5); ctx.stroke();
            }
        };
        const { ctx, st } = setup(canvas, paint);
        canvas.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); hover = { x: e.clientX - r.left, y: e.clientY - r.top }; paint(); });
        canvas.addEventListener('pointerleave', () => { hover = null; if (opts.onHover) opts.onHover(null); paint(); });
        return { set(d) { S = d; paint(); } };
    };

    // ── Window fan: this window's path + the forecast cone to the close ──
    // set({ start, end, now (ms), path:[{t, p}], open, price, band(minutesLeft, z) → [lo, hi] })
    CH.fan = (canvas) => {
        let S = null;
        const paint = () => {
            const W = st.w, H = st.h, c = COL();
            ctx.clearRect(0, 0, W, H);
            if (!S || !S.open) { ctx.fillStyle = c.axis; ctx.font = `12px ${FONT}`; ctx.fillText('Waiting for the model…', 12, 24); return; }
            const R = 58, B = 18, pw = W - R, ph = H - B, len = S.end - S.start;
            const X = t => (t - S.start) / len * pw;
            const leftAt = t => (S.end - t) / 60000;
            const steps = 24, cone = [];
            for (let i = 0; i <= steps; i++) { const t = S.now + (S.end - S.now) * i / steps; cone.push({ t, b80: S.band(leftAt(t), 1.2816), b50: S.band(leftAt(t), 0.6745) }); }
            let lo = Math.min(S.open, ...S.path.map(p => p.p), ...cone.map(k => k.b80[0])), hi = Math.max(S.open, ...S.path.map(p => p.p), ...cone.map(k => k.b80[1]));
            const pad = (hi - lo) * 0.08 || 5; lo -= pad; hi += pad;
            const Y = p => 6 + (hi - p) / (hi - lo) * (ph - 12);
            // Grid + axis.
            ctx.font = `10.5px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
            const step = niceStep(hi - lo, 4);
            for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) { const yy = Math.round(Y(p)) + .5; ctx.strokeStyle = c.grid; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(pw, yy); ctx.stroke(); ctx.fillStyle = c.axis; ctx.fillText(fmt(p, 0), W - 4, yy); }
            ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
            [0, 5, 10, 15].forEach(m => { const xx = Math.min(pw - 12, Math.max(12, X(S.start + m * 60000))); ctx.fillText(m === 15 ? 'close' : m + 'm', xx, H - 4); });
            ctx.textAlign = 'left';
            // Settlement minute shading.
            ctx.fillStyle = 'rgba(255,189,89,.07)'; ctx.fillRect(X(S.end - 60000), 0, pw - X(S.end - 60000), ph);
            // Cone: 80% then 50%.
            const area = (k, col) => { ctx.beginPath(); cone.forEach((q, i) => (i ? ctx.lineTo(X(q.t), Y(q[k][1])) : ctx.moveTo(X(q.t), Y(q[k][1])))); for (let i = cone.length - 1; i >= 0; i--) ctx.lineTo(X(cone[i].t), Y(cone[i][k][0])); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
            const favUp = S.price >= S.open;
            area('b80', favUp ? 'rgba(52,210,123,.12)' : 'rgba(255,91,91,.12)');
            area('b50', favUp ? 'rgba(52,210,123,.2)' : 'rgba(255,91,91,.2)');
            ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(X(S.now), Y(S.price)); ctx.lineTo(pw, Y(S.price)); ctx.stroke(); ctx.setLineDash([]);
            // Strike.
            const ys = Math.round(Y(S.open)) + .5;
            ctx.strokeStyle = 'rgba(111,140,255,.9)'; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(0, ys); ctx.lineTo(pw, ys); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = '#6f8cff'; rrect(ctx, pw + 2, ys - 9, R - 4, 18, 5); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `700 10.5px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(fmt(S.open, 0), pw + R / 2, ys + .5); ctx.textAlign = 'left';
            // Path so far.
            if (S.path.length > 1) { ctx.beginPath(); S.path.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p.p)) : ctx.moveTo(X(p.t), Y(p.p)))); ctx.strokeStyle = '#f6f3ef'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineWidth = 1; }
            ctx.fillStyle = favUp ? c.up : c.down; ctx.beginPath(); ctx.arc(X(S.now), Y(S.price), 4, 0, 7); ctx.fill();
            ctx.textBaseline = 'alphabetic';
        };
        const { ctx, st } = setup(canvas, paint);
        return { set(d) { S = d; paint(); } };
    };

    // ── Bars (e.g. volatility by hour) ─────────────────────────
    // set({ values:[n], labels:[str], hi: index to highlight, fmt })
    CH.bars = (canvas) => {
        let S = null;
        const paint = () => {
            const W = st.w, H = st.h, c = COL();
            ctx.clearRect(0, 0, W, H);
            if (!S || !S.values.length) return;
            const B = 16, ph = H - B, n = S.values.length, slot = W / n, mx = Math.max(...S.values.filter(v => v > 0)) || 1;
            S.values.forEach((v, i) => {
                const h = v > 0 ? v / mx * (ph - 4) : 0, on = i === S.hi;
                ctx.fillStyle = on ? c.gold : 'rgba(111,140,255,.45)';
                rrect(ctx, i * slot + slot * 0.15, ph - h, slot * 0.7, Math.max(1, h), Math.min(3, slot * 0.2)); ctx.fill();
            });
            ctx.font = `10px ${FONT}`; ctx.fillStyle = c.axis; ctx.textAlign = 'center';
            (S.labels || []).forEach((l, i) => { if (l) ctx.fillText(l, i * slot + slot / 2, H - 3); });
            ctx.textAlign = 'left';
        };
        const { ctx, st } = setup(canvas, paint);
        return { set(d) { S = d; paint(); } };
    };
})();
