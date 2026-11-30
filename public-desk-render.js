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
        align: ['center', 'left']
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
        embed:   { label: '🎵 Song or video (Spotify / YouTube)' },
        top8:    { label: '⭐ Top 8 friends', one: true },
        note:    { label: '📝 Text box' }
    };

    // ── Sanitizing (defence in depth) ───────────────────────────
    const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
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
        const out = {
            theme: t,
            avatar_url: IMG.test(p.avatar_url || '') ? p.avatar_url : '',
            header_url: IMG.test(p.header_url || '') ? p.header_url : '',
            tagline: str(p.tagline, 80), bio: str(p.bio, 500), mood: str(p.mood, 40), mood_emoji: str(p.mood_emoji, 8),
            location: str(p.location, 40), pronouns: str(p.pronouns, 20),
            links: (Array.isArray(p.links) ? p.links : []).slice(0, 24)
                .map(l => l && ({ id: ID.test(l.id) ? l.id : 'l' + Math.random().toString(36).slice(2, 8), title: str(l.title, 60), url: safeUrl(l.url), emoji: str(l.emoji, 8) }))
                .filter(l => l && l.title && l.url),
            widgets: (Array.isArray(p.widgets) ? p.widgets : []).slice(0, 12).map(w => {
                if (!w || !WIDGETS[w.type] || !ID.test(w.id || '')) return null;
                const x = { id: w.id, type: w.type, title: str(w.title, 40), text: str(w.text, 600) };
                if (w.type === 'embed') {
                    if (w.provider === 'spotify' && ['track', 'album', 'playlist', 'episode', 'show', 'artist'].includes(w.kind) && /^[A-Za-z0-9]{22}$/.test(w.eid || '')) Object.assign(x, { provider: 'spotify', kind: w.kind, eid: w.eid });
                    else if (w.provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(w.eid || '')) Object.assign(x, { provider: 'youtube', kind: 'video', eid: w.eid });
                    else return null;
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
@media (max-width:420px){.pp-name{font-size:1.65rem}.pp-top8{grid-template-columns:repeat(4,1fr);gap:.4rem}}`;

    const ICONS = [
        [/(^|\.)instagram\.com$/, '📸'], [/(^|\.)tiktok\.com$/, '🎵'], [/(^|\.)(youtube\.com|youtu\.be)$/, '▶️'], [/(^|\.)(x\.com|twitter\.com)$/, '𝕏'],
        [/(^|\.)github\.com$/, '🐙'], [/(^|\.)linkedin\.com$/, '💼'], [/(^|\.)spotify\.com$/, '🎧'], [/(^|\.)twitch\.tv$/, '🎮'], [/(^|\.)discord\.(gg|com)$/, '💬'],
        [/(^|\.)facebook\.com$/, '👍'], [/(^|\.)threads\.net$/, '🧵'], [/(^|\.)bsky\.app$/, '🦋'], [/(^|\.)substack\.com$/, '✍️'], [/(^|\.)etsy\.com$/, '🛍️'],
        [/(^|\.)patreon\.com$/, '❤️'], [/(^|\.)(venmo\.com|paypal\.me|paypal\.com|cash\.app|ko-fi\.com|buymeacoffee\.com)$/, '💸'], [/(^|\.)pinterest\.com$/, '📌'],
        [/(^|\.)soundcloud\.com$/, '☁️'], [/(^|\.)webdesks\.app$/, '🗂️'], [/(^|\.)strava\.com$/, '🏃']
    ];
    const linkMeta = url => {
        if (url.startsWith('mailto:')) return { icon: '✉️', host: url.slice(7) };
        try { const h = new URL(url).hostname.replace(/^www\./, ''); return { icon: (ICONS.find(([re]) => re.test(h)) || [0, '🔗'])[1], host: h }; } catch (e) { return { icon: '🔗', host: '' }; }
    };

    // ── Widgets ─────────────────────────────────────────────────
    const TRACK_COLORS = { strength: '#ff4f6d', cardio: '#ffb02e', focus: '#38d6ff' };
    function widgetHtml(w, desk, page, ctx) {
        const s = desk.stats || {};
        const title = (def) => `<h2>${esc(w.title || def)}</h2>`;
        switch (w.type) {
            case 'links':
                if (!page.links.length) return ctx.preview ? `<div class="pp-links"><p class="pp-empty">Your links show up here.</p></div>` : '';
                return `<nav class="pp-links" aria-label="Links">${page.links.map(l => { const m = linkMeta(l.url); return `<a class="pp-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer nofollow ugc"><span class="ic" aria-hidden="true">${esc(l.emoji || m.icon)}</span><span class="tx">${esc(l.title)}<small>${esc(m.host)}</small></span></a>`; }).join('')}</nav>`;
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
                if (ctx.preview) return `<section class="pp-card">${w.title ? title('') : ''}<div class="pp-empty" style="padding:1.4rem;text-align:center;border:1px dashed var(--line);border-radius:12px">${w.provider === 'spotify' ? '🎧 Spotify' : '▶️ YouTube'} player — plays on your live page</div></section>`;
                const src = w.provider === 'spotify' ? `https://open.spotify.com/embed/${w.kind}/${w.eid}?utm_source=webdesks` : `https://www.youtube-nocookie.com/embed/${w.eid}`;
                const h = w.provider === 'spotify' ? (w.kind === 'track' || w.kind === 'episode' ? 152 : 352) : 0;
                return `<section class="pp-card">${w.title ? title('') : ''}<iframe class="pp-embed${w.provider === 'youtube' ? ' yt' : ''}" src="${esc(src)}" ${h ? `height="${h}"` : ''} loading="lazy" title="${esc(w.title || (w.provider === 'spotify' ? 'Spotify player' : 'YouTube video'))}" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe></section>`;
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
        const ctx = { preview: !!opts.preview, first };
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
<div class="pp ${page.theme.align === 'center' ? 'pp-center' : ''}">
  <div class="pp-banner" role="presentation"></div>
  <div class="pp-id">
    <div class="pp-avatar-wrap">${avatar}</div>
    <h1 class="pp-name">${esc(name)}</h1>
    <div class="pp-handle">@${esc(desk.username)}${page.pronouns ? ` · ${esc(page.pronouns)}` : ''}</div>
    ${page.tagline ? `<p class="pp-tagline">${esc(page.tagline)}</p>` : ''}
    ${chips ? `<div class="pp-chips">${chips}</div>` : ''}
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
            image: page.avatar_url || ''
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
    }

    const api = { STYLES, render, notFound, esc, loadInBrowser, apply, cleanPage, parseEmbed, safeUrl, PRESETS, FONTS, PATTERNS, PICK, WIDGETS, themeCss };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.WD_PUBLIC_DESK = api;
})(typeof window !== 'undefined' ? window : this);
