// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — core: helpers, local storage (IndexedDB), UI bits,
// design sizes and fonts. Everything else hangs off window.S.
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S = window.S || {};

    // ── Tiny helpers ────────────────────────────────────────────
    S.$ = (sel, root = document) => root.querySelector(sel);
    S.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    S.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    S.uid = () => {
        if (crypto.randomUUID) return crypto.randomUUID();
        const b = crypto.getRandomValues(new Uint8Array(16));
        b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
        const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    };
    S.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    S.debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); fn(...a); }; return d; };
    S.sleep = ms => new Promise(r => setTimeout(r, ms));
    S.ago = t => {
        const s = Math.round((Date.now() - t) / 1000);
        if (s < 60) return 'just now';
        if (s < 3600) return Math.round(s / 60) + ' min ago';
        if (s < 86400) return Math.round(s / 3600) + ' h ago';
        if (s < 86400 * 7) return Math.round(s / 86400) + ' d ago';
        return new Date(t).toLocaleDateString();
    };
    S.fmtTime = sec => {
        sec = Math.max(0, sec || 0);
        const m = Math.floor(sec / 60), s = sec - m * 60;
        return m + ':' + s.toFixed(1).padStart(4, '0');
    };
    S.h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

    // Inline icons (Lucide, ISC). UI icons ship in ui-icons.js; the full set
    // for the Elements panel is vendor/icons.json, loaded on demand.
    S.I = (name, cls = '') => {
        const body = (window.STUDIO_UI_ICONS || {})[name] || '';
        return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
    };
    let iconSet = null;
    S.icons = async () => {
        if (iconSet) return iconSet;
        const r = await fetch('vendor/icons.json');
        iconSet = await r.json();
        return iconSet;
    };

    S.loadScript = (src) => new Promise((res, rej) => {
        if (S.$(`script[data-src="${src}"]`)) return res();
        const s = document.createElement('script');
        s.src = src; s.async = true; s.dataset.src = src;
        s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
        document.head.appendChild(s);
    });

    S.download = (blobOrUrl, name) => {
        const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
        const a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        if (typeof blobOrUrl !== 'string') setTimeout(() => URL.revokeObjectURL(url), 30000);
    };
    S.safeName = s => (String(s || 'design').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'design');

    S.pickFile = (accept, multiple = false) => new Promise(res => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = accept; inp.multiple = multiple;
        inp.style.display = 'none';
        inp.onchange = () => { res(Array.from(inp.files || [])); inp.remove(); };
        document.body.appendChild(inp);
        inp.click();
    });

    S.readAs = (file, how = 'dataURL') => new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result); r.onerror = () => rej(r.error);
        if (how === 'dataURL') r.readAsDataURL(file); else if (how === 'text') r.readAsText(file); else r.readAsArrayBuffer(file);
    });

    S.loadImage = src => new Promise((res, rej) => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => res(im); im.onerror = () => rej(new Error('Could not read that image'));
        im.src = src;
    });

    // Downscale big photos so designs stay light; keeps PNG transparency.
    S.normaliseImage = async (file, max = 2600) => {
        if (/svg/.test(file.type)) return { url: await S.readAs(file), w: 0, h: 0, svg: await S.readAs(file, 'text') };
        const url = await S.readAs(file);
        const im = await S.loadImage(url);
        const w = im.naturalWidth, h = im.naturalHeight;
        const k = Math.min(1, max / Math.max(w, h));
        const keepPng = /png|gif|webp/.test(file.type);
        if (k === 1 && file.size < 2.5e6) return { url, w, h };
        const c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        return { url: c.toDataURL(keepPng ? 'image/png' : 'image/jpeg', .9), w: c.width, h: c.height };
    };

    // ── Toast & modal ───────────────────────────────────────────
    let toastT;
    S.toast = (msg, ms = 2600) => {
        const t = S.$('#toast');
        t.textContent = msg; t.hidden = false;
        requestAnimationFrame(() => t.classList.add('show'));
        clearTimeout(toastT);
        toastT = setTimeout(() => { t.classList.remove('show'); setTimeout(() => (t.hidden = true), 250); }, ms);
    };

    // S.modal({title, body (html|node), actions:[{label, primary, value}], wide}) → Promise(value)
    S.modal = (opts) => new Promise(resolve => {
        const root = S.$('#modal-root');
        const el = S.h(`<div class="modal" role="dialog" aria-modal="true">
            <div class="modal-bg"></div>
            <div class="modal-card glass ${opts.wide ? 'wide' : ''} ${opts.cls || ''}">
                <header><h2>${S.esc(opts.title || '')}</h2><button class="icon-btn" data-x aria-label="Close">${S.I('x')}</button></header>
                <div class="modal-body"></div>
                ${opts.actions ? `<footer>${opts.actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : ''} ${a.danger ? 'danger' : ''}" data-i="${i}">${S.esc(a.label)}</button>`).join('')}</footer>` : ''}
            </div></div>`);
        const body = S.$('.modal-body', el);
        if (typeof opts.body === 'string') body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
        const close = v => { el.classList.remove('open'); setTimeout(() => el.remove(), 180); document.removeEventListener('keydown', onKey, true); resolve(v); };
        const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
        document.addEventListener('keydown', onKey, true);
        el.addEventListener('click', e => {
            if (e.target.closest('[data-x]') || e.target.classList.contains('modal-bg')) return close(null);
            const b = e.target.closest('footer [data-i]');
            if (b) {
                const a = opts.actions[+b.dataset.i];
                const v = typeof a.value === 'function' ? a.value(body) : a.value;
                if (v === false) return;
                close(v);
            }
        });
        el.close = close;
        root.appendChild(el);
        requestAnimationFrame(() => el.classList.add('open'));
        if (opts.onOpen) opts.onOpen(body, close);
        const f = S.$('input, textarea, select', body); if (f && !opts.noFocus) setTimeout(() => f.focus(), 60);
    });
    S.prompt = async (title, value = '', label = '') => {
        const v = await S.modal({
            title, body: `${label ? `<label class="lbl">${S.esc(label)}</label>` : ''}<input class="inp" id="pr-v" value="${S.esc(value)}">`,
            actions: [{ label: 'Cancel' }, { label: 'OK', primary: true, value: b => S.$('#pr-v', b).value }],
            onOpen: (b, close) => S.$('#pr-v', b).addEventListener('keydown', e => { if (e.key === 'Enter') close(e.target.value); })
        });
        return v;
    };
    S.confirm = (title, text, label = 'Delete') => S.modal({ title, body: `<p>${S.esc(text)}</p>`, actions: [{ label: 'Cancel' }, { label, primary: true, danger: true, value: true }] });

    // Progress overlay for long jobs (PDF import, exports).
    S.busy = (label) => {
        const el = S.h(`<div class="busy"><div class="busy-card glass"><span class="spinner"></span><b>${S.esc(label)}</b><div class="bar"><i></i></div><small></small><button class="btn sm" hidden>Cancel</button></div></div>`);
        document.body.appendChild(el);
        const api = {
            cancelled: false,
            set(p, note) { S.$('.bar i', el).style.width = Math.round(S.clamp(p, 0, 1) * 100) + '%'; if (note != null) S.$('small', el).textContent = note; },
            label(t) { S.$('b', el).textContent = t; },
            cancellable(fn) { const b = S.$('button', el); b.hidden = false; b.onclick = () => { api.cancelled = true; fn && fn(); }; },
            done() { el.remove(); }
        };
        return api;
    };

    // ── IndexedDB (one database per signed-in member) ──────────
    // designs: {id, kind:'design'|'video', title, w, h, pages|project, updatedAt, thumb, ...}
    // assets:  {id, kind:'image'|'video'|'audio'|'pdf'|'logo', name, blob|url, w, h, dur, createdAt}
    // meta:    {key, value}   (brand kit, settings)
    let dbp = null;
    S.db = {
        open(uid) {
            dbp = new Promise((res, rej) => {
                const r = indexedDB.open('wdstudio-' + (uid || 'guest'), 1);
                r.onupgradeneeded = () => {
                    const db = r.result;
                    db.createObjectStore('designs', { keyPath: 'id' });
                    db.createObjectStore('assets', { keyPath: 'id' });
                    db.createObjectStore('meta', { keyPath: 'key' });
                };
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            });
            return dbp;
        },
        async tx(store, mode, fn) {
            const db = await dbp;
            return new Promise((res, rej) => {
                const t = db.transaction(store, mode);
                const st = t.objectStore(store);
                let out;
                Promise.resolve(fn(st)).then(v => { out = v; });
                t.oncomplete = () => res(out && out.result !== undefined && out instanceof IDBRequest ? out.result : out);
                t.onerror = () => rej(t.error);
                t.onabort = () => rej(t.error || new Error('Storage is full'));
            });
        },
        get: (store, key) => S.db.tx(store, 'readonly', st => st.get(key)),
        put: (store, val) => S.db.tx(store, 'readwrite', st => { st.put(val); }),
        del: (store, key) => S.db.tx(store, 'readwrite', st => { st.delete(key); }),
        all: async (store) => {
            const db = await dbp;
            return new Promise((res, rej) => {
                const r = db.transaction(store).objectStore(store).getAll();
                r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error);
            });
        },
        async meta(key, value) {
            if (value === undefined) { const r = await S.db.get('meta', key); return r ? r.value : null; }
            return S.db.put('meta', { key, value });
        }
    };
    // IDBRequest results via get(): wrap to resolve the request result.
    S.db.get = async (store, key) => {
        const db = await dbp;
        return new Promise((res, rej) => {
            const r = db.transaction(store).objectStore(store).get(key);
            r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error);
        });
    };

    // ── Design sizes ────────────────────────────────────────────
    S.SIZES = [
        { id: 'ig-post', name: 'Instagram post', group: 'Social', w: 1080, h: 1350, icon: 'instagram' },
        { id: 'ig-square', name: 'Square post', group: 'Social', w: 1080, h: 1080, icon: 'square' },
        { id: 'story', name: 'Story / Reel', group: 'Social', w: 1080, h: 1920, icon: 'smartphone' },
        { id: 'fb-post', name: 'Facebook post', group: 'Social', w: 1200, h: 630, icon: 'facebook' },
        { id: 'x-post', name: 'X / Twitter post', group: 'Social', w: 1600, h: 900, icon: 'twitter' },
        { id: 'linkedin', name: 'LinkedIn post', group: 'Social', w: 1200, h: 1200, icon: 'linkedin' },
        { id: 'pin', name: 'Pinterest pin', group: 'Social', w: 1000, h: 1500, icon: 'pin' },
        { id: 'yt-thumb', name: 'YouTube thumbnail', group: 'Video', w: 1280, h: 720, icon: 'youtube' },
        { id: 'yt-banner', name: 'YouTube banner', group: 'Video', w: 2560, h: 1440, icon: 'youtube' },
        { id: 'presentation', name: 'Presentation 16:9', group: 'Business', w: 1920, h: 1080, icon: 'presentation' },
        { id: 'a4', name: 'Document A4', group: 'Print', w: 794, h: 1123, icon: 'file-text' },
        { id: 'letter', name: 'US Letter', group: 'Print', w: 816, h: 1056, icon: 'file-text' },
        { id: 'poster', name: 'Poster', group: 'Print', w: 1191, h: 1684, icon: 'image' },
        { id: 'flyer', name: 'Flyer', group: 'Print', w: 1275, h: 1650, icon: 'file-image' },
        { id: 'card', name: 'Business card', group: 'Print', w: 1050, h: 600, icon: 'contact' },
        { id: 'invite', name: 'Invitation', group: 'Print', w: 1050, h: 1500, icon: 'mail-open' },
        { id: 'resume', name: 'Resume', group: 'Business', w: 794, h: 1123, icon: 'user' },
        { id: 'logo', name: 'Logo', group: 'Business', w: 1000, h: 1000, icon: 'badge' },
        { id: 'banner', name: 'Web banner', group: 'Business', w: 1920, h: 600, icon: 'panel-top' },
        { id: 'email', name: 'Email header', group: 'Business', w: 1200, h: 400, icon: 'mail' },
        { id: 'desktop', name: 'Desktop wallpaper', group: 'Other', w: 1920, h: 1080, icon: 'monitor' },
        { id: 'phone', name: 'Phone wallpaper', group: 'Other', w: 1080, h: 2340, icon: 'smartphone' }
    ];
    S.size = id => S.SIZES.find(s => s.id === id);

    // ── Fonts (Google Fonts, loaded on demand) ─────────────────
    S.FONTS = [
        ['Inter', 'sans'], ['Roboto', 'sans'], ['Open Sans', 'sans'], ['Montserrat', 'sans'], ['Poppins', 'sans'], ['Lato', 'sans'],
        ['Nunito', 'sans'], ['Raleway', 'sans'], ['Work Sans', 'sans'], ['Rubik', 'sans'], ['Quicksand', 'sans'], ['Josefin Sans', 'sans'],
        ['Space Grotesk', 'sans'], ['DM Sans', 'sans'], ['Kanit', 'sans'], ['Barlow Condensed', 'sans'], ['Oswald', 'display'],
        ['Bebas Neue', 'display'], ['Anton', 'display'], ['Archivo Black', 'display'], ['Abril Fatface', 'display'], ['Righteous', 'display'],
        ['Bungee', 'display'], ['Lobster', 'display'], ['Comfortaa', 'display'], ['Playfair Display', 'serif'], ['DM Serif Display', 'serif'],
        ['Merriweather', 'serif'], ['Lora', 'serif'], ['Libre Baskerville', 'serif'], ['Cormorant Garamond', 'serif'], ['Source Serif 4', 'serif'],
        ['Pacifico', 'script'], ['Dancing Script', 'script'], ['Great Vibes', 'script'], ['Satisfy', 'script'], ['Caveat', 'hand'],
        ['Permanent Marker', 'hand'], ['Shadows Into Light', 'hand'], ['Amatic SC', 'hand'], ['Fira Code', 'mono'], ['Space Mono', 'mono']
    ];
    const loaded = new Set(['Inter']);
    S.loadFont = async (family, weight) => {
        if (!family || /^(Arial|Helvetica|Georgia|Times New Roman|Courier New|Verdana|serif|sans-serif|monospace)$/i.test(family)) return;
        if (!loaded.has(family)) {
            loaded.add(family);
            const l = document.createElement('link');
            l.rel = 'stylesheet';
            l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
            document.head.appendChild(l);
            await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 4000); });
        }
        try { await document.fonts.load(`${weight || 400} 40px "${family}"`); } catch (e) { /* offline: fallback face */ }
    };
    S.loadFonts = (families) => Promise.all([...new Set(families)].map(f => S.loadFont(f)));

    S.PALETTE = ['#000000', '#545454', '#737373', '#a6a6a6', '#d9d9d9', '#ffffff', '#ff3131', '#ff5757', '#ff66c4', '#cb6ce6', '#8c52ff', '#5e17eb',
        '#0097b2', '#0cc0df', '#5ce1e6', '#38b6ff', '#5271ff', '#004aad', '#00bf63', '#7ed957', '#c1ff72', '#ffde59', '#ffbd59', '#ff914d'];
    S.GRADIENTS = [
        ['#ff9a9e', '#fad0c4'], ['#a18cd1', '#fbc2eb'], ['#fbc2eb', '#a6c1ee'], ['#84fab0', '#8fd3f4'], ['#a1c4fd', '#c2e9fb'],
        ['#fccb90', '#d57eeb'], ['#e0c3fc', '#8ec5fc'], ['#f093fb', '#f5576c'], ['#4facfe', '#00f2fe'], ['#43e97b', '#38f9d7'],
        ['#fa709a', '#fee140'], ['#30cfd0', '#330867'], ['#667eea', '#764ba2'], ['#ff0844', '#ffb199'], ['#0f2027', '#2c5364'],
        ['#6b86ff', '#3048e8'], ['#f83600', '#f9d423'], ['#b224ef', '#7579ff'], ['#141e30', '#243b55'], ['#ee9ca7', '#ffdde1']
    ];

    // Router: #/ (home), #/design/<id>, #/video/<id>, #/designs, #/templates, #/brand
    S.go = hash => { if (location.hash !== hash) location.hash = hash; else window.dispatchEvent(new HashChangeEvent('hashchange')); };
})();
