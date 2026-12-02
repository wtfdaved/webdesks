// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — media helpers: charts, QR codes, photo filters,
// auto-enhance and the background remover. All local, nothing uploaded.
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    const CHART_COLORS = ['#5b7bff', '#ff6b4a', '#ffbd59', '#4cc76a', '#cb6ce6', '#0cc0df', '#ff66c4', '#737373'];

    // Fabric group JSON: children are positioned relative to the group centre.
    const group = (x, y, w, h, objs, extra) => {
        objs.forEach(o => { if (o.left === undefined) return; o.left -= x + w / 2; o.top -= y + h / 2; });
        return Object.assign({ type: 'group', left: x, top: y, width: w, height: h, originX: 'left', originY: 'top', objects: objs, subTargetCheck: false }, extra);
    };
    const T = (text, x, y, size, color, o = {}) => ({ type: 'text', text: String(text), left: x, top: y, fontSize: size, fill: color, fontFamily: o.font || 'Inter', fontWeight: o.weight || 500, originX: o.ox || 'center', originY: o.oy || 'top', textAlign: 'center' });

    // ── Charts ──────────────────────────────────────────────────
    // data: [[label, value], ...]; box: {x, y, w, h}; opts: {colors, color, labels}
    S.chartJSON = (type, data, box, opts = {}) => {
        const { x, y, w, h } = box;
        const colors = opts.colors || CHART_COLORS;
        const ink = opts.ink || '#4b5063';
        const objs = [];
        const vals = data.map(d => +d[1] || 0), max = Math.max(1, ...vals);
        if (type === 'bar' || type === 'line') {
            const padB = Math.max(36, h * .1), padT = 34, ch = h - padB - padT, n = data.length || 1, gap = w / n;
            objs.push({ type: 'line', x1: x, y1: y + padT + ch, x2: x + w, y2: y + padT + ch, left: x, top: y + padT + ch, stroke: '#d7dbe6', strokeWidth: 2, originX: 'left', originY: 'top' });
            const pts = [];
            data.forEach((d, i) => {
                const v = vals[i], bh = ch * v / max, cx = x + gap * i + gap / 2;
                if (type === 'bar') {
                    const bw = gap * .58;
                    objs.push({ type: 'rect', left: cx - bw / 2, top: y + padT + ch - bh, width: bw, height: Math.max(1, bh), fill: opts.color || colors[i % colors.length], rx: Math.min(14, bw / 6), ry: Math.min(14, bw / 6), originX: 'left', originY: 'top' });
                } else pts.push({ x: cx, y: y + padT + ch - bh });
                objs.push(T(v, cx, y + padT + ch - bh - 30, Math.max(14, Math.min(26, gap * .18)), ink, { weight: 700 }));
                objs.push(T(d[0], cx, y + padT + ch + 10, Math.max(12, Math.min(24, gap * .16)), ink));
            });
            if (type === 'line' && pts.length) {
                objs.push({ type: 'polyline', points: pts, left: Math.min(...pts.map(p => p.x)), top: Math.min(...pts.map(p => p.y)), fill: '', stroke: opts.color || colors[0], strokeWidth: 6, strokeLineJoin: 'round', strokeLineCap: 'round', originX: 'left', originY: 'top' });
                pts.forEach(p => objs.push({ type: 'circle', left: p.x - 9, top: p.y - 9, radius: 9, fill: '#fff', stroke: opts.color || colors[0], strokeWidth: 5, originX: 'left', originY: 'top' }));
            }
        } else if (type === 'pie' || type === 'donut') {
            const total = vals.reduce((a, b) => a + b, 0) || 1;
            const r = Math.min(h, w * .55) / 2 - 4, cx = x + r + 4, cy = y + h / 2;
            let a0 = -Math.PI / 2;
            data.forEach((d, i) => {
                const a1 = a0 + vals[i] / total * Math.PI * 2;
                const large = a1 - a0 > Math.PI ? 1 : 0;
                const gx = x + w / 2, gy = y + h / 2;
                const p = (a, rr) => `${(cx - gx + Math.cos(a) * rr).toFixed(2)} ${(cy - gy + Math.sin(a) * rr).toFixed(2)}`;
                const path = vals.length === 1 || vals[i] === total
                    ? `M ${p(0, r)} A ${r} ${r} 0 1 1 ${p(Math.PI, r)} A ${r} ${r} 0 1 1 ${p(0, r)} Z`
                    : `M ${cx - gx} ${cy - gy} L ${p(a0, r)} A ${r} ${r} 0 ${large} 1 ${p(a1, r)} Z`;
                if (vals[i] > 0) objs.push({ type: 'path', path, fill: colors[i % colors.length], stroke: '#ffffff', strokeWidth: 3 });
                a0 = a1;
            });
            if (type === 'donut') objs.push({ type: 'circle', left: cx - r * .58, top: cy - r * .58, radius: r * .58, fill: opts.hole || '#ffffff', originX: 'left', originY: 'top' });
            const lx = cx + r + 40, fs = Math.max(14, Math.min(30, h / (data.length * 2.4)));
            data.forEach((d, i) => {
                const ly = cy - (data.length * fs * 1.7) / 2 + i * fs * 1.7;
                objs.push({ type: 'rect', left: lx, top: ly + fs * .15, width: fs * .8, height: fs * .8, rx: 4, ry: 4, fill: colors[i % colors.length], originX: 'left', originY: 'top' });
                objs.push(T(`${d[0]}  ${Math.round(vals[i] / total * 100)}%`, lx + fs * 1.3, ly, fs, ink, { ox: 'left' }));
            });
        } else if (type === 'progress') {
            const v = S.clamp(vals[0] || 0, 0, 100), r = Math.min(w, h) / 2 - 16, cx = x + w / 2, cy = y + h / 2;
            objs.push({ type: 'circle', left: cx - r - 14, top: cy - r - 14, radius: r, fill: '', stroke: '#e3e6ee', strokeWidth: 28, originX: 'left', originY: 'top' });
            const a1 = -Math.PI / 2 + v / 100 * Math.PI * 2, large = v > 50 ? 1 : 0;
            const rx = cx - x - w / 2, ry = cy - y - h / 2;
            if (v > 0) objs.push({ type: 'path', path: v >= 100 ? `M ${rx} ${ry - r} A ${r} ${r} 0 1 1 ${rx - .01} ${ry - r}` : `M ${rx} ${ry - r} A ${r} ${r} 0 ${large} 1 ${rx + Math.cos(a1) * r} ${ry + Math.sin(a1) * r}`, fill: '', stroke: opts.color || colors[0], strokeWidth: 28, strokeLineCap: 'round' });
            objs.push(T(Math.round(v) + '%', cx, cy - r * .28, r * .5, ink, { weight: 800 }));
            if (data[0] && data[0][0]) objs.push(T(data[0][0], cx, cy + r * .3, Math.max(14, r * .14), ink));
        }
        return group(x, y, w, h, objs, { wdChart: { type, data, colors: opts.colors || null, color: opts.color || null, ink }, wdName: 'Chart' });
    };

    // ── QR code (one vector path) ──────────────────────────────
    S.qrPath = (text) => {
        const qr = window.qrcode(0, 'M');
        qr.addData(text, 'Byte'); qr.make();
        const n = qr.getModuleCount();
        let d = '';
        for (let r = 0; r < n; r++) {
            let c = 0;
            while (c < n) {
                if (!qr.isDark(r, c)) { c++; continue; }
                let e = c; while (e < n && qr.isDark(r, e)) e++;
                d += `M${c} ${r}h${e - c}v1h${c - e}z`;
                c = e;
            }
        }
        return { d, n };
    };
    S.qrJSON = (text, x, y, size, color = '#000000', bgc = '#ffffff') => {
        const { d, n } = S.qrPath(text);
        const pad = 2, k = size / (n + pad * 2);
        return {
            type: 'group', left: x, top: y, width: size, height: size, originX: 'left', originY: 'top', wdQR: { text, color, bg: bgc }, wdName: 'QR code',
            objects: [
                { type: 'rect', left: -size / 2, top: -size / 2, width: size, height: size, fill: bgc, originX: 'left', originY: 'top', strokeWidth: 0 },
                { type: 'path', path: d, fill: color, left: -size / 2 + pad * k, top: -size / 2 + pad * k, scaleX: k, scaleY: k, originX: 'left', originY: 'top', strokeWidth: 0 }
            ]
        };
    };

    // ── Photo filters & adjustments ────────────────────────────
    const F = () => fabric.Image.filters;
    S.FILTER_PRESETS = [
        ['none', 'Original'], ['vivid', 'Vivid'], ['warm', 'Warm'], ['cool', 'Cool'], ['fade', 'Fade'], ['drama', 'Drama'],
        ['mono', 'Mono'], ['noir', 'Noir'], ['vintage', 'Vintage'], ['retro', 'Retro'], ['polaroid', 'Polaroid'], ['techni', 'Techni'],
        ['sepia', 'Sepia'], ['brownie', 'Brownie'], ['invert', 'Invert']
    ];
    S.ADJUST = [
        ['brightness', 'Brightness', -100, 100], ['contrast', 'Contrast', -100, 100], ['saturation', 'Saturation', -100, 100],
        ['vibrance', 'Vibrance', -100, 100], ['temperature', 'Warmth', -100, 100], ['tint', 'Tint', -100, 100], ['hue', 'Hue', -180, 180],
        ['blur', 'Blur', 0, 100], ['sharpen', 'Sharpen', 0, 100], ['noise', 'Grain', 0, 100], ['pixelate', 'Pixelate', 0, 40], ['vignette', 'Vignette', 0, 100]
    ];
    const presetFilters = (p, f) => ({
        vivid: [new f.Saturation({ saturation: .35 }), new f.Contrast({ contrast: .1 })],
        warm: [warmth(40)], cool: [warmth(-40)],
        fade: [new f.Contrast({ contrast: -.22 }), new f.Brightness({ brightness: .06 }), new f.Saturation({ saturation: -.25 })],
        drama: [new f.Contrast({ contrast: .35 }), new f.Saturation({ saturation: -.2 }), new f.Brightness({ brightness: -.04 })],
        mono: [new f.Grayscale(), new f.Contrast({ contrast: .12 })], noir: [new f.Grayscale(), new f.Contrast({ contrast: .45 })],
        vintage: [new f.Vintage()], retro: [new f.Kodachrome()], polaroid: [new f.Polaroid()], techni: [new f.Technicolor()],
        sepia: [new f.Sepia()], brownie: [new f.Brownie()], invert: [new f.Invert()]
    }[p] || []);
    function warmth(v, tint = 0) {
        const k = v / 100 * .18, t = tint / 100 * .14;
        return new (F().ColorMatrix)({ matrix: [1 + k, 0, 0, 0, 0, 0, 1 + t, 0, 0, 0, 0, 0, 1 - k, 0, 0, 0, 0, 0, 1, 0] });
    }
    S.applyAdjust = (img) => {
        const f = F(), a = img.wdAdjust || {}, list = [];
        list.push(...presetFilters(a.preset, f));
        if (a.brightness) list.push(new f.Brightness({ brightness: a.brightness / 100 * .5 }));
        if (a.contrast) list.push(new f.Contrast({ contrast: a.contrast / 100 * .6 }));
        if (a.saturation) list.push(new f.Saturation({ saturation: a.saturation / 100 }));
        if (a.vibrance) list.push(new f.Vibrance({ vibrance: a.vibrance / 100 }));
        if (a.temperature || a.tint) list.push(warmth(a.temperature || 0, a.tint || 0));
        if (a.hue) list.push(new f.HueRotation({ rotation: a.hue / 180 }));
        if (a.sharpen) { const s = a.sharpen / 100; list.push(new f.Convolute({ matrix: [0, -s, 0, -s, 1 + 4 * s, -s, 0, -s, 0] })); }
        if (a.blur) list.push(new f.Blur({ blur: a.blur / 100 * .6 }));
        if (a.noise) list.push(new f.Noise({ noise: a.noise * 3 }));
        if (a.pixelate) list.push(new f.Pixelate({ blocksize: Math.max(2, Math.round(a.pixelate)) }));
        img.filters = list;
        img.applyFilters();
        // Vignette is drawn as an overlay in the editor's render hook.
    };
    // Draw vignette for images that have one (called from a patched _render).
    S.installVignette = () => {
        if (fabric.Image.prototype._wdVig) return;
        fabric.Image.prototype._wdVig = true;
        const orig = fabric.Image.prototype._render;
        fabric.Image.prototype._render = function (ctx) {
            orig.call(this, ctx);
            const v = this.wdAdjust && this.wdAdjust.vignette;
            if (!v) return;
            const w = this.width, h = this.height, r = Math.hypot(w, h) / 2;
            const g = ctx.createRadialGradient(0, 0, r * (1 - v / 100 * .65) * .6, 0, 0, r);
            g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${.85 * v / 100})`);
            ctx.save(); ctx.fillStyle = g; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore();
        };
        ['wdAdjust', 'wdRole', 'wdShape', 'wdName', 'wdAnim', 'wdChart', 'wdQR', 'wdLink', 'wdLocked', 'wdOrigSrc', 'wdIcon', 'wdShapeKind'].forEach(k => {
            if (!fabric.Object.prototype.stateProperties.includes(k)) fabric.Object.prototype.stateProperties.push(k);
        });
    };

    // Image pixels from a fabric image's *original* element.
    const pixels = (el, max = 1800) => {
        const w0 = el.naturalWidth || el.width, h0 = el.naturalHeight || el.height, k = Math.min(1, max / Math.max(w0, h0));
        const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
        const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(el, 0, 0, c.width, c.height);
        return { c, ctx, data: ctx.getImageData(0, 0, c.width, c.height) };
    };

    // Auto-enhance: nudge exposure, contrast and colour from the histogram.
    S.autoEnhance = (el) => {
        const { data } = pixels(el, 400), d = data.data;
        let sum = 0, min = 255, max = 0, sat = 0, n = 0;
        for (let i = 0; i < d.length; i += 16) {
            const r = d[i], g = d[i + 1], b = d[i + 2], l = .299 * r + .587 * g + .114 * b;
            sum += l; min = Math.min(min, l); max = Math.max(max, l); sat += Math.max(r, g, b) - Math.min(r, g, b); n++;
        }
        const mean = sum / n / 255, range = (max - min) / 255, s = sat / n / 255;
        return {
            brightness: Math.round(S.clamp((.5 - mean) * 90, -30, 30)),
            contrast: Math.round(S.clamp((.85 - range) * 60, 0, 30)),
            saturation: Math.round(S.clamp((.32 - s) * 90, -10, 30)),
            vibrance: 12, sharpen: 12
        };
    };

    // ── Background remover ──────────────────────────────────────
    // Finds the background colours along the edges, flood-fills them from the
    // border with a soft edge, then cleans up. Best on product shots,
    // portraits on plain walls, logos and screenshots.
    S.removeBackground = async (el, tolerance = 32, opts = {}) => {
        const { c, ctx, data } = pixels(el, 2000), d = data.data, W = c.width, H = c.height;
        // Seed colours: cluster the border pixels into up to 4 buckets.
        const buckets = new Map();
        const addB = (x, y) => { const i = (y * W + x) * 4; if (d[i + 3] < 10) return; const k = (d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4); const b = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0 }; b.n++; b.r += d[i]; b.g += d[i + 1]; b.b += d[i + 2]; buckets.set(k, b); };
        for (let x = 0; x < W; x += 2) { addB(x, 0); addB(x, H - 1); addB(x, 1); addB(x, H - 2); }
        for (let y = 0; y < H; y += 2) { addB(0, y); addB(W - 1, y); addB(1, y); addB(W - 2, y); }
        const total = Array.from(buckets.values()).reduce((a, b) => a + b.n, 0) || 1;
        const seeds = Array.from(buckets.values()).sort((a, b) => b.n - a.n).filter(b => b.n / total > .04).slice(0, 5).map(b => [b.r / b.n, b.g / b.n, b.b / b.n]);
        if (!seeds.length) return null;
        const tol = tolerance * 2.2, soft = tol * .45;
        const dist = i => { let m = 1e9; for (const s of seeds) { const dr = d[i] - s[0], dg = d[i + 1] - s[1], db = d[i + 2] - s[2]; const v = Math.sqrt(dr * dr * .3 + dg * dg * .59 + db * db * .11) * 1.7; if (v < m) m = v; } return m; };
        const alpha = new Float32Array(W * H).fill(1);
        const seen = new Uint8Array(W * H);
        const stack = [];
        const push = (x, y) => { const p = y * W + x; if (!seen[p]) { seen[p] = 1; stack.push(p); } };
        for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); }
        for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
        while (stack.length) {
            const p = stack.pop(), i = p * 4;
            if (d[i + 3] < 10) { alpha[p] = 0; } else {
                const v = dist(i);
                if (v > tol + soft) continue;
                alpha[p] = v <= tol ? 0 : (v - tol) / soft;
                if (v > tol) continue; // soft edge: stop spreading
            }
            const x = p % W, y = (p / W) | 0;
            if (x > 0) push(x - 1, y); if (x < W - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < H - 1) push(x, y + 1);
        }
        // Remove small leftover islands of background colour fully enclosed? Keep it simple: 1px alpha blur.
        const out = new Float32Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            let s = 0, n = 0;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { s += alpha[yy * W + xx]; n++; } }
            out[y * W + x] = alpha[y * W + x] === 1 && s / n > .99 ? 1 : Math.min(alpha[y * W + x], s / n + .15);
        }
        let kept = 0;
        for (let p = 0; p < W * H; p++) { d[p * 4 + 3] = Math.round(d[p * 4 + 3] * S.clamp(out[p], 0, 1)); if (d[p * 4 + 3] > 20) kept++; }
        if (kept < W * H * .01) return null;
        ctx.putImageData(data, 0, 0);
        // Trim transparent margins so the cut-out is easy to place.
        return opts.noTrim ? c.toDataURL('image/png') : trim(c);
    };
    function trim(c) {
        const ctx = c.getContext('2d'), { width: W, height: H } = c, d = ctx.getImageData(0, 0, W, H).data;
        let x0 = W, y0 = H, x1 = 0, y1 = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 <= x0 || y1 <= y0) return c.toDataURL('image/png');
        const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
        o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
        return o.toDataURL('image/png');
    }

    // Bake an image's crop + filters into a new data URL (used by "Flatten").
    S.CHART_COLORS = CHART_COLORS;
})();
