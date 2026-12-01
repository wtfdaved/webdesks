// ═══════════════════════════════════════════════════════════════
// GLASS (v0.41) — the new look's moving parts. Styles live in brand.css.
//
// Landing page (guests):
//   1. Hero preview   — a live mini-dashboard beside the pitch (day gauge,
//                       tasks, a green "focus" tile, a blue "sync" tile).
//   2. Stat strip     — 28 tools · 0 installs · 100% in your browser · $0.
//   3. How it works   — open → try → sync, three numbered glass cards.
//   4. Feature tiles  — Life / Focus / Fitness / Games; flip the switch to
//                       light a tile up, click through to the tool.
//   5. FAQ + closing CTA — the questions people ask before signing up.
//
// Dashboard (everyone):
//   1. Ask pill       — "Ask WebDesks…" in the header opens ⌘K; the mic
//                       dictates straight into it where the browser can.
//   2. Icon rail      — collapse the sidebar to a floating icon column
//                       (with tooltips); remembered per device.
//   3. Nav badges     — red counts on Tasks (due/overdue) and Bills (due in
//                       3 days or overdue), even in the compact rail.
//   4. Dock           — a floating pill tab bar (Today/Focus/Life/Tools)
//                       with a big + for quick capture, like a home screen.
//   5. Day gauge +    — members: an arc gauge for today's tasks + focus.
//      control center   Everyone: toggle tiles for Focus timer, Lo-Fi,
//                       Dark mode and Zen mode.
// ═══════════════════════════════════════════════════════════════
(() => {
    if (typeof app === 'undefined') return;
    const $ = id => document.getElementById(id);
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const addDays = (k, n) => { const [y, m, d] = k.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
    const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
    const icon = (name, cls = '') => `<i data-lucide="${name}" class="${cls}"></i>`;
    const icons = () => { if (app._rebuildIcons) app._rebuildIcons(); else if (window.lucide) lucide.createIcons(); };

    // Shared arc gauge (240° sweep, blue → green → gold like a speedometer).
    let gid = 0;
    const gauge = (pct, label, big, note) => {
        const id = 'gg' + (++gid);
        const p = Math.max(0, Math.min(100, pct));
        const a = (150 + 240 * p / 100) * Math.PI / 180;
        const kx = (100 + 80 * Math.cos(a)).toFixed(1), ky = (100 + 80 * Math.sin(a)).toFixed(1);
        return `<div class="gauge-wrap"><svg class="gauge-svg" viewBox="0 0 200 160" aria-hidden="true">
                <defs><linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#4a7dff"/><stop offset=".55" stop-color="#4cc7a0"/><stop offset="1" stop-color="#ffc24a"/></linearGradient></defs>
                <path class="track" d="M30.7 140 A80 80 0 1 1 169.3 140" fill="none" stroke-width="10" stroke-linecap="round"/>
                <path d="M30.7 140 A80 80 0 1 1 169.3 140" fill="none" stroke="url(#${id})" stroke-width="10" stroke-linecap="round" pathLength="100" stroke-dasharray="${p} 100"/>
                <circle class="knob" cx="${kx}" cy="${ky}" r="8"/></svg>
            <div class="gauge-read"><small>${label}</small><b>${big}</b>${note ? `<em>${note}</em>` : ''}</div></div>`;
    };

    const todayStats = () => {
        const t = ymd(new Date());
        const tasks = app.tasks || [];
        const done = tasks.filter(x => x.done && x.doneOn === t).length;
        const open = tasks.filter(x => !x.done && x.date && x.date <= t).length;
        const total = done + open;
        const num = id => parseInt((($(id) || {}).textContent || '0').replace(/\D/g, ''), 10) || 0;
        return { done, open, total, pct: total ? Math.round(done / total * 100) : 0, focus: num('dash-focus-mins'), streak: num('dash-streak') };
    };

    const orig = { init: app.init, renderTasks: app.renderTasks, renderBills: app.renderBills, showHomePane: app.showHomePane };

    Object.assign(app, {
        // ── Dashboard 1: header "Ask" pill ──────────────────────
        _glassHeader() {
            const hdr = $('app-header');
            if (!hdr || $('ask-pill')) return;
            const mid = hdr.querySelector('.text-center');
            const pill = document.createElement('button');
            pill.type = 'button';
            pill.id = 'ask-pill';
            pill.className = 'ask-pill';
            pill.setAttribute('aria-label', 'Search or jump to anything (Ctrl/Cmd+K)');
            const canTalk = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
            pill.innerHTML = `<span class="ask-orb" aria-hidden="true"></span><span class="t">Ask WebDesks — tools, tasks, pages…</span><kbd>⌘K</kbd>${canTalk ? `<span class="mic" role="button" tabindex="0" aria-label="Dictate a search" title="Dictate">${icon('mic', 'w-4 h-4')}</span>` : ''}`;
            pill.addEventListener('click', e => {
                if (e.target.closest('.mic')) { e.stopPropagation(); this._glassDictate(); return; }
                this.openPalette && this.openPalette();
            });
            if (mid) mid.after(pill); else hdr.appendChild(pill);

            const clock = document.createElement('span');
            clock.className = 'hdr-clock';
            clock.id = 'hdr-clock';
            const right = hdr.lastElementChild;
            if (right) right.prepend(clock);
            const tick = () => { clock.textContent = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
            tick(); setInterval(tick, 15000);
        },
        _glassDictate() {
            const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (!SR) { this.openPalette(); return; }
            try {
                const r = new SR();
                r.lang = navigator.language || 'en-US';
                r.interimResults = false;
                r.maxAlternatives = 1;
                r.onresult = e => { const said = (e.results[0][0].transcript || '').trim(); this.openPalette(said); };
                r.onerror = () => this.openPalette();
                r.start();
                this.showToast && this.showToast('🎙️ Listening…');
            } catch (e) { this.openPalette(); }
        },

        // ── Dashboard 2 + 3: compact rail, tooltips, badges ─────
        _glassRail() {
            const aside = document.querySelector('aside[role="navigation"]');
            if (!aside || $('rail-toggle')) return;
            if (store.get('wd_rail_compact') === '1') document.body.classList.add('rail-compact');
            const nav = aside.querySelector('nav');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'rail-toggle';
            btn.className = 'rail-toggle';
            btn.innerHTML = `${icon('panel-left-close')}<span>Compact sidebar</span>`;
            btn.setAttribute('aria-pressed', String(document.body.classList.contains('rail-compact')));
            btn.onclick = () => {
                const on = document.body.classList.toggle('rail-compact');
                btn.setAttribute('aria-pressed', String(on));
                btn.title = on ? 'Expand sidebar' : 'Compact sidebar';
                store.set('wd_rail_compact', on ? '1' : '0');
            };
            btn.title = document.body.classList.contains('rail-compact') ? 'Expand sidebar' : 'Compact sidebar';
            if (nav) nav.after(btn); else aside.appendChild(btn);

            // Tooltips whenever the labels are hidden (compact rail or tablet width).
            let tip = null;
            const hide = () => { if (tip) { tip.remove(); tip = null; } };
            aside.addEventListener('mouseover', e => {
                const a = e.target.closest('.nav-btn, .rail-toggle');
                if (!a) return;
                const w = window.innerWidth;
                const labelsHidden = (w >= 768 && w < 1024) || document.body.classList.contains('rail-compact');
                if (!labelsHidden || w < 768) return hide();
                const label = (a.querySelector('span:not(.nav-badge)') || {}).textContent || a.title || '';
                if (!label.trim()) return hide();
                if (!tip) { tip = document.createElement('div'); tip.className = 'rail-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
                tip.textContent = label.trim().split(' — ')[0];
                const r = a.getBoundingClientRect();
                tip.style.left = (r.right + 12) + 'px';
                tip.style.top = (r.top + r.height / 2) + 'px';
            });
            aside.addEventListener('mouseleave', hide);
            aside.addEventListener('click', hide);
            window.addEventListener('scroll', hide, true);
        },
        renderNavBadges() {
            const t = ymd(new Date());
            const set = (sel, n, what) => {
                document.querySelectorAll(`aside .nav-btn[data-tab="${sel}"]`).forEach(a => {
                    let b = a.querySelector('.nav-badge');
                    if (!n) { if (b) b.remove(); return; }
                    if (!b) { b = document.createElement('span'); b.className = 'nav-badge'; a.appendChild(b); }
                    b.textContent = n > 9 ? '9+' : String(n);
                    b.setAttribute('aria-label', `${n} ${what}`);
                });
            };
            set('tasks', (this.tasks || []).filter(x => !x.done && x.date && x.date <= t).length, 'due or overdue');
            let bills = 0;
            if (this._billsBetween && Array.isArray(this.bills)) {
                try { bills = this._billsBetween(addDays(t, -30), addDays(t, 3)).filter(o => !o.paid).length; } catch (e) {}
            }
            set('bills', bills, 'bills due soon');
        },

        // ── Dashboard 4: floating dock ──────────────────────────
        _glassDock() {
            const main = $('main-content');
            if (!main || $('glass-dock') || !$('home-tabs')) return;
            const panes = [['today', 'Today', 'sun'], ['focus', 'Focus', 'hourglass'], ['life', 'Life', 'heart'], ['tools', 'Tools', 'layout-grid']];
            const dock = document.createElement('div');
            dock.id = 'glass-dock';
            dock.className = 'glass-dock';
            dock.innerHTML = `<nav class="dock-bar" aria-label="Dashboard sections">${panes.map(([id, label, ic]) => `<button type="button" data-dock="${id}">${icon(ic)}${label}</button>`).join('')}<button type="button" class="dock-icon" data-dock-custom title="Show or hide widgets" aria-label="Customize widgets">${icon('sliders-horizontal')}</button></nav>
                <button type="button" class="dock-fab" title="Quick capture (N)" aria-label="Quick capture: add a task, note or snippet">${icon('plus')}</button>`;
            dock.addEventListener('click', e => {
                if (e.target.closest('.dock-fab')) { this.openQuickCapture ? this.openQuickCapture() : this.switchTab('tasks'); return; }
                if (e.target.closest('[data-dock-custom]')) { this.openHomeCustomize && this.openHomeCustomize(); return; }
                const b = e.target.closest('[data-dock]');
                if (!b) return;
                this.showHomePane(b.dataset.dock, true);
                const p = $('home-panes'), sc = $('dashboard');
                if (p && sc) {
                    const top = p.getBoundingClientRect().top - sc.getBoundingClientRect().top;
                    if (top > sc.clientHeight * .6 || top < 0) sc.scrollTo({ top: sc.scrollTop + top - 24, behavior: 'smooth' });
                }
            });
            main.appendChild(dock);
            this._syncDock();
        },
        _syncDock() {
            document.querySelectorAll('#glass-dock [data-dock]').forEach(b => {
                const on = b.dataset.dock === this.homePane;
                b.classList.toggle('on', on);
                b.setAttribute('aria-current', on ? 'true' : 'false');
            });
        },
        showHomePane(...a) {
            const r = orig.showHomePane ? orig.showHomePane.apply(this, a) : undefined;
            this._syncDock();
            return r;
        },

        // ── Dashboard 5a: member day gauge ──────────────────────
        renderDayGauge() {
            const hero = document.querySelector('#dashboard .home-hero');
            const rel = hero && hero.querySelector(':scope > .relative');
            if (!rel) return;
            let el = $('day-gauge');
            if (!el) {
                el = document.createElement('div');
                el.id = 'day-gauge';
                el.className = 'day-gauge';
                el.setAttribute('role', 'img');
                rel.appendChild(el);
                hero.classList.add('has-gauge');
                el.addEventListener('click', () => this.switchTab('tasks'));
                el.style.cursor = 'pointer';
            }
            const s = todayStats();
            const note = s.total ? `${s.done} of ${s.total} tasks done` : 'No tasks due today';
            el.setAttribute('aria-label', `Today: ${s.pct}% done. ${note}. ${s.focus} minutes focused.`);
            el.innerHTML = `<div class="g-head"><span>Today</span><small>${s.focus ? s.focus + 'm focused' : 'tasks · focus'}</small></div>
                ${gauge(s.pct, 'Progress', `${s.pct}<sup>%</sup>`, note)}
                <span class="gauge-pill">${s.streak ? `🔥 ${s.streak}-day streak` : s.open ? `↗ ${s.open} to go` : '✓ All clear'}</span>
                <div class="gauge-ends"><span>0</span><span>${s.total || 0}</span></div>`;
        },

        // ── Dashboard 5b: control center ────────────────────────
        _glassControls() {
            const home = document.querySelector('#dashboard .home');
            const search = home && home.querySelector('.home-search');
            if (!search || $('ctrl-center')) return;
            const sec = document.createElement('section');
            sec.id = 'ctrl-center';
            sec.className = 'ctrl-center';
            sec.setAttribute('aria-label', 'Quick toggles');
            const T = [
                { id: 'timer', label: 'Focus timer', ic: 'hourglass', c: '#3f5efb', on: () => !!this.timerRunning, sub: () => (($('mini-timer') || {}).textContent || '25:00') + (this.timerRunning ? ' · running' : ' · Pomodoro'), run: () => this.toggleTimer && this.toggleTimer() },
                { id: 'music', label: 'Lo-Fi music', ic: 'music', c: '#3aa957', on: () => !!this.musicPlaying, sub: () => this.musicPlaying ? (($('sidebar-track-title') || {}).textContent || 'Playing') : 'Ad-free radio', run: () => this.toggleMusic && this.toggleMusic() },
                { id: 'dark', label: 'Dark mode', ic: 'moon', c: '#5b5048', on: () => document.documentElement.classList.contains('dark'), sub: () => document.documentElement.classList.contains('dark') ? 'Easy on the eyes' : 'Light glass', run: () => this.toggleTheme() },
                { id: 'zen', label: 'Zen mode', ic: 'maximize-2', c: '#e9803a', on: () => document.body.classList.contains('zen-mode'), sub: () => 'Hide everything but the work · Alt+Z', run: () => this.toggleZenMode() }
            ];
            sec.innerHTML = `<div class="ctrl-grid">${T.map(t => `<button type="button" class="ctrl-tile" data-ctrl="${t.id}" style="--c:${t.c}" aria-pressed="false">
                    <span class="c-top"><span>${t.label}</span><input type="checkbox" class="wd-switch" tabindex="-1" aria-hidden="true"></span>
                    <span class="c-ico">${icon(t.ic)}</span>
                    <span class="c-sub"></span></button>`).join('')}</div>`;
            search.before(sec);
            const sync = () => T.forEach(t => {
                const b = sec.querySelector(`[data-ctrl="${t.id}"]`);
                const on = t.on();
                b.classList.toggle('on', on);
                b.setAttribute('aria-pressed', String(on));
                b.querySelector('.wd-switch').checked = on;
                const s = t.sub(); const sub = b.querySelector('.c-sub'); if (sub.textContent !== s) sub.textContent = s;
            });
            sec.addEventListener('click', e => {
                const b = e.target.closest('[data-ctrl]');
                if (!b) return;
                const t = T.find(x => x.id === b.dataset.ctrl);
                t.run();
                setTimeout(sync, 60); setTimeout(sync, 600);
            });
            this._ctrlSync = sync;
            sync();
        },

        // ── Landing page (guests) ───────────────────────────────
        _glassLanding() {
            const home = document.querySelector('#dashboard .home');
            const hero = home && home.querySelector('.home-hero');
            const rel = hero && hero.querySelector(':scope > .relative');
            if (!rel || $('hero-preview')) return;

            // 1. Hero preview
            const pv = document.createElement('div');
            pv.id = 'hero-preview';
            pv.className = 'hero-preview';
            pv.setAttribute('aria-hidden', 'true');
            pv.innerHTML = `
                <div class="hp-card hp-gauge"><div><h4>Today <small>sample</small></h4>
                    <ul class="hp-list"><li class="d"><i></i><span>Reply to Sam</span></li><li class="d"><i></i><span>Pay rent</span></li><li><i></i><span>Gym · 6pm</span></li></ul></div>
                    <div>${gauge(72, 'Done', '72<sup>%</sup>', '')}</div></div>
                <div class="hp-card hp-green"><h4>Focus <input type="checkbox" class="wd-switch on-light" checked tabindex="-1"></h4><div class="hp-big">25:00</div><p>Lo-Fi on · 3 sessions</p></div>
                <div class="hp-card hp-blue"><h4>Sync <small>On</small></h4><div class="hp-big">☁︎ 2</div><p>phone + laptop</p></div>`;
            rel.appendChild(pv);
            hero.classList.add('has-preview');

            const mk = (cls, html, label) => { const s = document.createElement('section'); s.className = 'land-section land-only ' + cls; if (label) s.setAttribute('aria-label', label); s.innerHTML = html; return s; };
            const spark = pts => `<svg class="spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;

            // 2. Stat strip
            const stats = mk('land-stats', `<div class="stat-strip">
                <div class="stat"><b>28</b><span>tools in one tab</span>${spark('0,20 15,16 30,18 45,10 60,12 75,6 100,3')}</div>
                <div class="stat"><b>0</b><span>installs or uploads</span>${spark('0,12 20,12 40,12 60,12 80,12 100,12')}</div>
                <div class="stat"><b>100%</b><span>runs in your browser</span>${spark('0,18 20,14 40,15 60,9 80,7 100,4')}</div>
                <div class="stat"><b>$0</b><span>free forever, sync included</span>${spark('0,6 20,9 40,8 60,12 80,11 100,15')}</div></div>`, 'WebDesks at a glance');

            // 3. How it works
            const how = mk('land-how', `<div class="land-head"><h2>How it works</h2><p>Thirty seconds from here to a planned day.</p></div>
                <div class="how-grid">
                    <div class="how"><h3>Open it</h3><p>No download, no sign-up wall. Every tool works the moment the page loads.</p></div>
                    <div class="how"><h3>Make it yours</h3><p>Pick a Desk preset — Student, Developer, Remote Work — and pin the tools you use.</p></div>
                    <div class="how"><h3>Take it everywhere</h3><p>Create a free account and your tasks, bills, pages and workouts sync to every device.</p></div>
                </div>`, 'How it works');

            // 4. Feature tiles
            const F = [
                ['life', 'Life planner', 'Today · Calendar · Bills', '🗓️', '#3f5efb', '/tools/daily-planner', 'today'],
                ['focus', 'Deep focus', 'Pomodoro · Sounds · Town', '🎧', '#3aa957', '/tools/pomodoro-timer', 'timer'],
                ['fit', 'Fitness', 'Strength · Cardio · Focus XP', '🏋️', '#e9803a', '/fitness/', ''],
                ['games', 'Group games', 'Survey Says · Magic 8 Ball', '🎉', '#8a5cf0', '/games/', '']
            ];
            const feats = mk('land-feats', `<div class="land-head"><h2>Everything, switched on</h2><p>Flip a tile to see it light up — then jump straight in.</p></div>
                <div class="feat-grid">${F.map(([id, t, s, art, c, href, tab], i) => `<div class="feat${i === 1 ? ' on' : ''}" style="--c:${c}" data-feat="${id}">
                    <header><div><h3>${t}</h3><small>${s}</small></div><input type="checkbox" class="wd-switch on-light" aria-label="Light up ${t}"${i === 1 ? ' checked' : ''}></header>
                    <div class="f-art" aria-hidden="true">${art}</div>
                    <footer><span class="f-state">${i === 1 ? 'On' : 'Off'}</span><a class="go" href="${href}"${tab ? ` data-tab-link="${tab}"` : ''} aria-label="Open ${t}">${icon('arrow-up-right', 'w-4 h-4')}</a></footer></div>`).join('')}</div>`, 'Features');
            feats.addEventListener('change', e => {
                const sw = e.target.closest('.wd-switch');
                const card = sw && sw.closest('.feat');
                if (!card) return;
                card.classList.toggle('on', sw.checked);
                card.querySelector('.f-state').textContent = sw.checked ? 'On' : 'Off';
            });
            feats.addEventListener('click', e => {
                const card = e.target.closest('.feat');
                if (!card || e.target.closest('.wd-switch')) return;
                const go = card.querySelector('.go');
                if (go.dataset.tabLink) { e.preventDefault(); this.switchTab(go.dataset.tabLink); }
                else if (!e.target.closest('.go')) location.href = go.getAttribute('href');
            });

            // 5. FAQ + closing CTA
            const Q = [
                ['Is WebDesks really free?', 'Yes. Every tool is free, and so is the account that syncs your Desk between devices. A single, clearly-marked sponsor card pays the bills — members never see it.'],
                ['Do I need an account?', 'No. Everything works right away and is saved in this browser. An account just keeps it safe and in sync on your phone and laptop.'],
                ['Where is my data stored?', 'On your device by default. Files you merge, convert or record never leave your computer. If you sign in, your Desk is synced to your private account — nobody else can read it.'],
                ['Does it work on my phone?', 'Yes — add it to your home screen and it opens like an app, even offline.'],
                ['Can I use it at work?', 'That\'s what it was built for: focus timer, Kanban, time zones, On Air status, and a one-key privacy screen (Alt+P).']
            ];
            const faq = mk('land-faq', `<div class="land-head"><h2>Questions, answered</h2></div>
                <div class="faq-list">${Q.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`, 'Frequently asked questions');
            const cta = mk('land-final', `<div class="land-cta"><div><h2>Your whole day, one calm tab.</h2><p>Free forever. Syncs everywhere. Takes ten seconds.</p></div>
                <div class="pitch-ctas" style="margin:0"><a class="wd-btn" href="/login?mode=signup">Create my free Desk</a><a class="wd-btn ghost" href="/login">Sign in</a></div></div>`, 'Get started');

            const sandbox = $('home-sandbox');
            hero.after(stats);
            (sandbox || stats).after(how);
            how.after(feats);
            const sponsor = $('desk-sponsor');
            if (sponsor) { sponsor.before(faq); faq.after(cta); } else { home.appendChild(faq); home.appendChild(cta); }
        },

        renderTasks(...a) {
            const r = orig.renderTasks.apply(this, a);
            this.renderNavBadges();
            if ($('day-gauge') || document.body.classList.contains('is-member')) this.renderDayGauge();
            return r;
        },
        renderBills(...a) {
            const r = orig.renderBills ? orig.renderBills.apply(this, a) : undefined;
            this.renderNavBadges();
            return r;
        },

        init() {
            orig.init.call(this);
            try {
                this._glassHeader();
                this._glassRail();
                this._glassLanding();
                this._glassControls();
                this._glassDock();
                this.renderDayGauge();
                this.renderNavBadges();
                icons();
            } catch (e) { console.warn('glass', e); }
            setInterval(() => {
                if (document.hidden) return;
                if (this.currentTab === 'dashboard') { this._ctrlSync && this._ctrlSync(); }
            }, 1000);
            setInterval(() => { if (!document.hidden) { this.renderNavBadges(); if (this.currentTab === 'dashboard') this.renderDayGauge(); } }, 60000);
        }
    });
})();
