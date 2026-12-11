// ═══════════════════════════════════════════════════════════════
// LIFE VIZ — tiny SVG chart kit for Money, Groceries and Self Care
//
// No library: every chart is a string of SVG/HTML built from plain
// numbers, so it renders instantly, works offline and needs no CSP
// change. Every mark carries a `data-tip` that one shared tooltip
// reads on hover / focus / tap. Colours are CSS custom properties with
// separate light and dark steps (a validated 8-hue categorical order,
// a one-hue blue sequential ramp and reserved good/bad status inks).
//
//   WDViz.donut(items, {center, sub})        part-to-whole
//   WDViz.bars(labels, series, {stacked})    magnitude over categories / months
//   WDViz.line(labels, series, {area})       change over time (crosshair hover)
//   WDViz.hbars(items)                       ranked list (top merchants…)
//   WDViz.heat(days, {weeks})                calendar heatmap (one hue)
//   WDViz.flow(sources, targets)             income → spending flow (sankey-lite)
//   WDViz.ring(pct, {label})                 single progress ring
//   WDViz.spark(values)                      inline sparkline
//   WDViz.table(head, rows)                  accessible table view
// ═══════════════════════════════════════════════════════════════
(() => {
    const css = `
    :root,.vz{--vz-s1:#257de0;--vz-s2:#f47230;--vz-s3:#00b894;--vz-s4:#f2a600;--vz-s5:#ee7fac;--vz-s6:#008a17;--vz-s7:#6a4ce2;--vz-s8:#ec4647;--vz-other:#9a9a9a;
        --vz-grid:rgba(100,116,139,.18);--vz-axis:#64748b;--vz-text:#1e293b;--vz-muted:#64748b;--vz-surface:#ffffff;
        --vz-good:#008a17;--vz-bad:#d9363e;--vz-warn:#d28e05;
        --vz-q0:#eef2f7;--vz-q1:#cce3fd;--vz-q2:#84b9f3;--vz-q3:#338ced;--vz-q4:#2370cd;--vz-q5:#0e3d7e;
}
    .vz{font-variant-numeric:tabular-nums;color:var(--vz-text);position:relative}
    .dark,.dark .vz{--vz-s1:#338ced;--vz-s2:#e76624;--vz-s3:#00a888;--vz-s4:#d28e05;--vz-s5:#e24d8b;--vz-s6:#0aac23;--vz-s7:#9887ef;--vz-s8:#eb6263;--vz-other:#7a7a7a;
        --vz-grid:rgba(148,163,184,.16);--vz-axis:#94a3b8;--vz-text:#e2e8f0;--vz-muted:#94a3b8;--vz-surface:#0f172a;
        --vz-good:#0aac23;--vz-bad:#eb6263;--vz-warn:#f2a600;
        --vz-q0:#1e293b;--vz-q1:#0e3d7e;--vz-q2:#1757ac;--vz-q3:#2370cd;--vz-q4:#519ced;--vz-q5:#9dc8f7}
    .vz svg{display:block;width:100%;height:auto;overflow:visible}
    .vz text{fill:var(--vz-muted);font-size:10px;font-family:inherit}
    .vz .vz-val{fill:var(--vz-text);font-weight:700}
    .vz [data-tip]{cursor:default;outline:none}
    .vz [data-tip]:focus-visible{outline:2px solid #6366f1;outline-offset:1px}
    .vz .vz-col .vz-guide{opacity:0;transition:opacity .12s}
    .vz .vz-col:hover .vz-guide,.vz .vz-col:focus .vz-guide{opacity:1}
    .vz .vz-mark{transition:opacity .15s}
    .vz:hover .vz-mark{opacity:.55}.vz .vz-mark:hover,.vz .vz-mark:focus{opacity:1}
    .vz-legend{display:flex;flex-wrap:wrap;gap:.35rem .9rem;font-size:11px;color:var(--vz-muted);margin-top:.5rem}
    .vz-legend span{display:inline-flex;align-items:center;gap:.35rem}
    .vz-legend i{width:.65rem;height:.65rem;border-radius:3px;display:inline-block}
    .vz-legend b{color:var(--vz-text);font-weight:700}
    #vz-tip{position:fixed;z-index:9999;pointer-events:none;background:rgba(15,23,42,.94);color:#f8fafc;font-size:12px;line-height:1.35;padding:.45rem .6rem;border-radius:.6rem;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:240px;opacity:0;transform:translateY(4px);transition:opacity .1s,transform .1s;white-space:pre-line}
    #vz-tip.on{opacity:1;transform:none}
    .vz-table{width:100%;font-size:12px;border-collapse:collapse}
    .vz-table th{text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--vz-muted);padding:.35rem .25rem;border-bottom:1px solid var(--vz-grid)}
    .vz-table td{padding:.35rem .25rem;border-bottom:1px solid var(--vz-grid)}
    .vz-table td.n,.vz-table th.n{text-align:right}
    .vz-empty{font-size:12px;color:var(--vz-muted);padding:1.5rem 0;text-align:center}
    @media (forced-colors:active){.vz .vz-mark{stroke:CanvasText;stroke-width:1}}
    `;
    if (!document.getElementById('vz-style')) {
        const s = document.createElement('style'); s.id = 'vz-style'; s.textContent = css; document.head.appendChild(s);
    }

    const SERIES = ['var(--vz-s1)', 'var(--vz-s2)', 'var(--vz-s3)', 'var(--vz-s4)', 'var(--vz-s5)', 'var(--vz-s6)', 'var(--vz-s7)', 'var(--vz-s8)'];
    const color = i => i < 0 ? 'var(--vz-other)' : SERIES[i % SERIES.length];
    const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let sym = '$';
    let fmt = n => (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 });
    const short = n => {
        const a = Math.abs(n);
        if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
        if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
        return String(Math.round(n));
    };
    // "Nice" axis maximum and ticks.
    const nice = max => {
        if (max <= 0) return { max: 1, step: 1 };
        const p = Math.pow(10, Math.floor(Math.log10(max)));
        const f = max / p;
        const step = (f <= 1.5 ? 0.25 : f <= 3 ? 0.5 : f <= 6 ? 1 : 2) * p;
        return { max: Math.ceil(max / step) * step, step };
    };
    // Rounded-top rect anchored to the baseline (4px data end).
    const barPath = (x, y, w, h, r = 4) => {
        if (h <= 0) return '';
        r = Math.min(r, w / 2, h);
        return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    };
    const legend = items => `<div class="vz-legend">${items.map(it => `<span><i style="background:${it.color}"></i>${e(it.label)}${it.value != null ? ` <b>${e(it.value)}</b>` : ''}</span>`).join('')}</div>`;

    // ── Tooltip (one for the page) ───────────────────────────────────
    let tip;
    const showTip = (el, x, y) => {
        if (!tip) { tip = document.createElement('div'); tip.id = 'vz-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
        tip.textContent = el.getAttribute('data-tip');
        tip.classList.add('on');
        const r = tip.getBoundingClientRect();
        let left = x + 14, top = y - r.height - 10;
        if (left + r.width > innerWidth - 8) left = x - r.width - 14;
        if (top < 8) top = y + 16;
        tip.style.left = Math.max(8, left) + 'px';
        tip.style.top = top + 'px';
    };
    const hideTip = () => tip && tip.classList.remove('on');
    document.addEventListener('pointermove', ev => {
        const el = ev.target.closest && ev.target.closest('.vz [data-tip], [data-vz-tip]');
        if (el) showTip(el, ev.clientX, ev.clientY); else hideTip();
    }, { passive: true });
    document.addEventListener('focusin', ev => {
        const el = ev.target.closest && ev.target.closest('.vz [data-tip]');
        if (!el) return hideTip();
        const r = el.getBoundingClientRect();
        showTip(el, r.left + r.width / 2, r.top);
    });
    document.addEventListener('scroll', hideTip, { passive: true, capture: true });

    const api = {
        color, SERIES, legend,
        setFormat(f) { fmt = f; },
        setSymbol(s) { sym = s || '$'; },
        get fmt() { return fmt; },

        // Part-to-whole. items: [{label, value, color?}] — >7 folds into "Other".
        donut(items, opts = {}) {
            let list = items.filter(i => i.value > 0).sort((a, b) => b.value - a.value);
            if (list.length > 7) {
                const rest = list.slice(6).reduce((s, i) => s + i.value, 0);
                list = list.slice(0, 6).concat([{ label: 'Other', value: rest, color: 'var(--vz-other)' }]);
            }
            const total = list.reduce((s, i) => s + i.value, 0);
            if (!total) return `<div class="vz"><div class="vz-empty">${e(opts.empty || 'Nothing to show yet')}</div></div>`;
            const R = 70, r = 48, C = 90;
            let a0 = -Math.PI / 2;
            const gap = list.length > 1 ? 0.025 : 0;
            const arcs = list.map((it, i) => {
                const frac = it.value / total;
                const a1 = a0 + frac * Math.PI * 2;
                const s = a0 + gap / 2, en = Math.max(s + 0.001, a1 - gap / 2);
                const large = en - s > Math.PI ? 1 : 0;
                const p = (rad, ang) => `${C + rad * Math.cos(ang)},${C + rad * Math.sin(ang)}`;
                const d = frac >= 0.9999
                    ? `M${C},${C - R}A${R},${R} 0 1 1 ${C - 0.01},${C - R}L${C - 0.01},${C - r}A${r},${r} 0 1 0 ${C},${C - r}Z`
                    : `M${p(R, s)}A${R},${R} 0 ${large} 1 ${p(R, en)}L${p(r, en)}A${r},${r} 0 ${large} 0 ${p(r, s)}Z`;
                a0 = a1;
                const col = it.color || color(i);
                it._c = col;
                return `<path class="vz-mark" tabindex="0" d="${d}" fill="${col}" data-tip="${e(it.label)}\n${fmt(it.value)} · ${Math.round(frac * 100)}%"></path>`;
            }).join('');
            return `<div class="vz"><div style="display:flex;flex-wrap:wrap;gap:1rem;align-items:center">
                <svg viewBox="0 0 180 180" style="width:150px;flex:0 0 150px" role="img" aria-label="${e(opts.title || 'Breakdown')}: ${list.map(i => `${i.label} ${fmt(i.value)}`).join(', ')}">${arcs}
                    <text x="90" y="${opts.sub ? 88 : 95}" text-anchor="middle" class="vz-val" style="font-size:17px">${e(opts.center ?? fmt(total))}</text>
                    ${opts.sub ? `<text x="90" y="106" text-anchor="middle">${e(opts.sub)}</text>` : ''}
                </svg>
                <div class="space-y-1.5" style="flex:1 1 170px;min-width:0">${list.map(it => `<div class="flex items-center gap-2 text-xs"><i style="width:.65rem;height:.65rem;border-radius:3px;background:${it._c}" class="shrink-0"></i><span class="flex-1 truncate">${e(it.label)}</span><b class="tabular-nums">${fmt(it.value)}</b><span class="w-9 text-right" style="color:var(--vz-muted)">${Math.round(it.value / total * 100)}%</span></div>`).join('')}</div>
            </div></div>`;
        },

        // Vertical bars. series: [{name, values[], color?}]. Grouped by default, stacked with opts.stacked.
        bars(labels, series, opts = {}) {
            const W = 600, H = opts.height || 200, L = 40, B = 22, T = 10;
            const n = labels.length;
            if (!n) return `<div class="vz"><div class="vz-empty">Nothing to show yet</div></div>`;
            const totals = labels.map((_, i) => opts.stacked ? series.reduce((s, se) => s + Math.max(0, se.values[i] || 0), 0) : Math.max(...series.map(se => se.values[i] || 0)));
            const { max, step } = nice(Math.max(opts.min || 0, ...totals, opts.target || 0));
            const y = v => T + (H - T - B) * (1 - v / max);
            const bw = (W - L) / n;
            const groupW = Math.min(bw * 0.72, opts.stacked ? 34 : 22 * series.length + 2 * (series.length - 1));
            const each = opts.stacked ? groupW : (groupW - 2 * (series.length - 1)) / series.length;
            let grid = '';
            for (let v = 0; v <= max + 1e-9; v += step) grid += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--vz-grid)"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${opts.money === false ? short(v) : sym + short(v)}</text>`;
            let marks = '';
            labels.forEach((lab, i) => {
                const x0 = L + bw * i + (bw - groupW) / 2;
                let acc = 0;
                series.forEach((se, k) => {
                    const v = Math.max(0, se.values[i] || 0);
                    if (!v) return;
                    const col = se.color || color(k);
                    const tipTxt = `${lab}\n${se.name}: ${opts.money === false ? v.toLocaleString() + (opts.unit || '') : fmt(v)}`;
                    if (opts.stacked) {
                        const top = y(acc + v), h = y(acc) - top - (acc ? 2 : 0);
                        const isTop = k === series.length - 1 || series.slice(k + 1).every(s2 => !(s2.values[i] > 0));
                        marks += isTop ? `<path class="vz-mark" tabindex="0" d="${barPath(x0, top, each, h)}" fill="${col}" data-tip="${e(tipTxt)}"/>` : `<rect class="vz-mark" tabindex="0" x="${x0}" y="${top}" width="${each}" height="${Math.max(0, h)}" fill="${col}" data-tip="${e(tipTxt)}"/>`;
                        acc += v;
                    } else {
                        const x = x0 + k * (each + 2);
                        marks += `<path class="vz-mark" tabindex="0" d="${barPath(x, y(v), each, y(0) - y(v))}" fill="${col}" data-tip="${e(tipTxt)}"/>`;
                    }
                });
                const every = Math.ceil(n / 12);
                if (i % every === 0 || i === n - 1) marks += `<text x="${L + bw * i + bw / 2}" y="${H - 6}" text-anchor="middle">${e(lab)}</text>`;
            });
            const target = opts.target ? `<line x1="${L}" x2="${W}" y1="${y(opts.target)}" y2="${y(opts.target)}" stroke="var(--vz-text)" stroke-dasharray="4 4" stroke-width="1.5"/><text x="${W}" y="${y(opts.target) - 4}" text-anchor="end" class="vz-val">${e(opts.targetLabel || 'Target')}</text>` : '';
            return `<div class="vz"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${e(opts.title || 'Bar chart')}">${grid}<line x1="${L}" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--vz-axis)"/>${marks}${target}</svg>${series.length > 1 ? legend(series.map((s, k) => ({ label: s.name, color: s.color || color(k) }))) : ''}</div>`;
        },

        // Lines over time. series: [{name, values[], color?, dashed?}]. Crosshair per column.
        line(labels, series, opts = {}) {
            const W = 600, H = opts.height || 200, L = 44, B = 22, T = 12, R = opts.endLabels ? 70 : 8;
            const n = labels.length;
            if (n < 2) return `<div class="vz"><div class="vz-empty">${e(opts.empty || 'Add a little more history to see the trend')}</div></div>`;
            const all = series.flatMap(s => s.values.filter(v => v != null));
            let lo = Math.min(0, ...all), hi = Math.max(...all, 0, opts.target || 0);
            if (opts.fit && all.length) { lo = Math.min(...all, opts.target ?? Infinity); hi = Math.max(...all, opts.target ?? -Infinity); const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad; }
            const span = nice(hi - lo);
            if (!opts.fit) hi = lo + span.max;
            const y = v => T + (H - T - B) * (1 - (v - lo) / ((hi - lo) || 1));
            const x = i => L + (W - L - R) * (i / (n - 1));
            let grid = '';
            const ticks = 4;
            for (let k = 0; k <= ticks; k++) {
                const v = lo + (hi - lo) * k / ticks;
                grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--vz-grid)"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${opts.money === false ? short(v) + (opts.unit || '') : (v < 0 ? '-' + sym : sym) + short(Math.abs(v))}</text>`;
            }
            if (lo < 0) grid += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--vz-axis)"/>`;
            let paths = '';
            series.forEach((s, k) => {
                const col = s.color || color(k);
                const pts = s.values.map((v, i) => v == null ? null : [x(i), y(v)]);
                let d = '', started = false;
                pts.forEach(p => { if (!p) { started = false; return; } d += (started ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1); started = true; });
                if (opts.area && k === 0) {
                    const valid = pts.filter(Boolean);
                    if (valid.length > 1) paths += `<path d="${d}L${valid[valid.length - 1][0]},${y(Math.max(lo, 0))}L${valid[0][0]},${y(Math.max(lo, 0))}Z" fill="${col}" opacity=".12"/>`;
                }
                paths += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${s.dashed ? 'stroke-dasharray="5 5"' : ''}/>`;
                const last = [...pts].reverse().find(Boolean);
                if (last) {
                    paths += `<circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${col}" stroke="var(--vz-surface)" stroke-width="2"/>`;
                    if (opts.endLabels) paths += `<text x="${last[0] + 8}" y="${last[1] + 3}" class="vz-val">${e(s.name)}</text>`;
                }
            });
            let cols = '';
            const cw = (W - L - R) / (n - 1);
            labels.forEach((lab, i) => {
                const lines = series.map(s => s.values[i] == null ? null : `${s.name}: ${opts.money === false ? Number(s.values[i]).toLocaleString() + (opts.unit || '') : fmt(s.values[i])}`).filter(Boolean);
                if (!lines.length) return;
                cols += `<g class="vz-col" tabindex="0" data-tip="${e(lab + '\n' + lines.join('\n'))}"><rect x="${x(i) - cw / 2}" y="${T}" width="${cw}" height="${H - T - B}" fill="transparent"/><line class="vz-guide" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}" stroke="var(--vz-axis)" stroke-dasharray="3 3"/>${series.map((s, k) => s.values[i] == null ? '' : `<circle class="vz-guide" cx="${x(i)}" cy="${y(s.values[i])}" r="4" fill="${s.color || color(k)}" stroke="var(--vz-surface)" stroke-width="2"/>`).join('')}</g>`;
            });
            const every = Math.ceil(n / 8);
            const xl = labels.map((lab, i) => ((i % every === 0 && (n - 1 - i >= every * 0.6 || i === 0)) || i === n - 1) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${e(lab)}</text>` : '').join('');
            const leg = series.length > 1 && !opts.endLabels ? legend(series.map((s, k) => ({ label: s.name, color: s.color || color(k) }))) : '';
            const tgt = opts.target && opts.target <= hi && opts.target >= lo ? `<line x1="${L}" x2="${W - R}" y1="${y(opts.target)}" y2="${y(opts.target)}" stroke="var(--vz-text)" stroke-dasharray="4 4" stroke-width="1.5" opacity=".6"/><text x="${W - R}" y="${y(opts.target) + (y(opts.target) > H - B - 14 ? -4 : 12)}" text-anchor="end" class="vz-val">${e(opts.targetLabel || 'Budget')}</text>` : '';
            return `<div class="vz"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${e(opts.title || 'Trend')}">${grid}${tgt}${paths}${cols}${xl}</svg>${leg}</div>`;
        },

        // Ranked horizontal bars. items: [{label, value, sub?}]
        hbars(items, opts = {}) {
            const list = items.filter(i => i.value > 0).slice(0, opts.max || 8);
            if (!list.length) return `<div class="vz"><div class="vz-empty">${e(opts.empty || 'Nothing to show yet')}</div></div>`;
            const top = Math.max(...list.map(i => i.value));
            return `<div class="vz space-y-2">${list.map(it => `
                <div class="vz-mark" tabindex="0" data-tip="${e(it.label)}\n${opts.money === false ? it.value.toLocaleString() + (opts.unit || '') : fmt(it.value)}${it.sub ? '\n' + e(it.sub) : ''}">
                    <div class="flex justify-between text-xs mb-0.5"><span class="truncate pr-2">${e(it.label)}</span><b class="tabular-nums">${opts.money === false ? it.value.toLocaleString() + (opts.unit || '') : fmt(it.value)}</b></div>
                    <div style="height:8px;border-radius:4px;background:var(--vz-grid);overflow:hidden"><div style="height:100%;width:${(it.value / top * 100).toFixed(1)}%;background:${it.color || opts.color || 'var(--vz-s1)'};border-radius:0 4px 4px 0"></div></div>
                </div>`).join('')}</div>`;
        },

        // Calendar heatmap. days: {YYYY-MM-DD: value}. Weeks run left→right, Sun..Sat top→bottom.
        heat(days, opts = {}) {
            const weeks = opts.weeks || 13;
            const end = new Date(); end.setHours(0, 0, 0, 0);
            const start = new Date(end); start.setDate(start.getDate() - end.getDay() - (weeks - 1) * 7);
            const vals = Object.values(days).filter(v => v > 0).sort((a, b) => a - b);
            const q = p => vals.length ? vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] : 0;
            const cuts = opts.levels || [q(0.25), q(0.5), q(0.75), q(0.95)];
            const lvl = v => !v ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : v <= cuts[3] ? 4 : 5;
            const S = 13, G = 3, L = 22, T = 14;
            let cells = '', months = '';
            const pad = n => String(n).padStart(2, '0');
            let lastM = -1;
            for (let w = 0; w < weeks; w++) {
                for (let d = 0; d < 7; d++) {
                    const dt = new Date(start); dt.setDate(start.getDate() + w * 7 + d);
                    if (dt > end) continue;
                    const k = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
                    const v = days[k] || 0;
                    const label = dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
                    cells += `<rect class="vz-mark" tabindex="0" x="${L + w * (S + G)}" y="${T + d * (S + G)}" width="${S}" height="${S}" rx="3" fill="var(--vz-q${lvl(v)})" data-tip="${e(label)}\n${opts.fmt ? opts.fmt(v) : v ? fmt(v) : 'Nothing'}"/>`;
                    if (d === 0 && dt.getMonth() !== lastM) { lastM = dt.getMonth(); months += `<text x="${L + w * (S + G)}" y="10">${dt.toLocaleDateString(undefined, { month: 'short' })}</text>`; }
                }
            }
            const dl = ['', 'M', '', 'W', '', 'F', ''].map((t, d) => t ? `<text x="0" y="${T + d * (S + G) + 10}">${t}</text>` : '').join('');
            const W = L + weeks * (S + G), H = T + 7 * (S + G);
            const scale = `<div class="vz-legend" style="align-items:center">${opts.lowLabel || 'Less'} ${[0, 1, 2, 3, 4, 5].map(i => `<i style="background:var(--vz-q${i})"></i>`).join('')} ${opts.highLabel || 'More'}</div>`;
            return `<div class="vz"><svg viewBox="0 0 ${W} ${H}" style="max-width:${W * 1.6}px" role="img" aria-label="${e(opts.title || 'Calendar heatmap')}">${months}${dl}${cells}</svg>${scale}</div>`;
        },

        // Two-column flow: sources (income) on the left, targets (spending + saved) on the right.
        flow(sources, targets, opts = {}) {
            const S = sources.filter(s => s.value > 0), Tg = targets.filter(t => t.value > 0).sort((a, b) => b.value - a.value).slice(0, 8);
            const totS = S.reduce((a, b) => a + b.value, 0), totT = Tg.reduce((a, b) => a + b.value, 0);
            if (!totS || !totT) return `<div class="vz"><div class="vz-empty">${e(opts.empty || 'Add income and spending to see where your money goes')}</div></div>`;
            const W = 900, H = Math.max(220, Tg.length * 28), nodeW = 12, gap = 6, xL = 150, xR = W - 190;
            const total = Math.max(totS, totT);
            const scaleS = (H - gap * (S.length - 1)) / total, scaleT = (H - gap * (Tg.length - 1)) / total;
            const k = Math.min(scaleS, scaleT);
            let yS = 0, out = '';
            const left = S.map((s, i) => { const h = s.value * k; const n = { ...s, y: yS, h, used: 0, c: s.color || 'var(--vz-s6)' }; yS += h + gap; return n; });
            let yT = 0;
            const right = Tg.map((t, i) => { const h = t.value * k; const n = { ...t, y: yT, h, c: t.color || color(i) }; yT += h + gap; return n; });
            // Each target draws proportionally from every source.
            right.forEach(t => {
                let ty = t.y;
                left.forEach(s => {
                    const share = t.value * (s.value / totS) * k;
                    if (share <= 0.2) return;
                    const sy = s.y + s.used; s.used += share;
                    const x0 = xL + nodeW, x1 = xR, mx = (x0 + x1) / 2;
                    out += `<path class="vz-mark" tabindex="0" d="M${x0},${sy}C${mx},${sy} ${mx},${ty} ${x1},${ty}L${x1},${ty + share}C${mx},${ty + share} ${mx},${sy + share} ${x0},${sy + share}Z" fill="${t.c}" opacity=".35" data-tip="${e(s.label)} → ${e(t.label)}\n${fmt(t.value * s.value / totS)}"/>`;
                    ty += share;
                });
            });
            left.forEach(s => { out += `<rect x="${xL}" y="${s.y}" width="${nodeW}" height="${Math.max(1, s.h)}" rx="3" fill="${s.c}"/><text x="${xL - 6}" y="${s.y + s.h / 2 - 2}" text-anchor="end" class="vz-val">${e(s.label)}</text><text x="${xL - 6}" y="${s.y + s.h / 2 + 10}" text-anchor="end">${fmt(s.value)}</text>`; });
            right.forEach(t => { out += `<rect class="vz-mark" tabindex="0" x="${xR}" y="${t.y}" width="${nodeW}" height="${Math.max(1, t.h)}" rx="3" fill="${t.c}" data-tip="${e(t.label)}\n${fmt(t.value)} · ${Math.round(t.value / totS * 100)}% of income"/>${t.h >= 11 ? `<text x="${xR + nodeW + 6}" y="${t.y + t.h / 2 + 3}"><tspan class="vz-val">${e(t.label)}</tspan> ${fmt(t.value)}</text>` : ''}`; });
            const small = right.filter(t => t.h < 11);
            if (small.length) out += `<text x="${xR + nodeW + 6}" y="${Math.min(H - 2, small[0].y + 8)}">+ ${small.length} smaller (hover)</text>`;
            return `<div class="vz"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${e(opts.title || 'Cash flow')}">${out}</svg></div>`;
        },

        // A single progress ring (0..1+). Over 1 turns the status colour.
        ring(pct, opts = {}) {
            const size = opts.size || 76, sw = opts.stroke || 8, r = (size - sw) / 2, c = 2 * Math.PI * r;
            const p = Math.max(0, Math.min(1, pct || 0));
            const col = opts.color || (pct > 1 ? 'var(--vz-bad)' : 'var(--vz-s1)');
            return `<span class="vz" style="display:inline-block;width:${size}px" data-vz-tip="" ${opts.tip ? `data-tip="${e(opts.tip)}"` : ''}><svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${e(opts.label || '')} ${Math.round((pct || 0) * 100)}%">
                <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--vz-grid)" stroke-width="${sw}"/>
                <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
                <text x="50%" y="50%" dy="${opts.sub ? -1 : 4}" text-anchor="middle" class="vz-val" style="font-size:${size / 5.2}px">${e(opts.center ?? Math.round((pct || 0) * 100) + '%')}</text>
                ${opts.sub ? `<text x="50%" y="50%" dy="12" text-anchor="middle" style="font-size:${size / 8.5}px">${e(opts.sub)}</text>` : ''}
            </svg></span>`;
        },

        spark(values, opts = {}) {
            const v = values.filter(x => x != null);
            if (v.length < 2) return '';
            const W = opts.w || 90, H = opts.h || 26, lo = Math.min(...v), hi = Math.max(...v);
            const pts = v.map((n, i) => `${(i / (v.length - 1) * (W - 4) + 2).toFixed(1)},${(H - 3 - ((n - lo) / ((hi - lo) || 1)) * (H - 6)).toFixed(1)}`);
            const col = opts.color || 'var(--vz-s1)';
            return `<span class="vz" style="display:inline-block;width:${W}px;vertical-align:middle"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${pts[pts.length - 1].split(',')[0]}" cy="${pts[pts.length - 1].split(',')[1]}" r="3" fill="${col}"/></svg></span>`;
        },

        table(head, rows) {
            return `<div class="vz" style="overflow-x:auto"><table class="vz-table"><thead><tr>${head.map(h => `<th class="${h.n ? 'n' : ''}">${e(h.label ?? h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${head[i] && head[i].n ? 'n' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
        }
    };
    window.WDViz = api;
})();
