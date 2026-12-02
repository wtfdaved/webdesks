// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — home: create, quick tools, your designs, templates.
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    const H = S.home = {};
    let cloudIndex = null;

    // ── Data helpers used everywhere ────────────────────────────
    H.saveAsset = async (a) => {
        const rec = Object.assign({ id: S.uid(), createdAt: Date.now() }, a);
        // Same image uploaded twice? Reuse it.
        if (rec.url && rec.kind === 'image') {
            const all = await S.db.all('assets');
            const dup = all.find(x => x.kind === 'image' && x.url && x.url.length === rec.url.length && x.url.slice(-200) === rec.url.slice(-200));
            if (dup) return dup;
        }
        await S.db.put('assets', rec);
        return rec;
    };
    H.deleteDesign = async (id) => {
        await S.db.del('designs', id);
        await S.cloud.remove(id);
    };
    async function designs() {
        const local = await S.db.all('designs');
        const map = new Map(local.map(d => [d.id, d]));
        if (S.cloud.user && cloudIndex) {
            for (const r of cloudIndex) {
                const l = map.get(r.id);
                if (r.deleted) { if (l && (l.updatedAt || 0) <= r.updated_ms) { await S.db.del('designs', r.id); map.delete(r.id); } continue; }
                if (!l || (l.updatedAt || 0) < r.updated_ms) map.set(r.id, { id: r.id, kind: r.kind, title: r.title, w: r.width, h: r.height, thumb: r.thumb, updatedAt: r.updated_ms, remote: true, pageCount: r.pages });
            }
        }
        return Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
    H.refreshCloud = async () => { if (S.cloud.user) cloudIndex = await S.cloud.list(); };

    // Open a design by id (downloads from the cloud if needed).
    H.load = async (id) => {
        let d = await S.db.get('designs', id);
        if (S.cloud.user && (!d || !d.pages && d.kind !== 'video')) {
            try {
                const r = await S.cloud.fetchDesign(id);
                d = Object.assign({ kind: 'design' }, d || {}, r, { id });
                await S.db.put('designs', d);
            } catch (e) { if (!d) throw e; }
        } else if (S.cloud.user && cloudIndex) {
            const r = cloudIndex.find(x => x.id === id);
            if (r && !r.deleted && r.updated_ms > (d.updatedAt || 0) && d.kind !== 'video') {
                try { const nd = await S.cloud.fetchDesign(id); d = Object.assign(d, nd, { id }); await S.db.put('designs', d); } catch (e) { }
            }
        }
        return d;
    };

    H.newDesign = async (w, h, opts = {}) => {
        const d = { id: S.uid(), kind: 'design', title: opts.title || 'Untitled design', w, h, pages: opts.pages || S.blankPages(w, h), updatedAt: Date.now(), source: opts.source || null };
        await S.db.put('designs', d);
        S.go('#/design/' + d.id + (opts.then ? '?' + opts.then : ''));
        return d;
    };
    H.fromTemplate = async (t) => { const b = t.build(); return H.newDesign(b.w, b.h, { title: t.name, pages: b.pages }); };

    H.importPdf = async (file) => {
        const mode = await S.modal({
            title: 'Edit a PDF', body: `<p class="small"><b>${S.esc(file.name)}</b></p>
                <div class="choice-grid">
                    <button class="choice" data-m="edit">${S.I('type')}<b>Edit text &amp; layout</b><small>Every line of text becomes editable. Best for changing wording, prices, dates.</small></button>
                    <button class="choice" data-m="keep">${S.I('signature')}<b>Fill, sign &amp; annotate</b><small>Keeps the original pages exactly; add text, signatures, images and highlights on top.</small></button>
                </div>`,
            onOpen: (b, close) => b.addEventListener('click', e => { const c = e.target.closest('[data-m]'); if (c) close(c.dataset.m); })
        });
        if (!mode) return;
        const busy = S.busy('Opening PDF…');
        try {
            const r = await S.importPDF(file, mode, busy);
            busy.done();
            await H.newDesign(r.w, r.h, { title: file.name.replace(/\.pdf$/i, ''), pages: r.pages, source: r.source });
        } catch (e) {
            busy.done(); console.error(e);
            S.toast(/password/i.test(e.message || '') ? 'That PDF is password-protected.' : 'Couldn’t open that PDF: ' + (e.message || e));
        }
    };
    H.editPhoto = async (file, removeBg) => {
        if (!file) return;
        if (!/^image\//.test(file.type)) return S.toast('Choose an image file.');
        const n = await S.normaliseImage(file, 4000);
        await H.saveAsset({ kind: 'image', name: file.name, url: n.url, w: n.w, h: n.h });
        const w = n.w || 1080, h = n.h || 1080;
        const page = S.pageJSON(w, h, removeBg ? 'transparent' : '#ffffff', [{ type: 'image', src: n.url, left: 0, top: 0, originX: 'left', originY: 'top', wdName: file.name.replace(/\.\w+$/, ''), crossOrigin: 'anonymous' }]);
        await H.newDesign(w, h, { title: file.name.replace(/\.\w+$/, ''), pages: [page], then: removeBg ? 'tool=bg' : 'tool=photo' });
    };
    H.newVideo = async (files = [], opts = {}) => {
        const p = await S.video.create(files, opts);
        S.go('#/video/' + p.id);
    };

    // ── Rendering ───────────────────────────────────────────────
    const QUICK = [
        ['design', 'Custom size', 'plus', 'linear-gradient(135deg,#6b86ff,#3048e8)'],
        ['pdf', 'Edit a PDF', 'file-pen-line', 'linear-gradient(135deg,#ff6b4a,#ff3b6b)'],
        ['photo', 'Edit a photo', 'image', 'linear-gradient(135deg,#00c6a7,#1e9bd7)'],
        ['bg', 'Remove background', 'eraser', 'linear-gradient(135deg,#b224ef,#7579ff)'],
        ['video', 'Edit a video', 'clapperboard', 'linear-gradient(135deg,#f7971e,#ff5e62)'],
        ['presentation', 'Presentation', 'presentation', 'linear-gradient(135deg,#ffb347,#ff7b2c)'],
        ['ig-post', 'Social post', 'instagram', 'linear-gradient(135deg,#f093fb,#f5576c)'],
        ['story', 'Story / Reel', 'smartphone', 'linear-gradient(135deg,#43e97b,#24b3a5)'],
        ['yt-thumb', 'Thumbnail', 'youtube', 'linear-gradient(135deg,#ff416c,#c81d25)'],
        ['a4', 'Document', 'file-text', 'linear-gradient(135deg,#4facfe,#2a6fdb)'],
        ['poster', 'Poster', 'image', 'linear-gradient(135deg,#a18cd1,#7a5cc7)'],
        ['logo', 'Logo', 'badge', 'linear-gradient(135deg,#30cfd0,#2c3e8f)']
    ];

    function shell(active, inner) {
        const u = S.cloud.user || {}, p = S.cloud.profile || {};
        const nav = [['#/', 'house', 'Home', 'home'], ['#/designs', 'folder', 'Your designs', 'designs'], ['#/templates', 'layout-template', 'Templates', 'templates'], ['#/brand', 'palette', 'Brand kit', 'brand']];
        return `<div class="home" id="home">
            <header class="h-bar">
                <a class="brand" href="#/"><span class="logo">S</span><span class="brand-txt">Studio<small>by WebDesks</small></span></a>
                <div class="h-search">${S.I('search')}<input id="h-q" placeholder="Search your designs and templates" value="${S.esc(H.q || '')}"></div>
                <span class="grow"></span>
                <span class="chip ${S.cloud.status}" id="h-cloud" title="${S.esc(S.cloud.label())}">${S.I(S.cloud.status === 'synced' || S.cloud.status === 'idle' ? 'cloud' : S.cloud.status === 'syncing' ? 'refresh-cw' : 'hard-drive')}<span class="hide-sm">${S.esc(S.cloud.status === 'setup' ? 'On this device' : S.cloud.status === 'synced' ? 'Synced' : S.cloud.label())}</span></span>
                <a class="btn ghost sm" href="/" title="Back to your WebDesk">${S.I('layout-grid')}<span class="hide-sm">Desk</span></a>
                <button class="avatar" id="h-me" title="${S.esc(u.email || '')}">${S.esc(p.avatar_emoji || (u.email || '?')[0].toUpperCase())}</button>
            </header>
            <nav class="h-nav">${nav.map(([h, i, l, k]) => `<a href="${h}" class="${active === k ? 'on' : ''}">${S.I(i)}<span>${l}</span></a>`).join('')}
                <div class="h-nav-sep"></div>
                <button data-q="pdf">${S.I('file-pen-line')}<span>PDF editor</span></button>
                <button data-q="photo">${S.I('image')}<span>Photo editor</span></button>
                <button data-q="video">${S.I('clapperboard')}<span>Video editor</span></button>
            </nav>
            <main class="h-main" id="h-main">${inner}</main>
        </div>`;
    }

    function designCard(d) {
        const label = d.kind === 'video' ? 'Video' : d.source && d.source.type === 'pdf' ? 'PDF' : `${d.w}×${d.h}`;
        return `<div class="d-card" data-open="${d.id}" data-kind="${d.kind || 'design'}">
            <div class="d-thumb">${d.thumb ? `<img src="${d.thumb}" alt="" loading="lazy">` : `<span class="ph">${S.I(d.kind === 'video' ? 'film' : 'image')}</span>`}${d.kind === 'video' ? `<i class="badge">${S.I('play', 'sm')}</i>` : ''}${d.remote ? `<i class="badge cloud" title="In your account">${S.I('cloud', 'sm')}</i>` : ''}</div>
            <div class="d-meta"><b title="${S.esc(d.title)}">${S.esc(d.title || 'Untitled')}</b><small>${label} · ${S.ago(d.updatedAt || Date.now())}</small></div>
            <button class="icon-btn xs d-more" data-more="${d.id}" title="More">${S.I('ellipsis')}</button>
        </div>`;
    }
    const tplCard = t => `<button class="tpl" data-tpl-use="${t.id}"><img data-tpl="${t.id}" alt="" src="#" style="aspect-ratio:${t.w}/${t.h}"><span>${S.esc(t.name)}</span><small>${S.esc(S.size(t.size).name)}</small></button>`;

    H.render = async (route = 'home') => {
        const app = S.$('#app');
        const q = (H.q || '').toLowerCase();
        let inner = '';
        if (route === 'home') {
            const list = await designs();
            const name = (S.cloud.profile && S.cloud.profile.display_name) || '';
            const featured = S.TEMPLATES.filter(t => ['sale', 'quote', 'event-story', 'pitch', 'yt-bold', 'resume', 'poster', 'wedding', 'launch', 'menu'].includes(t.id));
            inner = `<section class="hero glass">
                    <h1>What will you create${name ? ', ' + S.esc(name.split(' ')[0]) : ''}?</h1>
                    <p class="dim">Design anything, edit PDFs, retouch photos and cut videos — right here.</p>
                    <div class="quick">${QUICK.map(([k, l, i, bg]) => `<button class="q" data-q="${k}"><span class="q-ico" style="background:${bg}">${S.I(i)}</span><span>${l}</span></button>`).join('')}</div>
                </section>
                ${list.length ? `<section><div class="sec-h"><h2>Recent designs</h2><a href="#/designs" class="btn ghost sm">See all ${S.I('chevron-right', 'sm')}</a></div><div class="d-grid">${list.slice(0, 10).map(designCard).join('')}</div></section>` :
                    `<section class="empty glass"><div>${S.I('sparkles', 'big')}</div><h2>Your designs will live here</h2><p class="dim">Start from a template below, or pick a size above. Everything saves automatically${S.cloud.user ? ' to your account' : ''}.</p></section>`}
                <section><div class="sec-h"><h2>Start from a template</h2><a href="#/templates" class="btn ghost sm">All templates ${S.I('chevron-right', 'sm')}</a></div><div class="tpl-row">${featured.map(tplCard).join('')}</div></section>
                <section class="feature-row">
                    ${[['file-pen-line', 'PDF editor', 'Change text, fill forms, sign and add images — then download a PDF.', 'pdf'], ['eraser', 'Background remover', 'Cut out products, portraits and logos with one click.', 'bg'], ['clapperboard', 'Video editor', 'Trim, split, speed up, add titles, music and transitions.', 'video'], ['sparkles', 'Animate & present', 'Add motion to any design, present it full screen or export as video.', 'presentation']].map(([i, t, d, k]) => `<button class="feat glass" data-q="${k}"><span>${S.I(i)}</span><b>${t}</b><small>${d}</small></button>`).join('')}
                </section>
                ${S.cloud.status === 'setup' ? `<p class="dim small center">Cloud save for Studio isn’t switched on yet, so designs are kept in this browser for now.</p>` : ''}`;
        } else if (route === 'designs') {
            const list = (await designs()).filter(d => !q || (d.title || '').toLowerCase().includes(q));
            const f = H.filter || 'all';
            const shown = list.filter(d => f === 'all' || (f === 'video' ? d.kind === 'video' : f === 'pdf' ? d.source && d.source.type === 'pdf' : d.kind !== 'video'));
            inner = `<div class="sec-h"><h1>Your designs</h1><button class="btn primary sm" data-q="design">${S.I('plus')} New design</button></div>
                <div class="seg" id="d-filter">${[['all', 'All'], ['design', 'Designs'], ['pdf', 'PDFs'], ['video', 'Videos']].map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
                ${shown.length ? `<div class="d-grid big">${shown.map(designCard).join('')}</div>` : `<p class="dim">Nothing here yet.</p>`}`;
        } else if (route === 'templates') {
            const cat = H.cat || 'All';
            const list = S.TEMPLATES.filter(t => (cat === 'All' || t.cat === cat) && (!q || (t.name + ' ' + t.tags + ' ' + t.cat).toLowerCase().includes(q)));
            inner = `<div class="sec-h"><h1>Templates</h1></div>
                <div class="seg wrap" id="t-cat">${['All', ...S.TEMPLATE_CATS].map(c => `<button data-c="${c}" class="${cat === c ? 'on' : ''}">${c}</button>`).join('')}</div>
                <div class="tpl-grid big">${list.map(tplCard).join('') || '<p class="dim">No templates match.</p>'}</div>`;
        } else if (route === 'brand') {
            inner = `<div class="sec-h"><h1>Brand kit</h1></div><p class="dim">Your colours, fonts and logos appear in every design’s Brand panel.</p><div class="brand-page glass" id="brand-host"></div>`;
        }
        app.innerHTML = shell(route, inner);
        bind(route);
        S.fillThumbs(app);
        if (route === 'brand') S.panels.brand(S.$('#brand-host'), {}, fakeEditor());
    };
    // The brand panel works outside the editor too.
    const fakeEditor = () => ({ active: () => [], isText: () => false, D: () => ({ w: 1080, h: 1080 }), commit: () => { }, setProp: () => { }, addImage: () => S.toast('Open a design to add your logo.') });

    function bind(route) {
        const app = S.$('#app');
        S.$('#h-q').addEventListener('input', S.debounce(e => {
            H.q = e.target.value;
            const r = route === 'home' || route === 'brand' ? (H.q ? 'designs' : route) : route;
            if (r !== route) { location.hash = '#/' + r; return; }
            H.render(route).then(() => { const i = S.$('#h-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
        }, 250));
        S.$('#h-me').onclick = e => S.editor.menu(e.currentTarget, [
            ['user', (S.cloud.user && S.cloud.user.email) || 'Account', () => { location.href = '/'; }],
            ['layout-grid', 'Back to WebDesks', () => { location.href = '/'; }],
            ['refresh-cw', 'Sync now', async () => { await H.refreshCloud(); S.cloud.flush(); H.render(route); }],
            null,
            ['log-out', 'Sign out', () => S.cloud.signOut()]
        ]);
        S.$("#home").onclick = async e => {
            const q = e.target.closest('[data-q]');
            if (q) return quick(q.dataset.q);
            const t = e.target.closest('[data-tpl-use]');
            if (t) return H.fromTemplate(S.TEMPLATES.find(x => x.id === t.dataset.tplUse));
            const more = e.target.closest('[data-more]');
            if (more) { e.stopPropagation(); return designMenu(more, more.dataset.more, route); }
            const o = e.target.closest('[data-open]');
            if (o) return S.go((o.dataset.kind === 'video' ? '#/video/' : '#/design/') + o.dataset.open);
            const f = e.target.closest('[data-f]'); if (f) { H.filter = f.dataset.f; return H.render(route); }
            const c = e.target.closest('[data-c]'); if (c && route === 'templates') { H.cat = c.dataset.c; return H.render(route); }
        };
        // Drop files anywhere on home.
        const home = S.$('#home');
        home.addEventListener('dragover', e => { e.preventDefault(); home.classList.add('drag'); });
        home.addEventListener('dragleave', e => { if (e.target === home) home.classList.remove('drag'); });
        home.addEventListener('drop', async e => {
            e.preventDefault(); home.classList.remove('drag');
            const f = Array.from(e.dataTransfer.files || []); if (!f.length) return;
            if (/pdf/.test(f[0].type)) return H.importPdf(f[0]);
            if (/^video|^audio/.test(f[0].type)) return H.newVideo(f);
            if (/^image/.test(f[0].type)) return H.editPhoto(f[0]);
        });
    }

    async function designMenu(btn, id, route) {
        const d = (await designs()).find(x => x.id === id);
        S.editor.menu(btn, [
            ['external-link', 'Open', () => S.go((d.kind === 'video' ? '#/video/' : '#/design/') + id)],
            ['pencil', 'Rename', async () => { const n = await S.prompt('Rename', d.title); if (n) { const full = await H.load(id); full.title = n.slice(0, 120); full.updatedAt = Date.now(); await S.db.put('designs', full); S.cloud.push(full); H.render(route); } }],
            ['copy', 'Make a copy', async () => { const full = await H.load(id); const c = Object.assign(JSON.parse(JSON.stringify(full)), { id: S.uid(), title: full.title + ' (copy)', updatedAt: Date.now() }); await S.db.put('designs', c); S.cloud.push(c); H.render(route); }],
            null,
            ['trash-2', 'Delete', async () => { if (await S.confirm('Delete design?', `“${d.title}” will be deleted from this device${S.cloud.user && d.kind !== 'video' ? ' and your account' : ''}.`)) { await H.deleteDesign(id); H.render(route); S.toast('Deleted'); } }]
        ]);
    }

    async function quick(k) {
        if (k === 'design') return customSize();
        if (k === 'pdf') { const f = await S.pickFile('application/pdf,.pdf'); if (f[0]) H.importPdf(f[0]); return; }
        if (k === 'photo') { const f = await S.pickFile('image/*'); if (f[0]) H.editPhoto(f[0]); return; }
        if (k === 'bg') { const f = await S.pickFile('image/*'); if (f[0]) H.editPhoto(f[0], true); return; }
        if (k === 'video') { const f = await S.pickFile('video/*,image/*,audio/*', true); return H.newVideo(f); }
        const s = S.size(k);
        if (s) return H.newDesign(s.w, s.h, { title: 'Untitled ' + s.name.toLowerCase() });
    }
    async function customSize() {
        const v = await S.modal({
            title: 'Create a design', wide: true,
            body: `<div class="size-grid">${S.SIZES.map(s => `<button class="size-opt btn-like" data-s="${s.id}"><span>${S.I(s.icon)}<b>${s.name}</b><small>${s.w} × ${s.h}</small></span></button>`).join('')}</div>
                <div class="row gap"><label class="lbl">Custom size</label><input class="inp sm" id="cw" type="number" value="1080" min="16" max="8000"> × <input class="inp sm" id="ch" type="number" value="1080" min="16" max="8000">
                <select class="inp sm" id="cu"><option value="1">px</option><option value="37.795">cm</option><option value="96">in</option><option value="3.7795">mm</option></select></div>`,
            onOpen: (b, close) => b.addEventListener('click', e => { const s = e.target.closest('[data-s]'); if (s) close({ preset: s.dataset.s }); }),
            actions: [{ label: 'Cancel' }, { label: 'Create custom size', primary: true, value: b => { const u = +S.$('#cu', b).value; return { w: Math.round(+S.$('#cw', b).value * u), h: Math.round(+S.$('#ch', b).value * u) }; } }]
        });
        if (!v) return;
        if (v.preset) { const s = S.size(v.preset); return H.newDesign(s.w, s.h, { title: 'Untitled ' + s.name.toLowerCase() }); }
        const w = S.clamp(v.w || 1080, 16, 8000), h = S.clamp(v.h || 1080, 16, 8000);
        H.newDesign(w, h);
    }
})();
