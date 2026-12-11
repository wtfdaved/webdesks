// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — the design editor (Fabric.js).
//
// One page is live on the canvas at a time; the others are kept as JSON in
// design.pages and shown in the page strip. Every change is committed to a
// per-page undo history and saved (IndexedDB, then the cloud for members).
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    const PROPS = ['wdRole', 'wdShape', 'wdName', 'wdAnim', 'wdChart', 'wdQR', 'wdLink', 'wdLocked', 'wdAdjust', 'wdPdfW', 'wdIcon', 'wdShapeKind', 'wdEffect',
        'selectable', 'evented', 'hoverCursor', 'lockMovementX', 'lockMovementY', 'lockScalingX', 'lockScalingY', 'lockRotation', 'hasControls', 'editable', 'strokeUniform', 'visible'];
    S.PROPS = PROPS;
    const isBg = o => o && (o.wdRole === 'bg' || o.wdRole === 'pdfbg' || o.wdRole === 'bgimg');
    const isText = o => o && /text/.test(o.type);
    const isImg = o => o && o.type === 'image';

    // ── Fabric defaults: the Studio look for handles ────────────
    function fabricDefaults() {
        if (fabric._wdSet) return; fabric._wdSet = true;
        S.installVignette();
        fabric.textureSize = 4096;
        Object.assign(fabric.Object.prototype, {
            transparentCorners: false, cornerColor: '#ffffff', cornerStrokeColor: '#5b7bff', borderColor: '#5b7bff', cornerStyle: 'circle',
            cornerSize: 11, padding: 2, borderScaleFactor: 1.6, rotatingPointOffset: 30
        });
        fabric.Object.prototype.controls.mtr.offsetY = -28;
        fabric.Textbox.prototype.controls = Object.assign({}, fabric.Textbox.prototype.controls);
        fabric.Object.NUM_FRACTION_DIGITS = 3;
        // Fabric 5 can leave `styles` undefined on text loaded from JSON,
        // which breaks toObject(); always keep an object there.
        const toObj = fabric.Text.prototype.toObject;
        fabric.Text.prototype.toObject = function (p) { if (!this.styles) this.styles = {}; return toObj.call(this, p); };
        [fabric.Text, fabric.Textbox].forEach(K => {
            const initDim = K.prototype.initDimensions;
            K.prototype.initDimensions = function () { if (!this.styles) this.styles = {}; return initDim.call(this); };
        });
    }

    // ── Rendering page JSON off-screen (thumbs, export, present) ─
    const enliven = objs => new Promise(res => fabric.util.enlivenObjects(objs, res, ''));
    const fontsOf = objs => { const f = new Set(); const walk = o => { if (o.fontFamily) f.add(o.fontFamily); (o.objects || []).forEach(walk); }; objs.forEach(walk); return Array.from(f); };
    S.fontsOf = fontsOf;
    S.loadPageObjects = async (pj, opts = {}) => {
        let objs = (pj.objects || []);
        if (opts.overlay) objs = objs.filter(o => !isBg(o));
        await S.loadFonts(fontsOf(objs));
        const live = await enliven(JSON.parse(JSON.stringify(objs)));
        live.forEach(o => { if (o.type === 'image' && o.wdAdjust && !o.filters.length) S.applyAdjust(o); });
        return live;
    };
    S.renderPageJSON = async (pj, w, h, opts = {}) => {
        fabricDefaults();
        const sc = new fabric.StaticCanvas(null, { width: w, height: h, enableRetinaScaling: false, renderOnAddRemove: false });
        const objs = await S.loadPageObjects(pj, opts);
        if (opts.transparent) objs.forEach(o => { if (o.wdRole === 'bg') o.visible = false; });
        objs.forEach(o => sc.add(o));
        if (opts.format === 'jpeg' && !opts.overlay) sc.backgroundColor = '#ffffff';
        if (opts.at != null) S.animateFrame(sc, opts.at, w, h);
        sc.renderAll();
        const out = opts.canvas ? sc : sc.toDataURL({ format: opts.format || 'png', quality: opts.quality || .92, multiplier: opts.multiplier || 1, enableRetinaScaling: false });
        if (!opts.canvas) sc.dispose();
        return out;
    };

    // ── Animations (present mode + video export) ────────────────
    S.ANIMS = [['none', 'None'], ['fade', 'Fade'], ['rise', 'Rise'], ['pan', 'Pan'], ['pop', 'Pop'], ['tumble', 'Tumble'], ['drift', 'Drift'], ['wipe', 'Wipe'], ['typewriter', 'Typewriter'], ['breathe', 'Breathe'], ['bounce', 'Bounce']];
    const ease = p => 1 - Math.pow(1 - p, 3);
    S.prepareAnim = (sc) => {
        let k = 0;
        sc.getObjects().forEach(o => {
            o._base = { left: o.left, top: o.top, opacity: o.opacity, scaleX: o.scaleX, scaleY: o.scaleY, angle: o.angle, text: o.text, center: o.getCenterPoint() };
            if (o.wdAnim && o.wdAnim !== 'none') o._delay = (k++) * .14;
        });
    };
    S.animateFrame = (sc, t, W, H) => {
        if (!sc._wdPrepared) { S.prepareAnim(sc); sc._wdPrepared = true; }
        sc.getObjects().forEach(o => {
            const b = o._base; if (!b) return;
            o.set({ left: b.left, top: b.top, opacity: b.opacity, scaleX: b.scaleX, scaleY: b.scaleY, angle: b.angle });
            if (isText(o) && b.text != null && o.text !== b.text) { o.set('text', b.text); }
            const a = o.wdAnim; if (!a || a === 'none') return;
            const dur = a === 'drift' ? 1.6 : a === 'typewriter' ? Math.max(.6, (b.text || '').length * .04) : .75;
            const raw = S.clamp((t - (o._delay || 0)) / dur, 0, 1), p = ease(raw);
            if (a === 'breathe') { const s = 1 + .035 * Math.sin(t * 2.4); o.set({ scaleX: b.scaleX * s, scaleY: b.scaleY * s }); o.setPositionByOrigin(b.center, 'center', 'center'); return; }
            if (a === 'typewriter' && isText(o)) { o.set('text', (b.text || '').slice(0, Math.round((b.text || '').length * raw))); return; }
            o.set('opacity', b.opacity * (a === 'wipe' ? 1 : p));
            if (a === 'rise') o.set('top', b.top + (1 - p) * H * .06);
            if (a === 'drift') o.set('top', b.top + (1 - p) * H * .03);
            if (a === 'pan') o.set('left', b.left - (1 - p) * W * .08);
            if (a === 'pop' || a === 'bounce') {
                const s = a === 'bounce' ? (raw < 1 ? .5 + .5 * p + Math.sin(raw * Math.PI) * .12 : 1) : .6 + .4 * p;
                o.set({ scaleX: b.scaleX * s, scaleY: b.scaleY * s }); o.setPositionByOrigin(b.center, 'center', 'center');
            }
            if (a === 'tumble') { o.set('angle', b.angle - (1 - p) * 30); o.setPositionByOrigin(b.center, 'center', 'center'); }
            if (a === 'wipe') { o.set('opacity', b.opacity * Math.min(1, p * 1.4)); o.set('left', b.left - (1 - p) * 20); }
        });
    };
    S.animLength = (pj) => {
        const objs = (pj.objects || []).filter(o => o.wdAnim && o.wdAnim !== 'none');
        return objs.length ? objs.length * .14 + 1.6 : 0;
    };

    // ═══════════════════════════════════════════════════════════
    const E = S.editor = {};
    let cv = null;           // fabric.Canvas
    let D = null;            // the design
    let hist = [];           // per page {stack, i}
    let loading = false;
    let clip = null;
    const thumbs = new Map(); // page index → dataURL

    E.open = async (design, opts = {}) => {
        fabricDefaults();
        D = E.design = design;
        D.pages = D.pages && D.pages.length ? D.pages : S.blankPages(D.w, D.h);
        hist = D.pages.map(() => ({ stack: [], i: -1 }));
        thumbs.clear();
        E.page = 0; E.zoom = 1; E.fitMode = true; E.panel = opts.panel || (D.source && D.source.type === 'pdf' ? 'pdf' : 'templates');
        renderShell();
        await loadPage(0);
        if (opts.select === 'first-image') {
            const img = cv.getObjects().find(isImg);
            if (img) { cv.setActiveObject(img); cv.requestRenderAll(); }
        }
        // Phones: start with the page visible; the default panel would cover it.
        openPanel(innerWidth < 900 && !opts.panel && E.panel === 'templates' ? null : E.panel);
        renderPages();
        if (opts.after) await opts.after(E);
    };
    E.close = () => {
        if (!cv) return;
        E.saveNow();
        window.removeEventListener('resize', onResize);
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('paste', onPaste);
        document.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', endSpace);
        if (stageObserver) { stageObserver.disconnect(); stageObserver = null; }
        spaceDown = false; panning = null; hovered = null; badge = null; pinch = null;
        try { cv.dispose(); } catch (e) { }
        cv = null; D = null;
    };
    E.canvas = () => cv;

    // ── Shell ───────────────────────────────────────────────────
    const RAIL = [
        ['templates', 'layout-template', 'Design'], ['elements', 'shapes', 'Elements'], ['text', 'type', 'Text'], ['uploads', 'cloud-upload', 'Uploads'],
        ['photo', 'image', 'Photo'], ['draw', 'pen-tool', 'Draw'], ['apps', 'layout-grid', 'Apps'], ['brand', 'palette', 'Brand'], ['background', 'paint-bucket', 'Background'], ['layers', 'layers', 'Layers']
    ];
    function renderShell() {
        const app = S.$('#app');
        app.innerHTML = `<div class="ed" id="ed">
            <header class="ed-bar">
                <button class="icon-btn" data-a="home" title="Home">${S.I('chevron-left')}</button>
                <a class="brand sm" href="#/" title="Studio home"><span class="logo">S</span></a>
                <div class="menu-wrap"><button class="btn ghost sm" data-a="file-menu">File ${S.I('chevron-down', 'sm')}</button></div>
                <button class="btn ghost sm" data-a="resize">${S.I('scaling')}<span class="hide-sm">Resize</span></button>
                <span class="sep"></span>
                <button class="icon-btn" data-a="undo" title="Undo (Ctrl+Z)">${S.I('undo-2')}</button>
                <button class="icon-btn" data-a="redo" title="Redo (Ctrl+Shift+Z)">${S.I('redo-2')}</button>
                <span class="save-state" id="save-state" title="">${S.I('cloud')}</span>
                <input class="title-inp" id="title-inp" value="${S.esc(D.title || 'Untitled design')}" aria-label="Design title" maxlength="120">
                <span class="grow"></span>
                <span class="dim hide-sm" id="ed-size">${D.w} × ${D.h} px</span>
                <button class="btn ghost sm" data-a="present">${S.I('play')}<span class="hide-sm">Present</span></button>
                <button class="btn primary sm" data-a="export">${S.I('download')}<span>Download</span></button>
            </header>
            <nav class="ed-rail" aria-label="Tools">${RAIL.map(([id, ic, l]) => `<button data-panel="${id}">${S.I(ic)}<span>${l}</span></button>`).join('')}</nav>
            <aside class="ed-panel" id="panel"></aside>
            <main class="ed-main">
                <div class="ed-ctx" id="ctx"></div>
                <div class="ed-stage" id="stage"><canvas id="cv"></canvas><div class="drop-hint">Drop images or a PDF</div></div>
                <footer class="ed-foot">
                    <button class="btn ghost sm" data-a="toggle-pages">${S.I('panel-bottom')} Pages <b id="pg-n"></b></button>
                    <span class="grow"></span>
                    <span class="dim hide-sm" id="sel-info"></span>
                    <button class="icon-btn" data-a="zoom-out" title="Zoom out">${S.I('minus')}</button>
                    <input type="range" id="zoom" min="10" max="400" value="100" aria-label="Zoom">
                    <button class="icon-btn" data-a="zoom-in" title="Zoom in">${S.I('plus')}</button>
                    <button class="btn ghost sm" data-a="fit" id="zoom-lbl" title="Zoom options">100%</button>
                    <button class="icon-btn" data-a="shortcuts" title="Keyboard shortcuts">${S.I('keyboard')}</button>
                </footer>
                <div class="ed-pages" id="pages"></div>
            </main>
        </div>`;
        const el = S.$('#cv');
        const stage = S.$('#stage');
        cv = new fabric.Canvas(el, { width: stage.clientWidth, height: stage.clientHeight, preserveObjectStacking: true, stopContextMenu: true, fireRightClick: true, selectionColor: 'rgba(91,123,255,.08)', selectionBorderColor: '#5b7bff', selectionLineWidth: 1.2, targetFindTolerance: 4, enableRetinaScaling: true });
        E.cv = cv;
        bindCanvas();
        bindShell();
        updateSaveState();
        S.cloud.on(updateSaveState);
    }

    function updateSaveState() {
        const el = S.$('#save-state'); if (!el) return;
        const st = S.cloud.status;
        el.innerHTML = S.I(st === 'syncing' ? 'refresh-cw' : st === 'synced' || st === 'idle' ? 'cloud' : 'hard-drive');
        el.className = 'save-state ' + st;
        el.title = S.cloud.label();
    }

    // ── Page loading / saving ───────────────────────────────────
    function serialize() {
        const objs = cv.getObjects().filter(o => !o._wdTemp).map(o => o.toObject(PROPS));
        const prev = D.pages[E.page] || {};
        const out = { version: '5.3.0', objects: objs };
        ['wdPdfPage', 'wdDur', 'wdTrans', 'wdNotes'].forEach(k => { if (prev[k] != null) out[k] = prev[k]; });
        return out;
    }
    async function loadPage(i, json) {
        loading = true;
        cv.discardActiveObject();
        cv.clear();
        const pj = json || D.pages[i];
        E.page = i;
        const objs = await S.loadPageObjects(pj);
        objs.forEach(o => { cv.add(o); applyLock(o); });
        fabric.util.clearFabricFontCache && fabric.util.clearFabricFontCache();
        objs.forEach(o => isText(o) && o.initDimensions && (o.initDimensions(), o.setCoords()));
        S.fitPdfText(cv);
        cv.clipPath = new fabric.Rect({ left: 0, top: 0, width: D.w, height: D.h, absolutePositioned: true });
        relayout(); // keeps your zoom across undo, redo and page changes
        loading = false;
        if (!json && hist[i].i < 0) snapshot();
        cv.requestRenderAll();
        renderCtx(); renderPageInfo();
        if (E.panel === 'layers' || E.panel === 'background') openPanel(E.panel);
    }
    E.loadPage = async i => { if (i === E.page) return; commitPage(); await loadPage(i); renderPages(); };
    function commitPage() { if (cv && D) D.pages[E.page] = serialize(); }

    function snapshot() {
        const h = hist[E.page];
        const s = JSON.stringify(serialize());
        if (h.stack[h.i] === s) return;
        h.stack = h.stack.slice(0, h.i + 1); h.stack.push(s);
        if (h.stack.length > 80) h.stack.shift();
        h.i = h.stack.length - 1;
        updateUndo();
    }
    const commit = S.debounce(() => { if (loading || !cv) return; snapshot(); E.save(); thumbLater(); }, 180);
    E.commit = commit;
    function updateUndo() {
        const h = hist[E.page]; if (!h) return;
        const u = S.$('[data-a="undo"]'), r = S.$('[data-a="redo"]');
        if (u) u.disabled = h.i <= 0; if (r) r.disabled = h.i >= h.stack.length - 1;
    }
    E.undo = async () => { const h = hist[E.page]; if (h.i <= 0) return; h.i--; await loadPage(E.page, JSON.parse(h.stack[h.i])); E.save(); thumbLater(); updateUndo(); };
    E.redo = async () => { const h = hist[E.page]; if (h.i >= h.stack.length - 1) return; h.i++; await loadPage(E.page, JSON.parse(h.stack[h.i])); E.save(); thumbLater(); updateUndo(); };

    E.save = S.debounce(() => E.saveNow(), 700);
    E.saveNow = async () => {
        if (!D || !cv) return;
        commitPage();
        const d = D; // the editor may close while this save finishes
        d.updatedAt = Date.now();
        d.title = (S.$('#title-inp') && S.$('#title-inp').value.trim()) || d.title || 'Untitled design';
        try {
            if (E.page === 0) d.thumb = pageThumbNow(360, 'jpeg');
            else if (!d.thumb) d.thumb = await S.renderPageJSON(d.pages[0], d.w, d.h, { multiplier: 360 / d.w, format: 'jpeg', quality: .75 });
            await S.db.put('designs', JSON.parse(JSON.stringify(d)));
            S.cloud.push(d);
        } catch (e) {
            console.warn(e);
            S.toast(/quota|full/i.test(e && e.message || '') ? 'Your browser storage is full — delete old designs or uploads.' : 'Could not save on this device.');
        }
    };
    // Thumbnail of the live page, synchronously.
    function pageThumbNow(width, format) {
        const vpt = cv.viewportTransform.slice();
        // toDataURL never draws selection handles, so the selection can stay.
        cv.viewportTransform = [1, 0, 0, 1, 0, 0];
        try { return cv.toDataURL({ left: 0, top: 0, width: D.w, height: D.h, multiplier: width / D.w, format, quality: .75, enableRetinaScaling: false }); }
        finally { cv.viewportTransform = vpt; }
    }
    async function pageThumb(i, width, format = 'png') {
        if (i === E.page && cv) return pageThumbNow(width, format);
        return S.renderPageJSON(D.pages[i], D.w, D.h, { multiplier: width / D.w, format, quality: .75 });
    }
    const thumbLater = S.debounce(async () => {
        if (!cv) return;
        thumbs.set(E.page, await pageThumb(E.page, 160, 'jpeg'));
        const im = S.$(`#pages [data-pg="${E.page}"] img`); if (im) im.src = thumbs.get(E.page);
    }, 900);

    // Render a page for export (by index); used by PDF export and downloads.
    E.renderForExport = async (i, opts = {}) => {
        commitPage();
        return S.renderPageJSON(D.pages[i], D.w, D.h, opts);
    };

    // ── Zoom & viewport ─────────────────────────────────────────
    // E.fitMode: the view follows the stage size (page fitted). Any manual
    // zoom or pan turns it off, so panels, resizes and undo keep your view.
    E.fitMode = true;
    function fit() {
        const st = S.$('#stage'); if (!st || !cv) return;
        cv.setDimensions({ width: st.clientWidth, height: st.clientHeight });
        const z = Math.max(.02, Math.min((st.clientWidth - 64) / D.w, (st.clientHeight - 64) / D.h));
        setView(z, (st.clientWidth - D.w * z) / 2, (st.clientHeight - D.h * z) / 2);
        E.fitMode = true;
    }
    E.fit = fit;
    // Set zoom + pan in one go, keeping part of the page on screen.
    function setView(z, x, y) {
        z = S.clamp(z, .02, 8);
        const vw = cv.getWidth(), vh = cv.getHeight(), pw = D.w * z, ph = D.h * z;
        // At least this much of the page stays visible on each axis.
        const mx = Math.min(80, pw), my = Math.min(80, ph);
        x = S.clamp(x, mx - pw, vw - mx); y = S.clamp(y, my - ph, vh - my);
        cv.setViewportTransform([z, 0, 0, z, x, y]);
        E.zoom = z; E.fitMode = false;
        const zl = S.$('#zoom-lbl'), zr = S.$('#zoom');
        if (zl) zl.textContent = Math.round(z * 100) + '%';
        if (zr) zr.value = Math.round(z * 100);
        cv.requestRenderAll();
    }
    // Zoom around a screen point (default: the middle of the stage).
    function setZoom(z, _center, point) {
        z = S.clamp(z, .02, 8);
        const v = cv.viewportTransform;
        const p = point || new fabric.Point(cv.getWidth() / 2, cv.getHeight() / 2);
        const k = z / v[0];
        setView(z, p.x - (p.x - v[4]) * k, p.y - (p.y - v[5]) * k);
    }
    E.setZoom = setZoom;
    function panBy(dx, dy) { const v = cv.viewportTransform; setView(v[0], v[4] + dx, v[5] + dy); }
    // Zoom presets for the zoom menu.
    function zoomTo(how) {
        const st = S.$('#stage'); if (!st) return;
        const W = st.clientWidth, H = st.clientHeight;
        if (how === 'fit') return fit();
        if (how === 'width') { const z = (W - 64) / D.w; return setView(z, (W - D.w * z) / 2, 32); }
        if (how === 'sel') {
            const o = cv.getActiveObject();
            if (!o || isBg(o)) return S.toast('Select something to zoom to it.');
            const b = o.getBoundingRect(true, true);
            const z = S.clamp(Math.min((W - 160) / Math.max(1, b.width), (H - 160) / Math.max(1, b.height)), .02, 4);
            return setView(z, W / 2 - (b.left + b.width / 2) * z, H / 2 - (b.top + b.height / 2) * z);
        }
        const z = +how; setView(z, (W - D.w * z) / 2, (H - D.h * z) / 2);
    }
    E.zoomTo = zoomTo;
    // The stage changed size (panel opened, window resized): keep the
    // user's zoom and keep the same spot in the middle, unless fitted.
    function relayout() {
        const st = S.$('#stage'); if (!st || !cv || !D) return;
        if (E.fitMode) return fit();
        const ow = cv.getWidth(), oh = cv.getHeight();
        if (ow === st.clientWidth && oh === st.clientHeight) return;
        cv.setDimensions({ width: st.clientWidth, height: st.clientHeight });
        const v = cv.viewportTransform;
        setView(v[0], v[4] + (st.clientWidth - ow) / 2, v[5] + (st.clientHeight - oh) / 2);
    }
    E.relayout = relayout;
    const onResize = S.debounce(() => { if (cv) relayout(); }, 120);

    // ── Canvas events ───────────────────────────────────────────
    let guides = [];
    function bindCanvas() {
        cv.on('object:modified', () => { commit(); renderCtx(); });
        cv.on('object:added', e => { if (!loading && !e.target._wdTemp) commit(); });
        cv.on('object:removed', e => { if (!loading && !e.target._wdTemp) commit(); });
        cv.on('text:changed', () => commit());
        cv.on('path:created', e => { e.path.set({ wdName: 'Drawing', strokeUniform: false }); commit(); });
        cv.on('selection:created', () => renderCtx());
        cv.on('selection:updated', () => renderCtx());
        cv.on('selection:cleared', () => { renderCtx(); if (['photo', 'effects', 'animate', 'position', 'font', 'color', 'chart', 'qr', 'mask'].includes(E.panel)) openPanel('templates'); });
        cv.on('text:editing:entered', () => renderCtx());
        cv.on('text:editing:exited', e => { const t = e.target; if (t && !t.text.trim()) cv.remove(t); renderCtx(); });
        cv.on('mouse:dblclick', e => {
            const t = e.target;
            if (t && t.wdChart) openPanel('chart'); else if (t && t.wdQR) openPanel('qr');
            else if (t && isImg(t) && !isBg(t)) E.crop();
            else if (t && t.wdRole === 'frame') E.fillFrame(t);
        });
        cv.on('mouse:down', e => {
            if (e.e.button === 2 || e.button === 3) { showContext(e); return; }
            if (!e.target || e.target.wdRole === 'bg' || e.target.wdRole === 'pdfbg') hideMenus();
            if (spaceDown || e.e.button === 1 || E.handTool) { panning = { x: e.e.clientX, y: e.e.clientY }; cv.selection = false; cv.setCursor('grabbing'); }
        });
        cv.on('mouse:move', e => {
            if (!panning) return;
            panBy(e.e.clientX - panning.x, e.e.clientY - panning.y);
            panning = { x: e.e.clientX, y: e.e.clientY };
        });
        cv.on('mouse:up', () => {
            if (panning) { panning = null; cv.selection = !cv.isDrawingMode; cv.setCursor(spaceDown ? 'grab' : cv.defaultCursor); }
            if (guides.length || badge) { guides = []; badge = null; cv.requestRenderAll(); }
        });
        cv.on('mouse:wheel', e => {
            const ev = e.e;
            if (ev.ctrlKey || ev.metaKey) {
                setZoom(E.zoom * Math.pow(0.998, ev.deltaY), false, new fabric.Point(ev.offsetX, ev.offsetY));
            } else {
                panBy(-ev.deltaX, -ev.deltaY);
            }
            ev.preventDefault(); ev.stopPropagation();
        });
        cv.on('object:moving', e => { snap(e); setBadge(e.target, 'move'); });
        cv.on('object:scaling', e => { updateSelInfo(); setBadge(e.target, 'size'); });
        cv.on('object:resizing', e => setBadge(e.target, 'size'));
        cv.on('object:rotating', e => { const o = e.target; if (o && e.e.shiftKey) o.set('angle', Math.round(o.angle / 15) * 15); updateSelInfo(); setBadge(o, 'angle'); });
        bindViewExtras();
        // Fabric also fires before/after:render when it renders into a
        // temporary canvas for toDataURL (thumbnails on every save), with a
        // temporary viewport. Only paint the page backdrop and guides onto
        // the live canvas, or stray white boxes are left on the stage.
        const liveCtx = e => !e || !e.ctx || e.ctx === cv.getContext();
        cv.on('before:render', e => {
            if (!liveCtx(e)) return;
            const ctx = cv.getContext(), v = cv.viewportTransform;
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            const r = window.devicePixelRatio || 1;
            ctx.scale(r, r);
            ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 8;
            ctx.fillStyle = '#ffffff';
            const x = v[4], y = v[5], w = D.w * v[0], h = D.h * v[3];
            ctx.fillRect(x, y, w, h);
            ctx.shadowColor = 'transparent';
            // Checkerboard shows through transparent backgrounds.
            const bgo = cv.getObjects()[0];
            if (bgo && bgo.wdRole === 'bg' && (!bgo.fill || bgo.fill === 'transparent' || !bgo.visible)) {
                const s = 12; ctx.fillStyle = '#e8e8e8';
                ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
                for (let yy = 0; yy < h; yy += s) for (let xx = (yy / s % 2) * s; xx < w; xx += s * 2) ctx.fillRect(x + xx, y + yy, s, s);
            }
            ctx.restore();
        });
        cv.on('after:render', e => {
            if (!liveCtx(e) || !guides.length) return;
            const ctx = cv.getContext(), v = cv.viewportTransform, r = window.devicePixelRatio || 1;
            ctx.save(); ctx.setTransform(r, 0, 0, r, 0, 0);
            ctx.strokeStyle = '#ff3eb5'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
            guides.forEach(g => {
                ctx.beginPath();
                if (g.x != null) { const x = g.x * v[0] + v[4]; ctx.moveTo(x, v[5] - 2000); ctx.lineTo(x, v[5] + D.h * v[3] + 2000); }
                else { const y = g.y * v[3] + v[5]; ctx.moveTo(v[4] - 2000, y); ctx.lineTo(v[4] + D.w * v[0] + 2000, y); }
                ctx.stroke();
            });
            ctx.restore();
        });
        // Drag & drop files onto the page.
        const stage = S.$('#stage');
        stage.addEventListener('dragover', e => { e.preventDefault(); stage.classList.add('drag'); });
        stage.addEventListener('dragleave', () => stage.classList.remove('drag'));
        stage.addEventListener('drop', async e => {
            e.preventDefault(); stage.classList.remove('drag');
            const p = cv.getPointer(e);
            const assetId = e.dataTransfer.getData('text/x-wd-asset');
            const target = cv.getObjects().slice().reverse().find(o => o.wdRole === 'frame' && o.containsPoint(new fabric.Point(e.offsetX, e.offsetY)));
            if (assetId) { const a = await S.db.get('assets', assetId); if (a) addImage(a.url, { at: p, frame: target }); return; }
            const files = Array.from(e.dataTransfer.files || []);
            for (const f of files) await E.addFile(f, { at: p, frame: target });
        });
    }

    let spaceDown = false, panning = null;
    let hovered = null;  // element under the pointer (outlined)
    let badge = null;    // { o, kind } while moving / resizing / rotating
    let pinch = null;    // two-finger touch gesture in progress

    const setBadge = (o, kind) => { if (o) badge = { o, kind }; };
    function badgeText(o, kind) {
        if (kind === 'angle') return `${Math.round(((o.angle % 360) + 360) % 360)}°`;
        if (kind === 'size') return `${Math.round(o.getScaledWidth())} × ${Math.round(o.getScaledHeight())}`;
        const b = o.getBoundingRect(true, true);
        return `x ${Math.round(b.left)}  ·  y ${Math.round(b.top)}`;
    }

    // Hover outline, live size badge and two-finger pinch/pan on touch.
    function bindViewExtras() {
        cv.on('mouse:over', e => {
            const t = e.target;
            if (!t || isBg(t) || t._wdTemp || t === hovered) return;
            hovered = t; cv.requestRenderAll();
        });
        cv.on('mouse:out', e => { if (hovered && e.target === hovered) { hovered = null; cv.requestRenderAll(); } });
        cv.on('mouse:down', () => { if (hovered) { hovered = null; cv.requestRenderAll(); } });
        cv.on('after:render', e => {
            // Only draw on the live canvas, never into toDataURL renders.
            if (e && e.ctx && e.ctx !== cv.getContext()) return;
            const showHover = hovered && hovered.canvas === cv && hovered.visible && !cv.isDrawingMode && !E.cropping && !panning && !pinch
                && !cv._currentTransform && !active().includes(hovered);
            if (!showHover && !badge) return;
            const ctx = cv.getContext(), v = cv.viewportTransform, r = window.devicePixelRatio || 1;
            ctx.save(); ctx.setTransform(r, 0, 0, r, 0, 0);
            if (showHover) {
                const c = hovered.calcACoords();
                const pts = [c.tl, c.tr, c.br, c.bl].map(p => fabric.util.transformPoint(p, v));
                ctx.strokeStyle = '#5b7bff'; ctx.lineWidth = 1.5;
                ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.stroke();
            }
            if (badge && badge.o.canvas === cv) {
                const o = badge.o, txt = badgeText(o, badge.kind);
                const b = o.getBoundingRect(true, true);
                ctx.font = '600 12px Inter, system-ui, sans-serif';
                const w = ctx.measureText(txt).width + 16, h = 22;
                let x = (b.left + b.width / 2) * v[0] + v[4] - w / 2, y = (b.top + b.height) * v[3] + v[5] + 14;
                x = S.clamp(x, 6, cv.getWidth() - w - 6); y = S.clamp(y, 6, cv.getHeight() - h - 6);
                ctx.fillStyle = 'rgba(24,21,19,.9)';
                ctx.beginPath();
                if (ctx.roundRect) ctx.roundRect(x, y, w, h, 7); else ctx.rect(x, y, w, h);
                ctx.fill();
                ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
                ctx.fillText(txt, x + w / 2, y + h / 2 + .5);
            }
            ctx.restore();
        });

        // Two fingers: pinch to zoom, drag to pan. One finger stays Fabric's.
        const wrap = cv.wrapperEl;
        const pts = t => { const rc = cv.upperCanvasEl.getBoundingClientRect(); return [0, 1].map(i => ({ x: t[i].clientX - rc.left, y: t[i].clientY - rc.top })); };
        const stop = e => { e.preventDefault(); e.stopPropagation(); };
        wrap.addEventListener('touchstart', e => {
            if (e.touches.length !== 2 || cv.isDrawingMode) return;
            stop(e);
            // Cancel whatever the first finger started (a drag or a lasso).
            if (cv._currentTransform && cv._currentTransform.original) { const t = cv._currentTransform; t.target.set(t.original); t.target.setCoords(); }
            cv._currentTransform = null; cv._groupSelector = null; guides = []; badge = null; hovered = null;
            const [a, b] = pts(e.touches), v = cv.viewportTransform;
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: v[0], world: { x: (mid.x - v[4]) / v[0], y: (mid.y - v[5]) / v[3] } };
        }, { capture: true, passive: false });
        wrap.addEventListener('touchmove', e => {
            if (!pinch) return;
            stop(e);
            if (e.touches.length < 2) return; // wait for the last finger to lift
            const [a, b] = pts(e.touches);
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            const z = S.clamp(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, .02, 8);
            setView(z, mid.x - pinch.world.x * z, mid.y - pinch.world.y * z);
        }, { capture: true, passive: false });
        const end = e => {
            if (!pinch) return;
            if (e.touches.length) { stop(e); return; }
            pinch = null; cv.requestRenderAll();
        };
        wrap.addEventListener('touchend', end, { capture: true, passive: false });
        wrap.addEventListener('touchcancel', end, { capture: true, passive: false });
    }

    function snap(e) {
        const o = e.target; guides = [];
        if (e.e.altKey || o.lockMovementX) return updateSelInfo();
        const th = 6 / E.zoom;
        const b = o.getBoundingRect(true, true);
        const xs = [[b.left, 0], [b.left + b.width / 2, b.width / 2], [b.left + b.width, b.width]];
        const ys = [[b.top, 0], [b.top + b.height / 2, b.height / 2], [b.top + b.height, b.height]];
        const tx = [0, D.w / 2, D.w], ty = [0, D.h / 2, D.h];
        cv.getObjects().forEach(x => {
            if (x === o || isBg(x) || !x.visible || (o.type === 'activeSelection' && o.contains(x))) return;
            const r = x.getBoundingRect(true, true);
            tx.push(r.left, r.left + r.width / 2, r.left + r.width); ty.push(r.top, r.top + r.height / 2, r.top + r.height);
        });
        let best = null;
        xs.forEach(([v, off]) => tx.forEach(t => { const d = Math.abs(v - t); if (d < th && (!best || d < best.d)) best = { d, t, off }; }));
        if (best) { o.set('left', o.left + (best.t - best.off - b.left)); guides.push({ x: best.t }); }
        best = null;
        ys.forEach(([v, off]) => ty.forEach(t => { const d = Math.abs(v - t); if (d < th && (!best || d < best.d)) best = { d, t, off }; }));
        if (best) { o.set('top', o.top + (best.t - best.off - b.top)); guides.push({ y: best.t }); }
        o.setCoords();
        updateSelInfo();
    }
    function updateSelInfo() {
        const el = S.$('#sel-info'); if (!el) return;
        const o = cv.getActiveObject();
        if (!o) { el.textContent = ''; return; }
        const b = o.getBoundingRect(true, true);
        el.textContent = `x ${Math.round(b.left)}  y ${Math.round(b.top)}  ·  ${Math.round(b.width)} × ${Math.round(b.height)}${o.angle ? '  ·  ' + Math.round(o.angle) + '°' : ''}`;
    }

    function applyLock(o) {
        if (isBg(o)) { o.set({ selectable: false, evented: o.wdRole === 'bg' ? true : false, hoverCursor: 'default', hasControls: false, lockMovementX: true, lockMovementY: true }); if (o.wdRole === 'bg') o.set({ selectable: false }); return; }
        const l = !!o.wdLocked;
        o.set({ lockMovementX: l, lockMovementY: l, lockScalingX: l, lockScalingY: l, lockRotation: l, hasControls: !l, editable: isText(o) ? !l : o.editable });
    }

    // ── Shell events ────────────────────────────────────────────
    function bindShell() {
        const ed = S.$('#ed');
        ed.addEventListener('click', e => {
            const p = e.target.closest('[data-panel]');
            if (p) { openPanel(E.panel === p.dataset.panel && !S.$('#ed').classList.contains('no-panel') ? null : p.dataset.panel); return; }
            const a = e.target.closest('[data-a]');
            if (a && ACTIONS[a.dataset.a]) ACTIONS[a.dataset.a](a, e);
        });
        S.$('#title-inp').addEventListener('input', () => E.save());
        S.$('#title-inp').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
        S.$('#zoom').addEventListener('input', e => setZoom(+e.target.value / 100));
        window.addEventListener('resize', onResize);
        document.addEventListener('keydown', onKey);
        document.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', endSpace);
        document.addEventListener('paste', onPaste);
        stageObserver = new ResizeObserver(onResize);
        stageObserver.observe(S.$('#stage'));
    }

    const ACTIONS = {
        home: () => S.go('#/'),
        undo: () => E.undo(), redo: () => E.redo(),
        'zoom-in': () => setZoom(E.zoom * 1.2), 'zoom-out': () => setZoom(E.zoom / 1.2),
        fit: (btn) => menu(btn, [
            ['maximize', 'Fit page', () => zoomTo('fit'), '⇧ 1'],
            ['move-horizontal', 'Fill width', () => zoomTo('width')],
            ['scan-search', 'Zoom to selection', () => zoomTo('sel'), '⇧ 2'],
            null,
            ...[.5, 1, 2].map(z => ['zoom-in', Math.round(z * 100) + '%', () => zoomTo(z), z === 1 ? '⇧ 0' : undefined])
        ]),
        'toggle-pages': () => { S.$('#ed').classList.toggle('pages-open'); renderPages(); setTimeout(relayout, 220); },
        present: () => E.present(),
        export: () => E.exportDialog(),
        resize: () => E.resizeDialog(),
        shortcuts: () => shortcuts(),
        'file-menu': (btn) => menu(btn, [
            ['file-plus', 'New design', () => S.go('#/')],
            ['copy', 'Make a copy', () => E.duplicateDesign()],
            ['file-up', 'Import PDF or image…', async () => { const f = await S.pickFile('image/*,.pdf,application/pdf', true); for (const x of f) await E.addFile(x); }],
            ['download', 'Download', () => E.exportDialog()],
            ['film', 'Open in video editor', () => E.toVideo()],
            ['scaling', 'Resize', () => E.resizeDialog()],
            null,
            ['eye', 'Show page strip', () => ACTIONS['toggle-pages']()],
            ['keyboard', 'Keyboard shortcuts', () => shortcuts()],
            null,
            ['trash-2', 'Delete design', async () => { if (await S.confirm('Delete this design?', 'It will be removed from this device and your account.')) { const id = D.id; E.close(); await S.home.deleteDesign(id); S.go('#/'); } }]
        ])
    };

    let stageObserver = null;
    // Space-to-pan ends on key up, or when the window loses focus mid-press
    // (otherwise the grab cursor and pan mode got stuck).
    function endSpace() { if (!spaceDown) return; spaceDown = false; if (cv) { cv.defaultCursor = 'default'; cv.skipTargetFind = false; cv.setCursor('default'); } }
    function onKeyUp(e) { if (e.code === 'Space') endSpace(); }
    function onKey(e) {
        if (!cv || !S.$('#ed')) return;
        const tag = (e.target.tagName || '').toLowerCase();
        const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
        const o = cv.getActiveObject();
        const editing = o && o.isEditing;
        const mod = e.ctrlKey || e.metaKey;
        if (S.$('.modal') || S.$('.present')) return;
        if (e.code === 'Space' && !typing && !editing) { if (!spaceDown) { spaceDown = true; cv.defaultCursor = 'grab'; cv.skipTargetFind = true; cv.setCursor('grab'); } e.preventDefault(); return; }
        if (typing || editing) { if (e.key === 'Escape' && editing) { o.exitEditing(); cv.requestRenderAll(); } return; }
        const k = e.key.toLowerCase();
        if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? E.redo() : E.undo(); return; }
        if (mod && k === 'y') { e.preventDefault(); E.redo(); return; }
        if (mod && k === 'c') { E.copy(); return; }
        if (mod && k === 'x') { E.copy(); E.del(); return; }
        if (mod && k === 'v') { return; } // handled by paste event (images) or internal clipboard
        if (mod && k === 'd') { e.preventDefault(); E.duplicate(); return; }
        if (mod && k === 'a') { e.preventDefault(); E.selectAll(); return; }
        if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? E.ungroup() : E.group(); return; }
        if (mod && k === 's') { e.preventDefault(); E.saveNow(); S.toast('Saved'); return; }
        if (mod && (k === '=' || k === '+')) { e.preventDefault(); setZoom(E.zoom * 1.2); return; }
        if (mod && k === '-') { e.preventDefault(); setZoom(E.zoom / 1.2); return; }
        if (mod && k === '0') { e.preventDefault(); fit(); return; }
        if (mod && k === ']') { e.preventDefault(); E.order(e.shiftKey ? 'front' : 'forward'); return; }
        if (mod && k === '[') { e.preventDefault(); E.order(e.shiftKey ? 'back' : 'backward'); return; }
        if (mod && o && isText(o) && ['b', 'i', 'u'].includes(k)) { e.preventDefault(); ({ b: () => toggleBold(), i: () => toggleItalic(), u: () => toggleProp('underline') })[k](); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') { if (o) { e.preventDefault(); E.del(); } return; }
        if (e.key === 'Escape') { if (E.cropping) E.cropCancel(); else if (cv.isDrawingMode) E.setDraw(false); else { cv.discardActiveObject(); cv.requestRenderAll(); } hideMenus(); return; }
        if (e.key === 'Enter' && o && isText(o)) { e.preventDefault(); o.enterEditing(); o.selectAll(); return; }
        if (e.key === 'Enter' && E.cropping) { E.cropApply(); return; }
        if (e.key.startsWith('Arrow') && o) {
            e.preventDefault();
            const s = e.shiftKey ? 10 : 1;
            if (e.key === 'ArrowLeft') o.left -= s; if (e.key === 'ArrowRight') o.left += s; if (e.key === 'ArrowUp') o.top -= s; if (e.key === 'ArrowDown') o.top += s;
            o.setCoords(); cv.requestRenderAll(); commit(); updateSelInfo(); return;
        }
        if (e.shiftKey && !mod && !e.altKey && ['Digit0', 'Digit1', 'Digit2'].includes(e.code)) { e.preventDefault(); zoomTo({ Digit0: 1, Digit1: 'fit', Digit2: 'sel' }[e.code]); return; }
        if (!mod && !e.altKey) {
            if (k === 't') E.addText('body');
            else if (k === 'r') E.addShape('rect');
            else if (k === 'c') E.addShape('circle');
            else if (k === 'l') E.addShape('line');
            else if (k === 'p') E.setDraw(true);
            else if (e.key === 'PageDown' || (k === 'n' && e.shiftKey)) E.loadPage(Math.min(D.pages.length - 1, E.page + 1));
            else if (e.key === 'PageUp') E.loadPage(Math.max(0, E.page - 1));
        }
    }

    async function onPaste(e) {
        if (!cv || !S.$('#ed')) return;
        const tag = (e.target.tagName || '').toLowerCase();
        const o = cv.getActiveObject();
        if (tag === 'input' || tag === 'textarea' || (o && o.isEditing)) return;
        const items = Array.from((e.clipboardData && e.clipboardData.items) || []);
        const img = items.find(i => i.kind === 'file' && /image/.test(i.type));
        if (img) { e.preventDefault(); await E.addFile(img.getAsFile()); return; }
        if (clip) { e.preventDefault(); E.paste(); return; }
        const text = e.clipboardData && e.clipboardData.getData('text/plain');
        if (text && text.trim()) { e.preventDefault(); E.addText('body', text.trim().slice(0, 2000)); }
    }

    // ── Adding things ───────────────────────────────────────────
    function place(o, opts = {}) {
        if (opts.at) o.set({ left: opts.at.x - o.getScaledWidth() / 2, top: opts.at.y - o.getScaledHeight() / 2 });
        else if (opts.keepPos) { /* as given */ } else o.set({ left: (D.w - o.getScaledWidth()) / 2, top: (D.h - o.getScaledHeight()) / 2 });
        o.setCoords();
        if (cv.isDrawingMode) E.setDraw(false);
        cv.add(o); cv.setActiveObject(o); cv.requestRenderAll();
        return o;
    }
    const unit = () => Math.min(D.w, D.h);

    E.addText = async (kind = 'body', text, style = {}) => {
        const u = unit();
        const presets = {
            heading: { text: 'Add a heading', fontSize: Math.round(u * .085), fontWeight: 800 },
            subheading: { text: 'Add a subheading', fontSize: Math.round(u * .05), fontWeight: 600 },
            body: { text: 'Add a little bit of body text', fontSize: Math.round(u * .03), fontWeight: 400 }
        };
        const p = Object.assign({}, presets[kind] || presets.body, style);
        if (text) p.text = text;
        const brand = await S.brand.get();
        const font = style.fontFamily || (kind === 'heading' ? brand.fonts.heading : kind === 'subheading' ? brand.fonts.subheading : brand.fonts.body) || 'Inter';
        await S.loadFont(font);
        const t = new fabric.Textbox(p.text, Object.assign({ width: Math.min(D.w * .8, Math.max(p.fontSize * 8, 200)), fontFamily: font, fill: style.fill || '#111111', textAlign: 'center', lineHeight: 1.16, strokeUniform: true, paintFirst: 'stroke', wdName: 'Text' }, p, { text: p.text }));
        if (t.text.length < 40) { t.initDimensions(); const w = t.calcTextWidth ? t.calcTextWidth() : t.width; t.set('width', Math.min(D.w * .9, Math.max(w + 8, 60))); }
        place(t, style.at ? { at: style.at } : {});
        return t;
    };

    E.addShape = (kind, opts = {}) => {
        const u = unit() * .32;
        const fill = opts.fill || '#5b7bff';
        let o;
        const common = { fill, strokeWidth: 0, stroke: '#111111', strokeUniform: true, wdShapeKind: kind, wdName: kind[0].toUpperCase() + kind.slice(1) };
        if (kind === 'rect') o = new fabric.Rect(Object.assign({ width: u, height: u }, common));
        else if (kind === 'rounded') o = new fabric.Rect(Object.assign({ width: u, height: u, rx: u * .16, ry: u * .16 }, common));
        else if (kind === 'circle') o = new fabric.Ellipse(Object.assign({ rx: u / 2, ry: u / 2 }, common));
        else if (['star', 'polygon', 'triangle', 'diamond', 'arrow', 'chevron', 'parallelogram', 'cross', 'burst', 'hexagon', 'pentagon', 'octagon'].includes(kind)) {
            const n = { hexagon: 6, pentagon: 5, octagon: 8 }[kind] || 5;
            const pk = { hexagon: 'polygon', pentagon: 'polygon', octagon: 'polygon' }[kind] || kind;
            o = new fabric.Polygon(S.shapePoints(pk, u, kind === 'arrow' || kind === 'chevron' || kind === 'parallelogram' ? u * .6 : u, n), common);
        } else if (S.SHAPE_PATHS[kind]) { o = new fabric.Path(S.SHAPE_PATHS[kind], common); o.scaleToWidth(u); }
        else if (kind === 'line' || kind === 'dashed' || kind === 'dotted') {
            o = new fabric.Line([0, 0, u * 1.4, 0], { stroke: opts.fill || '#111111', strokeWidth: Math.max(3, u * .03), strokeLineCap: 'round', strokeDashArray: kind === 'dashed' ? [u * .08, u * .05] : kind === 'dotted' ? [1, u * .05] : null, wdShapeKind: 'line', wdName: 'Line', strokeUniform: true });
        } else if (kind === 'arrow-line') {
            const L = u * 1.4, s = Math.max(3, u * .03);
            o = new fabric.Path(`M 0 ${s * 5} L ${L} ${s * 5} M ${L - s * 5} 0 L ${L} ${s * 5} L ${L - s * 5} ${s * 10}`, { fill: '', stroke: opts.fill || '#111111', strokeWidth: s, strokeLineCap: 'round', strokeLineJoin: 'round', wdShapeKind: 'arrow-line', wdName: 'Arrow', strokeUniform: true });
        }
        if (!o) return;
        return place(o, opts);
    };

    E.addFrame = (shape) => {
        const u = unit() * .45;
        const r = new fabric.Rect({ width: u, height: shape === 'arch' ? u * 1.25 : u, fill: S.grad('#d9dce6', '#b9bfd0', u, u), strokeWidth: 0, wdRole: 'frame', wdShape: shape, wdName: 'Photo frame', rx: shape === 'rounded' ? u * .08 : shape === 'circle' ? u / 2 : 0, ry: shape === 'rounded' ? u * .08 : shape === 'circle' ? u / 2 : 0 });
        place(r);
        S.toast('Drop a photo onto the frame, or double-click it to pick one.');
        return r;
    };

    const frameClip = (shape, w, h) => {
        const c = { originX: 'center', originY: 'center', left: 0, top: 0 };
        if (shape === 'circle') return new fabric.Ellipse(Object.assign({ rx: w / 2, ry: h / 2 }, c));
        if (shape === 'rounded') return new fabric.Rect(Object.assign({ width: w, height: h, rx: Math.min(w, h) * .08, ry: Math.min(w, h) * .08 }, c));
        if (S.SHAPE_PATHS[shape]) { const p = new fabric.Path(S.SHAPE_PATHS[shape], c); p.set({ scaleX: w / p.width, scaleY: h / p.height }); return p; }
        if (['star', 'hexagon', 'triangle', 'diamond'].includes(shape)) {
            const pts = shape === 'hexagon' ? S.shapePoints('polygon', w, h, 6) : S.shapePoints(shape, w, h, 5);
            return new fabric.Polygon(pts, c);
        }
        return new fabric.Rect(Object.assign({ width: w, height: h }, c));
    };
    S.MASKS = [['none', 'None'], ['circle', 'Circle'], ['rounded', 'Rounded'], ['arch', 'Arch'], ['heart', 'Heart'], ['star', 'Star'], ['blob', 'Blob'], ['hexagon', 'Hexagon'], ['triangle', 'Triangle'], ['diamond', 'Diamond'], ['leaf', 'Leaf'], ['cloud', 'Cloud']];

    // Clip an image to a shape (in the image's own coordinates).
    E.setMask = (img, shape) => {
        if (!img || !isImg(img)) return;
        if (!shape || shape === 'none') { img.clipPath = null; img.wdShape = null; }
        else { img.clipPath = frameClip(shape, img.width, img.height); img.wdShape = shape; }
        img.dirty = true; cv.requestRenderAll(); commit();
    };

    async function addImage(url, opts = {}) {
        const img = await new Promise((res, rej) => fabric.Image.fromURL(url, im => im ? res(im) : rej(new Error('bad image')), { crossOrigin: 'anonymous' }));
        img.set({ wdName: opts.name || 'Image', strokeUniform: true });
        const frame = opts.frame || (cv.getActiveObject() && cv.getActiveObject().wdRole === 'frame' && !opts.noFrame ? cv.getActiveObject() : null);
        if (frame) {
            const fw = frame.getScaledWidth(), fh = frame.getScaledHeight();
            const k = Math.max(fw / img.width, fh / img.height);
            // Crop the image to the frame's aspect, so no clipPath scaling surprises.
            const cw = fw / k, ch = fh / k;
            img.set({ cropX: (img.width - cw) / 2, cropY: (img.height - ch) / 2, width: cw, height: ch, scaleX: k, scaleY: k, left: frame.left, top: frame.top, angle: frame.angle });
            if (frame.wdShape && frame.wdShape !== 'rect') { img.clipPath = frameClip(frame.wdShape, cw, ch); img.wdShape = frame.wdShape; }
            const idx = cv.getObjects().indexOf(frame);
            cv.remove(frame);
            cv.insertAt(img, idx);
            img.setCoords(); cv.setActiveObject(img); cv.requestRenderAll();
            return img;
        }
        const max = opts.fill ? 1 : .6;
        const k = Math.min(D.w * max / img.width, D.h * max / img.height, opts.fill ? 99 : 1);
        img.scale(opts.cover ? Math.max(D.w / img.width, D.h / img.height) : k);
        return place(img, opts.at ? { at: opts.at } : {});
    }
    E.addImage = addImage;

    E.addFile = async (file, opts = {}) => {
        if (!file) return;
        if (/pdf/.test(file.type) || /\.pdf$/i.test(file.name)) return S.home.importPdf(file);
        if (/^video\//.test(file.type)) { S.toast('Opening the video editor for that clip…'); return S.home.newVideo([file]); }
        if (/^audio\//.test(file.type)) { S.toast('Add audio in the video editor.'); return; }
        if (!/^image\//.test(file.type)) { S.toast('That file type is not supported.'); return; }
        const n = await S.normaliseImage(file);
        const asset = await S.home.saveAsset({ kind: 'image', name: file.name, url: n.url, w: n.w, h: n.h });
        if (n.svg && !opts.raster) {
            return new Promise(res => fabric.loadSVGFromString(n.svg, (objs, o) => {
                const g = fabric.util.groupSVGElements(objs, o);
                g.set({ wdName: file.name.replace(/\.\w+$/, '') });
                g.scaleToWidth(Math.min(D.w * .5, g.width || 300));
                res(place(g, opts));
            }));
        }
        if (E.panel === 'uploads') openPanel('uploads');
        return addImage(asset.url, Object.assign({ name: file.name.replace(/\.\w+$/, '') }, opts));
    };

    E.fillFrame = async (frame) => {
        const f = await S.pickFile('image/*');
        if (f[0]) { const n = await S.normaliseImage(f[0]); await S.home.saveAsset({ kind: 'image', name: f[0].name, url: n.url, w: n.w, h: n.h }); addImage(n.url, { frame }); }
    };

    E.addIcon = async (name, inner) => {
        const brand = await S.brand.get();
        const color = (brand.colors && brand.colors[0]) || '#111111';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
        fabric.loadSVGFromString(svg, (objs, o) => {
            const g = fabric.util.groupSVGElements(objs, o);
            g.set({ wdIcon: name, wdName: 'Icon: ' + name });
            g.scaleToWidth(unit() * .22);
            place(g);
        });
    };
    E.addEmoji = (ch) => {
        const t = new fabric.Text(ch, { fontSize: unit() * .2, fontFamily: 'Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif', wdName: 'Sticker ' + ch });
        place(t);
    };
    E.addChart = (type) => {
        const data = type === 'progress' ? [['Complete', 72]] : type === 'pie' || type === 'donut' ? [['Red', 30], ['Blue', 45], ['Gold', 25]] : [['Jan', 12], ['Feb', 19], ['Mar', 8], ['Apr', 24], ['May', 17]];
        const w = unit() * .7, h = type === 'progress' ? w * .7 : w * .62;
        insertJSON(S.chartJSON(type, data, { x: (D.w - w) / 2, y: (D.h - h) / 2, w, h }));
        setTimeout(() => openPanel('chart'), 50);
    };
    E.addQR = (text) => {
        const s = unit() * .35;
        insertJSON(S.qrJSON(text || 'https://webdesks.app', (D.w - s) / 2, (D.h - s) / 2, s));
        setTimeout(() => openPanel('qr'), 50);
    };
    function insertJSON(json, replace) {
        return new Promise(res => fabric.util.enlivenObjects([json], ([o]) => {
            if (replace) {
                const idx = cv.getObjects().indexOf(replace);
                o.set({ left: replace.left, top: replace.top, angle: replace.angle, opacity: replace.opacity, wdAnim: replace.wdAnim });
                const k = replace.getScaledWidth() / o.width;
                o.set({ scaleX: k, scaleY: replace.getScaledHeight() / o.height });
                cv.remove(replace); cv.insertAt(o, idx);
            } else cv.add(o);
            o.setCoords(); cv.setActiveObject(o); cv.requestRenderAll(); res(o);
        }, ''));
    }

    // ── Selection operations ────────────────────────────────────
    const active = () => { const o = cv.getActiveObject(); return !o ? [] : o.type === 'activeSelection' ? o.getObjects() : [o]; };
    E.active = active;
    E.del = () => {
        const objs = active().filter(o => !isBg(o));
        if (!objs.length) return;
        cv.discardActiveObject();
        objs.forEach(o => cv.remove(o));
        cv.requestRenderAll();
    };
    E.copy = () => {
        const o = cv.getActiveObject(); if (!o || isBg(o)) return;
        o.clone(c => { clip = c; }, PROPS);
    };
    E.paste = () => {
        if (!clip) return;
        clip.clone(c => {
            cv.discardActiveObject();
            c.set({ left: c.left + 24, top: c.top + 24, evented: true });
            if (c.type === 'activeSelection') { c.canvas = cv; c.forEachObject(o => cv.add(o)); c.setCoords(); }
            else cv.add(c);
            clip.top += 24; clip.left += 24;
            cv.setActiveObject(c); cv.requestRenderAll(); commit();
        }, PROPS);
    };
    E.duplicate = () => { const o = cv.getActiveObject(); if (!o || isBg(o)) return; o.clone(c => { clip = c; E.paste(); }, PROPS); };
    E.selectAll = () => {
        cv.discardActiveObject();
        const objs = cv.getObjects().filter(o => !isBg(o) && o.selectable !== false && o.visible);
        if (!objs.length) return;
        cv.setActiveObject(objs.length === 1 ? objs[0] : new fabric.ActiveSelection(objs, { canvas: cv }));
        cv.requestRenderAll();
    };
    E.group = () => {
        const o = cv.getActiveObject(); if (!o || o.type !== 'activeSelection') return;
        const g = o.toGroup(); g.set({ wdName: 'Group' }); cv.requestRenderAll(); commit(); renderCtx();
    };
    E.ungroup = () => {
        const o = cv.getActiveObject(); if (!o || o.type !== 'group' || o.wdChart || o.wdQR) return;
        o.toActiveSelection(); cv.requestRenderAll(); commit(); renderCtx();
    };
    E.order = (how) => {
        const objs = active(); if (!objs.length) return;
        const minIdx = cv.getObjects().findIndex(o => !isBg(o));
        objs.forEach(o => {
            if (how === 'front') o.bringToFront();
            if (how === 'forward') o.bringForward();
            if (how === 'back' || how === 'backward') { how === 'back' ? cv.moveTo(o, minIdx) : (cv.getObjects().indexOf(o) > minIdx && o.sendBackwards()); }
        });
        cv.requestRenderAll(); commit();
        if (E.panel === 'layers') openPanel('layers');
    };
    E.align = (how) => {
        const sel = cv.getActiveObject(); if (!sel) return;
        const objs = active();
        const multi = sel.type === 'activeSelection';
        const box = multi ? sel.getBoundingRect(true, true) : { left: 0, top: 0, width: D.w, height: D.h };
        if (multi) cv.discardActiveObject();
        objs.forEach(o => {
            const b = o.getBoundingRect(true, true);
            let dx = 0, dy = 0;
            if (how === 'left') dx = box.left - b.left;
            if (how === 'center') dx = box.left + box.width / 2 - (b.left + b.width / 2);
            if (how === 'right') dx = box.left + box.width - (b.left + b.width);
            if (how === 'top') dy = box.top - b.top;
            if (how === 'middle') dy = box.top + box.height / 2 - (b.top + b.height / 2);
            if (how === 'bottom') dy = box.top + box.height - (b.top + b.height);
            o.set({ left: o.left + dx, top: o.top + dy }); o.setCoords();
        });
        if (multi) cv.setActiveObject(new fabric.ActiveSelection(objs, { canvas: cv }));
        cv.requestRenderAll(); commit();
    };
    E.distribute = (axis) => {
        const sel = cv.getActiveObject(); if (!sel || sel.type !== 'activeSelection') return;
        const objs = active().slice();
        if (objs.length < 3) return S.toast('Select three or more elements to space them evenly.');
        cv.discardActiveObject();
        const k = axis === 'h' ? 'left' : 'top', sz = axis === 'h' ? 'width' : 'height';
        const bs = objs.map(o => ({ o, b: o.getBoundingRect(true, true) })).sort((a, b) => a.b[k] - b.b[k]);
        const start = bs[0].b[k], end = bs[bs.length - 1].b[k] + bs[bs.length - 1].b[sz];
        const total = bs.reduce((a, x) => a + x.b[sz], 0), gap = (end - start - total) / (bs.length - 1);
        let pos = start;
        bs.forEach(({ o, b }) => { o.set(k, o[k] + (pos - b[k])); o.setCoords(); pos += b[sz] + gap; });
        cv.setActiveObject(new fabric.ActiveSelection(objs, { canvas: cv }));
        cv.requestRenderAll(); commit();
    };
    E.lock = () => {
        const objs = active(); if (!objs.length) return;
        const l = !objs[0].wdLocked;
        objs.forEach(o => { o.wdLocked = l; applyLock(o); });
        cv.requestRenderAll(); commit(); renderCtx();
        S.toast(l ? 'Locked — it can’t be moved until you unlock it.' : 'Unlocked');
    };
    E.flip = (axis) => { active().forEach(o => o.set(axis === 'x' ? 'flipX' : 'flipY', !o[axis === 'x' ? 'flipX' : 'flipY'])); cv.requestRenderAll(); commit(); };

    // Set a property on everything selected (groups get it on their children).
    function setProp(prop, val, opts = {}) {
        active().forEach(o => {
            if (o.wdQR && (prop === 'fill')) { o.wdQR.color = val; regenQR(o); return; }
            if (o.wdIcon || (o.type === 'group' && !o.wdChart && !o.wdQR && (prop === 'fill' || prop === 'stroke'))) {
                (o.getObjects ? o.getObjects() : [o]).forEach(c => {
                    if (o.wdIcon) c.set('stroke', val); else if (prop === 'fill' && c.fill && c.fill !== 'none' && c.fill !== 'transparent') c.set('fill', val); else if (prop === 'stroke') c.set('stroke', val);
                });
                o.dirty = true; return;
            }
            if (isText(o) && o.isEditing && opts.selection !== false && o.selectionStart !== o.selectionEnd && ['fill', 'fontWeight', 'fontStyle', 'underline', 'linethrough', 'fontFamily', 'fontSize'].includes(prop)) {
                o.setSelectionStyles({ [prop]: val }); return;
            }
            if (isText(o) && ['fill', 'fontWeight', 'fontStyle', 'fontFamily', 'fontSize', 'underline', 'linethrough'].includes(prop) && o.styles && Object.keys(o.styles).length) o.removeStyle && o.removeStyle(prop);
            o.set(prop, val);
            if (isText(o)) o.initDimensions && o.initDimensions();
            o.setCoords();
        });
        cv.requestRenderAll(); commit();
    }
    E.setProp = setProp;
    function toggleProp(p) { const o = active()[0]; if (o) setProp(p, !o[p]); renderCtx(); }
    function toggleBold() { const o = active()[0]; if (o) setProp('fontWeight', +o.fontWeight >= 600 || o.fontWeight === 'bold' ? 400 : 700); renderCtx(); }
    function toggleItalic() { const o = active()[0]; if (o) setProp('fontStyle', o.fontStyle === 'italic' ? 'normal' : 'italic'); renderCtx(); }

    async function regenQR(o) {
        const q = o.wdQR; if (!q.text) return;
        const s = o.getScaledWidth();
        const json = S.qrJSON(q.text, o.left, o.top, s, q.color, q.bg);
        const n = await insertJSON(json, o);
        n.set({ scaleX: 1, scaleY: 1 }); n.setCoords(); cv.requestRenderAll(); commit();
    }
    async function regenChart(o, patch) {
        const c = Object.assign({}, o.wdChart, patch);
        const w = o.getScaledWidth(), h = o.getScaledHeight();
        const json = S.chartJSON(c.type, c.data, { x: o.left, y: o.top, w: o.width, h: o.height }, { colors: c.colors, color: c.color, ink: c.ink });
        const n = await insertJSON(json, o);
        n.set({ scaleX: w / n.width, scaleY: h / n.height }); n.setCoords(); cv.requestRenderAll(); commit();
        return n;
    }

    // ── Crop ────────────────────────────────────────────────────
    E.crop = () => {
        const img = active()[0];
        if (!img || !isImg(img) || img.wdLocked) return;
        if (E.cropping) return;
        const el = img.getElement(), natW = el.naturalWidth || el.width, natH = el.naturalHeight || el.height;
        const angle = img.angle; const center = img.getCenterPoint();
        img.set('angle', 0); img.setPositionByOrigin(center, 'center', 'center');
        const sx = img.scaleX * (img.flipX ? 1 : 1), sy = img.scaleY;
        const ghost = new fabric.Image(el, { left: img.left - img.cropX * sx, top: img.top - img.cropY * sy, scaleX: sx, scaleY: sy, opacity: .35, selectable: false, evented: false, _wdTemp: true, flipX: img.flipX, flipY: img.flipY });
        const box = new fabric.Rect({ left: img.left, top: img.top, width: img.width * sx, height: img.height * sy, fill: 'transparent', stroke: '#fff', strokeWidth: 2, strokeDashArray: [6, 4], lockRotation: true, _wdTemp: true, cornerColor: '#fff', cornerStrokeColor: '#111', cornerStyle: 'rect', cornerSize: 14, hasRotatingPoint: false, strokeUniform: true });
        box.setControlsVisibility({ mtr: false });
        img.visible = false;
        E.cropping = { img, ghost, box, angle, center, natW, natH, sx, sy };
        cv.add(ghost); cv.add(box); cv.setActiveObject(box);
        const bound = () => {
            const gL = ghost.left, gT = ghost.top, gR = gL + natW * sx, gB = gT + natH * sy;
            let w = box.width * box.scaleX, h = box.height * box.scaleY;
            w = Math.min(w, gR - gL); h = Math.min(h, gB - gT);
            box.set({ width: w, height: h, scaleX: 1, scaleY: 1 });
            box.set({ left: S.clamp(box.left, gL, gR - w), top: S.clamp(box.top, gT, gB - h) });
            box.setCoords();
        };
        box.on('moving', bound); box.on('scaling', bound);
        cv.requestRenderAll(); renderCtx();
    };
    E.cropApply = () => {
        const c = E.cropping; if (!c) return;
        const { img, ghost, box, sx, sy } = c;
        const w = box.width * box.scaleX, h = box.height * box.scaleY;
        let cropX = (box.left - ghost.left) / sx, cropY = (box.top - ghost.top) / sy;
        if (img.flipX) cropX = c.natW - cropX - w / sx;
        if (img.flipY) cropY = c.natH - cropY - h / sy;
        img.set({ cropX, cropY, width: w / sx, height: h / sy, left: box.left, top: box.top, visible: true });
        if (img.clipPath && img.wdShape) img.clipPath = frameClip(img.wdShape, img.width, img.height);
        const nc = img.getCenterPoint();
        img.set('angle', c.angle); img.setPositionByOrigin(nc, 'center', 'center');
        cv.remove(ghost); cv.remove(box); E.cropping = null;
        img.setCoords(); img.dirty = true; cv.setActiveObject(img); cv.requestRenderAll(); commit(); renderCtx();
    };
    E.cropCancel = () => {
        const c = E.cropping; if (!c) return;
        c.img.set({ visible: true, angle: c.angle }); c.img.setPositionByOrigin(c.center, 'center', 'center'); c.img.setCoords();
        cv.remove(c.ghost); cv.remove(c.box); E.cropping = null; cv.setActiveObject(c.img); cv.requestRenderAll(); renderCtx();
    };
    E.cropReset = () => {
        const img = active()[0]; if (!isImg(img)) return;
        const el = img.getElement();
        const cx = img.getCenterPoint();
        img.set({ cropX: 0, cropY: 0, width: el.naturalWidth, height: el.naturalHeight });
        if (img.clipPath && img.wdShape) img.clipPath = frameClip(img.wdShape, img.width, img.height);
        img.setPositionByOrigin(cx, 'center', 'center'); img.setCoords(); cv.requestRenderAll(); commit();
    };

    // ── Drawing ─────────────────────────────────────────────────
    E.brush = { kind: 'pen', color: '#111111', width: 8 };
    E.setDraw = (on) => {
        if (!cv) return;
        cv.isDrawingMode = !!on;
        if (on) {
            const b = E.brush;
            const brush = b.kind === 'spray' ? new fabric.SprayBrush(cv) : b.kind === 'circle' ? new fabric.CircleBrush(cv) : new fabric.PencilBrush(cv);
            const hex = b.color;
            brush.color = b.kind === 'highlighter' ? hexA(hex, .38) : b.kind === 'marker' ? hexA(hex, .85) : hex;
            brush.width = b.kind === 'highlighter' ? b.width * 3 : b.kind === 'marker' ? b.width * 1.6 : b.width;
            if (brush.decimate !== undefined) brush.decimate = 2;
            brush.strokeLineCap = b.kind === 'highlighter' ? 'square' : 'round';
            cv.freeDrawingBrush = brush;
            cv.discardActiveObject();
        }
        cv.requestRenderAll();
        S.$('#ed') && S.$('#ed').classList.toggle('drawing', !!on);
        if (E.panel === 'draw') openPanel('draw');
    };
    const hexA = (hex, a) => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || '#000000'); return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : hex; };

    // ── Pages ───────────────────────────────────────────────────
    function renderPageInfo() { const n = S.$('#pg-n'); if (n) n.textContent = `${E.page + 1} / ${D.pages.length}`; updateUndo(); }
    async function renderPages() {
        renderPageInfo();
        const el = S.$('#pages'); if (!el || !S.$('#ed').classList.contains('pages-open')) return;
        commitPage();
        el.innerHTML = D.pages.map((p, i) => `<div class="pg ${i === E.page ? 'on' : ''}" data-pg="${i}" draggable="true">
            <button class="pg-thumb" data-go="${i}" style="aspect-ratio:${D.w}/${D.h}"><img alt="" src="${thumbs.get(i) || ''}"></button>
            <span>${i + 1}</span>
            <div class="pg-tools">
                <button class="icon-btn xs" data-pa="dup" title="Duplicate page">${S.I('copy')}</button>
                <button class="icon-btn xs" data-pa="del" title="Delete page">${S.I('trash-2')}</button>
                <button class="icon-btn xs" data-pa="dur" title="Page timing &amp; transition">${S.I('timer')}</button>
            </div></div>`).join('') + `<button class="pg-add" data-pa="add" title="Add page">${S.I('plus')}</button>`;
        el.onclick = async e => {
            const g = e.target.closest('[data-go]');
            if (g) { await E.loadPage(+g.dataset.go); return; }
            const a = e.target.closest('[data-pa]'); if (!a) return;
            const i = a.closest('[data-pg]') ? +a.closest('[data-pg]').dataset.pg : E.page;
            if (a.dataset.pa === 'add') E.addPage();
            if (a.dataset.pa === 'dup') E.dupPage(i);
            if (a.dataset.pa === 'del') E.delPage(i);
            if (a.dataset.pa === 'dur') pageTiming(i);
        };
        let dragFrom = null;
        S.$$('.pg', el).forEach(p => {
            p.ondragstart = e => { dragFrom = +p.dataset.pg; e.dataTransfer.effectAllowed = 'move'; };
            p.ondragover = e => { e.preventDefault(); p.classList.add('over'); };
            p.ondragleave = () => p.classList.remove('over');
            p.ondrop = e => { e.preventDefault(); p.classList.remove('over'); const to = +p.dataset.pg; if (dragFrom != null && to !== dragFrom) E.movePage(dragFrom, to); dragFrom = null; };
        });
        for (let i = 0; i < D.pages.length; i++) {
            if (thumbs.has(i)) continue;
            thumbs.set(i, await pageThumb(i, 160, 'jpeg'));
            const im = S.$(`#pages [data-pg="${i}"] img`); if (im) im.src = thumbs.get(i);
        }
    }
    E.renderPages = renderPages;
    const reindex = () => { thumbs.clear(); };
    E.addPage = async (pj) => {
        commitPage();
        const bgo = D.pages[E.page].objects.find(o => o.wdRole === 'bg');
        D.pages.splice(E.page + 1, 0, pj || S.blankPages(D.w, D.h, bgo && typeof bgo.fill === 'string' ? bgo.fill : '#ffffff')[0]);
        hist.splice(E.page + 1, 0, { stack: [], i: -1 });
        reindex();
        await loadPage(E.page + 1);
        S.$('#ed').classList.add('pages-open'); renderPages(); E.save(); setTimeout(relayout, 220);
    };
    E.dupPage = async (i) => {
        commitPage();
        D.pages.splice(i + 1, 0, JSON.parse(JSON.stringify(D.pages[i])));
        hist.splice(i + 1, 0, { stack: [], i: -1 });
        reindex(); await loadPage(i + 1); renderPages(); E.save();
    };
    E.delPage = async (i) => {
        if (D.pages.length === 1) { S.toast('A design needs at least one page.'); return; }
        commitPage();
        D.pages.splice(i, 1); hist.splice(i, 1);
        reindex(); await loadPage(Math.min(i, D.pages.length - 1)); renderPages(); E.save();
    };
    E.movePage = async (from, to) => {
        commitPage();
        const [p] = D.pages.splice(from, 1); D.pages.splice(to, 0, p);
        const [h] = hist.splice(from, 1); hist.splice(to, 0, h);
        reindex(); await loadPage(to); renderPages(); E.save();
    };
    async function pageTiming(i) {
        const p = D.pages[i];
        const v = await S.modal({
            title: `Page ${i + 1} timing`, body: `<label class="lbl">Show for (seconds) — used by Present autoplay and video downloads</label><input class="inp" id="pd" type="number" min="1" max="60" step=".5" value="${p.wdDur || 5}">
                <label class="lbl">Transition into the next page</label><select class="inp" id="pt">${[['none', 'None'], ['fade', 'Dissolve'], ['slide', 'Slide'], ['zoom', 'Zoom']].map(([k, l]) => `<option value="${k}" ${p.wdTrans === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
                <label class="lbl">Speaker notes</label><textarea class="inp" id="pn" rows="3">${S.esc(p.wdNotes || '')}</textarea>`,
            actions: [{ label: 'Cancel' }, { label: 'Save', primary: true, value: b => ({ d: +S.$('#pd', b).value, t: S.$('#pt', b).value, n: S.$('#pn', b).value }) }]
        });
        if (!v) return;
        commitPage();
        Object.assign(D.pages[i], { wdDur: S.clamp(v.d || 5, 1, 60), wdTrans: v.t, wdNotes: v.n });
        E.save();
    }

    // ── Context toolbar ─────────────────────────────────────────
    const fontName = f => (f || 'Inter').split(',')[0].replace(/['"]/g, '');
    const colorOf = v => typeof v === 'string' ? v : v && v.colorStops ? `linear-gradient(90deg, ${v.colorStops.map(s => s.color).join(',')})` : 'transparent';
    function swatch(prop, val, title) { return `<button class="swatch-btn" data-ctx="color:${prop}" title="${title}"><i style="background:${colorOf(val)}"></i></button>`; }
    function renderCtx() {
        const el = S.$('#ctx'); if (!el || !cv) return;
        updateSelInfo();
        if (E.cropping) {
            el.innerHTML = `<span class="ctx-label">${S.I('crop')} Crop — drag the corners</span><span class="grow"></span><button class="btn sm" data-ctx="crop-cancel">Cancel</button><button class="btn sm" data-ctx="crop-reset">Reset</button><button class="btn primary sm" data-ctx="crop-apply">Done</button>`;
            bindCtx(el); return;
        }
        const objs = active(); const o = objs[0];
        if (!o) {
            const bgo = cv.getObjects()[0];
            el.innerHTML = `${bgo && bgo.wdRole === 'bg' ? swatch('bg', bgo.fill, 'Background colour') : ''}<button class="btn ghost sm" data-ctx="panel:background">${S.I('paint-bucket')} Background</button>
                <button class="btn ghost sm" data-ctx="page-anim">${S.I('sparkles')} Animate page</button>
                <button class="btn ghost sm" data-ctx="page-timing">${S.I('timer')} ${(D.pages[E.page].wdDur || 5)}s</button>
                <span class="grow"></span><span class="dim small">Tip: drag files in, paste images, press T for text</span>`;
            bindCtx(el); return;
        }
        let h = '';
        const multi = objs.length > 1;
        if (multi) {
            h += `<span class="ctx-label">${objs.length} selected</span><button class="btn ghost sm" data-ctx="group">${S.I('group')} Group</button>
                <div class="menu-wrap"><button class="btn ghost sm" data-ctx="align-menu">${S.I('align-center-horizontal')} Align</button></div>
                <button class="btn ghost sm" data-ctx="dist-h" title="Space evenly across">${S.I('align-horizontal-space-around')}</button>
                <button class="btn ghost sm" data-ctx="dist-v" title="Space evenly down">${S.I('align-vertical-space-around')}</button>`;
        } else if (isText(o)) {
            const bold = +o.fontWeight >= 600 || o.fontWeight === 'bold';
            h += `<button class="font-btn" data-ctx="panel:font" title="Font">${S.esc(fontName(o.fontFamily))} ${S.I('chevron-down', 'sm')}</button>
                <div class="num-inp"><button data-ctx="fs-">${S.I('minus')}</button><input id="fs" value="${Math.round(o.fontSize * (o.scaleY || 1))}" aria-label="Font size"><button data-ctx="fs+">${S.I('plus')}</button></div>
                ${swatch('fill', o.fill, 'Text colour')}
                <button class="icon-btn ${bold ? 'on' : ''}" data-ctx="bold" title="Bold">${S.I('bold')}</button>
                <button class="icon-btn ${o.fontStyle === 'italic' ? 'on' : ''}" data-ctx="italic" title="Italic">${S.I('italic')}</button>
                <button class="icon-btn ${o.underline ? 'on' : ''}" data-ctx="underline" title="Underline">${S.I('underline')}</button>
                <button class="icon-btn ${o.linethrough ? 'on' : ''}" data-ctx="strike" title="Strikethrough">${S.I('strikethrough')}</button>
                <button class="icon-btn" data-ctx="align" title="Alignment">${S.I({ left: 'align-left', center: 'align-center', right: 'align-right', justify: 'align-justify' }[o.textAlign] || 'align-left')}</button>
                <button class="icon-btn ${o.wdUpper ? 'on' : ''}" data-ctx="case" title="Uppercase / lowercase">${S.I('case-sensitive')}</button>
                <button class="icon-btn" data-ctx="list" title="Bulleted list">${S.I('list')}</button>
                <div class="menu-wrap"><button class="icon-btn" data-ctx="spacing" title="Spacing">${S.I('baseline')}</button></div>
                <button class="btn ghost sm" data-ctx="panel:effects">${S.I('wand-sparkles')} Effects</button>`;
        } else if (isImg(o) && !isBg(o)) {
            h += `<button class="btn ghost sm" data-ctx="panel:photo">${S.I('sliders-horizontal')} Edit photo</button>
                <button class="btn ghost sm" data-ctx="crop">${S.I('crop')} Crop</button>
                <div class="menu-wrap"><button class="btn ghost sm" data-ctx="flip-menu">${S.I('flip-horizontal-2')} Flip</button></div>
                <button class="btn ghost sm" data-ctx="panel:mask">${S.I('circle-dashed')} Shape</button>
                <button class="btn ghost sm" data-ctx="bgremove">${S.I('eraser')} BG remover</button>
                ${swatch('stroke', o.strokeWidth ? o.stroke : 'transparent', 'Border')}
                <button class="btn ghost sm" data-ctx="replace">${S.I('replace')} Replace</button>
                <button class="btn ghost sm" data-ctx="setbg">${S.I('image')} Set as background</button>`;
        } else if (o.wdChart) {
            h += `<button class="btn ghost sm" data-ctx="panel:chart">${S.I('chart-column')} Edit chart</button>`;
        } else if (o.wdQR) {
            h += `<button class="btn ghost sm" data-ctx="panel:qr">${S.I('qr-code')} Edit QR code</button>${swatch('fill', o.wdQR.color, 'QR colour')}`;
        } else if (o.wdRole === 'frame') {
            h += `<button class="btn primary sm" data-ctx="fillframe">${S.I('image-plus')} Add a photo</button><span class="dim small">or drop one from Uploads</span>`;
        } else if (o.type === 'line' || o.wdShapeKind === 'arrow-line' || (o.type === 'path' && !o.fill)) {
            h += `${swatch('stroke', o.stroke, 'Line colour')}<div class="menu-wrap"><button class="btn ghost sm" data-ctx="stroke-menu">${S.I('minus')} ${Math.round(o.strokeWidth)}px</button></div>
                <button class="icon-btn ${o.strokeDashArray ? 'on' : ''}" data-ctx="dash" title="Dashed">${S.I('ellipsis')}</button>`;
        } else if (o.type === 'group' && !o.wdIcon) {
            h += `<button class="btn ghost sm" data-ctx="ungroup">${S.I('ungroup')} Ungroup</button>${swatch('fill', firstFill(o), 'Colour')}`;
        } else {
            const fill = o.wdIcon ? (o.getObjects ? (o.getObjects()[0] || {}).stroke : o.stroke) : o.fill;
            h += `${swatch('fill', fill, 'Colour')}`;
            if (!o.wdIcon && o.type !== 'text') h += `${swatch('stroke', o.strokeWidth ? o.stroke : 'transparent', 'Border')}<div class="menu-wrap"><button class="btn ghost sm" data-ctx="stroke-menu">${S.I('square-dashed')} Border</button></div>`;
            if (o.type === 'rect') h += `<div class="menu-wrap"><button class="btn ghost sm" data-ctx="radius-menu">${S.I('square-dashed')} Corners</button></div>`;
        }
        if (!multi && !isBg(o)) h += `<button class="btn ghost sm" data-ctx="panel:animate">${S.I('sparkles')} Animate</button>`;
        h += `<span class="grow"></span>
            <div class="menu-wrap"><button class="btn ghost sm" data-ctx="panel:position">${S.I('move')} Position</button></div>
            <div class="menu-wrap"><button class="icon-btn" data-ctx="opacity" title="Transparency">${S.I('blend')}</button></div>
            <button class="icon-btn" data-ctx="link" title="Link">${S.I('link')}</button>
            <button class="icon-btn ${o.wdLocked ? 'on' : ''}" data-ctx="lock" title="Lock">${S.I(o.wdLocked ? 'lock' : 'lock-open')}</button>
            <button class="icon-btn" data-ctx="dup" title="Duplicate (Ctrl+D)">${S.I('copy-plus')}</button>
            <button class="icon-btn" data-ctx="del" title="Delete">${S.I('trash-2')}</button>`;
        el.innerHTML = h;
        bindCtx(el);
        const fs = S.$('#fs', el);
        if (fs) fs.addEventListener('change', () => { const v = S.clamp(+fs.value || 12, 4, 1600); active().forEach(t => t.set({ fontSize: v / (t.scaleY || 1) })); cv.requestRenderAll(); commit(); });
    }
    E.renderCtx = renderCtx;
    const firstFill = g => { const c = (g.getObjects ? g.getObjects() : []).find(x => typeof x.fill === 'string' && x.fill && x.fill !== 'transparent'); return c ? c.fill : '#000'; };

    function bindCtx(el) {
        el.onclick = async e => {
            const b = e.target.closest('[data-ctx]'); if (!b) return;
            const a = b.dataset.ctx, o = active()[0];
            if (a.startsWith('panel:')) return openPanel(a.slice(6));
            if (a.startsWith('color:')) return openPanel('color', { prop: a.slice(6) });
            const R = () => { cv.requestRenderAll(); commit(); renderCtx(); };
            switch (a) {
                case 'fs-': case 'fs+': active().forEach(t => { const s = t.fontSize * (t.scaleY || 1); const n = a === 'fs+' ? s + Math.max(1, Math.round(s * .08)) : Math.max(4, s - Math.max(1, Math.round(s * .08))); t.set('fontSize', n / (t.scaleY || 1)); t.initDimensions(); }); R(); break;
                case 'bold': toggleBold(); break;
                case 'italic': toggleItalic(); break;
                case 'underline': toggleProp('underline'); break;
                case 'strike': toggleProp('linethrough'); break;
                case 'align': { const order = ['left', 'center', 'right', 'justify']; setProp('textAlign', order[(order.indexOf(o.textAlign) + 1) % 4]); renderCtx(); break; }
                case 'case': active().forEach(t => { if (!t.wdUpper) { t.wdOrig = t.text; t.set('text', t.text.toUpperCase()); t.wdUpper = true; } else { t.set('text', t.wdOrig && t.wdOrig.toUpperCase() === t.text ? t.wdOrig : t.text.toLowerCase()); t.wdUpper = false; } }); R(); break;
                case 'list': active().forEach(t => { const lines = t.text.split('\n'); const on = lines.every(l => l.startsWith('• ')); t.set('text', lines.map(l => on ? l.replace(/^• /, '') : '• ' + l).join('\n')); }); R(); break;
                case 'spacing': popover(b, `<label class="lbl">Letter spacing <b id="ls-v">${o.charSpacing || 0}</b></label><input type="range" min="-200" max="800" value="${o.charSpacing || 0}" id="ls">
                    <label class="lbl">Line spacing <b id="lh-v">${(o.lineHeight || 1.16).toFixed(2)}</b></label><input type="range" min="0.5" max="3" step="0.02" value="${o.lineHeight || 1.16}" id="lh">`, pop => {
                        S.$('#ls', pop).oninput = e2 => { setProp('charSpacing', +e2.target.value); S.$('#ls-v', pop).textContent = e2.target.value; };
                        S.$('#lh', pop).oninput = e2 => { setProp('lineHeight', +e2.target.value); S.$('#lh-v', pop).textContent = (+e2.target.value).toFixed(2); };
                    }); break;
                case 'opacity': popover(b, `<label class="lbl">Transparency <b id="op-v">${Math.round((o.opacity ?? 1) * 100)}</b></label><input type="range" min="0" max="100" value="${Math.round((o.opacity ?? 1) * 100)}" id="op">`, pop => {
                    S.$('#op', pop).oninput = e2 => { setProp('opacity', +e2.target.value / 100); S.$('#op-v', pop).textContent = e2.target.value; };
                }); break;
                case 'stroke-menu': popover(b, `<label class="lbl">Border weight <b id="sw-v">${Math.round(o.strokeWidth || 0)}</b></label><input type="range" min="0" max="60" value="${o.strokeWidth || 0}" id="sw">
                    <div class="seg" id="dashes"><button data-d="">Solid</button><button data-d="dash">Dashed</button><button data-d="dot">Dotted</button></div>`, pop => {
                        S.$('#sw', pop).oninput = e2 => { const v = +e2.target.value; active().forEach(x => { x.set('strokeWidth', v); if (v && (!x.stroke || x.stroke === 'transparent')) x.set('stroke', '#111111'); }); cv.requestRenderAll(); commit(); S.$('#sw-v', pop).textContent = v; };
                        S.$('#dashes', pop).onclick = e2 => { const d = e2.target.dataset.d; if (d == null) return; active().forEach(x => { const w = Math.max(2, x.strokeWidth || 4); x.set('strokeDashArray', d === 'dash' ? [w * 3, w * 2] : d === 'dot' ? [.1, w * 2] : null); x.set('strokeLineCap', d === 'dot' ? 'round' : x.strokeLineCap); }); cv.requestRenderAll(); commit(); };
                    }); break;
                case 'dash': active().forEach(x => { const w = Math.max(2, x.strokeWidth); x.set('strokeDashArray', x.strokeDashArray ? null : [w * 3, w * 2]); }); R(); break;
                case 'radius-menu': popover(b, `<label class="lbl">Corner rounding <b id="rr-v">${Math.round(o.rx || 0)}</b></label><input type="range" min="0" max="${Math.round(Math.min(o.width, o.height) / 2)}" value="${o.rx || 0}" id="rr">`, pop => {
                    S.$('#rr', pop).oninput = e2 => { const v = +e2.target.value; active().forEach(x => x.type === 'rect' && x.set({ rx: v, ry: v })); cv.requestRenderAll(); commit(); S.$('#rr-v', pop).textContent = v; };
                }); break;
                case 'align-menu': menu(b, [['align-start-vertical', 'Left', () => E.align('left')], ['align-center-vertical', 'Centre', () => E.align('center')], ['align-end-vertical', 'Right', () => E.align('right')], null, ['align-start-horizontal', 'Top', () => E.align('top')], ['align-center-horizontal', 'Middle', () => E.align('middle')], ['align-end-horizontal', 'Bottom', () => E.align('bottom')]]); break;
                case 'flip-menu': menu(b, [['flip-horizontal-2', 'Flip horizontal', () => E.flip('x')], ['flip-vertical-2', 'Flip vertical', () => E.flip('y')]]); break;
                case 'dist-h': E.distribute('h'); break;
                case 'dist-v': E.distribute('v'); break;
                case 'group': E.group(); break;
                case 'ungroup': E.ungroup(); break;
                case 'lock': E.lock(); break;
                case 'dup': E.duplicate(); break;
                case 'del': E.del(); break;
                case 'crop': E.crop(); break;
                case 'crop-apply': E.cropApply(); break;
                case 'crop-cancel': E.cropCancel(); break;
                case 'crop-reset': E.cropCancel(); E.cropReset(); break;
                case 'bgremove': openPanel('photo', { focus: 'bg' }); break;
                case 'fillframe': E.fillFrame(o); break;
                case 'replace': { const f = await S.pickFile('image/*'); if (f[0]) { const n = await S.normaliseImage(f[0]); o.setSrc(n.url, () => { const w = o.getScaledWidth(); o.set({ cropX: 0, cropY: 0 }); o.scaleToWidth(w); if (o.wdAdjust) S.applyAdjust(o); if (o.wdShape) o.clipPath = frameClip(o.wdShape, o.width, o.height); R(); }, { crossOrigin: 'anonymous' }); } break; }
                case 'setbg': E.setAsBackground(o); break;
                case 'link': { const v = await S.prompt('Link', o.wdLink || 'https://', 'Clickable in PDF downloads'); if (v != null) { active().forEach(x => x.wdLink = /^https?:\/\/\S+\.\S+/.test(v) ? v : ''); commit(); S.toast(o.wdLink ? 'Link added' : 'Link removed'); } break; }
                case 'page-anim': openPanel('animate', { page: true }); break;
                case 'page-timing': pageTiming(E.page); break;
            }
        };
    }

    E.setAsBackground = (img) => {
        if (!isImg(img)) return;
        cv.getObjects().filter(o => o.wdRole === 'bgimg').forEach(o => cv.remove(o));
        const k = Math.max(D.w / img.width, D.h / img.height);
        img.set({ scaleX: k, scaleY: k, angle: 0, left: (D.w - img.width * k) / 2, top: (D.h - img.height * k) / 2, wdRole: 'bgimg', wdName: 'Background image', clipPath: null, wdShape: null });
        applyLock(img); img.set({ selectable: false, evented: false });
        const bgIdx = cv.getObjects().findIndex(o => o.wdRole === 'bg');
        cv.moveTo(img, bgIdx + 1);
        cv.discardActiveObject(); cv.requestRenderAll(); commit(); renderCtx();
    };

    // ── Popovers & menus ────────────────────────────────────────
    function hideMenus() { S.$$('.pop, .menu').forEach(p => p.remove()); }
    E.hideMenus = hideMenus;
    function anchor(el, node) {
        hideMenus();
        document.body.appendChild(node);
        const r = el.getBoundingClientRect();
        const w = node.offsetWidth, h = node.offsetHeight;
        node.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
        node.style.top = (r.bottom + 6 + h > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
        setTimeout(() => {
            const off = e => { if (!node.contains(e.target) && !el.contains(e.target)) { node.remove(); document.removeEventListener('mousedown', off, true); } };
            document.addEventListener('mousedown', off, true);
        });
    }
    function popover(el, html, bind) { const n = S.h(`<div class="pop glass">${html}</div>`); anchor(el, n); bind && bind(n); return n; }
    function menu(el, items, at) {
        const n = S.h(`<div class="menu glass">${items.map((it, i) => it ? `<button data-i="${i}">${S.I(it[0])}<span>${S.esc(it[1])}</span>${it[3] ? `<kbd>${it[3]}</kbd>` : ''}</button>` : '<hr>').join('')}</div>`);
        if (at) { hideMenus(); document.body.appendChild(n); n.style.left = Math.min(at.x, innerWidth - n.offsetWidth - 8) + 'px'; n.style.top = Math.min(at.y, innerHeight - n.offsetHeight - 8) + 'px'; setTimeout(() => { const off = e => { if (!n.contains(e.target)) { n.remove(); document.removeEventListener('mousedown', off, true); } }; document.addEventListener('mousedown', off, true); }); }
        else anchor(el, n);
        n.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; n.remove(); items[+b.dataset.i][2](); };
    }
    E.menu = menu;
    function showContext(e) {
        const t = e.target;
        if (t && !isBg(t) && !active().includes(t)) { cv.setActiveObject(t); cv.requestRenderAll(); }
        const has = active().filter(o => !isBg(o)).length;
        menu(null, has ? [
            ['copy', 'Copy', () => E.copy(), 'Ctrl C'], ['clipboard-paste', 'Paste', () => E.paste(), 'Ctrl V'], ['copy-plus', 'Duplicate', () => E.duplicate(), 'Ctrl D'], ['trash-2', 'Delete', () => E.del(), 'Del'], null,
            ['bring-to-front', 'Bring to front', () => E.order('front'), 'Ctrl ⇧ ]'], ['arrow-up', 'Bring forward', () => E.order('forward'), 'Ctrl ]'], ['arrow-down', 'Send backward', () => E.order('backward'), 'Ctrl ['], ['send-to-back', 'Send to back', () => E.order('back'), 'Ctrl ⇧ ['], null,
            active().length > 1 ? ['group', 'Group', () => E.group(), 'Ctrl G'] : ['ungroup', 'Ungroup', () => E.ungroup(), 'Ctrl ⇧ G'],
            ['lock', active()[0] && active()[0].wdLocked ? 'Unlock' : 'Lock', () => E.lock()],
            ...(isImg(active()[0]) ? [['image', 'Set as background', () => E.setAsBackground(active()[0])]] : [])
        ] : [['clipboard-paste', 'Paste', () => E.paste(), 'Ctrl V'], ['square-dashed-mouse-pointer', 'Select all', () => E.selectAll(), 'Ctrl A'], ['paint-bucket', 'Background…', () => openPanel('background')], ['plus', 'Add page', () => E.addPage()]], { x: e.e.clientX, y: e.e.clientY });
    }

    function shortcuts() {
        const rows = [['T', 'Add text'], ['R / C / L', 'Rectangle / circle / line'], ['P', 'Draw'], ['Ctrl Z / Ctrl ⇧ Z', 'Undo / redo'], ['Ctrl C / V / X / D', 'Copy / paste / cut / duplicate'], ['Ctrl G / Ctrl ⇧ G', 'Group / ungroup'],
            ['Ctrl ] / [', 'Forward / backward'], ['Arrows (⇧ ×10)', 'Nudge'], ['Enter', 'Edit text / finish crop'], ['Esc', 'Deselect / stop drawing'], ['Ctrl + / − / 0', 'Zoom in / out / fit'], ['⇧ 1 / ⇧ 2 / ⇧ 0', 'Fit page / zoom to selection / 100%'], ['Space + drag', 'Pan'], ['Two-finger pinch', 'Zoom on touch screens'], ['Ctrl scroll', 'Zoom'], ['Alt while dragging', 'No snapping'], ['Shift while rotating', '15° steps'], ['Double-click', 'Crop a photo · edit text · fill a frame']];
        S.modal({ title: 'Keyboard shortcuts', body: `<div class="keys">${rows.map(([k, d]) => `<div><kbd>${k}</kbd><span>${d}</span></div>`).join('')}</div>` });
    }

    // ── Panels ──────────────────────────────────────────────────
    async function openPanel(id, opts = {}) {
        const ed = S.$('#ed'); if (!ed) return;
        hideMenus();
        if (!id) { ed.classList.add('no-panel'); S.$$('.ed-rail button').forEach(b => b.classList.remove('on')); E.panel = null; setTimeout(relayout, 200); return; }
        const wasHidden = ed.classList.contains('no-panel');
        ed.classList.remove('no-panel');
        if (wasHidden) setTimeout(relayout, 200);
        E.panel = id;
        S.$$('.ed-rail button').forEach(b => b.classList.toggle('on', b.dataset.panel === id));
        if (id !== 'draw' && cv.isDrawingMode) E.setDraw(false);
        const el = S.$('#panel');
        const P = S.panels[id];
        if (!P) { el.innerHTML = ''; return; }
        el.scrollTop = 0;
        await P(el, opts, E);
    }
    E.openPanel = openPanel;
    S.panels = {};

    // Helpers for panels
    E.docColors = () => {
        const set = new Set();
        const walk = o => { [o.fill, o.stroke].forEach(c => { if (typeof c === 'string' && /^#|^rgb/.test(c) && c !== 'transparent') set.add(c.toLowerCase()); }); (o.objects || o._objects || []).forEach(walk); };
        commitPage();
        D.pages.forEach(p => (p.objects || []).forEach(walk));
        return Array.from(set).slice(0, 24);
    };
    E.regenChart = regenChart; E.regenQR = regenQR; E.applyLock = applyLock; E.isBg = isBg; E.isText = isText; E.isImg = isImg; E.frameClip = frameClip;
    E.D = () => D;

    // ── Resize (magic resize) ───────────────────────────────────
    E.resizeDialog = async () => {
        const v = await S.modal({
            title: 'Resize design', wide: true,
            body: `<div class="size-grid">${S.SIZES.map(s => `<label class="size-opt"><input type="radio" name="sz" value="${s.id}"><span>${S.I(s.icon)}<b>${s.name}</b><small>${s.w} × ${s.h}</small></span></label>`).join('')}</div>
                <div class="row gap"><label class="lbl">Custom</label><input class="inp sm" id="rw" type="number" value="${D.w}" min="16" max="8000"> × <input class="inp sm" id="rh" type="number" value="${D.h}" min="16" max="8000"> px</div>
                <label class="check"><input type="checkbox" id="rcopy"> Make a resized copy (keep this one)</label>`,
            onOpen: b => b.addEventListener('change', e => { if (e.target.name === 'sz') { const s = S.size(e.target.value); S.$('#rw', b).value = s.w; S.$('#rh', b).value = s.h; } }),
            actions: [{ label: 'Cancel' }, { label: 'Resize', primary: true, value: b => ({ w: S.clamp(+S.$('#rw', b).value || D.w, 16, 8000), h: S.clamp(+S.$('#rh', b).value || D.h, 16, 8000), copy: S.$('#rcopy', b).checked }) }]
        });
        if (!v) return;
        commitPage();
        const pages = S.resizePages(D.pages, D.w, D.h, v.w, v.h);
        if (v.copy) {
            const copy = Object.assign(JSON.parse(JSON.stringify(D)), { id: S.uid(), title: (D.title || 'Design') + ` (${v.w}×${v.h})`, w: v.w, h: v.h, pages, source: null, updatedAt: Date.now() });
            await E.saveNow();
            await S.db.put('designs', copy);
            S.go('#/design/' + copy.id);
            return;
        }
        D.w = v.w; D.h = v.h; D.pages = pages; E.fitMode = true;
        if (D.source && D.source.mode === 'keep') D.source.mode = 'edit';
        hist = D.pages.map(() => ({ stack: [], i: -1 })); thumbs.clear();
        S.$('#ed-size').textContent = `${D.w} × ${D.h} px`;
        await loadPage(Math.min(E.page, D.pages.length - 1)); renderPages(); E.save();
    };
    // Scale every element to fit the new size, centred; backgrounds stretch.
    S.resizePages = (pages, w, h, nw, nh) => {
        const k = Math.min(nw / w, nh / h), dx = (nw - w * k) / 2, dy = (nh - h * k) / 2;
        return pages.map(p => {
            const out = JSON.parse(JSON.stringify(p));
            out.objects.forEach(o => {
                if (o.wdRole === 'bg') {
                    o.width = nw; o.height = nh; o.left = 0; o.top = 0;
                    if (o.fill && o.fill.coords) { const c = o.fill.coords; c.x1 *= nw / w; c.x2 *= nw / w; c.y1 *= nh / h; c.y2 *= nh / h; }
                    return;
                }
                if (o.wdRole === 'bgimg') {
                    const kk = Math.max(nw / o.width, nh / o.height);
                    o.scaleX = o.scaleY = kk; o.left = (nw - o.width * kk) / 2; o.top = (nh - o.height * kk) / 2; return;
                }
                o.left = o.left * k + dx; o.top = o.top * k + dy;
                if (o.type === 'textbox' || o.type === 'i-text' || o.type === 'text') { o.fontSize *= k; if (o.width) o.width *= k; if (o.strokeWidth) o.strokeWidth *= k; if (o.shadow) { o.shadow.blur *= k; o.shadow.offsetX *= k; o.shadow.offsetY *= k; } }
                else { o.scaleX = (o.scaleX || 1) * k; o.scaleY = (o.scaleY || 1) * k; }
            });
            return out;
        });
    };

    E.duplicateDesign = async () => {
        await E.saveNow();
        const copy = Object.assign(JSON.parse(JSON.stringify(D)), { id: S.uid(), title: (D.title || 'Design') + ' (copy)', updatedAt: Date.now() });
        await S.db.put('designs', copy);
        S.cloud.push(copy);
        S.toast('Copy made');
        S.go('#/design/' + copy.id);
    };

    // Pages → video editor clips (as images).
    E.toVideo = async () => {
        await E.saveNow();
        const b = S.busy('Preparing pages for the video editor…');
        const clips = [];
        for (let i = 0; i < D.pages.length; i++) {
            b.set(i / D.pages.length);
            const url = await S.renderPageJSON(D.pages[i], D.w, D.h, { multiplier: Math.min(1, 1920 / Math.max(D.w, D.h)), format: 'jpeg', quality: .92 });
            const blob = await (await fetch(url)).blob();
            clips.push(new File([blob], `${D.title || 'page'}-${i + 1}.jpg`, { type: 'image/jpeg' }));
        }
        b.done();
        S.home.newVideo(clips, { w: D.w, h: D.h, title: D.title, durs: D.pages.map(p => p.wdDur || 5) });
    };

    // ── Present ─────────────────────────────────────────────────
    E.present = async (startAt) => {
        commitPage();
        const ov = S.h(`<div class="present"><canvas></canvas><div class="present-bar"><button data-p="prev">${S.I('chevron-left')}</button><span id="pp"></span><button data-p="next">${S.I('chevron-right')}</button><button data-p="auto" title="Autoplay">${S.I('play')}</button><button data-p="x" title="Exit (Esc)">${S.I('x')}</button></div><div class="present-notes" hidden></div></div>`);
        document.body.appendChild(ov);
        try { await ov.requestFullscreen(); } catch (e) { }
        const c = S.$('canvas', ov);
        let i = startAt != null ? startAt : E.page, sc = null, t0 = 0, raf = 0, auto = false, alive = true;
        const W = D.w, H = D.h;
        async function show(n) {
            i = S.clamp(n, 0, D.pages.length - 1);
            S.$('#pp', ov).textContent = `${i + 1} / ${D.pages.length}`;
            const z = Math.min(innerWidth / W, innerHeight / H);
            const r = window.devicePixelRatio || 1;
            c.width = W * z * r; c.height = H * z * r; c.style.width = W * z + 'px'; c.style.height = H * z + 'px';
            const next = await S.renderPageJSON(D.pages[i], W, H, { canvas: true, at: 0 });
            if (!alive) return next.dispose();
            if (sc) sc.dispose();
            sc = next; sc._z = z * r; t0 = performance.now();
            const notes = S.$('.present-notes', ov); notes.hidden = !D.pages[i].wdNotes; notes.textContent = D.pages[i].wdNotes || '';
        }
        function loop(now) {
            if (!alive) return;
            raf = requestAnimationFrame(loop);
            if (!sc) return;
            const t = (now - t0) / 1000;
            S.animateFrame(sc, t, W, H);
            sc.renderAll();
            const ctx = c.getContext('2d');
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, c.width, c.height);
            ctx.drawImage(sc.lowerCanvasEl, 0, 0, c.width, c.height);
            if (auto && t > (D.pages[i].wdDur || 5)) { if (i < D.pages.length - 1) show(i + 1); else auto = false; }
        }
        const close = () => { alive = false; cancelAnimationFrame(raf); if (sc) sc.dispose(); ov.remove(); document.removeEventListener('keydown', key, true); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); };
        const key = e => {
            if (e.key === 'Escape') { e.preventDefault(); close(); }
            if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); show(i + 1); }
            if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); show(i - 1); }
        };
        document.addEventListener('keydown', key, true);
        document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && alive && ov.isConnected) { /* stay open in window */ } }, { once: true });
        ov.addEventListener('click', e => {
            const b = e.target.closest('[data-p]');
            if (!b) { if (e.target === c) show(i + 1); return; }
            if (b.dataset.p === 'x') close();
            if (b.dataset.p === 'next') show(i + 1);
            if (b.dataset.p === 'prev') show(i - 1);
            if (b.dataset.p === 'auto') { auto = !auto; b.classList.toggle('on', auto); if (auto) t0 = performance.now(); }
        });
        await show(i);
        raf = requestAnimationFrame(loop);
    };

    // ── Export ──────────────────────────────────────────────────
    E.exportDialog = async () => {
        commitPage();
        const keep = D.source && D.source.mode === 'keep';
        const recSupport = !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
        const v = await S.modal({
            title: 'Download', cls: 'export-modal',
            body: `<div class="fmt-grid">
                ${[['png', 'PNG', 'Best for images with text & transparency'], ['jpg', 'JPG', 'Small file for photos'], ['pdf', 'PDF', keep ? 'Your additions on the original PDF' : 'Documents & printing'], ['svg', 'SVG', 'Vector, current page'], ...(recSupport ? [['video', 'Video', 'Animated pages (MP4/WebM)']] : [])].map(([k, l, d], i) => `<label class="fmt"><input type="radio" name="fmt" value="${k}" ${i === (keep ? 2 : 0) ? 'checked' : ''}><span><b>${l}</b><small>${d}</small></span></label>`).join('')}
                </div>
                <label class="lbl">Pages</label><select class="inp" id="xp"><option value="all">All pages (${D.pages.length})</option><option value="cur">Current page (${E.page + 1})</option>${D.pages.length > 1 ? `<option value="range">Choose pages…</option>` : ''}</select>
                <input class="inp" id="xr" placeholder="e.g. 1-3, 5" hidden>
                <div id="xopts"></div>`,
            onOpen: b => {
                const opts = () => {
                    const f = S.$('input[name=fmt]:checked', b).value;
                    S.$('#xopts', b).innerHTML =
                        (f === 'png' || f === 'jpg' ? `<label class="lbl">Size <b id="xs-v">2×</b> <span class="dim" id="xs-px"></span></label><input type="range" id="xs" min="0.25" max="4" step="0.25" value="2">` : '') +
                        (f === 'png' ? `<label class="check"><input type="checkbox" id="xt"> Transparent background</label>` : '') +
                        (f === 'jpg' ? `<label class="lbl">Quality</label><input type="range" id="xq" min="0.4" max="1" step="0.05" value="0.9">` : '') +
                        (f === 'pdf' && keep ? `<label class="check"><input type="checkbox" id="xf"> Flatten (one image per page)</label>` : '') +
                        (f === 'pdf' && !keep ? `<label class="lbl">Quality</label><select class="inp" id="xpq"><option value="1.5">Standard</option><option value="2.5" selected>Print</option><option value="1">Small file</option></select>` : '') +
                        (f === 'video' ? `<p class="small dim">Each page plays for its timing (set it from the page strip) with its animations. Recording runs in real time.</p>` : '');
                    const xs = S.$('#xs', b);
                    const upd = () => { S.$('#xs-v', b).textContent = xs.value + '×'; S.$('#xs-px', b).textContent = `${Math.round(D.w * xs.value)} × ${Math.round(D.h * xs.value)} px`; };
                    if (xs) { xs.oninput = upd; upd(); }
                };
                b.addEventListener('change', e => { if (e.target.name === 'fmt') opts(); if (e.target.id === 'xp') S.$('#xr', b).hidden = e.target.value !== 'range'; });
                opts();
            },
            actions: [{ label: 'Cancel' }, {
                label: 'Download', primary: true, value: b => ({
                    fmt: S.$('input[name=fmt]:checked', b).value, pages: S.$('#xp', b).value, range: S.$('#xr', b).value,
                    scale: S.$('#xs', b) ? +S.$('#xs', b).value : 2, transparent: S.$('#xt', b) ? S.$('#xt', b).checked : false,
                    quality: S.$('#xq', b) ? +S.$('#xq', b).value : .92, flatten: S.$('#xf', b) ? S.$('#xf', b).checked : false, pdfq: S.$('#xpq', b) ? +S.$('#xpq', b).value : 2
                })
            }]
        });
        if (!v) return;
        let idx = D.pages.map((_, i) => i);
        if (v.pages === 'cur') idx = [E.page];
        if (v.pages === 'range') idx = parseRange(v.range, D.pages.length);
        if (!idx.length) return S.toast('No pages chosen.');
        const name = S.safeName(D.title);
        const busy = S.busy('Preparing your download…');
        try {
            if (v.fmt === 'png' || v.fmt === 'jpg') {
                for (let n = 0; n < idx.length; n++) {
                    busy.set(n / idx.length, `Page ${idx[n] + 1}`);
                    const url = await E.renderForExport(idx[n], { multiplier: v.scale, format: v.fmt === 'jpg' ? 'jpeg' : 'png', quality: v.quality, transparent: v.transparent });
                    S.download(url, `${name}${idx.length > 1 ? '-' + (idx[n] + 1) : ''}.${v.fmt}`);
                    await S.sleep(350);
                }
            } else if (v.fmt === 'pdf') {
                const sub = Object.assign({}, D, { pages: idx.map(i => D.pages[i]) });
                const links = sub.pages.map(p => (p.objects || []).filter(o => o.wdLink).map(o => ({ url: o.wdLink, x: o.left, y: o.top, w: (o.width || 0) * (o.scaleX || 1), h: (o.height || 0) * (o.scaleY || 1) })));
                const blob = await S.exportPDF(sub, (i, o) => S.renderPageJSON(sub.pages[i], D.w, D.h, o), busy, { flatten: v.flatten, multiplier: v.pdfq, links });
                S.download(blob, name + '.pdf');
            } else if (v.fmt === 'svg') {
                const sc = await S.renderPageJSON(D.pages[idx[0]], D.w, D.h, { canvas: true });
                const svg = sc.toSVG({ width: D.w, height: D.h, viewBox: { x: 0, y: 0, width: D.w, height: D.h } });
                sc.dispose();
                S.download(new Blob([svg], { type: 'image/svg+xml' }), name + '.svg');
            } else if (v.fmt === 'video') {
                busy.done();
                await S.recordDesign(D, idx);
                return;
            }
            S.toast('Downloaded');
        } catch (e) { console.error(e); S.toast('Download failed: ' + (e.message || e)); }
        finally { busy.done(); }
    };
    function parseRange(s, n) {
        const out = new Set();
        String(s || '').split(',').forEach(part => {
            const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/); if (!m) return;
            const a = +m[1], b = m[2] ? +m[2] : a;
            for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= n) out.add(i - 1);
        });
        return Array.from(out).sort((a, b) => a - b);
    }

    // Record pages (with animations and transitions) to a video file.
    S.recordDesign = async (design, idx) => {
        const k = Math.min(1, 1920 / Math.max(design.w, design.h));
        const W = Math.round(design.w * k / 2) * 2, H = Math.round(design.h * k / 2) * 2;
        const rec = document.createElement('canvas'); rec.width = W; rec.height = H;
        const ctx = rec.getContext('2d');
        const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || 'video/webm';
        const stream = rec.captureStream(30);
        const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 });
        const chunks = []; mr.ondataavailable = e => e.data.size && chunks.push(e.data);
        const busy = S.busy('Recording video…');
        let stop = false; busy.cancellable(() => { stop = true; });
        const total = idx.reduce((a, i) => a + (design.pages[i].wdDur || 5), 0);
        let elapsed = 0, prevFrame = null;
        mr.start(250);
        for (let n = 0; n < idx.length && !stop; n++) {
            const pj = design.pages[idx[n]], dur = pj.wdDur || 5, trans = n > 0 ? (design.pages[idx[n - 1]].wdTrans || 'none') : 'none';
            const sc = await S.renderPageJSON(pj, design.w, design.h, { canvas: true, at: 0 });
            const start = performance.now();
            await new Promise(res => {
                const frame = () => {
                    if (stop) return res();
                    const t = (performance.now() - start) / 1000;
                    S.animateFrame(sc, t, design.w, design.h); sc.renderAll();
                    ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0);
                    const tp = Math.min(1, t / .6);
                    if (prevFrame && trans !== 'none' && tp < 1) {
                        ctx.drawImage(prevFrame, 0, 0, W, H);
                        if (trans === 'fade') { ctx.globalAlpha = tp; ctx.drawImage(sc.lowerCanvasEl, 0, 0, W, H); }
                        if (trans === 'slide') ctx.drawImage(sc.lowerCanvasEl, W * (1 - ease(tp)), 0, W, H);
                        if (trans === 'zoom') { const s = .6 + .4 * ease(tp); ctx.globalAlpha = tp; ctx.drawImage(sc.lowerCanvasEl, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s); }
                        ctx.globalAlpha = 1;
                    } else ctx.drawImage(sc.lowerCanvasEl, 0, 0, W, H);
                    busy.set((elapsed + Math.min(t, dur)) / total, `${S.fmtTime(elapsed + Math.min(t, dur))} / ${S.fmtTime(total)}`);
                    if (t >= dur) return res();
                    requestAnimationFrame(frame);
                };
                requestAnimationFrame(frame);
            });
            const pf = document.createElement('canvas'); pf.width = W; pf.height = H; pf.getContext('2d').drawImage(rec, 0, 0); prevFrame = pf;
            sc.dispose(); elapsed += dur;
        }
        await new Promise(r => { mr.onstop = r; mr.stop(); });
        busy.done();
        if (stop) return S.toast('Recording cancelled');
        const blob = new Blob(chunks, { type: mime.split(';')[0] });
        S.download(blob, S.safeName(design.title) + (/mp4/.test(mime) ? '.mp4' : '.webm'));
        S.toast('Video downloaded');
    };
})();
