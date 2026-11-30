// ═══════════════════════════════════════════════════════════════
// PROFILE EDITOR (/profile) — design your link-in-bio page.
//
// Signed-in members (same session as the app, `sb-webdesks-auth`) edit:
// name, username, visibility, tagline, bio, mood, pronouns, location;
// profile picture (upload or emoji) with shape and frame; header (sunset,
// gradient, solid colour, uploaded image or none); theme presets and custom
// colours, fonts, background patterns, button and card styles; links; and
// widgets (links, about, fitness, focus, badges, sounds, Spotify/YouTube,
// Top 8, text boxes).
//
// The live preview is the real renderer (public-desk-render.js) inside a
// sandboxed iframe with scripts off. Saves go straight to public.profiles;
// the database validates every field again (profile_pages migration).
//
// Images are resized and re-encoded in the browser before upload (which also
// strips EXIF data such as GPS location); GIFs under 2 MB upload as-is so
// they keep their animation.
// ═══════════════════════════════════════════════════════════════
(() => {
    const CFG = window.WEBDESKS_SUPABASE || {};
    const R = window.WD_PUBLIC_DESK;
    const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js';
    const $ = s => document.querySelector(s);
    const esc = R.esc;
    const USERNAME = /^[a-z0-9_]{3,24}$/;
    const RESERVED = new Set(['admin', 'administrator', 'root', 'support', 'help', 'api', 'app', 'www', 'mail', 'webdesks', 'login', 'signup', 'settings', 'account', 'tools', 'blog', 'games', 'about', 'privacy', 'terms', 'contact', 'u', 'me', 'null', 'undefined', 'anonymous', 'official', 'staff', 'moderator', 'ads']);
    const AVATARS = ['🙂', '😎', '🦊', '🐼', '🐸', '🦉', '🐙', '🌻', '🌈', '🚀', '⚡', '🎧', '📚', '🧠', '🌙', '🔥', '💖', '👾', '🦋', '🍓'];
    const MOODS = ['😎', '😊', '🥳', '😴', '🤔', '😤', '💪', '🎧', '☕', '🌧️'];
    const uid = () => Math.random().toString(36).slice(2, 9);
    const cp = s => Array.from(String(s || ''));                     // code points, like Postgres char_length

    let sb = null, user = null;
    let st = null;            // { username, is_public, display_name, avatar_emoji, page, stats, member_since }
    let saved = '';           // JSON of the last saved state (dirty check)
    const uploads = new Set(); // files uploaded this session (cleanup on save)

    const loadScript = src => new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load the sign-in library')); document.head.appendChild(s); });

    // ── Boot ───────────────────────────────────────────────────
    async function boot() {
        if (!CFG.url || !CFG.anonKey) return gate('Accounts are switched off', 'Profile pages need a WebDesks account, which isn\'t available on this copy of the site.');
        try {
            await loadScript(SDK);
            sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { storageKey: 'sb-webdesks-auth', flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
            const { data } = await sb.auth.getSession();
            if (!data.session) return gate('Make your page', 'Your own link-in-bio page at <b>webdesks.app/u/you</b>: your links, your colours, your header and picture, plus fitness stats, music and more. Free with a WebDesks account.', true);
            user = data.session.user;
            const { data: row, error } = await sb.from('profiles').select('username, is_public, display_name, avatar_emoji, page, public_stats, created_at').eq('id', user.id).maybeSingle();
            if (error) throw error;
            const r = row || {};
            const page = R.cleanPage(r.page || {});
            st = {
                username: r.username || suggest(r.display_name || user.email.split('@')[0]),
                is_public: r.username ? !!r.is_public : true,
                display_name: r.display_name || '',
                avatar_emoji: r.avatar_emoji || '',
                page,
                stats: r.public_stats || {},
                member_since: r.created_at
            };
            if (!r.page || !Object.keys(r.page).length) st.page.links = [];
            saved = snapshot();
            $('#app').hidden = false; $('#savebar').hidden = false;
            renderEditor(); refresh(); updateSaveState();
        } catch (e) {
            console.error(e);
            gate('Couldn\'t load your page', /page|column/.test(e.message || '') ? 'Profile pages are being switched on — try again in a little while.' : 'Check your connection and try again.');
        }
    }
    function gate(title, text, signin) {
        const g = $('#gate');
        g.innerHTML = `<h1>${esc(title)}</h1><p>${text}</p>${signin ? `<a class="btn primary" href="/login?mode=signup&amp;next=%2Fprofile">Create my free page</a><p style="margin-top:1rem"><a href="/login?next=%2Fprofile">I already have an account</a></p>` : '<a class="btn" href="/">Back to my Desk</a>'}`;
        g.hidden = false;
    }
    const suggest = base => { const b = String(base).toLowerCase().normalize('NFKD').replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 20); return (b.length >= 3 ? b : b + '_page').slice(0, 24); };

    // ── State helpers ──────────────────────────────────────────
    const T = () => st.page.theme;
    function setTheme(k, v, keepPreset) {
        T()[k] = v;
        if (!keepPreset) T().preset = 'custom';
        changed();
    }
    function applyPreset(id) {
        const p = R.PRESETS[id];
        const t = T();
        Object.assign(t, { preset: id, bg: p.bg, card: p.card, text: p.text, accent: p.accent, accent2: p.accent2, font: p.font, pattern: p.pattern, buttons: p.buttons, cards: p.cards, avatar_shape: p.avatar_shape, avatar_frame: p.avatar_frame });
        if (!(t.header === 'image' && st.page.header_url)) t.header = p.header;
        changed(); renderEditor();
    }
    let refreshT;
    function changed() { clearTimeout(refreshT); refreshT = setTimeout(refresh, 120); updateSaveState(); }

    // What gets saved: only known fields, trimmed to the database limits.
    function buildPage() {
        const p = st.page, t = p.theme;
        const theme = {};
        ['preset', 'bg', 'card', 'text', 'accent', 'accent2', 'font', 'pattern', 'header', 'header_size', 'avatar_shape', 'avatar_frame', 'buttons', 'cards', 'align'].forEach(k => { if (t[k]) theme[k] = t[k]; });
        return {
            v: 1, theme,
            avatar_url: p.avatar_url || '', header_url: p.header_url || '',
            tagline: p.tagline.trim(), bio: p.bio.trim(), mood: p.mood.trim(), mood_emoji: cp(p.mood_emoji).slice(0, 8).join(''),
            location: p.location.trim(), pronouns: p.pronouns.trim(),
            links: p.links.map(l => ({ id: l.id, title: l.title.trim(), url: normUrl(l.url), emoji: cp(l.emoji).slice(0, 8).join('') })).filter(l => l.title || l.url),
            widgets: p.widgets.map(w => {
                const x = { id: w.id, type: w.type };
                if (w.title) x.title = w.title.trim();
                if (w.type === 'note') x.text = (w.text || '').trim();
                if (w.type === 'embed') Object.assign(x, { provider: w.provider, kind: w.kind, eid: w.eid });
                if (w.type === 'top8') x.users = w.users || [];
                return x;
            }).filter(w => w.type !== 'embed' || w.eid)
        };
    }
    const snapshot = () => JSON.stringify({ u: st.username, p: st.is_public, n: st.display_name, a: st.avatar_emoji, g: buildPage() });

    // Fitness stats shared only while the Fitness widget is on the page.
    function localFitness() {
        try {
            const f = JSON.parse(localStorage.getItem('wdfit_summary'));
            if (!f || !f.tracks) return null;
            const tracks = {};
            ['strength', 'cardio', 'focus'].forEach(k => { const t = f.tracks[k] || {}; tracks[k] = { level: Math.min(4, Math.max(1, +t.level || 1)), progress: Math.min(1, Math.max(0, +t.progress || 0)) }; });
            return { tracks, streak: +f.streak || 0, week: +f.week || 0, weeks: Array.isArray(f.weeks) ? f.weeks.slice(-8).map(n => Math.max(0, Math.round(+n || 0))) : [], t: +f.t || Date.now() };
        } catch (e) { return null; }
    }
    function statsForSave(page) {
        const s = { ...(st.stats || {}) };
        if (page.widgets.some(w => w.type === 'fitness')) { const f = localFitness(); if (f) s.fitness = f; } else delete s.fitness;
        return s;
    }

    // ── URL helpers ────────────────────────────────────────────
    function normUrl(raw) {
        let u = String(raw || '').trim();
        if (!u) return '';
        if (/^[^\s@/:]+@[^\s@/]+\.[a-z]{2,}$/i.test(u)) u = 'mailto:' + u;
        else if (!/^[a-z][a-z0-9+.-]*:/i.test(u) && /^[^\s/]+\.[a-z]{2,}/i.test(u)) u = 'https://' + u;
        return R.safeUrl(u);
    }

    // ── Preview ────────────────────────────────────────────────
    function refresh() {
        const page = buildPage();
        const desk = { username: st.username || 'you', display_name: st.display_name || st.username || 'You', avatar_emoji: st.avatar_emoji, stats: statsForSave(page), page, member_since: st.member_since };
        const out = R.render(desk, { preview: true });
        $('#preview').srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${out.fonts ? `<link rel="stylesheet" href="${esc(out.fonts)}">` : ''}<style>${R.STYLES}</style><style>${out.css}</style></head><body><div class="pp-top"><a>🗂️ WebDesks</a><a>Make your own page</a></div>${out.body}</body></html>`;
        $('#live-line').innerHTML = st.is_public && USERNAME.test(st.username) ? `Your page: <a href="/u/${esc(st.username)}" target="_blank" rel="noopener">webdesks.app/u/${esc(st.username)}</a>` : 'Your page is private.';
    }

    // ── Editor UI ──────────────────────────────────────────────
    const chips = (key, list, cur, labels = {}) => `<div class="chips" data-chips="${key}">${list.map(v => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${v === cur}">${esc(labels[v] || v[0].toUpperCase() + v.slice(1))}</button>`).join('')}</div>`;
    // Inputs get a real <label>; groups of chip buttons get a plain box (a label would forward stray clicks to the first chip).
    const field = (label, html, hint) => { const tag = /data-chips|class="chips"/.test(html) ? 'div' : 'label'; return `<${tag} class="f"><span>${label}</span>${html}${hint ? `<small>${hint}</small>` : ''}</${tag}>`; };
    const section = (id, title, sub, body, open) => `<details class="pe-card" id="sec-${id}" ${open ? 'open' : ''}><summary><h2>${title}</h2><small>${sub}</small></summary><div class="pe-body">${body}</div></details>`;

    function renderEditor() {
        const p = st.page, t = p.theme;
        const openIds = new Set([...document.querySelectorAll('.pe-card[open]')].map(d => d.id));
        const isOpen = id => openIds.size ? openIds.has('sec-' + id) : id === 'basics';
        const bgPreview = id => { const x = R.PRESETS[id]; return `background:linear-gradient(135deg, ${x.accent}, ${x.accent2}) top/100% 45% no-repeat, ${x.bg}`; };
        $('#editor').innerHTML = [
            section('basics', 'Basics', 'Name, link and bio', `
                <div class="row2">
                    ${field('Display name', `<input data-k="display_name" maxlength="60" value="${esc(st.display_name)}" placeholder="Your name">`)}
                    ${field('Your link', `<div class="user-in"><span>webdesks.app/u/</span><input data-k="username" maxlength="24" value="${esc(st.username)}" autocapitalize="off" spellcheck="false"></div>`, '<span id="user-hint">3–24 lowercase letters, numbers or _</span>')}
                </div>
                ${field('Tagline', `<input data-p="tagline" maxlength="80" value="${esc(p.tagline)}" placeholder="Designer · runner · coffee first">`)}
                ${field('About me', `<textarea data-p="bio" maxlength="500" placeholder="A little about you…">${esc(p.bio)}</textarea>`, 'Shows in the “About me” widget.')}
                <div class="row3">
                    ${field('Pronouns', `<input data-p="pronouns" maxlength="20" value="${esc(p.pronouns)}" placeholder="optional">`)}
                    ${field('Location', `<input data-p="location" maxlength="40" value="${esc(p.location)}" placeholder="optional">`)}
                    ${field('Mood', `<input data-p="mood" maxlength="40" value="${esc(p.mood)}" placeholder="chillin'">`)}
                </div>
                <div class="emojis" data-mood-emojis>${MOODS.map(e => `<button type="button" data-mood="${e}" aria-pressed="${p.mood_emoji === e}" title="Mood emoji">${e}</button>`).join('')}</div>
                <label class="switch"><input type="checkbox" data-k="is_public" ${st.is_public ? 'checked' : ''}> Make my page public</label>`, isOpen('basics')),

            section('look', 'Picture & header', 'Make it yours', `
                <div class="f"><span>Profile picture</span>
                    <div class="media">
                        <div class="thumb" style="${p.avatar_url ? `background-image:url('${esc(p.avatar_url)}')` : ''}">${p.avatar_url ? '' : esc(st.avatar_emoji || '🙂')}</div>
                        <div>
                            <label class="btn">📷 Upload photo or GIF<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-upload="avatar" hidden></label>
                            ${p.avatar_url ? '<button type="button" class="btn small" data-remove="avatar">Remove</button>' : ''}
                            <div class="emojis">${AVATARS.map(e => `<button type="button" data-avatar="${e}" title="Use ${e}">${e}</button>`).join('')}</div>
                        </div>
                    </div>
                </div>
                ${field('Picture shape', chips('avatar_shape', R.PICK.avatar_shape, t.avatar_shape))}
                ${field('Picture frame', chips('avatar_frame', R.PICK.avatar_frame, t.avatar_frame))}
                <div class="f"><span>Header</span>
                    ${chips('header', R.PICK.header, t.header, { sunset: 'Sunset', gradient: 'Gradient', solid: 'Solid colour', image: 'My image', none: 'None' })}
                    <div class="media" style="margin-top:.6rem" ${t.header === 'image' ? '' : 'hidden'}>
                        <div class="thumb wide" style="${p.header_url ? `background-image:url('${esc(p.header_url)}')` : ''}">${p.header_url ? '' : '🖼️'}</div>
                        <label class="btn">⬆ Upload header<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-upload="header" hidden></label>
                        ${p.header_url ? '<button type="button" class="btn small" data-remove="header">Remove</button>' : ''}
                    </div>
                </div>
                ${field('Header height', chips('header_size', R.PICK.header_size, t.header_size, { sm: 'Short', md: 'Medium', lg: 'Tall' }))}
                <p class="hint">Uploads: JPG, PNG, WebP or GIF up to 8 MB. Photos are resized and their hidden data (like GPS location) is removed. Only post images you have the right to share.</p>`, isOpen('look')),

            section('theme', 'Theme', 'Colours, fonts & vibe', `
                <div class="f"><span>Start from a theme</span><div class="presets">${Object.entries(R.PRESETS).map(([id, x]) => `<button type="button" class="preset" data-preset="${id}" aria-pressed="${t.preset === id}"><i style="${bgPreview(id)}"></i><b>${esc(x.label)}</b></button>`).join('')}</div></div>
                <div class="f"><span>Colours</span><div class="colors">${[['bg', 'Page'], ['card', 'Boxes'], ['text', 'Text'], ['accent', 'Accent'], ['accent2', 'Accent 2']].map(([k, l]) => `<label class="color">${l}<input type="color" data-color="${k}" value="${esc(t[k])}"></label>`).join('')}</div></div>
                ${field('Font', `<div class="chips" data-chips="font">${Object.entries(R.FONTS).map(([k, f]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${t.font === k}" style="font-family:${f.head};${f.small ? 'font-size:.65rem' : ''}">${esc(f.label)}</button>`).join('')}</div>`)}
                ${field('Background pattern', chips('pattern', R.PATTERNS, t.pattern))}
                ${field('Link buttons', chips('buttons', R.PICK.buttons, t.buttons))}
                ${field('Boxes', chips('cards', R.PICK.cards, t.cards, { retro: 'Retro (2006)' }))}
                ${field('Alignment', chips('align', R.PICK.align, t.align))}`, isOpen('theme')),

            section('links', 'Links', `${p.links.length}/24`, `
                <div class="items" id="links">${p.links.map((l, i) => linkRow(l, i)).join('') || '<p class="hint">No links yet. Add your socials, shop, portfolio, playlist…</p>'}</div>
                <div class="add-row"><button type="button" class="btn" data-add-link ${p.links.length >= 24 ? 'disabled' : ''}>＋ Add link</button></div>
                <p class="hint">Links open in a new tab and show their web address, so visitors always know where they're going. Only web (https://) and email links are allowed.</p>`, isOpen('links')),

            section('widgets', 'Widgets', `${p.widgets.length}/12 · drag order with ↑ ↓`, `
                <div class="items" id="widgets">${p.widgets.map((w, i) => widgetRow(w, i)).join('')}</div>
                <div class="add-row">
                    <select id="add-widget" aria-label="Widget to add">${Object.entries(R.WIDGETS).map(([k, x]) => `<option value="${k}" ${x.one && p.widgets.some(w => w.type === k) ? 'disabled' : ''}>${esc(x.label)}</option>`).join('')}</select>
                    <button type="button" class="btn" data-add-widget ${p.widgets.length >= 12 ? 'disabled' : ''}>＋ Add widget</button>
                </div>`, isOpen('widgets'))
        ].join('');
    }

    function linkRow(l, i) {
        const ok = !l.url || normUrl(l.url);
        return `<div class="item" data-link="${i}">
            <div class="link-grid">
                <input class="emo" data-l="emoji" value="${esc(l.emoji)}" placeholder="🔗" aria-label="Emoji" maxlength="8">
                <input data-l="title" value="${esc(l.title)}" placeholder="Title" maxlength="60" aria-label="Link title">
                <input class="url ${ok ? '' : 'bad'}" data-l="url" value="${esc(l.url)}" placeholder="instagram.com/you" maxlength="500" aria-label="Link address" inputmode="url" autocapitalize="off" spellcheck="false">
                <span style="display:flex;gap:.3rem"><button type="button" class="ib" data-move="-1" aria-label="Move up">↑</button><button type="button" class="ib" data-move="1" aria-label="Move down">↓</button><button type="button" class="ib" data-del aria-label="Delete link">✕</button></span>
            </div>
            ${ok ? '' : '<p class="hint err">That isn\'t a web or email address.</p>'}
        </div>`;
    }

    function widgetRow(w, i) {
        const x = R.WIDGETS[w.type];
        let body = '';
        if (w.type === 'links') body = '<p class="hint">Shows the links from the Links section.</p>';
        if (w.type === 'about') body = '<p class="hint">Shows your “About me” text from Basics.</p>';
        if (w.type === 'focus' || w.type === 'badges' || w.type === 'sounds') body = '<p class="hint">From your Desk — kept up to date automatically when you use WebDesks.</p>';
        if (w.type === 'fitness') { const f = localFitness(); body = `<p class="hint ${f ? 'ok' : ''}">${f ? `Shares your Strength / Cardio / Focus levels, streak and weekly workout minutes (not meals, weight or sleep). Updated when you save.` : 'Log a workout in <a href="/fitness/">Fitness</a> on this device, then save again to share your levels.'}</p>`; }
        if (w.type === 'note') body = `${field('Title', `<input data-w="title" maxlength="40" value="${esc(w.title || '')}" placeholder="Now / Currently / Favourite things">`)}${field('Text', `<textarea data-w="text" maxlength="600">${esc(w.text || '')}</textarea>`)}`;
        if (w.type === 'embed') body = `${field('Spotify or YouTube link', `<input data-w="src" value="${esc(w._src || (w.eid ? (w.provider === 'spotify' ? `https://open.spotify.com/${w.kind}/${w.eid}` : `https://youtu.be/${w.eid}`) : ''))}" placeholder="https://open.spotify.com/track/… or https://youtu.be/…" autocapitalize="off" spellcheck="false">`)}<p class="hint ${w.eid ? 'ok' : 'err'}" data-embed-hint>${w.eid ? `✓ ${w.provider === 'spotify' ? 'Spotify ' + w.kind : 'YouTube video'}` : 'Paste a Spotify or YouTube link.'}</p>${field('Title (optional)', `<input data-w="title" maxlength="40" value="${esc(w.title || '')}" placeholder="Profile song">`)}`;
        if (w.type === 'top8') body = `${field('Usernames', `<input data-w="users" value="${esc((w.users || []).join(', '))}" placeholder="sam, priya_k, jordan" autocapitalize="off" spellcheck="false">`, 'Up to 8 WebDesks usernames, separated by commas.')}${field('Title (optional)', `<input data-w="title" maxlength="40" value="${esc(w.title || '')}" placeholder="Top 8">`)}`;
        return `<div class="item" data-widget="${i}"><div class="item-top"><b>${esc(x.label)}</b><button type="button" class="ib" data-move="-1" aria-label="Move up">↑</button><button type="button" class="ib" data-move="1" aria-label="Move down">↓</button><button type="button" class="ib" data-del aria-label="Remove widget">✕</button></div>${body}</div>`;
    }

    // ── Events ─────────────────────────────────────────────────
    document.addEventListener('input', e => {
        const el = e.target;
        if (!st) return;
        if (el.dataset.k === 'display_name') { st.display_name = el.value; changed(); }
        else if (el.dataset.k === 'username') { el.value = el.value.toLowerCase().replace(/[^a-z0-9_]/g, ''); st.username = el.value; userHint(); changed(); }
        else if (el.dataset.p) { st.page[el.dataset.p] = el.value; changed(); }
        else if (el.dataset.color) { setTheme(el.dataset.color, el.value); document.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', 'false')); }
        else if (el.dataset.l) {
            const i = +el.closest('[data-link]').dataset.link, l = st.page.links[i];
            l[el.dataset.l] = el.value;
            if (el.dataset.l === 'url') { const ok = !el.value || normUrl(el.value); el.classList.toggle('bad', !ok); }
            changed();
        } else if (el.dataset.w) {
            const i = +el.closest('[data-widget]').dataset.widget, w = st.page.widgets[i];
            if (el.dataset.w === 'src') {
                w._src = el.value;
                const m = R.parseEmbed(el.value);
                Object.assign(w, m || { provider: '', kind: '', eid: '' });
                const h = el.closest('.item').querySelector('[data-embed-hint]');
                h.className = 'hint ' + (m ? 'ok' : 'err');
                h.textContent = m ? `✓ ${m.provider === 'spotify' ? 'Spotify ' + m.kind : 'YouTube video'}` : 'Paste a Spotify or YouTube link (open.spotify.com/… or youtube.com/…).';
            } else if (el.dataset.w === 'users') {
                w.users = el.value.toLowerCase().split(/[\s,]+/).map(s => s.replace(/^@/, '')).filter(s => USERNAME.test(s)).slice(0, 8);
            } else w[el.dataset.w] = el.value;
            changed();
        }
    });
    document.addEventListener('change', e => {
        const el = e.target;
        if (el.dataset.k === 'is_public') { st.is_public = el.checked; changed(); }
        if (el.dataset.upload && el.files[0]) upload(el.dataset.upload, el.files[0]).finally(() => { el.value = ''; });
        if (el.dataset.l === 'url' && el.value) { const n = normUrl(el.value); if (n && n !== el.value) { el.value = n; st.page.links[+el.closest('[data-link]').dataset.link].url = n; changed(); } }
    });
    document.addEventListener('click', e => {
        const b = e.target.closest('button, [data-view]');
        if (!b || !st && !b.dataset.view) return;
        if (b.dataset.view) { document.body.dataset.view = b.dataset.view; document.querySelectorAll('.pe-tabs button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
        const group = b.closest('[data-chips]');
        if (group) { setTheme(group.dataset.chips, b.dataset.v, true); renderEditor(); return; }
        if (b.dataset.preset) return applyPreset(b.dataset.preset);
        if (b.dataset.avatar) { st.avatar_emoji = b.dataset.avatar; st.page.avatar_url = ''; changed(); renderEditor(); return; }
        if (b.dataset.mood) { st.page.mood_emoji = st.page.mood_emoji === b.dataset.mood ? '' : b.dataset.mood; changed(); renderEditor(); return; }
        if (b.dataset.remove) { st.page[b.dataset.remove + '_url'] = ''; if (b.dataset.remove === 'header' && T().header === 'image') T().header = 'gradient'; changed(); renderEditor(); return; }
        if (b.hasAttribute('data-add-link')) { st.page.links.push({ id: 'l' + uid(), title: '', url: '', emoji: '' }); changed(); renderEditor(); const last = [...document.querySelectorAll('[data-link] [data-l=title]')].pop(); last && last.focus(); return; }
        if (b.hasAttribute('data-add-widget')) {
            const type = $('#add-widget').value;
            st.page.widgets.push({ id: type.slice(0, 6) + '-' + uid(), type, users: type === 'top8' ? [] : undefined });
            changed(); renderEditor(); return;
        }
        const item = b.closest('[data-link], [data-widget]');
        if (item && (b.dataset.move || b.hasAttribute('data-del'))) {
            const list = item.dataset.link !== undefined ? st.page.links : st.page.widgets;
            const i = +(item.dataset.link ?? item.dataset.widget);
            if (b.hasAttribute('data-del')) list.splice(i, 1);
            else { const j = i + +b.dataset.move; if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]]; }
            changed(); renderEditor();
        }
    });
    function userHint() {
        const h = $('#user-hint'); if (!h) return;
        const u = st.username;
        h.textContent = !USERNAME.test(u) ? '3–24 lowercase letters, numbers or _' : RESERVED.has(u) ? 'That name is reserved — try another.' : `webdesks.app/u/${u}`;
        h.style.color = !USERNAME.test(u) || RESERVED.has(u) ? '#ff8a95' : '';
    }

    // ── Uploads ────────────────────────────────────────────────
    const msg = (text, kind) => { const m = $('#save-msg'); m.textContent = text; m.className = 'msg ' + (kind || ''); };
    async function sniff(file) {
        const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg';
        if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
        if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
        if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
        return '';
    }
    async function reencode(file, kind) {
        const url = URL.createObjectURL(file);
        try {
            const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('That image couldn\'t be read.')); i.src = url; });
            const [W, H] = kind === 'avatar' ? [512, 512] : [1500, 500];
            const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
            const sw = W / scale, sh = H / scale, sx = (img.naturalWidth - sw) / 2, sy = (img.naturalHeight - sh) / 2;
            const c = document.createElement('canvas'); c.width = W; c.height = H;
            c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
            let blob = await new Promise(ok => c.toBlob(ok, 'image/webp', .86));
            if (!blob || blob.type !== 'image/webp') blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .88));
            return blob;
        } finally { URL.revokeObjectURL(url); }
    }
    async function upload(kind, file) {
        const type = await sniff(file);
        if (!type) return msg('Use a JPG, PNG, WebP or GIF image.', 'err');
        if (file.size > 8 * 1024 * 1024) return msg('That image is over 8 MB — try a smaller one.', 'err');
        msg(kind === 'avatar' ? 'Uploading your picture…' : 'Uploading your header…');
        try {
            const keepGif = type === 'image/gif' && file.size <= 2 * 1024 * 1024;
            const blob = keepGif ? file : await reencode(file, kind);
            if (blob.size > 2 * 1024 * 1024) return msg('That image is still over 2 MB after resizing — try another.', 'err');
            const ext = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/png': 'png' }[blob.type || type] || 'jpg';
            const path = `${user.id}/${kind}-${Date.now().toString(36)}.${ext}`;
            const { error } = await sb.storage.from('profile-media').upload(path, blob, { contentType: blob.type || type, cacheControl: '31536000', upsert: false });
            if (error) throw error;
            const { data } = sb.storage.from('profile-media').getPublicUrl(path);
            uploads.add(path);
            st.page[kind + '_url'] = data.publicUrl;
            if (kind === 'header') T().header = 'image';
            changed(); renderEditor();
            msg('Uploaded — press Save & publish to keep it.', '');
        } catch (e) {
            console.error(e);
            msg(/bucket|not found/i.test(e.message || '') ? 'Picture uploads are being switched on — try again soon.' : 'Upload failed. Check your connection and try again.', 'err');
        }
    }
    // After a save, delete my uploads that the page no longer uses.
    async function cleanup(page) {
        try {
            const keep = new Set([page.avatar_url, page.header_url].filter(Boolean).map(u => u.split('/profile-media/')[1]));
            const { data } = await sb.storage.from('profile-media').list(user.id, { limit: 100 });
            const old = (data || []).map(f => `${user.id}/${f.name}`).filter(p => !keep.has(p));
            if (old.length) await sb.storage.from('profile-media').remove(old);
        } catch (e) { /* best effort */ }
    }

    // ── Save ───────────────────────────────────────────────────
    function updateSaveState() {
        if (!st) return;
        const dirty = snapshot() !== saved;
        $('#save-btn').disabled = false;
        $('#save-btn').textContent = dirty ? 'Save & publish' : 'Saved ✓';
        const v = $('#view-btn');
        v.hidden = !(st.is_public && USERNAME.test(st.username));
        v.href = '/u/' + st.username;
        if (dirty && !/Upload|Saving/.test($('#save-msg').textContent)) msg('Unsaved changes.');
    }
    $('#save-btn').addEventListener('click', async () => {
        if (!st) return;
        const u = st.username;
        if (!USERNAME.test(u)) return msg('Pick a link name: 3–24 lowercase letters, numbers or _.', 'err');
        if (RESERVED.has(u)) return msg('That link name is reserved — try another.', 'err');
        const bad = st.page.links.find(l => (l.title.trim() || l.url.trim()) && (!l.title.trim() || !normUrl(l.url)));
        if (bad) return msg(`Fix the link “${bad.title || bad.url}” — it needs a title and a web or email address.`, 'err');
        if (st.page.widgets.some(w => w.type === 'embed' && !w.eid)) return msg('A song/video widget needs a Spotify or YouTube link (or remove it).', 'err');
        const page = buildPage();
        const btn = $('#save-btn'); btn.disabled = true; btn.textContent = 'Saving…'; msg('Saving…');
        try {
            const row = { id: user.id, username: u, is_public: st.is_public, display_name: st.display_name.trim() || null, avatar_emoji: st.avatar_emoji || null, page, public_stats: statsForSave(page), public_updated_at: new Date().toISOString() };
            const { error } = await sb.from('profiles').upsert(row, { onConflict: 'id' });
            if (error) throw error;
            st.stats = row.public_stats;
            saved = snapshot();
            msg(st.is_public ? `Live at webdesks.app/u/${u} 🎉` : 'Saved. Your page is private.', 'ok');
            cleanup(page);
        } catch (e) {
            console.error(e);
            msg(e.code === '23505' ? 'That link name is taken — try another.' : e.code === '23514' ? `Couldn't save: ${e.message}` : 'Couldn\'t save right now. Check your connection and try again.', 'err');
        }
        updateSaveState();
    });
    window.addEventListener('beforeunload', e => { if (st && snapshot() !== saved) { e.preventDefault(); e.returnValue = ''; } });

    boot();
})();
