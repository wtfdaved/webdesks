// ═══════════════════════════════════════════════════════════════
// ESSENTIALS — five everyday improvements (v0.32).
//
//  1. Next up        — the next event or timed task today, with a live
//                      countdown, as a chip in the dashboard hero.
//  2. App badge      — installed WebDesks shows how many tasks are due
//                      today on its icon (Badging API).
//  3. What's new     — a short panel once after each release (and in ⌘K).
//  4. Desk backup    — guests' Desks live only in this browser: a gentle
//                      reminder every two weeks to download a backup (or
//                      create a free account), plus one-file restore.
//  (5. Security & caching headers live in _headers.)
// ═══════════════════════════════════════════════════════════════
(() => {
    const VERSION = '0.51';
    const $ = id => document.getElementById(id);
    const esc = s => app.escapeHtml(String(s ?? ''));
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const readLocal = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch (e) { return fb; } };

    // Newest first. Keep each item short and in plain words.
    const CHANGELOG = [
        { v: '0.51', title: 'A smoother calendar', items: [
            '🗓️ <b>New look</b> — softer colours, a busy bar on every day and smooth transitions.',
            '⌨️ <b>Type to add</b> — “Lunch with Sam Fri 1pm #social” or “Gym every Mon 7am”.',
            '👆 <b>Click a day</b> (or drag across hours) to add right there; drag unscheduled tasks onto the calendar.',
            '📋 <b>Day panel</b> — everything on a day, your free time, and one-tap “move unfinished to tomorrow”.',
            '🏷️ <b>Categories</b> and <b>repeating events</b>, plus keys: ← → T M W D A E.'
        ] },
        { v: '0.50', title: 'Money: cash flow, splits and statements', items: [
            '🧪 <b>Sample data</b> is easy to spot and remove — a banner on every Money page, with Undo.',
            '📈 <b>Cash flow</b> — add your paychecks and see your balance 45 days ahead, plus a spending calendar and no-spend streaks.',
            '✂️ <b>Split</b> a purchase across categories, and <b>bulk edit</b> many transactions at once.',
            '💱 <b>Your currency</b> — pick it in Money settings.',
            '🧾 <b>Monthly statement</b> — print it or save it as a PDF.'
        ] },
        { v: '0.49', title: 'Money & Bills together, Fitness in a tab', items: [
            '💸 <b>Money & Bills</b> — Bills now lives inside Money, next to your budgets and subscriptions. Nothing was removed.',
            '🏋️ <b>Fitness</b> opens as a tab, right inside WebDesks.',
            '🧩 <b>Apps</b> — Studio, Cut and Circle have their own group in the sidebar.',
            '⌨️ <b>Go-to keys</b> — press <b>G</b> then M, B, G, S, F… to jump anywhere. <b>⌘K</b> now finds transactions, meds, recipes and more.',
            '📅 <b>Life layer</b> on the calendar, links to every Money / Self Care section, and a <b>Get set up</b> checklist.'
        ] },
        { v: '0.48', title: 'Money, Groceries and Self Care', items: [
            '💸 <b>Money</b> — budgets, safe-to-spend, bank CSV import, subscriptions (with cancel help), net worth, goals, debt payoff, credit score and reports.',
            '🛒 <b>Groceries</b> — lists that sort by aisle, shopping mode, pantry, meal plan and recipes.',
            '💊 <b>Self Care</b> — meds, vitamins and skincare by time of day, refill countdowns, routines and check-ups.',
            '⚡ <b>Smart capture</b> — press <b>Q</b> and type “$12 lunch”, “buy milk” or “took vitamin d”.',
            '📋 <b>Weekly review</b>, a <b>Life at a glance</b> row on Today, new reminders, and <b>Shift+H</b> to hide amounts.'
        ] },
        { v: '0.47', title: 'One inbox, and a guide to everything', items: [
            '📬 <b>One email for everything</b> — support, ideas, privacy and advertising all go to <b>hello@webdesks.app</b>.',
            '🆕 <b><a href="/blog/whats-new-webdesks-december-2026" style="color:inherit;text-decoration:underline">What’s new</a></b> — every tool you can use, in one post.',
            '🔎 <b><a href="/about#tools" style="color:inherit;text-decoration:underline">Tool directory</a></b> — search every tool and app on the About page.',
            '🛠️ <b>Better bug reports</b> — the contact form gives tips for each topic and can add your browser details for you.'
        ] },
        { v: '0.46', title: 'A new logo, and a smoother focus flow', items: [
            '✨ <b>New look</b> — the new webdesks logo and app icon, everywhere.',
            '↩️ <b>Undo</b> — deleted a task by mistake? Tap Undo in the message that appears.',
            '⏳ <b>Timer in your tab</b> — the time left shows in the tab title and its icon fills as you focus.',
            '☕ <b>Breaks</b> — when a session ends, start a 5-minute break with one tap.',
            '⌨️ <b>Space</b> starts and pauses the Focus timer; closing the tab mid-session asks first.'
        ] },
        { v: '0.42', title: 'New: WebDesks Studio', items: [
            '🎨 <b><a href="/studio/" style="color:inherit;text-decoration:underline">Studio</a></b> — design social posts, stories, slides, posters, docs and cards from 25 templates, free for members.',
            '📄 <b>Edit PDFs</b> — change the text in place, or fill, sign and annotate the original.',
            '🖼️ <b>Photo editor</b> — filters, adjustments, crop, shapes and a one-click background remover.',
            '🎬 <b>Video editor</b> — trim, split, speed, titles, music, voice-overs and transitions, exported as MP4 or WebM.'
        ] },
        { v: '0.41', title: 'A new look: Glass', items: [
            '🪟 <b>Glass</b> — frosted panels, one calm blue accent and switches you can flip, across every page.',
            '🔎 <b>Ask WebDesks</b> in the top bar jumps to any tool, task or page — tap the mic to say it.',
            '🧭 A <b>compact sidebar</b> (icons + tooltips) and red <b>badges</b> for tasks and bills that are due.',
            '🎛️ A floating <b>dock</b> for Today / Focus / Life / Tools with a big + for quick capture, a <b>day gauge</b> and toggle tiles for focus, music, dark and Zen.'
        ] },
        { v: '0.40', title: 'Fitness, in depth', items: [
            '🖥️ <b><a href="/fitness/" style="color:inherit;text-decoration:underline">Fitness</a></b> is now a full desktop app: sidebar, wide dashboards and a live “Today” panel.',
            '📈 New <b>Progress</b> tab: XP history, a 26-week training calendar, lifting records, nutrition and sleep trends, and this week vs last week.',
            '🏋️ Log <b>sets, reps and weight</b> — personal records, estimated 1-rep max and weekly volume.',
            '🧭 A <b>coach</b> with what to do next, a weekly plan, macros, goal weight projections and CSV export.'
        ] },
        { v: '0.39', title: 'Your page, now your main link in bio', items: [
            '◉ <b>Social icons</b> under your name, ★ <b>featured</b> links that shine, and 🗓 links that <b>show only between dates</b>.',
            '📈 <b>Insights</b> — private page views and link clicks for the last 30 days, with no cookies.',
            '📲 <b>Share & QR</b> on every page, ⏳ a <b>countdown</b> widget, and SoundCloud, Apple Music and Vimeo players.',
            '🧲 A smoother editor: <b>drag to reorder</b>, undo/redo, automatic drafts and ⌘/Ctrl+S.'
        ] },
        { v: '0.38', title: 'Your own page, your way', items: [
            '🎨 <b><a href="/profile" style="color:inherit;text-decoration:underline">Design your profile page</a></b> — a link-in-bio page at webdesks.app/u/you with your links, colours, fonts, patterns, header and profile picture.',
            '🧩 <b>Widgets</b> — fitness levels and weekly workouts, Focus Town, badges, a Spotify song or YouTube video, a Top 8 and text boxes.',
            '🖼️ Upload a photo or GIF for your picture and header. Themes from <b>Sunset</b> to <b>2006</b>, <b>Y2K Glitter</b> and <b>Terminal</b>.'
        ] },
        { v: '0.37', title: 'A fresh new look + your daily hub', items: [
            '🌅 <b>New look</b> — sunset colours, bold headlines and a deep purple night mode across every page.',
            '🎯 <b>On your radar</b> — your home screen now shows only what needs you: up next, tasks due (tick them right there), bills this week and fitness.',
            '🏋️ <b>Fitness widget</b> — your Strength, Cardio and Focus levels on the Life tab.'
        ] },
        { v: '0.36', title: 'New: WebDesks Fitness', items: [
            '💪 <b><a href="/fitness/" style="color:inherit;text-decoration:underline">Fitness</a></b> — level up Strength, Cardio and Focus by actually training, inside workout windows.',
            '🍽 Meals, protein, water, steps, sleep, weight and daily challenges — saved to your account.'
        ] },
        { v: '0.33', title: 'Built for ADHD brains', items: [
            '🎡 <b>Pick 1 for me</b> — hides the list, picks one thing for your energy and starts a 5-minute starter.',
            '⏳ <b>What fits?</b> — free minutes before your next meeting, one task that fits and a transition alarm.',
            '🌱 <b>Fresh start</b> — sweep everything overdue into the Someday Vault. Streaks untouched.',
            '🛟 <b>Trial rescue</b> — free trials and return-by dates count down on your Dashboard 48 hours ahead.',
            '⚡ <b>Just 5 minutes</b>, <b>tiny steps</b> on every task and chore, and a one-thing <b>Focus Tunnel</b>.',
            '🧭 <b>Where was I?</b>, a workday bar across the top, and the <b>doom pile</b>: press B to dump, sort with T C B P ⌫.'
        ] },
        { v: '0.32', title: 'Smarter home screen', items: [
            '⏰ <b>Next up</b> — your next event or timed task, with a countdown, right in the greeting.',
            '🔴 <b>App badge</b> — the installed app shows how many tasks are due today.',
            '💾 <b>Desk backup</b> — download your whole Desk as one file and restore it anywhere (⌘K → "Back up").',
            '🛡️ Faster repeat visits and stronger security headers.'
        ] },
        { v: '0.31', title: 'Fixes and polish', items: [
            '🔗 Tool links and Public Desks now open correctly when you refresh or share them.',
            '🎯 <b>Daily focus goal</b> with a progress ring and goal line on your weekly chart.',
            '↩️ <b>Jump back in</b> to the tools you used last, plus "Copy link" on every tool.'
        ] },
        { v: '0.30', title: 'A calmer dashboard', items: [
            '🗂️ Today, Focus, Life and Tools tabs instead of one long page — hide widgets with <b>Customize</b>.',
            '➕ <b>Quick capture</b>: press N anywhere to add a task, note or snippet.'
        ] }
    ];

    const orig = { init: app.init, renderLifeDashCard: app.renderLifeDashCard, renderTasks: app.renderTasks, paletteItems: app._paletteItems };

    Object.assign(app, {
        // ── 1. Next up ───────────────────────────────────────────
        _nextUp() {
            const now = new Date();
            const end = new Date(now); end.setHours(23, 59, 59, 999);
            const t = ymd(now);
            const items = [];
            (this.calEvents || []).forEach(e => {
                if (!e || e.allDay || !e.start || e.start.slice(0, 10) !== t) return;
                const s = new Date(e.start);
                if (!isNaN(s)) items.push({ at: s, title: e.title || 'Event', kind: 'event' });
            });
            (this.tasks || []).forEach(x => {
                if (x.done || x.date !== t || !x.time) return;
                items.push({ at: new Date(`${x.date}T${x.time}`), title: x.text, kind: 'task' });
            });
            (this._agendaCache || []).forEach(e => { if (!e.allDay && e.start >= now && e.start <= end) items.push({ at: e.start, title: e.title, kind: 'event' }); });
            return items.filter(i => i.at > now && i.at <= end).sort((a, b) => a.at - b.at)[0] || null;
        },
        renderNextUp() {
            const chips = document.querySelector('#life-dash-card .hero-chips');
            if (!chips) return;
            let el = $('hero-next');
            const n = this._nextUp();
            if (!n) { if (el) el.remove(); return; }
            if (!el) { el = document.createElement('button'); el.id = 'hero-next'; el.type = 'button'; el.className = 'hero-chip hero-next'; chips.prepend(el); }
            const mins = Math.max(0, Math.round((n.at - new Date()) / 60000));
            const when = mins < 1 ? 'now' : mins < 60 ? `in ${mins} min` : `at ${n.at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
            el.classList.toggle('soon', mins <= 15);
            el.innerHTML = `⏰ Next: <b>${esc(n.title.length > 34 ? n.title.slice(0, 33) + '…' : n.title)}</b> · ${esc(when)}`;
            el.title = n.at.toLocaleString();
            el.onclick = () => this.switchTab(n.kind === 'task' ? 'tasks' : 'calendar');
        },
        renderLifeDashCard() {
            orig.renderLifeDashCard.call(this);
            this.renderNextUp();
        },

        // ── 2. App badge (tasks due today or overdue) ────────────
        updateAppBadge() {
            if (!('setAppBadge' in navigator)) return;
            const t = ymd(new Date());
            const n = (this.tasks || []).filter(x => !x.done && x.date && x.date <= t).length;
            (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
        },
        renderTasks(...args) {
            const r = orig.renderTasks.apply(this, args);
            this.updateAppBadge();
            return r;
        },

        // ── 3. What's new ────────────────────────────────────────
        openWhatsNew() {
            this.lifeModal('✨ What\'s new in WebDesks', `
                <div class="wn">${CHANGELOG.map((c, i) => `
                    <section class="wn-rel${i ? ' old' : ''}">
                        <div class="wn-v">v${esc(c.v)} · ${esc(c.title)}</div>
                        <ul>${c.items.map(it => `<li>${it}</li>`).join('')}</ul>
                    </section>`).join('')}
                </div>
                <button class="${this._btnCls} w-full mt-2" onclick="app.closeLifeModal()">Got it</button>`);
            try { localStorage.setItem('wdl_seen_version', VERSION); } catch (e) {}
        },
        _maybeWhatsNew() {
            const seen = localStorage.getItem('wdl_seen_version');
            // Brand-new visitors have nothing to compare against.
            const returning = (this.tasks && this.tasks.length) || localStorage.getItem('wd_onboard') || localStorage.getItem('wd_total_min');
            if (!seen && !returning) { try { localStorage.setItem('wdl_seen_version', VERSION); } catch (e) {} return; }
            if (seen === VERSION) return;
            // Don't stack on top of another dialog or the morning check-in.
            setTimeout(() => {
                if (document.querySelector('#life-modal.flex') || this._cmdkOpen || this.currentTab !== 'dashboard') {
                    try { localStorage.setItem('wdl_seen_version', VERSION); } catch (e) {}
                    this.showToast(`✨ WebDesks v${VERSION} — see what's new in ⌘K`);
                    return;
                }
                this.openWhatsNew();
            }, 2500);
        },

        // ── 4. Desk backup & restore ─────────────────────────────
        _deskKeys() {
            const out = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && (k.startsWith('wd_') || k.startsWith('webdesks_')) && !['wd_sync_meta', 'wd_sync_state'].includes(k)) out.push(k);
            }
            return out.sort();
        },
        downloadBackup() {
            const data = {};
            this._deskKeys().forEach(k => { data[k] = localStorage.getItem(k); });
            const blob = new Blob([JSON.stringify({ app: 'webdesks-desk', version: VERSION, exported: new Date().toISOString(), data }, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `webdesks-backup-${ymd(new Date())}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            try { localStorage.setItem('wdl_backup_at', String(Date.now())); } catch (e) {}
            const bar = $('wd-backup-bar'); if (bar) bar.remove();
            this.showToast('💾 Backup downloaded — keep it somewhere safe');
        },
        restoreBackup() {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'application/json,.json';
            input.onchange = async () => {
                const f = input.files && input.files[0];
                if (!f) return;
                let parsed;
                try { parsed = JSON.parse(await f.text()); } catch (e) { this.showToast('That file isn\'t a WebDesks backup'); return; }
                const data = parsed && (parsed.data || null);
                const keys = data ? Object.keys(data).filter(k => (k.startsWith('wd_') || k.startsWith('webdesks_')) && typeof data[k] === 'string' && !['wd_sync_meta', 'wd_sync_state'].includes(k)) : [];
                if (!keys.length || (parsed.app && parsed.app !== 'webdesks-desk')) { this.showToast('That file isn\'t a WebDesks backup'); return; }
                const when = parsed.exported ? new Date(parsed.exported).toLocaleDateString() : 'an earlier date';
                if (!confirm(`Restore ${keys.length} tools from the backup made ${when}?\n\nThis replaces what's in this browser for those tools${this.account ? ' and syncs it to your account' : ''}.`)) return;
                keys.forEach(k => { try { localStorage.setItem(k, data[k]); } catch (e) {} });
                this.showToast('✅ Desk restored — reloading…');
                const go = () => location.reload();
                if (this.account && this.sync) this.sync().finally(() => setTimeout(go, 300)); else setTimeout(go, 700);
            };
            input.click();
        },
        // Guests with real data, every 14 days: back it up or make an account.
        _maybeBackupNudge() {
            if (this.account || $('wd-backup-bar')) return;
            const meaningful = (this.tasks || []).length >= 3 || (readLocal('wd_pages', []) || []).length > 1 || this._deskKeys().length >= 12;
            if (!meaningful) return;
            const last = Math.max(+localStorage.getItem('wdl_backup_at') || 0, +localStorage.getItem('wdl_backup_snooze') || 0);
            if (Date.now() - last < 14 * 86400000) return;
            if (!localStorage.getItem('wdl_backup_snooze') && !localStorage.getItem('wdl_backup_at')) {
                // First time we'd ask: wait a couple of weeks after they started.
                try { localStorage.setItem('wdl_backup_snooze', String(Date.now())); } catch (e) {}
                return;
            }
            const bar = document.createElement('div');
            bar.id = 'wd-backup-bar';
            bar.className = 'wd-backup';
            bar.setAttribute('role', 'region');
            bar.setAttribute('aria-label', 'Back up your Desk');
            bar.innerHTML = `<span class="wd-backup-txt"><b>💾 Your Desk lives only in this browser.</b> Clearing site data would erase it.</span>
                <button type="button" data-a="dl">Download backup</button>
                <a href="/login?mode=signup" data-a="acct">Sync free</a>
                <button type="button" data-a="later" aria-label="Remind me later">Later</button>`;
            bar.querySelector('[data-a=dl]').onclick = () => this.downloadBackup();
            bar.querySelector('[data-a=later]').onclick = () => { try { localStorage.setItem('wdl_backup_snooze', String(Date.now())); } catch (e) {} bar.remove(); };
            document.body.appendChild(bar);
        },

        _paletteItems() {
            return orig.paletteItems.call(this).concat([
                { id: 'act-whats-new', label: 'What\'s new in WebDesks', icon: 'sparkles', keywords: 'changelog release notes new features update version', sub: 'Action', run: () => this.openWhatsNew() },
                { id: 'act-backup', label: 'Back up my Desk (download)', icon: 'download', keywords: 'backup export download save desk data json', sub: 'Action', run: () => this.downloadBackup() },
                { id: 'act-restore', label: 'Restore a Desk backup', icon: 'upload', keywords: 'restore import backup upload desk data json', sub: 'Action', run: () => this.restoreBackup() }
            ]);
        },

        init() {
            orig.init.call(this);
            this.renderNextUp();
            this.updateAppBadge();
            setInterval(() => { if (!document.hidden) { this.renderNextUp(); this.updateAppBadge(); } }, 30 * 1000);
            this._maybeWhatsNew();
            setTimeout(() => this._maybeBackupNudge(), 8000);
        }
    });

    const css = document.createElement('style');
    css.id = 'wd-essentials';
    css.textContent = `
        .hero-next { cursor: pointer; background: rgba(255,255,255,.24) !important; border: 1px solid rgba(255,255,255,.35); }
        .hero-next:hover { background: rgba(255,255,255,.32) !important; }
        .hero-next.soon { background: #fde68a !important; color: #78350f; border-color: #fcd34d; }
        .wn { display: grid; gap: .9rem; max-height: 60vh; overflow: auto; }
        .wn-rel.old { opacity: .7; }
        .wn-v { font-size: .72rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--accent, #6366f1); margin-bottom: .35rem; }
        .wn ul { list-style: none; padding: 0; margin: 0; display: grid; gap: .45rem; font-size: .9rem; line-height: 1.45; }
        .wd-backup { position: fixed; left: 50%; transform: translateX(-50%); bottom: 1.25rem; z-index: 380; display: flex; flex-wrap: wrap; align-items: center; gap: .5rem;
            width: min(44rem, calc(100vw - 1.5rem)); padding: .75rem .8rem .75rem 1rem; border-radius: 1.1rem; background: #0f172a; color: #e2e8f0; font-size: .85rem;
            box-shadow: 0 18px 40px -14px rgba(15,23,42,.6); }
        .wd-backup-txt { flex: 1 1 16rem; }
        .wd-backup button, .wd-backup a { padding: .45rem .8rem; border-radius: .75rem; font-weight: 800; font-size: .8rem; text-decoration: none; }
        .wd-backup [data-a=dl] { background: #fff; color: #0f172a; }
        .wd-backup [data-a=acct] { background: #4f46e5; color: #fff; }
        .wd-backup [data-a=later] { color: #94a3b8; }
        @media (max-width: 767px) { .wd-backup { bottom: calc(6.4rem + env(safe-area-inset-bottom, 0px)); } }
    `;
    document.head.appendChild(css);
})();
