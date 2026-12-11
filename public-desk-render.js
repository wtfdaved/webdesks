// Renders a profile page (webdesks.app/u/<username>) — v0.38.
//
// Shared by the server (lib/public-desk-page.js), the browser fallback
// (u.html) and the live preview in the profile editor (profile.html), so all
// three always match. Needs desk-badges.js.
//
// SAFETY: members design their page from fixed options only. Every value
// that reaches HTML or CSS is re-checked here even though the database
// already validated it (supabase/migrations/20261201120000_profile_pages.sql):
// colours must be #rrggbb, fonts/patterns/styles come from the tables below,
// links must be http(s) or mailto, images must be the member's own uploads,
// embeds are rebuilt from a validated Spotify/YouTube id. All text is escaped.
(function (root) {
    const B = typeof module !== 'undefined' && module.exports ? require('./desk-badges.js') : root.WD_BADGES;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const HEX = /^#[0-9a-fA-F]{6}$/;
    const ID = /^[a-z0-9-]{1,24}$/;
    const USER = /^[a-z0-9_]{3,24}$/;
    const IMG = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/profile-media\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/;
    const DESK_NAMES = { dev: '💻 Developer Desk', student: '🎓 Student Desk', remote: '🏠 Remote Work Desk' };

    // ── Design options ──────────────────────────────────────────
    const FONTS = {
        inter:  { label: 'Clean', head: "'Inter', system-ui, sans-serif", body: "'Inter', system-ui, sans-serif", g: 'Inter:wght@400;600;800' },
        barlow: { label: 'Sunset', head: "'Barlow Condensed', 'Arial Narrow', sans-serif", body: "'Inter', system-ui, sans-serif", g: 'Barlow+Condensed:ital,wght@1,700;1,800&family=Inter:wght@400;600;800', upper: true, italic: true },
        comic:  { label: 'Comic', head: "'Comic Neue', 'Comic Sans MS', cursive", body: "'Comic Neue', 'Comic Sans MS', cursive", g: 'Comic+Neue:wght@400;700' },
        pixel:  { label: 'Pixel', head: "'Press Start 2P', monospace", body: "'VT323', monospace", g: 'Press+Start+2P&family=VT323', small: true, bodyBig: true },
        serif:  { label: 'Classic', head: "'Playfair Display', Georgia, serif", body: "Georgia, 'Times New Roman', serif", g: 'Playfair+Display:wght@700;900' },
        mono:   { label: 'Code', head: "'Space Mono', monospace", body: "'Space Mono', monospace", g: 'Space+Mono:wght@400;700' },
        script: { label: 'Script', head: "'Pacifico', cursive", body: "'Inter', system-ui, sans-serif", g: 'Pacifico&family=Inter:wght@400;600;800' },
        hand:   { label: 'Handwritten', head: "'Caveat', cursive", body: "'Patrick Hand', 'Comic Sans MS', cursive", g: 'Caveat:wght@700&family=Patrick+Hand', big: true }
    };
    const PATTERNS = ['none', 'dots', 'grid', 'stars', 'checker', 'stripes', 'hearts', 'glitter', 'waves'];
    const PICK = {
        header: ['sunset', 'gradient', 'solid', 'image', 'none'],
        header_size: ['sm', 'md', 'lg'],
        avatar_shape: ['circle', 'rounded', 'square', 'hexagon', 'star', 'blob'],
        avatar_frame: ['none', 'ring', 'glow', 'polaroid', 'double'],
        buttons: ['pill', 'rounded', 'square', 'outline', 'retro', 'glass'],
        cards: ['solid', 'glass', 'outline', 'retro'],
        align: ['center', 'left'],
        motion: ['on', 'off']
    };
    const PRESETS = {
        sunset:    { label: '🌅 Sunset', bg: '#14081f', card: '#1f0d2e', text: '#fff5fa', accent: '#ff3d8b', accent2: '#ffb02e', font: 'barlow', pattern: 'none', header: 'sunset', buttons: 'pill', cards: 'glass', avatar_shape: 'circle', avatar_frame: 'glow' },
        myspace:   { label: '🧑‍🤝‍🧑 2006', bg: '#dbe4f3', card: '#ffffff', text: '#1d2433', accent: '#003399', accent2: '#ff9933', font: 'inter', pattern: 'none', header: 'gradient', buttons: 'square', cards: 'retro', avatar_shape: 'square', avatar_frame: 'polaroid' },
        y2k:       { label: '💖 Y2K Glitter', bg: '#ffd1f0', card: '#fff0fa', text: '#4a0b4a', accent: '#ff2fb3', accent2: '#7a5cff', font: 'comic', pattern: 'glitter', header: 'gradient', buttons: 'retro', cards: 'outline', avatar_shape: 'star', avatar_frame: 'double' },
        midnight:  { label: '🌙 Midnight', bg: '#0b1020', card: '#141b33', text: '#e6ebff', accent: '#7c9cff', accent2: '#b48cff', font: 'inter', pattern: 'stars', header: 'gradient', buttons: 'rounded', cards: 'glass', avatar_shape: 'rounded', avatar_frame: 'ring' },
        matcha:    { label: '🍵 Matcha', bg: '#eef3e2', card: '#ffffff', text: '#2c3a1f', accent: '#5c8a3a', accent2: '#c4a962', font: 'serif', pattern: 'dots', header: 'solid', buttons: 'pill', cards: 'solid', avatar_shape: 'blob', avatar_frame: 'none' },
        terminal:  { label: '💾 Terminal', bg: '#050805', card: '#0b120b', text: '#9dff9a', accent: '#39ff14', accent2: '#00e5ff', font: 'mono', pattern: 'grid', header: 'none', buttons: 'square', cards: 'outline', avatar_shape: 'square', avatar_frame: 'ring' },
        ocean:     { label: '🌊 Ocean', bg: '#e6f4fb', card: '#ffffff', text: '#0b2a3c', accent: '#0077b6', accent2: '#00b4d8', font: 'inter', pattern: 'waves', header: 'gradient', buttons: 'pill', cards: 'solid', avatar_shape: 'circle', avatar_frame: 'ring' },
        paper:     { label: '📄 Paper', bg: '#faf7f2', card: '#ffffff', text: '#1c1c1c', accent: '#1c1c1c', accent2: '#c2410c', font: 'serif', pattern: 'none', header: 'none', buttons: 'outline', cards: 'outline', avatar_shape: 'circle', avatar_frame: 'none' },
        bubblegum: { label: '🍬 Bubblegum', bg: '#fff4fb', card: '#ffffff', text: '#3b1d4a', accent: '#ff6fb5', accent2: '#6ec8ff', font: 'hand', pattern: 'hearts', header: 'gradient', buttons: 'pill', cards: 'solid', avatar_shape: 'blob', avatar_frame: 'polaroid' }
    };
    const WIDGETS = {
        links:   { label: '🔗 Links', one: true },
        about:   { label: '👋 About me', one: true },
        fitness: { label: '💪 Fitness stats', one: true },
        focus:   { label: '🏙️ Focus Town & streaks', one: true },
        badges:  { label: '🏅 Badges', one: true },
        sounds:  { label: '🎧 Favourite focus sounds', one: true },
        embed:   { label: '🎵 Song or video (Spotify, YouTube, SoundCloud, Apple Music, Vimeo)' },
        countdown: { label: '⏳ Countdown (launch, drop, event)' },
        top8:    { label: '⭐ Top 8 friends', one: true },
        note:    { label: '📝 Text box' }
    };

    // ── Sanitizing (defence in depth) ───────────────────────────
    const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
    const realDay = v => { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return ''; const d = new Date(v + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === v ? v : ''; };
    // Is a link inside its show-from / show-until dates? (UTC days, like the database.)
    const liveOn = (l, day) => (!l.from || l.from <= day) && (!l.until || l.until >= day);
    function safeUrl(u) {
        if (typeof u !== 'string' || u.length > 500 || /[\s<>"'`\\]/.test(u)) return '';
        if (/^mailto:[^@/]+@[A-Za-z0-9.-]+$/.test(u)) return u;
        try {
            const x = new URL(u);
            if ((x.protocol !== 'https:' && x.protocol !== 'http:') || x.username || x.password) return '';
            return x.href;
        } catch (e) { return ''; }
    }
    function cleanPage(p) {
        p = p && typeof p === 'object' && !Array.isArray(p) ? p : {};
        const t0 = p.theme && typeof p.theme === 'object' ? p.theme : {};
        const preset = PRESETS[t0.preset] ? t0.preset : (Object.keys(t0).length ? 'custom' : 'sunset');
        const base = PRESETS[preset] || PRESETS.sunset;
        const t = { preset };
        ['bg', 'card', 'text', 'accent', 'accent2'].forEach(k => { t[k] = HEX.test(t0[k]) ? t0[k] : base[k]; });
        t.font = FONTS[t0.font] ? t0.font : base.font;
        t.pattern = PATTERNS.includes(t0.pattern) ? t0.pattern : base.pattern;
        Object.entries(PICK).forEach(([k, list]) => { t[k] = list.includes(t0[k]) ? t0[k] : (base[k] && list.includes(base[k]) ? base[k] : list[0]); });
        if (!PICK.header_size.includes(t0.header_size)) t.header_size = 'md';
        if (!PICK.align.includes(t0.align)) t.align = 'center';
        if (!PICK.motion.includes(t0.motion)) t.motion = 'on';
        const out = {
            theme: t,
            avatar_url: IMG.test(p.avatar_url || '') ? p.avatar_url : '',
            header_url: IMG.test(p.header_url || '') ? p.header_url : '',
            tagline: str(p.tagline, 80), bio: str(p.bio, 500), mood: str(p.mood, 40), mood_emoji: str(p.mood_emoji, 8),
            location: str(p.location, 40), pronouns: str(p.pronouns, 20),
            noindex: p.noindex === true,
            links: (Array.isArray(p.links) ? p.links : []).slice(0, 24)
                .map(l => l && ({ id: ID.test(l.id) ? l.id : 'l' + Math.random().toString(36).slice(2, 8), title: str(l.title, 60), url: safeUrl(l.url), emoji: str(l.emoji, 8),
                    featured: l.featured === true, style: l.style === 'icon' ? 'icon' : 'button', from: realDay(l.from), until: realDay(l.until) }))
                .filter(l => l && l.title && l.url),
            widgets: (Array.isArray(p.widgets) ? p.widgets : []).slice(0, 12).map(w => {
                if (!w || !WIDGETS[w.type] || !ID.test(w.id || '')) return null;
                const x = { id: w.id, type: w.type, title: str(w.title, 40), text: str(w.text, 600) };
                if (w.type === 'embed') {
                    if (w.provider === 'spotify' && ['track', 'album', 'playlist', 'episode', 'show', 'artist'].includes(w.kind) && /^[A-Za-z0-9]{22}$/.test(w.eid || '')) Object.assign(x, { provider: 'spotify', kind: w.kind, eid: w.eid });
                    else if (w.provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(w.eid || '')) Object.assign(x, { provider: 'youtube', kind: 'video', eid: w.eid });
                    else if (w.provider === 'soundcloud' && ['track', 'set'].includes(w.kind) && /^[a-z0-9_-]{1,60}\/(sets\/)?[a-z0-9_-]{1,120}$/.test(w.eid || '')) Object.assign(x, { provider: 'soundcloud', kind: w.kind, eid: w.eid });
                    else if (w.provider === 'applemusic' && ['album', 'playlist'].includes(w.kind) && /^[a-z]{2}\/(album|playlist)\/[a-z0-9-]{1,100}\/([0-9]{1,15}|pl\.[A-Za-z0-9-]{8,60})$/.test(w.eid || '')) Object.assign(x, { provider: 'applemusic', kind: w.kind, eid: w.eid });
                    else if (w.provider === 'vimeo' && /^[0-9]{6,12}$/.test(w.eid || '')) Object.assign(x, { provider: 'vimeo', kind: 'video', eid: w.eid });
                    else return null;
                }
                if (w.type === 'countdown') {
                    const d = typeof w.date === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(w.date) ? new Date(w.date) : null;
                    if (!d || isNaN(d)) return null;
                    x.date = d.toISOString();
                }
                if (w.type === 'top8') x.users = (Array.isArray(w.users) ? w.users : []).filter(u => USER.test(u)).slice(0, 8);
                return x;
            }).filter(Boolean)
        };
        // A page that has never been designed shows the classic Public Desk.
        if (!Array.isArray(p.widgets)) out.widgets = [{ id: 'links', type: 'links' }, { id: 'about', type: 'about' }, { id: 'focus', type: 'focus' }, { id: 'badges', type: 'badges' }, { id: 'sounds', type: 'sounds' }];
        return out;
    }

    // Parse what a member pastes into "Song or video" → widget fields, or null.
    function parseEmbed(input) {
        const s = String(input || '').trim();
        let m = s.match(/^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{22})/);
        if (m) return { provider: 'spotify', kind: m[1], eid: m[2] };
        m = s.match(/^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]{22})$/);
        if (m) return { provider: 'spotify', kind: m[1], eid: m[2] };
        m = s.match(/^https:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
        if (m) return { provider: 'youtube', kind: 'video', eid: m[1] };
        m = s.match(/^https:\/\/(?:www\.|m\.)?soundcloud\.com\/([a-z0-9_-]{1,60})\/(sets\/)?([a-z0-9_-]{1,120})\/?(?:[?#].*)?$/i);
        if (m && !['you', 'discover', 'stream', 'upload', 'search'].includes(m[1].toLowerCase())) return { provider: 'soundcloud', kind: m[2] ? 'set' : 'track', eid: `${m[1]}/${m[2] || ''}${m[3]}`.toLowerCase() };
        m = s.match(/^https:\/\/(?:embed\.)?music\.apple\.com\/([a-z]{2})\/(album|playlist)\/([^/?#]*)\/([0-9]{1,15}|pl\.[A-Za-z0-9-]{8,60})/);
        if (m) return { provider: 'applemusic', kind: m[2], eid: `${m[1]}/${m[2]}/${(m[3].toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'music')}/${m[4]}` };
        m = s.match(/^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?([0-9]{6,12})(?:[/?#]|$)/);
        if (m) return { provider: 'vimeo', kind: 'video', eid: m[1] };
        return null;
    }

    // ── Colour helpers ──────────────────────────────────────────
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
    const ink = h => lum(h) > .42 ? '#111111' : '#ffffff';
    const rgba = (h, a) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; };
    const enc = h => h.replace('#', '%23');

    function patternCss(t) {
        const a = rgba(t.accent, .18), a2 = rgba(t.accent2, .22);
        switch (t.pattern) {
            case 'dots': return `radial-gradient(${a} 1.6px, transparent 1.8px) 0 0/18px 18px`;
            case 'grid': return `linear-gradient(${a} 1px, transparent 1px) 0 0/26px 26px, linear-gradient(90deg, ${a} 1px, transparent 1px) 0 0/26px 26px`;
            case 'stars': return `radial-gradient(1.4px 1.4px at 20px 30px, ${rgba(t.text, .55)}, transparent), radial-gradient(1px 1px at 90px 70px, ${rgba(t.text, .4)}, transparent), radial-gradient(1.8px 1.8px at 150px 20px, ${rgba(t.accent2, .7)}, transparent), radial-gradient(1px 1px at 60px 140px, ${rgba(t.text, .45)}, transparent) 0 0/180px 170px`;
            case 'checker': return `conic-gradient(from 90deg, ${a} 25%, transparent 0 50%, ${a} 0 75%, transparent 0) 0 0/34px 34px`;
            case 'stripes': return `repeating-linear-gradient(45deg, ${a} 0 12px, transparent 12px 26px)`;
            case 'hearts': return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44'%3E%3Cpath d='M22 33s-9-5.6-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.4-9 12-9 12z' fill='${enc(t.accent)}' fill-opacity='.18'/%3E%3C/svg%3E") 0 0/44px 44px`;
            case 'glitter': return `radial-gradient(2px 2px at 12px 18px, ${rgba('#ffffff', .9)}, transparent), radial-gradient(1.5px 1.5px at 40px 52px, ${rgba(t.accent, .8)}, transparent), radial-gradient(2.5px 2.5px at 70px 12px, ${rgba(t.accent2, .7)}, transparent), radial-gradient(1.5px 1.5px at 92px 80px, ${rgba('#ffffff', .8)}, transparent) 0 0/110px 96px`;
            case 'waves': return `radial-gradient(circle at 50% 100%, transparent 14px, ${a2} 15px, ${a2} 17px, transparent 18px) 0 0/40px 22px`;
            default: return 'none';
        }
    }

    function themeCss(page) {
        const t = page.theme, f = FONTS[t.font];
        const onAccent = ink(t.accent), dark = lum(t.bg) < .25;
        const headerBg = {
            sunset: 'radial-gradient(520px 260px at 85% 120%, rgba(255,176,46,.6), transparent 70%), linear-gradient(160deg, #2a0b3d, #7a1655 70%, #ff5a5f)',
            gradient: `linear-gradient(125deg, ${t.accent}, ${t.accent2})`,
            solid: t.accent,
            image: page.header_url ? `center/cover no-repeat url("${page.header_url}")` : `linear-gradient(125deg, ${t.accent}, ${t.accent2})`,
            none: 'transparent'
        }[t.header];
        const hh = { sm: 110, md: 170, lg: 240 }[t.header_size];
        const shape = { circle: 'border-radius:50%', rounded: 'border-radius:28%', square: 'border-radius:6px', hexagon: 'clip-path:polygon(25% 4%,75% 4%,100% 50%,75% 96%,25% 96%,0 50%)', star: 'clip-path:polygon(50% 0,61% 34%,98% 35%,68% 56%,79% 91%,50% 70%,21% 91%,32% 56%,2% 35%,39% 34%)', blob: 'border-radius:62% 38% 46% 54% / 55% 44% 56% 45%' }[t.avatar_shape];
        const frame = { none: '', ring: `box-shadow:0 0 0 4px ${t.bg}, 0 0 0 8px ${t.accent};`, glow: `box-shadow:0 0 0 4px ${t.bg}, 0 0 28px 6px ${rgba(t.accent, .65)};`, polaroid: `padding:7px 7px 22px;background:#fff;box-shadow:0 10px 24px rgba(0,0,0,.28);transform:rotate(-3deg);border-radius:4px;`, double: `box-shadow:0 0 0 4px ${t.bg}, 0 0 0 7px ${t.accent}, 0 0 0 11px ${t.bg}, 0 0 0 14px ${t.accent2};` }[t.avatar_frame];
        const clip = t.avatar_shape === 'hexagon' || t.avatar_shape === 'star';
        const btn = {
            pill: `border-radius:999px;background:${t.accent};color:${onAccent};`,
            rounded: `border-radius:14px;background:${t.accent};color:${onAccent};`,
            square: `border-radius:0;background:${t.accent};color:${onAccent};`,
            outline: `border-radius:12px;background:transparent;color:${t.text};border:2px solid ${t.accent};`,
            retro: `border-radius:6px;background:${t.card};color:${t.text};border:2px solid ${t.text};box-shadow:5px 5px 0 ${t.accent};`,
            glass: `border-radius:16px;background:${rgba(t.card, .55)};color:${t.text};border:1px solid ${rgba(t.text, .18)};backdrop-filter:blur(8px);`
        }[t.buttons];
        const card = {
            solid: `background:${t.card};border:1px solid ${rgba(t.text, .1)};border-radius:18px;`,
            glass: `background:${rgba(t.card, dark ? .72 : .78)};border:1px solid ${rgba(t.text, .12)};border-radius:18px;backdrop-filter:blur(8px);`,
            outline: `background:transparent;border:2px solid ${rgba(t.text, .35)};border-radius:14px;`,
            retro: `background:${t.card};border:1px solid ${rgba(t.text, .35)};border-radius:0;`
        }[t.cards];
        return `
:root{--bg:${t.bg};--card:${t.card};--text:${t.text};--accent:${t.accent};--accent2:${t.accent2};--muted:${rgba(t.text, .66)};--line:${rgba(t.text, .14)};--on-accent:${onAccent};--head:${f.head};--body:${f.body}}
body{background:${patternCss(t)},${t.bg};background-attachment:fixed;color:${t.text};font-family:var(--body);${f.bodyBig ? 'font-size:19px;' : ''}}
a{color:${t.accent}}
.pp{text-align:${t.align}}
.pp-banner{background:${headerBg};height:${t.header === 'none' ? 24 : hh}px;${t.header === 'none' ? '' : 'border-radius:0 0 26px 26px;'}}
${t.header === 'none' ? '.pp-id{margin-top:0}' : ''}
.pp-avatar{${shape};${clip ? '' : frame}}
${clip ? `.pp-avatar-wrap{filter:drop-shadow(0 0 0 ${t.accent}) drop-shadow(0 6px 18px ${rgba(t.accent, .45)})}` : ''}
.pp-avatar.emoji{background:linear-gradient(135deg, ${t.accent}, ${t.accent2});color:${onAccent}}
.pp h1,.pp h2,.pp-name{font-family:var(--head);${f.upper ? 'text-transform:uppercase;' : ''}${f.italic ? 'font-style:italic;' : ''}${f.small ? 'font-size:1.05em;line-height:1.5;' : ''}${f.big ? 'font-size:1.45em;' : ''}}
.pp-link{${btn}}
.pp-card{${card}}
${t.cards === 'retro' ? `.pp-card>h2{background:${t.accent};color:${onAccent};margin:-1px -1px 12px;padding:6px 12px;font-size:.95rem;text-align:left}` : ''}
.pp-chip{background:${rgba(t.accent, .14)};color:${t.text}}
.pp-meter>span,.pp-bar>i{background:linear-gradient(90deg, ${t.accent}, ${t.accent2})}
${t.pattern === 'glitter' ? '@media (prefers-reduced-motion:no-preference){body{animation:pp-twinkle 6s linear infinite}}@keyframes pp-twinkle{to{background-position:110px 96px,0 0}}' : ''}`;
    }

    // Base layout; colours come from themeCss.
    const STYLES = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;background:#14081f;color:#fff;line-height:1.5}
.pp-top{max-width:40rem;margin:0 auto;display:flex;justify-content:space-between;align-items:center;padding:.8rem 1.1rem;font-weight:800;font-size:.9rem}
.pp-top a{text-decoration:none;color:var(--text,#fff);opacity:.85}
.pp-brand{display:inline-flex;align-items:center;gap:.5rem;opacity:1!important}.pp-brand img{width:24px;height:24px;display:block;filter:drop-shadow(0 3px 6px rgba(0,0,0,.25))}
.pp{max-width:40rem;margin:0 auto;padding:0 1rem 3rem}
.pp-banner{margin:0 -1rem}
.pp-id{position:relative;margin-top:-56px;padding:0 .4rem}
.pp-avatar-wrap{display:inline-block}
.pp-avatar{width:112px;height:112px;object-fit:cover;display:grid;place-items:center;font-size:54px;font-weight:900;background:#2a0b3d}
.pp-name{margin:.7rem 0 0;font-size:2rem;line-height:1.05;font-weight:800;word-break:break-word}
.pp-handle{color:var(--muted);font-weight:600;font-size:.92rem;margin-top:.25rem}
.pp-tagline{margin:.55rem 0 0;font-size:1.05rem}
.pp-chips{display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.7rem}
.pp-center .pp-chips{justify-content:center}
.pp-chip{padding:.3rem .7rem;border-radius:999px;font-size:.84rem;font-weight:600}
.pp-section{margin-top:1.1rem}
.pp-links{display:grid;gap:.7rem;margin-top:1.3rem}
.pp-link{display:flex;align-items:center;gap:.8rem;padding:.95rem 1.1rem;text-decoration:none;font-weight:700;font-size:1.02rem;transition:transform .12s, filter .12s;text-align:left}
.pp-link:hover{transform:translateY(-2px);filter:brightness(1.05)}
.pp-link .ic{font-size:1.25rem;width:1.6rem;text-align:center;flex:none}
.pp-link .tx{flex:1;min-width:0}
.pp-link small{display:block;font-weight:500;font-size:.78rem;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pp-card{padding:1.1rem 1.2rem;margin-top:1rem;overflow:hidden;text-align:left}
.pp-card>h2{margin:0 0 .6rem;font-size:1.05rem;letter-spacing:.02em}
.pp-bio{white-space:pre-line;margin:0}
.pp-k{font-size:.72rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.pp-row{display:grid;grid-template-columns:repeat(3,1fr);gap:.5rem;text-align:center}
.pp-row b{display:block;font-size:1.4rem;font-weight:900}.pp-row span{font-size:.72rem;color:var(--muted);font-weight:700}
.pp-sky{font-size:2.4rem;letter-spacing:.15em;text-align:center;margin:.2rem 0 .4rem}
.pp-meter{height:.55rem;border-radius:999px;background:var(--line);overflow:hidden;margin:.6rem 0 .3rem}.pp-meter>span{display:block;height:100%}
.pp-badges{display:flex;flex-wrap:wrap;gap:.45rem}
.pp-badge{padding:.4rem .7rem;border-radius:999px;border:1px solid var(--line);font-weight:700;font-size:.84rem}
.pp-badge.next{opacity:.55;border-style:dashed}
.pp-fit{display:grid;gap:.5rem}
.pp-fit-row{display:grid;grid-template-columns:5.5rem 1fr 2.4rem;align-items:center;gap:.6rem;font-weight:800;font-size:.85rem;letter-spacing:.06em;text-transform:uppercase}
.pp-segs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.pp-segs i{height:9px;border-radius:2px;background:var(--line);transform:skewX(-18deg);position:relative;overflow:hidden}
.pp-segs i.on{background:var(--c)}.pp-segs i.part::after{content:'';position:absolute;inset:0 auto 0 0;width:var(--p);background:var(--c)}
.pp-fit-row b{text-align:right;color:var(--c)}
.pp-bars{display:flex;align-items:flex-end;gap:5px;height:70px;margin-top:.9rem}
.pp-bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;background:var(--line);border-radius:5px;overflow:hidden}
.pp-bar>i{display:block;min-height:3px}
.pp-fit-foot{display:flex;flex-wrap:wrap;gap:.3rem 1rem;margin-top:.7rem;font-size:.82rem;color:var(--muted);font-weight:600}
.pp-embed{width:100%;border:0;border-radius:12px;display:block}
.pp-embed.yt{aspect-ratio:16/9;height:auto}
.pp-top8{display:grid;grid-template-columns:repeat(4,1fr);gap:.6rem}
.pp-friend{text-decoration:none;color:inherit;text-align:center;font-size:.78rem;font-weight:700;overflow:hidden;text-overflow:ellipsis}
.pp-friend span{display:grid;place-items:center;aspect-ratio:1;border-radius:10px;margin-bottom:.25rem;background:linear-gradient(135deg,var(--accent),var(--accent2));color:var(--on-accent);font-size:1.4rem;font-weight:900}
.pp-mix{display:flex;align-items:center;gap:.8rem;font-weight:800}.pp-mix .e{font-size:2rem}
.pp-cta{display:block;text-align:center;margin-top:1.6rem;padding:.95rem;border-radius:14px;background:linear-gradient(120deg,#ff3d8b,#ff6a4d 55%,#ffb02e);color:#1b0a26;font-weight:800;text-decoration:none}
.pp-foot{text-align:center;font-size:.78rem;color:var(--muted);margin-top:.9rem}
.pp-foot a{color:var(--muted)}
.pp-empty{color:var(--muted);font-size:.9rem;margin:0}
.loading{text-align:center;padding:3rem 1rem;opacity:.7}
/* v0.39: social row, featured links, share, countdown, motion */
.pp-banner{position:relative}
.pp-share{position:absolute;right:.9rem;top:.8rem;display:inline-flex;align-items:center;gap:.35rem;padding:.45rem .8rem;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(0,0,0,.28);color:#fff;font:700 .82rem/1 Inter,system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(6px)}
.pp-share:hover{background:rgba(0,0,0,.42)}
.pp-socials{display:flex;flex-wrap:wrap;gap:.55rem;margin-top:.9rem}
.pp-center .pp-socials{justify-content:center}
.pp-social{width:2.75rem;height:2.75rem;border-radius:50%;display:grid;place-items:center;color:var(--text);background:var(--line);text-decoration:none;transition:transform .15s cubic-bezier(.2,.8,.2,1),background .15s,color .15s}
.pp-social:hover{transform:translateY(-3px) scale(1.06);background:var(--accent);color:var(--on-accent)}
.pp-link{position:relative;overflow:hidden;-webkit-tap-highlight-color:transparent}
.pp-link:active{transform:scale(.97);transition-duration:.05s}
.pp-link .star{margin-left:auto;font-size:1rem;opacity:.85}
.pp-link.featured{padding:1.25rem 1.2rem;font-size:1.1rem;box-shadow:0 0 0 3px var(--accent2),0 14px 30px -14px var(--accent2)}
.pp-link.featured::after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.35) 50%,transparent 70%);transform:translateX(-100%);pointer-events:none}
.pp-link.off,.pp-social.off{opacity:.45;outline:2px dashed var(--line);outline-offset:2px}
.pp-cd{display:grid;grid-template-columns:repeat(4,1fr);gap:.5rem;text-align:center}
.pp-cd span{padding:.6rem 0;border-radius:12px;background:var(--line)}
.pp-cd b{display:block;font-size:1.7rem;font-weight:900;font-variant-numeric:tabular-nums;line-height:1.1;font-family:var(--head)}
.pp-cd small{font-size:.68rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.pp-cd[data-done]{display:block}.pp-cd-done{font-size:1.4rem}
.pp-cd-when{margin:.6rem 0 0;font-size:.8rem;color:var(--muted);text-align:center}
.pp-sheet{position:fixed;inset:0;z-index:50;display:grid;place-items:end center;background:rgba(0,0,0,.5);animation:pp-fade .18s ease both}
.pp-sheet>div{width:min(26rem,100%);background:var(--card);color:var(--text);border-radius:22px 22px 0 0;padding:1.3rem 1.2rem calc(1.3rem + env(safe-area-inset-bottom));text-align:center;animation:pp-up .25s cubic-bezier(.2,.8,.2,1) both}
@media (min-width:600px){.pp-sheet{place-items:center}.pp-sheet>div{border-radius:22px}}
.pp-sheet h2{margin:0 0 .2rem;font-size:1.2rem}
.pp-qr{display:inline-block;background:#fff;padding:12px;border-radius:16px;margin:.8rem 0}
.pp-qr svg{display:block;width:200px;height:200px}
.pp-sheet-btns{display:grid;grid-template-columns:1fr 1fr;gap:.5rem}
.pp-sheet button{padding:.8rem;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--text);font-weight:700;cursor:pointer}
.pp-sheet button.main{background:var(--accent);color:var(--on-accent);border-color:transparent}
@keyframes pp-fade{from{opacity:0}}
@keyframes pp-up{from{opacity:0;transform:translateY(24px)}}
@keyframes pp-rise{from{opacity:0;transform:translateY(14px)}}
@keyframes pp-shine{0%,70%{transform:translateX(-100%)}100%{transform:translateX(100%)}}
@media (prefers-reduced-motion:no-preference){
  .pp-anim .pp-id,.pp-anim .pp-links>*,.pp-anim .pp-card,.pp-anim .pp-socials>*{animation:pp-rise .5s cubic-bezier(.2,.8,.2,1) both}
  .pp-anim .pp-links>*:nth-child(1){animation-delay:.08s}.pp-anim .pp-links>*:nth-child(2){animation-delay:.13s}.pp-anim .pp-links>*:nth-child(3){animation-delay:.18s}.pp-anim .pp-links>*:nth-child(4){animation-delay:.23s}.pp-anim .pp-links>*:nth-child(n+5){animation-delay:.28s}
  .pp-anim .pp-socials>*:nth-child(2){animation-delay:.05s}.pp-anim .pp-socials>*:nth-child(3){animation-delay:.1s}.pp-anim .pp-socials>*:nth-child(n+4){animation-delay:.15s}
  .pp-anim .pp-card{animation-delay:.3s}
  .pp-anim .pp-link.featured::after{animation:pp-shine 3.2s ease-in-out 1s infinite}
}
@media (max-width:420px){.pp-name{font-size:1.65rem}.pp-top8{grid-template-columns:repeat(4,1fr);gap:.4rem}.pp-cd b{font-size:1.35rem}}`;

    const ICONS = [
        [/(^|\.)instagram\.com$/, '📸'], [/(^|\.)tiktok\.com$/, '🎵'], [/(^|\.)(youtube\.com|youtu\.be)$/, '▶️'], [/(^|\.)(x\.com|twitter\.com)$/, '𝕏'],
        [/(^|\.)github\.com$/, '🐙'], [/(^|\.)linkedin\.com$/, '💼'], [/(^|\.)spotify\.com$/, '🎧'], [/(^|\.)twitch\.tv$/, '🎮'], [/(^|\.)discord\.(gg|com)$/, '💬'],
        [/(^|\.)facebook\.com$/, '👍'], [/(^|\.)threads\.net$/, '🧵'], [/(^|\.)bsky\.app$/, '🦋'], [/(^|\.)substack\.com$/, '✍️'], [/(^|\.)etsy\.com$/, '🛍️'],
        [/(^|\.)patreon\.com$/, '❤️'], [/(^|\.)(venmo\.com|paypal\.me|paypal\.com|cash\.app|ko-fi\.com|buymeacoffee\.com)$/, '💸'], [/(^|\.)pinterest\.com$/, '📌'],
        [/(^|\.)soundcloud\.com$/, '☁️'], [/(^|\.)webdesks\.app$/, '🗂️'], [/(^|\.)strava\.com$/, '🏃']
    ];
    // Social icon row glyphs (24×24, stroke = currentColor). Simple outlines, no brand artwork.
    const G = {
        instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/>',
        tiktok: '<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.6 2.6 2.4 4.4 5 4.8"/>',
        youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>',
        x: '<path d="M4 4l16 16M20 4L4 20"/>',
        github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
        linkedin: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>',
        spotify: '<circle cx="12" cy="12" r="10"/><path d="M7 9.6c3.4-1 7-.7 10 1M7.6 12.9c2.9-.8 5.6-.5 8 .8M8.2 15.9c2.2-.5 4.2-.3 5.9.6"/>',
        twitch: '<path d="M21 2H3v16h5v4l4-4h5l4-4V2zM11 11V7M16 11V7"/>',
        facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
        chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z"/>',
        at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-3.9 7.9"/>',
        butterfly: '<path d="M12 11C10 7 6 4 4 5s0 6 3 7c-3 1-3 4 0 5s4-2 5-6c1 4 2 7 5 6s3-4 0-5c3-1 5-6 3-7s-6 2-8 6z"/>',
        music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
        bag: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
        money: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
        heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/>',
        pen: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        run: '<circle cx="14" cy="4" r="2"/><path d="M6 21l3-6 3 2v4M8 12l2-4 4 1 3 3 3 1M10 8l-3 2"/>',
        mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>',
        web: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>'
    };
    const GLYPH_HOSTS = [
        [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)tiktok\.com$/, 'tiktok'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'], [/(^|\.)(x\.com|twitter\.com)$/, 'x'],
        [/(^|\.)github\.com$/, 'github'], [/(^|\.)linkedin\.com$/, 'linkedin'], [/(^|\.)spotify\.com$/, 'spotify'], [/(^|\.)twitch\.tv$/, 'twitch'], [/(^|\.)facebook\.com$/, 'facebook'],
        [/(^|\.)discord\.(gg|com)$/, 'chat'], [/(^|\.)threads\.net$/, 'at'], [/(^|\.)bsky\.app$/, 'butterfly'], [/(^|\.)(soundcloud\.com|music\.apple\.com|bandcamp\.com)$/, 'music'],
        [/(^|\.)(etsy\.com|depop\.com|shopify\.com|amazon\.[a-z.]+)$/, 'bag'], [/(^|\.)(venmo\.com|paypal\.me|paypal\.com|cash\.app|ko-fi\.com|buymeacoffee\.com)$/, 'money'],
        [/(^|\.)patreon\.com$/, 'heart'], [/(^|\.)(substack\.com|medium\.com)$/, 'pen'], [/(^|\.)strava\.com$/, 'run']
    ];
    const glyph = url => {
        if (url.startsWith('mailto:')) return 'mail';
        try { const h = new URL(url).hostname.replace(/^www\./, ''); return (GLYPH_HOSTS.find(([re]) => re.test(h)) || [0, 'web'])[1]; } catch (e) { return 'web'; }
    };
    const svg = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[k] || G.web}</svg>`;

    const linkMeta = url => {
        if (url.startsWith('mailto:')) return { icon: '✉️', host: url.slice(7) };
        try { const h = new URL(url).hostname.replace(/^www\./, ''); return { icon: (ICONS.find(([re]) => re.test(h)) || [0, '🔗'])[1], host: h }; } catch (e) { return { icon: '🔗', host: '' }; }
    };

    // ── Widgets ─────────────────────────────────────────────────
    // Players are built from validated ids only — never from pasted embed code.
    const EMBEDS = {
        spotify:    { label: '🎧 Spotify', src: w => `https://open.spotify.com/embed/${w.kind}/${w.eid}?utm_source=webdesks`, height: k => (k === 'track' || k === 'episode' ? 152 : 352) },
        youtube:    { label: '▶️ YouTube', src: w => `https://www.youtube-nocookie.com/embed/${w.eid}`, height: () => 0 },
        soundcloud: { label: '☁️ SoundCloud', src: w => `https://w.soundcloud.com/player/?url=${encodeURIComponent('https://soundcloud.com/' + w.eid)}&color=%23ff5500&visual=${w.kind === 'set' ? 'true' : 'false'}&show_comments=false`, height: k => (k === 'set' ? 300 : 166) },
        applemusic: { label: '🎵 Apple Music', src: w => `https://embed.music.apple.com/${w.eid}`, height: k => (k === 'playlist' ? 450 : 450) },
        vimeo:      { label: '🎬 Vimeo', src: w => `https://player.vimeo.com/video/${w.eid}?dnt=1`, height: () => 0 }
    };
    const cdParts = ms => {
        const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, sec = Math.floor(ms / 1e3) % 60;
        const box = (n, l) => `<span><b>${n}</b><small>${l}</small></span>`;
        return box(d, 'days') + box(String(h).padStart(2, '0'), 'hrs') + box(String(m).padStart(2, '0'), 'min') + box(String(sec).padStart(2, '0'), 'sec');
    };
    const TRACK_COLORS = { strength: '#ff4f6d', cardio: '#ffb02e', focus: '#38d6ff' };
    function widgetHtml(w, desk, page, ctx) {
        const s = desk.stats || {};
        const title = (def) => `<h2>${esc(w.title || def)}</h2>`;
        switch (w.type) {
            case 'links': {
                const list = ctx.links.filter(l => l.style !== 'icon');
                if (!list.length) return ctx.preview ? `<div class="pp-links"><p class="pp-empty">Your links show up here.</p></div>` : '';
                return `<nav class="pp-links" aria-label="Links">${list.map(l => { const m = linkMeta(l.url); return `<a class="pp-link${l.featured ? ' featured' : ''}${l.off ? ' off' : ''}" href="${esc(ctx.href(l))}" target="_blank" rel="noopener noreferrer nofollow ugc"><span class="ic" aria-hidden="true">${esc(l.emoji || m.icon)}</span><span class="tx">${esc(l.title)}<small>${esc(m.host)}${l.off ? ' · scheduled' : ''}</small></span>${l.featured ? '<span class="star" aria-hidden="true">★</span>' : ''}</a>`; }).join('')}</nav>`;
            }
            case 'about':
                if (!page.bio && !ctx.preview) return '';
                return `<section class="pp-card">${title('About me')}<p class="pp-bio">${esc(page.bio || 'Write a little about yourself.')}</p></section>`;
            case 'note':
                return `<section class="pp-card">${w.title ? title('') : ''}<p class="pp-bio">${esc(w.text || (ctx.preview ? 'Your text here.' : ''))}</p></section>`;
            case 'fitness': {
                const f = s.fitness;
                if (!f || !f.tracks) return `<section class="pp-card">${title('Fitness')}<p class="pp-empty">${ctx.preview ? 'Log a workout in Fitness and your levels show up here.' : 'No workouts shared yet.'}</p></section>`;
                const weeks = Array.isArray(f.weeks) ? f.weeks.slice(-8).map(n => Math.max(0, +n || 0)) : [];
                const max = Math.max(30, ...weeks);
                return `<section class="pp-card">${title('Fitness')}
                    <div class="pp-fit">${['strength', 'cardio', 'focus'].map(k => { const t = f.tracks[k] || {}; const lv = Math.min(4, Math.max(1, +t.level || 1)); const pr = Math.min(1, Math.max(0, +t.progress || 0)); return `<div class="pp-fit-row" style="--c:${TRACK_COLORS[k]}"><span>${k}</span><span class="pp-segs">${[0, 1, 2, 3].map(i => `<i class="${i < lv - 1 ? 'on' : i === lv - 1 ? 'part' : ''}" style="--p:${i === lv - 1 ? Math.round(pr * 100) : 0}%"></i>`).join('')}</span><b>L${lv}</b></div>`; }).join('')}</div>
                    ${weeks.length ? `<div class="pp-bars" role="img" aria-label="Workout minutes per week, last ${weeks.length} weeks">${weeks.map(n => `<span class="pp-bar" title="${n} min"><i style="height:${Math.round(n / max * 100)}%"></i></span>`).join('')}</div>` : ''}
                    <div class="pp-fit-foot"><span>🔥 ${+f.streak || 0}-day streak</span><span>🏋️ ${+f.week || 0} workouts this week</span>${weeks.length ? `<span>${weeks.reduce((a, b) => a + b, 0)} min in ${weeks.length} weeks</span>` : ''}</div>
                </section>`;
            }
            case 'focus': {
                const town = s.town, hours = Math.floor((+s.focusMin || 0) / 60);
                return `<section class="pp-card">${title('Focus Town')}
                    ${town ? `<div class="pp-sky" aria-hidden="true">${B.skyline(town.level)}</div><div style="text-align:center;font-weight:800">${esc(town.name)} — ${esc(town.levelName)}</div>
                    <div class="pp-meter"><span style="width:${Math.round(100 * (+town.level || 1) / (+town.maxLevel || 6))}%"></span></div>` : '<p class="pp-empty">The town grows with every focused minute.</p>'}
                    <div class="pp-row" style="margin-top:.8rem"><div><b>${+s.focusStreak || 0}🔥</b><span>day streak</span></div><div><b>${+s.pomodoros || 0}</b><span>Pomodoros</span></div><div><b>${hours}h</b><span>focused</span></div></div>
                </section>`;
            }
            case 'badges': {
                const b = B.badges(s);
                return `<section class="pp-card">${title('Badges')}<div class="pp-badges">${b.earned.map(x => `<span class="pp-badge">${x.icon} ${esc(x.label)}</span>`).join('') || '<span class="pp-empty">First badge coming soon.</span>'}${b.next.slice(0, 2).map(x => `<span class="pp-badge next">${x.icon} ${esc(x.label)}</span>`).join('')}</div></section>`;
            }
            case 'sounds':
                if (!s.favoriteMix) return ctx.preview ? `<section class="pp-card">${title('Favourite focus sounds')}<p class="pp-empty">Play a Sounds mix and your favourite shows here.</p></section>` : '';
                return `<section class="pp-card">${title('Favourite focus sounds')}<div class="pp-mix"><span class="e" aria-hidden="true">${esc(s.favoriteMix.emoji || '🎧')}</span><span>${esc(s.favoriteMix.name)}<br><a href="https://webdesks.app/tools/ambient-sounds" style="font-size:.85rem">Play it on WebDesks →</a></span></div></section>`;
            case 'embed': {
                const E = EMBEDS[w.provider];
                if (!E) return '';
                if (ctx.preview) return `<section class="pp-card">${w.title ? title('') : ''}<div class="pp-empty" style="padding:1.4rem;text-align:center;border:1px dashed var(--line);border-radius:12px">${E.label} player — plays on your live page</div></section>`;
                const h = E.height(w.kind);
                return `<section class="pp-card">${w.title ? title('') : ''}<iframe class="pp-embed${h ? '' : ' yt'}" src="${esc(E.src(w))}" ${h ? `height="${h}"` : ''} loading="lazy" title="${esc(w.title || E.label + ' player')}" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" allow="encrypted-media; picture-in-picture; fullscreen; autoplay" referrerpolicy="strict-origin-when-cross-origin"></iframe></section>`;
            }
            case 'countdown': {
                const left = new Date(w.date) - ctx.now;
                return `<section class="pp-card pp-count">${title('Countdown')}<div class="pp-cd" data-countdown="${esc(w.date)}" ${left <= 0 ? 'data-done' : ''}>${left > 0 ? cdParts(left) : `<b class="pp-cd-done">${esc(w.text || "It's here! 🎉")}</b>`}</div>
                    <p class="pp-cd-when">${esc(new Date(w.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' }))}</p>${w.text && left > 0 ? '' : ''}</section>`;
            }
            case 'top8':
                return `<section class="pp-card">${title(`${ctx.first}'s Top 8`)}${(w.users || []).length ? `<div class="pp-top8">${w.users.map(u => `<a class="pp-friend" href="/u/${esc(u)}"><span>${esc(u[0].toUpperCase())}</span>${esc(u)}</a>`).join('')}</div>` : '<p class="pp-empty">Add your favourite WebDesks people.</p>'}</section>`;
        }
        return '';
    }

    // ── Page ────────────────────────────────────────────────────
    const FAMILIES = page => {
        const f = FONTS[page.theme.font];
        return f && f.g ? `https://fonts.googleapis.com/css2?family=${f.g}&display=swap` : '';
    };

    function render(desk, opts = {}) {
        const page = cleanPage(desk.page);
        const s = desk.stats || {};
        const name = desk.display_name || desk.username;
        const first = String(name).split(/\s+/)[0];
        const now = opts.now instanceof Date ? opts.now : new Date();
        const today = now.toISOString().slice(0, 10);
        const track = !!desk.insights && !opts.preview;
        // Scheduled links: hidden outside their dates; the editor preview shows them dimmed.
        const links = page.links.map(l => ({ ...l, off: !liveOn(l, today) })).filter(l => opts.preview || !l.off);
        const ctx = { preview: !!opts.preview, first, now, links,
            href: l => track ? `/u/${desk.username}/go/${l.id}` : l.url };
        const icons = links.filter(l => l.style === 'icon');
        const avatar = page.avatar_url
            ? `<img class="pp-avatar" src="${esc(page.avatar_url)}" alt="" width="112" height="112">`
            : `<div class="pp-avatar emoji" aria-hidden="true">${desk.avatar_emoji ? esc(desk.avatar_emoji) : esc(String(name)[0] || '?').toUpperCase()}</div>`;
        const since = desk.member_since ? new Date(desk.member_since).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '';
        const chips = [
            page.mood ? `<span class="pp-chip">${esc(page.mood_emoji || '💭')} Mood: ${esc(page.mood)}</span>` : '',
            page.location ? `<span class="pp-chip">📍 ${esc(page.location)}</span>` : '',
            s.desk && DESK_NAMES[s.desk] ? `<span class="pp-chip">${esc(DESK_NAMES[s.desk])}</span>` : ''
        ].join('');
        const body = `
<div class="pp ${page.theme.align === 'center' ? 'pp-center' : ''} ${page.theme.motion === 'off' ? '' : 'pp-anim'}">
  <div class="pp-banner" role="presentation"><button type="button" class="pp-share" data-share="${esc(desk.username)}" hidden aria-label="Share this page"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/></svg><span>Share</span></button></div>
  <div class="pp-id">
    <div class="pp-avatar-wrap">${avatar}</div>
    <h1 class="pp-name">${esc(name)}</h1>
    <div class="pp-handle">@${esc(desk.username)}${page.pronouns ? ` · ${esc(page.pronouns)}` : ''}</div>
    ${page.tagline ? `<p class="pp-tagline">${esc(page.tagline)}</p>` : ''}
    ${chips ? `<div class="pp-chips">${chips}</div>` : ''}
    ${icons.length ? `<nav class="pp-socials" aria-label="Social links">${icons.map(l => `<a class="pp-social${l.off ? ' off' : ''}" href="${esc(ctx.href(l))}" target="_blank" rel="noopener noreferrer nofollow ugc" title="${esc(l.title)}" aria-label="${esc(l.title)}">${svg(glyph(l.url))}</a>`).join('')}</nav>` : ''}
  </div>
  ${page.widgets.map(w => widgetHtml(w, desk, page, ctx)).join('\n  ')}
  <a class="pp-cta" href="https://webdesks.app/login?mode=signup&amp;ref=u-${esc(desk.username)}">Make your own page — free</a>
  <p class="pp-foot">${since ? `On WebDesks since ${esc(since)} · ` : ''}<a href="https://webdesks.app/contact?topic=report&amp;u=${esc(desk.username)}" rel="nofollow">Report this page</a></p>
</div>`;
        const town = s.town, hours = Math.floor((+s.focusMin || 0) / 60);
        return {
            title: `${name} (@${desk.username}) | WebDesks`,
            desc: page.tagline || (page.bio ? page.bio.slice(0, 155) : `${first} has focused ${hours} hours${town ? ` and grown ${town.name} into a ${town.levelName}` : ''} on WebDesks.`),
            body,
            css: themeCss(page),
            fonts: FAMILIES(page),
            hasEmbeds: page.widgets.some(w => w.type === 'embed'),
            image: page.avatar_url || '',
            noindex: page.noindex,
            // schema.org ProfilePage for search results (rendered as JSON-LD, never executed).
            ld: {
                '@context': 'https://schema.org', '@type': 'ProfilePage', dateModified: desk.updated_at || undefined,
                mainEntity: { '@type': 'Person', name: String(name), alternateName: '@' + desk.username, description: page.tagline || page.bio.slice(0, 200) || undefined, image: page.avatar_url || undefined,
                    sameAs: links.filter(l => /^https:/.test(l.url)).slice(0, 12).map(l => l.url) }
            }
        };
    }

    function notFound() {
        return {
            title: 'This page is private | WebDesks',
            desc: 'This WebDesks page isn\'t public. Make your own free link-in-bio page with WebDesks.',
            body: `<div class="pp pp-center"><div class="pp-banner"></div><div class="pp-id"><div class="pp-avatar-wrap"><div class="pp-avatar emoji">🔒</div></div>
  <h1 class="pp-name">This page is private</h1><div class="pp-handle">or the link is mistyped.</div></div>
  <a class="pp-cta" href="https://webdesks.app/login?mode=signup&amp;ref=public-desk">Make your own page — free</a></div>`,
            css: themeCss(cleanPage({})),
            fonts: FAMILIES(cleanPage({})),
            hasEmbeds: false
        };
    }

    // Browser: fetch the page straight from Supabase (anon key, public RPC).
    function apply(out, mount) {
        document.title = out.title;
        let st = document.getElementById('pp-theme');
        if (!st) { st = document.createElement('style'); st.id = 'pp-theme'; document.head.appendChild(st); }
        st.textContent = out.css;
        if (out.fonts && !document.querySelector('link[data-pp-font]')) {
            const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = out.fonts; l.setAttribute('data-pp-font', ''); document.head.appendChild(l);
        }
        mount.className = '';
        mount.innerHTML = out.body;
    }
    async function loadInBrowser(username, mount) {
        const cfg = root.WEBDESKS_SUPABASE || {};
        let desk = null;
        try {
            const res = await fetch(cfg.url.replace(/\/$/, '') + '/rest/v1/rpc/get_public_desk', {
                method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anonKey }, body: JSON.stringify({ p_username: username })
            });
            const data = res.ok ? await res.json() : null;
            if (data && data.username) desk = data;
        } catch (e) { /* show the private page */ }
        apply(desk ? render(desk) : notFound(), mount);
        if (root.WDPageInit) root.WDPageInit();
    }

    const api = { STYLES, render, notFound, esc, loadInBrowser, apply, cleanPage, parseEmbed, safeUrl, PRESETS, FONTS, PATTERNS, PICK, WIDGETS, themeCss };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.WD_PUBLIC_DESK = api;
})(typeof window !== 'undefined' ? window : this);
