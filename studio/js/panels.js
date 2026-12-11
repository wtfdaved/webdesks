// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — editor side panels and the brand kit.
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    const P = S.panels;
    const head = (title, sub) => `<div class="p-head"><h3>${S.esc(title)}</h3>${sub ? `<p class="dim small">${sub}</p>` : ''}</div>`;
    const cvx = () => S.editor.canvas();

    // ── Brand kit ───────────────────────────────────────────────
    let brandCache = null;
    S.brand = {
        async get() {
            if (brandCache) return brandCache;
            brandCache = (await S.db.meta('brand')) || { colors: ['#5b7bff', '#111111', '#ffffff'], fonts: { heading: 'Inter', subheading: 'Inter', body: 'Inter' }, logos: [] };
            brandCache.fonts = Object.assign({ heading: 'Inter', subheading: 'Inter', body: 'Inter' }, brandCache.fonts || {});
            brandCache.logos = brandCache.logos || [];
            return brandCache;
        },
        async set(b) { brandCache = b; b.t = Date.now(); await S.db.meta('brand', b); S.cloud.pushBrand(b); },
        async pull() {
            const r = await S.cloud.pullBrand();
            const l = await S.brand.get();
            if (r && (r.t || 0) > (l.t || 0)) { brandCache = r; await S.db.meta('brand', r); }
        }
    };

    // Template thumbnails (rendered once per session).
    const tThumbs = new Map();
    S.templateThumb = async (t, width = 260) => {
        if (tThumbs.has(t.id)) return tThumbs.get(t.id);
        const p = (async () => { const d = t.build(); return S.renderPageJSON(d.pages[0], d.w, d.h, { multiplier: width / d.w, format: 'jpeg', quality: .8 }); })();
        tThumbs.set(t.id, p);
        return p;
    };
    S.fillThumbs = async (root) => {
        for (const img of S.$$('img[data-tpl]', root)) {
            if (img.src && !img.src.endsWith('#')) continue;
            const t = S.TEMPLATES.find(x => x.id === img.dataset.tpl);
            try { img.src = await S.templateThumb(t); } catch (e) { console.warn(e); }
            if (!root.isConnected) return;
        }
    };

    // ── Design / templates ──────────────────────────────────────
    P.templates = async (el, o, E) => {
        const D = E.D();
        const same = S.TEMPLATES.filter(t => Math.abs(t.w / t.h - D.w / D.h) < .02);
        const rest = S.TEMPLATES.filter(t => !same.includes(t));
        const card = t => `<button class="tpl" data-t="${t.id}" title="${S.esc(t.name)}"><img data-tpl="${t.id}" alt="" src="#" style="aspect-ratio:${t.w}/${t.h}"><span>${S.esc(t.name)}</span></button>`;
        el.innerHTML = head('Templates', 'Click to use. Everything stays editable.') +
            `<input class="inp search" id="tq" placeholder="Search templates">` +
            (same.length ? `<h4>For this size</h4><div class="tpl-grid">${same.map(card).join('')}</div>` : '') +
            `<h4>All templates</h4><div class="tpl-grid" id="tall">${rest.map(card).join('')}</div>`;
        S.$('#tq', el).oninput = e => { const q = e.target.value.toLowerCase(); S.$$('.tpl', el).forEach(b => { const t = S.TEMPLATES.find(x => x.id === b.dataset.t); b.hidden = q && !(t.name + ' ' + t.cat + ' ' + t.tags).toLowerCase().includes(q); }); };
        el.onclick = async e => {
            const b = e.target.closest('[data-t]'); if (!b) return;
            const t = S.TEMPLATES.find(x => x.id === b.dataset.t);
            const built = t.build();
            const cv = cvx();
            const empty = D.pages.length === 1 && cv.getObjects().filter(x => !E.isBg(x)).length === 0;
            let mode = 'replace';
            if (!empty) {
                mode = await S.modal({ title: `Use “${t.name}”`, body: `<p>Add its ${built.pages.length > 1 ? built.pages.length + ' pages' : 'page'} after this one, or replace your design?</p>`, actions: [{ label: 'Cancel' }, { label: 'Replace design', value: 'replace' }, { label: 'Add pages', primary: true, value: 'add' }] });
                if (!mode) return;
            }
            const pages = (t.w === D.w && t.h === D.h) ? built.pages : S.resizePages(built.pages, t.w, t.h, D.w, D.h);
            if (mode === 'replace' && empty && (t.w !== D.w || t.h !== D.h)) {
                // A blank design adopts the template's size.
                Object.assign(D, { w: t.w, h: t.h, pages: built.pages });
                if (D.title === 'Untitled design' || !D.title) D.title = t.name;
                await S.editor.open(D, { panel: 'templates' });
                S.editor.save();
                return;
            }
            if (mode === 'replace') { D.pages = pages; await S.editor.open(D, { panel: 'templates' }); S.editor.save(); return; }
            for (const p of pages.slice().reverse()) await S.editor.addPage(p);
        };
        S.fillThumbs(el);
    };

    // ── Elements ────────────────────────────────────────────────
    const SHAPES = ['rect', 'rounded', 'circle', 'triangle', 'star', 'hexagon', 'pentagon', 'octagon', 'diamond', 'arrow', 'chevron', 'parallelogram', 'cross', 'burst', 'heart', 'bubble', 'cloud', 'blob', 'arch', 'moon', 'leaf'];
    const shapeSVG = (k) => {
        if (S.SHAPE_PATHS[k]) return `<svg viewBox="0 0 100 100"><path d="${S.SHAPE_PATHS[k]}"/></svg>`;
        if (k === 'rect') return '<svg viewBox="0 0 100 100"><rect x="8" y="8" width="84" height="84"/></svg>';
        if (k === 'rounded') return '<svg viewBox="0 0 100 100"><rect x="8" y="8" width="84" height="84" rx="16"/></svg>';
        if (k === 'circle') return '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"/></svg>';
        const n = { hexagon: 6, pentagon: 5, octagon: 8 }[k] || 5, pk = n !== 5 || k === 'pentagon' ? 'polygon' : k;
        const h = ['arrow', 'chevron', 'parallelogram'].includes(k) ? 60 : 84;
        const pts = S.shapePoints(pk, 84, h, n).map(p => `${p.x + 8},${p.y + (100 - h) / 2}`).join(' ');
        return `<svg viewBox="0 0 100 100"><polygon points="${pts}"/></svg>`;
    };
    const STICKERS = '😀 😂 🥰 😎 🤩 🥳 😇 🤔 😴 🤯 👍 👏 🙌 💪 🙏 ❤️ 🧡 💛 💚 💙 💜 🖤 ✨ ⭐ 🌟 🔥 💥 🎉 🎊 🎈 🎁 🏆 🥇 📣 💡 📌 📍 ✅ ❌ ⚡ ☀️ 🌙 🌈 ☁️ ❄️ 🌸 🌻 🌿 🍀 🍕 🍔 ☕ 🍰 🍓 🥑 🐶 🐱 🦊 🐼 🦄 🐝 🦋 🌍 ✈️ 🚀 🏠 💻 📱 📷 🎵 🎧 🎮 ⚽ 🏀 💰 💎 🛍️ 📚 ✏️ 🎨'.split(' ');
    P.elements = async (el, o, E) => {
        const brand = await S.brand.get();
        el.innerHTML = head('Elements') + `<input class="inp search" id="eq" placeholder="Search icons (e.g. heart, phone, star)">
            <div id="eres"></div>
            <h4>Shapes</h4><div class="shape-grid">${SHAPES.map(k => `<button data-shape="${k}" title="${k}">${shapeSVG(k)}</button>`).join('')}</div>
            <h4>Lines</h4><div class="shape-grid lines">
                <button data-shape="line" title="Line"><svg viewBox="0 0 100 40"><line x1="8" y1="20" x2="92" y2="20"/></svg></button>
                <button data-shape="dashed" title="Dashed"><svg viewBox="0 0 100 40"><line x1="8" y1="20" x2="92" y2="20" stroke-dasharray="10 7"/></svg></button>
                <button data-shape="dotted" title="Dotted"><svg viewBox="0 0 100 40"><line x1="8" y1="20" x2="92" y2="20" stroke-dasharray="1 9"/></svg></button>
                <button data-shape="arrow-line" title="Arrow"><svg viewBox="0 0 100 40"><path d="M8 20 H90 M78 10 L90 20 L78 30" fill="none"/></svg></button></div>
            <h4>Photo frames</h4><div class="shape-grid frames">${['rect', 'rounded', 'circle', 'arch', 'heart', 'star', 'blob', 'hexagon', 'leaf', 'cloud'].map(k => `<button data-frame="${k}" title="${k} frame">${shapeSVG(k === 'hexagon' ? 'hexagon' : k)}</button>`).join('')}</div>
            <h4>Gradients</h4><div class="grad-grid">${S.GRADIENTS.map(([a, b], i) => `<button data-grad="${i}" style="background:linear-gradient(135deg,${a},${b})"></button>`).join('')}</div>
            <h4>Stickers</h4><div class="emoji-grid">${STICKERS.map(s => `<button data-emoji="${s}">${s}</button>`).join('')}</div>
            <h4>Icons</h4><div class="icon-grid" id="icons"><span class="dim small">Loading…</span></div>
            <button class="btn sm wide" id="more-icons" hidden>More icons</button>`;
        const icons = await S.icons();
        const POPULAR = 'heart star smile sun moon cloud zap flame sparkles music camera image phone mail map-pin house shopping-cart shopping-bag gift coffee cake pizza apple leaf flower trees mountain plane car bike rocket globe compass anchor crown trophy medal award thumbs-up hand-heart party-popper bell calendar clock alarm-clock check circle-check x circle-x plus minus arrow-right arrow-left arrow-up arrow-down chevron-right move-right undo-2 redo-2 quote message-circle message-square send at-sign link share-2 user users baby dog cat fish bird paw-print bug lightbulb book-open graduation-cap pencil palette brush scissors briefcase building-2 store dollar-sign credit-card piggy-bank wallet chart-column chart-pie trending-up target flag bookmark tag lock key shield wifi battery-full laptop smartphone monitor tv headphones mic gamepad-2 dumbbell bike volleyball ticket film clapperboard video play pause search settings info circle-help triangle-alert badge-check verified instagram facebook twitter youtube linkedin github twitch dribbble'.split(' ').filter(n => icons[n]);
        const names = [...POPULAR, ...Object.keys(icons).filter(n => !POPULAR.includes(n))];
        let shown = 120;
        const draw = (list, root) => { root.innerHTML = list.map(n => `<button data-icon="${n}" title="${n}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[n][0]}</svg></button>`).join('') || '<span class="dim small">No icons match.</span>'; };
        draw(names.slice(0, shown), S.$('#icons', el));
        const more = S.$('#more-icons', el); more.hidden = false;
        more.onclick = () => { shown += 240; draw(names.slice(0, shown), S.$('#icons', el)); if (shown >= names.length) more.hidden = true; };
        S.$('#eq', el).oninput = S.debounce(e => {
            const q = e.target.value.trim().toLowerCase(), res = S.$('#eres', el);
            if (!q) { res.innerHTML = ''; return; }
            const hits = names.filter(n => n.includes(q) || icons[n][1].includes(q)).slice(0, 90);
            res.innerHTML = `<h4>Icons for “${S.esc(q)}”</h4><div class="icon-grid"></div>`;
            draw(hits, S.$('.icon-grid', res));
        }, 150);
        el.onclick = e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.shape) E.addShape(b.dataset.shape, { fill: brand.colors[0] || '#5b7bff' });
            if (b.dataset.frame) E.addFrame(b.dataset.frame);
            if (b.dataset.emoji) E.addEmoji(b.dataset.emoji);
            if (b.dataset.icon) E.addIcon(b.dataset.icon, icons[b.dataset.icon][0]);
            if (b.dataset.grad) { const [a, c] = S.GRADIENTS[+b.dataset.grad]; const r = E.addShape('rect'); const w = r.width; r.set('fill', new fabric.Gradient(S.grad(a, c, w, w))); cvx().requestRenderAll(); E.commit(); }
        };
    };

    // ── Text ────────────────────────────────────────────────────
    const COMBOS = [
        { t: 'Big Bold\nStatement', f: 'Anton', s: .11, w: 400, ls: 20, c: '#111' },
        { t: 'Elegant', f: 'Playfair Display', s: .1, w: 700, it: true, c: '#2d2a4a' },
        { t: 'Hello, sunshine', f: 'Pacifico', s: .08, c: '#ff5757' },
        { t: 'MINIMAL', f: 'Montserrat', s: .06, w: 800, ls: 500, c: '#111' },
        { t: 'Neon nights', f: 'Righteous', s: .08, c: '#ffffff', fx: 'neon', glow: '#ff3eb5' },
        { t: 'Handwritten note', f: 'Caveat', s: .08, c: '#1f3a5f' },
        { t: 'RETRO', f: 'Bungee', s: .1, c: '#ffde59', fx: 'outline' },
        { t: 'Classic Serif', f: 'DM Serif Display', s: .09, c: '#1e1b18' },
        { t: 'Wedding Script', f: 'Great Vibes', s: .1, c: '#8a7356' },
        { t: 'Tech Talk', f: 'Space Grotesk', s: .08, w: 700, c: '#5b7bff' },
        { t: 'BREAKING', f: 'Bebas Neue', s: .12, c: '#ff3131', fx: 'shadow' },
        { t: 'hollow', f: 'Archivo Black', s: .1, c: '#111', fx: 'hollow' }
    ];
    P.text = async (el, o, E) => {
        const brand = await S.brand.get();
        el.innerHTML = head('Text') + `<button class="btn primary wide" data-tx="body">${S.I('type')} Add a text box</button>
            <h4>Default text styles</h4>
            <button class="txt-preset h" data-tx="heading" style="font-family:'${brand.fonts.heading}'">Add a heading</button>
            <button class="txt-preset s" data-tx="subheading" style="font-family:'${brand.fonts.subheading}'">Add a subheading</button>
            <button class="txt-preset b" data-tx="body" style="font-family:'${brand.fonts.body}'">Add a little bit of body text</button>
            <h4>Font combinations</h4><div class="combo-grid">${COMBOS.map((c, i) => `<button class="combo" data-combo="${i}" style="font-family:'${c.f}';color:${c.fx === 'neon' ? '#fff' : c.c};${c.fx === 'neon' ? `text-shadow:0 0 12px ${c.glow};background:#16121f;` : ''}${c.fx === 'hollow' ? '-webkit-text-stroke:1.5px #eee;color:transparent;' : ''}${c.fx === 'outline' ? '-webkit-text-stroke:1px #111;' : ''}font-weight:${c.w || 400};${c.it ? 'font-style:italic;' : ''}">${S.esc(c.t.split('\n')[0])}</button>`).join('')}</div>`;
        S.loadFonts(COMBOS.map(c => c.f));
        el.onclick = async e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.tx) E.addText(b.dataset.tx);
            if (b.dataset.combo) {
                const c = COMBOS[+b.dataset.combo], D = E.D(), u = Math.min(D.w, D.h);
                const t = await E.addText('heading', c.t, { fontFamily: c.f, fontSize: Math.round(u * c.s), fontWeight: c.w || 400, fill: c.c, charSpacing: c.ls || 0, fontStyle: c.it ? 'italic' : 'normal' });
                if (c.fx) applyEffect(t, c.fx, c.glow);
                cvx().requestRenderAll(); E.commit();
            }
        };
    };

    // ── Uploads ─────────────────────────────────────────────────
    P.uploads = async (el, o, E) => {
        const assets = (await S.db.all('assets')).filter(a => a.kind === 'image' && !a.hidden).sort((a, b) => b.createdAt - a.createdAt);
        el.innerHTML = head('Uploads', 'Photos stay in your browser. Drag one onto a frame to fill it.') +
            `<button class="btn primary wide" id="up">${S.I('upload')} Upload files</button>
            <p class="dim small center">Images, SVG and PDF. Paste or drop onto the page too.</p>
            <div class="asset-grid">${assets.map(a => `<div class="asset"><img src="${a.url}" alt="" draggable="true" data-asset="${a.id}" loading="lazy"><button class="icon-btn xs" data-delasset="${a.id}" title="Delete">${S.I('x')}</button></div>`).join('') || '<p class="dim small">No uploads yet.</p>'}</div>`;
        S.$('#up', el).onclick = async () => { const f = await S.pickFile('image/*,.svg,.pdf,application/pdf', true); for (const x of f) await E.addFile(x); P.uploads(el, o, E); };
        S.$$('img[data-asset]', el).forEach(i => i.addEventListener('dragstart', e => e.dataTransfer.setData('text/x-wd-asset', i.dataset.asset)));
        el.onclick = async e => {
            const a = e.target.closest('[data-asset]'), d = e.target.closest('[data-delasset]');
            if (d) { await S.db.del('assets', d.dataset.delasset); P.uploads(el, o, E); return; }
            if (a) { const x = await S.db.get('assets', a.dataset.asset); if (x) E.addImage(x.url, { name: x.name }); }
        };
    };

    // ── Photo editing (filters, adjust, background remover) ─────
    P.photo = async (el, o, E) => {
        const img = E.active().find(E.isImg);
        if (!img) {
            el.innerHTML = head('Photo editor', 'Select a photo on the page — or start a new one.') +
                `<button class="btn primary wide" id="ph-up">${S.I('image-plus')} Add a photo</button>
                <p class="dim small">Then use filters, adjustments, crop, shapes and the background remover.</p>`;
            S.$('#ph-up', el).onclick = async () => { const f = await S.pickFile('image/*'); if (f[0]) { await E.addFile(f[0]); P.photo(el, o, E); } };
            return;
        }
        const a = img.wdAdjust || (img.wdAdjust = {});
        const thumbSrc = (() => { try { const c = document.createElement('canvas'); const el2 = img.getElement(); const k = 72 / Math.max(el2.naturalWidth || el2.width, 1); c.width = Math.max(1, (el2.naturalWidth || el2.width) * k); c.height = Math.max(1, (el2.naturalHeight || el2.height) * k); c.getContext('2d').drawImage(el2, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .7); } catch (e) { return ''; } })();
        el.innerHTML = head('Edit photo') + `
            <div class="row gap"><button class="btn wide" id="ph-auto">${S.I('wand-sparkles')} Auto enhance</button><button class="btn" id="ph-reset" title="Reset all">${S.I('rotate-ccw')}</button></div>
            <div class="card-sec ${o.focus === 'bg' ? 'hl' : ''}" id="bgsec">
                <h4>${S.I('eraser')} Background remover</h4>
                <p class="dim small">Removes the background around your subject. Works best on plain or evenly lit backgrounds.</p>
                <label class="lbl">Strength <b id="tol-v">32</b></label><input type="range" id="tol" min="5" max="90" value="32">
                <div class="row gap"><button class="btn primary wide" id="ph-bg">Remove background</button>${img.wdOrigSrc ? `<button class="btn" id="ph-restore">Restore</button>` : ''}</div>
            </div>
            <h4>Filters</h4><div class="filter-grid">${S.FILTER_PRESETS.map(([k, l]) => `<button data-preset="${k}" class="${(a.preset || 'none') === k ? 'on' : ''}"><img alt="" src="${thumbSrc}" style="filter:${cssPreset(k)}"><span>${l}</span></button>`).join('')}</div>
            <h4>Adjust</h4>${S.ADJUST.map(([k, l, mn, mx]) => `<label class="lbl">${l} <b data-v="${k}">${a[k] || 0}</b></label><input type="range" data-adj="${k}" min="${mn}" max="${mx}" value="${a[k] || 0}">`).join('')}
            <h4>Corners &amp; border</h4>
            <label class="lbl">Corner rounding</label><input type="range" id="ph-r" min="0" max="50" value="${img.wdShape === 'round' ? 20 : 0}">
            <div class="row gap"><button class="btn sm" id="ph-flat" title="Bake filters into the image">${S.I('layers-2')} Flatten edits</button><button class="btn sm" id="ph-dl">${S.I('download')} Save photo</button></div>`;
        const apply = S.debounce(() => { S.applyAdjust(img); cvx().requestRenderAll(); E.commit(); }, 60);
        S.$$('[data-adj]', el).forEach(r => r.oninput = e => { a[r.dataset.adj] = +e.target.value; S.$(`[data-v="${r.dataset.adj}"]`, el).textContent = e.target.value; img.dirty = true; apply(); });
        S.$('#tol', el).oninput = e => { S.$('#tol-v', el).textContent = e.target.value; };
        el.onclick = async e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.preset) { a.preset = b.dataset.preset; S.$$('[data-preset]', el).forEach(x => x.classList.toggle('on', x === b)); apply(); }
            if (b.id === 'ph-auto') { Object.assign(a, S.autoEnhance(img.getElement())); S.applyAdjust(img); cvx().requestRenderAll(); E.commit(); P.photo(el, o, E); S.toast('Enhanced'); }
            if (b.id === 'ph-reset') { img.wdAdjust = {}; S.applyAdjust(img); cvx().requestRenderAll(); E.commit(); P.photo(el, o, E); }
            if (b.id === 'ph-bg') {
                const bz = S.busy('Removing background…'); await S.sleep(30);
                try {
                    const src = img.wdOrigSrc || img.getSrc();
                    const el0 = await S.loadImage(src);
                    const url = await S.removeBackground(el0, +S.$('#tol', el).value);
                    if (!url) { S.toast('Couldn’t find a clear background — try a different strength.'); return; }
                    const w = img.getScaledWidth(), cx = img.getCenterPoint();
                    if (!img.wdOrigSrc) img.wdOrigSrc = src;
                    await new Promise(r => img.setSrc(url, r, { crossOrigin: 'anonymous' }));
                    img.set({ cropX: 0, cropY: 0 }); img.scaleToWidth(Math.min(w, E.D().w)); img.setPositionByOrigin(cx, 'center', 'center');
                    if (img.wdShape) img.clipPath = E.frameClip(img.wdShape, img.width, img.height);
                    S.applyAdjust(img); img.setCoords(); cvx().requestRenderAll(); E.commit(); P.photo(el, o, E);
                    S.toast('Background removed');
                } finally { bz.done(); }
            }
            if (b.id === 'ph-restore') { const w = img.getScaledWidth(), cx = img.getCenterPoint(); await new Promise(r => img.setSrc(img.wdOrigSrc, r, { crossOrigin: 'anonymous' })); img.wdOrigSrc = null; img.scaleToWidth(w); img.setPositionByOrigin(cx, 'center', 'center'); S.applyAdjust(img); img.setCoords(); cvx().requestRenderAll(); E.commit(); P.photo(el, o, E); }
            if (b.id === 'ph-flat') {
                const url = img.toDataURL({ multiplier: 1 / Math.max(img.scaleX, .0001) > 4 ? 4 : 1 / img.scaleX, format: 'png' });
                const w = img.getScaledWidth(), cx = img.getCenterPoint(), ang = img.angle;
                img.wdAdjust = {}; img.filters = []; img.clipPath = null; img.wdShape = null;
                await new Promise(r => img.setSrc(url, r));
                img.set({ angle: 0, cropX: 0, cropY: 0, flipX: false, flipY: false }); img.scaleToWidth(ang ? img.width * (w / img.width) : w); img.set('angle', 0); img.setPositionByOrigin(cx, 'center', 'center');
                img.setCoords(); cvx().requestRenderAll(); E.commit(); P.photo(el, o, E); S.toast('Edits baked into the photo');
            }
            if (b.id === 'ph-dl') { const el2 = img.getElement(); S.download(img.toDataURL({ multiplier: (el2.naturalWidth || img.width) / img.getScaledWidth(), format: 'png' }), 'photo.png'); }
        };
        S.$('#ph-r', el).oninput = e => { const v = +e.target.value; const r = Math.min(img.width, img.height) * v / 100; img.clipPath = v ? new fabric.Rect({ width: img.width, height: img.height, rx: r, ry: r, originX: 'center', originY: 'center' }) : null; img.wdShape = v ? null : img.wdShape; img.dirty = true; cvx().requestRenderAll(); E.commit(); };
    };
    const cssPreset = k => ({ vivid: 'saturate(1.5) contrast(1.1)', warm: 'sepia(.25) saturate(1.2)', cool: 'hue-rotate(-12deg) saturate(.95) brightness(1.03)', fade: 'contrast(.8) brightness(1.08) saturate(.75)', drama: 'contrast(1.4) saturate(.8)', mono: 'grayscale(1) contrast(1.1)', noir: 'grayscale(1) contrast(1.5)', vintage: 'sepia(.5) contrast(.9)', retro: 'saturate(1.4) hue-rotate(-8deg) contrast(1.1)', polaroid: 'contrast(1.1) brightness(1.05) saturate(1.1) hue-rotate(-5deg)', techni: 'saturate(1.6) contrast(1.15)', sepia: 'sepia(1)', brownie: 'sepia(.7) contrast(1.15)', invert: 'invert(1)' }[k] || 'none');

    P.mask = (el, o, E) => {
        const img = E.active().find(E.isImg);
        if (!img) { el.innerHTML = head('Shape', 'Select a photo first.'); return; }
        el.innerHTML = head('Photo shape', 'Clip your photo to a shape.') + `<div class="shape-grid frames">${S.MASKS.map(([k, l]) => `<button data-mask="${k}" class="${(img.wdShape || 'none') === k ? 'on' : ''}" title="${l}">${k === 'none' ? S.I('square') : shapeSVG(k)}<span>${l}</span></button>`).join('')}</div>`;
        el.onclick = e => { const b = e.target.closest('[data-mask]'); if (!b) return; E.setMask(img, b.dataset.mask); P.mask(el, o, E); };
    };

    // ── Draw ────────────────────────────────────────────────────
    P.draw = (el, o, E) => {
        const b = E.brush, cv = cvx();
        el.innerHTML = head('Draw', 'Draw freehand on the page. Each stroke is its own element.') + `
            <div class="seg wide" id="bk">${[['pen', 'Pen'], ['marker', 'Marker'], ['highlighter', 'Highlighter'], ['spray', 'Spray']].map(([k, l]) => `<button data-k="${k}" class="${b.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
            <label class="lbl">Colour</label><div class="swatches">${S.PALETTE.map(c => `<button class="sw ${b.color === c ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}<input type="color" id="dc" value="${b.color}"></div>
            <label class="lbl">Size <b id="dw-v">${b.width}</b></label><input type="range" id="dw" min="1" max="80" value="${b.width}">
            <button class="btn ${cv.isDrawingMode ? '' : 'primary'} wide" id="dtog">${cv.isDrawingMode ? 'Stop drawing (Esc)' : 'Start drawing'}</button>`;
        el.onclick = e => {
            const t = e.target.closest('button'); if (!t) return;
            if (t.dataset.k) { b.kind = t.dataset.k; E.setDraw(true); }
            if (t.dataset.c) { b.color = t.dataset.c; E.setDraw(true); }
            if (t.id === 'dtog') E.setDraw(!cv.isDrawingMode);
        };
        S.$('#dc', el).oninput = e => { b.color = e.target.value; E.setDraw(true); };
        S.$('#dw', el).oninput = e => { b.width = +e.target.value; S.$('#dw-v', el).textContent = b.width; if (cv.isDrawingMode) E.setDraw(true); };
        if (!cv.isDrawingMode && o.start !== false) E.setDraw(true);
    };

    // ── Apps: QR, charts ────────────────────────────────────────
    P.apps = (el, o, E) => {
        el.innerHTML = head('Apps') + `
            <div class="card-sec"><h4>${S.I('qr-code')} QR code</h4><input class="inp" id="qr-t" placeholder="https://your-link.com"><button class="btn primary wide" id="qr-add">Add QR code</button></div>
            <div class="card-sec"><h4>${S.I('chart-column')} Charts</h4><div class="chart-grid">${[['bar', 'Bar', 'chart-column'], ['line', 'Line', 'chart-line'], ['pie', 'Pie', 'chart-pie'], ['donut', 'Donut', 'circle-dot'], ['progress', 'Progress', 'loader-circle']].map(([k, l, i]) => `<button data-chart="${k}">${S.I(i)}<span>${l}</span></button>`).join('')}</div></div>
            <div class="card-sec"><h4>${S.I('film')} Video</h4><p class="dim small">Turn these pages into a video with music, or edit clips.</p><button class="btn wide" id="to-vid">Open in video editor</button></div>
            <div class="card-sec"><h4>${S.I('calendar')} Date stamp</h4><button class="btn wide" id="date">Add today’s date</button></div>`;
        el.onclick = e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.id === 'qr-add') E.addQR(S.$('#qr-t', el).value.trim() || 'https://webdesks.app');
            if (b.dataset.chart) E.addChart(b.dataset.chart);
            if (b.id === 'to-vid') E.toVideo();
            if (b.id === 'date') E.addText('subheading', new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }));
        };
    };
    P.qr = (el, o, E) => {
        const q = E.active().find(x => x.wdQR);
        if (!q) return P.apps(el, o, E);
        el.innerHTML = head('QR code') + `<label class="lbl">Link or text</label><textarea class="inp" id="qt" rows="3">${S.esc(q.wdQR.text)}</textarea>
            <label class="lbl">Colour</label><input type="color" id="qc" value="${q.wdQR.color}"> <label class="lbl">Background</label><input type="color" id="qb" value="${q.wdQR.bg === 'transparent' ? '#ffffff' : q.wdQR.bg}">
            <label class="check"><input type="checkbox" id="qtr" ${q.wdQR.bg === 'transparent' ? 'checked' : ''}> Transparent background</label>
            <button class="btn primary wide" id="qu">Update</button>`;
        S.$('#qu', el).onclick = async () => {
            const t = S.$('#qt', el).value.trim(); if (!t) return;
            q.wdQR = { text: t, color: S.$('#qc', el).value, bg: S.$('#qtr', el).checked ? 'transparent' : S.$('#qb', el).value };
            await E.regenQR(q); S.toast('QR code updated');
        };
    };
    P.chart = (el, o, E) => {
        const c = E.active().find(x => x.wdChart);
        if (!c) return P.apps(el, o, E);
        const d = c.wdChart;
        el.innerHTML = head('Chart', 'One row per item: label, value') + `
            <div class="seg wide" id="ct">${['bar', 'line', 'pie', 'donut', 'progress'].map(k => `<button data-k="${k}" class="${d.type === k ? 'on' : ''}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div>
            <textarea class="inp mono" id="cd" rows="8">${S.esc(d.data.map(r => r.join(', ')).join('\n'))}</textarea>
            <label class="lbl">Colour</label><div class="swatches">${S.CHART_COLORS.map(x => `<button class="sw" data-c="${x}" style="background:${x}"></button>`).join('')}<button class="sw multi" data-c="" title="Multi-colour"></button></div>
            <label class="lbl">Label colour</label><input type="color" id="ci" value="${d.ink || '#4b5063'}">
            <button class="btn primary wide" id="cu">Update chart</button>`;
        let type = d.type, color = d.color;
        const parse = () => S.$('#cd', el).value.split('\n').map(l => { const m = l.split(/[,\t;]/); return [m.slice(0, -1).join(',').trim() || m[0].trim(), parseFloat(m[m.length - 1]) || 0]; }).filter(r => r[0] !== '' || r[1]);
        el.onclick = async e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.k) { type = b.dataset.k; S.$$('#ct button', el).forEach(x => x.classList.toggle('on', x === b)); }
            if (b.dataset.c != null) color = b.dataset.c || null;
            if (b.id === 'cu' || b.dataset.k || b.dataset.c != null) {
                const n = await E.regenChart(c, { type, data: parse(), color, ink: S.$('#ci', el).value });
                P.chart(el, o, E);
            }
        };
    };

    // ── Brand kit ───────────────────────────────────────────────
    P.brand = async (el, o, E) => {
        const b = await S.brand.get();
        const fontSel = (k) => `<select class="inp" data-font="${k}">${S.FONTS.map(([f]) => `<option ${b.fonts[k] === f ? 'selected' : ''}>${f}</option>`).join('')}</select>`;
        el.innerHTML = head('Brand kit', 'Your colours, fonts and logos — one click away in every design.') + `
            <h4>Colours</h4><div class="swatches big">${b.colors.map((c, i) => `<button class="sw" data-use="${c}" style="background:${c}" title="${c} — click to apply, right-click to remove" data-i="${i}"></button>`).join('')}<label class="sw add" title="Add colour">${S.I('plus')}<input type="color" id="bc"></label></div>
            <h4>Fonts</h4><label class="lbl">Heading</label>${fontSel('heading')}<label class="lbl">Subheading</label>${fontSel('subheading')}<label class="lbl">Body</label>${fontSel('body')}
            <button class="btn sm wide" id="bf">Apply brand fonts to this page</button>
            <h4>Logos</h4><div class="asset-grid">${b.logos.map((l, i) => `<div class="asset"><img src="${l.url}" alt="" data-logo="${i}"><button class="icon-btn xs" data-dellogo="${i}">${S.I('x')}</button></div>`).join('')}<button class="asset add" id="bl">${S.I('plus')}<span>Logo</span></button></div>`;
        S.$('#bc', el).onchange = async e => { b.colors.push(e.target.value); await S.brand.set(b); P.brand(el, o, E); };
        S.$$('[data-font]', el).forEach(s => s.onchange = async () => { b.fonts[s.dataset.font] = s.value; await S.brand.set(b); S.loadFont(s.value); });
        el.oncontextmenu = async e => { const s = e.target.closest('[data-i]'); if (!s) return; e.preventDefault(); b.colors.splice(+s.dataset.i, 1); await S.brand.set(b); P.brand(el, o, E); };
        el.onclick = async e => {
            const t = e.target.closest('button'); if (!t) return;
            if (t.dataset.use) { if (E.active().length) E.setProp(E.active().some(E.isText) || E.active()[0].type !== 'line' ? 'fill' : 'stroke', t.dataset.use); else { const bgo = cvx().getObjects()[0]; if (bgo && bgo.wdRole === 'bg') { bgo.set('fill', t.dataset.use); cvx().requestRenderAll(); E.commit(); } } }
            if (t.id === 'bf') {
                await S.loadFonts(Object.values(b.fonts));
                const texts = cvx().getObjects().filter(E.isText);
                const sizes = texts.map(x => x.fontSize * x.scaleY).sort((p, q) => q - p);
                texts.forEach(x => { const s = x.fontSize * x.scaleY; x.set('fontFamily', s >= sizes[0] * .8 ? b.fonts.heading : s >= sizes[0] * .45 ? b.fonts.subheading : b.fonts.body); x.initDimensions(); });
                cvx().requestRenderAll(); E.commit(); S.toast('Brand fonts applied');
            }
            if (t.id === 'bl') { const f = await S.pickFile('image/*'); if (f[0]) { const n = await S.normaliseImage(f[0], 1200); b.logos.push({ url: n.url, name: f[0].name }); await S.brand.set(b); P.brand(el, o, E); } }
            if (t.dataset.dellogo) { b.logos.splice(+t.dataset.dellogo, 1); await S.brand.set(b); P.brand(el, o, E); }
        };
        S.$$('[data-logo]', el).forEach(i => i.onclick = () => E.addImage(b.logos[+i.dataset.logo].url, { name: 'Logo', noFrame: true }));
    };

    // ── Background ──────────────────────────────────────────────
    P.background = async (el, o, E) => {
        const cv = cvx(), bgo = cv.getObjects().find(x => x.wdRole === 'bg'), bimg = cv.getObjects().find(x => x.wdRole === 'bgimg');
        const brand = await S.brand.get();
        const D = E.D();
        el.innerHTML = head('Background') + `
            <label class="lbl">Brand colours</label><div class="swatches">${brand.colors.map(c => `<button class="sw" data-bg="${c}" style="background:${c}"></button>`).join('')}</div>
            <label class="lbl">Colours</label><div class="swatches">${S.PALETTE.map(c => `<button class="sw" data-bg="${c}" style="background:${c}"></button>`).join('')}<input type="color" id="bgc" value="${typeof bgo.fill === 'string' && bgo.fill.startsWith('#') ? bgo.fill : '#ffffff'}"></div>
            <button class="btn sm" data-bg="transparent">${S.I('square-dashed')} Transparent</button>
            <label class="lbl">Gradients</label><div class="grad-grid">${S.GRADIENTS.map(([a, b], i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${a},${b})"></button>`).join('')}</div>
            <label class="lbl">Image</label>
            <div class="row gap"><button class="btn sm wide" id="bgi">${S.I('image')} Use a photo</button>${bimg ? `<button class="btn sm" id="bgx">Remove photo</button>` : ''}</div>
            ${bimg ? `<label class="lbl">Photo transparency</label><input type="range" id="bgo" min="0" max="100" value="${Math.round(bimg.opacity * 100)}">` : ''}
            <button class="btn sm wide" id="bg-all">Apply this background to all pages</button>`;
        const setFill = f => { bgo.set('fill', f); cv.requestRenderAll(); E.commit(); E.renderCtx(); };
        el.onclick = async e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.bg) setFill(b.dataset.bg);
            if (b.dataset.g) { const [a, c] = S.GRADIENTS[+b.dataset.g]; setFill(new fabric.Gradient(S.grad(a, c, D.w, D.h))); }
            if (b.id === 'bgi') { const f = await S.pickFile('image/*'); if (f[0]) { const n = await S.normaliseImage(f[0], 3000); await S.home.saveAsset({ kind: 'image', name: f[0].name, url: n.url, w: n.w, h: n.h }); const im = await E.addImage(n.url, { noFrame: true }); E.setAsBackground(im); P.background(el, o, E); } }
            if (b.id === 'bgx') { cv.remove(bimg); cv.requestRenderAll(); P.background(el, o, E); }
            if (b.id === 'bg-all') {
                const fill = bgo.toObject().fill; const bi = bimg ? bimg.toObject(S.PROPS) : null;
                const PJ = S.editor.D().pages;
                PJ.forEach((p, i) => { if (i === S.editor.page) return; const x = p.objects.find(q => q.wdRole === 'bg'); if (x) x.fill = JSON.parse(JSON.stringify(fill)); p.objects = p.objects.filter(q => q.wdRole !== 'bgimg'); if (bi) p.objects.splice(1, 0, JSON.parse(JSON.stringify(bi))); });
                S.editor.save(); S.toast('Background applied to every page');
            }
        };
        S.$('#bgc', el).oninput = e => setFill(e.target.value);
        if (S.$('#bgo', el)) S.$('#bgo', el).oninput = e => { bimg.set('opacity', +e.target.value / 100); cv.requestRenderAll(); E.commit(); };
    };

    // ── Layers ──────────────────────────────────────────────────
    const typeIcon = o => o.wdChart ? 'chart-column' : o.wdQR ? 'qr-code' : o.wdIcon ? 'smile' : E2.isText(o) ? 'type' : o.type === 'image' ? 'image' : o.type === 'group' ? 'group' : o.type === 'path' && !o.wdShapeKind ? 'pen-tool' : o.wdRole === 'frame' ? 'frame' : 'shapes';
    let E2 = null;
    P.layers = (el, o, E) => {
        E2 = E;
        const cv = cvx();
        const objs = cv.getObjects().filter(x => !x._wdTemp).slice().reverse();
        const act = E.active();
        el.innerHTML = head('Layers', 'Top of the list is in front. Drag to reorder.') + `<div class="layers">${objs.map(x => {
            const i = cv.getObjects().indexOf(x), bg = E.isBg(x);
            const label = x.wdName || (E.isText(x) ? (x.text || '').slice(0, 28) : x.type);
            return `<div class="layer ${act.includes(x) ? 'on' : ''} ${bg ? 'bg' : ''}" data-l="${i}" draggable="${!bg}">
                <span class="l-ico">${S.I(bg ? 'paint-bucket' : typeIcon(x))}</span><span class="l-name" title="Double-click to rename">${S.esc(E.isText(x) && x.wdName === 'Text' ? (x.text || '').slice(0, 28) : label)}</span>
                ${bg ? '' : `<button class="icon-btn xs" data-vis="${i}" title="Show/hide">${S.I(x.visible ? 'eye' : 'eye-off')}</button><button class="icon-btn xs" data-lk="${i}" title="Lock">${S.I(x.wdLocked ? 'lock' : 'lock-open')}</button>`}</div>`;
        }).join('')}</div>`;
        el.onclick = e => {
            const v = e.target.closest('[data-vis]'), lk = e.target.closest('[data-lk]'), l = e.target.closest('[data-l]');
            if (v) { const x = cv.item(+v.dataset.vis); x.visible = !x.visible; if (!x.visible) cv.discardActiveObject(); cv.requestRenderAll(); E.commit(); P.layers(el, o, E); return; }
            if (lk) { const x = cv.item(+lk.dataset.lk); cv.setActiveObject(x); E.lock(); P.layers(el, o, E); return; }
            if (l) { const x = cv.item(+l.dataset.l); if (E.isBg(x)) { E.openPanel('background'); return; } if (!x.visible) return; cv.setActiveObject(x); cv.requestRenderAll(); P.layers(el, o, E); }
        };
        el.ondblclick = async e => {
            const l = e.target.closest('[data-l]'); if (!l) return;
            const x = cv.item(+l.dataset.l); if (E.isBg(x)) return;
            const n = await S.prompt('Rename layer', x.wdName || ''); if (n != null) { x.wdName = n.slice(0, 60); E.commit(); P.layers(el, o, E); }
        };
        let from = null;
        S.$$('.layer[draggable=true]', el).forEach(r => {
            r.ondragstart = () => { from = +r.dataset.l; };
            r.ondragover = e => { e.preventDefault(); r.classList.add('over'); };
            r.ondragleave = () => r.classList.remove('over');
            r.ondrop = e => {
                e.preventDefault(); r.classList.remove('over');
                const to = +r.dataset.l; if (from == null || from === to) return;
                const minIdx = cv.getObjects().findIndex(x => !E.isBg(x));
                cv.moveTo(cv.item(from), Math.max(minIdx, to)); cv.requestRenderAll(); E.commit(); P.layers(el, o, E);
            };
        });
    };
    // Keep the layer list fresh while it's open.
    document.addEventListener('DOMContentLoaded', () => { });

    // ── Colour ──────────────────────────────────────────────────
    P.color = async (el, o, E) => {
        const prop = o.prop || 'fill';
        const brand = await S.brand.get();
        const doc = E.docColors();
        const tgt = E.active()[0];
        const cur = prop === 'bg' ? (cvx().getObjects()[0] || {}).fill : tgt ? (prop === 'stroke' ? tgt.stroke : tgt.wdQR ? tgt.wdQR.color : tgt.wdIcon ? (tgt.getObjects ? tgt.getObjects()[0].stroke : tgt.stroke) : tgt.fill) : '#000';
        const hex = typeof cur === 'string' && /^#[\da-f]{6}$/i.test(cur) ? cur : '#000000';
        el.innerHTML = head({ fill: 'Colour', stroke: 'Border colour', bg: 'Background colour' }[prop] || 'Colour') + `
            <div class="row gap"><input type="color" id="cc" value="${hex}"><input class="inp mono" id="ch" value="${S.esc(typeof cur === 'string' ? cur : 'gradient')}"> ${'EyeDropper' in window ? `<button class="icon-btn" id="eye" title="Pick from screen">${S.I('pipette')}</button>` : ''}</div>
            ${doc.length ? `<label class="lbl">Document colours</label><div class="swatches">${doc.map(c => `<button class="sw" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>` : ''}
            <label class="lbl">Brand colours</label><div class="swatches">${brand.colors.map(c => `<button class="sw" data-c="${c}" style="background:${c}"></button>`).join('')}</div>
            <label class="lbl">Default colours</label><div class="swatches">${S.PALETTE.map(c => `<button class="sw" data-c="${c}" style="background:${c}"></button>`).join('')}<button class="sw none" data-c="transparent" title="No colour"></button></div>
            ${prop !== 'stroke' ? `<label class="lbl">Gradients</label><div class="grad-grid">${S.GRADIENTS.map(([a, b], i) => `<button data-g="${i}" style="background:linear-gradient(135deg,${a},${b})"></button>`).join('')}</div>` : ''}`;
        const set = v => {
            if (prop === 'bg') { const b = cvx().getObjects()[0]; if (b && b.wdRole === 'bg') { b.set('fill', v); cvx().requestRenderAll(); E.commit(); } }
            else if (prop === 'stroke') { E.active().forEach(x => { x.set('stroke', v); if (!x.strokeWidth && v !== 'transparent') x.set('strokeWidth', Math.max(2, Math.round(Math.min(x.getScaledWidth(), x.getScaledHeight()) * .02))); }); cvx().requestRenderAll(); E.commit(); }
            else E.setProp('fill', v);
            E.renderCtx();
        };
        el.onclick = e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.c) set(b.dataset.c);
            if (b.dataset.g) {
                const [a, c] = S.GRADIENTS[+b.dataset.g];
                if (prop === 'bg') { const D = E.D(); set(new fabric.Gradient(S.grad(a, c, D.w, D.h))); }
                else E.active().forEach(x => { const w = x.width || 100, h = x.height || 100; x.set('fill', new fabric.Gradient(S.grad(a, c, w, h))); x.dirty = true; cvx().requestRenderAll(); E.commit(); E.renderCtx(); });
            }
            if (b.id === 'eye') new window.EyeDropper().open().then(r => { set(r.sRGBHex); S.$('#ch', el).value = r.sRGBHex; }).catch(() => { });
        };
        S.$('#cc', el).oninput = S.debounce(e => { set(e.target.value); S.$('#ch', el).value = e.target.value; }, 30);
        S.$('#ch', el).onchange = e => { const v = e.target.value.trim(); if (/^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(v) || /^rgba?\(/.test(v)) set(v); };
    };

    // ── Fonts ───────────────────────────────────────────────────
    P.font = async (el, o, E) => {
        const t = E.active().find(E.isText);
        const cur = t ? t.fontFamily : '';
        const brand = await S.brand.get();
        const groups = ['sans', 'display', 'serif', 'script', 'hand', 'mono'];
        const names = { sans: 'Sans serif', display: 'Display', serif: 'Serif', script: 'Script', hand: 'Handwriting', mono: 'Monospace' };
        el.innerHTML = head('Font') + `<input class="inp search" id="fq" placeholder="Search fonts">
            <h4>Brand fonts</h4>${[...new Set(Object.values(brand.fonts))].map(f => `<button class="font-row ${f === cur ? 'on' : ''}" data-f="${f}" style="font-family:'${f}'">${f}</button>`).join('')}
            ${groups.map(g => `<h4>${names[g]}</h4>${S.FONTS.filter(f => f[1] === g).map(([f]) => `<button class="font-row ${f === cur ? 'on' : ''}" data-f="${f}" style="font-family:'${f}'">${f}</button>`).join('')}`).join('')}
            <h4>System</h4>${['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana'].map(f => `<button class="font-row ${f === cur ? 'on' : ''}" data-f="${f}" style="font-family:'${f}'">${f}</button>`).join('')}`;
        S.loadFonts(S.FONTS.map(f => f[0]));
        S.$('#fq', el).oninput = e => { const q = e.target.value.toLowerCase(); S.$$('.font-row', el).forEach(b => b.hidden = q && !b.dataset.f.toLowerCase().includes(q)); };
        el.onclick = async e => {
            const b = e.target.closest('[data-f]'); if (!b) return;
            await S.loadFont(b.dataset.f, 700);
            fabric.util.clearFabricFontCache(b.dataset.f);
            E.setProp('fontFamily', b.dataset.f);
            S.$$('.font-row', el).forEach(x => x.classList.toggle('on', x === b));
            E.renderCtx();
        };
    };

    // ── Text effects ────────────────────────────────────────────
    const FX = [['none', 'None'], ['shadow', 'Shadow'], ['lift', 'Lift'], ['hollow', 'Hollow'], ['outline', 'Outline'], ['echo', 'Echo'], ['neon', 'Neon'], ['glitch', 'Glitch'], ['highlight', 'Background']];
    function applyEffect(t, fx, glow) {
        const fs = t.fontSize, col = typeof t.fill === 'string' && t.fill !== 'transparent' ? t.fill : (t.wdBaseFill || '#111111');
        if (t.wdEffect === 'hollow' && t.wdBaseFill) t.set('fill', t.wdBaseFill);
        t.set({ shadow: null, stroke: null, strokeWidth: 0, textBackgroundColor: '' });
        const base = t.fill === 'transparent' ? (t.wdBaseFill || '#111') : t.fill;
        t.wdEffect = fx;
        if (fx === 'shadow') t.set('shadow', new fabric.Shadow({ color: 'rgba(0,0,0,.45)', blur: fs * .12, offsetX: fs * .06, offsetY: fs * .06 }));
        if (fx === 'lift') t.set('shadow', new fabric.Shadow({ color: 'rgba(0,0,0,.35)', blur: fs * .35, offsetX: 0, offsetY: fs * .1 }));
        if (fx === 'hollow') { t.wdBaseFill = base; t.set({ fill: 'transparent', stroke: base, strokeWidth: Math.max(1, fs * .03) }); }
        if (fx === 'outline') t.set({ stroke: '#111111', strokeWidth: Math.max(1, fs * .06), paintFirst: 'stroke' });
        if (fx === 'echo') t.set('shadow', new fabric.Shadow({ color: hexAlpha(base, .45), blur: 0, offsetX: fs * .08, offsetY: fs * .08 }));
        if (fx === 'neon') t.set('shadow', new fabric.Shadow({ color: glow || base, blur: fs * .45, offsetX: 0, offsetY: 0 }));
        if (fx === 'glitch') t.set('shadow', new fabric.Shadow({ color: 'rgba(0,229,255,.85)', blur: 0, offsetX: -fs * .05, offsetY: 0 }));
        if (fx === 'highlight') t.set('textBackgroundColor', '#ffde59');
        t.dirty = true;
    }
    const hexAlpha = (c, a) => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(c || ''); return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(0,0,0,${a})`; };
    S.applyEffect = applyEffect;
    P.effects = (el, o, E) => {
        const objs = E.active();
        const t = objs[0];
        if (!t) { el.innerHTML = head('Effects', 'Select an element first.'); return; }
        const text = E.isText(t);
        const sh = t.shadow || {};
        el.innerHTML = head('Effects') + (text ? `<div class="fx-grid">${FX.map(([k, l]) => `<button data-fx="${k}" class="${(t.wdEffect || 'none') === k ? 'on' : ''}"><span class="fx-prev fx-${k}">Ag</span><span>${l}</span></button>`).join('')}</div>` : '') + `
            <h4>Shadow</h4>
            <label class="check"><input type="checkbox" id="sh-on" ${t.shadow ? 'checked' : ''}> Drop shadow</label>
            <label class="lbl">Blur</label><input type="range" id="sh-b" min="0" max="120" value="${Math.round(sh.blur || 20)}">
            <label class="lbl">Distance</label><input type="range" id="sh-d" min="-60" max="60" value="${Math.round(sh.offsetY || 8)}">
            <label class="lbl">Colour</label><input type="color" id="sh-c" value="#000000"> <label class="lbl">Shadow strength</label><input type="range" id="sh-a" min="0" max="100" value="40">`;
        el.onclick = e => {
            const b = e.target.closest('[data-fx]'); if (!b) return;
            objs.filter(E.isText).forEach(x => applyEffect(x, b.dataset.fx));
            cvx().requestRenderAll(); E.commit(); P.effects(el, o, E);
        };
        const upd = () => {
            const on = S.$('#sh-on', el).checked;
            const c = S.$('#sh-c', el).value, a = +S.$('#sh-a', el).value / 100;
            objs.forEach(x => x.set('shadow', on ? new fabric.Shadow({ color: hexAlpha(c, a), blur: +S.$('#sh-b', el).value, offsetX: +S.$('#sh-d', el).value * .6, offsetY: +S.$('#sh-d', el).value }) : null));
            cvx().requestRenderAll(); E.commit();
        };
        ['sh-on', 'sh-b', 'sh-d', 'sh-c', 'sh-a'].forEach(id => S.$('#' + id, el).oninput = () => { if (id !== 'sh-on') S.$('#sh-on', el).checked = true; upd(); });
    };

    // ── Animate ─────────────────────────────────────────────────
    P.animate = (el, o, E) => {
        const cv = cvx();
        const objs = o.page ? cv.getObjects().filter(x => !E.isBg(x)) : E.active();
        const cur = objs[0] && objs[0].wdAnim || 'none';
        el.innerHTML = head(o.page ? 'Animate page' : 'Animate', o.page ? 'Animate every element on this page in sequence.' : 'Plays in Present mode and video downloads.') +
            `<div class="anim-grid">${S.ANIMS.map(([k, l]) => `<button data-an="${k}" class="${!o.page && cur === k ? 'on' : ''}"><span class="an-prev an-${k}">${S.I('sparkle')}</span><span>${l}</span></button>`).join('')}</div>
            <button class="btn wide" id="an-play">${S.I('play')} Preview page</button>`;
        el.onclick = e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.an) { objs.forEach(x => x.wdAnim = b.dataset.an === 'none' ? null : b.dataset.an); E.commit(); P.animate(el, o, E); S.toast(b.dataset.an === 'none' ? 'Animation removed' : 'Animation set — preview it with Present'); }
            if (b.id === 'an-play') { E.saveNow(); E.present(); }
        };
    };

    // ── Position ────────────────────────────────────────────────
    P.position = (el, o, E) => {
        const t = E.active()[0];
        if (!t) { el.innerHTML = head('Position', 'Select an element first.'); return; }
        const sel = E.canvas().getActiveObject();
        const b = sel.getBoundingRect(true, true);
        el.innerHTML = head('Position') + `
            <h4>Arrange</h4><div class="btn-grid">
                <button data-o="forward">${S.I('arrow-up')} Forward</button><button data-o="backward">${S.I('arrow-down')} Backward</button>
                <button data-o="front">${S.I('bring-to-front')} To front</button><button data-o="back">${S.I('send-to-back')} To back</button></div>
            <h4>Align to ${E.active().length > 1 ? 'selection' : 'page'}</h4><div class="btn-grid three">
                <button data-al="left">${S.I('align-start-vertical')} Left</button><button data-al="center">${S.I('align-center-vertical')} Centre</button><button data-al="right">${S.I('align-end-vertical')} Right</button>
                <button data-al="top">${S.I('align-start-horizontal')} Top</button><button data-al="middle">${S.I('align-center-horizontal')} Middle</button><button data-al="bottom">${S.I('align-end-horizontal')} Bottom</button></div>
            <h4>Size &amp; place</h4><div class="xywh">
                <label>X<input class="inp" data-p="x" type="number" value="${Math.round(b.left)}"></label><label>Y<input class="inp" data-p="y" type="number" value="${Math.round(b.top)}"></label>
                <label>W<input class="inp" data-p="w" type="number" value="${Math.round(sel.getScaledWidth())}"></label><label>H<input class="inp" data-p="h" type="number" value="${Math.round(sel.getScaledHeight())}"></label>
                <label>Rotate<input class="inp" data-p="r" type="number" value="${Math.round(sel.angle || 0)}"></label></div>
            <label class="check"><input type="checkbox" id="ratio" checked> Keep proportions</label>`;
        el.onclick = e => {
            const x = e.target.closest('button'); if (!x) return;
            if (x.dataset.o) E.order(x.dataset.o);
            if (x.dataset.al) E.align(x.dataset.al);
            P.position(el, o, E);
        };
        S.$$('[data-p]', el).forEach(inp => inp.onchange = () => {
            const v = +inp.value, s = E.canvas().getActiveObject(); if (!s || isNaN(v)) return;
            const bb = s.getBoundingRect(true, true);
            if (inp.dataset.p === 'x') s.set('left', s.left + v - bb.left);
            if (inp.dataset.p === 'y') s.set('top', s.top + v - bb.top);
            if (inp.dataset.p === 'w') { const k = v / s.getScaledWidth(); s.set('scaleX', s.scaleX * k); if (S.$('#ratio', el).checked) s.set('scaleY', s.scaleY * k); }
            if (inp.dataset.p === 'h') { const k = v / s.getScaledHeight(); s.set('scaleY', s.scaleY * k); if (S.$('#ratio', el).checked) s.set('scaleX', s.scaleX * k); }
            if (inp.dataset.p === 'r') s.rotate(v);
            s.setCoords(); E.canvas().requestRenderAll(); E.commit(); P.position(el, o, E);
        });
    };

    // ── PDF helper panel ────────────────────────────────────────
    P.pdf = (el, o, E) => {
        const D = E.D(), src = D.source || {};
        el.innerHTML = head('PDF editor', src.name ? S.esc(src.name) : '') + `
            ${src.mode === 'keep' ? `<p class="small">Your PDF is kept exactly as it was. Add text, signatures, images and highlights on top — they’re written onto the original when you download it as PDF.</p>` : `<p class="small">Click any text to edit it. Fonts are matched to the closest available ones. Drag to move, or delete anything you don’t need.</p>`}
            ${src.truncated ? `<p class="small warn">Only the first 60 pages were imported.</p>` : ''}
            <h4>Quick tools</h4>
            <div class="btn-grid">
                <button data-q="text">${S.I('type')} Add text</button>
                <button data-q="sign">${S.I('signature')} Signature</button>
                <button data-q="hl">${S.I('highlighter')} Highlight</button>
                <button data-q="white">${S.I('eraser')} White-out</button>
                <button data-q="check">${S.I('check')} Tick</button>
                <button data-q="cross">${S.I('x')} Cross</button>
                <button data-q="date">${S.I('calendar')} Date</button>
                <button data-q="img">${S.I('image-plus')} Image</button>
                <button data-q="draw">${S.I('pen-tool')} Draw</button>
                <button data-q="rect">${S.I('square')} Box</button>
            </div>
            <h4>Pages</h4><p class="dim small">Open the page strip below to reorder, duplicate or delete pages, or add blank ones.</p>
            <button class="btn wide" data-q="pages">${S.I('panel-bottom')} Show pages</button>
            <button class="btn primary wide" data-q="dl">${S.I('download')} Download PDF</button>`;
        el.onclick = async e => {
            const b = e.target.closest('[data-q]'); if (!b) return;
            const cv = cvx(), u = Math.min(D.w, D.h);
            switch (b.dataset.q) {
                case 'text': { const t = await E.addText('body', 'Type here', { fontFamily: 'Arial', fontSize: Math.round(u * .022), fill: '#111111' }); t.set('textAlign', 'left'); t.enterEditing(); t.selectAll(); break; }
                case 'sign': signature(E); break;
                case 'hl': { const r = E.addShape('rect', { fill: 'rgba(255,222,89,.45)' }); r.set({ width: u * .35, height: u * .03, wdName: 'Highlight' }); r.setCoords(); cv.requestRenderAll(); E.commit(); break; }
                case 'white': { const r = E.addShape('rect', { fill: '#ffffff' }); r.set({ width: u * .3, height: u * .04, wdName: 'White-out' }); r.setCoords(); cv.requestRenderAll(); E.commit(); break; }
                case 'check': E.addText('body', '✓', { fontSize: Math.round(u * .04), fontFamily: 'Arial', fill: '#111' }); break;
                case 'cross': E.addText('body', '✗', { fontSize: Math.round(u * .04), fontFamily: 'Arial', fill: '#111' }); break;
                case 'date': E.addText('body', new Date().toLocaleDateString(), { fontSize: Math.round(u * .02), fontFamily: 'Arial', fill: '#111' }); break;
                case 'img': { const f = await S.pickFile('image/*'); if (f[0]) E.addFile(f[0]); break; }
                case 'draw': E.openPanel('draw'); break;
                case 'rect': { const r = E.addShape('rect', { fill: 'transparent' }); r.set({ stroke: '#ff3131', strokeWidth: 3 }); cv.requestRenderAll(); E.commit(); break; }
                case 'pages': S.$('#ed').classList.add('pages-open'); E.renderPages(); setTimeout(E.relayout, 220); break;
                case 'dl': E.exportDialog(); break;
            }
        };
    };

    // Signature pad → transparent PNG on the page.
    async function signature(E) {
        const body = S.h(`<div><div class="seg" id="sg-mode"><button class="on" data-m="draw">Draw</button><button data-m="type">Type</button></div>
            <canvas id="sg" width="640" height="220" class="sig-pad"></canvas>
            <input class="inp" id="sg-t" placeholder="Type your name" hidden>
            <div class="row gap"><input type="color" id="sg-c" value="#1a2b6d"><button class="btn sm" id="sg-clear">Clear</button></div></div>`);
        let mode = 'draw';
        const c = S.$('#sg', body), ctx = c.getContext('2d');
        let drawing = false, any = false;
        const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
        c.onpointerdown = e => { drawing = true; any = true; c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); };
        c.onpointermove = e => { if (!drawing) return; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = S.$('#sg-c', body).value; ctx.lineTo(...pos(e)); ctx.stroke(); };
        c.onpointerup = () => { drawing = false; };
        S.$('#sg-clear', body).onclick = () => { ctx.clearRect(0, 0, c.width, c.height); any = false; };
        S.$('#sg-mode', body).onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; S.$$('#sg-mode button', body).forEach(x => x.classList.toggle('on', x === b)); c.hidden = mode !== 'draw'; S.$('#sg-t', body).hidden = mode !== 'type'; };
        await S.loadFont('Great Vibes');
        const v = await S.modal({ title: 'Add your signature', body, noFocus: true, actions: [{ label: 'Cancel' }, { label: 'Add', primary: true, value: () => mode }] });
        if (!v) return;
        if (v === 'type') {
            const name = S.$('#sg-t', body).value.trim(); if (!name) return;
            const D = E.D();
            E.addText('body', name, { fontFamily: 'Great Vibes', fontSize: Math.round(Math.min(D.w, D.h) * .05), fill: S.$('#sg-c', body).value });
            return;
        }
        if (!any) return;
        // Trim.
        const d = ctx.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        const o = document.createElement('canvas'); o.width = x1 - x0 + 8; o.height = y1 - y0 + 8; o.getContext('2d').drawImage(c, x0 - 4, y0 - 4, o.width, o.height, 0, 0, o.width, o.height);
        const img = await E.addImage(o.toDataURL('image/png'), { name: 'Signature', noFrame: true });
        img.scaleToWidth(Math.min(E.D().w * .25, o.width)); img.setCoords(); E.canvas().requestRenderAll(); E.commit();
    }
})();
