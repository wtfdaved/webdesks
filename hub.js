// ═══════════════════════════════════════════════════════════════
// HUB (v0.37) — the home screen as a daily check-in.
//
// Two faces of the dashboard:
//
//  • Signed out: a sign-up hero ("Run your whole life from one tab"), a
//    live SANDBOX — a sample Desk you can click around (tick tasks, log a
//    run, pay a bill, start a focus block). Nothing in it is saved; every
//    action nudges toward a free account. The real tools still work below,
//    saved in this browser.
//
//  • Signed in: "On your radar" — a calm brief of only what needs you:
//    next on the calendar, tasks due (tick them right there), bills this
//    week and today's fitness. "All clear" states instead of empty boxes.
//
// Also: the Fitness widget (Life tab), fed by the summary the fitness app
// writes to `wdfit_summary`, and a one-time "New: Fitness" chip in the hero.
// ═══════════════════════════════════════════════════════════════
(() => {
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const readLocal = (k, fb) => { try { return JSON.parse(localStorage.getItem(k)) ?? fb; } catch (e) { return fb; } };
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const addDays = (k, n) => { const [y, m, d] = k.split('-').map(Number); const x = new Date(y, m - 1, d + n); return ymd(x); };
    const money = n => (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: (Number(n) % 1) ? 2 : 0 });
    const dayName = k => { const t = ymd(new Date()); if (k === t) return 'Today'; if (k === addDays(t, 1)) return 'Tomorrow'; if (k < t) return 'Overdue'; const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' }); };
    const timeOf = iso => { if (!iso || iso.length < 16) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };

    // Signed-in guess before Supabase answers (same signal ads.js uses), so
    // members never see the guest pitch flash.
    const looksSignedIn = () => { try { return !!localStorage.getItem('sb-webdesks-auth'); } catch (e) { return false; } };

    const orig = { init: app.init, renderAccountButton: app.renderAccountButton, renderTasks: app.renderTasks, renderLifeDashCard: app.renderLifeDashCard };

    Object.assign(app, {
        _hubMode: null,

        isGuest() {
            if (!this.accountEnabled) return false;              // accounts off: no pitch
            if (this.account) return false;
            if (this._accountChecked) return true;
            return !looksSignedIn();
        },

        _hubBuild() {
            const home = document.querySelector('#dashboard .home');
            const hero = home && home.querySelector('.home-hero');
            if (!hero || $('home-brief')) return;

            // Guest pitch lives inside the hero, above the member greeting.
            const pitch = document.createElement('div');
            pitch.id = 'hero-pitch';
            pitch.className = 'hero-pitch';
            pitch.innerHTML = `
                <div class="hero-eyebrow">Free · private · no install</div>
                <h1 class="hero-title">Run your whole life<br><span class="sunset-text">from one tab.</span></h1>
                <p class="pitch-sub">Plan your day, crush your tasks, track bills and workouts, and focus — all in one calm place that follows you to every device.</p>
                <div class="pitch-ctas">
                    <a class="wd-btn primary" href="/login?mode=signup">Create my free Desk</a>
                    <a class="wd-btn ghost-light" href="/login">Sign in</a>
                    <a class="pitch-try" href="#home-sandbox" onclick="event.preventDefault();document.getElementById('home-sandbox').scrollIntoView({behavior:'smooth',block:'start'})">or try the sandbox ↓</a>
                </div>
                <ul class="pitch-perks"><li>☁️ Syncs phone ↔ laptop</li><li>🌐 Your own link-in-bio page</li><li>🔒 Private by default</li><li>💸 Free forever</li></ul>`;
            const greet = hero.querySelector('.relative > .flex');
            if (greet) greet.classList.add('hero-member');
            hero.querySelector('.relative').prepend(pitch);

            // "New: Fitness" chip (members and guests) until opened or dismissed.
            if (!readLocal('wd_seen_fitness', false)) {
                const chip = document.createElement('a');
                chip.href = '/fitness/';
                chip.className = 'hero-new';
                chip.id = 'hero-new';
                chip.innerHTML = '<b>NEW</b> Fitness — level up Strength, Cardio &amp; Focus <span aria-hidden="true">→</span>';
                chip.onclick = () => { try { localStorage.setItem('wd_seen_fitness', 'true'); } catch (e) {} };
                hero.querySelector('.relative').prepend(chip);
            }

            // Member brief + guest sandbox sit between the hero and the search.
            const brief = document.createElement('section');
            brief.id = 'home-brief';
            brief.className = 'home-brief';
            brief.setAttribute('aria-label', 'On your radar');
            hero.after(brief);

            const sandbox = document.createElement('section');
            sandbox.id = 'home-sandbox';
            sandbox.className = 'home-sandbox';
            sandbox.setAttribute('aria-label', 'Sandbox: try a sample Desk');
            brief.after(sandbox);

            const deskHead = document.createElement('div');
            deskHead.id = 'guest-desk-head';
            deskHead.className = 'home-section-head guest-desk-head';
            deskHead.innerHTML = `<h2>Or start for real</h2><span class="text-sm" style="color:var(--muted)">Every tool works right now, saved in this browser. <a class="home-link" href="/login?mode=signup">Create an account</a> to keep it everywhere.</span>`;
            sandbox.after(deskHead);

            brief.addEventListener('change', e => {
                const cb = e.target.closest('[data-task]');
                if (!cb) return;
                const i = this.tasks.findIndex(t => String(t.id) === cb.dataset.task);
                if (i > -1) { this.toggleTask(i); if (this.tasks[i] && this.tasks[i].done) this.showToast('✅ Nice — one less thing'); }
                this.renderHub();
            });
            brief.addEventListener('click', e => {
                const b = e.target.closest('[data-bill]');
                if (b && this.toggleBillPaid) { this.toggleBillPaid(b.dataset.bill, b.dataset.date); this.renderHub(); }
            });
            this._sandboxInit(sandbox);
        },

        renderHub() {
            if (!$('home-brief')) return;
            const guest = this.isGuest();
            document.body.classList.toggle('is-guest', guest);
            document.body.classList.toggle('is-member', !guest);
            const g = $('home-guest'); if (g) g.hidden = true;     // replaced by the pitch + sandbox
            $('home-brief').hidden = guest;
            $('home-sandbox').hidden = !guest;
            $('guest-desk-head').hidden = !guest;
            if (!guest) this._renderBrief();
            this.renderFitnessWidget();
        },

        // ─────────────────────────────────────────────────────────
        // Member brief: "On your radar"
        // ─────────────────────────────────────────────────────────
        _renderBrief() {
            const el = $('home-brief');
            const today = ymd(new Date()), tomorrow = addDays(today, 1);
            const tasks = (this.tasks || []).filter(t => !t.done && t.date && t.date <= today)
                .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
            const doneToday = (this.tasks || []).filter(t => t.done && t.doneOn === today).length;
            const total = tasks.length + doneToday;

            // Up next: the same pick as the hero's "Next" chip (timed tasks,
            // events, connected calendar), then the first thing tomorrow.
            let next = null;
            const n0 = this._nextUp ? this._nextUp() : null;
            if (n0) next = { title: n0.title, when: `Today · ${n0.at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`, kind: n0.kind };
            else if (this._eventsOn) {
                const tm = this._eventsOn(tomorrow)[0];
                if (tm) next = { title: tm.title || 'Event', when: `Tomorrow${tm.allDay ? ' · all day' : ' · ' + timeOf(tm.start)}`, kind: 'event' };
            }
            const bills = this._billsBetween ? this._billsBetween(addDays(today, -14), addDays(today, 7)).filter(b => !b.paid) : [];
            const billSum = bills.reduce((s, b) => s + (Number(b.bill.amount) || 0), 0);
            const fit = readLocal('wdfit_summary', null);

            const pct = total ? Math.round(doneToday / total * 100) : 100;
            const allClear = !tasks.length && !bills.some(b => b.date <= today);
            const r = 22, c = 2 * Math.PI * r;
            const h = new Date().getHours();
            const mood = allClear ? (h < 17 ? 'Nothing urgent. A good day to get ahead.' : 'All clear. Enjoy your evening.')
                : `${tasks.length ? `${tasks.length} task${tasks.length > 1 ? 's' : ''} to go` : ''}${tasks.length && bills.length ? ' · ' : ''}${bills.length ? `${bills.length} bill${bills.length > 1 ? 's' : ''} this week` : ''}.`;

            el.innerHTML = `
                <div class="brief-head">
                    <div class="brief-ring" role="img" aria-label="${doneToday} of ${total} tasks done today">
                        <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="${r}" class="rb"/><circle cx="26" cy="26" r="${r}" class="rf" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - pct / 100)}"/></svg>
                        <b>${total ? `${doneToday}/${total}` : '✓'}</b>
                    </div>
                    <div><h2 class="brief-title">On your radar</h2><p class="brief-sub">${esc(mood)}</p></div>
                    <button class="brief-add" onclick="app.openQuickCapture()" aria-label="Quick capture"><span aria-hidden="true">＋</span> Capture</button>
                </div>
                <div class="brief-grid">
                    <article class="brief-card">
                        <header><span class="wd-label">Up next</span><button class="brief-more" onclick="app.switchTab('calendar')">Calendar →</button></header>
                        ${next ? `<div class="brief-big" title="${esc(next.title)}">${esc(next.title)}</div><p class="brief-meta">${next.kind === 'task' ? '✅ ' : '📅 '}${esc(next.when)}</p>`
                            : `<div class="brief-big calm">Free</div><p class="brief-meta">Nothing scheduled for the rest of today or tomorrow.</p>`}
                    </article>
                    <article class="brief-card">
                        <header><span class="wd-label">Tasks due</span><button class="brief-more" onclick="app.switchTab('tasks')">All tasks →</button></header>
                        ${tasks.length ? `<ul class="brief-list">${tasks.slice(0, 3).map(t => `<li><label><input type="checkbox" data-task="${esc(t.id)}"><span>${esc(t.text)}</span></label><em class="${t.date < today ? 'late' : ''}">${esc(t.date < today ? 'Carried over' : (t.time || 'Today'))}</em></li>`).join('')}</ul>${tasks.length > 3 ? `<p class="brief-meta">+${tasks.length - 3} more</p>` : ''}`
                            : `<div class="brief-big calm">${doneToday ? 'Done ✓' : 'Clear'}</div><p class="brief-meta">${doneToday ? `${doneToday} finished today. Nice work.` : 'Nothing due. Add one with <kbd>N</kbd>.'}</p>`}
                    </article>
                    <article class="brief-card">
                        <header><span class="wd-label">Bills · 7 days</span><button class="brief-more" onclick="app.switchTab('bills')">Bills →</button></header>
                        ${bills.length ? `<div class="brief-big">${esc(money(billSum))}</div><ul class="brief-list bills">${bills.slice(0, 2).map(b => `<li><span>${esc(b.bill.name)}</span><em class="${b.date < today ? 'late' : ''}">${esc(dayName(b.date))}</em><button data-bill="${esc(b.bill.id)}" data-date="${esc(b.date)}" title="Mark as paid">✓ Paid</button></li>`).join('')}</ul>`
                            : `<div class="brief-big calm">$0 due</div><p class="brief-meta">${(this.bills || []).length ? 'Nothing due this week.' : 'Add your bills and never miss a due date.'}</p>`}
                    </article>
                    <a class="brief-card fit" href="/fitness/">
                        <header><span class="wd-label">Fitness</span><span class="brief-more">Open →</span></header>
                        ${fit ? `<div class="brief-stats">${['strength', 'cardio', 'focus'].map(k => { const s = fit.tracks[k] || {}; return `<span class="bs ${k}"><b>${s.level || 1}</b><small>${{ strength: 'Strength', cardio: 'Cardio', focus: 'Focus' }[k]}</small><i style="--p:${Math.round((s.progress || 0) * 100)}%"></i></span>`; }).join('')}</div>
                            <p class="brief-meta">${fit.openTracks && fit.openTracks.length ? `🟢 ${esc(fit.openTracks.join(' & '))} window open` : 'Recovering — rest up'} · 🔥 ${fit.streak || 0}-day streak</p>`
                            : `<div class="brief-big">Level up</div><p class="brief-meta">Track workouts, meals & sleep — and watch your stats grow.</p>`}
                    </a>
                </div>`;
        },

        // ─────────────────────────────────────────────────────────
        // Fitness widget (Life tab)
        // ─────────────────────────────────────────────────────────
        renderFitnessWidget() {
            const el = $('w-fitness');
            if (!el) return;
            const fit = readLocal('wdfit_summary', null);
            const head = `<div class="widget-head"><span class="widget-label" style="color:var(--accent)">Fitness</span><a href="/fitness/" class="text-xs font-bold" style="color:var(--accent)">Open app →</a></div>`;
            if (!fit) {
                el.innerHTML = `${head}
                    <a href="/fitness/" class="fit-promo">
                        <span class="fit-logo">FIT</span>
                        <span><b>Level up your real-life stats</b><small>Strength, Cardio & Focus levels, workout windows, meals, sleep and weight — free with your Desk.</small></span>
                    </a>`;
                return;
            }
            const names = { strength: 'Strength', cardio: 'Cardio', focus: 'Focus' };
            el.innerHTML = `${head}
                <div class="fit-rows">${['strength', 'cardio', 'focus'].map(k => { const s = fit.tracks[k] || {}; return `
                    <div class="fit-row ${k}"><span>${names[k]}</span><span class="fit-segs">${[0, 1, 2, 3].map(i => `<i class="${i < (s.level || 1) - 1 ? 'on' : i === (s.level || 1) - 1 ? 'part' : ''}" style="--p:${i === (s.level || 1) - 1 ? Math.round((s.progress || 0) * 100) : 0}%"></i>`).join('')}</span><b>L${s.level || 1}</b><em class="${s.open ? 'open' : ''}">${s.open ? 'Open' : 'Rest'}</em></div>`; }).join('')}</div>
                <div class="fit-foot"><span>🔥 ${fit.streak || 0}-day streak</span><span>🏋️ ${fit.week || 0} this week</span>${fit.today ? `<span>🍽 ${Math.round(fit.today.eaten || 0)}/${Math.round(fit.today.budget || 0)} kcal</span>` : ''}</div>`;
        },

        // ─────────────────────────────────────────────────────────
        // Guest sandbox — a sample Desk; nothing is saved.
        // ─────────────────────────────────────────────────────────
        _sandboxInit(el) {
            const S = {
                tasks: [
                    { t: 'Reply to Sam about Saturday', d: false },
                    { t: 'Book dentist appointment', d: false },
                    { t: 'Grocery run — oats, eggs, spinach', d: true },
                    { t: 'Draft Q3 budget', d: false }
                ],
                xp: { strength: 62, cardio: 35, focus: 80 },
                lvl: { strength: 2, cardio: 3, focus: 1 },
                bills: [{ n: 'Rent', a: 1450, w: 'Fri', p: false }, { n: 'Phone', a: 45, w: 'Mon', p: false }, { n: 'Streaming', a: 15.99, w: 'Wed', p: true }],
                focus: 0, timer: null, actions: 0
            };
            const nudge = () => { S.actions++; };
            const render = () => {
                const done = S.tasks.filter(t => t.d).length;
                const r = 22, c = 2 * Math.PI * r;
                const left = 1500 - S.focus;
                el.innerHTML = `
                    <div class="sb-head">
                        <span class="sb-badge">Sandbox</span>
                        <h2 class="brief-title">Take it for a spin</h2>
                        <p class="brief-sub">A sample Desk — tick a task, log a run, pay a bill. Nothing here is saved.</p>
                    </div>
                    <div class="brief-grid">
                        <article class="brief-card">
                            <header><span class="wd-label">Today</span><span class="brief-ring sm"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="${r}" class="rb"/><circle cx="26" cy="26" r="${r}" class="rf" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - done / S.tasks.length)}"/></svg><b>${done}/${S.tasks.length}</b></span></header>
                            <ul class="brief-list">${S.tasks.map((t, i) => `<li><label><input type="checkbox" data-sb-task="${i}" ${t.d ? 'checked' : ''}><span>${esc(t.t)}</span></label></li>`).join('')}</ul>
                        </article>
                        <article class="brief-card">
                            <header><span class="wd-label">Fitness</span><span class="brief-more">Sample stats</span></header>
                            <div class="fit-rows">${['strength', 'cardio', 'focus'].map(k => `<div class="fit-row ${k}"><span>${k[0].toUpperCase() + k.slice(1)}</span><span class="fit-segs">${[0, 1, 2, 3].map(i => `<i class="${i < S.lvl[k] - 1 ? 'on' : i === S.lvl[k] - 1 ? 'part' : ''}" style="--p:${i === S.lvl[k] - 1 ? S.xp[k] : 0}%"></i>`).join('')}</span><b>L${S.lvl[k]}</b></div>`).join('')}</div>
                            <div class="sb-actions"><button class="wd-btn" data-sb="run">🏃 Run 30 min</button><button class="wd-btn" data-sb="lift">🏋️ Lift</button></div>
                        </article>
                        <article class="brief-card">
                            <header><span class="wd-label">Bills · 7 days</span></header>
                            <div class="brief-big">${esc(money(S.bills.filter(b => !b.p).reduce((s, b) => s + b.a, 0)))}</div>
                            <ul class="brief-list bills">${S.bills.map((b, i) => `<li class="${b.p ? 'paid' : ''}"><span>${esc(b.n)} · ${esc(money(b.a))}</span><em>${b.p ? 'Paid' : esc(b.w)}</em>${b.p ? '' : `<button data-sb-bill="${i}">✓ Paid</button>`}</li>`).join('')}</ul>
                        </article>
                        <article class="brief-card">
                            <header><span class="wd-label">Focus</span></header>
                            <div class="sb-timer">${pad(Math.floor(left / 60))}:${pad(left % 60)}</div>
                            <div class="sb-actions"><button class="wd-btn primary" data-sb="focus">${S.timer ? '⏸ Pause' : '▶ Start focus'}</button></div>
                            <p class="brief-meta">Focus Town grows a building for every session.</p>
                        </article>
                    </div>
                    <div class="sb-nudge" ${S.actions ? '' : 'hidden'}>
                        <span><b>This is a sample Desk.</b> Make it yours: your tasks, bills, calendar and workouts — synced everywhere, free.</span>
                        <a class="wd-btn primary" href="/login?mode=signup">Create my free Desk</a>
                    </div>`;
                if (S.actions) nudgeState();
            };
            const nudgeState = () => {
                const n = el.querySelector('.sb-nudge');
                if (!n) return;
                n.classList.toggle('hot', S.actions >= 3);
                n.querySelector('b').textContent = S.actions >= 3 ? 'You\'re a natural.' : 'This is a sample Desk.';
            };
            const gain = (k, amt) => {
                S.xp[k] += amt;
                if (S.xp[k] >= 100 && S.lvl[k] < 4) { S.xp[k] -= 100; S.lvl[k]++; this.showToast(`⬆️ ${k.toUpperCase()} LEVEL ${S.lvl[k]} — in your real Desk this sticks`); }
                else this.showToast(`+${amt} XP ${k} · sandbox`);
                S.xp[k] = Math.min(S.xp[k], 100);
            };
            el.addEventListener('change', e => {
                const cb = e.target.closest('[data-sb-task]');
                if (!cb) return;
                S.tasks[+cb.dataset.sbTask].d = cb.checked;
                nudge(); render();
            });
            el.addEventListener('click', e => {
                const b = e.target.closest('[data-sb], [data-sb-bill]');
                if (!b) return;
                if (b.dataset.sbBill) S.bills[+b.dataset.sbBill].p = true;
                else if (b.dataset.sb === 'run') gain('cardio', 45);
                else if (b.dataset.sb === 'lift') gain('strength', 40);
                else if (b.dataset.sb === 'focus') {
                    if (S.timer) { clearInterval(S.timer); S.timer = null; }
                    else S.timer = setInterval(() => { S.focus = Math.min(S.focus + 1, 1500); const t = el.querySelector('.sb-timer'); if (t) { const left = 1500 - S.focus; t.textContent = `${pad(Math.floor(left / 60))}:${pad(left % 60)}`; } }, 1000);
                }
                nudge(); render();
            });
            render();
        },

        renderAccountButton(...a) {
            const r = orig.renderAccountButton.apply(this, a);
            this.renderHub();
            return r;
        },
        renderTasks(...a) {
            const r = orig.renderTasks.apply(this, a);
            if (!this.isGuest()) this._renderBrief && $('home-brief') && this._renderBrief();
            return r;
        },
        renderLifeDashCard(...a) {
            const r = orig.renderLifeDashCard ? orig.renderLifeDashCard.apply(this, a) : undefined;
            if ($('home-brief') && !this.isGuest()) this._renderBrief();
            return r;
        },

        init() {
            orig.init.call(this);
            this._hubBuild();
            this.renderHub();
            // Supabase has answered once initAccount has run; mark so a lapsed
            // session shows the guest view instead of waiting forever.
            setTimeout(() => { this._accountChecked = true; this.renderHub(); }, 4000);
            setInterval(() => { if (!document.hidden && this.currentTab === 'dashboard') this.renderHub(); }, 60000);
            window.addEventListener('storage', e => { if (e.key === 'wdfit_summary') this.renderHub(); });
            document.addEventListener('visibilitychange', () => { if (!document.hidden && this.currentTab === 'dashboard') this.renderHub(); });
        }
    });
})();
