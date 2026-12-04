// ═══════════════════════════════════════════════════════════════
// WebDesks Cut — editor UI: projects home, preview with on-canvas
// handles, multi-track timeline, asset panels, inspector, export.
// Footage stays in this browser (IndexedDB). Project files sync to the
// member's account end-to-end encrypted through the WebDesks Vault.
// ═══════════════════════════════════════════════════════════════
(() => {
    const K = window.K, V = window.WDVault, E = window.CutEngine, $ = K.$, $$ = K.$$, esc = K.esc, I = K.I;
    const APP = 'cut';
    let P = null;            // open project
    let sel = new Set();     // selected clip ids
    let T = 0;               // playhead (s)
    let playing = false, playT0 = 0, playW0 = 0;
    let zoom = 80;           // px per second
    let undo = [], redo = [], live = null;
    let dirty = true, clipboard = null, exporting = null, recording = null;
    let tab = 'media', insTab = null;
    const boxes = new Map();
    const fmtT = (s, frames) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60), r = s - m * 60; return frames ? `${m}:${String(Math.floor(r)).padStart(2, '0')}.${String(Math.floor((r % 1) * (P ? P.fps : 30))).padStart(2, '0')}` : `${m}:${String(Math.floor(r)).padStart(2, '0')}`; };
    const byId = id => P.clips.find(c => c.id === id);
    const selClips = () => P.clips.filter(c => sel.has(c.id));
    const one = () => { const s = selClips(); return s.length === 1 ? s[0] : null; };
    const mainTrack = () => P.tracks.find(t => t.main);
    const VISUAL = ['video', 'image', 'text', 'sticker', 'shape', 'effect', 'adjust'];

    // ── Saving & history ───────────────────────────────────────
    const saveSoon = K.debounce(() => save(), 700);
    async function save() {
        if (!P) return;
        P.updatedAt = Date.now();
        P.duration = E.duration(P);
        await E.putProject(P);
        if (V.key) V.put(APP, { id: P.id, type: 'project', p: P }).catch(e => console.warn('[cut] vault', e));
    }
    function snapshot() { return JSON.stringify(P); }
    // Apply a change with undo. fn may return false to cancel.
    function edit(fn, opts = {}) {
        const before = snapshot();
        if (fn() === false) return;
        if (P.magnet !== false) pack();
        undo.push(before); if (undo.length > 120) undo.shift(); redo = [];
        changed(opts);
    }
    // Continuous edits (sliders, drags): one undo step per gesture.
    function beginLive() { if (!live) live = snapshot(); }
    function endLive() { if (live && live !== snapshot()) { undo.push(live); redo = []; } live = null; saveSoon(); }
    function changed(opts = {}) {
        dirty = true; saveSoon();
        E.gc(P);
        P.clips.forEach(c => { if (c.mediaId) E.elFor(c); });
        drawTimeline();
        if (!opts.keepInspector) drawInspector();
        updateUndo();
    }
    function doUndo() { if (!undo.length) return; redo.push(snapshot()); P = JSON.parse(undo.pop()); sel = new Set([...sel].filter(byId)); changed(); }
    function doRedo() { if (!redo.length) return; undo.push(snapshot()); P = JSON.parse(redo.pop()); sel = new Set([...sel].filter(byId)); changed(); }
    function updateUndo() { const u = $('#undo'), r = $('#redo'); if (u) u.disabled = !undo.length; if (r) r.disabled = !redo.length; }
    // Magnetic main track: clips butt up against each other from 0.
    function pack() {
        const m = mainTrack(); if (!m) return;
        let at = 0;
        P.clips.filter(c => c.track === m.id).sort((a, b) => a.start - b.start).forEach(c => { c.start = +at.toFixed(4); at += c.dur; });
    }

    // ── Boot ───────────────────────────────────────────────────
    K.start({
        gate: $('#gate'), boot: $('#boot'),
        onReady: async ({ user }) => {
            try { await E.openDb(user.id); await E.loadMedia(); await V.init(user.id); }
            catch (e) { console.error(e); $('#gate').hidden = false; $('[data-gate-note]').innerHTML = 'Cut needs browser storage (IndexedDB). Private browsing can block it.'; return; }
            $('#app').hidden = false;
            V.on('status', pill);
            window.addEventListener('hashchange', route);
            window.addEventListener('beforeunload', e => { if (P) save(); if (exporting || recording) { e.preventDefault(); e.returnValue = ''; } });
            route();
            if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
        }
    }).catch(e => { console.error(e); $('#boot').hidden = true; $('#gate').hidden = false; });

    function route() {
        const m = location.hash.match(/^#\/edit\/([\w-]+)/);
        if (m) openProject(m[1]); else home();
    }

    // Encrypted sync pill
    function pill() {
        const el = $('#sync'); if (!el) return;
        if (V.key) { el.className = 'pill ok'; el.innerHTML = `${I('lock', 'sm')} ${esc(V.status === 'local' ? 'Encrypted on this device' : V.label())}`; el.title = 'Project files are encrypted in this browser before they sync. Footage stays on this device.'; }
        else if (V.header) { el.className = 'pill warn'; el.innerHTML = `${I('lock', 'sm')} Encrypted sync locked`; el.title = 'Unlock your vault to sync projects between devices (end-to-end encrypted).'; }
        else { el.className = 'pill'; el.innerHTML = `${I('shield', 'sm')} Encrypted sync: off`; el.title = 'Turn on end-to-end encrypted project sync.'; }
    }
    async function unlockSync() {
        if (V.key) return K.toast('Projects are syncing end-to-end encrypted.');
        if (!V.header) {
            const ok = await K.modal({ title: 'Turn on encrypted sync', body: `<p>Sync your Cut projects to your account, end-to-end encrypted with a vault password only you know. The same vault protects Circle.</p><p class="dim small">Footage (video, photo and audio files) always stays on this device — only the edit (timeline, text, settings) is synced. On another device you relink the files.</p>`, actions: [{ label: 'Not now' }, { label: 'Set up vault', primary: true, value: true }] });
            if (!ok) return;
        }
        await V.screen({ appName: 'Cut sync' });
        pill();
        await pullVault();
        if (!P) home();
    }
    async function pullVault() {
        if (!V.key) return;
        await V.sync();
        const remote = await V.all(APP);
        const local = new Map((await E.projects()).map(p => [p.id, p]));
        for (const r of remote) {
            if (!r.p) continue;
            const l = local.get(r.p.id);
            if (!l || (r.p.updatedAt || 0) > (l.updatedAt || 0)) await E.putProject(r.p);
        }
        for (const l of local.values()) { const r = remote.find(x => x.p && x.p.id === l.id); if (!r || (l.updatedAt || 0) > (r.p.updatedAt || 0)) await V.put(APP, { id: l.id, type: 'project', p: l }); }
    }
    V.on('change', async () => { if (!P) { await pullVault(); home(); } });

    // ── Home ───────────────────────────────────────────────────
    async function home() {
        if (P) { await save(); stop(); P = null; E.gc(null); }
        document.title = 'WebDesks Cut — Video Editor';
        const list = (await E.projects()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        $('#app').innerHTML = `
        <div class="home">
            <header class="home-top">
                <a class="brand" href="#/"><span class="logo cut-logo">✂</span><span class="brand-txt">Cut<small>by WebDesks</small></span></a>
                <div class="grow"></div>
                <button class="pill" id="sync"></button>
                <a class="btn ghost sm" href="/secure/">${I('shield-check', 'sm')} Security</a>
                <a class="btn ghost sm" href="/">${I('arrow-left', 'sm')} WebDesks</a>
            </header>
            <section class="hero-new glass">
                <div><h1>Start a new video</h1><p class="dim">Pick a shape. You can change it any time.</p></div>
                <div class="ratios">${E.RATIOS.slice(0, 6).map(r => `<button class="ratio" data-r="${r[0]}"><span class="rbox" style="aspect-ratio:${r[1]}/${r[2]}"></span><b>${r[0]}</b><small>${{ '16:9': 'YouTube', '9:16': 'TikTok · Reels · Shorts', '1:1': 'Square post', '4:5': 'Instagram feed', '4:3': 'Classic', '3:4': 'Portrait' }[r[0]]}</small></button>`).join('')}</div>
                <div class="drop-hint dim small">${I('upload', 'sm')} Or drop videos, photos or music anywhere to start a project with them.</div>
            </section>
            <h2 class="sec-h">Your projects <span class="dim">${list.length}</span></h2>
            ${list.length ? `<div class="proj-grid">${list.map(p => `<article class="proj glass" data-id="${p.id}">
                <div class="proj-th" style="aspect-ratio:${p.w}/${p.h}">${p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : `<span>${I('film', 'big')}</span>`}<span class="dur">${fmtT(p.duration || 0)}</span></div>
                <div class="proj-meta"><b>${esc(p.title)}</b><span class="dim small">${p.ratio} · ${K.esc(new Date(p.updatedAt).toLocaleDateString())}</span></div>
                <button class="icon-btn xs proj-more" data-more="${p.id}" aria-label="More">${I('ellipsis')}</button></article>`).join('')}</div>`
                : `<div class="empty-proj glass"><p>No projects yet. Your edits are saved on this device as you work${V.key ? ' and synced end-to-end encrypted' : ''}.</p></div>`}
            <section class="feats">
                ${[['layers', 'Multi-track timeline', 'Overlays, picture-in-picture, text, effects and audio tracks with snapping, ripple and markers.'], ['diamond', 'Keyframes', 'Animate position, scale, rotation, opacity and volume with easing.'], ['wand-sparkles', 'Green screen & masks', 'Chroma key, shape masks with feather, 17 blend modes.'], ['gauge', 'Speed curves', 'Constant speed from 0.1× to 10× or Montage, Hero and Bullet curves.'], ['captions', 'Captions', 'Auto captions while you record a voice-over, SRT import & export, karaoke style.'], ['audio-lines', 'Pro audio', 'Voice effects, fades, volume keyframes, sound effects and beat markers.']].map(([ic, h, p]) => `<div class="feat glass">${I(ic)}<b>${h}</b><span class="dim small">${p}</span></div>`).join('')}
            </section>
        </div>`;
        pill();
        $('#sync').onclick = unlockSync;
        $$('.ratio').forEach(b => b.onclick = () => create(b.dataset.r));
        $$('.proj').forEach(el => el.onclick = e => { if (e.target.closest('[data-more]')) return; location.hash = '#/edit/' + el.dataset.id; });
        $$('[data-more]').forEach(b => b.onclick = e => projMenu(e, b.dataset.more));
        dropZone(document.body, async files => { const id = await create('16:9', true); await importFiles(files, true); return id; });
        $('#boot').hidden = true;
    }
    async function create(ratio, noOpen) {
        const p = E.newProject('Untitled video', ratio);
        await E.putProject(p);
        if (V.key) V.put(APP, { id: p.id, type: 'project', p }).catch(() => { });
        location.hash = '#/edit/' + p.id;
        if (noOpen) await openProject(p.id);
        return p.id;
    }
    function projMenu(e, id) {
        e.stopPropagation(); closeMenus();
        const r = e.currentTarget.getBoundingClientRect();
        const m = menu(r, [['pencil', 'Rename', 'rename'], ['copy', 'Duplicate', 'dup'], ['trash-2', 'Delete', 'del', true]]);
        m.onclick = async ev => {
            const b = ev.target.closest('[data-a]'); if (!b) return; closeMenus();
            const p = await E.getProject(id);
            if (b.dataset.a === 'rename') { const t = await K.prompt('Rename project', p.title); if (t) { p.title = t.slice(0, 120); p.updatedAt = Date.now(); await E.putProject(p); if (V.key) await V.put(APP, { id: p.id, type: 'project', p }); home(); } }
            if (b.dataset.a === 'dup') { const c = E.clone(p); c.id = K.uid(); c.title += ' (copy)'; c.updatedAt = Date.now(); c.clips.forEach(x => { x.id = K.uid(); }); await E.putProject(c); if (V.key) await V.put(APP, { id: c.id, type: 'project', p: c }); home(); }
            if (b.dataset.a === 'del') { if (await K.confirm('Delete “' + p.title + '”?', 'The project is removed from every device. Your media files stay in the library.')) { await E.delProject(id); if (V.key) await V.del(APP, id); home(); } }
        };
    }
    function menu(r, items) {
        const m = K.h(`<div class="menu glass" style="top:${Math.min(r.bottom + 6, innerHeight - 40 * items.length - 20)}px;left:${Math.min(r.left, innerWidth - 230)}px">${items.map(it => it === '-' ? '<div class="sep-h"></div>' : `<button data-a="${it[2]}" class="${it[3] ? 'danger' : ''}" ${it[4] ? 'disabled' : ''}>${I(it[0])}<span>${it[1]}</span>${it[5] ? `<kbd>${it[5]}</kbd>` : ''}</button>`).join('')}</div>`);
        document.body.appendChild(m);
        setTimeout(() => document.addEventListener('click', closeMenus, { once: true }), 0);
        return m;
    }
    const closeMenus = () => $$('.menu').forEach(m => m.remove());
    function dropZone(el, onFiles) {
        el.ondragover = e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } };
        el.ondragleave = e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); };
        el.ondrop = e => { document.body.classList.remove('dropping'); if (!e.dataTransfer.files.length) return; e.preventDefault(); onFiles([...e.dataTransfer.files]); };
    }

    // ── Editor ─────────────────────────────────────────────────
    let opening = null;
    async function openProject(id) {
        if (opening && opening.id === id) return opening.p;
        opening = { id, p: doOpen(id) };
        try { return await opening.p; } finally { opening = null; }
    }
    async function doOpen(id) {
        const p = await E.getProject(id);
        if (!p) { K.toast('That project couldn’t be found.'); location.hash = '#/'; return; }
        if (P && P.id === id) return;
        P = p; P.magnet = P.magnet !== false; sel.clear(); T = 0; undo = []; redo = []; playing = false;
        document.title = P.title + ' — WebDesks Cut';
        $('#app').innerHTML = `
        <div class="ed">
            <header class="ed-top">
                <a class="icon-btn" href="#/" title="All projects">${I('chevron-left')}</a>
                <span class="logo cut-logo sm">✂</span>
                <input class="title-in" id="title" value="${esc(P.title)}" aria-label="Project title" maxlength="120">
                <button class="icon-btn" id="undo" title="Undo (Ctrl+Z)">${I('undo-2')}</button>
                <button class="icon-btn" id="redo" title="Redo (Ctrl+Shift+Z)">${I('redo-2')}</button>
                <div class="grow"></div>
                <button class="pill" id="sync"></button>
                <button class="icon-btn" id="keys" title="Keyboard shortcuts">${I('keyboard')}</button>
                <button class="btn primary" id="export">${I('download', 'sm')} Export</button>
            </header>
            <div class="ed-mid">
                <aside class="assets glass">
                    <nav class="a-tabs">${[['media', 'film', 'Media'], ['audio', 'music', 'Audio'], ['text', 'type', 'Text'], ['stickers', 'sticker', 'Stickers'], ['effects', 'sparkles', 'Effects'], ['transitions', 'blend', 'Transitions'], ['filters', 'aperture', 'Filters'], ['captions', 'captions', 'Captions']].map(([id, ic, l]) => `<button data-tab="${id}" class="${tab === id ? 'on' : ''}">${I(ic)}<span>${l}</span></button>`).join('')}</nav>
                    <div class="a-body" id="assets"></div>
                </aside>
                <section class="viewer">
                    <div class="stage" id="stage"><canvas id="cv"></canvas><div class="ovl" id="ovl"></div><div class="safe" id="safe" hidden></div></div>
                    <div class="transport">
                        <span class="tc mono" id="tc">0:00.00</span><span class="dim mono small" id="tdur"></span>
                        <div class="grow"></div>
                        <button class="icon-btn" id="b-start" title="Go to start (Home)">${I('skip-back')}</button>
                        <button class="icon-btn" id="b-back" title="Back 1 frame (←)">${I('chevron-left')}</button>
                        <button class="play-btn" id="b-play" title="Play / pause (Space)">${I('play')}</button>
                        <button class="icon-btn" id="b-fwd" title="Forward 1 frame (→)">${I('chevron-right')}</button>
                        <button class="icon-btn" id="b-end" title="Go to end (End)">${I('skip-forward')}</button>
                        <div class="grow"></div>
                        <select class="inp mini" id="ratio" title="Canvas shape">${E.RATIOS.map(r => `<option ${P.ratio === r[0] ? 'selected' : ''}>${r[0]}</option>`).join('')}</select>
                        <button class="icon-btn" id="b-safe" title="Safe zones">${I('crosshair')}</button>
                        <button class="icon-btn" id="b-full" title="Full screen (F)">${I('maximize')}</button>
                    </div>
                </section>
                <aside class="inspector glass" id="ins"></aside>
            </div>
            <section class="tl glass" id="tl">
                <div class="tl-tools">
                    <button class="icon-btn" data-t="split" title="Split at playhead (S)">${I('scissors')}</button>
                    <button class="icon-btn" data-t="trimL" title="Trim start to playhead (Q)">${I('align-left')}</button>
                    <button class="icon-btn" data-t="trimR" title="Trim end to playhead (W)">${I('align-right')}</button>
                    <button class="icon-btn" data-t="del" title="Delete (Del)">${I('trash-2')}</button>
                    <button class="icon-btn" data-t="dup" title="Duplicate (Ctrl+D)">${I('copy-plus')}</button>
                    <button class="icon-btn" data-t="freeze" title="Freeze frame">${I('snowflake')}</button>
                    <button class="icon-btn" data-t="detach" title="Extract audio">${I('audio-lines')}</button>
                    <button class="icon-btn" data-t="flip" title="Mirror">${I('flip-horizontal-2')}</button>
                    <span class="sep"></span>
                    <button class="icon-btn" data-t="marker" title="Add marker (M)">${I('map-pin')}</button>
                    <button class="icon-btn ${P.magnet ? 'on' : ''}" data-t="magnet" title="Magnetic main track (ripple)">${I('magnet')}</button>
                    <button class="icon-btn on" data-t="snap" title="Snapping">${I('square-dashed')}</button>
                    <button class="icon-btn" data-t="addtrack" title="Add track">${I('plus')}</button>
                    <div class="grow"></div>
                    <span class="small dim" id="tl-info"></span>
                    <button class="icon-btn" data-t="zout" title="Zoom out (-)">${I('zoom-out')}</button>
                    <input type="range" id="zoom" min="8" max="400" value="${zoom}" aria-label="Timeline zoom">
                    <button class="icon-btn" data-t="zin" title="Zoom in (+)">${I('zoom-in')}</button>
                    <button class="icon-btn" data-t="zfit" title="Fit timeline">${I('maximize')}</button>
                </div>
                <div class="tl-body">
                    <div class="tl-heads" id="heads"></div>
                    <div class="tl-scroll" id="tls"><div class="tl-inner" id="tli"><div class="ruler" id="ruler"></div><div class="tracks" id="tracks"></div><div class="playhead" id="ph"><i></i></div></div></div>
                </div>
            </section>
        </div>`;
        pill();
        $('#sync').onclick = unlockSync;
        $('#title').onchange = e => { P.title = e.target.value.trim() || 'Untitled video'; document.title = P.title + ' — WebDesks Cut'; saveSoon(); };
        $('#undo').onclick = doUndo; $('#redo').onclick = doRedo;
        $('#export').onclick = exportDialog;
        $('#keys').onclick = shortcuts;
        $('#b-play').onclick = togglePlay;
        $('#b-start').onclick = () => seek(0); $('#b-end').onclick = () => seek(E.duration(P));
        $('#b-back').onclick = () => seek(T - 1 / P.fps); $('#b-fwd').onclick = () => seek(T + 1 / P.fps);
        $('#b-full').onclick = () => { const s = $('#stage'); (document.fullscreenElement ? document.exitFullscreen() : s.requestFullscreen && s.requestFullscreen()).catch?.(() => { }); };
        $('#b-safe').onclick = e => { $('#safe').hidden = !$('#safe').hidden; e.currentTarget.classList.toggle('on', !$('#safe').hidden); };
        $('#ratio').onchange = e => setRatio(e.target.value);
        $$('.a-tabs [data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; $$('.a-tabs button').forEach(x => x.classList.toggle('on', x === b)); drawAssets(); });
        $$('[data-t]').forEach(b => b.onclick = () => tool(b.dataset.t, b));
        $('#zoom').oninput = e => setZoom(+e.target.value);
        dropZone(document.body, files => importFiles(files, true));
        P.clips.forEach(c => { if (c.mediaId) E.elFor(c); });
        E.onFrame = () => { dirty = true; };
        new ResizeObserver(() => { sizeCanvas(); dirty = true; }).observe($('#stage'));
        stageEvents(); timelineEvents();
        drawAssets(); drawInspector(); drawTimeline(); updateUndo(); sizeCanvas();
        $('#boot').hidden = true;
        loop();
    }
    function setRatio(r) {
        const x = E.RATIOS.find(a => a[0] === r); if (!x) return;
        edit(() => { P.ratio = x[0]; P.w = x[1]; P.h = x[2]; });
        sizeCanvas();
    }
    function sizeCanvas() {
        const st = $('#stage'), cv = $('#cv'); if (!st || !P) return;
        const r = st.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
        const k = Math.min((r.width - 16) / P.w, (r.height - 16) / P.h);
        const cw = Math.max(40, P.w * k), ch = Math.max(40, P.h * k);
        cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
        const scale = Math.min(1, (cw * dpr) / P.w);
        cv.width = Math.round(P.w * scale); cv.height = Math.round(P.h * scale);
        const ov = $('#ovl'), safe = $('#safe');
        [ov, safe].forEach(el => { el.style.width = cw + 'px'; el.style.height = ch + 'px'; el.style.left = (r.width - cw) / 2 + 'px'; el.style.top = (r.height - ch) / 2 + 'px'; });
        dirty = true;
    }

    // ── Playback loop ──────────────────────────────────────────
    let rafId = 0, lastDrawn = -1;
    function loop() {
        cancelAnimationFrame(rafId);
        const step = () => {
            if (!P || exporting) return;
            rafId = requestAnimationFrame(step);
            if (playing) {
                T = playT0 + (performance.now() - playW0) / 1000;
                const end = E.duration(P);
                if (T >= end) { T = end; stop(); }
                dirty = true;
            }
            E.sync(P, T, playing);
            if (dirty || T !== lastDrawn) {
                boxes.clear();
                E.render($('#cv'), P, T, { boxes, placeholders: true });
                dirty = false; lastDrawn = T;
                $('#tc').textContent = fmtT(T, true);
                $('#tdur').textContent = '/ ' + fmtT(E.duration(P), true);
                placePlayhead();
                drawHandles();
            }
        };
        step();
    }
    function togglePlay() { playing ? stop() : play(); }
    function play() {
        E.audio();
        if (T >= E.duration(P) - .02) T = 0;
        playing = true; playT0 = T; playW0 = performance.now();
        $('#b-play').innerHTML = I('pause'); dirty = true;
    }
    function stop() {
        playing = false; E.pauseAll();
        const b = $('#b-play'); if (b) b.innerHTML = I('play'); dirty = true;
    }
    function seek(t) {
        T = K.clamp(t, 0, Math.max(E.duration(P), 0));
        if (playing) { playT0 = T; playW0 = performance.now(); }
        dirty = true;
        followPlayhead();
    }

    // ── Preview handles (move / scale / rotate the selected clip) ──
    function drawHandles() {
        const ov = $('#ovl'); if (!ov) return;
        const c = one();
        const b = c && boxes.get(c.id);
        if (!b || playing || c.kind === 'audio' || c.kind === 'effect' || c.kind === 'adjust') { ov.innerHTML = ''; return; }
        const k = ov.clientWidth / P.w;
        ov.innerHTML = `<div class="hbox" style="left:${b.x * k}px;top:${b.y * k}px;width:${Math.abs(b.w) * k}px;height:${Math.abs(b.h) * k}px;transform:translate(-50%,-50%) rotate(${b.rot}rad)">
            <i class="hd nw" data-h="scale"></i><i class="hd ne" data-h="scale"></i><i class="hd sw" data-h="scale"></i><i class="hd se" data-h="scale"></i><i class="hd rot" data-h="rot">${I('rotate-cw', 'sm')}</i></div>`;
    }
    function stageEvents() {
        const ov = $('#ovl');
        ov.addEventListener('pointerdown', e => {
            const k = ov.clientWidth / P.w, r = ov.getBoundingClientRect();
            const px = (e.clientX - r.left) / k, py = (e.clientY - r.top) / k;
            let c = one();
            const h = e.target.closest('[data-h]');
            if (!h) {
                // Pick the top-most visual clip under the pointer
                const hits = [];
                boxes.forEach((b, id) => { const dx = px - b.x, dy = py - b.y, cs = Math.cos(-b.rot), sn = Math.sin(-b.rot); const lx = dx * cs - dy * sn, ly = dx * sn + dy * cs; if (Math.abs(lx) <= Math.abs(b.w) / 2 && Math.abs(ly) <= Math.abs(b.h) / 2) hits.push(id); });
                const order = P.tracks.map(t => t.id);
                hits.sort((a, b) => order.indexOf(byId(a).track) - order.indexOf(byId(b).track));
                if (!hits.length) { if (sel.size) { sel.clear(); drawTimeline(); drawInspector(); dirty = true; } return; }
                if (!c || !hits.includes(c.id)) { sel = new Set([hits[0]]); c = byId(hits[0]); drawTimeline(); drawInspector(); dirty = true; }
            }
            if (!c) return;
            e.preventDefault(); ov.setPointerCapture(e.pointerId);
            const local = T - c.start, b = boxes.get(c.id) || { x: c.x * P.w, y: c.y * P.h };
            const x0 = E.val(c, 'x', local), y0 = E.val(c, 'y', local), s0 = E.val(c, 'scale', local), r0 = E.val(c, 'rot', local);
            const d0 = Math.hypot(px - b.x, py - b.y), a0 = Math.atan2(py - b.y, px - b.x);
            const mode = h ? h.dataset.h : 'move';
            beginLive();
            const mv = ev => {
                const qx = (ev.clientX - r.left) / k, qy = (ev.clientY - r.top) / k;
                if (mode === 'move') {
                    let nx = x0 + (qx - px) / P.w, ny = y0 + (qy - py) / P.h;
                    if (Math.abs(nx - .5) < .012) nx = .5; if (Math.abs(ny - .5) < .012) ny = .5;
                    setProp(c, 'x', +nx.toFixed(4)); setProp(c, 'y', +ny.toFixed(4));
                } else if (mode === 'scale') setProp(c, 'scale', +K.clamp(s0 * Math.hypot(qx - b.x, qy - b.y) / Math.max(1, d0), .02, 20).toFixed(4));
                else { let a = r0 + (Math.atan2(qy - b.y, qx - b.x) - a0) * 180 / Math.PI; if (!ev.shiftKey) for (const s of [0, 90, 180, -90, -180, 270]) if (Math.abs(a - s) < 4) a = s; setProp(c, 'rot', +a.toFixed(2)); }
                dirty = true;
            };
            const up = () => { ov.removeEventListener('pointermove', mv); ov.removeEventListener('pointerup', up); endLive(); drawInspector(); drawTimeline(); };
            ov.addEventListener('pointermove', mv); ov.addEventListener('pointerup', up);
        });
        ov.addEventListener('dblclick', () => { const c = one(); if (c && c.kind === 'text') { insTab = 'text'; drawInspector(); setTimeout(() => { const t = $('#tx-content'); if (t) { t.focus(); t.select(); } }, 30); } });
    }
    // Set a property; if it has keyframes, write a keyframe at the playhead instead.
    function setProp(c, prop, v) {
        const ks = c.kf && c.kf[prop];
        if (ks && ks.length) {
            const local = +(K.clamp(T - c.start, 0, c.dur)).toFixed(3);
            const k = ks.find(x => Math.abs(x.t - local) < .5 / P.fps);
            if (k) k.v = v; else { ks.push({ t: local, v, e: 'ease' }); ks.sort((a, b) => a.t - b.t); }
        } else c[prop] = v;
    }

    // ── Timeline ───────────────────────────────────────────────
    const HEAD_H = { video: 64, text: 40, audio: 52 };
    function trackH(tr) { return tr.main ? 72 : HEAD_H[tr.kind] || 48; }
    function setZoom(z, anchorT) {
        const s = $('#tls'); const at = anchorT == null ? T : anchorT;
        const off = at * zoom - s.scrollLeft;
        zoom = K.clamp(z, 4, 600); $('#zoom').value = zoom;
        drawTimeline();
        s.scrollLeft = at * zoom - off;
    }
    function drawTimeline() {
        if (!P || !$('#tracks')) return;
        const dur = E.duration(P), width = Math.max(($('#tls').clientWidth || 800) + 200, (dur + 30) * zoom);
        $('#tli').style.width = width + 'px';
        // Ruler
        const step = [.1, .25, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * zoom >= 64) || 600;
        let r = '';
        for (let t = 0; t * zoom < width; t += step) r += `<span style="left:${t * zoom}px">${fmtT(t)}${step < 1 ? '.' + Math.round((t % 1) * 10) : ''}</span>`;
        for (const m of P.markers || []) r += `<b class="marker" style="left:${m.t * zoom}px;--mc:${m.color || '#ffbd59'}" data-marker="${m.id}" title="${esc(m.label || 'Marker')} — ${fmtT(m.t, true)}">${I('map-pin', 'sm')}</b>`;
        $('#ruler').innerHTML = r;
        // Heads + lanes
        $('#heads').innerHTML = `<div class="head-ruler"></div>` + P.tracks.map(tr => `<div class="head ${tr.main ? 'main' : ''}" style="height:${trackH(tr)}px" data-track="${tr.id}">
            <span class="tn">${I(tr.kind === 'audio' ? 'music' : tr.kind === 'text' ? 'type' : tr.main ? 'film' : 'layers', 'sm')} ${esc(tr.name)}</span>
            <span class="th-btns">${tr.kind !== 'text' ? `<button class="icon-btn xs ${tr.muted ? 'on' : ''}" data-mute="${tr.id}" title="Mute">${I(tr.muted ? 'volume-x' : 'volume-2', 'sm')}</button>` : ''}${tr.kind !== 'audio' ? `<button class="icon-btn xs ${tr.hidden ? 'on' : ''}" data-hide="${tr.id}" title="Hide">${I(tr.hidden ? 'eye-off' : 'eye', 'sm')}</button>` : ''}<button class="icon-btn xs ${tr.locked ? 'on' : ''}" data-lock="${tr.id}" title="Lock">${I(tr.locked ? 'lock' : 'lock-open', 'sm')}</button></span></div>`).join('');
        $('#tracks').innerHTML = P.tracks.map(tr => `<div class="lane ${tr.main ? 'main' : ''} ${tr.locked ? 'locked' : ''}" style="height:${trackH(tr)}px" data-lane="${tr.id}">${P.clips.filter(c => c.track === tr.id).map(c => clipHtml(c, tr)).join('')}</div>`).join('');
        $('#tl-info').textContent = `${P.clips.length} clip${P.clips.length === 1 ? '' : 's'} · ${fmtT(dur, true)}`;
        $$('[data-mute]').forEach(b => b.onclick = () => edit(() => { const t = P.tracks.find(x => x.id === b.dataset.mute); t.muted = !t.muted; }));
        $$('[data-hide]').forEach(b => b.onclick = () => edit(() => { const t = P.tracks.find(x => x.id === b.dataset.hide); t.hidden = !t.hidden; }));
        $$('[data-lock]').forEach(b => b.onclick = () => edit(() => { const t = P.tracks.find(x => x.id === b.dataset.lock); t.locked = !t.locked; }));
        $$('.head').forEach(h => h.oncontextmenu = e => { e.preventDefault(); trackMenu(e, h.dataset.track); });
        placePlayhead();
        dirty = true;
    }
    function clipHtml(c, tr) {
        const m = c.mediaId ? E.media.get(c.mediaId) : null;
        const w = Math.max(4, c.dur * zoom), on = sel.has(c.id);
        const label = c.kind === 'text' ? (c.text && c.text.content || 'Text') : c.kind === 'sticker' ? c.emoji : c.kind === 'shape' ? 'Shape' : c.kind === 'effect' ? '✨ ' + (E.EFFECTS[c.effect] || 'Effect') : c.kind === 'adjust' ? '🎚 Adjustment' : (m ? m.name : 'Media offline');
        let bg = '';
        if (c.kind === 'video' && m && m.frames && m.frames.length) {
            const H = trackH(tr) - 4, fw = H * ((m.w / m.h) || 1.7), n = Math.ceil(w / fw);
            bg = `<div class="strip">${Array.from({ length: Math.min(n, 80) }, (_, i) => { const st = E.srcTime(c, c.start + (i + .5) * fw / zoom); const fi = K.clamp(Math.floor(st / (m.duration || 1) * m.frames.length), 0, m.frames.length - 1); return `<img src="${m.frames[fi]}" style="width:${fw}px" alt="">`; }).join('')}</div>`;
        } else if (c.kind === 'image' && m && m.thumb) bg = `<div class="strip tile" style="background-image:url('${m.thumb}')"></div>`;
        let wave = '';
        if ((c.kind === 'audio' || (c.kind === 'video' && tr.main)) && m && m.peaks) {
            const N = Math.min(400, Math.max(8, Math.round(w / 3))), pts = [];
            for (let i = 0; i < N; i++) { const st = E.srcTime(c, c.start + (i + .5) / N * c.dur); const pi = K.clamp(Math.floor(st / (m.duration || 1) * m.peaks.length), 0, m.peaks.length - 1); pts.push(m.peaks[pi] || 0); }
            const vol = c.muted ? 0 : Math.min(1.5, c.volume);
            wave = `<svg class="wave" viewBox="0 0 ${N} 100" preserveAspectRatio="none"><path d="M0 100 ${pts.map((p, i) => `L${i} ${100 - p * 100 * vol} L${i + 1} ${100 - p * 100 * vol}`).join(' ')} L${N} 100Z"/></svg>`;
        }
        const kfs = Object.entries(c.kf || {}).flatMap(([prop, ks]) => ks.map(k => k.t)).filter((v, i, a) => a.indexOf(v) === i);
        const tr0 = c.trans && c.trans.type !== 'none' ? `<span class="tr-badge" title="${esc(E.TRANSITIONS[c.trans.type])}">${I('blend', 'sm')}</span>` : '';
        return `<div class="clip k-${c.kind} ${on ? 'sel' : ''} ${m || !c.mediaId ? '' : 'offline'}" data-clip="${c.id}" style="left:${c.start * zoom}px;width:${w}px">
            ${bg}${wave}${tr0}
            <span class="cl-label">${c.speed !== 1 || c.curve !== 'none' ? `<em>${c.curve !== 'none' ? '〰' : c.speed + '×'}</em>` : ''}${c.muted ? I('volume-x', 'sm') : ''}${esc(label)}</span>
            ${c.fadeIn ? `<span class="fade fi" style="width:${c.fadeIn * zoom}px"></span>` : ''}${c.fadeOut ? `<span class="fade fo" style="width:${c.fadeOut * zoom}px"></span>` : ''}
            ${on ? kfs.map(t => `<i class="kf" style="left:${t * zoom}px"></i>`).join('') : ''}
            <i class="edge l" data-edge="l"></i><i class="edge r" data-edge="r"></i></div>`;
    }
    function placePlayhead() { const ph = $('#ph'); if (ph) ph.style.transform = `translateX(${T * zoom}px)`; }
    function followPlayhead() { const s = $('#tls'); if (!s) return; const x = T * zoom; if (x < s.scrollLeft || x > s.scrollLeft + s.clientWidth - 40) s.scrollLeft = x - s.clientWidth * .3; }
    function timeAt(e) { const s = $('#tls'), r = s.getBoundingClientRect(); return Math.max(0, (e.clientX - r.left + s.scrollLeft) / zoom); }
    function snapT(t, ignore) {
        if (!$('[data-t="snap"]').classList.contains('on')) return t;
        const th = 8 / zoom;
        const pts = [0, T, ...(P.markers || []).map(m => m.t)];
        P.clips.forEach(c => { if (!ignore || !ignore.has(c.id)) pts.push(c.start, c.start + c.dur); });
        let best = t, bd = th;
        for (const p of pts) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } }
        return best;
    }
    function timelineEvents() {
        const s = $('#tls');
        // Seek by ruler / empty space; scrub by dragging
        s.addEventListener('pointerdown', e => {
            const clipEl = e.target.closest('[data-clip]'), mk = e.target.closest('[data-marker]');
            if (mk) { const m = P.markers.find(x => x.id === mk.dataset.marker); if (m) seek(m.t); if (e.detail === 2) markerEdit(m); return; }
            if (clipEl) return clipDown(e, clipEl);
            if (e.target.closest('.ruler') || e.target.closest('#ph') || e.target.classList.contains('lane') || e.target.id === 'tracks') {
                if (!e.target.closest('.ruler') && !e.target.closest('#ph') && !e.shiftKey) { sel.clear(); drawTimeline(); drawInspector(); }
                if (playing) stop();
                seek(timeAt(e));
                s.setPointerCapture(e.pointerId);
                const mv = ev => seek(snapT(timeAt(ev)));
                const up = () => { s.removeEventListener('pointermove', mv); s.removeEventListener('pointerup', up); };
                s.addEventListener('pointermove', mv); s.addEventListener('pointerup', up);
            }
        });
        s.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), timeAt(e)); } }, { passive: false });
        s.addEventListener('contextmenu', e => { const c = e.target.closest('[data-clip]'); if (!c) return; e.preventDefault(); if (!sel.has(c.dataset.clip)) { sel = new Set([c.dataset.clip]); drawTimeline(); drawInspector(); } clipMenu(e); });
        s.addEventListener('scroll', () => { $('#heads').scrollTop = s.scrollTop; });
        $('#heads').addEventListener('wheel', e => { s.scrollTop += e.deltaY; }, { passive: true });
        // Drag from media panel onto the timeline
        s.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/cut-media')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
        s.addEventListener('drop', e => {
            const id = e.dataTransfer.getData('text/cut-media'); if (!id) return;
            e.preventDefault(); e.stopPropagation();
            const lane = e.target.closest('[data-lane]');
            addMedia(E.media.get(id), { at: snapT(timeAt(e)), track: lane && lane.dataset.lane });
        });
    }
    function clipDown(e, el) {
        const c = byId(el.dataset.clip); if (!c) return;
        const tr = E.trackOf(P, c);
        if (e.button === 2) return;
        if (e.shiftKey || e.metaKey || e.ctrlKey) { sel.has(c.id) ? sel.delete(c.id) : sel.add(c.id); drawTimeline(); drawInspector(); return; }
        if (!sel.has(c.id)) { sel = new Set([c.id]); insTab = null; drawInspector(); }
        if (tr && tr.locked) { drawTimeline(); return; }
        const edge = e.target.dataset.edge;
        const s = $('#tls'); s.setPointerCapture(e.pointerId);
        const t0 = timeAt(e), x0 = e.clientX, y0 = e.clientY;
        const orig = selClips().map(x => ({ c: x, start: x.start, dur: x.dur, in: x.in, track: x.track }));
        const m = c.mediaId && E.media.get(c.mediaId);
        let moved = false;
        beginLive();
        const mv = ev => {
            if (!moved && Math.abs(ev.clientX - x0) < 3 && Math.abs(ev.clientY - y0) < 3) return;
            moved = true;
            const dt = timeAt(ev) - t0;
            if (edge === 'l') {
                const o = orig.find(x => x.c === c);
                let ns = snapT(o.start + dt, new Set([c.id]));
                const maxBack = c.kind === 'video' || c.kind === 'audio' ? o.in / E.speedAt(c, 0) : Infinity;
                ns = K.clamp(ns, Math.max(0, o.start - maxBack), o.start + o.dur - 1 / P.fps);
                const d = ns - o.start;
                c.start = ns; c.dur = o.dur - d;
                if (c.kind === 'video' || c.kind === 'audio') c.in = Math.max(0, o.in + d * c.speed);
                shiftKf(c, -d);
            } else if (edge === 'r') {
                const o = orig.find(x => x.c === c);
                let ne = snapT(o.start + o.dur + dt, new Set([c.id]));
                let maxDur = Infinity;
                if ((c.kind === 'video' || c.kind === 'audio') && m) maxDur = E.durFor(c, (m.duration - c.in));
                c.dur = K.clamp(ne - o.start, 1 / P.fps, maxDur);
            } else {
                // Move (snap the dragged clip's edges), possibly to another lane
                const o = orig.find(x => x.c === c);
                let ns = o.start + dt;
                const sn = snapT(ns, sel), se = snapT(ns + o.dur, sel) - o.dur;
                ns = Math.abs(sn - ns) <= Math.abs(se - ns) ? sn : se;
                const d = Math.max(-Math.min(...orig.map(x => x.start)), ns - o.start);
                orig.forEach(x => { x.c.start = +(x.start + d).toFixed(4); });
                const lane = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-lane]');
                if (lane && orig.length === 1) {
                    const tr2 = P.tracks.find(t => t.id === lane.dataset.lane);
                    if (tr2 && !tr2.locked && fits(c, tr2)) c.track = tr2.id;
                }
            }
            drawTimeline(); dirty = true;
        };
        const up = ev => {
            s.removeEventListener('pointermove', mv); s.removeEventListener('pointerup', up);
            if (!moved) { live = null; seek(snapT(timeAt(ev))); drawTimeline(); return; }
            if (!edge) resolveOverlap(c);
            if (P.magnet !== false) pack();
            endLive(); drawTimeline(); drawInspector();
        };
        s.addEventListener('pointermove', mv); s.addEventListener('pointerup', up);
    }
    const fits = (c, tr) => tr.kind === 'audio' ? c.kind === 'audio' : c.kind !== 'audio' && (tr.kind !== 'text' || ['text', 'sticker', 'shape', 'effect', 'adjust'].includes(c.kind));
    function shiftKf(c, d) { for (const ks of Object.values(c.kf || {})) ks.forEach(k => { k.t = +(k.t + d).toFixed(3); }); }
    // Overlapping clips on a non-main track: move the dropped clip to the nearest free spot
    function resolveOverlap(c) {
        const tr = E.trackOf(P, c); if (!tr || tr.main) { if (tr && tr.main) { const others = P.clips.filter(x => x.track === tr.id && x !== c).sort((a, b) => a.start - b.start); const mid = c.start + c.dur / 2; let idx = others.findIndex(x => x.start + x.dur / 2 > mid); if (idx < 0) idx = others.length; others.splice(idx, 0, c); let at = 0; others.forEach(x => { x.start = at; at += x.dur; }); } return; }
        const others = P.clips.filter(x => x.track === c.track && x !== c);
        const hit = others.find(x => x.start < c.start + c.dur - 1e-3 && c.start < x.start + x.dur - 1e-3);
        if (!hit) return;
        // Find another track of this kind with room, or make one
        const kinds = P.tracks.filter(t => t.kind === tr.kind && !t.main && !t.locked);
        for (const t of kinds) { if (!P.clips.some(x => x.track === t.id && x !== c && x.start < c.start + c.dur && c.start < x.start + x.dur)) { c.track = t.id; return; } }
        const nt = { id: K.uid(), kind: tr.kind, name: tr.kind === 'audio' ? 'Audio' : tr.kind === 'text' ? 'Text' : 'Overlay' };
        P.tracks.splice(P.tracks.indexOf(tr), 0, nt); c.track = nt.id;
    }
    function trackFor(kind, at, dur, prefer) {
        const want = kind === 'audio' ? 'audio' : ['text', 'sticker', 'shape', 'effect', 'adjust'].includes(kind) ? 'text' : 'video';
        const cands = P.tracks.filter(t => !t.locked && (prefer ? t.id === prefer : true) && (want === 'video' ? t.kind === 'video' && !t.main : t.kind === want));
        for (const t of cands) if (!P.clips.some(x => x.track === t.id && x.start < at + dur - 1e-3 && at < x.start + x.dur - 1e-3)) return t.id;
        if (prefer) { const t = P.tracks.find(x => x.id === prefer); if (t && fits({ kind }, t) && t.main) return t.id; }
        const nt = { id: K.uid(), kind: want, name: want === 'audio' ? 'Audio' : want === 'text' ? 'Text' : 'Overlay' };
        if (want === 'audio') P.tracks.push(nt);
        else { const mi = P.tracks.findIndex(t => t.main); P.tracks.splice(want === 'text' ? 0 : Math.max(0, mi), 0, nt); }
        return nt.id;
    }
    function trackMenu(e, id) {
        const tr = P.tracks.find(t => t.id === id); if (!tr) return;
        const m = menu({ bottom: e.clientY, left: e.clientX }, [['pencil', 'Rename track', 'ren'], ['chevron-up', 'Move up', 'up', false, tr.main], ['chevron-down', 'Move down', 'down', false, tr.main], '-', ['trash-2', 'Delete track', 'del', true, tr.main]]);
        m.onclick = async ev => {
            const b = ev.target.closest('[data-a]'); if (!b) return; closeMenus();
            const i = P.tracks.indexOf(tr);
            if (b.dataset.a === 'ren') { const n = await K.prompt('Track name', tr.name); if (n) edit(() => { tr.name = n.slice(0, 30); }); }
            if (b.dataset.a === 'up' && i > 0) edit(() => { P.tracks.splice(i, 1); P.tracks.splice(i - 1, 0, tr); });
            if (b.dataset.a === 'down' && i < P.tracks.length - 1) edit(() => { P.tracks.splice(i, 1); P.tracks.splice(i + 1, 0, tr); });
            if (b.dataset.a === 'del') edit(() => { P.clips = P.clips.filter(c => c.track !== id); P.tracks = P.tracks.filter(t => t !== tr); });
        };
    }
    function clipMenu(e) {
        const c = one();
        const m = menu({ bottom: e.clientY, left: e.clientX }, [['scissors', 'Split', 'split', false, false, 'S'], ['copy', 'Copy', 'copy', false, false, '⌘C'], ['clipboard', 'Paste', 'paste', false, !clipboard, '⌘V'], ['copy-plus', 'Duplicate', 'dup', false, false, '⌘D'], '-',
            ['snowflake', 'Freeze frame', 'freeze', false, !c || c.kind !== 'video'], ['audio-lines', 'Extract audio', 'detach', false, !c || c.kind !== 'video'], ['refresh-cw', 'Replace media…', 'replace', false, !c || !c.mediaId], ['layers', 'Move to overlay track', 'overlay', false, !c || !['video', 'image'].includes(c.kind)], '-',
            ['trash-2', 'Delete', 'del', true, false, 'Del']]);
        m.onclick = ev => { const b = ev.target.closest('[data-a]'); if (!b) return; closeMenus(); tool(b.dataset.a); };
    }

    // ── Tools ──────────────────────────────────────────────────
    function tool(t, btn) {
        const c = one(), s = selClips();
        switch (t) {
            case 'split': return split();
            case 'del': if (!s.length) return; return edit(() => { P.clips = P.clips.filter(x => !sel.has(x.id)); sel.clear(); });
            case 'dup': if (!s.length) return; return edit(() => { const ids = []; s.forEach(x => { const d = E.clone(x); d.id = K.uid(); d.start = x.start + x.dur; d.track = E.trackOf(P, x).main ? x.track : trackFor(x.kind, d.start, d.dur, x.track); if (E.trackOf(P, x).main) { P.clips.filter(y => y.track === x.track && y.start > x.start).forEach(y => { y.start += x.dur; }); } P.clips.push(d); ids.push(d.id); }); sel = new Set(ids); });
            case 'copy': clipboard = s.map(E.clone); return K.toast(`Copied ${s.length} clip${s.length === 1 ? '' : 's'}`);
            case 'paste': if (!clipboard) return; return edit(() => { const t0 = Math.min(...clipboard.map(x => x.start)); const ids = []; clipboard.forEach(x => { const d = E.clone(x); d.id = K.uid(); d.start = T + (x.start - t0); d.track = trackFor(d.kind, d.start, d.dur, P.tracks.some(tt => tt.id === x.track && !tt.main) ? x.track : null); P.clips.push(d); ids.push(d.id); }); sel = new Set(ids); });
            case 'trimL': if (!c || T <= c.start || T >= c.start + c.dur) return K.toast('Put the playhead inside the selected clip'); return edit(() => { const d = T - c.start; if (c.mediaId) c.in = E.srcTime(c, T); c.start = T; c.dur -= d; shiftKf(c, -d); });
            case 'trimR': if (!c || T <= c.start || T >= c.start + c.dur) return K.toast('Put the playhead inside the selected clip'); return edit(() => { c.dur = T - c.start; });
            case 'freeze': return freeze();
            case 'detach': return detach();
            case 'replace': return replaceMedia();
            case 'overlay': if (!c) return; return edit(() => { c.track = trackFor(c.kind, c.start, c.dur); c.scale = c.scale === 1 ? .45 : c.scale; c.x = .7; c.y = .3; });
            case 'flip': if (!c) return; return edit(() => { c.flipH = !c.flipH; });
            case 'marker': return edit(() => { P.markers = P.markers || []; P.markers.push({ id: K.uid(), t: +T.toFixed(3), label: '', color: '#ffbd59' }); P.markers.sort((a, b) => a.t - b.t); });
            case 'magnet': P.magnet = !P.magnet; btn && btn.classList.toggle('on', P.magnet); if (P.magnet) edit(() => { }); K.toast(P.magnet ? 'Main track is magnetic: clips close gaps automatically' : 'Free positioning on the main track'); return saveSoon();
            case 'snap': btn.classList.toggle('on'); return K.toast(btn.classList.contains('on') ? 'Snapping on' : 'Snapping off');
            case 'addtrack': return edit(() => { const mi = P.tracks.findIndex(x => x.main); P.tracks.splice(mi, 0, { id: K.uid(), kind: 'video', name: 'Overlay ' + (P.tracks.filter(x => x.kind === 'video').length) }); });
            case 'zin': return setZoom(zoom * 1.3);
            case 'zout': return setZoom(zoom / 1.3);
            case 'zfit': return setZoom(($('#tls').clientWidth - 60) / Math.max(5, E.duration(P)), 0);
        }
    }
    function split() {
        let targets = selClips().filter(c => T > c.start + 1e-3 && T < c.start + c.dur - 1e-3);
        if (!targets.length) targets = P.clips.filter(c => E.trackOf(P, c).main && T > c.start + 1e-3 && T < c.start + c.dur - 1e-3);
        if (!targets.length) return K.toast('Move the playhead over a clip to split it');
        edit(() => {
            const ids = [];
            targets.forEach(a => {
                const b = E.clone(a); b.id = K.uid();
                const local = T - a.start;
                if (a.mediaId) b.in = E.srcTime(a, T);
                b.start = T; b.dur = a.dur - local; a.dur = local;
                b.trans = { type: 'none', dur: .6 }; b.animIn = 'none'; a.animOut = 'none';
                b.fadeIn = 0; a.fadeOut = 0;
                // Keyframes: each half keeps its own
                for (const [prop, ks] of Object.entries(a.kf || {})) {
                    const v = E.val(a, prop, local);
                    a.kf[prop] = ks.filter(k => k.t <= local); if (!a.kf[prop].length || a.kf[prop][a.kf[prop].length - 1].t < local) a.kf[prop].push({ t: +local.toFixed(3), v, e: 'ease' });
                    b.kf[prop] = [{ t: 0, v, e: 'ease' }, ...ks.filter(k => k.t > local).map(k => ({ ...k, t: +(k.t - local).toFixed(3) }))];
                }
                P.clips.push(b); ids.push(b.id);
            });
            sel = new Set(ids);
        });
    }
    async function freeze() {
        const c = one();
        if (!c || c.kind !== 'video' || T <= c.start || T >= c.start + c.dur) return K.toast('Select a video and put the playhead on the frame to freeze');
        const p = await E.elFor(c), el = p.el;
        const cv = document.createElement('canvas'); cv.width = el.videoWidth; cv.height = el.videoHeight;
        cv.getContext('2d').drawImage(el, 0, 0);
        const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
        const m = await E.importFile(new File([blob], `Freeze ${fmtT(T)}.png`, { type: 'image/png' }));
        edit(() => {
            const local = T - c.start;
            const b = E.clone(c); b.id = K.uid(); b.in = E.srcTime(c, T); b.start = T; b.dur = c.dur - local; c.dur = local; b.trans = { type: 'none', dur: .6 };
            const f = Object.assign(E.clone(c), { id: K.uid(), kind: 'image', mediaId: m.id, start: T, dur: 3, in: 0, speed: 1, curve: 'none', kf: {}, trans: { type: 'none', dur: .6 }, animIn: 'none', animOut: 'none' });
            const tr = E.trackOf(P, c);
            if (tr.main) P.clips.filter(x => x.track === c.track && x.start >= T - 1e-3 && x !== c).forEach(x => { x.start += 3; });
            b.start = T + 3;
            P.clips.push(f, b); sel = new Set([f.id]);
        });
        drawAssets();
        K.toast('Freeze frame added (3 s)');
    }
    function detach() {
        const c = one();
        if (!c || c.kind !== 'video') return K.toast('Select a video clip');
        const m = E.media.get(c.mediaId);
        if (m && m.hasAudio === false) return K.toast('This video has no sound');
        edit(() => {
            const a = Object.assign(E.defaults('audio'), { mediaId: c.mediaId, start: c.start, dur: c.dur, in: c.in, speed: c.speed, curve: c.curve, volume: c.volume, fadeIn: c.fadeIn, fadeOut: c.fadeOut, voice: c.voice });
            if (c.kf && c.kf.volume) a.kf = { volume: E.clone(c.kf.volume) };
            a.track = trackFor('audio', a.start, a.dur);
            c.muted = true;
            P.clips.push(a); sel = new Set([a.id]);
        });
        K.toast('Audio extracted to its own track');
    }
    async function replaceMedia() {
        const c = one(); if (!c || !c.mediaId) return;
        const [f] = await K.pickFile(c.kind === 'audio' ? 'audio/*' : 'video/*,image/*');
        if (!f) return;
        const m = await withBusy('Importing…', () => E.importFile(f));
        edit(() => { c.mediaId = m.id; c.kind = m.type === 'image' ? 'image' : m.type; c.in = 0; if (m.type !== 'image') c.dur = Math.min(c.dur, E.durFor(c, m.duration)); });
        drawAssets();
    }
    async function markerEdit(m) {
        const ok = await K.modal({ title: 'Marker at ' + fmtT(m.t, true), body: `<label class="lbl">Label</label><input class="inp" id="mk-l" value="${esc(m.label || '')}" placeholder="Beat, cut here, B-roll…"><label class="lbl">Colour</label><div class="row gap">${['#ffbd59', '#ff6b6b', '#4cc76a', '#5b7bff', '#c86bff'].map(c => `<label class="swatch"><input type="radio" name="mkc" value="${c}" ${m.color === c ? 'checked' : ''}><i style="background:${c}"></i></label>`).join('')}</div>`, actions: [{ label: 'Delete', danger: true, value: 'del' }, { label: 'Cancel' }, { label: 'Save', primary: true, value: b => ({ label: $('#mk-l', b).value, color: ($('[name=mkc]:checked', b) || {}).value || m.color }) }] });
        if (ok === 'del') edit(() => { P.markers = P.markers.filter(x => x !== m); });
        else if (ok) edit(() => { const x = P.markers.find(y => y.id === m.id); Object.assign(x, ok); });
    }

    // ── Adding things ──────────────────────────────────────────
    async function importFiles(files, add) {
        const ok = [];
        for (const f of files) {
            try { ok.push(await withBusy(`Importing ${f.name}…`, step => E.importFile(f, step))); }
            catch (e) { K.toast(e.message, 4000); }
        }
        if (P) { drawAssets(); if (add) for (const m of ok) addMedia(m); }
        return ok;
    }
    async function withBusy(msg, fn) {
        const el = K.h(`<div class="busy glass"><span class="spinner sm"></span> <span>${esc(msg)}</span></div>`);
        document.body.appendChild(el);
        try { return await fn(s => { $('span:last-child', el).textContent = msg + ' ' + s; }); } finally { el.remove(); }
    }
    function addMedia(m, o = {}) {
        if (!m) return;
        const kind = m.type === 'audio' ? 'audio' : m.type;
        const c = Object.assign(E.defaults(kind), { mediaId: m.id, dur: m.type === 'image' ? 4 : m.duration });
        const tr = o.track && P.tracks.find(t => t.id === o.track);
        edit(() => {
            if (kind === 'audio') { c.start = o.at != null ? o.at : T; c.track = trackFor('audio', c.start, c.dur, tr && tr.kind === 'audio' ? tr.id : null); }
            else if (tr && !tr.main && fits(c, tr)) { c.start = o.at != null ? o.at : T; c.track = trackFor(kind, c.start, c.dur, tr.id); c.scale = .5; c.x = .68; c.y = .32; }
            else {
                const main = mainTrack(); c.track = main.id;
                const list = P.clips.filter(x => x.track === main.id).sort((a, b) => a.start - b.start);
                if (o.at != null) {
                    const idx = list.findIndex(x => x.start + x.dur / 2 > o.at);
                    const at = idx < 0 ? E.duration({ clips: list }) : list[idx].start;
                    list.filter(x => x.start >= at - 1e-3).forEach(x => { x.start += c.dur; });
                    c.start = at;
                } else c.start = list.length ? Math.max(...list.map(x => x.start + x.dur)) : 0;
            }
            P.clips.push(c); sel = new Set([c.id]);
        });
        E.elFor(c);
    }
    function addClip(kind, props, dur = 4) {
        const c = Object.assign(E.defaults(kind), { start: T, dur }, props);
        edit(() => { c.track = trackFor(kind, c.start, c.dur); P.clips.push(c); sel = new Set([c.id]); });
        insTab = null; drawInspector();
        return c;
    }

    // ── Asset panels ───────────────────────────────────────────
    function drawAssets() {
        const el = $('#assets'); if (!el) return;
        const fn = { media: aMedia, audio: aAudio, text: aText, stickers: aStickers, effects: aEffects, transitions: aTransitions, filters: aFilters, captions: aCaptions }[tab];
        fn(el);
    }
    function aMedia(el) {
        const list = [...E.media.values()].filter(m => m.type !== 'audio' && !m.sfx).sort((a, b) => b.added - a.added);
        const missing = [...new Set(P.clips.filter(c => c.mediaId && !E.media.has(c.mediaId)).map(c => c.mediaId))];
        el.innerHTML = `<div class="a-head"><h3>Media</h3><button class="btn primary sm" id="imp">${I('upload', 'sm')} Import</button></div>
            ${missing.length ? `<div class="warn-box">${I('triangle-alert', 'sm')} ${missing.length} file${missing.length > 1 ? 's are' : ' is'} on another device. <button class="btn sm" id="relink">Relink</button></div>` : ''}
            ${list.length ? `<div class="m-grid">${list.map(m => `<div class="m-item" draggable="true" data-m="${m.id}" title="${esc(m.name)}"><div class="m-th">${m.thumb ? `<img src="${m.thumb}" alt="">` : I('film')}${m.type === 'video' ? `<span class="dur">${fmtT(m.duration)}</span>` : ''}<button class="m-add" data-add="${m.id}" title="Add to timeline">${I('plus', 'sm')}</button></div><span class="m-name">${esc(m.name)}</span></div>`).join('')}</div>`
                : `<div class="a-empty">${I('film', 'big')}<p>Import videos and photos, or drop them here.</p><p class="dim small">Files stay on this device — they’re never uploaded.</p></div>`}`;
        $('#imp', el).onclick = async () => importFiles(await K.pickFile('video/*,image/*,audio/*', true), true);
        if ($('#relink', el)) $('#relink', el).onclick = relink;
        mediaItemEvents(el);
    }
    function mediaItemEvents(el) {
        $$('[data-m]', el).forEach(it => {
            it.ondragstart = e => { e.dataTransfer.setData('text/cut-media', it.dataset.m); e.dataTransfer.effectAllowed = 'copy'; };
            it.ondblclick = () => addMedia(E.media.get(it.dataset.m));
            it.oncontextmenu = e => {
                e.preventDefault();
                const m = menu({ bottom: e.clientY, left: e.clientX }, [['plus', 'Add to main track', 'main'], ['layers', 'Add as overlay', 'ov'], '-', ['trash-2', 'Remove from library', 'del', true]]);
                m.onclick = async ev => {
                    const b = ev.target.closest('[data-a]'); if (!b) return; closeMenus();
                    const md = E.media.get(it.dataset.m);
                    if (b.dataset.a === 'main') addMedia(md);
                    if (b.dataset.a === 'ov') addMedia(md, { track: trackFor(md.type, T, md.duration || 4), at: T });
                    if (b.dataset.a === 'del') { const used = P.clips.some(c => c.mediaId === md.id); if (await K.confirm('Remove ' + md.name + '?', used ? 'It’s used in this project — those clips will show as offline.' : 'It will be removed from this device.', 'Remove')) { await E.delMedia(md.id); E.media.delete(md.id); drawAssets(); dirty = true; } }
                };
            };
        });
        $$('[data-add]', el).forEach(b => b.onclick = e => { e.stopPropagation(); addMedia(E.media.get(b.dataset.add)); });
    }
    async function relink() {
        const missing = [...new Set(P.clips.filter(c => c.mediaId && !E.media.has(c.mediaId)).map(c => c.mediaId))];
        for (const id of missing) {
            const c = P.clips.find(x => x.mediaId === id);
            const [f] = await K.pickFile(c.kind === 'audio' ? 'audio/*,video/*' : c.kind === 'image' ? 'image/*' : 'video/*');
            if (!f) break;
            const m = await withBusy('Importing ' + f.name, s => E.importFile(f, s));
            edit(() => P.clips.filter(x => x.mediaId === id).forEach(x => { x.mediaId = m.id; }));
        }
        drawAssets();
    }
    function aAudio(el) {
        const list = [...E.media.values()].filter(m => m.type === 'audio').sort((a, b) => b.added - a.added);
        el.innerHTML = `<div class="a-head"><h3>Audio</h3><button class="btn primary sm" id="imp">${I('upload', 'sm')} Import</button></div>
            <button class="btn wide rec-btn" id="rec">${I('mic', 'sm')} Record voice-over</button>
            <button class="btn wide" id="extract">${I('audio-lines', 'sm')} Extract audio from selected video</button>
            <h4 class="a-sub">Sound effects</h4>
            <div class="sfx">${Object.entries(SFX).map(([k, v]) => `<button class="chip-btn" data-sfx="${k}">${v[0]} ${v[1]}</button>`).join('')}</div>
            <h4 class="a-sub">Your audio</h4>
            ${list.length ? `<div class="a-list">${list.map(m => `<div class="a-row" draggable="true" data-m="${m.id}"><span class="a-ic">${m.sfx ? '🔊' : m.voice ? '🎙️' : '🎵'}</span><span class="grow ell">${esc(m.name)}<small class="dim"> ${fmtT(m.duration, true)}</small></span><button class="icon-btn xs" data-prev="${m.id}" title="Preview">${I('play', 'sm')}</button><button class="icon-btn xs" data-add="${m.id}" title="Add at playhead">${I('plus', 'sm')}</button></div>`).join('')}</div>` : '<p class="dim small">Import music (MP3, WAV, M4A…) — it stays on this device.</p>'}`;
        $('#imp', el).onclick = async () => importFiles(await K.pickFile('audio/*', true), true);
        $('#rec', el).onclick = voiceOver;
        $('#extract', el).onclick = detach;
        $$('[data-sfx]', el).forEach(b => b.onclick = async () => { const m = await sfx(b.dataset.sfx); addMedia(m); drawAssets(); });
        let prevEl = null;
        $$('[data-prev]', el).forEach(b => b.onclick = async () => { if (prevEl) { prevEl.pause(); prevEl = null; return; } prevEl = new Audio(await E.mediaURL(b.dataset.prev)); prevEl.play(); });
        mediaItemEvents(el);
    }
    function aText(el) {
        el.innerHTML = `<div class="a-head"><h3>Text</h3></div>
            <button class="btn primary wide" id="add-text">${I('type', 'sm')} Add text</button>
            <h4 class="a-sub">Styles</h4>
            <div class="ts-grid">${Object.entries(E.TEXT_STYLES).map(([k, s]) => `<button class="ts" data-style="${k}" style="${tsCss(s)}">${esc(s.n)}</button>`).join('')}</div>
            <h4 class="a-sub">Templates</h4>
            <div class="tpl-list">${TEXT_TPL.map((t, i) => `<button class="tpl" data-tpl="${i}"><b>${esc(t.n)}</b><span class="dim small">${esc(t.d)}</span></button>`).join('')}</div>`;
        $('#add-text', el).onclick = () => addText({});
        $$('[data-style]', el).forEach(b => b.onclick = () => { const c = one(); if (c && c.kind === 'text') { edit(() => applyStyle(c, b.dataset.style)); } else addText({}, b.dataset.style); });
        $$('[data-tpl]', el).forEach(b => b.onclick = () => TEXT_TPL[+b.dataset.tpl].add());
    }
    const tsCss = s => `color:${s.color};${s.bg ? `background:${s.bg};` : ''}${s.stroke ? `-webkit-text-stroke:${Math.min(2, s.strokeW / 4)}px ${s.stroke};paint-order:stroke fill;` : ''}${s.glow ? `text-shadow:0 0 8px ${s.glow},0 0 16px ${s.glow};` : s.shadow ? 'text-shadow:0 3px 6px rgba(0,0,0,.6);' : ''}font-family:'${s.font || 'Inter'}';font-weight:${s.bold ? 800 : 600};${s.italic ? 'font-style:italic;' : ''}`;
    function applyStyle(c, key) {
        const s = E.TEXT_STYLES[key]; if (!s) return;
        c.text = Object.assign(c.text || E.textDefaults(), { color: s.color, stroke: s.stroke || '', strokeW: s.strokeW || 0, shadow: !!s.shadow, glow: s.glow || '', bg: s.bg || '', bold: s.bold !== undefined ? s.bold : c.text.bold, italic: !!s.italic, hl: s.hl || '', style: key });
        if (s.font) c.text.font = s.font;
    }
    function addText(t, style = 'bold', o = {}) {
        const c = addClip('text', Object.assign({ text: Object.assign(E.textDefaults(), t), y: .5, animIn: 'pop' }, o), o.dur || 4);
        edit(() => applyStyle(c, style));
        insTab = 'text'; drawInspector();
        setTimeout(() => { const x = $('#tx-content'); if (x) { x.focus(); x.select(); } }, 50);
        return c;
    }
    const TEXT_TPL = [
        { n: 'Big title', d: 'Bold centred title that pops in', add: () => addText({ content: 'YOUR TITLE', size: 150, font: 'Anton', spacing: 2 }, 'bold', { animIn: 'zoom', animOut: 'fade' }) },
        { n: 'Lower third', d: 'Name & role in a box', add: () => addText({ content: 'Alex Morgan\nFounder, Studio North', size: 56, align: 'left', width: .5 }, 'boxdark', { x: .3, y: .82, animIn: 'left', animOut: 'left' }) },
        { n: 'Subscribe call-out', d: 'Neon reminder with a pulse', add: () => addText({ content: 'SUBSCRIBE ▶', size: 90, font: 'Bebas Neue' }, 'neon', { y: .78, animIn: 'pop', animLoop: 'pulse' }) },
        { n: 'Quote', d: 'Elegant italic quote', add: () => addText({ content: '“Make it simple, but significant.”', size: 80 }, 'elegant', { animIn: 'blur', animOut: 'fade' }) },
        { n: 'Typewriter', d: 'Letters appear one by one', add: () => addText({ content: 'Once upon a time…', size: 80, font: 'Roboto Mono', bold: false }, 'plain', { animIn: 'type', animInDur: 2 }) },
        { n: 'Countdown 3-2-1', d: 'Three numbers, one per second', add: () => { ['3', '2', '1'].forEach((n, i) => { const c = Object.assign(E.defaults('text'), { start: T + i, dur: 1, text: Object.assign(E.textDefaults(), { content: n, size: 320, font: 'Anton' }), animIn: 'zoom', animInDur: .3, animOut: 'fade', animOutDur: .25 }); applyStyle(c, 'bold'); edit(() => { c.track = trackFor('text', c.start, 1); P.clips.push(c); }); }); } },
        { n: 'Karaoke line', d: 'Words light up as it plays', add: () => addText({ content: 'Sing along with every word', size: 72 }, 'karaoke', { y: .82, dur: 4 }) }
    ];
    function aStickers(el) {
        el.innerHTML = `<div class="a-head"><h3>Stickers</h3></div>
            <div class="st-grid">${E.STICKERS.map(s => `<button data-st="${s}">${s}</button>`).join('')}</div>
            <h4 class="a-sub">Shapes</h4>
            <div class="sh-grid">${[['rect', 'Rectangle'], ['circle', 'Circle'], ['triangle', 'Triangle'], ['star', 'Star'], ['heart', 'Heart']].map(([s, n]) => `<button data-sh="${s}" title="${n}"><svg viewBox="-50 -50 100 100"><path d="${shapeSvg(s)}"/></svg></button>`).join('')}</div>
            <button class="btn wide" id="add-bar">${I('rectangle-horizontal', 'sm')} Add colour bar (for text backgrounds)</button>`;
        $$('[data-st]', el).forEach(b => b.onclick = () => addClip('sticker', { emoji: b.dataset.st, size: 260, animIn: 'pop', animLoop: 'float' }, 3));
        $$('[data-sh]', el).forEach(b => b.onclick = () => addClip('shape', { shape: b.dataset.sh, sw: 400, sh: 400, fill: '#5b7bff' }, 4));
        $('#add-bar', el).onclick = () => addClip('shape', { shape: 'rect', sw: P.w, sh: Math.round(P.h * .14), fill: '#000000', opacity: .6, y: .85, radius: 0 }, 4);
    }
    const shapeSvg = s => ({ rect: 'M-40-40H40V40H-40Z', circle: 'M-40 0A40 40 0 1 0 40 0A40 40 0 1 0 -40 0', triangle: 'M0-42L42 38H-42Z', star: 'M0-44L12-14L44-13L18 6L28 38L0 20L-28 38L-18 6L-44-13L-12-14Z', heart: 'M0 34C-50 2-34-40 0-16C34-40 50 2 0 34Z' }[s]);
    function aEffects(el) {
        el.innerHTML = `<div class="a-head"><h3>Effects</h3></div><p class="dim small">Effects apply to everything below them for as long as the effect clip lasts.</p>
            <div class="fx-grid">${Object.entries(E.EFFECTS).map(([k, n]) => `<button class="fx" data-fx="${k}"><span class="fx-ic fx-${k}"></span>${esc(n)}</button>`).join('')}</div>
            <button class="btn wide" id="add-adj">${I('sliders-horizontal', 'sm')} Add adjustment layer</button>`;
        $$('[data-fx]', el).forEach(b => b.onclick = () => addClip('effect', { effect: b.dataset.fx, amt: .6 }, 3));
        $('#add-adj', el).onclick = () => { addClip('adjust', {}, 5); insTab = 'adjust'; drawInspector(); };
    }
    function aTransitions(el) {
        const c = one(), ok = c && canTransition(c);
        el.innerHTML = `<div class="a-head"><h3>Transitions</h3></div>
            <p class="dim small">${ok ? `Plays as <b>${esc(clipName(c))}</b> starts.` : 'Select a clip on the main track that follows another clip, then pick a transition.'}</p>
            <div class="tr-grid">${Object.entries(E.TRANSITIONS).map(([k, n]) => `<button class="trn ${ok && c.trans.type === k ? 'on' : ''}" data-tr="${k}" ${ok ? '' : 'disabled'}><span class="tr-ic tr-${k}"></span>${esc(n)}</button>`).join('')}</div>
            ${ok ? `<label class="lbl">Duration <b id="trd-v">${c.trans.dur.toFixed(1)} s</b></label><input type="range" id="trd" min=".1" max="3" step=".1" value="${c.trans.dur}">` : ''}
            <button class="btn wide" id="tr-all" ${ok && c.trans.type !== 'none' ? '' : 'disabled'}>${I('copy', 'sm')} Apply to all main-track cuts</button>`;
        $$('[data-tr]', el).forEach(b => b.onclick = () => { edit(() => { c.trans.type = b.dataset.tr; }); drawAssets(); seek(Math.max(c.start - .3, 0)); play(); setTimeout(() => { if (playing && T > c.start + c.trans.dur + .3) stop(); }, (c.trans.dur + .7) * 1000); });
        if ($('#trd', el)) { $('#trd', el).oninput = e => { beginLive(); c.trans.dur = +e.target.value; $('#trd-v').textContent = c.trans.dur.toFixed(1) + ' s'; dirty = true; drawTimeline(); }; $('#trd', el).onchange = endLive; }
        $('#tr-all', el).onclick = () => edit(() => P.clips.filter(x => canTransition(x)).forEach(x => { x.trans = { type: c.trans.type, dur: c.trans.dur }; }));
    }
    function canTransition(c) {
        const tr = E.trackOf(P, c); if (!tr || !tr.main) return false;
        return P.clips.some(x => x.track === c.track && x !== c && Math.abs(x.start + x.dur - c.start) < .05);
    }
    const clipName = c => c.kind === 'text' ? (c.text.content || 'Text').slice(0, 30) : (E.media.get(c.mediaId) || {}).name || c.kind;
    function aFilters(el) {
        const c = one(), m = c && c.mediaId && E.media.get(c.mediaId);
        const can = c && ['video', 'image', 'adjust'].includes(c.kind);
        const th = m && m.thumb;
        el.innerHTML = `<div class="a-head"><h3>Filters</h3></div>
            <p class="dim small">${can ? `Applied to <b>${esc(c.kind === 'adjust' ? 'adjustment layer' : clipName(c))}</b>.` : 'Select a video or photo — or add a filter as an adjustment layer to colour-grade everything below it.'}</p>
            <div class="fl-grid">${Object.entries(E.FILTERS).map(([k, f]) => `<button class="fl ${can && c.filter === k ? 'on' : ''}" data-fl="${k}"><span class="fl-th" style="${th ? `background-image:url('${th}');` : ''}filter:${E.filterOf({ filter: k, filterAmt: 1, adj: {} })}">${f.ov ? `<i style="background:${f.ov[0]};mix-blend-mode:${f.ov[1]};opacity:${f.ov[2]}"></i>` : ''}</span>${esc(f.n)}</button>`).join('')}</div>
            ${can ? `<label class="lbl">Intensity <b id="fa-v">${Math.round((c.filterAmt ?? 1) * 100)}</b></label><input type="range" id="fa" min="0" max="1" step=".01" value="${c.filterAmt ?? 1}">` : ''}`;
        $$('[data-fl]', el).forEach(b => b.onclick = () => {
            if (can) { edit(() => { c.filter = b.dataset.fl; }, { keepInspector: false }); drawAssets(); }
            else { addClip('adjust', { filter: b.dataset.fl }, Math.max(3, E.duration(P) - T || 5)); drawAssets(); }
        });
        if ($('#fa', el)) { $('#fa', el).oninput = e => { beginLive(); c.filterAmt = +e.target.value; $('#fa-v').textContent = Math.round(c.filterAmt * 100); dirty = true; }; $('#fa', el).onchange = endLive; }
    }
    function aCaptions(el) {
        const caps = captionClips();
        el.innerHTML = `<div class="a-head"><h3>Captions</h3></div>
            <button class="btn primary wide" id="cap-rec">${I('mic', 'sm')} Record voice-over with auto captions</button>
            <div class="row gap"><button class="btn sm grow" id="cap-imp">${I('upload', 'sm')} Import SRT / VTT</button><button class="btn sm grow" id="cap-exp" ${caps.length ? '' : 'disabled'}>${I('download', 'sm')} Export SRT</button></div>
            <button class="btn wide" id="cap-script">${I('type', 'sm')} Paste a script → timed captions</button>
            ${caps.length ? `<label class="lbl">Style for all captions</label><select class="inp" id="cap-style">${Object.entries(E.TEXT_STYLES).map(([k, s]) => `<option value="${k}">${esc(s.n)}</option>`).join('')}</select>` : ''}
            <h4 class="a-sub">Lines <span class="dim">${caps.length}</span></h4>
            <div class="cap-list">${caps.map(c => `<div class="cap ${sel.has(c.id) ? 'on' : ''}" data-cap="${c.id}"><span class="mono small dim">${fmtT(c.start, true)}</span><textarea class="inp" rows="1" data-capt="${c.id}">${esc(c.text.content)}</textarea></div>`).join('') || '<p class="dim small">No captions yet.</p>'}</div>`;
        $('#cap-rec', el).onclick = () => voiceOver(true);
        $('#cap-imp', el).onclick = importSrt;
        $('#cap-exp', el).onclick = () => K.download(new Blob([toSrt(caps)], { type: 'text/plain' }), K.esc(P.title).replace(/[^\w -]+/g, '') + '.srt');
        $('#cap-script', el).onclick = scriptCaptions;
        if ($('#cap-style', el)) $('#cap-style', el).onchange = e => edit(() => caps.forEach(c => applyStyle(c, e.target.value)));
        $$('[data-cap]', el).forEach(r => r.onclick = e => { if (e.target.tagName === 'TEXTAREA') return; const c = byId(r.dataset.cap); sel = new Set([c.id]); seek(c.start + .01); drawTimeline(); drawInspector(); drawAssets(); });
        $$('[data-capt]', el).forEach(t => { t.onfocus = () => { const c = byId(t.dataset.capt); seek(c.start + .01); beginLive(); }; t.oninput = () => { byId(t.dataset.capt).text.content = t.value; dirty = true; }; t.onblur = () => { endLive(); drawTimeline(); }; });
    }
    const captionClips = () => P.clips.filter(c => c.kind === 'text' && c.caption).sort((a, b) => a.start - b.start);
    function captionTrack() {
        let t = P.tracks.find(x => x.caption);
        if (!t) { t = { id: K.uid(), kind: 'text', name: 'Captions', caption: true }; P.tracks.unshift(t); }
        return t.id;
    }
    function addCaptions(lines, style = 'yellow') {
        edit(() => {
            const tid = captionTrack();
            lines.forEach(l => {
                const c = Object.assign(E.defaults('text'), { start: l.start, dur: Math.max(.3, l.end - l.start), track: tid, caption: true, y: .84, text: Object.assign(E.textDefaults(), { content: l.text, size: Math.round(P.h * (P.h > P.w ? .042 : .06)), width: .86 }) });
                applyStyle(c, style); P.clips.push(c);
            });
        });
        drawAssets();
    }
    const srtTime = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = Math.floor(s % 60), ms = Math.round((s % 1) * 1000); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms).padStart(3, '0')}`; };
    const toSrt = caps => caps.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.start + c.dur)}\n${c.text.content}\n`).join('\n');
    async function importSrt() {
        const [f] = await K.pickFile('.srt,.vtt,text/vtt'); if (!f) return;
        const txt = (await f.text()).replace(/\r/g, '');
        const ts = s => { const m = s.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/); return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000 : 0; };
        const lines = [];
        for (const block of txt.split(/\n\n+/)) {
            const ls = block.split('\n'); const i = ls.findIndex(l => l.includes('-->')); if (i < 0) continue;
            const [a, b] = ls[i].split('-->');
            const text = ls.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim();
            if (text) lines.push({ start: ts(a), end: ts(b), text });
        }
        if (!lines.length) return K.toast('No captions found in that file');
        addCaptions(lines); K.toast(`${lines.length} captions imported`);
    }
    async function scriptCaptions() {
        const c = one();
        const from = c ? c.start : 0, to = c ? c.start + c.dur : Math.max(E.duration(P), 5);
        const txt = await K.modal({ title: 'Script to captions', wide: true, body: `<p class="dim small">Paste your script. It’s split into short lines and timed across ${c ? 'the selected clip' : 'the whole video'} (${fmtT(from, true)} – ${fmtT(to, true)}), longer lines getting more time. Fine-tune by dragging captions on the timeline.</p><textarea class="inp" id="sc" rows="10" placeholder="Hey everyone, welcome back to the channel…"></textarea><label class="lbl">Words per caption</label><input class="inp" id="wpc" type="number" min="2" max="14" value="6">`, actions: [{ label: 'Cancel' }, { label: 'Create captions', primary: true, value: b => ({ t: $('#sc', b).value, n: +$('#wpc', b).value || 6 }) }] });
        if (!txt || !txt.t.trim()) return;
        const words = txt.t.trim().split(/\s+/), chunks = [];
        let cur = [];
        for (const w of words) { cur.push(w); if (cur.length >= txt.n || /[.!?]$/.test(w)) { chunks.push(cur.join(' ')); cur = []; } }
        if (cur.length) chunks.push(cur.join(' '));
        const total = chunks.reduce((a, c) => a + c.length + 8, 0); let at = from;
        addCaptions(chunks.map(ch => { const d = (to - from) * (ch.length + 8) / total; const l = { start: at, end: at + d, text: ch }; at += d; return l; }));
    }

    // ── Sound effects (synthesised on the spot, no downloads) ──
    const SFX = { whoosh: ['💨', 'Whoosh'], pop: ['🫧', 'Pop'], ding: ['🔔', 'Ding'], click: ['🖱️', 'Click'], boom: ['💥', 'Boom'], rise: ['📈', 'Riser'], swish: ['🌀', 'Swish'], notify: ['📳', 'Notify'], shutter: ['📸', 'Shutter'], tada: ['🎉', 'Ta-da'] };
    async function sfx(kind) {
        const existing = [...E.media.values()].find(m => m.sfx === kind); if (existing) return existing;
        const sr = 44100, dur = { whoosh: .9, pop: .25, ding: 1.4, click: .08, boom: 1.8, rise: 2.2, swish: .5, notify: .7, shutter: .35, tada: 1.4 }[kind];
        const ac = new OfflineAudioContext(2, Math.round(sr * dur), sr);
        const noise = () => { const b = ac.createBuffer(1, sr * dur, sr), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = ac.createBufferSource(); s.buffer = b; return s; };
        const g = (v = 1) => { const x = ac.createGain(); x.gain.value = v; return x; };
        const env = (node, pts) => { node.gain.setValueAtTime(0, 0); pts.forEach(([t, v]) => node.gain.linearRampToValueAtTime(v, t)); };
        const osc = (type, f) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; return o; };
        const out = ac.destination;
        if (kind === 'whoosh' || kind === 'swish') { const n = noise(), f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, 0); f.frequency.exponentialRampToValueAtTime(kind === 'swish' ? 6000 : 2500, dur * .6); f.frequency.exponentialRampToValueAtTime(400, dur); const a = g(); env(a, [[dur * .45, .9], [dur, 0]]); n.connect(f).connect(a).connect(out); n.start(); }
        if (kind === 'pop') { const o = osc('sine', 900); o.frequency.exponentialRampToValueAtTime(140, .12); const a = g(); env(a, [[.005, .9], [.2, 0]]); o.connect(a).connect(out); o.start(); }
        if (kind === 'ding' || kind === 'tada') { (kind === 'tada' ? [[523, 0], [659, .12], [784, .24], [1047, .36]] : [[1320, 0], [2640, 0]]).forEach(([fr, t0], i) => { const o = osc('sine', fr), a = g(); a.gain.setValueAtTime(0, t0); a.gain.linearRampToValueAtTime(kind === 'tada' ? .35 : (i ? .2 : .6), t0 + .01); a.gain.exponentialRampToValueAtTime(.001, dur); o.connect(a).connect(out); o.start(t0); }); }
        if (kind === 'click') { const n = noise(), f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2000; const a = g(); env(a, [[.002, 1], [.04, 0]]); n.connect(f).connect(a).connect(out); n.start(); }
        if (kind === 'boom') { const o = osc('sine', 90); o.frequency.exponentialRampToValueAtTime(28, 1.2); const a = g(); env(a, [[.01, 1], [1.7, 0]]); o.connect(a).connect(out); o.start(); const n = noise(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; const b = g(); env(b, [[.01, .8], [.8, 0]]); n.connect(f).connect(b).connect(out); n.start(); }
        if (kind === 'rise') { const o = osc('sawtooth', 120); o.frequency.exponentialRampToValueAtTime(1400, dur); const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(400, 0); f.frequency.exponentialRampToValueAtTime(8000, dur); const a = g(); env(a, [[dur * .9, .35], [dur, 0]]); o.connect(f).connect(a).connect(out); o.start(); const n = noise(), b = g(); env(b, [[dur * .95, .25], [dur, 0]]); n.connect(b).connect(out); n.start(); }
        if (kind === 'notify') { [[880, 0], [1320, .14]].forEach(([fr, t0]) => { const o = osc('triangle', fr), a = g(); a.gain.setValueAtTime(0, t0); a.gain.linearRampToValueAtTime(.5, t0 + .01); a.gain.exponentialRampToValueAtTime(.001, t0 + .45); o.connect(a).connect(out); o.start(t0); }); }
        if (kind === 'shutter') { [0, .09].forEach(t0 => { const n = noise(), f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3000; const a = g(); a.gain.setValueAtTime(0, t0); a.gain.linearRampToValueAtTime(1, t0 + .003); a.gain.exponentialRampToValueAtTime(.001, t0 + .07); n.connect(f).connect(a).connect(out); n.start(t0); }); }
        const buf = await ac.startRendering();
        const m = await E.importFile(new File([wav(buf)], `${SFX[kind][1]}.wav`, { type: 'audio/wav' }));
        m.sfx = kind; await E.putMedia(m);
        return m;
    }
    function wav(buf) {
        const ch = buf.numberOfChannels, len = buf.length * ch * 2 + 44, ab = new ArrayBuffer(len), v = new DataView(ab);
        const s = (o, str) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        s(0, 'RIFF'); v.setUint32(4, len - 8, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, len - 44, true);
        let o = 44; const data = [...Array(ch)].map((_, i) => buf.getChannelData(i));
        for (let i = 0; i < buf.length; i++) for (let c = 0; c < ch; c++) { v.setInt16(o, K.clamp(data[c][i], -1, 1) * 32767, true); o += 2; }
        return new Blob([ab], { type: 'audio/wav' });
    }

    // ── Voice-over (+ optional live captions) ──────────────────
    async function voiceOver(withCaptions) {
        if (recording) return stopRecording();
        if (!navigator.mediaDevices || !window.MediaRecorder) return K.toast('This browser can’t record audio.');
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        const opts = await K.modal({
            title: 'Record voice-over', body: `<p class="dim">The timeline plays while you talk. Your recording is added at the playhead (${fmtT(T, true)}).</p>
                <label class="check"><input type="checkbox" id="vo-mute" checked> Mute the timeline while recording (use headphones to hear it)</label>
                <label class="check"><input type="checkbox" id="vo-cap" ${withCaptions && SR ? 'checked' : ''} ${SR ? '' : 'disabled'}> Auto captions from what you say</label>
                <p class="small dim">${SR ? 'Captions use your browser’s speech recognition. In Chrome and Edge your voice is sent to the browser maker’s speech service to be transcribed; your video and the recording itself stay on this device.' : 'Auto captions need Chrome, Edge or Safari. You can still import an SRT file or paste a script.'}</p>
                <label class="lbl">Language</label><input class="inp" id="vo-lang" value="${esc(navigator.language || 'en-US')}">`,
            actions: [{ label: 'Cancel' }, { label: 'Start recording', primary: true, value: b => ({ mute: $('#vo-mute', b).checked, cap: $('#vo-cap', b).checked, lang: $('#vo-lang', b).value }) }]
        });
        if (!opts) return;
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
        catch (e) { return K.toast('Microphone permission was blocked.'); }
        const mr = new MediaRecorder(stream); const chunks = [];
        mr.ondataavailable = e => e.data.size && chunks.push(e.data);
        const at = T, lines = [];
        let rec = null, segStart = null;
        if (opts.cap && SR) {
            rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = opts.lang || 'en-US';
            rec.onresult = ev => {
                for (let i = ev.resultIndex; i < ev.results.length; i++) {
                    const r = ev.results[i];
                    if (segStart == null) segStart = Math.max(at, T - .4);
                    if (r.isFinal) { const text = r[0].transcript.trim(); if (text) lines.push({ start: segStart, end: Math.max(segStart + .5, T), text }); segStart = null; }
                }
            };
            rec.onend = () => { if (recording) try { rec.start(); } catch (e) { } };
            try { rec.start(); } catch (e) { }
        }
        if (opts.mute) E.masterVolume(0);
        mr.start(250); play();
        recording = { mr, stream, rec, lines, at, mute: opts.mute, chunks };
        document.body.classList.add('recording');
        const badge = K.h(`<button class="rec-badge" id="rec-badge">${I('square', 'sm')} Stop recording <span class="mono" id="rec-t">0:00</span></button>`);
        document.body.appendChild(badge);
        badge.onclick = stopRecording;
        recording.timer = setInterval(() => { $('#rec-t').textContent = fmtT(T - at); }, 250);
    }
    async function stopRecording() {
        const r = recording; if (!r) return;
        recording = null;
        stop(); clearInterval(r.timer);
        document.body.classList.remove('recording'); $('#rec-badge') && $('#rec-badge').remove();
        if (r.mute) E.masterVolume(1);
        if (r.rec) try { r.rec.stop(); } catch (e) { }
        const blob = await new Promise(res => { r.mr.onstop = () => res(new Blob(r.chunks, { type: r.mr.mimeType })); r.mr.stop(); });
        r.stream.getTracks().forEach(t => t.stop());
        if (!blob.size) return K.toast('Nothing was recorded.');
        const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
        const m = await withBusy('Saving voice-over…', () => E.importFile(new File([blob], `Voice-over ${new Date().toLocaleTimeString()}.${ext}`, { type: blob.type || 'audio/webm' })));
        m.voice = true; await E.putMedia(m);
        edit(() => { const c = Object.assign(E.defaults('audio'), { mediaId: m.id, start: r.at, dur: m.duration || (T - r.at) }); c.track = trackFor('audio', c.start, c.dur); P.clips.push(c); sel = new Set([c.id]); });
        if (r.lines.length) { addCaptions(r.lines); K.toast(`Voice-over and ${r.lines.length} captions added`); } else K.toast('Voice-over added');
        drawAssets();
    }

    // ── Inspector ──────────────────────────────────────────────
    function drawInspector() {
        const el = $('#ins'); if (!el || !P) return;
        const s = selClips();
        if (!s.length) return insProject(el);
        if (s.length > 1) { el.innerHTML = `<div class="i-head"><h3>${s.length} clips selected</h3></div><div class="i-body"><button class="btn wide" id="m-del">${I('trash-2', 'sm')} Delete</button><button class="btn wide" id="m-dup">${I('copy-plus', 'sm')} Duplicate</button><button class="btn wide" id="m-mute">${I('volume-x', 'sm')} Mute / unmute</button></div>`; $('#m-del').onclick = () => tool('del'); $('#m-dup').onclick = () => tool('dup'); $('#m-mute').onclick = () => edit(() => { const v = !s[0].muted; s.forEach(c => { c.muted = v; }); }); return; }
        const c = s[0];
        const tabs = {
            video: [['basic', 'Basic'], ['speed', 'Speed'], ['anim', 'Animation'], ['adjust', 'Adjust'], ['key', 'Cutout'], ['audio', 'Audio']],
            image: [['basic', 'Basic'], ['anim', 'Animation'], ['adjust', 'Adjust'], ['key', 'Cutout']],
            audio: [['audio', 'Audio'], ['speed', 'Speed'], ['beats', 'Beats']],
            text: [['text', 'Text'], ['basic', 'Basic'], ['anim', 'Animation']],
            sticker: [['basic', 'Basic'], ['anim', 'Animation'], ['sticker', 'Sticker']],
            shape: [['shape', 'Shape'], ['basic', 'Basic'], ['anim', 'Animation']],
            effect: [['effect', 'Effect']],
            adjust: [['adjust', 'Adjust']]
        }[c.kind];
        if (!insTab || !tabs.some(t => t[0] === insTab)) insTab = tabs[0][0];
        el.innerHTML = `<div class="i-head"><h3>${esc({ video: 'Video', image: 'Photo', audio: 'Audio', text: 'Text', sticker: 'Sticker', shape: 'Shape', effect: 'Effect', adjust: 'Adjustment layer' }[c.kind])}</h3><span class="dim small mono">${fmtT(c.start, true)} · ${c.dur.toFixed(2)} s</span></div>
            <nav class="i-tabs">${tabs.map(([k, l]) => `<button data-it="${k}" class="${insTab === k ? 'on' : ''}">${l}</button>`).join('')}</nav><div class="i-body" id="ib"></div>`;
        $$('[data-it]', el).forEach(b => b.onclick = () => { insTab = b.dataset.it; drawInspector(); });
        const body = $('#ib', el);
        ({ basic: iBasic, speed: iSpeed, anim: iAnim, adjust: iAdjust, key: iKey, audio: iAudio, beats: iBeats, text: iText, sticker: iSticker, shape: iShape, effect: iEffect })[insTab](body, c);
        wireControls(body, c);
    }
    // Controls: <input data-p="path" data-kf="prop">; changes go through setProp for keyframable props
    function wireControls(body, c) {
        $$('[data-p]', body).forEach(inp => {
            const path = inp.dataset.p, kf = inp.dataset.kf, scale = +(inp.dataset.scale || 1);
            const out = $(`[data-out="${path}"]`, body);
            const fmtOut = v => { if (out) out.textContent = inp.dataset.fmt === 'pct' ? Math.round(v * 100) + '%' : inp.dataset.fmt === 'deg' ? Math.round(v) + '°' : inp.dataset.fmt === 'x' ? (+v).toFixed(2) + '×' : inp.dataset.fmt === 's' ? (+v).toFixed(2) + ' s' : Math.round(v * 100) / 100; };
            const apply = () => {
                beginLive();
                let v = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' || inp.type === 'number' ? +inp.value / scale : inp.value;
                if (kf) setProp(c, kf, v); else setPath(c, path, v);
                fmtOut(inp.type === 'range' || inp.type === 'number' ? v : 0);
                dirty = true;
                if (inp.dataset.tl) drawTimeline();
            };
            inp.addEventListener('input', apply);
            inp.addEventListener('change', () => { apply(); endLive(); if (inp.dataset.redraw) drawInspector(); if (inp.dataset.tl) drawTimeline(); });
        });
        $$('[data-kfbtn]', body).forEach(b => b.onclick = () => {
            const prop = b.dataset.kfbtn, local = +(K.clamp(T - c.start, 0, c.dur)).toFixed(3);
            edit(() => {
                c.kf = c.kf || {}; const ks = c.kf[prop] = c.kf[prop] || [];
                const i = ks.findIndex(k => Math.abs(k.t - local) < .5 / P.fps);
                if (i >= 0) ks.splice(i, 1); else { ks.push({ t: local, v: E.val(c, prop, local), e: 'ease' }); ks.sort((a, b) => a.t - b.t); }
                if (!ks.length) { c[prop] = E.val(c, prop, local); delete c.kf[prop]; }
            });
        });
        $$('[data-reset]', body).forEach(b => b.onclick = () => edit(() => { b.dataset.reset.split(',').forEach(p => { const d = E.defaults(c.kind); setPath(c, p, getPath(d, p)); if (c.kf) delete c.kf[p]; }); }));
    }
    const getPath = (o, p) => p.split('.').reduce((a, k) => a && a[k], o);
    const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] = a[k] || {}), o)[last] = v; };
    const slider = (label, path, min, max, step, val, o = {}) => {
        const kfOn = o.kf && c0() && c0().kf && c0().kf[o.kf] && c0().kf[o.kf].length;
        const onKey = kfOn && c0().kf[o.kf].some(k => Math.abs(k.t - (T - c0().start)) < .5 / P.fps);
        return `<div class="ctl"><label class="lbl"><span>${label}${o.kf ? ` <button class="kfb ${kfOn ? 'has' : ''} ${onKey ? 'on' : ''}" data-kfbtn="${o.kf}" title="${onKey ? 'Remove keyframe' : 'Add keyframe at playhead'}">◆</button>` : ''}</span><b data-out="${path}">${o.fmt === 'pct' ? Math.round(val * 100) + '%' : o.fmt === 'deg' ? Math.round(val) + '°' : o.fmt === 'x' ? (+val).toFixed(2) + '×' : o.fmt === 's' ? (+val).toFixed(2) + ' s' : Math.round(val * 100) / 100}</b></label>
            <input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-p="${path}" ${o.kf ? `data-kf="${o.kf}"` : ''} ${o.fmt ? `data-fmt="${o.fmt}"` : ''} ${o.tl ? 'data-tl="1"' : ''} ${o.redraw ? 'data-redraw="1"' : ''}></div>`;
    };
    const c0 = () => one();
    const sel_ = (label, path, opts, val, o = {}) => `<label class="lbl">${label}</label><select class="inp" data-p="${path}" ${o.redraw ? 'data-redraw="1"' : ''} ${o.tl ? 'data-tl="1"' : ''}>${Object.entries(opts).map(([k, n]) => `<option value="${k}" ${String(val) === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    const chk = (label, path, val, o = {}) => `<label class="check"><input type="checkbox" data-p="${path}" ${val ? 'checked' : ''} ${o.tl ? 'data-tl="1"' : ''} ${o.redraw ? 'data-redraw="1"' : ''}> ${label}</label>`;
    const color = (label, path, val) => `<div class="ctl row-ctl"><label class="lbl">${label}</label><input type="color" data-p="${path}" value="${esc(val || '#ffffff')}"></div>`;

    function iBasic(b, c) {
        const l = T - c.start, inClip = l >= 0 && l <= c.dur;
        b.innerHTML = `${!inClip ? `<p class="hint">${I('info', 'sm')} Move the playhead over this clip to add keyframes.</p>` : ''}
            <div class="grp"><h4>Transform <button class="btn ghost xs" data-reset="x,y,scale,rot">Reset</button></h4>
            ${slider('Scale', 'scale', .05, 4, .01, E.val(c, 'scale', l), { kf: 'scale', fmt: 'pct' })}
            ${slider('Position X', 'x', -.5, 1.5, .001, E.val(c, 'x', l), { kf: 'x' })}
            ${slider('Position Y', 'y', -.5, 1.5, .001, E.val(c, 'y', l), { kf: 'y' })}
            ${slider('Rotation', 'rot', -360, 360, 1, E.val(c, 'rot', l), { kf: 'rot', fmt: 'deg' })}
            <div class="row gap"><button class="btn sm" id="fl-h">${I('flip-horizontal-2', 'sm')} Mirror</button><button class="btn sm" id="fl-v">${I('flip-vertical-2', 'sm')} Flip</button>${['video', 'image'].includes(c.kind) ? `<button class="btn sm" id="fit">${c.fit === 'fill' ? 'Fit' : 'Fill frame'}</button>` : ''}</div></div>
            <div class="grp"><h4>Blend</h4>${slider('Opacity', 'opacity', 0, 1, .01, E.val(c, 'opacity', l), { kf: 'opacity', fmt: 'pct' })}${sel_('Mode', 'blend', E.BLENDS, c.blend)}</div>
            ${['video', 'image'].includes(c.kind) ? `<div class="grp"><h4>Crop <button class="btn ghost xs" data-reset="crop.l,crop.t,crop.r,crop.b">Reset</button></h4>${slider('Left', 'crop.l', 0, .9, .005, c.crop.l, { fmt: 'pct' })}${slider('Right', 'crop.r', 0, .9, .005, c.crop.r, { fmt: 'pct' })}${slider('Top', 'crop.t', 0, .9, .005, c.crop.t, { fmt: 'pct' })}${slider('Bottom', 'crop.b', 0, .9, .005, c.crop.b, { fmt: 'pct' })}</div>` : ''}
            ${Object.keys(c.kf || {}).length ? `<div class="grp"><h4>Keyframes</h4>${Object.entries(c.kf).map(([p, ks]) => `<div class="kf-row"><b>${p}</b>${ks.map((k, i) => `<button class="kf-chip" data-kgo="${p}:${i}" title="${k.v}">${k.t.toFixed(2)}s</button>`).join('')}<select class="inp mini" data-kease="${p}">${Object.entries(E.EASES).map(([e, n]) => `<option value="${e}" ${ks[0] && ks[0].e === e ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="icon-btn xs" data-kclear="${p}" title="Remove all">${I('x', 'sm')}</button></div>`).join('')}</div>` : ''}`;
        $('#fl-h', b).onclick = () => edit(() => { c.flipH = !c.flipH; });
        $('#fl-v', b).onclick = () => edit(() => { c.flipV = !c.flipV; });
        if ($('#fit', b)) $('#fit', b).onclick = () => edit(() => { c.fit = c.fit === 'fill' ? 'fit' : 'fill'; });
        $$('[data-kgo]', b).forEach(x => x.onclick = () => { const [p, i] = x.dataset.kgo.split(':'); seek(c.start + c.kf[p][+i].t); drawInspector(); });
        $$('[data-kease]', b).forEach(x => x.onchange = () => edit(() => c.kf[x.dataset.kease].forEach(k => { k.e = x.value; })));
        $$('[data-kclear]', b).forEach(x => x.onclick = () => edit(() => { const p = x.dataset.kclear; c[p] = E.val(c, p, T - c.start); delete c.kf[p]; }));
    }
    function iSpeed(b, c) {
        const m = E.media.get(c.mediaId);
        b.innerHTML = `<div class="grp"><h4>Speed</h4>${slider('Speed', 'speed', .1, 10, .05, c.speed, { fmt: 'x' })}
            <div class="chips-row">${[.25, .5, 1, 1.5, 2, 4].map(s => `<button class="chip-btn ${c.speed === s ? 'on' : ''}" data-sp="${s}">${s}×</button>`).join('')}</div>
            <p class="small dim">Changing speed keeps the same part of the clip and changes its length.</p></div>
            <div class="grp"><h4>Speed curve</h4><div class="curve-grid">${Object.entries(E.SPEED_CURVES).map(([k, n]) => `<button class="curve ${c.curve === k ? 'on' : ''}" data-cv="${k}"><svg viewBox="0 0 60 24"><path d="${curvePath(k)}"/></svg>${n}</button>`).join('')}</div></div>
            ${c.kind === 'video' ? `<div class="grp">${chk('Keep voice pitch when sped up', 'pitch', c.pitch !== false)}</div>` : ''}`;
        const respeed = (fn) => { const span = E.span(c); fn(); let d = E.durFor(c, span); if (m && m.duration) d = Math.min(d, E.durFor(c, m.duration - c.in)); c.dur = Math.max(1 / P.fps, d); };
        const sp = $('[data-p="speed"]', b);
        sp.removeAttribute('data-p');
        sp.oninput = () => { beginLive(); respeed(() => { c.speed = +sp.value; }); $('[data-out="speed"]', b).textContent = c.speed.toFixed(2) + '×'; drawTimeline(); dirty = true; };
        sp.onchange = () => { endLive(); if (P.magnet !== false) pack(); drawTimeline(); };
        $$('[data-sp]', b).forEach(x => x.onclick = () => edit(() => respeed(() => { c.speed = +x.dataset.sp; })));
        $$('[data-cv]', b).forEach(x => x.onclick = () => edit(() => respeed(() => { c.curve = x.dataset.cv; })));
    }
    const curvePath = k => { const pts = { none: [1, 1, 1, 1, 1, 1], montage: [1.6, 1.6, .5, .5, 1.6, 1.6], hero: [1.4, 1.4, .25, .25, 1.4, 1.4], bullet: [1.8, .3, .3, .3, .3, 1.8], jump: [.6, 2.5, .6, 2.5, .6, 2.5], flashin: [3, 2.2, 1.2, 1, 1, 1], flashout: [1, 1, 1, 1.2, 2.2, 3] }[k]; return 'M' + pts.map((p, i) => `${i * 12} ${22 - p * 6}`).join(' L'); };
    function iAnim(b, c) {
        b.innerHTML = `<div class="grp"><h4>In</h4><div class="an-grid">${Object.entries(E.ANIMS_IN).filter(([k]) => k !== 'type' || c.kind === 'text').map(([k, n]) => `<button class="an ${c.animIn === k ? 'on' : ''}" data-ain="${k}">${n}</button>`).join('')}</div>${c.animIn !== 'none' ? slider('Duration', 'animInDur', .1, Math.min(5, c.dur), .05, c.animInDur, { fmt: 's' }) : ''}</div>
            <div class="grp"><h4>Out</h4><div class="an-grid">${Object.entries(E.ANIMS_OUT).map(([k, n]) => `<button class="an ${c.animOut === k ? 'on' : ''}" data-aout="${k}">${n}</button>`).join('')}</div>${c.animOut !== 'none' ? slider('Duration', 'animOutDur', .1, Math.min(5, c.dur), .05, c.animOutDur, { fmt: 's' }) : ''}</div>
            <div class="grp"><h4>Loop</h4><div class="an-grid">${Object.entries(E.ANIMS_LOOP).map(([k, n]) => `<button class="an ${c.animLoop === k ? 'on' : ''}" data-aloop="${k}">${n}</button>`).join('')}</div></div>`;
        const preview = (at) => { seek(at); play(); };
        $$('[data-ain]', b).forEach(x => x.onclick = () => { edit(() => { c.animIn = x.dataset.ain; }); preview(c.start); });
        $$('[data-aout]', b).forEach(x => x.onclick = () => { edit(() => { c.animOut = x.dataset.aout; }); preview(Math.max(c.start, c.start + c.dur - c.animOutDur - .4)); });
        $$('[data-aloop]', b).forEach(x => x.onclick = () => { edit(() => { c.animLoop = x.dataset.aloop; }); preview(c.start); });
    }
    function iAdjust(b, c) {
        b.innerHTML = `<div class="grp"><h4>Filter</h4>${sel_('Look', 'filter', Object.fromEntries(Object.entries(E.FILTERS).map(([k, f]) => [k, f.n])), c.filter)}${slider('Intensity', 'filterAmt', 0, 1, .01, c.filterAmt ?? 1, { fmt: 'pct' })}</div>
            <div class="grp"><h4>Adjust <button class="btn ghost xs" id="auto">${I('wand-sparkles', 'sm')} Auto</button> <button class="btn ghost xs" data-reset="adj.bright,adj.contrast,adj.sat,adj.hue,adj.temp,adj.tint,adj.blur,adj.vig,adj.grain,adj.sharpen">Reset</button></h4>
            ${[['Brightness', 'bright', -100, 100], ['Contrast', 'contrast', -100, 100], ['Saturation', 'sat', -100, 100], ['Temperature', 'temp', -100, 100], ['Tint', 'tint', -100, 100], ['Hue', 'hue', -180, 180], ['Sharpen', 'sharpen', 0, 100], ['Blur', 'blur', 0, 100], ['Vignette', 'vig', 0, 100], ['Grain', 'grain', 0, 100]].map(([n, k, a, z]) => slider(n, 'adj.' + k, a, z, 1, c.adj[k] || 0)).join('')}</div>`;
        $('#auto', b).onclick = () => edit(() => { Object.assign(c.adj, { bright: 6, contrast: 12, sat: 14, sharpen: 25, vig: 12 }); });
    }
    function iKey(b, c) {
        const k = c.chroma, mk = c.mask;
        b.innerHTML = `<div class="grp"><h4>Chroma key (green screen)</h4>${chk('Remove a colour', 'chroma.on', k.on, { redraw: 1 })}
            ${k.on ? `<div class="row gap">${color('Key colour', 'chroma.color', k.color)}<button class="btn sm" id="pick">${I('pipette', 'sm')} Pick from preview</button></div>${slider('Strength', 'chroma.sim', 0, 1, .01, k.sim, { fmt: 'pct' })}${slider('Edge softness', 'chroma.smooth', 0, 1, .01, k.smooth, { fmt: 'pct' })}<p class="small dim">Put your green-screen clip on an overlay track above the background.</p>` : ''}</div>
            <div class="grp"><h4>Mask</h4><div class="an-grid">${Object.entries(E.MASKS).map(([s, n]) => `<button class="an ${mk.shape === s ? 'on' : ''}" data-mk="${s}">${n}</button>`).join('')}</div>
            ${mk.shape !== 'none' ? `${slider('Size', 'mask.size', .05, 2, .01, mk.size, { fmt: 'pct' })}${slider('Feather', 'mask.feather', 0, 120, 1, mk.feather)}${slider('Rotation', 'mask.rot', -180, 180, 1, mk.rot || 0, { fmt: 'deg' })}${chk('Invert', 'mask.invert', mk.invert)}` : ''}</div>`;
        $$('[data-mk]', b).forEach(x => x.onclick = () => edit(() => { c.mask.shape = x.dataset.mk; }));
        if ($('#pick', b)) $('#pick', b).onclick = () => {
            K.toast('Click the colour to remove in the preview');
            const cv = $('#cv'), ov = $('#ovl'); ov.style.pointerEvents = 'none';
            const was = c.chroma.on; c.chroma.on = false; dirty = true;
            setTimeout(() => {
                const once = e => {
                    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cv.width, y = (e.clientY - r.top) / r.height * cv.height;
                    const d = cv.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data;
                    edit(() => { c.chroma.on = true; c.chroma.color = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''); });
                    ov.style.pointerEvents = ''; cv.removeEventListener('click', once);
                };
                cv.addEventListener('click', once);
                setTimeout(() => { if (ov.style.pointerEvents === 'none') { ov.style.pointerEvents = ''; cv.removeEventListener('click', once); c.chroma.on = was; dirty = true; } }, 15000);
            }, 60);
        };
    }
    function iAudio(b, c) {
        const l = T - c.start;
        b.innerHTML = `<div class="grp"><h4>Volume</h4>${slider('Volume', 'volume', 0, 4, .01, E.val(c, 'volume', l), { kf: 'volume', fmt: 'pct', tl: 1 })}${chk('Mute this clip', 'muted', c.muted, { tl: 1 })}
            ${slider('Fade in', 'fadeIn', 0, Math.min(10, c.dur / 2), .05, c.fadeIn, { fmt: 's', tl: 1 })}${slider('Fade out', 'fadeOut', 0, Math.min(10, c.dur / 2), .05, c.fadeOut, { fmt: 's', tl: 1 })}</div>
            <div class="grp"><h4>Voice effect</h4><div class="an-grid">${Object.entries(E.VOICE).map(([k, n]) => `<button class="an ${c.voice === k ? 'on' : ''}" data-vx="${k}">${n}</button>`).join('')}</div></div>
            ${c.kind === 'video' ? `<button class="btn wide" id="ex">${I('audio-lines', 'sm')} Extract audio to its own track</button>` : ''}`;
        $$('[data-vx]', b).forEach(x => x.onclick = () => edit(() => { c.voice = x.dataset.vx; }));
        if ($('#ex', b)) $('#ex', b).onclick = detach;
    }
    function iBeats(b, c) {
        const m = E.media.get(c.mediaId);
        const beats = (m && m.beats || []).filter(t => t >= c.in && t <= E.srcTime(c, c.start + c.dur));
        b.innerHTML = `<div class="grp"><h4>Auto beat</h4><p class="small dim">Finds the beats in this audio and drops markers on the timeline, so you can cut your clips to the music.</p>
            <p><b>${beats.length}</b> beats found in this clip.</p>
            <label class="lbl">Use</label><select class="inp" id="bt-every"><option value="1">Every beat</option><option value="2" selected>Every 2nd beat</option><option value="4">Every 4th beat</option></select>
            <button class="btn primary wide" id="bt-add" ${beats.length ? '' : 'disabled'}>${I('map-pin', 'sm')} Add beat markers</button>
            <button class="btn wide" id="bt-cut" ${beats.length ? '' : 'disabled'}>${I('scissors', 'sm')} Cut main-track clips to the beat</button>
            <button class="btn wide" id="bt-clear">${I('x', 'sm')} Clear beat markers</button></div>`;
        const times = () => { const n = +$('#bt-every', b).value; return beats.filter((_, i) => i % n === 0).map(t => c.start + (t - c.in) / c.speed); };
        $('#bt-add', b).onclick = () => edit(() => { P.markers = (P.markers || []).filter(x => !x.beat); times().forEach(t => P.markers.push({ id: K.uid(), t: +t.toFixed(3), label: 'Beat', color: '#c86bff', beat: true })); });
        $('#bt-clear', b).onclick = () => edit(() => { P.markers = (P.markers || []).filter(x => !x.beat); });
        $('#bt-cut', b).onclick = () => {
            const ts = times(); const main = mainTrack();
            const list = P.clips.filter(x => x.track === main.id).sort((a, b2) => a.start - b2.start);
            if (!list.length) return K.toast('Add videos or photos to the main track first');
            edit(() => {
                let at = 0;
                list.forEach((x, i) => { const end = ts.find(t => t > at + .25) ?? (at + x.dur); let d = end - at; const mm = E.media.get(x.mediaId); if (x.kind === 'video' && mm) d = Math.min(d, E.durFor(x, mm.duration - x.in)); x.dur = Math.max(.2, d); x.start = at; at += x.dur; });
            });
            K.toast('Main track cut to the beat');
        };
    }
    function iText(b, c) {
        const t = c.text;
        b.innerHTML = `<textarea class="inp tx-area" id="tx-content" rows="3">${esc(t.content)}</textarea>
            <div class="grp"><h4>Style</h4><div class="ts-grid sm">${Object.entries(E.TEXT_STYLES).map(([k, s]) => `<button class="ts ${t.style === k ? 'on' : ''}" data-tst="${k}" style="${tsCss(s)}">Aa</button>`).join('')}</div></div>
            <div class="grp"><h4>Font</h4><select class="inp" data-p="text.font">${E.FONTS.map(f => `<option ${t.font === f ? 'selected' : ''} style="font-family:'${f}'">${f}</option>`).join('')}</select>
            ${slider('Size', 'text.size', 12, 400, 1, t.size)}
            <div class="row gap tbtns"><button class="icon-btn ${t.bold ? 'on' : ''}" data-tog="bold">${I('bold')}</button><button class="icon-btn ${t.italic ? 'on' : ''}" data-tog="italic">${I('italic')}</button><button class="icon-btn ${t.underline ? 'on' : ''}" data-tog="underline">${I('underline')}</button><span class="sep"></span>${['left', 'center', 'right'].map(a => `<button class="icon-btn ${t.align === a ? 'on' : ''}" data-al="${a}">${I('align-' + a)}</button>`).join('')}</div>
            ${slider('Letter spacing', 'text.spacing', -10, 40, 1, t.spacing)}${slider('Line height', 'text.lineH', .7, 2.5, .05, t.lineH)}${slider('Box width', 'text.width', .1, 1, .01, t.width, { fmt: 'pct' })}</div>
            <div class="grp"><h4>Colour</h4>${color('Text', 'text.color', t.color)}
            <div class="ctl row-ctl"><label class="lbl">Outline</label>${chk('', 'text._stroke', !!t.stroke, { redraw: 1 })}${t.stroke ? `<input type="color" data-p="text.stroke" value="${esc(t.stroke)}">` : ''}</div>${t.stroke ? slider('Outline width', 'text.strokeW', 1, 30, 1, t.strokeW) : ''}
            <div class="ctl row-ctl"><label class="lbl">Background</label>${chk('', 'text._bg', !!t.bg, { redraw: 1 })}${t.bg ? `<input type="color" data-p="text.bg" value="${esc(t.bg.startsWith('#') ? t.bg : '#000000')}">` : ''}</div>
            <div class="ctl row-ctl"><label class="lbl">Glow</label>${chk('', 'text._glow', !!t.glow, { redraw: 1 })}${t.glow ? `<input type="color" data-p="text.glow" value="${esc(t.glow)}">` : ''}</div>
            ${chk('Shadow', 'text.shadow', t.shadow)}
            <div class="ctl row-ctl"><label class="lbl">Karaoke highlight</label>${chk('', 'text._hl', !!t.hl, { redraw: 1 })}${t.hl ? `<input type="color" data-p="text.hl" value="${esc(t.hl)}">` : ''}</div></div>`;
        const ta = $('#tx-content', b);
        ta.onfocus = beginLive; ta.oninput = () => { c.text.content = ta.value; dirty = true; }; ta.onblur = () => { endLive(); drawTimeline(); };
        $$('[data-tst]', b).forEach(x => x.onclick = () => edit(() => applyStyle(c, x.dataset.tst)));
        $$('[data-tog]', b).forEach(x => x.onclick = () => edit(() => { c.text[x.dataset.tog] = !c.text[x.dataset.tog]; }));
        $$('[data-al]', b).forEach(x => x.onclick = () => edit(() => { c.text.align = x.dataset.al; }));
        // Toggle helpers for optional colours
        const tg = (k, def) => { const i = $(`[data-p="text._${k}"]`, b); if (!i) return; i.removeAttribute('data-p'); i.onchange = () => edit(() => { c.text[k] = i.checked ? def : ''; if (k === 'stroke' && i.checked && !c.text.strokeW) c.text.strokeW = 6; }); };
        tg('stroke', '#000000'); tg('bg', '#000000'); tg('glow', '#ff2bd6'); tg('hl', '#ffe14d');
    }
    function iSticker(b, c) {
        b.innerHTML = `<div class="st-grid sm">${E.STICKERS.map(s => `<button data-st="${s}" class="${c.emoji === s ? 'on' : ''}">${s}</button>`).join('')}</div>${slider('Size', 'size', 40, 1200, 1, c.size || 260)}`;
        $$('[data-st]', b).forEach(x => x.onclick = () => edit(() => { c.emoji = x.dataset.st; }));
    }
    function iShape(b, c) {
        b.innerHTML = `<div class="grp">${sel_('Shape', 'shape', { rect: 'Rectangle', circle: 'Circle', triangle: 'Triangle', star: 'Star', heart: 'Heart' }, c.shape)}${color('Fill', 'fill', c.fill)}${slider('Width', 'sw', 10, P.w * 2, 1, c.sw)}${slider('Height', 'sh', 10, P.h * 2, 1, c.sh)}${c.shape === 'rect' ? slider('Corner radius', 'radius', 0, 300, 1, c.radius || 0) : ''}${slider('Outline', 'strokeW', 0, 40, 1, c.strokeW || 0)}${color('Outline colour', 'strokeC', c.strokeC || '#ffffff')}</div>`;
    }
    function iEffect(b, c) {
        b.innerHTML = `<div class="grp">${sel_('Effect', 'effect', E.EFFECTS, c.effect, { tl: 1 })}${slider('Intensity', 'amt', 0, 1, .01, c.amt ?? .6, { fmt: 'pct' })}<p class="small dim">Stretch the effect clip on the timeline to choose how long it lasts.</p></div>`;
    }

    function insProject(el) {
        el.innerHTML = `<div class="i-head"><h3>Project</h3></div><div class="i-body">
            <div class="grp"><h4>Canvas</h4><label class="lbl">Shape</label><div class="ratio-row">${E.RATIOS.map(r => `<button class="chip-btn ${P.ratio === r[0] ? 'on' : ''}" data-rt="${r[0]}">${r[0]}</button>`).join('')}</div>
            <label class="lbl">Background</label><div class="row gap"><div class="seg"><button data-bg="color" class="${P.bg.type === 'color' ? 'on' : ''}">Colour</button><button data-bg="blur" class="${P.bg.type === 'blur' ? 'on' : ''}">Blur</button></div>${P.bg.type === 'color' ? `<input type="color" id="bgc" value="${esc(P.bg.color)}">` : ''}</div>
            <label class="lbl">Frame rate</label><select class="inp" id="fps">${[24, 25, 30, 50, 60].map(f => `<option ${P.fps === f ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
            <div class="grp"><h4>Markers <span class="dim">${(P.markers || []).length}</span></h4>${(P.markers || []).length ? `<div class="mk-list">${P.markers.map(m => `<button class="mk" data-mk="${m.id}"><i style="background:${m.color}"></i><span class="mono">${fmtT(m.t, true)}</span> ${esc(m.label || '')}</button>`).join('')}</div>` : '<p class="small dim">Press M to drop a marker at the playhead.</p>'}</div>
            <div class="grp"><h4>Tips</h4><ul class="tips small dim"><li>Drag media onto any track. Drop on an overlay track for picture-in-picture.</li><li>Drag clip edges to trim, S to split, Ctrl+drag the timeline to zoom.</li><li>Press ◆ next to a setting to keyframe it, then move the playhead and change it.</li><li>Footage stays on this device — nothing is uploaded.</li></ul></div></div>`;
        $$('[data-rt]', el).forEach(b => b.onclick = () => setRatio(b.dataset.rt));
        $$('[data-bg]', el).forEach(b => b.onclick = () => edit(() => { P.bg.type = b.dataset.bg; }));
        if ($('#bgc', el)) { $('#bgc', el).oninput = e => { beginLive(); P.bg.color = e.target.value; dirty = true; }; $('#bgc', el).onchange = endLive; }
        $('#fps', el).onchange = e => edit(() => { P.fps = +e.target.value; });
        $$('[data-mk]', el).forEach(b => b.onclick = () => { const m = P.markers.find(x => x.id === b.dataset.mk); seek(m.t); markerEdit(m); });
    }

    // ── Export ─────────────────────────────────────────────────
    async function exportDialog() {
        if (!P.clips.length) return K.toast('Add something to the timeline first');
        stop();
        const types = E.exportTypes();
        const short = Math.min(P.w, P.h);
        const res = [[480, 'SD 480p'], [720, 'HD 720p'], [1080, 'Full HD 1080p'], [1440, '2K 1440p'], [2160, '4K 2160p']];
        const opts = await K.modal({
            title: 'Export', wide: true,
            body: `<div class="exp-grid"><div class="exp-prev"><canvas id="exp-th"></canvas><b>${esc(P.title)}</b><span class="dim small">${fmtT(E.duration(P), true)} · ${P.ratio}</span></div><div>
                ${types.length ? `<label class="lbl">Resolution</label><select class="inp" id="x-res">${res.map(([r, n]) => `<option value="${r}" ${r === Math.min(1080, short) ? 'selected' : ''}>${n} · ${Math.round(P.w / short * r / 2) * 2}×${Math.round(P.h / short * r / 2) * 2}</option>`).join('')}</select>
                <label class="lbl">Frame rate</label><select class="inp" id="x-fps">${[24, 25, 30, 50, 60].map(f => `<option ${f === P.fps ? 'selected' : ''}>${f}</option>`).join('')}</select>
                <label class="lbl">Format</label><select class="inp" id="x-fmt">${types.map(([m, n], i) => `<option value="${i}">${n}</option>`).join('')}</select>
                <label class="lbl">Quality</label><div class="seg wide" id="x-q">${[['Smaller', .6], ['Recommended', 1], ['High', 1.6], ['Max', 2.6]].map(([n, q], i) => `<button data-q="${q}" class="${i === 1 ? 'on' : ''}">${n}</button>`).join('')}</div>
                <p class="small dim">Export plays your video once in real time — keep this tab open and visible until it finishes.</p>` : '<p class="warn">This browser can’t record video. Try Chrome, Edge, Firefox or Safari 17+.</p>'}
                <div class="row gap"><button class="btn sm" id="x-png">${I('image', 'sm')} Save this frame (PNG)</button><button class="btn sm" id="x-audio">${I('music', 'sm')} Audio only</button>${captionClips().length ? `<button class="btn sm" id="x-srt">${I('captions', 'sm')} Captions (SRT)</button>` : ''}</div></div></div>`,
            actions: types.length ? [{ label: 'Cancel' }, { label: 'Export video', primary: true, value: b => ({ res: +$('#x-res', b).value, fps: +$('#x-fps', b).value, type: types[+$('#x-fmt', b).value], q: +$('#x-q .on', b).dataset.q }) }] : [{ label: 'Close' }],
            onOpen: (b, close) => {
                const th = $('#exp-th', b); th.width = 320; th.height = Math.round(320 * P.h / P.w); E.render(th, P, T, {});
                $$('#x-q button', b).forEach(x => x.onclick = () => $$('#x-q button', b).forEach(y => y.classList.toggle('on', y === x)));
                $('#x-png', b).onclick = () => { const c = document.createElement('canvas'); c.width = P.w; c.height = P.h; E.render(c, P, T, {}); c.toBlob(bl => K.download(bl, `${fileName()}-${fmtT(T).replace(':', '-')}.png`)); };
                $('#x-audio', b).onclick = () => { close(null); runExport({ audioOnly: true }); };
                if ($('#x-srt', b)) $('#x-srt', b).onclick = () => K.download(new Blob([toSrt(captionClips())], { type: 'text/plain' }), fileName() + '.srt');
            }
        });
        if (opts) runExport(opts);
    }
    const fileName = () => (P.title || 'video').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'video';
    async function runExport(o) {
        const short = Math.min(P.w, P.h), dur = E.duration(P);
        const W = o.audioOnly ? 2 : Math.round(P.w / short * o.res / 2) * 2, H = o.audioOnly ? 2 : Math.round(P.h / short * o.res / 2) * 2;
        const fps = o.fps || P.fps;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const ui = K.h(`<div class="export-ui"><div class="glass exp-card"><h2>${o.audioOnly ? 'Exporting audio' : 'Exporting video'}</h2><div class="exp-view"></div><div class="bar"><i id="xbar"></i></div><p class="mono small" id="xtxt">Preparing…</p><p class="small dim">Keep this tab open and in front until it finishes.</p><button class="btn" id="xcancel">Cancel</button></div></div>`);
        document.body.appendChild(ui);
        if (!o.audioOnly) { cv.className = 'exp-canvas'; $('.exp-view', ui).appendChild(cv); }
        exporting = { cancel: false };
        $('#xcancel', ui).onclick = () => { exporting.cancel = true; };
        E.audio(); E.masterVolume(1);
        // Pre-roll: load every media element and park it on its first frame.
        P.clips.forEach(c => { if (c.mediaId) E.elFor(c); });
        await K.sleep(300);
        E.sync(P, 0, false);
        const waitReady = async () => { for (let i = 0; i < 40; i++) { const busy = [...E.pool.values()].some(p => p.el && p.el.readyState < 2); if (!busy) return; await K.sleep(100); } };
        await waitReady();
        const as = E.recordStream();
        const tracks = o.audioOnly ? [...as.getAudioTracks()] : [...cv.captureStream(fps).getVideoTracks(), ...as.getAudioTracks()];
        const mime = o.audioOnly ? (['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported(m)) || '') : o.type[0];
        let mr;
        try { mr = new MediaRecorder(new MediaStream(tracks), Object.assign({ mimeType: mime, audioBitsPerSecond: 192000 }, o.audioOnly ? {} : { videoBitsPerSecond: Math.round(W * H * fps * .09 * o.q) })); }
        catch (e) { ui.remove(); exporting = null; return K.toast('Export failed to start: ' + e.message, 5000); }
        const chunks = [];
        mr.ondataavailable = e => e.data.size && chunks.push(e.data);
        const done = new Promise(res => { mr.onstop = res; });
        if (!o.audioOnly) E.render(cv, P, 0, {});
        mr.start(500);
        const t0 = performance.now();
        await new Promise(res => {
            let last = 0;
            const tick = () => {
                if (exporting.cancel) return res();
                const t = (performance.now() - t0) / 1000;
                if (t >= dur) { E.sync(P, dur, false); if (!o.audioOnly) E.render(cv, P, Math.max(0, dur - .001), {}); return setTimeout(res, 250); }
                E.sync(P, t, true);
                if (!o.audioOnly) E.render(cv, P, t, {});
                if (performance.now() - last > 200) { last = performance.now(); $('#xbar').style.width = (t / dur * 100).toFixed(1) + '%'; $('#xtxt').textContent = `${fmtT(t, true)} / ${fmtT(dur, true)}`; }
                // rAF for smooth frames; a timer keeps going if the tab is briefly hidden.
                if (document.hidden) setTimeout(tick, 1000 / fps); else requestAnimationFrame(tick);
            };
            tick();
        });
        mr.stop(); await done;
        E.pauseAll();
        const cancelled = exporting.cancel;
        exporting = null; ui.remove();
        loop();
        if (cancelled) return K.toast('Export cancelled');
        const blob = new Blob(chunks, { type: mr.mimeType || mime });
        const ext = o.audioOnly ? (/mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm') : o.type[2];
        K.download(blob, `${fileName()}.${ext}`);
        // Project thumbnail
        try { const th = document.createElement('canvas'); th.width = 320; th.height = Math.round(320 * P.h / P.w); E.render(th, P, Math.min(1, dur / 2), {}); P.thumb = th.toDataURL('image/jpeg', .7); saveSoon(); } catch (e) { }
        K.toast(`Exported ${(blob.size / 1e6).toFixed(1)} MB ✓`, 4000);
    }

    // ── Keyboard ───────────────────────────────────────────────
    function shortcuts() {
        K.modal({ title: 'Keyboard shortcuts', wide: true, body: `<div class="keys">${[['Space', 'Play / pause'], ['K', 'Pause'], ['L', 'Play'], ['J', 'Back 5 seconds'], ['← / →', 'Previous / next frame'], ['Shift + ← / →', 'Back / forward 1 second'], ['Home / End', 'Start / end'], ['S or Ctrl+B', 'Split at playhead'], ['Q / W', 'Trim start / end to playhead'], ['Delete', 'Delete selected'], ['Ctrl+C / V', 'Copy / paste at playhead'], ['Ctrl+D', 'Duplicate'], ['Ctrl+Z', 'Undo'], ['Ctrl+Shift+Z / Ctrl+Y', 'Redo'], ['M', 'Add marker'], ['+ / -', 'Zoom timeline'], ['F', 'Full-screen preview'], ['Esc', 'Deselect']].map(([k, d]) => `<div><kbd>${k}</kbd><span>${d}</span></div>`).join('')}</div>` });
    }
    document.addEventListener('keydown', e => {
        if (!P || exporting || $('.modal')) return;
        if (e.target.closest('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') e.target.blur(); return; }
        const mod = e.ctrlKey || e.metaKey, k = e.key;
        const fr = 1 / P.fps;
        const act = {
            ' ': togglePlay, k: stop, l: play, j: () => seek(T - 5),
            ArrowLeft: () => seek(T - (e.shiftKey ? 1 : fr)), ArrowRight: () => seek(T + (e.shiftKey ? 1 : fr)),
            Home: () => seek(0), End: () => seek(E.duration(P)),
            s: () => !mod && split(), q: () => tool('trimL'), w: () => tool('trimR'), m: () => tool('marker'), f: () => $('#b-full').click(),
            Delete: () => tool('del'), Backspace: () => tool('del'), Escape: () => { sel.clear(); drawTimeline(); drawInspector(); dirty = true; },
            '+': () => tool('zin'), '=': () => tool('zin'), '-': () => tool('zout')
        };
        if (mod) {
            const lk = k.toLowerCase();
            if (lk === 'z' && !e.shiftKey) { e.preventDefault(); return doUndo(); }
            if ((lk === 'z' && e.shiftKey) || lk === 'y') { e.preventDefault(); return doRedo(); }
            if (lk === 'c') { e.preventDefault(); return tool('copy'); }
            if (lk === 'v') { e.preventDefault(); return tool('paste'); }
            if (lk === 'd') { e.preventDefault(); return tool('dup'); }
            if (lk === 'b') { e.preventDefault(); return split(); }
            if (lk === 's') { e.preventDefault(); save(); return K.toast('Saved'); }
            return;
        }
        const fn = act[k] || act[k.toLowerCase()];
        if (fn) { e.preventDefault(); fn(); }
    });
})();
