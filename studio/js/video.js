// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — the video editor.
//
// A main track of clips (videos and photos) played back to back, a text
// track and an audio track. Preview and export both draw to one canvas;
// export records it (plus mixed audio via Web Audio) with MediaRecorder.
// Media files stay in this browser (IndexedDB).
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    const V = S.video = {};
    let P = null;              // project
    let media = new Map();     // assetId → {url, el, dur, w, h, kind, thumb}
    let audioEls = new Map();  // audio item id → <audio>
    let actx = null, monitor = null, recDest = null;
    const graph = new WeakMap(); // element → gain node
    let st = { t: 0, playing: false, sel: null, pps: 60, last: 0, raf: 0, prevFrame: null, prevClip: null, exporting: false };
    let hist = [], hi = -1;

    const FILTERS = [['none', 'None', ''], ['vivid', 'Vivid', 'saturate(1.45) contrast(1.08)'], ['warm', 'Warm', 'sepia(.22) saturate(1.2)'], ['cool', 'Cool', 'hue-rotate(-12deg) saturate(.95) brightness(1.03)'], ['fade', 'Fade', 'contrast(.82) brightness(1.08) saturate(.75)'], ['drama', 'Drama', 'contrast(1.35) saturate(.85)'], ['mono', 'Mono', 'grayscale(1) contrast(1.1)'], ['noir', 'Noir', 'grayscale(1) contrast(1.5)'], ['vintage', 'Vintage', 'sepia(.5) contrast(.9) brightness(1.05)'], ['dream', 'Dream', 'blur(1px) brightness(1.1) saturate(1.2)']];
    const TRANS = [['none', 'Cut'], ['fade', 'Dissolve'], ['black', 'Dip to black'], ['white', 'Dip to white'], ['slide', 'Slide'], ['zoom', 'Zoom'], ['wipe', 'Wipe']];
    const TANIM = [['none', 'None'], ['fade', 'Fade'], ['rise', 'Rise'], ['pop', 'Pop'], ['typewriter', 'Typewriter'], ['slide', 'Slide']];
    const RATIOS = [['16:9', 1920, 1080], ['9:16', 1080, 1920], ['1:1', 1080, 1080], ['4:5', 1080, 1350], ['4:3', 1440, 1080]];

    const clipDur = c => c.type === 'video' ? Math.max(.1, (c.out - c.in) / (c.speed || 1)) : Math.max(.2, c.dur || 4);
    const total = () => P ? Math.max(P.clips.reduce((a, c) => a + clipDur(c), 0), ...P.texts.map(x => x.start + x.dur), ...P.audio.map(a => a.start + (a.out - a.in)), 0) : 0;
    const mainLen = () => P.clips.reduce((a, c) => a + clipDur(c), 0);
    const clipAt = t => { let s = 0; for (let i = 0; i < P.clips.length; i++) { const d = clipDur(P.clips[i]); if (t < s + d || i === P.clips.length - 1 && t <= s + d) return { c: P.clips[i], i, start: s, d }; s += d; } return null; };
    const startOf = c => { let s = 0; for (const x of P.clips) { if (x === c) return s; s += clipDur(x); } return 0; };

    // ── Assets ──────────────────────────────────────────────────
    async function probe(file) {
        const url = URL.createObjectURL(file);
        if (/^image\//.test(file.type)) { const im = await S.loadImage(url); return { kind: 'image', url, w: im.naturalWidth, h: im.naturalHeight, dur: 4 }; }
        const el = document.createElement(/^audio\//.test(file.type) ? 'audio' : 'video');
        el.preload = 'metadata'; el.src = url; el.muted = true; el.playsInline = true;
        await new Promise((res, rej) => { el.onloadedmetadata = res; el.onerror = () => rej(new Error('Can’t play ' + file.name + ' in this browser')); });
        let dur = el.duration;
        if (!isFinite(dur)) { el.currentTime = 1e9; await new Promise(r => el.ondurationchange = r); dur = el.duration; el.currentTime = 0; }
        const out = { kind: el.tagName === 'AUDIO' ? 'audio' : 'video', url, w: el.videoWidth || 0, h: el.videoHeight || 0, dur };
        if (out.kind === 'video') {
            try {
                el.currentTime = Math.min(.5, dur / 2); await new Promise(r => { el.onseeked = r; setTimeout(r, 1500); });
                const c = document.createElement('canvas'); c.width = 160; c.height = Math.round(160 * out.h / out.w) || 90;
                c.getContext('2d').drawImage(el, 0, 0, c.width, c.height); out.thumb = c.toDataURL('image/jpeg', .7);
            } catch (e) { }
        }
        return out;
    }
    V.addFiles = async (files) => {
        const added = [];
        const busy = S.busy('Adding media…');
        try {
            for (let i = 0; i < files.length; i++) {
                const f = files[i];
                busy.set(i / files.length, f.name);
                if (!/^(video|audio|image)\//.test(f.type)) { S.toast(`${f.name}: not a video, audio or image file`); continue; }
                let info;
                try { info = await probe(f); } catch (e) { S.toast(e.message); continue; }
                const id = S.uid();
                let blob = f;
                if (info.kind === 'image') { const n = await S.normaliseImage(f, 2400); blob = await (await fetch(n.url)).blob(); info.thumb = n.url.length < 400000 ? n.url : null; }
                await S.db.put('assets', { id, kind: info.kind, name: f.name, blob, w: info.w, h: info.h, dur: info.dur, thumb: info.thumb || null, createdAt: Date.now() });
                URL.revokeObjectURL(info.url);
                added.push({ id, kind: info.kind, name: f.name, dur: info.dur, w: info.w, h: info.h });
            }
        } finally { busy.done(); }
        return added;
    };
    async function mediaFor(id) {
        if (media.has(id)) return media.get(id);
        const a = await S.db.get('assets', id);
        if (!a) return null;
        const url = a.blob ? URL.createObjectURL(a.blob) : a.url;
        if (!url) return null;
        let el;
        if (a.kind === 'image') el = await S.loadImage(url);
        else { el = document.createElement('video'); el.src = url; el.preload = 'auto'; el.playsInline = true; el.crossOrigin = 'anonymous'; await new Promise(r => { el.onloadeddata = r; el.onerror = r; setTimeout(r, 4000); }); }
        const m = { url, el, kind: a.kind, dur: a.dur, w: a.w || el.naturalWidth || el.videoWidth, h: a.h || el.naturalHeight || el.videoHeight, name: a.name, thumb: a.thumb };
        media.set(id, m);
        return m;
    }
    async function audioFor(item) {
        if (audioEls.has(item.id)) return audioEls.get(item.id);
        const a = await S.db.get('assets', item.assetId); if (!a) return null;
        const el = document.createElement('audio'); el.src = URL.createObjectURL(a.blob); el.preload = 'auto';
        await new Promise(r => { el.oncanplay = r; el.onerror = r; setTimeout(r, 4000); });
        audioEls.set(item.id, el);
        return el;
    }
    function ensureAudio() {
        if (actx) return;
        try {
            actx = new (window.AudioContext || window.webkitAudioContext)();
            monitor = actx.createGain(); monitor.connect(actx.destination);
            recDest = actx.createMediaStreamDestination();
        } catch (e) { actx = null; }
    }
    function gainFor(el) {
        if (!actx) return null;
        if (graph.has(el)) return graph.get(el);
        try {
            const src = actx.createMediaElementSource(el), g = actx.createGain();
            src.connect(g); g.connect(monitor); g.connect(recDest);
            graph.set(el, g); return g;
        } catch (e) { return null; }
    }
    function setVol(el, v) {
        const g = gainFor(el);
        if (g) { g.gain.value = v; el.volume = 1; } else el.volume = S.clamp(v, 0, 1);
    }

    // ── Open / save ─────────────────────────────────────────────
    V.open = async (project) => {
        P = project;
        P.clips = P.clips || []; P.texts = P.texts || []; P.audio = P.audio || [];
        P.bg = P.bg || '#000000';
        media = new Map(); audioEls.forEach(a => { a.pause(); }); audioEls = new Map();
        st = { t: 0, playing: false, sel: null, pps: 60, last: 0, raf: 0, prevFrame: null, prevClip: null, exporting: false };
        hist = []; hi = -1;
        render();
        await Promise.all(P.clips.map(c => mediaFor(c.assetId)));
        await Promise.all(P.audio.map(a => audioFor(a)));
        snapshot(true);
        fitTimeline();
        draw();
        loop();
    };
    V.close = () => {
        if (!P) return;
        pause(); cancelAnimationFrame(st.raf);
        V.saveNow();
        media.forEach(m => { if (m.el.pause) m.el.pause(); if (/^blob:/.test(m.url)) URL.revokeObjectURL(m.url); });
        audioEls.forEach(a => { a.pause(); URL.revokeObjectURL(a.src); });
        window.removeEventListener('keydown', onKey);
        P = null;
    };
    const save = S.debounce(() => V.saveNow(), 600);
    V.saveNow = async () => {
        if (!P) return;
        P.updatedAt = Date.now();
        P.title = (S.$('#v-title') && S.$('#v-title').value.trim()) || P.title || 'Untitled video';
        try {
            const c = document.createElement('canvas'), k = 360 / Math.max(P.w, P.h);
            c.width = Math.round(P.w * k); c.height = Math.round(P.h * k);
            const out = S.$('#v-out');
            if (out) c.getContext('2d').drawImage(out, 0, 0, c.width, c.height);
            P.thumb = c.toDataURL('image/jpeg', .7);
        } catch (e) { }
        await S.db.put('designs', JSON.parse(JSON.stringify(P)));
    };
    function snapshot(reset) {
        const s = JSON.stringify({ clips: P.clips, texts: P.texts, audio: P.audio, w: P.w, h: P.h, bg: P.bg });
        if (!reset && hist[hi] === s) return;
        hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 60) hist.shift(); hi = hist.length - 1;
    }
    function changed(opts = {}) { snapshot(); save(); if (!opts.noTimeline) renderTimeline(); if (!opts.noInspector) renderInspector(); draw(); }
    function undo(dir) {
        const n = hi + dir; if (n < 0 || n >= hist.length) return;
        hi = n; Object.assign(P, JSON.parse(hist[hi]));
        P.audio.forEach(a => audioFor(a));
        st.sel = null; renderTimeline(); renderInspector(); draw(); save();
    }

    // ── Layout ──────────────────────────────────────────────────
    function render() {
        S.$('#app').innerHTML = `<div class="vd" id="vd">
            <header class="ed-bar">
                <button class="icon-btn" data-v="home" title="Home">${S.I('chevron-left')}</button>
                <a class="brand sm" href="#/"><span class="logo">S</span></a>
                <span class="tag">${S.I('film')} Video</span>
                <button class="icon-btn" data-v="undo" title="Undo">${S.I('undo-2')}</button>
                <button class="icon-btn" data-v="redo" title="Redo">${S.I('redo-2')}</button>
                <span class="save-state off" title="Video projects are saved on this device">${S.I('hard-drive')}</span>
                <input class="title-inp" id="v-title" value="${S.esc(P.title || 'Untitled video')}" maxlength="120" aria-label="Video title">
                <span class="grow"></span>
                <select class="inp sm" id="v-ratio" title="Size">${RATIOS.map(([l, w, h]) => `<option value="${w}x${h}" ${P.w === w && P.h === h ? 'selected' : ''}>${l} · ${w}×${h}</option>`).join('')}${RATIOS.some(r => r[1] === P.w && r[2] === P.h) ? '' : `<option selected>${P.w}×${P.h}</option>`}</select>
                <button class="btn primary sm" data-v="export">${S.I('download')}<span>Export video</span></button>
            </header>
            <nav class="ed-rail">${[['media', 'clapperboard', 'Media'], ['text', 'type', 'Text'], ['audio', 'music', 'Audio'], ['transitions', 'blend', 'Transitions'], ['filters', 'sparkles', 'Filters']].map(([k, i, l]) => `<button data-vp="${k}">${S.I(i)}<span>${l}</span></button>`).join('')}</nav>
            <aside class="ed-panel" id="v-panel"></aside>
            <main class="vd-main">
                <div class="vd-stage" id="v-stage"><canvas id="v-out"></canvas><div class="vd-empty" id="v-empty"><p>${S.I('clapperboard', 'big')}</p><b>Add videos or photos to start</b><button class="btn primary" data-v="add">${S.I('upload')} Upload media</button><small class="dim">or drop files here</small></div></div>
                <div class="vd-transport">
                    <button class="icon-btn" data-v="start" title="Go to start (Home)">${S.I('skip-back')}</button>
                    <button class="play-btn" data-v="play" id="v-play" title="Play (Space)">${S.I('play')}</button>
                    <button class="icon-btn" data-v="end" title="Go to end (End)">${S.I('skip-forward')}</button>
                    <span class="time" id="v-time">0:00.0 / 0:00.0</span>
                    <span class="grow"></span>
                    <button class="btn ghost sm" data-v="split" title="Split at playhead (S)">${S.I('scissors')} Split</button>
                    <button class="btn ghost sm" data-v="dup" title="Duplicate">${S.I('copy-plus')}</button>
                    <button class="btn ghost sm" data-v="del" title="Delete (Del)">${S.I('trash-2')}</button>
                    <span class="sep"></span>
                    ${S.I('zoom-out', 'dim')}<input type="range" id="v-zoom" min="8" max="300" value="60" aria-label="Timeline zoom">${S.I('zoom-in', 'dim')}
                </div>
            </main>
            <aside class="vd-insp" id="v-insp"></aside>
            <section class="vd-tl" id="v-tl"></section>
        </div>`;
        const vd = S.$('#vd');
        vd.addEventListener('click', onClick);
        S.$('#v-title').addEventListener('input', save);
        S.$('#v-ratio').addEventListener('change', e => { const [w, h] = e.target.value.split('x').map(Number); if (w && h) { P.w = w; P.h = h; sizeCanvas(); changed(); } });
        S.$('#v-zoom').addEventListener('input', e => { st.pps = +e.target.value; renderTimeline(); });
        window.addEventListener('keydown', onKey);
        const stage = S.$('#v-stage');
        stage.addEventListener('dragover', e => { e.preventDefault(); stage.classList.add('drag'); });
        stage.addEventListener('dragleave', () => stage.classList.remove('drag'));
        stage.addEventListener('drop', async e => { e.preventDefault(); stage.classList.remove('drag'); await addToTimeline(Array.from(e.dataTransfer.files || [])); });
        new ResizeObserver(() => { sizeCanvas(); draw(); }).observe(stage);
        sizeCanvas();
        openPanel('media');
        renderTimeline(); renderInspector();
    }
    function sizeCanvas() {
        const c = S.$('#v-out'), stg = S.$('#v-stage'); if (!c) return;
        c.width = P.w; c.height = P.h;
        const k = Math.min((stg.clientWidth - 24) / P.w, (stg.clientHeight - 24) / P.h);
        c.style.width = Math.max(10, P.w * k) + 'px'; c.style.height = Math.max(10, P.h * k) + 'px';
        S.$('#v-empty').hidden = P.clips.length > 0;
    }

    async function onClick(e) {
        const vp = e.target.closest('[data-vp]'); if (vp) return openPanel(vp.dataset.vp, true);
        const b = e.target.closest('[data-v]'); if (!b) return;
        switch (b.dataset.v) {
            case 'home': S.go('#/'); break;
            case 'undo': undo(-1); break; case 'redo': undo(1); break;
            case 'play': st.playing ? pause() : play(); break;
            case 'start': seek(0); break; case 'end': seek(total()); break;
            case 'split': split(); break;
            case 'del': del(); break;
            case 'dup': dup(); break;
            case 'add': { const f = await S.pickFile('video/*,image/*,audio/*', true); await addToTimeline(f); break; }
            case 'export': exportVideo(); break;
        }
    }
    function onKey(e) {
        if (!P || !S.$('#vd') || S.$('.modal')) return;
        const tag = (e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        const mod = e.ctrlKey || e.metaKey;
        if (e.code === 'Space') { e.preventDefault(); st.playing ? pause() : play(); }
        else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(e.shiftKey ? 1 : -1); }
        else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); undo(1); }
        else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); dup(); }
        else if (e.key.toLowerCase() === 's' && !mod) split();
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); }
        else if (e.key === 'ArrowLeft') seek(st.t - (e.shiftKey ? 1 : 1 / 30));
        else if (e.key === 'ArrowRight') seek(st.t + (e.shiftKey ? 1 : 1 / 30));
        else if (e.key === 'Home') seek(0);
        else if (e.key === 'End') seek(total());
    }

    // ── Panels ──────────────────────────────────────────────────
    async function openPanel(id, user) {
        const vd = S.$('#vd');
        if (user && vd) { const same = vd.classList.contains('panel-open') && S.$(`#vd .ed-rail [data-vp="${id}"]`).classList.contains('on'); vd.classList.toggle('panel-open', !same); }
        S.$$('#vd .ed-rail button').forEach(b => b.classList.toggle('on', b.dataset.vp === id));
        const el = S.$('#v-panel');
        const head = (t, s) => `<div class="p-head"><h3>${t}</h3>${s ? `<p class="dim small">${s}</p>` : ''}</div>`;
        if (id === 'media') {
            const assets = (await S.db.all('assets')).filter(a => (a.kind === 'video' || a.kind === 'image') && !a.hidden).sort((a, b) => b.createdAt - a.createdAt);
            el.innerHTML = head('Media', 'Click to add to the end of your video.') + `<button class="btn primary wide" id="vm-up">${S.I('upload')} Upload videos &amp; photos</button>
                <div class="asset-grid">${assets.map(a => `<div class="asset ${a.kind}"><img src="${a.thumb || a.url || ''}" alt="" data-add="${a.id}" loading="lazy">${a.kind === 'video' ? `<span class="dur">${S.fmtTime(a.dur).replace(/\.\d$/, '')}</span>` : ''}<button class="icon-btn xs" data-delasset="${a.id}" title="Remove">${S.I('x')}</button></div>`).join('') || '<p class="dim small">Nothing uploaded yet.</p>'}</div>`;
            // Image assets saved by the design editor use url (data URL); video ones have thumbs.
            S.$('#vm-up', el).onclick = async () => { const f = await S.pickFile('video/*,image/*', true); await addToTimeline(f); openPanel('media'); };
            el.onclick = async e => {
                const a = e.target.closest('[data-add]'), d = e.target.closest('[data-delasset]');
                if (d) { if (P.clips.some(c => c.assetId === d.dataset.delasset)) return S.toast('That file is used in this video.'); await S.db.del('assets', d.dataset.delasset); openPanel('media'); return; }
                if (a) await addAsset(a.dataset.add);
            };
        } else if (id === 'text') {
            const presets = [['Title', 'Inter', .09, 800, '#ffffff', '', 'middle'], ['Subtitle', 'Inter', .05, 500, '#ffffff', 'rgba(0,0,0,.55)', 'bottom'], ['Caption', 'Inter', .038, 600, '#111111', '#ffffff', 'bottom'], ['BIG', 'Anton', .16, 400, '#ffde59', '', 'middle'], ['Elegant', 'Playfair Display', .08, 700, '#ffffff', '', 'middle'], ['Handwritten', 'Caveat', .09, 400, '#ffffff', '', 'top'], ['Lower third', 'Montserrat', .045, 700, '#ffffff', '#5b7bff', 'lower']];
            el.innerHTML = head('Text', 'Adds text at the playhead.') + presets.map((p, i) => `<button class="txt-preset" data-tp="${i}" style="font-family:'${p[1]}';font-weight:${p[3]}">${p[0]}</button>`).join('');
            S.loadFonts(presets.map(p => p[1]));
            el.onclick = e => {
                const b = e.target.closest('[data-tp]'); if (!b) return;
                const p = presets[+b.dataset.tp];
                const item = { id: S.uid(), text: p[0] === 'BIG' ? 'BIG MOMENT' : p[0] === 'Lower third' ? 'Your Name · Title' : p[0] === 'Caption' ? 'Add a caption' : p[0], start: Math.min(st.t, Math.max(0, total() - .5)), dur: 3, font: p[1], size: p[2], weight: p[3], color: p[4], bg: p[5], pos: p[6], anim: 'fade' };
                P.texts.push(item); st.sel = { kind: 'text', id: item.id }; changed();
            };
        } else if (id === 'audio') {
            const assets = (await S.db.all('assets')).filter(a => a.kind === 'audio').sort((a, b) => b.createdAt - a.createdAt);
            el.innerHTML = head('Audio', 'Music and voice-overs go on the audio track.') + `<button class="btn primary wide" id="va-up">${S.I('upload')} Upload audio</button>
                <div class="list">${assets.map(a => `<button class="list-row" data-aud="${a.id}">${S.I('music')}<span>${S.esc(a.name)}</span><small>${S.fmtTime(a.dur).replace(/\.\d$/, '')}</small></button>`).join('') || '<p class="dim small">No audio yet. MP3, WAV, M4A and OGG work.</p>'}</div>
                <button class="btn wide" id="va-rec">${S.I('mic')} Record a voice-over</button>`;
            S.$('#va-up', el).onclick = async () => { const f = await S.pickFile('audio/*', true); const added = await V.addFiles(f); for (const a of added) await addAudio(a.id); openPanel('audio'); };
            S.$('#va-rec', el).onclick = () => recordVoice();
            el.onclick = async e => { const b = e.target.closest('[data-aud]'); if (b) await addAudio(b.dataset.aud); };
        } else if (id === 'transitions') {
            el.innerHTML = head('Transitions', 'Select a clip, then pick how it comes in.') + `<div class="anim-grid">${TRANS.map(([k, l]) => `<button data-tr="${k}"><span class="an-prev">${S.I('blend')}</span><span>${l}</span></button>`).join('')}</div><button class="btn sm wide" id="tr-all">Apply Dissolve to every clip</button>`;
            el.onclick = e => {
                const b = e.target.closest('[data-tr]');
                if (b) { const c = selClip(); if (!c) return S.toast('Select a clip on the timeline first.'); c.transIn = b.dataset.tr; changed(); seek(startOf(c)); play(); setTimeout(pause, 900); }
                if (e.target.id === 'tr-all') { P.clips.forEach((c, i) => { if (i) c.transIn = 'fade'; }); changed(); S.toast('Dissolve added between clips'); }
            };
        } else if (id === 'filters') {
            el.innerHTML = head('Filters', 'Select a clip, then pick a look.') + `<div class="filter-grid">${FILTERS.map(([k, l, f]) => `<button data-fl="${k}"><span class="fl-prev" style="filter:${f || 'none'}"></span><span>${l}</span></button>`).join('')}</div><button class="btn sm wide" id="fl-all">Apply the selected clip’s filter to all</button>`;
            el.onclick = e => {
                const b = e.target.closest('[data-fl]');
                const c = selClip();
                if (b) { if (!c) return S.toast('Select a clip on the timeline first.'); c.filter = b.dataset.fl; changed(); }
                if (e.target.id === 'fl-all' && c) { P.clips.forEach(x => { x.filter = c.filter; x.adj = Object.assign({}, c.adj); }); changed(); }
            };
        }
    }

    async function addToTimeline(files) {
        if (!files || !files.length) return;
        const added = await V.addFiles(files);
        for (const a of added) { if (a.kind === 'audio') await addAudio(a.id); else await addAsset(a.id, true); }
        if (added.length) { changed(); if (P.clips.length && P.clips.length === added.filter(a => a.kind !== 'audio').length) fitTimeline(); }
    }
    async function addAsset(id, quiet) {
        const m = await mediaFor(id); if (!m) return;
        const c = { id: S.uid(), assetId: id, type: m.kind === 'video' ? 'video' : 'image', in: 0, out: m.kind === 'video' ? m.dur : 0, dur: 4, speed: 1, volume: 1, muted: false, filter: 'none', adj: {}, fit: 'cover', transIn: 'none', kenburns: m.kind === 'image' };
        if (!P.clips.length && m.w && m.h && m.kind === 'video') {
            const r = m.w / m.h, best = RATIOS.slice().sort((a, b) => Math.abs(a[1] / a[2] - r) - Math.abs(b[1] / b[2] - r))[0];
            P.w = best[1]; P.h = best[2]; const sel = S.$('#v-ratio'); if (sel) sel.value = `${P.w}x${P.h}`; sizeCanvas();
        }
        P.clips.push(c); st.sel = { kind: 'clip', id: c.id };
        S.$('#v-empty').hidden = true;
        if (!quiet) changed();
    }
    async function addAudio(assetId) {
        const a = await S.db.get('assets', assetId); if (!a) return;
        const item = { id: S.uid(), assetId, name: a.name, start: 0, in: 0, out: Math.min(a.dur, Math.max(mainLen(), 1) || a.dur), srcDur: a.dur, volume: .8, fadeIn: 0, fadeOut: 1.5 };
        if (!mainLen()) item.out = a.dur;
        P.audio.push(item);
        await audioFor(item);
        st.sel = { kind: 'audio', id: item.id };
        changed();
    }
    async function recordVoice() {
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return S.toast('Microphone access was blocked.'); }
        const mr = new MediaRecorder(stream); const chunks = [];
        mr.ondataavailable = e => chunks.push(e.data);
        const startAt = st.t;
        mr.start(); play();
        await S.modal({ title: 'Recording…', body: `<p>Speak now — your video is playing so you can talk over it.</p><p class="dim small">Press Stop when you’re done.</p>`, actions: [{ label: 'Stop', primary: true, value: true }] });
        mr.stop(); pause(); stream.getTracks().forEach(t => t.stop());
        await new Promise(r => mr.onstop = r);
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
        const file = new File([blob], `Voice-over ${new Date().toLocaleTimeString()}.webm`, { type: blob.type });
        const [a] = await V.addFiles([file]);
        if (a) { await addAudio(a.id); const it = P.audio[P.audio.length - 1]; it.start = startAt; it.fadeOut = 0; changed(); }
    }

    // ── Editing ops ─────────────────────────────────────────────
    const selClip = () => st.sel && st.sel.kind === 'clip' ? P.clips.find(c => c.id === st.sel.id) : null;
    const selItem = () => !st.sel ? null : st.sel.kind === 'clip' ? selClip() : (st.sel.kind === 'text' ? P.texts : P.audio).find(x => x.id === st.sel.id);
    function split() {
        const t = st.t;
        if (st.sel && st.sel.kind === 'text') {
            const x = selItem(); if (!x || t <= x.start + .1 || t >= x.start + x.dur - .1) return S.toast('Move the playhead inside the text to split it.');
            const b = Object.assign({}, x, { id: S.uid(), start: t, dur: x.start + x.dur - t }); x.dur = t - x.start; P.texts.push(b); return changed();
        }
        if (st.sel && st.sel.kind === 'audio') {
            const x = selItem(); const off = t - x.start; if (!x || off <= .1 || off >= x.out - x.in - .1) return S.toast('Move the playhead inside the audio to split it.');
            const b = Object.assign({}, x, { id: S.uid(), start: t, in: x.in + off }); x.out = x.in + off; P.audio.push(b); audioFor(b); return changed();
        }
        const hit = clipAt(t); if (!hit) return;
        const { c, i, start } = hit; const off = t - start;
        if (off < .1 || off > clipDur(c) - .1) return S.toast('Move the playhead inside a clip to split it.');
        const b = Object.assign(JSON.parse(JSON.stringify(c)), { id: S.uid(), transIn: 'none' });
        if (c.type === 'video') { const at = c.in + off * (c.speed || 1); c.out = at; b.in = at; }
        else { b.dur = c.dur - off; c.dur = off; }
        P.clips.splice(i + 1, 0, b);
        st.sel = { kind: 'clip', id: b.id };
        changed();
    }
    function del() {
        if (!st.sel) return;
        if (st.sel.kind === 'clip') P.clips = P.clips.filter(c => c.id !== st.sel.id);
        if (st.sel.kind === 'text') P.texts = P.texts.filter(c => c.id !== st.sel.id);
        if (st.sel.kind === 'audio') { const a = audioEls.get(st.sel.id); if (a) a.pause(); P.audio = P.audio.filter(c => c.id !== st.sel.id); }
        st.sel = null; st.t = Math.min(st.t, total()); changed();
        S.$('#v-empty').hidden = P.clips.length > 0;
    }
    function dup() {
        const x = selItem(); if (!x) return;
        const c = Object.assign(JSON.parse(JSON.stringify(x)), { id: S.uid() });
        if (st.sel.kind === 'clip') P.clips.splice(P.clips.indexOf(x) + 1, 0, c);
        if (st.sel.kind === 'text') { c.start = x.start + x.dur; P.texts.push(c); }
        if (st.sel.kind === 'audio') { c.start = x.start + (x.out - x.in); P.audio.push(c); audioFor(c); }
        st.sel = { kind: st.sel.kind, id: c.id }; changed();
    }

    // ── Playback ────────────────────────────────────────────────
    function play() {
        if (!P.clips.length && !P.texts.length && !P.audio.length) return;
        ensureAudio(); if (actx && actx.state === 'suspended') actx.resume();
        if (st.t >= total() - .05) st.t = 0;
        st.playing = true; st.last = performance.now();
        const b = S.$('#v-play'); if (b) b.innerHTML = S.I('pause');
    }
    function pause() {
        st.playing = false;
        media.forEach(m => { if (m.el.pause && !m.el.paused) m.el.pause(); });
        audioEls.forEach(a => { if (!a.paused) a.pause(); });
        const b = S.$('#v-play'); if (b) b.innerHTML = S.I('play');
        draw();
    }
    function seek(t) { st.t = S.clamp(t, 0, total()); syncMedia(true); draw(); updatePlayhead(); }
    V.seek = seek;
    function loop() {
        st.raf = requestAnimationFrame(loop);
        if (!P || !st.playing) return;
        const now = performance.now(), dt = Math.min(.1, (now - st.last) / 1000); st.last = now;
        st.t += dt;
        if (st.t >= total()) { st.t = total(); if (!st.exporting) pause(); else st.done && st.done(); }
        syncMedia(false);
        draw();
        updatePlayhead();
    }
    function syncMedia(force) {
        const hit = clipAt(st.t);
        const cur = hit && hit.c.type === 'video' ? media.get(hit.c.assetId) : null;
        media.forEach((m, id) => { if (m.el.pause && m !== cur && !m.el.paused) m.el.pause(); });
        if (cur) {
            const c = hit.c, el = cur.el;
            const want = c.in + (st.t - hit.start) * (c.speed || 1);
            el.playbackRate = c.speed || 1;
            const fade = Math.min(1, (st.t - hit.start) / .05, (hit.start + hit.d - st.t) / .05);
            setVol(el, c.muted ? 0 : (c.volume ?? 1) * Math.max(0, fade));
            if (force || Math.abs(el.currentTime - want) > .3) { try { el.currentTime = Math.min(want, (cur.dur || want) - .01); } catch (e) { } }
            if (st.playing && el.paused) el.play().catch(() => { });
            if (!st.playing && !el.paused) el.pause();
            if (!st.playing) el.onseeked = () => draw();
        }
        P.audio.forEach(a => {
            const el = audioEls.get(a.id); if (!el) return;
            const off = st.t - a.start, len = a.out - a.in;
            if (off >= 0 && off < len) {
                const want = a.in + off;
                let v = a.volume ?? .8;
                if (a.fadeIn && off < a.fadeIn) v *= off / a.fadeIn;
                if (a.fadeOut && len - off < a.fadeOut) v *= (len - off) / a.fadeOut;
                setVol(el, v);
                if (force || Math.abs(el.currentTime - want) > .3) el.currentTime = want;
                if (st.playing && el.paused) el.play().catch(() => { });
                if (!st.playing && !el.paused) el.pause();
            } else if (!el.paused) el.pause();
        });
    }

    // ── Drawing ─────────────────────────────────────────────────
    function cssFilter(c) {
        const f = (FILTERS.find(x => x[0] === c.filter) || FILTERS[0])[2];
        const a = c.adj || {};
        const parts = [f];
        if (a.brightness) parts.push(`brightness(${1 + a.brightness / 100})`);
        if (a.contrast) parts.push(`contrast(${1 + a.contrast / 100})`);
        if (a.saturation) parts.push(`saturate(${1 + a.saturation / 100})`);
        if (a.blur) parts.push(`blur(${a.blur / 10}px)`);
        return parts.filter(Boolean).join(' ') || 'none';
    }
    function drawMedia(ctx, c, m, t0, W, H) {
        const el = m.el, sw = m.w || el.videoWidth || el.naturalWidth, sh = m.h || el.videoHeight || el.naturalHeight;
        if (!sw || !sh) return;
        let k = c.fit === 'contain' ? Math.min(W / sw, H / sh) : Math.max(W / sw, H / sh);
        if (c.type === 'image' && c.kenburns) k *= 1 + .08 * S.clamp(t0 / clipDur(c), 0, 1);
        if (c.zoom) k *= c.zoom;
        const dw = sw * k, dh = sh * k;
        ctx.save();
        ctx.filter = cssFilter(c);
        try { ctx.drawImage(el, (W - dw) / 2 + (c.ox || 0) * W, (H - dh) / 2 + (c.oy || 0) * H, dw, dh); } catch (e) { }
        ctx.restore();
    }
    function draw(target) {
        const out = target || S.$('#v-out'); if (!out || !P) return;
        const ctx = out.getContext('2d'), W = P.w, H = P.h;
        ctx.save();
        ctx.fillStyle = P.bg || '#000'; ctx.fillRect(0, 0, W, H);
        const hit = clipAt(st.t);
        if (hit) {
            const { c, start, d } = hit, m = media.get(c.assetId), t0 = st.t - start;
            if (st.prevClip !== c.id) { // keep the last frame of the previous clip for transitions
                if (st.prevClip && st.lastFrame) st.prevFrame = st.lastFrame;
                st.prevClip = c.id;
            }
            const T = .6, tp = S.clamp(t0 / T, 0, 1), tr = c.transIn || 'none';
            if (m) {
                if (tr !== 'none' && tp < 1 && hit.i > 0) {
                    const prev = st.prevFrame;
                    const e = 1 - Math.pow(1 - tp, 3);
                    if (tr === 'fade') { if (prev) ctx.drawImage(prev, 0, 0, W, H); ctx.globalAlpha = tp; drawMedia(ctx, c, m, t0, W, H); ctx.globalAlpha = 1; }
                    else if (tr === 'black' || tr === 'white') {
                        if (tp < .5) { if (prev) ctx.drawImage(prev, 0, 0, W, H); ctx.fillStyle = tr; ctx.globalAlpha = tp * 2; ctx.fillRect(0, 0, W, H); }
                        else { drawMedia(ctx, c, m, t0, W, H); ctx.fillStyle = tr; ctx.globalAlpha = (1 - tp) * 2; ctx.fillRect(0, 0, W, H); }
                        ctx.globalAlpha = 1;
                    } else if (tr === 'slide') { if (prev) ctx.drawImage(prev, -W * e, 0, W, H); ctx.save(); ctx.translate(W * (1 - e), 0); drawMedia(ctx, c, m, t0, W, H); ctx.restore(); }
                    else if (tr === 'zoom') { if (prev) ctx.drawImage(prev, 0, 0, W, H); ctx.save(); const s = .5 + .5 * e; ctx.globalAlpha = tp; ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2); drawMedia(ctx, c, m, t0, W, H); ctx.restore(); ctx.globalAlpha = 1; }
                    else if (tr === 'wipe') { if (prev) ctx.drawImage(prev, 0, 0, W, H); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W * e, H); ctx.clip(); drawMedia(ctx, c, m, t0, W, H); ctx.restore(); }
                } else {
                    if (tr !== 'none' && tp < 1 && hit.i === 0) ctx.globalAlpha = tp;
                    drawMedia(ctx, c, m, t0, W, H);
                    ctx.globalAlpha = 1;
                }
                // Fade out at the end of the last clip.
                if (c.fadeOut && d - t0 < c.fadeOut) { ctx.fillStyle = '#000'; ctx.globalAlpha = 1 - (d - t0) / c.fadeOut; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
            }
        }
        P.texts.forEach(x => { if (st.t >= x.start && st.t < x.start + x.dur) drawText(ctx, x, st.t - x.start, W, H); });
        ctx.restore();
        // Remember this frame (small) for the next transition.
        if (hit && (!st.lastFrameAt || performance.now() - st.lastFrameAt > 120 || st.exporting)) {
            if (!st.lastFrame) { st.lastFrame = document.createElement('canvas'); }
            const lf = st.lastFrame; if (lf.width !== W) { lf.width = W; lf.height = H; }
            // swap buffers so prevFrame isn't overwritten mid-transition
            if (st.prevFrame === lf) { st.lastFrame = document.createElement('canvas'); st.lastFrame.width = W; st.lastFrame.height = H; }
            st.lastFrame.getContext('2d').drawImage(out, 0, 0);
            st.lastFrameAt = performance.now();
        }
        const tm = S.$('#v-time'); if (tm) tm.textContent = `${S.fmtTime(st.t)} / ${S.fmtTime(total())}`;
    }
    function drawText(ctx, x, t, W, H) {
        const size = Math.round(H * (x.size || .06));
        ctx.save();
        ctx.font = `${x.italic ? 'italic ' : ''}${x.weight || 700} ${size}px "${x.font || 'Inter'}", sans-serif`;
        ctx.textAlign = x.align || 'center'; ctx.textBaseline = 'top';
        let txt = x.text || '';
        const p = S.clamp(t / .5, 0, 1), e = 1 - Math.pow(1 - p, 3);
        const outP = S.clamp((x.dur - t) / .4, 0, 1);
        let alpha = 1, dy = 0, sc = 1, dx = 0;
        if (x.anim === 'fade') alpha = e * outP;
        if (x.anim === 'rise') { alpha = e * outP; dy = (1 - e) * H * .04; }
        if (x.anim === 'pop') { alpha = Math.min(1, p * 2) * outP; sc = .6 + .4 * e + Math.sin(p * Math.PI) * .08; }
        if (x.anim === 'slide') { alpha = outP; dx = -(1 - e) * W * .3; }
        if (x.anim === 'typewriter') txt = txt.slice(0, Math.round(txt.length * S.clamp(t / Math.max(.5, txt.length * .05), 0, 1)));
        // Wrap.
        const maxW = W * .86, lines = [];
        txt.split('\n').forEach(par => {
            let line = '';
            par.split(' ').forEach(w => { const test = line ? line + ' ' + w : w; if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test; });
            lines.push(line);
        });
        const lh = size * 1.18, bh = lines.length * lh;
        let y = x.pos === 'top' ? H * .08 : x.pos === 'bottom' ? H * .88 - bh : x.pos === 'lower' ? H * .74 : (H - bh) / 2;
        if (x.pos === 'custom') y = (x.y ?? .5) * H - bh / 2;
        const cx = x.pos === 'lower' ? W * .06 : (x.pos === 'custom' ? (x.x ?? .5) * W : W / 2);
        if (x.pos === 'lower') ctx.textAlign = 'left';
        ctx.globalAlpha = alpha;
        ctx.translate(cx + dx, y + dy + bh / 2); ctx.scale(sc, sc); ctx.translate(-cx, -(y + bh / 2));
        lines.forEach((l, i) => {
            const w = ctx.measureText(l).width, ly = y + i * lh;
            const lx = ctx.textAlign === 'left' ? cx : cx - w / 2;
            if (x.bg) { ctx.fillStyle = x.bg; const pd = size * .28; roundRect(ctx, lx - pd, ly - pd * .5, w + pd * 2, lh + pd * .4, size * .18); ctx.fill(); }
            if (x.shadow !== false && !x.bg) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = size * .18; ctx.shadowOffsetY = size * .04; }
            if (x.stroke) { ctx.lineWidth = size * .08; ctx.strokeStyle = x.stroke; ctx.lineJoin = 'round'; ctx.strokeText(l, ctx.textAlign === 'left' ? cx : cx, ly); }
            ctx.fillStyle = x.color || '#fff'; ctx.fillText(l, ctx.textAlign === 'left' ? cx : cx, ly);
            ctx.shadowColor = 'transparent';
        });
        ctx.restore();
    }
    function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

    // ── Timeline ────────────────────────────────────────────────
    function fitTimeline() {
        const tl = S.$('#v-tl'); if (!tl) return;
        const len = Math.max(total(), 10);
        st.pps = S.clamp((tl.clientWidth - 140) / len, 8, 300);
        const z = S.$('#v-zoom'); if (z) z.value = st.pps;
        renderTimeline();
    }
    function renderTimeline() {
        const tl = S.$('#v-tl'); if (!tl || !P) return;
        const len = Math.max(total() + 5, 15), pps = st.pps, W = len * pps;
        const step = pps > 120 ? 1 : pps > 40 ? 2 : pps > 16 ? 5 : 10;
        let ticks = '';
        for (let s = 0; s <= len; s += step) ticks += `<span style="left:${s * pps}px">${S.fmtTime(s).replace(/\.\d$/, '')}</span>`;
        let x = 0;
        const clips = P.clips.map((c, i) => {
            const d = clipDur(c), m = media.get(c.assetId), w = d * pps;
            const thumb = m && (m.thumb || (m.kind === 'image' ? m.url : ''));
            const html = `<div class="clip ${c.type} ${st.sel && st.sel.id === c.id ? 'sel' : ''}" data-clip="${c.id}" style="left:${x}px;width:${w}px;${thumb ? `background-image:url('${thumb}')` : ''}">
                ${c.transIn && c.transIn !== 'none' && i ? `<i class="tr-mark" title="${c.transIn}">${S.I('blend')}</i>` : ''}
                <span class="c-name">${S.esc((m && m.name) || 'Clip')}${c.speed && c.speed !== 1 ? ` · ${c.speed}×` : ''}${c.muted ? ' · 🔇' : ''}</span><span class="c-dur">${S.fmtTime(d)}</span>
                <b class="h l" data-h="l"></b><b class="h r" data-h="r"></b></div>`;
            x += w; return html;
        }).join('');
        const texts = P.texts.map(t => `<div class="clip text ${st.sel && st.sel.id === t.id ? 'sel' : ''}" data-text="${t.id}" style="left:${t.start * pps}px;width:${t.dur * pps}px">${S.I('type', 'sm')}<span class="c-name">${S.esc(t.text)}</span><b class="h l" data-h="l"></b><b class="h r" data-h="r"></b></div>`).join('');
        const auds = P.audio.map(a => `<div class="clip audio ${st.sel && st.sel.id === a.id ? 'sel' : ''}" data-audio="${a.id}" style="left:${a.start * pps}px;width:${(a.out - a.in) * pps}px">${S.I('music', 'sm')}<span class="c-name">${S.esc(a.name || 'Audio')}</span><b class="h l" data-h="l"></b><b class="h r" data-h="r"></b></div>`).join('');
        tl.innerHTML = `<div class="tl-heads"><div class="tl-ruler-h"></div><div>${S.I('type')} Text</div><div>${S.I('film')} Video</div><div>${S.I('music')} Audio</div></div>
            <div class="tl-scroll" id="tl-scroll"><div class="tl-inner" style="width:${W}px">
                <div class="tl-ruler" data-seek>${ticks}</div>
                <div class="tl-track" data-track="text">${texts}</div>
                <div class="tl-track main" data-track="main">${clips || '<span class="tl-hint">Drop videos and photos here</span>'}</div>
                <div class="tl-track" data-track="audio">${auds}</div>
                <div class="playhead" id="ph" style="left:${st.t * pps}px"><i></i></div>
            </div></div>`;
        bindTimeline();
    }
    function updatePlayhead() {
        const ph = S.$('#ph'); if (!ph) return;
        ph.style.left = st.t * st.pps + 'px';
        if (st.playing) {
            const sc = S.$('#tl-scroll'); const x = st.t * st.pps;
            if (sc && (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft)) sc.scrollLeft = x - 60;
        }
    }
    function bindTimeline() {
        const inner = S.$('#v-tl .tl-inner'), sc = S.$('#tl-scroll');
        const tl = S.$('#v-tl');
        tl.addEventListener('dragover', e => e.preventDefault());
        tl.ondrop = async e => { e.preventDefault(); await addToTimeline(Array.from(e.dataTransfer.files || [])); };
        inner.onpointerdown = e => {
            const r = inner.getBoundingClientRect();
            const xAt = ev => (ev.clientX - r.left);
            const clipEl = e.target.closest('[data-clip],[data-text],[data-audio]');
            const handle = e.target.closest('[data-h]');
            if (!clipEl) {
                // Seek (ruler, empty track or playhead).
                st.sel = e.target.closest('[data-seek]') || e.target.closest('#ph') ? st.sel : null;
                const mv = ev => seek(xAt(ev) / st.pps);
                mv(e); inner.setPointerCapture(e.pointerId);
                inner.onpointermove = mv; inner.onpointerup = () => { inner.onpointermove = null; renderTimeline(); renderInspector(); };
                return;
            }
            const kind = clipEl.dataset.clip ? 'clip' : clipEl.dataset.text ? 'text' : 'audio';
            const id = clipEl.dataset.clip || clipEl.dataset.text || clipEl.dataset.audio;
            st.sel = { kind, id };
            const item = selItem(); if (!item) return;
            const x0 = xAt(e), orig = JSON.parse(JSON.stringify(item));
            let moved = false;
            inner.setPointerCapture(e.pointerId);
            S.$$('.clip.sel', inner).forEach(c => c.classList.remove('sel')); clipEl.classList.add('sel');
            renderInspector();
            const ghost = kind === 'clip' && !handle ? clipEl : null;
            inner.onpointermove = ev => {
                const dx = (xAt(ev) - x0) / st.pps;
                if (Math.abs(xAt(ev) - x0) > 3) moved = true;
                if (!moved) return;
                if (handle) {
                    const side = handle.dataset.h;
                    if (kind === 'clip') {
                        if (item.type === 'video') {
                            const m = media.get(item.assetId), sp = item.speed || 1;
                            if (side === 'l') item.in = S.clamp(orig.in + dx * sp, 0, item.out - .2);
                            else item.out = S.clamp(orig.out + dx * sp, item.in + .2, m ? m.dur : orig.out);
                        } else item.dur = S.clamp(orig.dur + (side === 'r' ? dx : -dx), .3, 600);
                    } else if (kind === 'text') {
                        if (side === 'l') { const ns = S.clamp(orig.start + dx, 0, orig.start + orig.dur - .2); item.dur = orig.dur - (ns - orig.start); item.start = ns; }
                        else item.dur = Math.max(.2, orig.dur + dx);
                    } else {
                        if (side === 'l') { const nin = S.clamp(orig.in + dx, 0, orig.out - .2); item.start = Math.max(0, orig.start + (nin - orig.in)); item.in = nin; }
                        else item.out = S.clamp(orig.out + dx, item.in + .2, item.srcDur || orig.out + 999);
                    }
                    renderTimeline(); draw();
                    return;
                }
                if (kind === 'clip') {
                    ghost.style.transform = `translateX(${dx * st.pps}px)`; ghost.classList.add('dragging');
                } else {
                    item.start = Math.max(0, orig.start + dx);
                    clipEl.style.left = item.start * st.pps + 'px';
                    draw();
                }
            };
            inner.onpointerup = ev => {
                inner.onpointermove = null; inner.onpointerup = null;
                if (!moved) { seekInto(kind, item, xAt(ev) / st.pps); renderTimeline(); renderInspector(); return; }
                if (kind === 'clip' && !handle) {
                    // Drop: move to the slot under the pointer.
                    const t = xAt(ev) / st.pps; const from = P.clips.indexOf(item);
                    P.clips.splice(from, 1);
                    let s = 0, to = P.clips.length;
                    for (let i = 0; i < P.clips.length; i++) { const d = clipDur(P.clips[i]); if (t < s + d / 2) { to = i; break; } s += d; }
                    P.clips.splice(to, 0, item);
                }
                changed();
            };
        };
        sc.onwheel = e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); st.pps = S.clamp(st.pps * Math.pow(.998, e.deltaY), 8, 300); S.$('#v-zoom').value = st.pps; renderTimeline(); } };
    }
    function seekInto(kind, item, t) { seek(t); }

    // ── Inspector ───────────────────────────────────────────────
    function renderInspector() {
        const el = S.$('#v-insp'); if (!el || !P) return;
        const it = selItem();
        if (!it) {
            el.innerHTML = `<div class="p-head"><h3>Project</h3></div>
                <label class="lbl">Background colour</label><input type="color" id="pi-bg" value="${P.bg || '#000000'}">
                <p class="dim small">Length: ${S.fmtTime(total())} · ${P.clips.length} clips · ${P.texts.length} texts · ${P.audio.length} audio</p>
                <div class="keys small"><div><kbd>Space</kbd><span>Play / pause</span></div><div><kbd>S</kbd><span>Split</span></div><div><kbd>Del</kbd><span>Delete</span></div><div><kbd>← →</kbd><span>Frame step (⇧ 1s)</span></div><div><kbd>Ctrl Z</kbd><span>Undo</span></div></div>`;
            S.$('#pi-bg', el).oninput = e => { P.bg = e.target.value; changed({ noInspector: true, noTimeline: true }); };
            return;
        }
        const sl = (k, l, mn, mx, stp, v, sfx = '') => `<label class="lbl">${l} <b data-o="${k}">${v}${sfx}</b></label><input type="range" data-k="${k}" min="${mn}" max="${mx}" step="${stp}" value="${v}">`;
        if (st.sel.kind === 'clip') {
            const c = it, a = c.adj || (c.adj = {});
            el.innerHTML = `<div class="p-head"><h3>${c.type === 'video' ? 'Video clip' : 'Photo'}</h3><p class="dim small">${S.fmtTime(clipDur(c))}</p></div>
                ${c.type === 'video' ? `${sl('speed', 'Speed', .25, 4, .25, c.speed || 1, '×')}${sl('volume', 'Volume', 0, 2, .05, c.volume ?? 1)}<label class="check"><input type="checkbox" data-c="muted" ${c.muted ? 'checked' : ''}> Mute this clip</label>` : `${sl('dur', 'Duration (s)', .5, 30, .5, c.dur)}<label class="check"><input type="checkbox" data-c="kenburns" ${c.kenburns ? 'checked' : ''}> Slow zoom (Ken Burns)</label>`}
                <label class="lbl">Fit</label><div class="seg wide" data-seg="fit"><button data-val="cover" class="${c.fit !== 'contain' ? 'on' : ''}">Fill</button><button data-val="contain" class="${c.fit === 'contain' ? 'on' : ''}">Fit</button></div>
                ${sl('zoom', 'Zoom', 1, 3, .05, c.zoom || 1, '×')}
                <label class="lbl">Transition in</label><select class="inp" data-s="transIn">${TRANS.map(([k, l]) => `<option value="${k}" ${c.transIn === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
                <label class="lbl">Filter</label><select class="inp" data-s="filter">${FILTERS.map(([k, l]) => `<option value="${k}" ${c.filter === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
                ${sl('a.brightness', 'Brightness', -100, 100, 1, a.brightness || 0)}${sl('a.contrast', 'Contrast', -100, 100, 1, a.contrast || 0)}${sl('a.saturation', 'Saturation', -100, 100, 1, a.saturation || 0)}${sl('a.blur', 'Blur', 0, 100, 1, a.blur || 0)}
                ${sl('fadeOut', 'Fade to black at end (s)', 0, 3, .1, c.fadeOut || 0)}
                <div class="row gap"><button class="btn sm" data-x="left">${S.I('arrow-left')}</button><button class="btn sm" data-x="right">${S.I('arrow-right')}</button><button class="btn sm wide" data-x="frame">${S.I('camera')} Save frame</button></div>`;
        } else if (st.sel.kind === 'text') {
            const x = it;
            el.innerHTML = `<div class="p-head"><h3>Text</h3></div>
                <textarea class="inp" data-t="text" rows="3">${S.esc(x.text)}</textarea>
                <label class="lbl">Font</label><select class="inp" data-s="font">${S.FONTS.map(([f]) => `<option ${x.font === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
                ${sl('size', 'Size', .02, .25, .005, x.size)}
                <div class="row gap"><label class="lbl">Colour</label><input type="color" data-col="color" value="${x.color || '#ffffff'}"><label class="lbl">Box</label><input type="color" data-col="bg" value="${/^#/.test(x.bg) ? x.bg : '#000000'}"><label class="check"><input type="checkbox" data-c="hasbg" ${x.bg ? 'checked' : ''}> Box</label></div>
                <label class="check"><input type="checkbox" data-c="bold" ${(x.weight || 700) >= 700 ? 'checked' : ''}> Bold</label>
                <label class="lbl">Position</label><div class="seg wide" data-seg="pos">${[['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom'], ['lower', 'Lower third']].map(([k, l]) => `<button data-val="${k}" class="${x.pos === k ? 'on' : ''}">${l}</button>`).join('')}</div>
                <label class="lbl">Animation</label><select class="inp" data-s="anim">${TANIM.map(([k, l]) => `<option value="${k}" ${x.anim === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
                ${sl('start', 'Starts at (s)', 0, Math.max(1, Math.ceil(total())), .1, +x.start.toFixed(1))}${sl('dur', 'Duration (s)', .3, 30, .1, +x.dur.toFixed(1))}`;
            S.loadFont(x.font);
        } else {
            const x = it;
            el.innerHTML = `<div class="p-head"><h3>Audio</h3><p class="dim small">${S.esc(x.name || '')}</p></div>
                ${sl('volume', 'Volume', 0, 2, .05, x.volume ?? .8)}${sl('fadeIn', 'Fade in (s)', 0, 5, .1, x.fadeIn || 0)}${sl('fadeOut', 'Fade out (s)', 0, 8, .1, x.fadeOut || 0)}
                ${sl('start', 'Starts at (s)', 0, Math.max(1, Math.ceil(total())), .1, +x.start.toFixed(1))}
                <button class="btn sm wide" data-x="fitaudio">Trim to video length</button>
                <label class="check"><input type="checkbox" data-c="muteclips"> Mute the video clips’ own sound</label>`;
        }
        el.oninput = e => {
            const k = e.target.dataset.k, x = selItem(); if (!x) return;
            if (k) {
                const v = +e.target.value;
                if (k.startsWith('a.')) x.adj[k.slice(2)] = v; else x[k] = v;
                const o = S.$(`[data-o="${k}"]`, el); if (o) o.textContent = v + (k === 'speed' || k === 'zoom' ? '×' : '');
                if (k === 'speed') { /* keep source range; duration changes */ }
                changed({ noInspector: true, noTimeline: !['speed', 'dur', 'start'].includes(k) });
                return;
            }
            if (e.target.dataset.t) { x.text = e.target.value; changed({ noInspector: true }); }
            if (e.target.dataset.col) { if (e.target.dataset.col === 'bg') { x.bg = e.target.value; S.$('[data-c="hasbg"]', el).checked = true; } else x.color = e.target.value; changed({ noInspector: true, noTimeline: true }); }
        };
        el.onchange = async e => {
            const x = selItem(); if (!x) return;
            const s = e.target.dataset.s, c = e.target.dataset.c;
            if (s) { x[s] = e.target.value; if (s === 'font') await S.loadFont(x.font); changed({ noInspector: true }); }
            if (c === 'muted' || c === 'kenburns') { x[c] = e.target.checked; changed({ noInspector: true }); }
            if (c === 'hasbg') { x.bg = e.target.checked ? (S.$('[data-col="bg"]', el).value) : ''; changed({ noInspector: true }); }
            if (c === 'bold') { x.weight = e.target.checked ? 800 : 400; changed({ noInspector: true }); }
            if (c === 'muteclips') { P.clips.forEach(cl => cl.muted = e.target.checked); changed({ noInspector: true }); }
        };
        el.onclick = e => {
            const x = selItem(); if (!x) return;
            const sg = e.target.closest('[data-seg] [data-val]');
            if (sg) { x[sg.closest('[data-seg]').dataset.seg] = sg.dataset.val; changed(); return; }
            const b = e.target.closest('[data-x]'); if (!b) return;
            if (b.dataset.x === 'left' || b.dataset.x === 'right') { const i = P.clips.indexOf(x), j = i + (b.dataset.x === 'left' ? -1 : 1); if (j < 0 || j >= P.clips.length) return; P.clips.splice(i, 1); P.clips.splice(j, 0, x); changed(); }
            if (b.dataset.x === 'frame') { draw(); S.$('#v-out').toBlob(bl => S.download(bl, 'frame.png')); }
            if (b.dataset.x === 'fitaudio') { x.out = Math.min(x.srcDur || x.out, x.in + Math.max(.5, mainLen() - x.start)); changed(); }
        };
    }

    // ── Export ──────────────────────────────────────────────────
    async function exportVideo() {
        if (!P.clips.length && !P.texts.length) return S.toast('Add some clips first.');
        if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return S.toast('This browser can’t record video. Try Chrome, Edge or Firefox.');
        const types = [['video/mp4;codecs=avc1,mp4a.40.2', 'MP4'], ['video/mp4', 'MP4'], ['video/webm;codecs=vp9,opus', 'WebM'], ['video/webm', 'WebM']].filter(([m]) => MediaRecorder.isTypeSupported(m));
        const v = await S.modal({
            title: 'Export video', body: `<label class="lbl">Format</label><select class="inp" id="xf">${types.map(([m, l]) => `<option value="${m}">${l} (${m.split(';')[0]})</option>`).join('')}</select>
                <label class="lbl">Quality</label><select class="inp" id="xq"><option value="1">Full — ${P.w}×${P.h}</option><option value=".66">Medium — ${Math.round(P.w * .66)}×${Math.round(P.h * .66)}</option><option value=".5">Small — ${Math.round(P.w / 2)}×${Math.round(P.h / 2)}</option></select>
                <label class="lbl">Frame rate</label><select class="inp" id="xr"><option>30</option><option>24</option><option>60</option></select>
                <p class="dim small">Export plays your video through once in real time (${S.fmtTime(total())}). Keep this tab open and visible.</p>`,
            actions: [{ label: 'Cancel' }, { label: 'Export', primary: true, value: b => ({ mime: S.$('#xf', b).value, q: +S.$('#xq', b).value, fps: +S.$('#xr', b).value }) }]
        });
        if (!v) return;
        ensureAudio(); if (actx && actx.state === 'suspended') await actx.resume();
        // Route every element through the graph so its sound is recorded.
        media.forEach(m => { if (m.kind === 'video') gainFor(m.el); });
        audioEls.forEach(a => gainFor(a));
        const rec = document.createElement('canvas');
        rec.width = Math.round(P.w * v.q / 2) * 2; rec.height = Math.round(P.h * v.q / 2) * 2;
        const rctx = rec.getContext('2d');
        const stream = rec.captureStream(v.fps);
        if (recDest) recDest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
        const mr = new MediaRecorder(stream, { mimeType: v.mime, videoBitsPerSecond: Math.round(10e6 * v.q * v.q * (v.fps / 30)), audioBitsPerSecond: 192000 });
        const chunks = []; mr.ondataavailable = e => e.data.size && chunks.push(e.data);
        const busy = S.busy('Exporting video…');
        let cancelled = false; busy.cancellable(() => { cancelled = true; st.done && st.done(); });
        if (monitor) monitor.gain.value = .0001; // quiet while recording
        pause(); st.t = 0; st.prevFrame = null; st.prevClip = null; syncMedia(true);
        await S.sleep(400);
        st.exporting = true;
        const off = document.createElement('canvas'); off.width = P.w; off.height = P.h;
        const tick = setInterval(() => busy.set(st.t / total(), `${S.fmtTime(st.t)} / ${S.fmtTime(total())}`), 200);
        const copy = () => { if (!st.exporting) return; draw(off); rctx.drawImage(off, 0, 0, rec.width, rec.height); requestAnimationFrame(copy); };
        mr.start(500);
        play(); copy();
        await new Promise(res => { st.done = res; });
        st.done = null; st.exporting = false;
        clearInterval(tick);
        pause();
        await new Promise(r => { mr.onstop = r; mr.stop(); });
        if (monitor) monitor.gain.value = 1;
        busy.done();
        if (cancelled) return S.toast('Export cancelled');
        const blob = new Blob(chunks, { type: v.mime.split(';')[0] });
        S.download(blob, S.safeName(P.title || 'video') + (/mp4/.test(v.mime) ? '.mp4' : '.webm'));
        S.toast('Video exported');
    }

    // New project from files (used by home + "open in video editor").
    V.create = async (files = [], opts = {}) => {
        const p = { id: S.uid(), kind: 'video', title: opts.title || 'Untitled video', w: opts.w || 1920, h: opts.h || 1080, clips: [], texts: [], audio: [], bg: '#000000', updatedAt: Date.now() };
        if (files.length) {
            const added = await V.addFiles(files);
            added.forEach((a, i) => {
                if (a.kind === 'audio') p.audio.push({ id: S.uid(), assetId: a.id, name: a.name, start: 0, in: 0, out: a.dur, srcDur: a.dur, volume: .8, fadeIn: 0, fadeOut: 1.5 });
                else p.clips.push({ id: S.uid(), assetId: a.id, type: a.kind === 'video' ? 'video' : 'image', in: 0, out: a.kind === 'video' ? a.dur : 0, dur: (opts.durs && opts.durs[i]) || 4, speed: 1, volume: 1, muted: false, filter: 'none', adj: {}, fit: 'cover', transIn: i && opts.durs ? 'fade' : 'none', kenburns: a.kind === 'image' && !opts.durs });
            });
            const firstVid = added.find(a => a.kind === 'video');
            if (!opts.w && firstVid && firstVid.w) { const r = firstVid.w / firstVid.h, best = RATIOS.slice().sort((a, b) => Math.abs(a[1] / a[2] - r) - Math.abs(b[1] / b[2] - r))[0]; p.w = best[1]; p.h = best[2]; }
            if (opts.w && opts.h) { const k = Math.min(1, 1920 / Math.max(opts.w, opts.h)); p.w = Math.round(opts.w * k / 2) * 2; p.h = Math.round(opts.h * k / 2) * 2; }
        }
        await S.db.put('designs', p);
        return p;
    };
})();
