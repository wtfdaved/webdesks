// ═══════════════════════════════════════════════════════════════
// WebDesks Cut — engine: project model, media library (IndexedDB),
// compositor (Canvas 2D + a small WebGL post-processor), audio mixer
// (Web Audio) and the playback clock. The UI lives in app.js.
//
// Time is in seconds. A clip sits on the timeline at [start, start+dur) and
// shows its source from `in`, at `speed` (optionally shaped by a speed
// curve). Visual tracks are drawn bottom to top; effect and adjustment clips
// act on everything drawn below them.
// ═══════════════════════════════════════════════════════════════
(() => {
    const K = window.K;
    const E = window.CutEngine = {};

    // ── Vocabulary ─────────────────────────────────────────────
    E.RATIOS = [['16:9', 1920, 1080], ['9:16', 1080, 1920], ['1:1', 1080, 1080], ['4:5', 1080, 1350], ['4:3', 1440, 1080], ['3:4', 1080, 1440], ['21:9', 2520, 1080], ['2.35:1', 2538, 1080]];
    E.FILTERS = {
        none: { n: 'None' },
        vivid: { n: 'Vivid', s: 1.4, c: 1.1 },
        warm: { n: 'Warm', sepia: .22, s: 1.15, temp: 30 },
        cool: { n: 'Cool', s: 1.05, temp: -35 },
        cinema: { n: 'Cinematic', c: 1.18, s: 1.08, b: .95, ov: ['#008c8c', 'soft-light', .22] },
        teal: { n: 'Teal & Orange', c: 1.15, s: 1.2, ov: ['#ff7b00', 'soft-light', .18] },
        film: { n: 'Film', c: 1.06, s: .88, sepia: .16, grain: 18 },
        vintage: { n: 'Vintage', sepia: .45, c: .9, b: 1.05, vig: 35 },
        fade: { n: 'Faded', c: .82, b: 1.1, s: .78 },
        mono: { n: 'Mono', gray: 1 },
        noir: { n: 'Noir', gray: 1, c: 1.45, vig: 45 },
        dreamy: { n: 'Dreamy', b: 1.1, s: 1.2, blur: .6, ov: ['#ffb6e1', 'screen', .12] },
        sunset: { n: 'Sunset', s: 1.25, ov: ['#ff5e3a', 'soft-light', .3] },
        moody: { n: 'Moody', b: .85, c: 1.2, s: .7, ov: ['#1b2a49', 'soft-light', .35] },
        pastel: { n: 'Pastel', b: 1.12, c: .85, s: .85, ov: ['#ffd6f0', 'soft-light', .2] },
        cyber: { n: 'Cyber', h: 40, s: 1.6, c: 1.15, ov: ['#7a00ff', 'soft-light', .2] },
        retro: { n: 'Retro 80s', s: 1.3, sepia: .25, h: -10, grain: 25 },
        forest: { n: 'Forest', h: 15, s: 1.15, ov: ['#2e7d32', 'soft-light', .2] },
        golden: { n: 'Golden hour', b: 1.05, s: 1.2, temp: 45, ov: ['#ffb347', 'soft-light', .2] },
        bleach: { n: 'Bleach', s: .5, c: 1.3, b: 1.05 }
    };
    E.TRANSITIONS = { none: 'None', fade: 'Cross dissolve', black: 'Dip to black', white: 'Flash white', wipeL: 'Wipe left', wipeR: 'Wipe right', wipeU: 'Wipe up', slideL: 'Slide left', slideR: 'Slide right', pushU: 'Push up', zoomIn: 'Zoom in', zoomOut: 'Zoom out', spin: 'Spin', blur: 'Blur', circle: 'Circle open', glitch: 'Glitch', pixel: 'Pixelate' };
    E.ANIMS_IN = { none: 'None', fade: 'Fade in', up: 'Slide up', down: 'Slide down', left: 'Slide in left', right: 'Slide in right', zoom: 'Zoom in', pop: 'Pop', spin: 'Spin in', blur: 'Blur in', drop: 'Drop & bounce', wipe: 'Wipe', type: 'Typewriter (text)' };
    E.ANIMS_OUT = { none: 'None', fade: 'Fade out', up: 'Slide up', down: 'Slide down', left: 'Slide out left', right: 'Slide out right', zoom: 'Zoom out', shrink: 'Shrink', spin: 'Spin out', blur: 'Blur out', wipe: 'Wipe' };
    E.ANIMS_LOOP = { none: 'None', pulse: 'Pulse', float: 'Float', wobble: 'Wobble', shake: 'Shake', spin: 'Spin', kenburns: 'Ken Burns' };
    E.EFFECTS = { shake: 'Camera shake', zoompulse: 'Zoom pulse', rgb: 'RGB split', glitch: 'Glitch', vhs: 'VHS', grain: 'Film grain', oldfilm: 'Old film', flash: 'Flash', strobe: 'Strobe', blur: 'Blur', bw: 'Black & white', invert: 'Invert', pixelate: 'Pixelate', mirror: 'Mirror', wave: 'Wave', letterbox: 'Cinema bars', vignette: 'Vignette', posterize: 'Posterize', rainbow: 'Rainbow tint', heartbeat: 'Heartbeat' };
    E.BLENDS = { 'source-over': 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'Color dodge', 'color-burn': 'Color burn', 'hard-light': 'Hard light', 'soft-light': 'Soft light', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity', lighter: 'Add' };
    E.MASKS = { none: 'None', circle: 'Circle', rect: 'Rectangle', heart: 'Heart', star: 'Star', linear: 'Split', mirror: 'Band' };
    E.VOICE = { none: 'Original', radio: 'Radio', phone: 'Telephone', echo: 'Echo', hall: 'Big hall', robot: 'Robot', underwater: 'Underwater', megaphone: 'Megaphone', clean: 'Reduce noise' };
    E.SPEED_CURVES = { none: 'Constant', montage: 'Montage', hero: 'Hero time', bullet: 'Bullet', jump: 'Jump cut', flashin: 'Flash in', flashout: 'Flash out' };
    const CURVES = {
        montage: [1.6, 1.6, .5, .5, 1.6, 1.6], hero: [1.4, 1.4, .25, .25, 1.4, 1.4], bullet: [1.8, .3, .3, .3, .3, 1.8],
        jump: [.6, 2.5, .6, 2.5, .6, 2.5], flashin: [3, 2.2, 1.2, 1, 1, 1], flashout: [1, 1, 1, 1.2, 2.2, 3]
    };
    E.FONTS = ['Inter', 'Montserrat', 'Poppins', 'Bebas Neue', 'Anton', 'Oswald', 'Playfair Display', 'Lobster', 'Pacifico', 'Permanent Marker', 'Bangers', 'Righteous', 'Dancing Script', 'Caveat', 'Roboto Mono', 'Archivo Black', 'Abril Fatface', 'Press Start 2P'];
    E.TEXT_STYLES = {
        plain: { n: 'Plain', color: '#ffffff' },
        bold: { n: 'Bold outline', color: '#ffffff', stroke: '#000000', strokeW: 8, bold: true },
        yellow: { n: 'Subtitle', color: '#ffe14d', stroke: '#000000', strokeW: 6, bold: true },
        shadow: { n: 'Shadow', color: '#ffffff', shadow: true },
        box: { n: 'Box', color: '#111111', bg: '#ffffff' },
        boxdark: { n: 'Dark box', color: '#ffffff', bg: 'rgba(0,0,0,0.6)' },
        neon: { n: 'Neon', color: '#ffffff', glow: '#ff2bd6' },
        neonblue: { n: 'Neon blue', color: '#e8fbff', glow: '#17c3ff' },
        highlight: { n: 'Highlight', color: '#111111', bg: '#ffe14d' },
        retro: { n: 'Retro', color: '#ffcf33', stroke: '#e5307a', strokeW: 6, shadow: true, font: 'Righteous' },
        comic: { n: 'Comic', color: '#ffffff', stroke: '#111111', strokeW: 10, font: 'Bangers' },
        elegant: { n: 'Elegant', color: '#fff7e8', font: 'Playfair Display', italic: true },
        hand: { n: 'Handwritten', color: '#ffffff', font: 'Permanent Marker' },
        karaoke: { n: 'Karaoke', color: '#ffffff', stroke: '#000000', strokeW: 6, bold: true, hl: '#ffe14d' }
    };
    E.STICKERS = ['🔥', '😂', '😍', '🥹', '😎', '🤯', '👀', '💯', '✨', '⭐', '🎉', '❤️', '💔', '👍', '👏', '🙌', '💪', '🚀', '🌈', '☀️', '🌙', '⚡', '💥', '💫', '🎵', '🎬', '📸', '🍕', '☕', '🏆', '✅', '❌', '⚠️', '➡️', '⬇️', '👇', '👉', '🤔', '😭', '🥳', '😴', '🤫', '🙈', '💀', '👻', '🐶', '🐱', '🦄', '🌸', '🍀'];

    // ── Model helpers ──────────────────────────────────────────
    E.newProject = (title, ratio = '16:9') => {
        const r = E.RATIOS.find(x => x[0] === ratio) || E.RATIOS[0];
        const main = { id: K.uid(), kind: 'video', name: 'Main', main: true };
        return {
            v: 1, id: K.uid(), title: title || 'Untitled video', ratio: r[0], w: r[1], h: r[2], fps: 30,
            bg: { type: 'color', color: '#000000' },
            tracks: [{ id: K.uid(), kind: 'text', name: 'Text' }, { id: K.uid(), kind: 'video', name: 'Overlay' }, main, { id: K.uid(), kind: 'audio', name: 'Audio' }],
            clips: [], markers: [], createdAt: Date.now(), updatedAt: Date.now()
        };
    };
    E.defaults = kind => ({
        id: K.uid(), kind, start: 0, dur: 5, in: 0, speed: 1, curve: 'none', volume: 1, muted: false, fadeIn: 0, fadeOut: 0, voice: 'none',
        x: .5, y: .5, scale: 1, rot: 0, opacity: 1, flipH: false, flipV: false, fit: 'fit', blend: 'source-over',
        crop: { l: 0, t: 0, r: 0, b: 0 }, kf: {}, filter: 'none', filterAmt: 1,
        adj: { bright: 0, contrast: 0, sat: 0, hue: 0, temp: 0, tint: 0, blur: 0, vig: 0, grain: 0, sharpen: 0 },
        chroma: { on: false, color: '#00ff00', sim: .38, smooth: .08 },
        mask: { shape: 'none', size: .6, feather: 0, invert: false, rot: 0 },
        animIn: 'none', animInDur: .5, animOut: 'none', animOutDur: .5, animLoop: 'none',
        trans: { type: 'none', dur: .6 }
    });
    E.textDefaults = () => ({ content: 'Your text', font: 'Inter', size: 96, color: '#ffffff', bold: true, italic: false, underline: false, align: 'center', stroke: '', strokeW: 0, shadow: false, glow: '', bg: '', spacing: 0, lineH: 1.15, width: .84, style: 'plain', hl: '' });
    E.trackOf = (p, c) => p.tracks.find(t => t.id === c.track);
    E.duration = p => Math.max(0, ...p.clips.map(c => c.start + c.dur));
    E.clone = o => JSON.parse(JSON.stringify(o));

    // Speed curve: speed multiplier at clip progress 0..1
    E.speedAt = (c, p) => {
        const pts = CURVES[c.curve];
        if (!pts) return c.speed;
        const x = K.clamp(p, 0, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x)), f = x - i;
        const e = f * f * (3 - 2 * f);
        return c.speed * (pts[i] + (pts[i + 1] - pts[i]) * e);
    };
    // Source seconds at timeline time t
    E.srcTime = (c, t) => {
        const local = K.clamp(t - c.start, 0, c.dur);
        if (!CURVES[c.curve]) return c.in + local * c.speed;
        const n = 48, dt = local / n; let s = 0;
        for (let i = 0; i < n; i++) s += E.speedAt(c, ((i + .5) * dt) / c.dur) * dt;
        return c.in + s;
    };
    // Timeline length that covers `span` seconds of source with this clip's speed/curve
    E.durFor = (c, span) => {
        if (!CURVES[c.curve]) return span / c.speed;
        const pts = CURVES[c.curve]; let avg = 0; const n = 60;
        for (let i = 0; i < n; i++) avg += E.speedAt(Object.assign({}, c, { speed: 1 }), (i + .5) / n);
        return span / (c.speed * avg / n);
    };
    E.span = c => E.srcTime(c, c.start + c.dur) - c.in;

    // Keyframes: c.kf[prop] = [{t (clip-local s), v, e:'linear'|'ease'}] sorted
    const EASE = { linear: x => x, ease: x => x * x * (3 - 2 * x), in: x => x * x, out: x => 1 - (1 - x) * (1 - x), hold: x => 0 };
    E.EASES = { linear: 'Linear', ease: 'Smooth', in: 'Ease in', out: 'Ease out', hold: 'Hold' };
    E.val = (c, prop, local) => {
        const ks = c.kf && c.kf[prop];
        if (!ks || !ks.length) return c[prop];
        if (local <= ks[0].t) return ks[0].v;
        const last = ks[ks.length - 1];
        if (local >= last.t) return last.v;
        for (let i = 0; i < ks.length - 1; i++) {
            const a = ks[i], b = ks[i + 1];
            if (local >= a.t && local <= b.t) { const f = (EASE[a.e] || EASE.ease)((local - a.t) / Math.max(1e-6, b.t - a.t)); return a.v + (b.v - a.v) * f; }
        }
        return c[prop];
    };
    E.KF_PROPS = ['x', 'y', 'scale', 'rot', 'opacity', 'volume'];

    // ── Media library (IndexedDB) ──────────────────────────────
    let db = null;
    const tx = (store, mode, fn) => new Promise((res, rej) => {
        const t = db.transaction(store, mode); let out; const r = fn(t.objectStore(store));
        if (r) r.onsuccess = () => { out = r.result; };
        t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
    E.openDb = uid => new Promise((res, rej) => {
        const r = indexedDB.open('wdcut-' + uid, 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('projects', { keyPath: 'id' }); d.createObjectStore('media', { keyPath: 'id' }); d.createObjectStore('blobs'); };
        r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => rej(r.error);
    });
    E.projects = () => tx('projects', 'readonly', s => s.getAll());
    E.getProject = id => tx('projects', 'readonly', s => s.get(id));
    E.putProject = p => tx('projects', 'readwrite', s => s.put(p));
    E.delProject = id => tx('projects', 'readwrite', s => s.delete(id));
    E.allMedia = () => tx('media', 'readonly', s => s.getAll());
    E.getMedia = id => tx('media', 'readonly', s => s.get(id));
    E.putMedia = m => tx('media', 'readwrite', s => s.put(m));
    E.delMedia = async id => { await tx('media', 'readwrite', s => s.delete(id)); await tx('blobs', 'readwrite', s => s.delete(id)); urls.delete(id); };
    const urls = new Map(); // mediaId → objectURL
    E.mediaURL = async id => {
        if (urls.has(id)) return urls.get(id);
        const b = await tx('blobs', 'readonly', s => s.get(id));
        if (!b) return null;
        const u = URL.createObjectURL(b); urls.set(id, u); return u;
    };
    E.mediaBlob = id => tx('blobs', 'readonly', s => s.get(id));
    E.media = new Map(); // id → media record (loaded)
    E.loadMedia = async () => { (await E.allMedia()).forEach(m => E.media.set(m.id, m)); };

    // Import a File → media record (with thumbnails, filmstrip, waveform, beats)
    E.importFile = async (file, onStep) => {
        const type = file.type.startsWith('video') ? 'video' : file.type.startsWith('audio') ? 'audio' : file.type.startsWith('image') ? 'image' : null;
        if (!type) throw new Error('Unsupported file: ' + file.name);
        const id = K.uid();
        await tx('blobs', 'readwrite', s => s.put(file, id));
        const url = URL.createObjectURL(file); urls.set(id, url);
        const m = { id, name: file.name, type, mime: file.type, size: file.size, duration: 0, w: 0, h: 0, thumb: '', frames: [], peaks: null, beats: null, hasAudio: type !== 'image', added: Date.now() };
        if (type === 'image') {
            const img = await loadImg(url);
            m.w = img.naturalWidth; m.h = img.naturalHeight; m.duration = 5;
            m.thumb = snap(img, m.w, m.h, 160);
        } else if (type === 'video') {
            const v = document.createElement('video');
            v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = url;
            await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('This browser can’t play ' + file.name)); });
            m.duration = isFinite(v.duration) ? v.duration : 0; m.w = v.videoWidth; m.h = v.videoHeight;
            if (!m.duration) { v.currentTime = 1e7; await new Promise(r => { v.ondurationchange = r; setTimeout(r, 1500); }); m.duration = isFinite(v.duration) ? v.duration : 10; v.currentTime = 0; }
            const n = 8;
            for (let i = 0; i < n; i++) {
                onStep && onStep(`Reading frames ${i + 1}/${n}`);
                await seek(v, Math.min(m.duration - .05, (i + .5) * m.duration / n));
                m.frames.push(snap(v, m.w, m.h, 90));
            }
            m.thumb = m.frames[1] || m.frames[0];
            v.removeAttribute('src'); v.load();
        } else {
            const a = document.createElement('audio'); a.preload = 'metadata'; a.src = url;
            await new Promise((res, rej) => { a.onloadedmetadata = res; a.onerror = () => rej(new Error('This browser can’t play ' + file.name)); });
            m.duration = isFinite(a.duration) ? a.duration : 0;
        }
        if (type !== 'image' && file.size < 300e6) {
            onStep && onStep('Drawing waveform');
            try { Object.assign(m, await analyse(file)); } catch (e) { if (type === 'video') m.hasAudio = false; }
        }
        await E.putMedia(m); E.media.set(id, m);
        return m;
    };
    const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    E.loadImg = loadImg;
    const seek = (v, t) => new Promise(res => { const done = () => { v.removeEventListener('seeked', done); res(); }; v.addEventListener('seeked', done); v.currentTime = t; setTimeout(done, 2500); });
    function snap(src, w, h, H) {
        const c = document.createElement('canvas'); c.height = H; c.width = Math.max(1, Math.round(H * (w / h || 1.6)));
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', .7);
    }
    // Waveform peaks + beat times from the decoded audio
    async function analyse(file) {
        const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 44100, 44100);
        const buf = await ac.decodeAudioData(await file.arrayBuffer());
        const ch = buf.getChannelData(0), ch2 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
        const N = Math.min(4000, Math.max(200, Math.round(buf.duration * 40)));
        const step = Math.floor(ch.length / N), peaks = new Array(N);
        let max = 0;
        for (let i = 0; i < N; i++) { let p = 0; for (let j = i * step, e = j + step; j < e; j += 4) { const v = Math.abs(ch[j] + (ch2 ? ch2[j] : 0)); if (v > p) p = v; } peaks[i] = p; if (p > max) max = p; }
        const norm = peaks.map(p => +(p / (max || 1)).toFixed(3));
        // Onset detection: energy jumps above the local average.
        const win = 1024, sr = buf.sampleRate, energies = [];
        for (let i = 0; i + win < ch.length; i += win) { let s = 0; for (let j = i; j < i + win; j += 2) s += ch[j] * ch[j]; energies.push(s); }
        const beats = []; const span = Math.round(sr / win); let lastB = -1;
        for (let i = 0; i < energies.length; i++) {
            let avg = 0, n = 0;
            for (let j = Math.max(0, i - span); j < Math.min(energies.length, i + span); j++) { avg += energies[j]; n++; }
            avg /= n;
            const t = i * win / sr;
            if (energies[i] > avg * 1.5 && energies[i] > (energies[i - 1] || 0) && t - lastB > .28) { beats.push(+t.toFixed(3)); lastB = t; }
        }
        return { peaks: norm, beats, hasAudio: max > .001 };
    }

    // ── Element pool (one per clip so transitions can show two frames) ──
    const pool = new Map(); // clipId → {el, mediaId, src (node), chain}
    E.pool = pool;
    E.elFor = async c => {
        let p = pool.get(c.id);
        if (p && p.mediaId === c.mediaId) return p;
        const m = E.media.get(c.mediaId);
        if (!m) return null;
        const url = await E.mediaURL(c.mediaId);
        if (!url) return null;
        if (p) dropEl(c.id);
        if (m.type === 'image') { const img = await loadImg(url).catch(() => null); p = { img, mediaId: c.mediaId }; }
        else {
            const el = document.createElement(m.type === 'video' ? 'video' : 'audio');
            el.preload = 'auto'; el.playsInline = true; el.crossOrigin = 'anonymous'; el.src = url;
            el.preservesPitch = true;
            el.addEventListener('seeked', () => E.onFrame && E.onFrame());
            el.addEventListener('loadeddata', () => E.onFrame && E.onFrame());
            p = { el, mediaId: c.mediaId };
        }
        pool.set(c.id, p);
        return p;
    };
    function dropEl(id) {
        const p = pool.get(id); if (!p) return;
        if (p.el) { try { p.el.pause(); } catch (e) { } if (p.src) try { p.src.disconnect(); } catch (e) { } if (p.out) try { p.out.disconnect(); } catch (e) { } p.el.removeAttribute('src'); try { p.el.load(); } catch (e) { } }
        pool.delete(id);
    }
    E.gc = project => { const ids = new Set(project ? project.clips.map(c => c.id) : []); for (const id of Array.from(pool.keys())) if (!ids.has(id)) dropEl(id); };

    // ── Audio ──────────────────────────────────────────────────
    let actx = null, master = null, recDest = null;
    E.audio = () => {
        if (!actx) {
            actx = new (window.AudioContext || window.webkitAudioContext)();
            master = actx.createGain(); master.connect(actx.destination);
            E.analyser = actx.createAnalyser(); E.analyser.fftSize = 256; master.connect(E.analyser);
        }
        if (actx.state === 'suspended') actx.resume();
        return actx;
    };
    E.masterVolume = v => { E.audio(); master.gain.value = v; };
    function impulse(sec, decay) {
        const len = actx.sampleRate * sec, b = actx.createBuffer(2, len, actx.sampleRate);
        for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
        return b;
    }
    function voiceChain(kind) {
        const a = actx, inp = a.createGain(), out = a.createGain();
        const link = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); };
        const bq = (type, f, q = 1, g = 0) => { const b = a.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; };
        switch (kind) {
            case 'radio': link(inp, bq('highpass', 500), bq('lowpass', 3200), bq('peaking', 1800, 1, 6), out); break;
            case 'phone': link(inp, bq('highpass', 900, 2), bq('lowpass', 2600, 2), out); break;
            case 'underwater': link(inp, bq('lowpass', 500, 4), out); break;
            case 'megaphone': { const ws = a.createWaveShaper(); const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(3 * x); } ws.curve = cv; link(inp, bq('highpass', 700), ws, bq('lowpass', 4000), out); break; }
            case 'echo': { const d = a.createDelay(1); d.delayTime.value = .28; const fb = a.createGain(); fb.gain.value = .38; inp.connect(out); inp.connect(d); d.connect(fb); fb.connect(d); d.connect(out); break; }
            case 'hall': { const cv = a.createConvolver(); cv.buffer = impulse(2.6, 2.4); const wet = a.createGain(); wet.gain.value = .55; inp.connect(out); inp.connect(cv); cv.connect(wet); wet.connect(out); break; }
            case 'robot': { const osc = a.createOscillator(); osc.frequency.value = 55; const ring = a.createGain(); ring.gain.value = 0; osc.connect(ring.gain); osc.start(); link(inp, ring, out); break; }
            case 'clean': { const comp = a.createDynamicsCompressor(); comp.threshold.value = -40; comp.knee.value = 30; comp.ratio.value = 3; link(inp, bq('highpass', 90), bq('lowpass', 9000), bq('notch', 60, 10), comp, out); break; }
            default: inp.connect(out);
        }
        return { inp, out };
    }
    // Route an element through its clip's gain/voice chain (once per voice change)
    function route(c, p) {
        if (!p.el) return;
        E.audio();
        if (!p.src) { try { p.src = actx.createMediaElementSource(p.el); } catch (e) { return; } }
        if (p.voice !== c.voice) {
            try { p.src.disconnect(); } catch (e) { }
            if (p.out) try { p.out.disconnect(); } catch (e) { }
            const ch = voiceChain(c.voice);
            p.gain = actx.createGain();
            p.src.connect(ch.inp); ch.out.connect(p.gain); p.gain.connect(master);
            p.out = p.gain; p.voice = c.voice;
        }
    }
    function clipGain(project, c, t) {
        const tr = E.trackOf(project, c);
        if (c.muted || (tr && tr.muted)) return 0;
        const local = t - c.start;
        let g = E.val(c, 'volume', local);
        if (c.fadeIn > 0 && local < c.fadeIn) g *= local / c.fadeIn;
        if (c.fadeOut > 0 && local > c.dur - c.fadeOut) g *= Math.max(0, (c.dur - local) / c.fadeOut);
        return K.clamp(g, 0, 4);
    }

    // ── Playback sync ──────────────────────────────────────────
    // Bring every media element in line with timeline time t.
    E.sync = (project, t, playing) => {
        const fps = project.fps || 30;
        for (const c of project.clips) {
            if (c.kind !== 'video' && c.kind !== 'audio') continue;
            const p = pool.get(c.id);
            if (!p || !p.el) { E.elFor(c); continue; }
            const el = p.el, m = E.media.get(c.mediaId);
            if (!m) continue;
            const tr = E.trackOf(project, c);
            const active = t >= c.start && t < c.start + c.dur && !(tr && tr.hidden && c.kind === 'video' && false);
            const src = K.clamp(E.srcTime(c, t), 0, Math.max(0, (m.duration || 0) - .03));
            if (playing && active) {
                route(c, p);
                if (p.gain) p.gain.gain.value = clipGain(project, c, t);
                const rate = K.clamp(E.speedAt(c, (t - c.start) / c.dur), .0625, 16);
                if (Math.abs(el.playbackRate - rate) > .01) el.playbackRate = rate;
                const keep = c.pitch !== false; if (el.preservesPitch !== keep) el.preservesPitch = keep;
                if (el.paused) { el.currentTime = src; el.play().catch(() => { }); }
                else if (Math.abs(el.currentTime - src) > .25 + rate * .05) el.currentTime = src;
            } else {
                if (!el.paused) el.pause();
                // Near the playhead (or showing the last frame for a transition): park on the exact frame.
                const soon = t >= c.start - 1.5 && t < c.start + c.dur + 1.5;
                if (soon && el.readyState >= 1) {
                    const want = t < c.start ? c.in : src;
                    if (Math.abs(el.currentTime - want) > .5 / fps && !el.seeking) el.currentTime = want;
                }
            }
        }
    };
    E.pauseAll = () => { for (const p of pool.values()) if (p.el && !p.el.paused) p.el.pause(); };

    // ── WebGL post-processing ──────────────────────────────────
    const GL = {};
    const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
    const FS = {
        chroma: 'uniform vec3 key;uniform float sim,smooth;void main(){vec4 c=texture2D(t,uv);float Y1=.299*key.r+.587*key.g+.114*key.b,Cr1=key.r-Y1,Cb1=key.b-Y1;float Y2=.299*c.r+.587*c.g+.114*c.b,Cr2=c.r-Y2,Cb2=c.b-Y2;float d=distance(vec2(Cr2,Cb2),vec2(Cr1,Cb1));float a=smoothstep(sim,sim+smooth,d);float sp=1.-smoothstep(sim,sim+.2,d);vec3 col=c.rgb;float g=dot(col,vec3(.299,.587,.114));col=mix(col,vec3(g),sp*.6);gl_FragColor=vec4(col*a,c.a*a);}',
        rgb: 'void main(){float o=amt*.012;vec4 c=texture2D(t,uv);float r=texture2D(t,uv+vec2(o,0.)).r;float b=texture2D(t,uv-vec2(o,0.)).b;gl_FragColor=vec4(r,c.g,b,c.a);}',
        glitch: 'float h(float n){return fract(sin(n)*43758.5453);}void main(){float band=floor(uv.y*24.+time*7.);float s=step(.82,h(band+floor(time*13.)))*amt;vec2 u=uv+vec2((h(band)-.5)*.09*s,0.);vec4 c=texture2D(t,u);float r=texture2D(t,u+vec2(.012*s+.004*amt,0.)).r;float b=texture2D(t,u-vec2(.012*s+.004*amt,0.)).b;gl_FragColor=vec4(r,c.g,b,c.a);}',
        vhs: 'float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}void main(){vec2 u=uv;u.x+=sin(u.y*120.+time*10.)*.0012*amt+(h(vec2(floor(u.y*60.),floor(time*20.)))-.5)*.004*amt;vec4 c=texture2D(t,u);float r=texture2D(t,u+vec2(.004*amt,0.)).r;float b=texture2D(t,u-vec2(.004*amt,0.)).b;vec3 col=vec3(r,c.g,b);col*=.9+.1*sin(uv.y*900.);col+=(h(uv*time)-.5)*.08*amt;col=mix(col,col*vec3(1.05,.95,1.1),.5*amt);gl_FragColor=vec4(col,c.a);}',
        grain: 'float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}void main(){vec4 c=texture2D(t,uv);float n=h(uv*vec2(1000.,700.)+fract(time*7.))-.5;gl_FragColor=vec4(c.rgb+n*.22*amt,c.a);}',
        pixelate: 'void main(){float s=max(1.,amt*48.);vec2 px=vec2(s)/res;vec2 u=(floor(uv/px)+.5)*px;gl_FragColor=texture2D(t,u);}',
        mirror: 'void main(){vec2 u=uv;if(u.x>.5)u.x=1.-u.x;gl_FragColor=texture2D(t,u);}',
        wave: 'void main(){vec2 u=uv;u.x+=sin(u.y*18.+time*4.)*.012*amt;u.y+=cos(u.x*14.+time*3.)*.008*amt;gl_FragColor=texture2D(t,u);}',
        posterize: 'void main(){vec4 c=texture2D(t,uv);float n=mix(16.,3.,amt);gl_FragColor=vec4(floor(c.rgb*n)/n,c.a);}',
        sharpen: 'void main(){vec2 d=1./res;vec4 c=texture2D(t,uv);vec4 s=c*5.-texture2D(t,uv+vec2(d.x,0.))-texture2D(t,uv-vec2(d.x,0.))-texture2D(t,uv+vec2(0.,d.y))-texture2D(t,uv-vec2(0.,d.y));gl_FragColor=mix(c,s,amt);}'
    };
    function glInit() {
        if (GL.gl !== undefined) return GL.gl;
        const cv = document.createElement('canvas');
        const gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true }) || null;
        GL.gl = gl; GL.cv = cv; GL.progs = {};
        if (!gl) return null;
        const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        GL.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, GL.tex);
        [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return gl;
    }
    function prog(name) {
        const gl = GL.gl;
        if (GL.progs[name]) return GL.progs[name];
        const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(name, gl.getShaderInfoLog(s)); return s; };
        const p = gl.createProgram();
        gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
        gl.attachShader(p, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 uv;uniform sampler2D t;uniform float amt,time;uniform vec2 res;' + FS[name]));
        gl.linkProgram(p);
        GL.progs[name] = p; return p;
    }
    // Run a shader over a canvas/video/image → the WebGL canvas (valid until the next call)
    E.shade = (name, src, w, h, u = {}) => {
        const gl = glInit(); if (!gl) return null;
        if (GL.cv.width !== w || GL.cv.height !== h) { GL.cv.width = w; GL.cv.height = h; }
        gl.viewport(0, 0, w, h);
        const p = prog(name); gl.useProgram(p);
        gl.bindTexture(gl.TEXTURE_2D, GL.tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); } catch (e) { return null; }
        const loc = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.uniform1f(gl.getUniformLocation(p, 'amt'), u.amt == null ? 1 : u.amt);
        gl.uniform1f(gl.getUniformLocation(p, 'time'), u.time || 0);
        gl.uniform2f(gl.getUniformLocation(p, 'res'), w, h);
        if (u.key) gl.uniform3f(gl.getUniformLocation(p, 'key'), ...u.key);
        if (u.sim != null) gl.uniform1f(gl.getUniformLocation(p, 'sim'), u.sim);
        if (u.smooth != null) gl.uniform1f(gl.getUniformLocation(p, 'smooth'), u.smooth);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return GL.cv;
    };
    const hexRgb = h => { const n = parseInt(String(h).replace('#', '').padEnd(6, '0'), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
    E.hexRgb = hexRgb;

    // ── Compositor ─────────────────────────────────────────────
    const canv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const scratch = {};
    const layer = (name, w, h) => {
        let c = scratch[name];
        if (!c) c = scratch[name] = canv(w, h);
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.clearRect(0, 0, w, h);
        return c;
    };
    let noise = null;
    function noiseTile() {
        if (noise) return noise;
        noise = canv(256, 256); const x = noise.getContext('2d'); const d = x.createImageData(256, 256);
        for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
        x.putImageData(d, 0, 0); return noise;
    }

    // CSS filter string from a filter preset (scaled by amount) + adjustments
    function filterOf(c, px = 1) {
        const f = E.FILTERS[c.filter] || {}, k = c.filterAmt == null ? 1 : c.filterAmt, a = c.adj || {};
        const mix = (v, base) => base + ((v == null ? base : v) - base) * k;
        const parts = [];
        const b = mix(f.b, 1) * (1 + (a.bright || 0) / 100), ct = mix(f.c, 1) * (1 + (a.contrast || 0) / 100), s = mix(f.s, 1) * (1 + (a.sat || 0) / 100);
        if (Math.abs(b - 1) > .001) parts.push(`brightness(${b.toFixed(3)})`);
        if (Math.abs(ct - 1) > .001) parts.push(`contrast(${ct.toFixed(3)})`);
        if (Math.abs(s - 1) > .001) parts.push(`saturate(${Math.max(0, s).toFixed(3)})`);
        const sep = (f.sepia || 0) * k; if (sep) parts.push(`sepia(${sep.toFixed(3)})`);
        const g = (f.gray || 0) * k; if (g) parts.push(`grayscale(${g.toFixed(3)})`);
        const h = (f.h || 0) * k + (a.hue || 0); if (h) parts.push(`hue-rotate(${h.toFixed(1)}deg)`);
        const bl = ((f.blur || 0) * k + (a.blur || 0) / 4) * px; if (bl) parts.push(`blur(${bl.toFixed(2)}px)`);
        return parts.join(' ') || 'none';
    }
    E.filterOf = filterOf;

    // Animation state for a clip at local time → {dx, dy, s, r, a, blur, wipe, type}
    function animState(c, local, W, H) {
        const st = { dx: 0, dy: 0, s: 1, r: 0, a: 1, blur: 0, wipe: 1, chars: 1 };
        const ein = x => 1 - Math.pow(1 - x, 3);
        const inD = Math.min(c.animInDur || .5, c.dur / 2), outD = Math.min(c.animOutDur || .5, c.dur / 2);
        if (c.animIn !== 'none' && local < inD) {
            const p = ein(K.clamp(local / inD, 0, 1)), q = 1 - p;
            switch (c.animIn) {
                case 'fade': st.a *= p; break;
                case 'up': st.dy += q * H * .18; st.a *= p; break;
                case 'down': st.dy -= q * H * .18; st.a *= p; break;
                case 'left': st.dx -= q * W * .5; break;
                case 'right': st.dx += q * W * .5; break;
                case 'zoom': st.s *= .4 + .6 * p; st.a *= p; break;
                case 'pop': { const x = local / inD; st.s *= x < .7 ? (x / .7) * 1.15 : 1.15 - (x - .7) / .3 * .15; break; }
                case 'spin': st.r += q * -180; st.s *= p; break;
                case 'blur': st.blur += q * 30; st.a *= p; break;
                case 'drop': { const x = local / inD; st.dy -= (1 - Math.abs(Math.cos(x * Math.PI * 1.5)) * (1 - x)) * 0 + (1 - ein(x)) * H * .4; break; }
                case 'wipe': st.wipe = p; break;
                case 'type': st.chars = K.clamp(local / inD, 0, 1); break;
            }
        }
        const fromEnd = c.dur - local;
        if (c.animOut !== 'none' && fromEnd < outD) {
            const p = ein(K.clamp(1 - fromEnd / outD, 0, 1));
            switch (c.animOut) {
                case 'fade': st.a *= 1 - p; break;
                case 'up': st.dy -= p * H * .18; st.a *= 1 - p; break;
                case 'down': st.dy += p * H * .18; st.a *= 1 - p; break;
                case 'left': st.dx -= p * W * .5; break;
                case 'right': st.dx += p * W * .5; break;
                case 'zoom': st.s *= 1 + p * .6; st.a *= 1 - p; break;
                case 'shrink': st.s *= 1 - p; break;
                case 'spin': st.r += p * 180; st.s *= 1 - p; break;
                case 'blur': st.blur += p * 30; st.a *= 1 - p; break;
                case 'wipe': st.wipe = 1 - p; break;
            }
        }
        switch (c.animLoop) {
            case 'pulse': st.s *= 1 + Math.sin(local * 5) * .045; break;
            case 'float': st.dy += Math.sin(local * 2.2) * H * .012; break;
            case 'wobble': st.r += Math.sin(local * 6) * 4; break;
            case 'shake': st.dx += (Math.sin(local * 53) + Math.sin(local * 31)) * W * .004; st.dy += Math.cos(local * 47) * H * .004; break;
            case 'spin': st.r += local * 90; break;
            case 'kenburns': st.s *= 1 + (local / c.dur) * .14; st.dx += (local / c.dur - .5) * W * .03; break;
        }
        return st;
    }

    // Natural size of a source, and its fitted size on the canvas
    function srcSize(c, p, m) {
        if (c.kind === 'video') return [p.el.videoWidth || (m && m.w) || 16, p.el.videoHeight || (m && m.h) || 9];
        if (c.kind === 'image') return [p.img.naturalWidth, p.img.naturalHeight];
        return [1, 1];
    }

    // Draw one visual clip (video, image, sticker, shape, text) into ctx (project px space)
    function drawClip(ctx, project, c, t, opt) {
        const W = project.w, H = project.h, local = t - c.start;
        const an = animState(c, local, W, H);
        const x = E.val(c, 'x', local) * W + an.dx, y = E.val(c, 'y', local) * H + an.dy;
        const sc = E.val(c, 'scale', local) * an.s, rot = (E.val(c, 'rot', local) + an.r) * Math.PI / 180;
        const op = K.clamp(E.val(c, 'opacity', local) * an.a, 0, 1);
        if (op <= 0.001 || sc <= 0.0001) return;
        const k0 = ctx.getTransform().a, LW = Math.max(1, Math.round(W * k0)), LH = Math.max(1, Math.round(H * k0));
        const L = layer('clip', LW, LH), lx = L.getContext('2d');
        let fil = filterOf(c, k0);
        if (an.blur > .1) fil = (fil === 'none' ? '' : fil + ' ') + `blur(${(an.blur * k0).toFixed(1)}px)`;
        lx.setTransform(k0, 0, 0, k0, 0, 0);
        lx.translate(x, y); lx.rotate(rot); lx.scale(sc * (c.flipH ? -1 : 1), sc * (c.flipV ? -1 : 1));
        let bw = 0, bh = 0;
        if (c.kind === 'text') {
            [bw, bh] = drawText(lx, c, local, an, fil, W);
        } else if (c.kind === 'sticker') {
            const s = c.size || 260; lx.filter = fil; lx.font = `${s}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; lx.textAlign = 'center'; lx.textBaseline = 'middle'; lx.fillText(c.emoji || '⭐', 0, s * .05); bw = bh = s;
        } else if (c.kind === 'shape') {
            bw = c.sw || 400; bh = c.sh || 400; lx.filter = fil; lx.fillStyle = c.fill || '#5b7bff';
            shapePath(lx, c.shape || 'rect', bw, bh, c.radius || 0); lx.fill();
            if (c.strokeW) { lx.lineWidth = c.strokeW; lx.strokeStyle = c.strokeC || '#fff'; lx.stroke(); }
        } else {
            const p = E.pool.get(c.id), m = E.media.get(c.mediaId);
            if (!p || (!p.el && !p.img) || (p.el && p.el.readyState < 2)) {
                if (!m || opt.placeholders) { lx.fillStyle = '#26211d'; lx.fillRect(-W / 2, -H / 2, W, H); lx.fillStyle = '#857c75'; lx.font = '600 40px Inter, sans-serif'; lx.textAlign = 'center'; lx.fillText(m ? 'Loading…' : 'Media offline — relink it in Media', 0, 0); }
                if (!m || opt.placeholders) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L, 0, 0); ctx.restore(); }
                return;
            }
            const src0 = p.el || p.img;
            let [sw, sh] = srcSize(c, p, m);
            const cr = c.crop || {}, cx0 = sw * (cr.l || 0), cy0 = sh * (cr.t || 0), cw = sw * (1 - (cr.l || 0) - (cr.r || 0)), ch = sh * (1 - (cr.t || 0) - (cr.b || 0));
            const k = c.fit === 'fill' ? Math.max(W / cw, H / ch) : Math.min(W / cw, H / ch);
            bw = cw * k; bh = ch * k;
            let src = src0;
            if (c.chroma && c.chroma.on) {
                const g = E.shade('chroma', src0, Math.min(sw, 1920), Math.min(sh, Math.round(1920 * sh / sw)), { key: hexRgb(c.chroma.color), sim: c.chroma.sim * .5, smooth: c.chroma.smooth * .5 + .001 });
                if (g) { const kc = layer('key', g.width, g.height); kc.getContext('2d').drawImage(g, 0, 0); src = kc; const fx = g.width / sw, fy = g.height / sh; lx.filter = fil; lx.drawImage(src, cx0 * fx, cy0 * fy, cw * fx, ch * fy, -bw / 2, -bh / 2, bw, bh); src = null; }
            }
            if (c.adj && c.adj.sharpen > 0 && src) {
                const g = E.shade('sharpen', src0, Math.min(sw, 1920), Math.min(sh, Math.round(1920 * sh / sw)), { amt: c.adj.sharpen / 100 });
                if (g) { const kc = layer('key', g.width, g.height); kc.getContext('2d').drawImage(g, 0, 0); const fx = g.width / sw, fy = g.height / sh; lx.filter = fil; lx.drawImage(kc, cx0 * fx, cy0 * fy, cw * fx, ch * fy, -bw / 2, -bh / 2, bw, bh); src = null; }
            }
            if (src) { lx.filter = fil; lx.drawImage(src, cx0, cy0, cw, ch, -bw / 2, -bh / 2, bw, bh); }
        }
        lx.filter = 'none';
        // Colour overlays (filter tint, temperature, tint), vignette & grain stay inside the clip
        const f = E.FILTERS[c.filter] || {}, k = c.filterAmt == null ? 1 : c.filterAmt, a = c.adj || {};
        // Paint over the clip's own pixels only: draw on a copy, then keep its alpha.
        const within = paint => {
            const O = layer('ov', LW, LH), ox = O.getContext('2d');
            ox.drawImage(L, 0, 0); paint(ox);
            ox.globalCompositeOperation = 'destination-in'; ox.globalAlpha = 1; ox.drawImage(L, 0, 0);
            lx.save(); lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, LW, LH); lx.drawImage(O, 0, 0); lx.restore();
        };
        const overlay = (col, mode, alpha) => { if (alpha > 0) within(ox => { ox.globalCompositeOperation = mode; ox.globalAlpha = Math.min(1, alpha); ox.fillStyle = col; ox.fillRect(0, 0, LW, LH); }); };
        if (f.ov) overlay(f.ov[0], f.ov[1], f.ov[2] * k);
        const temp = (f.temp || 0) * k + (a.temp || 0);
        if (temp) overlay(temp > 0 ? '#ff9a3c' : '#3c8cff', 'soft-light', Math.abs(temp) / 100 * .6);
        if (a.tint) overlay(a.tint > 0 ? '#ff3cd2' : '#3cff6e', 'soft-light', Math.abs(a.tint) / 100 * .5);
        const vig = (f.vig || 0) * k + (a.vig || 0);
        if (vig > 0) {
            lx.save(); lx.globalCompositeOperation = 'source-atop';
            const R = Math.hypot(bw, bh) / 2, gr = lx.createRadialGradient(0, 0, R * .35, 0, 0, R);
            gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${Math.min(.95, vig / 100)})`);
            lx.fillStyle = gr; lx.fillRect(-bw / 2, -bh / 2, bw, bh); lx.restore();
        }
        const grain = (f.grain || 0) * k + (a.grain || 0);
        if (grain > 0) within(ox => { ox.globalCompositeOperation = 'overlay'; ox.globalAlpha = Math.min(.6, grain / 160); ox.fillStyle = ox.createPattern(noiseTile(), 'repeat'); ox.translate(-((t * 977) % 256), -((t * 631) % 256)); ox.fillRect(0, 0, LW + 256, LH + 256); ox.setTransform(1, 0, 0, 1, 0, 0); });
        lx.globalCompositeOperation = 'source-over';
        // Mask & wipe-in (in clip space)
        const mk = c.mask || {};
        if (mk.shape && mk.shape !== 'none') {
            lx.save();
            lx.globalCompositeOperation = mk.invert ? 'destination-out' : 'destination-in';
            if (mk.feather > 0) lx.filter = `blur(${(mk.feather * k0).toFixed(1)}px)`;
            lx.rotate((mk.rot || 0) * Math.PI / 180);
            lx.fillStyle = '#000';
            const s = (mk.size || .6) * Math.max(bw, bh);
            lx.beginPath();
            if (mk.shape === 'circle') lx.ellipse(0, 0, s / 2, s / 2, 0, 0, Math.PI * 2);
            else if (mk.shape === 'rect') lx.rect(-s / 2, -s / 2 * (bh / bw > 1 ? 1 : bh / bw), s, s * (bh / bw > 1 ? 1 : bh / bw));
            else if (mk.shape === 'linear') lx.rect(-bw * 2, -bh * 2, bw * 4, bh * 2 + (mk.size - .5) * bh * 2);
            else if (mk.shape === 'mirror') lx.rect(-bw * 2, -s / 4, bw * 4, s / 2);
            else shapePath(lx, mk.shape, s, s, 0);
            lx.fill();
            lx.restore();
        }
        if (an.wipe < 1) { lx.save(); lx.globalCompositeOperation = 'destination-in'; lx.fillRect(-bw / 2, -bh / 2, bw * an.wipe, bh); lx.restore(); }
        // Composite
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = op;
        ctx.globalCompositeOperation = c.blend || 'source-over';
        ctx.drawImage(L, 0, 0);
        ctx.restore();
        if (opt.boxes) opt.boxes.set(c.id, { x, y, w: bw * sc, h: bh * sc, rot });
    }
    E.drawClip = drawClip;

    function shapePath(x, shape, w, h, r) {
        x.beginPath();
        const hw = w / 2, hh = h / 2;
        if (shape === 'circle') x.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
        else if (shape === 'heart') { x.moveTo(0, hh * .75); x.bezierCurveTo(-hw * 1.2, -hh * .1, -hw * .55, -hh * 1.05, 0, -hh * .45); x.bezierCurveTo(hw * .55, -hh * 1.05, hw * 1.2, -hh * .1, 0, hh * .75); }
        else if (shape === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? .42 : 1; x.lineTo(Math.cos(a) * hw * rr, Math.sin(a) * hh * rr); } x.closePath(); }
        else if (shape === 'triangle') { x.moveTo(0, -hh); x.lineTo(hw, hh); x.lineTo(-hw, hh); x.closePath(); }
        else if (x.roundRect && r) x.roundRect(-hw, -hh, w, h, r);
        else x.rect(-hw, -hh, w, h);
    }

    // Text: wraps to width, draws background box, stroke, shadow, glow,
    // typewriter and karaoke highlight. → [w, h] of the block
    function drawText(x, c, local, an, fil, W) {
        const T = Object.assign(E.textDefaults(), c.text || {});
        const weight = T.bold ? 800 : 500, style = T.italic ? 'italic ' : '';
        x.font = `${style}${weight} ${T.size}px "${T.font}", Inter, sans-serif`;
        if ('letterSpacing' in x) x.letterSpacing = (T.spacing || 0) + 'px';
        const maxW = T.width * W;
        const words = String(T.content || '').split(/(\s+)/);
        const lines = []; let line = '';
        for (const para of String(T.content || '').split('\n')) {
            line = '';
            for (const w of para.split(/(\s+)/)) {
                const test = line + w;
                if (x.measureText(test).width > maxW && line.trim()) { lines.push(line.trimEnd()); line = w.trimStart(); }
                else line = test;
            }
            lines.push(line);
        }
        void words;
        const lh = T.size * T.lineH, total = lines.length * lh;
        const widths = lines.map(l => x.measureText(l).width), bw = Math.max(10, ...widths);
        const allChars = lines.join('').length; let budget = Math.round(allChars * an.chars);
        x.textBaseline = 'middle'; x.textAlign = T.align;
        const ax = T.align === 'left' ? -bw / 2 : T.align === 'right' ? bw / 2 : 0;
        const pad = T.size * .28;
        if (T.bg) {
            x.fillStyle = T.bg;
            lines.forEach((l, i) => { const lw = widths[i], ly = -total / 2 + i * lh; const lx0 = T.align === 'left' ? -bw / 2 : T.align === 'right' ? bw / 2 - lw : -lw / 2; if (!l.trim()) return; x.beginPath(); x.roundRect ? x.roundRect(lx0 - pad, ly - pad * .3, lw + pad * 2, lh + pad * .6, pad * .7) : x.rect(lx0 - pad, ly - pad * .3, lw + pad * 2, lh + pad * .6); x.fill(); });
        }
        x.filter = fil;
        // Karaoke: highlight words progressively over the clip
        const hlUpTo = T.hl ? Math.floor(K.clamp(local / Math.max(.1, c.dur), 0, 1) * lines.join(' ').split(/\s+/).filter(Boolean).length) : -1;
        let wordIdx = 0;
        lines.forEach((l0, i) => {
            const l = budget >= l0.length ? l0 : l0.slice(0, Math.max(0, budget)); budget -= l0.length;
            if (!l) return;
            const ly = -total / 2 + i * lh + lh / 2;
            const drawRun = (txt, px, color) => {
                if (T.glow) { x.save(); x.shadowColor = T.glow; x.shadowBlur = T.size * .35; x.fillStyle = color; x.fillText(txt, px, ly); x.shadowBlur = T.size * .7; x.fillText(txt, px, ly); x.restore(); }
                if (T.shadow) { x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = T.size * .12; x.shadowOffsetY = T.size * .06; x.fillStyle = color; x.fillText(txt, px, ly); x.restore(); }
                if (T.stroke && T.strokeW) { x.lineJoin = 'round'; x.lineWidth = T.strokeW; x.strokeStyle = T.stroke; x.strokeText(txt, px, ly); }
                x.fillStyle = color; x.fillText(txt, px, ly);
                if (T.underline) { const tw = x.measureText(txt).width; const ux = x.textAlign === 'center' ? px - tw / 2 : x.textAlign === 'right' ? px - tw : px; x.fillRect(ux, ly + T.size * .42, tw, Math.max(2, T.size * .06)); }
            };
            if (T.hl && hlUpTo >= 0) {
                // word-by-word, left aligned within the line's box
                const lw = x.measureText(l).width; let px = T.align === 'left' ? -bw / 2 : T.align === 'right' ? bw / 2 - lw : -lw / 2;
                x.save(); x.textAlign = 'left';
                for (const w of l.split(/(\s+)/)) {
                    if (!w) continue;
                    const isWord = /\S/.test(w);
                    drawRun(w, px, isWord && wordIdx < hlUpTo ? T.hl : T.color);
                    if (isWord) wordIdx++;
                    px += x.measureText(w).width;
                }
                x.restore();
            } else drawRun(l, ax, T.color);
        });
        x.filter = 'none';
        return [bw + (T.bg ? pad * 2 : 0), total];
    }

    // Whole-frame effects (effect clips act on everything below them)
    function applyEffect(ctx, project, c, t) {
        const W = ctx.canvas.width, H = ctx.canvas.height, local = t - c.start, amt = c.amt == null ? .6 : c.amt;
        const copy = () => { const L = layer('fx', W, H); L.getContext('2d').drawImage(ctx.canvas, 0, 0); return L; };
        const glfx = (name, u = {}) => { const g = E.shade(name, ctx.canvas, W, H, Object.assign({ amt, time: local }, u)); if (g) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.drawImage(g, 0, 0); ctx.restore(); } };
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        switch (c.effect) {
            case 'shake': { const L = copy(); const d = W * .02 * amt; ctx.clearRect(0, 0, W, H); ctx.drawImage(L, Math.sin(local * 60) * d, Math.cos(local * 47) * d, W, H); break; }
            case 'zoompulse': case 'heartbeat': {
                const L = copy(); const ph = c.effect === 'heartbeat' ? ((local * 1.3) % 1) : local; const pulse = c.effect === 'heartbeat' ? (ph < .12 ? Math.sin(ph / .12 * Math.PI) : ph > .22 && ph < .34 ? Math.sin((ph - .22) / .12 * Math.PI) * .7 : 0) : (Math.sin(local * 6) + 1) / 2;
                const s = 1 + pulse * .08 * amt; ctx.clearRect(0, 0, W, H); ctx.drawImage(L, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s);
                if (c.effect === 'heartbeat') { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = `rgba(255,40,80,${pulse * .18 * amt})`; ctx.fillRect(0, 0, W, H); }
                break;
            }
            case 'rgb': glfx('rgb'); break;
            case 'glitch': glfx('glitch'); break;
            case 'vhs': glfx('vhs'); break;
            case 'grain': glfx('grain'); break;
            case 'pixelate': glfx('pixelate'); break;
            case 'mirror': glfx('mirror'); break;
            case 'wave': glfx('wave'); break;
            case 'posterize': glfx('posterize'); break;
            case 'oldfilm': {
                const L = copy(); ctx.clearRect(0, 0, W, H); ctx.filter = `sepia(${.8 * amt}) contrast(1.1)`; ctx.drawImage(L, 0, Math.sin(local * 40) > .95 ? 3 : 0); ctx.filter = 'none';
                glfx('grain', { amt: amt * .8 });
                ctx.strokeStyle = `rgba(255,255,255,${.25 * amt})`; ctx.lineWidth = 1.5; const sx = (Math.sin(local * 13) * .5 + .5) * W; ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx + 6, H); ctx.stroke();
                const gr = ctx.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, Math.hypot(W, H) / 2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(20,10,0,${.7 * amt})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
                break;
            }
            case 'flash': { const p = (local * 2) % 1; ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 1 - p * 3) * amt})`; ctx.fillRect(0, 0, W, H); break; }
            case 'strobe': if (Math.floor(local * 12) % 2) { const L = copy(); ctx.clearRect(0, 0, W, H); ctx.filter = 'invert(1)'; ctx.globalAlpha = amt; ctx.drawImage(L, 0, 0); ctx.globalAlpha = 1 - amt; ctx.filter = 'none'; ctx.drawImage(L, 0, 0); } break;
            case 'blur': { const L = copy(); ctx.clearRect(0, 0, W, H); ctx.filter = `blur(${(amt * 24 * W / 1920).toFixed(1)}px)`; ctx.drawImage(L, 0, 0); break; }
            case 'bw': { const L = copy(); ctx.clearRect(0, 0, W, H); ctx.filter = `grayscale(${amt})`; ctx.drawImage(L, 0, 0); break; }
            case 'invert': { const L = copy(); ctx.clearRect(0, 0, W, H); ctx.filter = `invert(${amt})`; ctx.drawImage(L, 0, 0); break; }
            case 'rainbow': { ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = .35 * amt; ctx.fillStyle = `hsl(${(local * 120) % 360},90%,55%)`; ctx.fillRect(0, 0, W, H); break; }
            case 'letterbox': { const bar = H * .12 * (.4 + amt); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar); break; }
            case 'vignette': { const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.hypot(W, H) / 2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${.9 * amt})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); break; }
        }
        ctx.restore();
    }
    // Adjustment clip: filter / adjust everything below it
    function applyAdjust(ctx, project, c, t) {
        const W = ctx.canvas.width, H = ctx.canvas.height, px = W / project.w;
        const f = E.FILTERS[c.filter] || {}, k = c.filterAmt == null ? 1 : c.filterAmt, a = c.adj || {};
        const L = layer('fx', W, H); L.getContext('2d').drawImage(ctx.canvas, 0, 0);
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        const fil = filterOf(c, px);
        ctx.globalAlpha = 1;
        ctx.filter = fil; ctx.drawImage(L, 0, 0); ctx.filter = 'none';
        const over = (col, mode, alpha) => { if (alpha <= 0) return; ctx.globalCompositeOperation = mode; ctx.globalAlpha = Math.min(1, alpha); ctx.fillStyle = col; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; };
        if (f.ov) over(f.ov[0], f.ov[1], f.ov[2] * k);
        const temp = (f.temp || 0) * k + (a.temp || 0);
        if (temp) over(temp > 0 ? '#ff9a3c' : '#3c8cff', 'soft-light', Math.abs(temp) / 100 * .6);
        if (a.tint) over(a.tint > 0 ? '#ff3cd2' : '#3cff6e', 'soft-light', Math.abs(a.tint) / 100 * .5);
        const vig = (f.vig || 0) * k + (a.vig || 0);
        if (vig > 0) { const gr = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.hypot(W, H) / 2); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${Math.min(.95, vig / 100)})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
        const grain = (f.grain || 0) * k + (a.grain || 0);
        if (grain > 0) { ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = Math.min(.6, grain / 160); ctx.fillStyle = ctx.createPattern(noiseTile(), 'repeat'); ctx.translate(-((t * 977) % 256), -((t * 631) % 256)); ctx.fillRect(0, 0, W + 256, H + 256); }
        ctx.restore();
        // Opacity of the adjustment: blend back toward the untouched frame
        const op = K.clamp(E.val(c, 'opacity', t - c.start), 0, 1);
        if (op < 1) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - op; ctx.drawImage(L, 0, 0); ctx.restore(); }
    }

    // Transitions between consecutive main-track clips. drawA/drawB fill full frames.
    function transition(ctx, type, p, A, B, W, H) {
        const e = p * p * (3 - 2 * p);
        ctx.save();
        switch (type) {
            case 'fade': ctx.drawImage(A, 0, 0); ctx.globalAlpha = e; ctx.drawImage(B, 0, 0); break;
            case 'black': case 'white': { ctx.drawImage(p < .5 ? A : B, 0, 0); ctx.fillStyle = type === 'black' ? '#000' : '#fff'; ctx.globalAlpha = 1 - Math.abs(p - .5) * 2; ctx.fillRect(0, 0, W, H); break; }
            case 'wipeL': ctx.drawImage(A, 0, 0); ctx.beginPath(); ctx.rect(W * (1 - e), 0, W * e, H); ctx.clip(); ctx.drawImage(B, 0, 0); break;
            case 'wipeR': ctx.drawImage(A, 0, 0); ctx.beginPath(); ctx.rect(0, 0, W * e, H); ctx.clip(); ctx.drawImage(B, 0, 0); break;
            case 'wipeU': ctx.drawImage(A, 0, 0); ctx.beginPath(); ctx.rect(0, H * (1 - e), W, H * e); ctx.clip(); ctx.drawImage(B, 0, 0); break;
            case 'slideL': ctx.drawImage(A, 0, 0); ctx.drawImage(B, W * (1 - e), 0); break;
            case 'slideR': ctx.drawImage(A, 0, 0); ctx.drawImage(B, -W * (1 - e), 0); break;
            case 'pushU': ctx.drawImage(A, 0, -H * e); ctx.drawImage(B, 0, H * (1 - e)); break;
            case 'zoomIn': { const s = 1 + e * .6; ctx.globalAlpha = 1 - e; ctx.drawImage(A, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s); ctx.globalAlpha = e; const s2 = .6 + .4 * e; ctx.drawImage(B, W * (1 - s2) / 2, H * (1 - s2) / 2, W * s2, H * s2); break; }
            case 'zoomOut': { const s = 1 - e * .4; ctx.drawImage(B, 0, 0); ctx.globalAlpha = 1 - e; ctx.drawImage(A, W * (1 - s) / 2, H * (1 - s) / 2, W * s, H * s); break; }
            case 'spin': { const src = p < .5 ? A : B, a = (p < .5 ? e : e - 1) * Math.PI, s = 1 - Math.sin(p * Math.PI) * .5; ctx.translate(W / 2, H / 2); ctx.rotate(a); ctx.scale(s, s); ctx.drawImage(src, -W / 2, -H / 2); break; }
            case 'blur': { const b = Math.sin(p * Math.PI) * 30 * W / 1920; ctx.filter = `blur(${b.toFixed(1)}px)`; ctx.drawImage(A, 0, 0); ctx.globalAlpha = e; ctx.drawImage(B, 0, 0); break; }
            case 'circle': { ctx.drawImage(A, 0, 0); ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * e, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(B, 0, 0); break; }
            case 'glitch': case 'pixel': {
                const mid = p < .5 ? A : B; const g = E.shade(type === 'glitch' ? 'glitch' : 'pixelate', mid, W, H, { amt: Math.sin(p * Math.PI), time: p * 3 });
                ctx.drawImage(g || mid, 0, 0); break;
            }
            default: ctx.drawImage(B, 0, 0);
        }
        ctx.restore();
    }

    // Render the whole frame at time t into a canvas (any size, keeps aspect).
    // opt: { boxes: Map to receive on-screen boxes, placeholders, skipHidden }
    E.render = (canvas, project, t, opt = {}) => {
        const ctx = canvas.getContext('2d');
        const W = project.w, H = project.h, k = canvas.width / W;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
        ctx.fillStyle = project.bg && project.bg.type === 'color' ? project.bg.color : '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(k, 0, 0, k, 0, 0);
        const order = project.tracks.slice().reverse().filter(tr => tr.kind !== 'audio');
        const mainTr = project.tracks.find(x => x.main);
        // Blurred background from the main clip under the frame
        if (project.bg && project.bg.type === 'blur' && mainTr) {
            const c = project.clips.find(c => c.track === mainTr.id && t >= c.start && t < c.start + c.dur);
            const p = c && E.pool.get(c.id), src = p && (p.el || p.img);
            if (src && (!p.el || p.el.readyState >= 2)) {
                const [sw, sh] = srcSize(c, p, E.media.get(c.mediaId)), s = Math.max(W / sw, H / sh) * 1.1;
                ctx.save(); ctx.filter = `blur(${Math.round(W / 40)}px) brightness(.8)`; ctx.drawImage(src, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s); ctx.restore();
            }
        }
        for (const tr of order) {
            if (tr.hidden) continue;
            const clips = project.clips.filter(c => c.track === tr.id).sort((a, b) => a.start - b.start);
            for (let i = 0; i < clips.length; i++) {
                const c = clips[i];
                const d = c.trans && c.trans.type !== 'none' ? Math.min(c.trans.dur || .6, c.dur * .9) : 0;
                const prev = clips[i - 1];
                if (d && prev && Math.abs(prev.start + prev.dur - c.start) < .05 && t >= c.start && t < c.start + d) {
                    // Transition: last frame of prev (A) into this clip (B)
                    const kk = ctx.getTransform().a, FW = Math.round(W * kk), FH = Math.round(H * kk);
                    const A = layer('tA', FW, FH), B = layer('tB', FW, FH);
                    const ax = A.getContext('2d'), bx = B.getContext('2d');
                    ax.setTransform(kk, 0, 0, kk, 0, 0); bx.setTransform(kk, 0, 0, kk, 0, 0);
                    drawClip(ax, project, prev, Math.min(prev.start + prev.dur - .001, prev.start + prev.dur - .001), {});
                    drawClip(bx, project, c, t, opt);
                    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
                    transition(ctx, c.trans.type, (t - c.start) / d, A, B, FW, FH);
                    ctx.restore();
                    continue;
                }
                if (t < c.start || t >= c.start + c.dur) continue;
                if (c.kind === 'effect') { applyEffect(ctx, project, c, t); continue; }
                if (c.kind === 'adjust') { applyAdjust(ctx, project, c, t); continue; }
                if (c.kind === 'audio') continue;
                drawClip(ctx, project, c, t, opt);
            }
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    // ── Export (real-time render into MediaRecorder) ───────────
    E.exportTypes = () => {
        if (!window.MediaRecorder) return [];
        return [['video/mp4;codecs=avc1.640028,mp4a.40.2', 'MP4 (H.264)', 'mp4'], ['video/mp4;codecs=avc1,mp4a.40.2', 'MP4 (H.264)', 'mp4'], ['video/mp4', 'MP4', 'mp4'], ['video/webm;codecs=vp9,opus', 'WebM (VP9)', 'webm'], ['video/webm;codecs=vp8,opus', 'WebM (VP8)', 'webm'], ['video/webm', 'WebM', 'webm']]
            .filter(([m]) => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } })
            .filter((x, i, a) => a.findIndex(y => y[1] === x[1]) === i);
    };
    E.recordStream = () => { E.audio(); if (!recDest) { recDest = actx.createMediaStreamDestination(); master.connect(recDest); } return recDest.stream; };
})();
