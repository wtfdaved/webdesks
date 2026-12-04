// ═══════════════════════════════════════════════════════════════
// WebDesks Circle — a private personal CRM and life journal.
//
// People, touchpoints (what you talked about and when) and journal entries
// are records in the member's WebDesks Vault (secure/vault.js): encrypted in
// the browser with AES-256-GCM before they are stored on this device or sent
// to the account. Decrypted copies only ever exist in this page's memory.
// ═══════════════════════════════════════════════════════════════
(() => {
    const K = window.K, V = window.WDVault, $ = K.$, $$ = K.$$, esc = K.esc, I = K.I;
    const APP = 'circle';
    const people = new Map(); // id → person
    let touches = [], journal = [];

    // ── Vocabulary ─────────────────────────────────────────────
    const RELATIONS = { friend: '🫶 Friend', close: '💛 Close friend', family: '🏡 Family', partner: '❤️ Partner', work: '💼 Work', mentor: '🧭 Mentor', neighbor: '🏘️ Neighbour', school: '🎓 School', acquaintance: '👋 Acquaintance', other: '✨ Other' };
    const KINDS = { call: ['📞', 'Call'], text: ['💬', 'Text / DM'], video: ['🎥', 'Video call'], coffee: ['☕', 'Coffee'], meal: ['🍽️', 'Meal'], inperson: ['🤝', 'Hung out'], event: ['🎉', 'Event / party'], email: ['✉️', 'Email'], gift: ['🎁', 'Gift'], social: ['📱', 'Social media'], letter: ['💌', 'Card / letter'], other: ['✨', 'Other'] };
    const CADENCES = [[0, 'No reminder'], [3, 'Every 3 days'], [7, 'Every week'], [14, 'Every 2 weeks'], [30, 'Every month'], [60, 'Every 2 months'], [90, 'Every 3 months'], [180, 'Every 6 months'], [365, 'Every year']];
    const MOODS = ['', '😞', '😕', '😐', '🙂', '😄'];
    const MOOD_NAMES = ['', 'Rough', 'Low', 'Okay', 'Good', 'Great'];
    const EMOJIS = ['😀', '😎', '🥰', '🤓', '🧑‍🎤', '🦸', '🧙', '👩‍🍳', '👨‍💻', '👩‍🎨', '🧑‍🚀', '🐶', '🐱', '🦊', '🐻', '🐼', '🌸', '🌻', '🌈', '⭐', '🔥', '🎸', '⚽', '🎮', '📚', '☕', '🍕', '🏄', '🧗', '🎨'];
    const PROMPTS = ['What made you smile today?', 'Who did you think about today, and why?', 'What’s one thing you’re grateful for right now?', 'What drained your energy today? What gave you energy?', 'What did you learn today?', 'Describe a conversation that stuck with you.', 'What would make tomorrow great?', 'What are you looking forward to this week?', 'Who could use a message from you today?', 'What’s something you want to remember about this season of life?', 'What did you do today that future-you will thank you for?', 'What’s been on your mind lately?'];
    const COLORS = [['#ff8fb1', '#f0577f'], ['#6b86ff', '#3f5efb'], ['#5fd4a8', '#1f9e78'], ['#ffc46b', '#f08a24'], ['#b98bff', '#7a4cf0'], ['#6bd3ff', '#1d8fd1'], ['#ff9b7a', '#e3542b']];

    // ── Dates ──────────────────────────────────────────────────
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const today = () => ymd(new Date());
    const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
    const days = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
    const fmt = (s, opt = { month: 'short', day: 'numeric', year: 'numeric' }) => s ? parse(s).toLocaleDateString(undefined, opt) : '';
    const rel = s => {
        if (!s) return 'never';
        const n = days(s, today());
        if (n === 0) return 'today'; if (n === 1) return 'yesterday'; if (n === -1) return 'tomorrow';
        if (n < 0) return `in ${-n} days`;
        if (n < 14) return `${n} days ago`; if (n < 60) return `${Math.round(n / 7)} weeks ago`;
        if (n < 365) return `${Math.round(n / 30)} months ago`;
        const y = Math.floor(n / 365); return `${y} year${y > 1 ? 's' : ''} ago`;
    };
    // Next occurrence of a yearly date (birthday) from today → {date, in, age}
    function nextYearly(s) {
        if (!s) return null;
        const m = s.match(/^(\d{4}|-)-?(\d{2})-(\d{2})$/); if (!m) return null;
        const t = parse(today());
        let d = new Date(t.getFullYear(), +m[2] - 1, +m[3]);
        if (d < t) d = new Date(t.getFullYear() + 1, +m[2] - 1, +m[3]);
        const yr = m[1] !== '-' && m[1].length === 4 ? +m[1] : null;
        return { date: ymd(d), in: days(today(), ymd(d)), age: yr ? d.getFullYear() - yr : null };
    }

    // ── People helpers ─────────────────────────────────────────
    const name = p => p ? (p.nick || p.name || 'Someone') : 'Someone';
    const initials = p => (p.name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
    const colorOf = id => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
    const avatar = (p, cls = '') => {
        if (!p) return `<span class="av ${cls}">?</span>`;
        if (p.photo) return `<span class="av ${cls}"><img src="${esc(p.photo)}" alt=""></span>`;
        const [a, b] = colorOf(p.id);
        return `<span class="av ${cls}" style="background:linear-gradient(135deg,${a},${b})">${p.emoji ? `<span class="em">${esc(p.emoji)}</span>` : esc(initials(p))}</span>`;
    };
    const touchesOf = id => touches.filter(t => (t.personIds || []).includes(id)).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
    const lastOf = id => { let best = ''; for (const t of touches) if ((t.personIds || []).includes(id) && t.date > best && t.date <= today()) best = t.date; return best; };
    // Keep-in-touch status → { due: days until due (negative = overdue), last, score 0-100 }
    function status(p) {
        const last = lastOf(p.id) || (p.createdAt ? ymd(new Date(p.createdAt)) : today());
        if (!p.cadence) return { last: lastOf(p.id), due: null, score: null };
        const since = days(last, today());
        const due = p.cadence - since;
        const score = Math.round(K.clamp(100 - Math.max(0, since - p.cadence) / p.cadence * 100 + (due > 0 ? 0 : 0), 0, 100));
        return { last: lastOf(p.id), due, score: since <= p.cadence ? 100 : score };
    }
    const active = () => Array.from(people.values()).filter(p => !p.archived);

    // ── Storage ────────────────────────────────────────────────
    async function loadAll() {
        const all = await V.all(APP);
        people.clear(); touches = []; journal = [];
        for (const r of all) {
            if (r.type === 'person') people.set(r.id, r);
            else if (r.type === 'touch') touches.push(r);
            else if (r.type === 'journal') journal.push(r);
        }
        journal.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
    }
    async function save(rec) {
        rec.updatedAt = Date.now();
        if (!rec.createdAt) rec.createdAt = rec.updatedAt;
        rec.id = await V.put(APP, rec);
        if (rec.type === 'person') people.set(rec.id, rec);
        else if (rec.type === 'touch') { touches = touches.filter(t => t.id !== rec.id); touches.push(rec); }
        else if (rec.type === 'journal') { journal = journal.filter(t => t.id !== rec.id); journal.unshift(rec); journal.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0)); }
        return rec;
    }
    async function remove(rec) {
        await V.del(APP, rec.id);
        if (rec.type === 'person') people.delete(rec.id);
        else if (rec.type === 'touch') touches = touches.filter(t => t.id !== rec.id);
        else journal = journal.filter(t => t.id !== rec.id);
    }

    // ── Shell ──────────────────────────────────────────────────
    const NAV = [['home', 'house', 'Home'], ['people', 'users', 'People'], ['journal', 'notebook-pen', 'Journal'], ['followups', 'bell', 'Follow-ups'], ['settings', 'shield-check', 'Privacy & security']];
    function shell() {
        $('#app').innerHTML = `
        <aside class="c-side glass">
            <a class="brand" href="#/"><span class="logo circle-logo">C</span><span class="brand-txt">Circle<small>by WebDesks</small></span></a>
            <nav>${NAV.map(([id, ic, label]) => `<a href="#/${id === 'home' ? '' : id}" data-nav="${id}">${I(ic)}<span>${label}</span><b class="badge" data-badge="${id}" hidden></b></a>`).join('')}</nav>
            <div class="side-foot">
                <div class="pill ok" id="sync-pill">${I('lock', 'sm')} <span>Encrypted</span></div>
                <a class="small dim" href="/">${I('arrow-left', 'sm')} WebDesks</a>
            </div>
        </aside>
        <div class="c-main">
            <header class="c-top">
                <a class="brand sm mob-only" href="#/"><span class="logo circle-logo">C</span></a>
                <div class="search-wrap">${I('search', 'sm')}<input class="inp" id="q" type="search" placeholder="Search people, conversations, journal…" autocomplete="off" aria-label="Search"></div>
                <button class="btn primary" id="add-btn">${I('plus', 'sm')}<span class="hide-sm">New</span></button>
                <button class="icon-btn" id="lock-btn" title="Lock now">${I('lock')}</button>
            </header>
            <main id="main" class="c-view"></main>
        </div>
        <nav class="c-tabs glass">${NAV.slice(0, 4).map(([id, ic, label]) => `<a href="#/${id === 'home' ? '' : id}" data-nav="${id}">${I(ic)}<span>${label.split(' ')[0]}</span></a>`).join('')}<a href="#/settings" data-nav="settings">${I('shield-check')}<span>Privacy</span></a></nav>`;
        $('#lock-btn').onclick = () => V.lock();
        $('#add-btn').onclick = e => addMenu(e.currentTarget);
        const q = $('#q');
        q.addEventListener('input', K.debounce(() => { if (q.value.trim()) location.hash = '#/search'; renderSearch(); }, 150));
        q.addEventListener('keydown', e => { if (e.key === 'Escape') { q.value = ''; location.hash = '#/'; } });
        V.on('status', updatePill); updatePill();
        V.on('change', async () => { await loadAll(); route(); });
        document.addEventListener('keydown', e => {
            if (e.target.closest('input, textarea, select, [contenteditable]')) return;
            if (e.key === '/') { e.preventDefault(); q.focus(); }
            else if (e.key === 'n') { e.preventDefault(); editPerson(); }
            else if (e.key === 'l') { e.preventDefault(); logTouch(); }
            else if (e.key === 'j') { e.preventDefault(); editJournal(); }
        });
    }
    function updatePill() {
        const p = $('#sync-pill'); if (!p) return;
        p.className = 'pill ' + (V.status === 'error' ? 'warn' : 'ok');
        p.title = V.status === 'local' ? 'Your data is encrypted and saved on this device. Account sync starts once the server is set up.' : 'Everything is encrypted in your browser before it is saved or synced.';
        $('span', p).textContent = V.label();
    }
    function addMenu(btn) {
        closeMenus();
        const r = btn.getBoundingClientRect();
        const m = K.h(`<div class="menu glass" style="top:${r.bottom + 8}px;right:${Math.max(8, innerWidth - r.right)}px">
            <button data-a="p">${I('user-plus')}<span>Add a person</span><kbd>N</kbd></button>
            <button data-a="t">${I('message-circle')}<span>Log a conversation</span><kbd>L</kbd></button>
            <button data-a="j">${I('notebook-pen')}<span>Journal entry</span><kbd>J</kbd></button></div>`);
        document.body.appendChild(m);
        m.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; closeMenus(); ({ p: () => editPerson(), t: () => logTouch(), j: () => editJournal() })[b.dataset.a](); };
        setTimeout(() => document.addEventListener('click', closeMenus, { once: true }), 0);
    }
    const closeMenus = () => $$('.menu').forEach(m => m.remove());
    function badges() {
        const overdue = active().filter(p => { const s = status(p); return s.due !== null && s.due <= 0; }).length;
        const fu = touches.filter(t => t.followUp && t.followUp.text && !t.followUp.done && t.followUp.due && t.followUp.due <= today()).length;
        const set = (id, n) => { const b = $(`[data-badge="${id}"]`); if (b) { b.hidden = !n; b.textContent = n; } };
        set('home', overdue); set('followups', fu);
    }

    // ── Router ─────────────────────────────────────────────────
    function route() {
        closeMenus();
        const h = location.hash.replace(/^#\/?/, '');
        const [view, arg] = h.split('/');
        $$('[data-nav]').forEach(a => a.classList.toggle('on', (a.dataset.nav === (view || 'home')) || (view === 'person' && a.dataset.nav === 'people') || (view === 'entry' && a.dataset.nav === 'journal')));
        badges();
        const main = $('#main');
        main.scrollTop = 0;
        if (view !== 'search') $('#q').value = '';
        ({ '': renderHome, people: renderPeople, person: () => renderPerson(arg), journal: renderJournal, entry: () => renderEntry(arg), followups: renderFollowups, settings: renderSettings, search: renderSearch }[view] || renderHome)();
    }

    // ── Home ───────────────────────────────────────────────────
    function renderHome() {
        const t = today();
        const hour = new Date().getHours();
        const hi = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const ppl = active();
        const due = ppl.map(p => ({ p, s: status(p) })).filter(x => x.s.due !== null && x.s.due <= 3).sort((a, b) => a.s.due - b.s.due).slice(0, 8);
        const dates = [];
        for (const p of ppl) {
            const b = nextYearly(p.birthday); if (b && b.in <= 30) dates.push({ p, label: 'Birthday' + (b.age ? ` · turns ${b.age}` : ''), ...b, icon: '🎂' });
            for (const d of p.dates || []) { const n = nextYearly(d.date); if (n && n.in <= 30) dates.push({ p, label: d.label || 'Special day', ...n, icon: '📅' }); }
        }
        dates.sort((a, b) => a.in - b.in);
        const fus = touches.filter(x => x.followUp && x.followUp.text && !x.followUp.done).sort((a, b) => (a.followUp.due || '9999').localeCompare(b.followUp.due || '9999')).slice(0, 5);
        const recent = [...touches].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 5);
        const todayEntry = journal.find(j => j.date === t);
        const onThisDay = journal.filter(j => j.date && j.date.slice(5) === t.slice(5) && j.date.slice(0, 4) !== t.slice(0, 4));
        const month = touches.filter(x => x.date && days(x.date, t) < 30 && days(x.date, t) >= 0);
        const reached = new Set(month.flatMap(x => x.personIds || [])).size;
        const streak = journalStreak();
        const prompt = PROMPTS[Math.floor(Date.now() / 864e5) % PROMPTS.length];
        $('#main').innerHTML = `
        <div class="hero">
            <div><h1>${hi}${K.user && K.user.name ? ', ' + esc(K.user.name) : ''}.</h1><p class="dim">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
            <div class="stats">
                <div class="stat"><b>${ppl.length}</b><span>people</span></div>
                <div class="stat"><b>${reached}</b><span>reached in 30 days</span></div>
                <div class="stat"><b>${streak}</b><span>day journal streak</span></div>
            </div>
        </div>
        ${!ppl.length ? emptyStart() : ''}
        <div class="grid2">
            <section class="card glass">
                <div class="card-h"><h2>${I('hand-heart')} Reach out</h2><a href="#/people?sort=due" class="small">All people</a></div>
                ${due.length ? `<ul class="list">${due.map(({ p, s }) => `<li class="row-item" data-person="${p.id}">${avatar(p)}<div class="grow"><b>${esc(name(p))}</b><div class="small dim">Last: ${rel(s.last)}${(touchesOf(p.id)[0] || {}).summary ? ' · “' + esc(clip(touchesOf(p.id)[0].summary, 50)) + '”' : ''}</div></div><span class="due ${s.due < 0 ? 'late' : s.due === 0 ? 'now' : ''}">${s.due < 0 ? `${-s.due}d overdue` : s.due === 0 ? 'Today' : `in ${s.due}d`}</span><button class="btn sm" data-log="${p.id}">${I('message-circle', 'sm')} Log</button></li>`).join('')}</ul>`
                : `<p class="empty">${ppl.length ? 'You’re all caught up. 🎉 Set “keep in touch” on people to get reminders here.' : 'Add people and choose how often you want to keep in touch.'}</p>`}
            </section>
            <section class="card glass">
                <div class="card-h"><h2>${I('cake')} Coming up</h2></div>
                ${dates.length ? `<ul class="list">${dates.slice(0, 7).map(d => `<li class="row-item" data-person="${d.p.id}">${avatar(d.p)}<div class="grow"><b>${esc(name(d.p))}</b><div class="small dim">${d.icon} ${esc(d.label)} · ${fmt(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</div></div><span class="due ${d.in === 0 ? 'now' : ''}">${d.in === 0 ? 'Today!' : d.in === 1 ? 'Tomorrow' : `in ${d.in}d`}</span></li>`).join('')}</ul>` : '<p class="empty">No birthdays or special dates in the next 30 days.</p>'}
            </section>
            <section class="card glass">
                <div class="card-h"><h2>${I('notebook-pen')} Today’s journal</h2><a href="#/journal" class="small">Journal</a></div>
                ${todayEntry ? `<div class="j-prev" data-entry="${todayEntry.id}"><div class="j-mood">${MOODS[todayEntry.mood] || '📝'}</div><div><b>${esc(todayEntry.title || 'Today')}</b><p class="dim">${esc(clip(todayEntry.body, 220))}</p></div></div>`
                : `<p class="prompt">“${esc(prompt)}”</p><div class="mood-pick" id="quick-mood">${MOODS.slice(1).map((m, i) => `<button data-m="${i + 1}" title="${MOOD_NAMES[i + 1]}">${m}</button>`).join('')}</div><button class="btn primary wide" id="quick-j">${I('pen-line', 'sm')} Write today’s entry</button>`}
                ${onThisDay.length ? `<div class="otd"><div class="small dim">${I('history', 'sm')} On this day</div>${onThisDay.slice(0, 3).map(j => `<a href="#/entry/${j.id}" class="otd-item"><b>${j.date.slice(0, 4)}</b> ${MOODS[j.mood] || ''} ${esc(clip(j.title || j.body, 70))}</a>`).join('')}</div>` : ''}
            </section>
            <section class="card glass">
                <div class="card-h"><h2>${I('bell')} Follow-ups</h2><a href="#/followups" class="small">All</a></div>
                ${fus.length ? `<ul class="list">${fus.map(fuRow).join('')}</ul>` : '<p class="empty">Nothing to follow up on. Add one when you log a conversation (“send her that book”, “ask how the interview went”).</p>'}
            </section>
            <section class="card glass span2">
                <div class="card-h"><h2>${I('message-circle')} Recent conversations</h2><button class="btn sm" id="log-any">${I('plus', 'sm')} Log a conversation</button></div>
                ${recent.length ? `<ul class="timeline">${recent.map(touchItem).join('')}</ul>` : '<p class="empty">When you call, text or meet up with someone, log it here with what you talked about.</p>'}
            </section>
        </div>`;
        wireCommon();
        const qj = $('#quick-j'); if (qj) qj.onclick = () => editJournal({ mood: +($('#quick-mood .on') || {}).dataset?.m || 0, prompt });
        $$('#quick-mood button').forEach(b => b.onclick = () => { $$('#quick-mood button').forEach(x => x.classList.toggle('on', x === b)); });
        const la = $('#log-any'); if (la) la.onclick = () => logTouch();
        const es = $('#start-add'); if (es) es.onclick = () => editPerson();
        const ei = $('#start-import'); if (ei) ei.onclick = importContacts;
    }
    const emptyStart = () => `<section class="card glass start"><h2>Welcome to Circle 👋</h2><p class="dim">Start with the five to ten people you most want to stay close to. Everything you add is encrypted on this device before it’s saved — only your vault password can open it.</p><div class="row gap"><button class="btn primary" id="start-add">${I('user-plus', 'sm')} Add your first person</button><button class="btn" id="start-import">${I('upload', 'sm')} Import contacts (.vcf)</button></div></section>`;
    const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
    function journalStreak() {
        const set = new Set(journal.map(j => j.date));
        let n = 0, d = new Date();
        if (!set.has(ymd(d))) d.setDate(d.getDate() - 1);
        while (set.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
        return n;
    }
    function fuRow(t) {
        const f = t.followUp, ps = (t.personIds || []).map(id => people.get(id)).filter(Boolean);
        const late = f.due && f.due < today(), now = f.due === today();
        return `<li class="row-item fu"><button class="tick ${f.done ? 'on' : ''}" data-fu="${t.id}" aria-label="Mark done">${I('check', 'sm')}</button><div class="grow"><b>${esc(f.text)}</b><div class="small dim">${ps.map(p => esc(name(p))).join(', ') || '—'}${f.due ? ` · <span class="${late ? 'late-t' : now ? 'now-t' : ''}">${late ? 'was due ' : 'due '}${rel(f.due)}</span>` : ''}</div></div>${ps[0] ? avatar(ps[0], 'sm') : ''}</li>`;
    }
    function touchItem(t) {
        const ps = (t.personIds || []).map(id => people.get(id)).filter(Boolean);
        const [ic, label] = KINDS[t.kind] || KINDS.other;
        return `<li class="tl-item" data-touch="${t.id}"><div class="tl-ic">${ic}</div><div class="grow"><div class="tl-h"><b>${ps.map(p => `<a href="#/person/${p.id}">${esc(name(p))}</a>`).join(', ') || 'Someone'}</b><span class="dim small">${label} · ${fmt(t.date)}${t.mood ? ' · ' + MOODS[t.mood] : ''}</span></div>
            ${t.summary ? `<p class="tl-body">${esc(t.summary)}</p>` : ''}
            ${(t.topics || []).length ? `<div class="chips">${t.topics.map(x => `<span class="chip">#${esc(x)}</span>`).join('')}</div>` : ''}
            ${t.followUp && t.followUp.text ? `<div class="small fu-line ${t.followUp.done ? 'done' : ''}">${I('bell', 'sm')} ${esc(t.followUp.text)}${t.followUp.due ? ' · ' + fmt(t.followUp.due, { month: 'short', day: 'numeric' }) : ''}</div>` : ''}</div>
            <button class="icon-btn xs" data-edit-touch="${t.id}" aria-label="Edit">${I('pencil', 'sm')}</button></li>`;
    }
    function wireCommon(root = $('#main')) {
        $$('[data-person]', root).forEach(el => el.addEventListener('click', e => { if (e.target.closest('button, a')) return; location.hash = '#/person/' + el.dataset.person; }));
        $$('[data-log]', root).forEach(b => b.onclick = e => { e.stopPropagation(); logTouch({ personIds: [b.dataset.log] }); });
        $$('[data-edit-touch]', root).forEach(b => b.onclick = () => logTouch(touches.find(t => t.id === b.dataset.editTouch)));
        $$('[data-entry]', root).forEach(el => el.onclick = () => { location.hash = '#/entry/' + el.dataset.entry; });
        $$('[data-fu]', root).forEach(b => b.onclick = async e => {
            e.stopPropagation();
            const t = touches.find(x => x.id === b.dataset.fu); if (!t) return;
            t.followUp.done = !t.followUp.done; await save(t);
            K.toast(t.followUp.done ? 'Follow-up done ✓' : 'Marked not done'); route();
        });
    }

    // ── People ─────────────────────────────────────────────────
    let peopleFilter = { rel: '', circle: '', sort: 'due', archived: false };
    function renderPeople() {
        const sp = new URLSearchParams((location.hash.split('?')[1]) || '');
        if (sp.get('sort')) peopleFilter.sort = sp.get('sort');
        const all = Array.from(people.values());
        const circles = [...new Set(all.flatMap(p => p.circles || []))].sort();
        let list = all.filter(p => !!p.archived === peopleFilter.archived && (!peopleFilter.rel || p.relation === peopleFilter.rel) && (!peopleFilter.circle || (p.circles || []).includes(peopleFilter.circle)));
        const st = new Map(list.map(p => [p.id, status(p)]));
        const sorters = {
            due: (a, b) => (st.get(a.id).due ?? 1e9) - (st.get(b.id).due ?? 1e9) || name(a).localeCompare(name(b)),
            name: (a, b) => name(a).localeCompare(name(b)),
            recent: (a, b) => (st.get(b.id).last || '').localeCompare(st.get(a.id).last || ''),
            longest: (a, b) => (st.get(a.id).last || '').localeCompare(st.get(b.id).last || ''),
            birthday: (a, b) => ((nextYearly(a.birthday) || { in: 999 }).in) - ((nextYearly(b.birthday) || { in: 999 }).in)
        };
        list.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || sorters[peopleFilter.sort](a, b));
        $('#main').innerHTML = `
        <div class="page-h"><h1>People <span class="dim">${list.length}</span></h1>
            <div class="row gap"><button class="btn" id="imp">${I('upload', 'sm')} Import .vcf</button><button class="btn primary" id="addp">${I('user-plus', 'sm')} Add person</button></div></div>
        <div class="filters">
            <select class="inp" id="f-rel"><option value="">All relationships</option>${Object.entries(RELATIONS).map(([k, v]) => `<option value="${k}" ${peopleFilter.rel === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
            ${circles.length ? `<select class="inp" id="f-circle"><option value="">All circles</option>${circles.map(c => `<option ${peopleFilter.circle === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
            <select class="inp" id="f-sort">${[['due', 'Reach out soonest'], ['name', 'Name'], ['recent', 'Recently contacted'], ['longest', 'Longest since contact'], ['birthday', 'Next birthday']].map(([k, v]) => `<option value="${k}" ${peopleFilter.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <label class="check"><input type="checkbox" id="f-arch" ${peopleFilter.archived ? 'checked' : ''}> Archived</label>
        </div>
        ${list.length ? `<div class="people-grid">${list.map(p => personCard(p, st.get(p.id))).join('')}</div>` : (all.length ? '<p class="empty">No one matches these filters.</p>' : emptyStart())}`;
        $('#addp').onclick = () => editPerson();
        $('#imp').onclick = importContacts;
        const es = $('#start-add'); if (es) es.onclick = () => editPerson();
        const ei = $('#start-import'); if (ei) ei.onclick = importContacts;
        $('#f-rel').onchange = e => { peopleFilter.rel = e.target.value; renderPeople(); };
        if ($('#f-circle')) $('#f-circle').onchange = e => { peopleFilter.circle = e.target.value; renderPeople(); };
        $('#f-sort').onchange = e => { peopleFilter.sort = e.target.value; history.replaceState(null, '', '#/people'); renderPeople(); };
        $('#f-arch').onchange = e => { peopleFilter.archived = e.target.checked; renderPeople(); };
        wireCommon();
    }
    function personCard(p, s) {
        const b = nextYearly(p.birthday);
        const ring = s.score === null ? '' : `<svg class="ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" class="bg"/><circle cx="18" cy="18" r="16" class="fg ${s.score < 40 ? 'low' : s.score < 100 ? 'mid' : ''}" stroke-dasharray="${(s.score / 100 * 100.5).toFixed(1)} 100.5"/></svg>`;
        return `<article class="p-card glass" data-person="${p.id}">
            <div class="p-av">${ring}${avatar(p, 'lg')}</div>
            <div class="p-name">${p.favorite ? '⭐ ' : ''}${esc(p.name || 'Someone')}</div>
            <div class="small dim">${RELATIONS[p.relation] || ''}${p.city ? ' · ' + esc(p.city) : ''}</div>
            <div class="p-meta small"><span>${I('message-circle', 'sm')} ${rel(s.last)}</span>${s.due !== null ? `<span class="due ${s.due < 0 ? 'late' : s.due === 0 ? 'now' : ''}">${s.due < 0 ? `${-s.due}d overdue` : s.due === 0 ? 'due today' : `due in ${s.due}d`}</span>` : ''}${b && b.in <= 30 ? `<span>🎂 ${b.in === 0 ? 'today' : `in ${b.in}d`}</span>` : ''}</div>
            ${(p.circles || []).length ? `<div class="chips">${p.circles.slice(0, 3).map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>` : ''}
            <button class="btn sm wide" data-log="${p.id}">${I('message-circle', 'sm')} Log conversation</button>
        </article>`;
    }

    function renderPerson(id) {
        const p = people.get(id);
        if (!p) { $('#main').innerHTML = '<p class="empty">That person couldn’t be found. <a href="#/people">Back to people</a></p>'; return; }
        const s = status(p), ts = touchesOf(id);
        const mentions = journal.filter(j => (j.people || []).includes(id));
        const b = nextYearly(p.birthday);
        const kinds = {}; ts.forEach(t => { kinds[t.kind] = (kinds[t.kind] || 0) + 1; });
        const yearCount = ts.filter(t => days(t.date, today()) <= 365).length;
        const info = [
            ['phone', 'Phone', p.phone && `<a href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${esc(p.phone)}</a>`],
            ['mail', 'Email', p.email && `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`],
            ['at-sign', 'Socials', p.socials && esc(p.socials)],
            ['map-pin', 'Lives in', p.city && esc(p.city)],
            ['cake', 'Birthday', p.birthday && `${fmt(p.birthday.startsWith('-') ? '2000' + p.birthday.slice(1) : p.birthday, { month: 'long', day: 'numeric', ...(p.birthday.startsWith('-') ? {} : { year: 'numeric' }) })}${b ? ` · ${b.in === 0 ? 'today! 🎉' : `in ${b.in} days`}${b.age ? ` (turns ${b.age})` : ''}` : ''}`],
            ['briefcase', 'Work', p.work && esc(p.work)],
            ['handshake', 'How we met', p.howMet && esc(p.howMet) + (p.metOn ? ` · ${fmt(p.metOn)}` : '')],
            ['users', 'Family & pets', p.family && esc(p.family)],
            ['heart', 'Loves', p.likes && esc(p.likes)],
            ['gift', 'Gift ideas', p.gifts && esc(p.gifts)],
            ['calendar', 'Important dates', (p.dates || []).length && p.dates.map(d => `${esc(d.label)}: ${fmt(d.date)}`).join('<br>')]
        ].filter(x => x[2]);
        $('#main').innerHTML = `
        <a href="#/people" class="back small">${I('arrow-left', 'sm')} People</a>
        <section class="person-h glass">
            ${avatar(p, 'xl')}
            <div class="grow">
                <h1>${esc(p.name || 'Someone')} ${p.favorite ? '<span title="Favourite">⭐</span>' : ''}</h1>
                <div class="dim">${p.nick ? `“${esc(p.nick)}” · ` : ''}${RELATIONS[p.relation] || ''}${(p.circles || []).length ? ' · ' + p.circles.map(esc).join(', ') : ''}</div>
                <div class="p-stats">
                    <div><b>${rel(s.last)}</b><span>last reached out</span></div>
                    <div><b>${p.cadence ? (CADENCES.find(c => c[0] === p.cadence) || [0, `Every ${p.cadence} days`])[1] : '—'}</b><span>keep in touch</span></div>
                    <div><b class="${s.due !== null && s.due < 0 ? 'late-t' : ''}">${s.due === null ? '—' : s.due < 0 ? `${-s.due} days overdue` : s.due === 0 ? 'Today' : `In ${s.due} days`}</b><span>next reach-out</span></div>
                    <div><b>${yearCount}</b><span>conversations this year</span></div>
                </div>
            </div>
            <div class="p-actions">
                <button class="btn primary" id="p-log">${I('message-circle', 'sm')} Log conversation</button>
                <div class="row gap">
                    ${p.phone ? `<a class="icon-btn" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}" title="Call">${I('phone')}</a><a class="icon-btn" href="sms:${esc(p.phone.replace(/[^\d+]/g, ''))}" title="Text">${I('message-circle')}</a>` : ''}
                    ${p.email ? `<a class="icon-btn" href="mailto:${esc(p.email)}" title="Email">${I('mail')}</a>` : ''}
                    <button class="icon-btn" id="p-fav" title="${p.favorite ? 'Remove from favourites' : 'Favourite'}">${I('star')}</button>
                    <button class="icon-btn" id="p-edit" title="Edit">${I('pencil')}</button>
                    <button class="icon-btn" id="p-more" title="More">${I('ellipsis')}</button>
                </div>
            </div>
        </section>
        <div class="grid-person">
            <div>
                <section class="card glass">
                    <div class="card-h"><h2>${I('history')} Timeline</h2><span class="small dim">${Object.entries(kinds).map(([k, n]) => `${(KINDS[k] || KINDS.other)[0]} ${n}`).join('  ')}</span></div>
                    ${ts.length || mentions.length ? `<ul class="timeline">${[...ts.map(t => ({ d: t.date, html: touchItem(t) })), ...mentions.map(j => ({ d: j.date, html: `<li class="tl-item" data-entry="${j.id}"><div class="tl-ic">📓</div><div class="grow"><div class="tl-h"><b>Journal${j.title ? ': ' + esc(j.title) : ''}</b><span class="dim small">${fmt(j.date)} ${MOODS[j.mood] || ''}</span></div><p class="tl-body">${esc(clip(j.body, 240))}</p></div></li>` }))].sort((a, b) => (b.d || '').localeCompare(a.d || '')).map(x => x.html).join('')}</ul>` : `<p class="empty">No conversations logged yet. What did you last talk about with ${esc(name(p))}?</p>`}
                </section>
            </div>
            <div>
                <section class="card glass">
                    <div class="card-h"><h2>${I('info')} About</h2><button class="btn sm" id="p-edit2">${I('pencil', 'sm')} Edit</button></div>
                    ${info.length ? `<dl class="info">${info.map(([ic, l, v]) => `<div><dt>${I(ic, 'sm')} ${l}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '<p class="empty">Add their birthday, how you met, what they love and gift ideas.</p>'}
                </section>
                ${p.notes ? `<section class="card glass"><div class="card-h"><h2>${I('notebook')} Notes</h2></div><p class="notes">${esc(p.notes)}</p></section>` : ''}
            </div>
        </div>`;
        $('#p-log').onclick = () => logTouch({ personIds: [id] });
        $('#p-edit').onclick = $('#p-edit2').onclick = () => editPerson(p);
        $('#p-fav').onclick = async () => { p.favorite = !p.favorite; await save(p); renderPerson(id); };
        $('#p-more').onclick = e => {
            closeMenus();
            const r = e.currentTarget.getBoundingClientRect();
            const m = K.h(`<div class="menu glass" style="top:${r.bottom + 6}px;right:${Math.max(8, innerWidth - r.right)}px">
                <button data-a="j">${I('notebook-pen')}<span>Journal about ${esc(name(p))}</span></button>
                <button data-a="a">${I('archive')}<span>${p.archived ? 'Unarchive' : 'Archive'}</span></button>
                <button data-a="v">${I('download')}<span>Export contact (.vcf)</span></button>
                <div class="sep-h"></div><button data-a="d" class="danger">${I('trash-2')}<span>Delete person</span></button></div>`);
            document.body.appendChild(m);
            setTimeout(() => document.addEventListener('click', closeMenus, { once: true }), 0);
            m.onclick = async ev => {
                const b = ev.target.closest('[data-a]'); if (!b) return; closeMenus();
                if (b.dataset.a === 'j') editJournal({ people: [id] });
                if (b.dataset.a === 'a') { p.archived = !p.archived; await save(p); K.toast(p.archived ? 'Archived' : 'Back in your circle'); renderPerson(id); }
                if (b.dataset.a === 'v') K.download(new Blob([toVcf([p])], { type: 'text/vcard' }), (p.name || 'contact').replace(/[^\w ]+/g, '') + '.vcf');
                if (b.dataset.a === 'd') {
                    if (!await K.confirm('Delete ' + (p.name || 'this person') + '?', `This removes them and ${ts.length} logged conversation${ts.length === 1 ? '' : 's'} that only involve them. Journal entries stay.`)) return;
                    for (const t of ts) { if ((t.personIds || []).length <= 1) await remove(t); else { t.personIds = t.personIds.filter(x => x !== id); await save(t); } }
                    await remove(p); K.toast('Deleted'); location.hash = '#/people';
                }
            };
        };
        wireCommon();
    }

    // Person editor
    async function editPerson(p) {
        const isNew = !p;
        p = Object.assign({ type: 'person', name: '', relation: 'friend', cadence: 30, circles: [], dates: [] }, p ? JSON.parse(JSON.stringify(p)) : {});
        const allCircles = [...new Set(Array.from(people.values()).flatMap(x => x.circles || []))];
        const f = (id, label, val, attrs = '') => `<div><label class="lbl" for="${id}">${label}</label><input class="inp" id="${id}" value="${esc(val || '')}" ${attrs}></div>`;
        const ta = (id, label, val, ph = '') => `<div class="full"><label class="lbl" for="${id}">${label}</label><textarea class="inp" id="${id}" rows="2" placeholder="${esc(ph)}">${esc(val || '')}</textarea></div>`;
        let photo = p.photo || '', emoji = p.emoji || '';
        const ok = await K.modal({
            title: isNew ? 'Add a person' : 'Edit ' + (p.name || 'person'), wide: true, cls: 'p-edit',
            body: `<div class="pe-top"><div class="pe-av" id="pe-av"></div><div class="grow">
                    ${f('pe-name', 'Name', p.name, 'placeholder="Full name" required')}
                    <div class="pe-av-btns"><button type="button" class="btn sm" id="pe-photo">${I('image', 'sm')} Photo</button><button type="button" class="btn sm" id="pe-emoji">${I('smile', 'sm')} Emoji</button><button type="button" class="btn sm ghost" id="pe-clear">Initials</button></div></div></div>
                <div class="emoji-grid" id="pe-emojis" hidden>${EMOJIS.map(e => `<button type="button">${e}</button>`).join('')}</div>
                <div class="form-grid">
                    ${f('pe-nick', 'Nickname', p.nick, 'placeholder="What you call them"')}
                    <div><label class="lbl" for="pe-rel">Relationship</label><select class="inp" id="pe-rel">${Object.entries(RELATIONS).map(([k, v]) => `<option value="${k}" ${p.relation === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
                    <div><label class="lbl" for="pe-cad">Keep in touch</label><select class="inp" id="pe-cad">${CADENCES.map(([d, l]) => `<option value="${d}" ${+p.cadence === d ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
                    <div><label class="lbl" for="pe-circles">Circles <span class="dim">comma separated</span></label><input class="inp" id="pe-circles" list="pe-cl" value="${esc((p.circles || []).join(', '))}" placeholder="College, Book club"><datalist id="pe-cl">${allCircles.map(c => `<option>${esc(c)}</option>`).join('')}</datalist></div>
                    <div><label class="lbl" for="pe-bday">Birthday</label><input class="inp" id="pe-bday" type="date" value="${esc(p.birthday && !p.birthday.startsWith('-') ? p.birthday : '')}"><label class="check small"><input type="checkbox" id="pe-noyear" ${p.birthday && p.birthday.startsWith('-') ? 'checked' : ''}> Don’t know the year</label></div>
                    ${f('pe-city', 'Lives in', p.city, 'placeholder="City"')}
                    ${f('pe-phone', 'Phone', p.phone, 'type="tel" autocomplete="off"')}
                    ${f('pe-email', 'Email', p.email, 'type="email" autocomplete="off"')}
                    ${f('pe-soc', 'Socials', p.socials, 'placeholder="@handle, links"')}
                    ${f('pe-work', 'Work', p.work, 'placeholder="Job, company"')}
                    ${f('pe-how', 'How you met', p.howMet, 'placeholder="Freshman dorm, Sam’s wedding…"')}
                    ${f('pe-meton', 'Met on', p.metOn, 'type="date"')}
                    ${ta('pe-fam', 'Family & pets', p.family, 'Partner Jess, kids Mia (6) and Leo (3), dog Biscuit')}
                    ${ta('pe-likes', 'Loves', p.likes, 'Sci-fi, oat lattes, hiking, Taylor Swift')}
                    ${ta('pe-gifts', 'Gift ideas', p.gifts, 'That ceramic class she mentioned')}
                    <div class="full"><label class="lbl">Important dates</label><div id="pe-dates"></div><button type="button" class="btn sm" id="pe-adddate">${I('plus', 'sm')} Add a date</button></div>
                    ${ta('pe-notes', 'Notes', p.notes, 'Anything you want to remember')}
                </div>`,
            actions: [{ label: 'Cancel' }, {
                label: isNew ? 'Add person' : 'Save', primary: true, value: b => {
                    const v = id => $('#' + id, b).value.trim();
                    if (!v('pe-name')) { $('#pe-name', b).focus(); K.toast('Add a name'); return false; }
                    const bd = v('pe-bday');
                    Object.assign(p, {
                        name: v('pe-name').slice(0, 120), nick: v('pe-nick'), relation: v('pe-rel'), cadence: +v('pe-cad'),
                        circles: v('pe-circles').split(',').map(s => s.trim()).filter(Boolean).slice(0, 12),
                        birthday: bd ? ($('#pe-noyear', b).checked ? '-' + bd.slice(4) : bd) : '',
                        city: v('pe-city'), phone: v('pe-phone'), email: v('pe-email'), socials: v('pe-soc'), work: v('pe-work'), howMet: v('pe-how'), metOn: v('pe-meton'),
                        family: v('pe-fam'), likes: v('pe-likes'), gifts: v('pe-gifts'), notes: v('pe-notes'), photo, emoji,
                        dates: $$('.date-row', b).map(r => ({ label: $('input[type=text]', r).value.trim(), date: $('input[type=date]', r).value })).filter(d => d.date)
                    });
                    return true;
                }
            }],
            onOpen: b => {
                const drawAv = () => { $('#pe-av', b).innerHTML = avatar(Object.assign({}, p, { id: p.id || 'new', photo, emoji, name: $('#pe-name', b).value || '?' }), 'xl'); };
                drawAv();
                $('#pe-name', b).addEventListener('input', drawAv);
                $('#pe-photo', b).onclick = async () => { const [file] = await K.pickFile('image/*'); if (!file) return; photo = await shrink(file); emoji = ''; drawAv(); };
                $('#pe-emoji', b).onclick = () => { $('#pe-emojis', b).hidden = !$('#pe-emojis', b).hidden; };
                $('#pe-clear', b).onclick = () => { photo = ''; emoji = ''; drawAv(); };
                $('#pe-emojis', b).onclick = e => { const x = e.target.closest('button'); if (!x) return; emoji = x.textContent; photo = ''; drawAv(); };
                const addDate = (d = {}) => { const r = K.h(`<div class="date-row row gap"><input class="inp" type="text" placeholder="Anniversary, kid’s birthday…" value="${esc(d.label || '')}"><input class="inp" type="date" value="${esc(d.date || '')}"><button type="button" class="icon-btn xs">${I('x', 'sm')}</button></div>`); $('button', r).onclick = () => r.remove(); $('#pe-dates', b).appendChild(r); };
                (p.dates || []).forEach(addDate);
                $('#pe-adddate', b).onclick = () => addDate();
            }
        });
        if (!ok) return;
        await save(p);
        K.toast(isNew ? `${name(p)} added 🔐` : 'Saved');
        if (isNew) location.hash = '#/person/' + p.id; else route();
    }
    // Photos are shrunk to 256 px JPEG before they're encrypted.
    function shrink(file) {
        return new Promise((res, rej) => {
            const img = new Image(), url = URL.createObjectURL(file);
            img.onload = () => {
                const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
                const k = Math.max(s / img.width, s / img.height), w = img.width * k, h = img.height * k;
                c.getContext('2d').drawImage(img, (s - w) / 2, (s - h) / 2, w, h);
                URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', .82));
            };
            img.onerror = rej; img.src = url;
        });
    }

    // ── Touchpoints ────────────────────────────────────────────
    async function logTouch(t) {
        const isNew = !t || !t.id;
        t = Object.assign({ type: 'touch', personIds: [], date: today(), kind: 'call', summary: '', topics: [], mood: 0, followUp: { text: '', due: '', done: false } }, t ? JSON.parse(JSON.stringify(t)) : {});
        if (!t.followUp) t.followUp = { text: '', due: '', done: false };
        const sel = new Set(t.personIds);
        const ok = await K.modal({
            title: isNew ? 'Log a conversation' : 'Edit conversation', wide: true,
            body: `<label class="lbl">Who</label>
                <div class="who"><div class="chips" id="lt-sel"></div><input class="inp" id="lt-find" placeholder="Type a name…" autocomplete="off"><div class="suggest" id="lt-sug" hidden></div></div>
                <div class="form-grid">
                    <div><label class="lbl" for="lt-date">When</label><input class="inp" type="date" id="lt-date" value="${esc(t.date)}" max="${ymd(new Date(Date.now() + 365 * 864e5))}"></div>
                    <div><label class="lbl">How it felt</label><div class="mood-pick" id="lt-mood">${MOODS.slice(1).map((m, i) => `<button type="button" data-m="${i + 1}" class="${t.mood === i + 1 ? 'on' : ''}" title="${MOOD_NAMES[i + 1]}">${m}</button>`).join('')}</div></div>
                </div>
                <label class="lbl">How</label>
                <div class="kind-pick" id="lt-kind">${Object.entries(KINDS).map(([k, [ic, l]]) => `<button type="button" data-k="${k}" class="${t.kind === k ? 'on' : ''}"><span>${ic}</span>${l}</button>`).join('')}</div>
                <label class="lbl" for="lt-sum">What did you talk about?</label>
                <textarea class="inp" id="lt-sum" rows="5" placeholder="She just started a new job at the hospital, is nervous about the night shifts. Planning a trip to Portugal in May. Her mom’s surgery went well.">${esc(t.summary)}</textarea>
                <label class="lbl" for="lt-topics">Topics <span class="dim">comma separated</span></label>
                <input class="inp" id="lt-topics" value="${esc((t.topics || []).join(', '))}" placeholder="new job, travel, family">
                <div class="fu-box"><label class="lbl" for="lt-fu">${I('bell', 'sm')} Follow up</label>
                <div class="form-grid"><input class="inp" id="lt-fu" value="${esc(t.followUp.text)}" placeholder="Ask how the first week went"><input class="inp" type="date" id="lt-fud" value="${esc(t.followUp.due)}"></div>
                <div class="row gap small">${[['3 days', 3], ['1 week', 7], ['2 weeks', 14], ['1 month', 30]].map(([l, d]) => `<button type="button" class="btn sm ghost" data-fud="${d}">+${l}</button>`).join('')}</div></div>`,
            actions: [...(isNew ? [] : [{ label: 'Delete', danger: true, value: 'delete' }]), { label: 'Cancel' }, {
                label: isNew ? 'Save conversation' : 'Save', primary: true, value: b => {
                    if (!sel.size) { K.toast('Pick who you talked to'); $('#lt-find', b).focus(); return false; }
                    t.personIds = [...sel];
                    t.date = $('#lt-date', b).value || today();
                    t.summary = $('#lt-sum', b).value.trim();
                    t.topics = $('#lt-topics', b).value.split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean).slice(0, 12);
                    t.followUp = { text: $('#lt-fu', b).value.trim(), due: $('#lt-fud', b).value, done: t.followUp.done && !!$('#lt-fu', b).value.trim() };
                    return true;
                }
            }],
            onOpen: b => {
                const drawSel = () => { $('#lt-sel', b).innerHTML = [...sel].map(id => people.get(id)).filter(Boolean).map(p => `<span class="chip person-chip">${avatar(p, 'xs')} ${esc(name(p))}<button type="button" data-rm="${p.id}" aria-label="Remove">×</button></span>`).join(''); };
                drawSel();
                $('#lt-sel', b).onclick = e => { const x = e.target.closest('[data-rm]'); if (x) { sel.delete(x.dataset.rm); drawSel(); } };
                const find = $('#lt-find', b), sug = $('#lt-sug', b);
                const showSug = () => {
                    const q = find.value.trim().toLowerCase();
                    const list = active().filter(p => !sel.has(p.id) && (!q || (p.name + ' ' + (p.nick || '')).toLowerCase().includes(q))).sort((a, x) => name(a).localeCompare(name(x))).slice(0, 7);
                    sug.innerHTML = list.map(p => `<button type="button" data-add="${p.id}">${avatar(p, 'xs')} ${esc(p.name)}</button>`).join('') + (q ? `<button type="button" data-new="1">${I('user-plus', 'sm')} Add “${esc(find.value.trim())}” as a new person</button>` : '');
                    sug.hidden = !sug.innerHTML;
                };
                find.addEventListener('focus', showSug); find.addEventListener('input', showSug);
                find.addEventListener('blur', () => setTimeout(() => { sug.hidden = true; }, 180));
                find.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const first = $('button', sug); if (first) first.click(); } });
                sug.onclick = async e => {
                    const a = e.target.closest('[data-add]'), n = e.target.closest('[data-new]');
                    if (a) sel.add(a.dataset.add);
                    if (n) { const p = await save({ type: 'person', name: find.value.trim().slice(0, 120), relation: 'friend', cadence: 30, circles: [], dates: [] }); sel.add(p.id); K.toast(`${p.name} added`); }
                    find.value = ''; drawSel(); find.focus(); showSug();
                };
                if (!sel.size) setTimeout(() => find.focus(), 70); else setTimeout(() => $('#lt-sum', b).focus(), 70);
                $('#lt-mood', b).onclick = e => { const x = e.target.closest('[data-m]'); if (!x) return; t.mood = t.mood === +x.dataset.m ? 0 : +x.dataset.m; $$('#lt-mood button', b).forEach(y => y.classList.toggle('on', +y.dataset.m === t.mood)); };
                $('#lt-kind', b).onclick = e => { const x = e.target.closest('[data-k]'); if (!x) return; t.kind = x.dataset.k; $$('#lt-kind button', b).forEach(y => y.classList.toggle('on', y === x)); };
                $$('[data-fud]', b).forEach(x => x.onclick = () => { const d = new Date(); d.setDate(d.getDate() + +x.dataset.fud); $('#lt-fud', b).value = ymd(d); if (!$('#lt-fu', b).value) $('#lt-fu', b).focus(); });
            }
        });
        if (ok === 'delete') { if (await K.confirm('Delete this conversation?', 'It will be removed from everyone’s timeline.')) { await remove(t); K.toast('Deleted'); route(); } return; }
        if (!ok) return;
        await save(t);
        K.toast('Conversation saved 🔐');
        route();
    }

    // ── Follow-ups ─────────────────────────────────────────────
    function renderFollowups() {
        const all = touches.filter(t => t.followUp && t.followUp.text);
        const open = all.filter(t => !t.followUp.done).sort((a, b) => (a.followUp.due || '9999').localeCompare(b.followUp.due || '9999'));
        const done = all.filter(t => t.followUp.done).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 20);
        $('#main').innerHTML = `<div class="page-h"><h1>Follow-ups <span class="dim">${open.length}</span></h1></div>
            <section class="card glass">${open.length ? `<ul class="list">${open.map(fuRow).join('')}</ul>` : '<p class="empty">No open follow-ups. Add one when you log a conversation.</p>'}</section>
            ${done.length ? `<h3 class="dim sub-h">Done recently</h3><section class="card glass faded"><ul class="list">${done.map(fuRow).join('')}</ul></section>` : ''}`;
        wireCommon();
    }

    // ── Journal ────────────────────────────────────────────────
    let jFilter = { tag: '', q: '' };
    function renderJournal() {
        const tags = {}; journal.forEach(j => (j.tags || []).forEach(t => { tags[t] = (tags[t] || 0) + 1; }));
        let list = journal.filter(j => (!jFilter.tag || (j.tags || []).includes(jFilter.tag)));
        const words = journal.reduce((a, j) => a + String(j.body || '').split(/\s+/).filter(Boolean).length, 0);
        const moodAvg = (() => { const m = journal.filter(j => j.mood && days(j.date, today()) < 30); return m.length ? m.reduce((a, j) => a + j.mood, 0) / m.length : 0; })();
        $('#main').innerHTML = `
        <div class="page-h"><h1>Journal</h1><button class="btn primary" id="j-new">${I('pen-line', 'sm')} New entry</button></div>
        <div class="j-top">
            <section class="card glass heat-card"><div class="card-h"><h2>${I('calendar')} This year</h2><span class="small dim">${journal.length} entries · ${words.toLocaleString()} words · ${journalStreak()} day streak${moodAvg ? ` · 30-day mood ${MOODS[Math.round(moodAvg)]}` : ''}</span></div>${heatmap()}</section>
        </div>
        ${Object.keys(tags).length ? `<div class="chips tag-filter"><button class="chip ${!jFilter.tag ? 'on' : ''}" data-tag="">All</button>${Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([t, n]) => `<button class="chip ${jFilter.tag === t ? 'on' : ''}" data-tag="${esc(t)}">#${esc(t)} <span class="dim">${n}</span></button>`).join('')}</div>` : ''}
        ${list.length ? `<div class="entries">${list.map(entryCard).join('')}</div>` : `<section class="card glass"><p class="empty">Your journal is empty. Today’s prompt: <i>“${esc(PROMPTS[Math.floor(Date.now() / 864e5) % PROMPTS.length])}”</i></p></section>`}`;
        $('#j-new').onclick = () => editJournal();
        $$('[data-tag]').forEach(b => b.onclick = () => { jFilter.tag = b.dataset.tag; renderJournal(); });
        $$('[data-day]').forEach(c => c.onclick = () => { const j = journal.find(x => x.date === c.dataset.day); if (j) location.hash = '#/entry/' + j.id; else editJournal({ date: c.dataset.day }); });
        wireCommon();
    }
    function entryCard(j) {
        const ps = (j.people || []).map(id => people.get(id)).filter(Boolean);
        return `<article class="entry glass" data-entry="${j.id}"><div class="e-date"><b>${parse(j.date).getDate()}</b><span>${parse(j.date).toLocaleDateString(undefined, { month: 'short' })}</span><small>${j.date.slice(0, 4)}</small></div>
            <div class="grow"><div class="e-h"><b>${esc(j.title || parse(j.date).toLocaleDateString(undefined, { weekday: 'long' }))}</b><span class="e-mood">${MOODS[j.mood] || ''}</span></div>
            <p class="dim">${esc(clip(j.body, 260))}</p>
            <div class="chips">${ps.map(p => `<span class="chip person-chip">${avatar(p, 'xs')} ${esc(name(p))}</span>`).join('')}${(j.tags || []).map(t => `<span class="chip">#${esc(t)}</span>`).join('')}</div></div></article>`;
    }
    function heatmap() {
        const end = new Date(); const start = new Date(); start.setDate(start.getDate() - 364); start.setDate(start.getDate() - start.getDay());
        const map = new Map(journal.map(j => [j.date, j]));
        let cells = '', d = new Date(start);
        while (d <= end) {
            const k = ymd(d), j = map.get(k);
            cells += `<button class="hc ${j ? 'm' + (j.mood || 3) : ''}" data-day="${k}" title="${fmt(k)}${j ? ' · ' + esc(clip(j.title || j.body, 40)) : ''}"></button>`;
            d.setDate(d.getDate() + 1);
        }
        return `<div class="heat">${cells}</div><div class="heat-legend small dim">${MOODS.slice(1).map((m, i) => `<span><i class="hc m${i + 1}"></i>${m}</span>`).join('')}</div>`;
    }
    function renderEntry(id) {
        const j = journal.find(x => x.id === id);
        if (!j) { $('#main').innerHTML = '<p class="empty">Entry not found. <a href="#/journal">Journal</a></p>'; return; }
        const ps = (j.people || []).map(x => people.get(x)).filter(Boolean);
        $('#main').innerHTML = `<a href="#/journal" class="back small">${I('arrow-left', 'sm')} Journal</a>
            <article class="card glass read">
                <div class="read-h"><div><div class="dim small">${parse(j.date).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div><h1>${esc(j.title || 'Journal entry')} <span>${MOODS[j.mood] || ''}</span></h1></div>
                <div class="row gap"><button class="btn sm" id="e-edit">${I('pencil', 'sm')} Edit</button><button class="icon-btn" id="e-del" title="Delete">${I('trash-2')}</button></div></div>
                ${j.gratitude ? `<div class="grat"><b>🙏 Grateful for</b> ${esc(j.gratitude)}</div>` : ''}
                <div class="read-body">${esc(j.body).replace(/\n/g, '<br>')}</div>
                ${ps.length ? `<div class="chips">${ps.map(p => `<a class="chip person-chip" href="#/person/${p.id}">${avatar(p, 'xs')} ${esc(name(p))}</a>`).join('')}</div>` : ''}
                ${(j.tags || []).length ? `<div class="chips">${j.tags.map(t => `<span class="chip">#${esc(t)}</span>`).join('')}</div>` : ''}
            </article>`;
        $('#e-edit').onclick = () => editJournal(j);
        $('#e-del').onclick = async () => { if (await K.confirm('Delete this entry?', 'This can’t be undone.')) { await remove(j); K.toast('Deleted'); location.hash = '#/journal'; } };
    }
    async function editJournal(j) {
        const isNew = !j || !j.id;
        const prompt = (j && j.prompt) || '';
        j = Object.assign({ type: 'journal', date: today(), title: '', body: '', mood: 0, tags: [], people: [], gratitude: '' }, j ? JSON.parse(JSON.stringify(j)) : {});
        delete j.prompt;
        if (isNew && !j.title && j.date === today() && journal.find(x => x.date === today()) && !(j.people || []).length) { /* a second entry today is fine */ }
        const sel = new Set(j.people || []);
        const ok = await K.modal({
            title: isNew ? 'New journal entry' : 'Edit entry', wide: true, cls: 'j-edit',
            body: `<div class="form-grid"><div><label class="lbl" for="je-date">Date</label><input class="inp" type="date" id="je-date" value="${esc(j.date)}"></div>
                <div><label class="lbl">Mood</label><div class="mood-pick" id="je-mood">${MOODS.slice(1).map((m, i) => `<button type="button" data-m="${i + 1}" class="${j.mood === i + 1 ? 'on' : ''}" title="${MOOD_NAMES[i + 1]}">${m}</button>`).join('')}</div></div></div>
                <input class="inp title-inp" id="je-title" value="${esc(j.title)}" placeholder="Title (optional)">
                ${prompt ? `<p class="prompt small">“${esc(prompt)}”</p>` : ''}
                <textarea class="inp body-inp" id="je-body" rows="11" placeholder="Write freely. It’s encrypted before it’s saved — only you can read it.">${esc(j.body)}</textarea>
                <div class="small dim right" id="je-wc"></div>
                <label class="lbl" for="je-grat">🙏 Grateful for</label><input class="inp" id="je-grat" value="${esc(j.gratitude || '')}" placeholder="One thing, big or small">
                <div class="form-grid"><div><label class="lbl" for="je-tags">Tags</label><input class="inp" id="je-tags" value="${esc((j.tags || []).join(', '))}" placeholder="work, travel, health"></div>
                <div><label class="lbl">People in this entry</label><select class="inp" id="je-people"><option value="">+ Add a person…</option>${active().sort((a, b) => name(a).localeCompare(name(b))).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><div class="chips" id="je-sel"></div></div></div>`,
            actions: [{ label: 'Cancel' }, {
                label: 'Save entry', primary: true, value: b => {
                    j.date = $('#je-date', b).value || today();
                    j.title = $('#je-title', b).value.trim().slice(0, 200);
                    j.body = $('#je-body', b).value;
                    j.gratitude = $('#je-grat', b).value.trim();
                    j.tags = $('#je-tags', b).value.split(',').map(s => s.trim().replace(/^#/, '').toLowerCase()).filter(Boolean).slice(0, 12);
                    j.people = [...sel];
                    if (!j.body.trim() && !j.title && !j.mood) { K.toast('Write something first'); return false; }
                    return true;
                }
            }],
            onOpen: b => {
                const wc = () => { const n = $('#je-body', b).value.split(/\s+/).filter(Boolean).length; $('#je-wc', b).textContent = n ? `${n} words` : ''; };
                $('#je-body', b).addEventListener('input', wc); wc();
                $('#je-mood', b).onclick = e => { const x = e.target.closest('[data-m]'); if (!x) return; j.mood = j.mood === +x.dataset.m ? 0 : +x.dataset.m; $$('#je-mood button', b).forEach(y => y.classList.toggle('on', +y.dataset.m === j.mood)); };
                const drawSel = () => { $('#je-sel', b).innerHTML = [...sel].map(id => people.get(id)).filter(Boolean).map(p => `<span class="chip person-chip">${avatar(p, 'xs')} ${esc(name(p))}<button type="button" data-rm="${p.id}">×</button></span>`).join(''); };
                drawSel();
                $('#je-people', b).onchange = e => { if (e.target.value) sel.add(e.target.value); e.target.value = ''; drawSel(); };
                $('#je-sel', b).onclick = e => { const x = e.target.closest('[data-rm]'); if (x) { sel.delete(x.dataset.rm); drawSel(); } };
                setTimeout(() => $('#je-body', b).focus(), 80);
            }
        });
        if (!ok) return;
        await save(j);
        K.toast('Entry saved 🔐');
        location.hash = '#/entry/' + j.id;
        if (location.hash === '#/entry/' + j.id) route();
    }

    // ── Search ─────────────────────────────────────────────────
    function renderSearch() {
        const q = $('#q').value.trim().toLowerCase();
        if (!q) { if (location.hash === '#/search') location.hash = '#/'; return; }
        const has = s => String(s || '').toLowerCase().includes(q);
        const ps = Array.from(people.values()).filter(p => ['name', 'nick', 'city', 'work', 'howMet', 'family', 'likes', 'gifts', 'notes', 'email', 'phone', 'socials'].some(k => has(p[k])) || (p.circles || []).some(has));
        const ts = touches.filter(t => has(t.summary) || (t.topics || []).some(has) || (t.followUp && has(t.followUp.text))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const js = journal.filter(j => has(j.title) || has(j.body) || has(j.gratitude) || (j.tags || []).some(has));
        $('#main').innerHTML = `<div class="page-h"><h1>Results for “${esc(q)}”</h1></div>
            ${ps.length ? `<h3 class="sub-h">People</h3><div class="people-grid">${ps.map(p => personCard(p, status(p))).join('')}</div>` : ''}
            ${ts.length ? `<h3 class="sub-h">Conversations</h3><section class="card glass"><ul class="timeline">${ts.slice(0, 30).map(touchItem).join('')}</ul></section>` : ''}
            ${js.length ? `<h3 class="sub-h">Journal</h3><div class="entries">${js.slice(0, 30).map(entryCard).join('')}</div>` : ''}
            ${!ps.length && !ts.length && !js.length ? '<p class="empty">Nothing found. Search runs on this device only — your data is never sent anywhere to be searched.</p>' : ''}`;
        wireCommon();
    }

    // ── Settings / security ────────────────────────────────────
    async function renderSettings() {
        const main = $('#main');
        main.innerHTML = `<div class="page-h"><h1>Privacy &amp; security</h1></div>
        <div class="grid2">
            <section class="card glass span2 sec-hero"><div class="shield-ico">${I('shield-check', 'big')}</div><div><h2>End-to-end encrypted</h2><p class="dim">Everything in Circle is encrypted in this browser with AES-256-GCM using a key that only your vault password (or recovery code) can unlock. The key is derived with Argon2id and never leaves your device. WebDesks stores only ciphertext — we can’t read your people, conversations or journal, and we can’t reset your vault password.</p><div class="row gap"><span class="pill ok">${I('lock', 'sm')} ${esc(V.label())}</span><span class="pill" id="mfa-pill">${I('smartphone', 'sm')} Two-step: checking…</span></div></div></section>
            <section class="card glass"><div class="card-h"><h2>${I('smartphone')} Two-step verification</h2></div><p class="dim small">Ask for a 6-digit code from an authenticator app every time you sign in. With it on, your encrypted data can’t even be downloaded without the code.</p><div id="mfa-box"><span class="spinner sm"></span></div></section>
            <section class="card glass"><div class="card-h"><h2>${I('key-round')} Vault password</h2></div><p class="dim small">Separate from your sign-in password. Change it any time — your data doesn’t need re-encrypting.</p>
                <button class="btn wide" id="s-pw">${I('key-round', 'sm')} Change vault password</button><button class="btn wide" id="s-rc">${I('refresh-cw', 'sm')} New recovery code</button></section>
            <section class="card glass"><div class="card-h"><h2>${I('timer')} Auto-lock</h2></div><p class="dim small">Lock Circle after a period of no activity. Locking clears every decrypted record from memory.</p>
                <select class="inp" id="s-lock">${[[1, '1 minute'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour']].map(([m, l]) => `<option value="${m}" ${V.lockMinutes() === m ? 'selected' : ''}>${l}</option>`).join('')}</select>
                <button class="btn wide" id="s-lock-now">${I('lock', 'sm')} Lock now</button></section>
            <section class="card glass"><div class="card-h"><h2>${I('download')} Your data</h2></div>
                <button class="btn wide" id="s-exp-enc">${I('lock', 'sm')} Download encrypted backup</button>
                <button class="btn wide" id="s-exp">${I('download', 'sm')} Export readable copy (JSON)</button>
                <button class="btn wide" id="s-vcf">${I('users', 'sm')} Export contacts (.vcf)</button>
                <button class="btn wide" id="s-imp">${I('upload', 'sm')} Import contacts (.vcf)</button></section>
            <section class="card glass"><div class="card-h"><h2>${I('log-out')} Sessions</h2></div><p class="dim small">Signed in as ${esc(K.user.email || '')}.</p>
                <button class="btn wide" id="s-out">${I('log-out', 'sm')} Sign out</button><button class="btn wide" id="s-out-all">${I('shield', 'sm')} Sign out on every device</button>
                <a class="btn wide" href="/secure/">${I('settings', 'sm')} Open Security center</a></section>
            <section class="card glass danger-zone"><div class="card-h"><h2>${I('trash-2')} Delete Circle data</h2></div><p class="dim small">Permanently delete every person, conversation and journal entry, on all devices.</p><button class="btn danger wide" id="s-wipe">Delete all Circle data</button></section>
        </div>`;
        mfaBox();
        $('#s-lock').onchange = e => { V.setLockMinutes(+e.target.value); K.toast('Auto-lock updated'); };
        $('#s-lock-now').onclick = () => V.lock();
        $('#s-pw').onclick = changePw;
        $('#s-rc').onclick = newRc;
        $('#s-out').onclick = () => K.signOut();
        $('#s-out-all').onclick = async () => { if (await K.confirm('Sign out everywhere?', 'Every device and browser signed in to your WebDesks account will be signed out.', 'Sign out everywhere')) K.signOut(true); };
        $('#s-exp-enc').onclick = async () => { const d = await V.exportEncrypted(); d.items = d.items.filter(x => x.app === APP); K.download(new Blob([JSON.stringify(d)], { type: 'application/json' }), `circle-encrypted-backup-${today()}.json`); };
        $('#s-exp').onclick = async () => {
            if (!await K.confirm('Export a readable copy?', 'This file will NOT be encrypted. Anyone who gets it can read your people, conversations and journal. Keep it somewhere safe.', 'Download readable copy', false)) return;
            const strip = r => { const c = Object.assign({}, r); delete c._ms; return c; };
            K.download(new Blob([JSON.stringify({ format: 'webdesks-circle', v: 1, exported: new Date().toISOString(), people: Array.from(people.values()).map(strip), conversations: touches.map(strip), journal: journal.map(strip) }, null, 2)], { type: 'application/json' }), `circle-export-${today()}.json`);
        };
        $('#s-vcf').onclick = () => K.download(new Blob([toVcf(active())], { type: 'text/vcard' }), `circle-contacts-${today()}.vcf`);
        $('#s-imp').onclick = importContacts;
        $('#s-wipe').onclick = async () => {
            const v = await K.prompt('Type DELETE to erase all Circle data', '', 'This deletes everything on every device. It can’t be undone.');
            if (v !== 'DELETE') return;
            V.busy = true;
            for (const r of [...people.values(), ...touches, ...journal]) await remove(r);
            V.busy = false; K.toast('Circle data deleted'); location.hash = '#/';
        };
    }
    async function mfaBox() {
        const box = $('#mfa-box'), pill = $('#mfa-pill');
        if (!K.online) { box.innerHTML = '<p class="small dim">Connect to the internet to manage two-step verification.</p>'; return; }
        try {
            const st = await K.mfa.status();
            if (!$('#mfa-box')) return;
            if (st.factors.length) {
                pill.className = 'pill ok'; pill.innerHTML = I('smartphone', 'sm') + ' Two-step: on';
                box.innerHTML = `<ul class="list">${st.factors.map(f => `<li class="row-item"><span class="ok-txt">${I('shield-check')}</span><div class="grow"><b>${esc(f.friendly_name || 'Authenticator app')}</b><div class="small dim">Added ${new Date(f.created_at).toLocaleDateString()}</div></div><button class="btn sm" data-unenroll="${f.id}">Remove</button></li>`).join('')}</ul>`;
                $$('[data-unenroll]', box).forEach(b => b.onclick = async () => { if (!await K.confirm('Turn off two-step verification?', 'Your account will only be protected by your password again.', 'Turn off')) return; if (await K.mfa.remove(b.dataset.unenroll)) { K.toast('Two-step verification is off'); mfaBox(); } });
            } else {
                pill.className = 'pill warn'; pill.innerHTML = I('smartphone', 'sm') + ' Two-step: off';
                box.innerHTML = `<button class="btn primary wide" id="mfa-on">${I('shield-check', 'sm')} Turn on two-step verification</button>`;
                $('#mfa-on').onclick = async () => { if (await K.mfa.enroll()) mfaBox(); };
            }
        } catch (e) { box.innerHTML = `<p class="small dim">Couldn’t check two-step verification right now.</p>`; }
    }
    async function changePw() {
        const ok = await K.modal({
            title: 'Change vault password',
            body: `<label class="lbl" for="cp1">Current vault password</label><input class="inp" type="password" id="cp1" autocomplete="current-password">
                <label class="lbl" for="cp2">New vault password</label><input class="inp" type="password" id="cp2" autocomplete="new-password"><div class="small dim strength" id="cps"></div>
                <label class="lbl" for="cp3">Confirm new password</label><input class="inp" type="password" id="cp3" autocomplete="new-password"><p class="err" id="cpe" hidden></p>`,
            actions: [{ label: 'Cancel' }, {
                label: 'Change password', primary: true, value: async b => {
                    const e = $('#cpe', b), a = $('#cp2', b).value;
                    if (!V.strength(a).ok) { e.textContent = 'Use at least 10 characters.'; e.hidden = false; return false; }
                    if (a !== $('#cp3', b).value) { e.textContent = 'The new passwords don’t match.'; e.hidden = false; return false; }
                    try { await V.changePassword($('#cp1', b).value, a); return true; } catch (x) { e.textContent = 'Your current vault password isn’t right.'; e.hidden = false; return false; }
                }
            }],
            onOpen: b => $('#cp2', b).addEventListener('input', e => { const s = V.strength(e.target.value); $('#cps', b).innerHTML = e.target.value ? `<span class="meter m${s.score}"><i></i><i></i><i></i><i></i></span> ${s.label}` : ''; })
        });
        if (ok) K.toast('Vault password changed ✓');
    }
    async function newRc() {
        const pw = await K.prompt('Confirm with your vault password', '', 'A new recovery code replaces the old one.', 'password');
        if (!pw) return;
        try {
            const code = await V.newRecoveryCode(pw);
            await K.modal({ title: 'Your new recovery code', body: `<p class="dim">The old code no longer works. Save this one somewhere safe.</p><div class="recovery mono">${esc(code)}</div><button class="btn sm" id="nrc-copy">${I('copy', 'sm')} Copy</button>`, actions: [{ label: 'I’ve saved it', primary: true, value: true }], onOpen: b => { $('#nrc-copy', b).onclick = () => navigator.clipboard.writeText(code).then(() => K.toast('Copied')); } });
        } catch (e) { K.toast('That vault password isn’t right.'); }
    }

    // ── vCard import / export ──────────────────────────────────
    function toVcf(list) {
        const e = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
        return list.map(p => ['BEGIN:VCARD', 'VERSION:3.0', `FN:${e(p.name)}`, p.nick && `NICKNAME:${e(p.nick)}`, p.phone && `TEL:${e(p.phone)}`, p.email && `EMAIL:${e(p.email)}`, p.birthday && !p.birthday.startsWith('-') && `BDAY:${p.birthday}`, p.work && `ORG:${e(p.work)}`, p.city && `ADR:;;;${e(p.city)};;;`, p.notes && `NOTE:${e(p.notes)}`, 'END:VCARD'].filter(Boolean).join('\r\n')).join('\r\n');
    }
    async function importContacts() {
        const [file] = await K.pickFile('.vcf,text/vcard,text/x-vcard');
        if (!file) return;
        const text = (await file.text()).replace(/\r?\n[ \t]/g, '');
        const cards = text.split(/BEGIN:VCARD/i).slice(1);
        const un = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
        const parsed = cards.map(c => {
            const get = k => { const m = c.match(new RegExp('^' + k + '(?:;[^:\\n]*)?:(.*)$', 'im')); return m ? un(m[1]) : ''; };
            let n = get('FN'); if (!n) { const s = get('N').split(';'); n = [s[1], s[0]].filter(Boolean).join(' '); }
            const bd = get('BDAY').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3').replace(/^--(\d{2})-?(\d{2})$/, '--$1-$2');
            return { name: n, nick: get('NICKNAME'), phone: get('TEL'), email: get('EMAIL'), work: get('ORG').replace(/;+$/, ''), notes: get('NOTE'), birthday: /^\d{4}-\d{2}-\d{2}$/.test(bd) ? bd : /^--\d{2}-\d{2}$/.test(bd) ? '-' + bd.slice(1) : '' };
        }).filter(p => p.name);
        if (!parsed.length) return K.toast('No contacts found in that file.');
        const existing = new Set(Array.from(people.values()).map(p => (p.name || '').toLowerCase()));
        const fresh = parsed.filter(p => !existing.has(p.name.toLowerCase()));
        const ok = await K.modal({
            title: `Import ${fresh.length} contact${fresh.length === 1 ? '' : 's'}`, wide: true,
            body: `<p class="dim small">${parsed.length - fresh.length ? `${parsed.length - fresh.length} already in Circle are skipped. ` : ''}Choose who to add — they’re encrypted on this device as they’re saved.</p>
                <label class="check"><input type="checkbox" id="imp-all" checked> Select all</label>
                <div class="imp-list">${fresh.map((p, i) => `<label class="check"><input type="checkbox" data-i="${i}" checked> <b>${esc(p.name)}</b> <span class="dim small">${esc(p.phone || p.email || '')}</span></label>`).join('')}</div>`,
            actions: [{ label: 'Cancel' }, { label: 'Import', primary: true, value: b => $$('[data-i]', b).filter(x => x.checked).map(x => +x.dataset.i) }],
            onOpen: b => { $('#imp-all', b).onchange = e => $$('[data-i]', b).forEach(x => { x.checked = e.target.checked; }); }
        });
        if (!ok || !ok.length) return;
        V.busy = true;
        for (const i of ok) await save(Object.assign({ type: 'person', relation: 'friend', cadence: 0, circles: [], dates: [] }, fresh[i]));
        V.busy = false;
        K.toast(`${ok.length} contact${ok.length === 1 ? '' : 's'} imported 🔐`);
        location.hash = '#/people'; route();
    }

    // ── Boot ───────────────────────────────────────────────────
    K.start({
        gate: $('#gate'), boot: $('#boot'),
        onReady: async ({ user }) => {
            try { await V.init(user.id); }
            catch (e) { console.error(e); $('#gate').hidden = false; $('[data-gate-note]').innerHTML = 'Circle needs browser storage (IndexedDB). Private browsing can block it.'; return; }
            K.client().then(sb => sb.from('profiles').select('display_name').eq('id', user.id).maybeSingle()).then(r => { if (r && r.data && r.data.display_name) K.user.name = r.data.display_name.split(' ')[0]; }).catch(() => { });
            await V.screen({ appName: 'Circle' });
            $('#boot').hidden = false;
            await loadAll();
            $('#boot').hidden = true;
            $('#app').hidden = false;
            shell();
            window.addEventListener('hashchange', route);
            route();
            if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
        }
    }).catch(e => { console.error(e); $('#boot').hidden = true; $('#gate').hidden = false; });
})();
