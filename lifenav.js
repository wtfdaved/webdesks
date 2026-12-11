// ═══════════════════════════════════════════════════════════════
// LIFE NAV — v0.49: one Money tab, Fitness as a tab, and five
// site-wide comforts.
//
//   • Bills lives inside Money now (Money → Bills). Everything that
//     used to open the Bills tab — links, reminders, the calendar,
//     /tools/bill-tracker, the palette — lands there instead, with
//     every Bills feature (and the free-trial rescues) intact.
//   • Fitness opens as a tab: the Fitness app (/fitness/) loads in place
//     the first time, keeps running while you switch tools, and shares
//     your account and storage. /fitness/ still works on its own.
//
//   1. Go-to keys — press G, then T Today · C Calendar · M Money ·
//      B Bills · G Groceries · S Self Care · F Fitness · K Tasks ·
//      P Pages · H Chores · D Dashboard. A hint shows what's next.
//   2. Deep links & Back — every Money and Self Care section has its
//      own address (…#view=recurring); Back / Forward step through
//      them and a bookmark reopens the exact section.
//   3. Search everything, now with money and life — ⌘K also finds
//      transactions, subscriptions, accounts, goals, grocery items,
//      recipes, meds and products, routines and appointments.
//   4. Calendar "Life" layer — subscription renewals, free trials
//      ending, check-ups, the day each med runs out, and dinners from
//      the meal plan, next to events, tasks, chores and bills.
//   5. Get set up — a short checklist that ticks itself off as you go
//      (income, bills, an account, subscriptions, meds, a routine,
//      groceries, Fitness, reminders), shown on Today until it's done.
// ═══════════════════════════════════════════════════════════════
(() => {
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
    const todayStr = () => ymd(new Date());
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
    const esc = s => app.escapeHtml(String(s ?? ''));
    const $m = n => app.moneyFmt ? app.moneyFmt.$m(n) : (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
    const typing = t => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

    // Read #view=… before the app rewrites the address on startup.
    const bootView = (location.hash.match(/view=([\w-]+)/) || [])[1] || null;
    const VIEW_TABS = { money: '_moneyView', selfcare: '_careView' };

    const style = document.createElement('style');
    style.textContent = `
    #fitness.tab-content{padding:.75rem}
    @media (min-width:768px){#fitness.tab-content{padding:1rem}}
    #fitness-root iframe{width:100%;height:100%;border:0;border-radius:1.5rem;display:block;background:#1d1916;box-shadow:0 10px 40px rgba(15,23,42,.18)}
    .mn-bills > div{padding-bottom:0 !important}
    .mn-bills h2{font-size:1.25rem !important}
    #lp-goto{position:fixed;left:50%;bottom:6.5rem;transform:translateX(-50%);z-index:420;background:rgba(15,23,42,.94);color:#f8fafc;border-radius:1rem;padding:.6rem .8rem;font-size:12px;display:flex;flex-wrap:wrap;gap:.35rem .8rem;max-width:min(92vw,560px);box-shadow:0 12px 30px rgba(0,0,0,.3)}
    #lp-goto kbd{background:rgba(255,255,255,.14);border-radius:.35rem;padding:0 .35rem;font-weight:800;margin-right:.25rem}
    @media (min-width:768px){#lp-goto{bottom:2rem}}
    `;
    document.head.appendChild(style);

    const orig = {
        switchTab: app.switchTab, initLife: app.initLife, setMoneyView: app.setMoneyView, setCareView: app.setCareView,
        _contentIndex: app._contentIndex, _calFeed: app._calFeed, renderToday: app.renderToday
    };

    Object.assign(app, {
        // ── Bills → Money, Fitness → tab ───────────────────────────
        switchTab(tabId, ...rest) {
            if (tabId === 'bills') {
                this._moneyView = 'bills';
                localStorage.setItem('wd_money_view', 'bills');
                tabId = 'money';
            }
            const r = orig.switchTab.call(this, tabId, ...rest);
            if (tabId === 'fitness') this._mountFitness();
            if (VIEW_TABS[tabId] && !(rest[0] && rest[0].fromHistory)) this._syncViewHash(tabId, true);
            return r;
        },
        _mountFitness() {
            const root = document.getElementById('fitness-root');
            if (!root || root.querySelector('iframe')) return;
            root.innerHTML = '<iframe src="/fitness/?embed=1" title="Fitness" allow="screen-wake-lock; fullscreen"></iframe>';
        },

        initLife() {
            orig.initLife.call(this);
            if (this.calLayers && this.calLayers.life === undefined) this.calLayers.life = true;
            document.querySelectorAll('[data-cal-layer="life"]').forEach(b => b.classList.toggle('opacity-40', this.calLayers && this.calLayers.life === false));
            // Restore a bookmarked section (…#view=recurring).
            if (bootView && VIEW_TABS[this.currentTab]) {
                this[VIEW_TABS[this.currentTab]] = bootView;
                if (this.currentTab === 'money') this.renderMoneyTab(); else this.renderCare();
                this._syncViewHash(this.currentTab, true);
            }
            if (this.currentTab === 'fitness') this._mountFitness();
            this._lnKeys();
            this._lnPalette();
            // Links to /fitness/ anywhere in the app open the Fitness tab instead of leaving.
            document.addEventListener('click', e => {
                const a = e.target.closest && e.target.closest('a[href="/fitness/"], a[href="/fitness"]');
                if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1 || a.target === '_blank') return;
                e.preventDefault();
                this.switchTab('fitness');
            });
            window.addEventListener('popstate', () => {
                const v = (location.hash.match(/view=([\w-]+)/) || [])[1];
                const key = VIEW_TABS[this.currentTab];
                if (!key || !v || this[key] === v) return;
                this[key] = v;
                if (this.currentTab === 'money') this.renderMoneyTab(); else this.renderCare();
            });
        },

        // ── 2. Deep links & Back ───────────────────────────────────
        _syncViewHash(tab, replace) {
            const key = VIEW_TABS[tab];
            if (!key || !this[key]) return;
            const want = '#view=' + this[key];
            if (location.hash === want) return;
            const url = location.pathname + location.search + want;
            if (replace) history.replaceState(null, '', url); else history.pushState(null, '', url);
        },
        setMoneyView(v) {
            const same = this.currentTab === 'money';
            orig.setMoneyView.call(this, v);
            this._syncViewHash('money', !same);
        },
        setCareView(v) {
            const same = this.currentTab === 'selfcare';
            orig.setCareView.call(this, v);
            this._syncViewHash('selfcare', !same);
        },

        // ── 1. Go-to keys ──────────────────────────────────────────
        _lnKeys() {
            if (this._lnKeysOn) return;
            this._lnKeysOn = true;
            const MAP = { t: ['today', 'Today'], c: ['calendar', 'Calendar'], m: ['money', 'Money'], b: ['bills', 'Bills'], g: ['groceries', 'Groceries'], s: ['selfcare', 'Self Care'], f: ['fitness', 'Fitness'], k: ['tasks', 'Tasks'], p: ['pages', 'Pages'], h: ['chores', 'Chores'], d: ['dashboard', 'Dashboard'] };
            let armed = 0, hint = null;
            const disarm = () => { armed = 0; hint?.remove(); hint = null; };
            document.addEventListener('keydown', e => {
                if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || this._cmdkOpen || document.querySelector('#life-modal.flex')) { if (armed) disarm(); return; }
                const k = e.key.toLowerCase();
                if (armed && Date.now() - armed < 1600) {
                    disarm();
                    if (MAP[k]) { e.preventDefault(); this.switchTab(MAP[k][0]); }
                    return;
                }
                if (k === 'g' && !e.shiftKey) {
                    e.preventDefault();
                    armed = Date.now();
                    hint = document.createElement('div');
                    hint.id = 'lp-goto';
                    hint.setAttribute('role', 'status');
                    hint.innerHTML = '<b style="width:100%">Go to…</b>' + Object.entries(MAP).map(([key, [, l]]) => `<span><kbd>${key.toUpperCase()}</kbd>${l}</span>`).join('');
                    document.body.appendChild(hint);
                    setTimeout(() => { if (armed && Date.now() - armed >= 1500) disarm(); }, 1600);
                }
            });
        },

        // ── 3. Search everything ───────────────────────────────────
        _contentIndex() {
            const out = orig._contentIndex ? orig._contentIndex.call(this) : [];
            try {
                const m = this.money;
                if (m) {
                    [...m.txns].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 400).forEach(t => out.push({
                        id: 'txn-' + t.id, label: `${t.payee || 'Transaction'} · ${$m(t.amount)}`, icon: t.amount > 0 ? 'arrow-down-left' : 'arrow-up-right',
                        sub: `Transaction · ${parse(t.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · ${t.cat}`, keywords: `${t.cat} ${(t.tags || []).join(' ')} ${t.note || ''}`,
                        run: () => { this.setMoneyView('transactions'); this.openTxnModal(t.id); }
                    }));
                    m.subs.forEach(s => out.push({ id: 'sub-' + s.id, label: s.name, icon: 'repeat', sub: `Subscription · ${$m(s.amount)} · ${s.status === 'cancelled' ? 'cancelled' : s.freq}`, keywords: `${s.cat || ''} ${s.notes || ''} subscription`, run: () => { this.setMoneyView('recurring'); this.openSubModal(s.id); } }));
                    m.accounts.forEach(a => out.push({ id: 'acct-' + a.id, label: a.name, icon: 'landmark', sub: `Account · ${$m(a.balance)}`, keywords: `${a.type} ${a.institution || ''}`, run: () => { this.setMoneyView('networth'); this.openAccountModal(a.id); } }));
                    m.goals.forEach(g => out.push({ id: 'goal-' + g.id, label: `${g.emoji || '🎯'} ${g.name}`, icon: 'target', sub: `Goal · ${$m(g.saved)} of ${$m(g.target)}`, keywords: 'goal savings', run: () => { this.setMoneyView('goals'); this.openGoalModal(g.id); } }));
                }
                const gr = this.groc;
                if (gr) {
                    gr.lists.forEach(l => l.items.filter(i => !i.done).forEach(i => out.push({ id: 'gi-' + i.id, label: i.name, icon: 'shopping-basket', sub: `On your ${l.name} list${i.qty ? ' · ' + i.qty : ''}`, keywords: `${i.aisle} grocery ${i.note || ''}`, run: () => { this.groc.active = l.id; this.switchTab('groceries'); this.groceryEdit(i.id); } })));
                    gr.recipes.forEach(r => out.push({ id: 'rc-' + r.id, label: `${r.emoji || '🍽️'} ${r.name}`, icon: 'chef-hat', sub: 'Recipe', keywords: r.ingredients.join(' '), run: () => { this.switchTab('groceries'); this.recipeEdit(r.id); } }));
                }
                const c = this.care;
                if (c) {
                    c.items.forEach(i => out.push({ id: 'ci-' + i.id, label: `${i.name}${i.dose ? ' ' + i.dose : ''}`, icon: i.kind === 'skincare' ? 'sparkles' : 'pill', sub: `Self Care · ${i.kind === 'rx' ? 'prescription' : i.kind === 'skincare' ? 'skincare' : i.kind === 'supplement' ? 'vitamin / supplement' : 'med'}`, keywords: `${i.brand || ''} ${i.notes || ''} ${(i.actives || []).join(' ')} ${i.pharmacy || ''}`, run: () => { this.setCareView(i.kind === 'skincare' ? 'skin' : 'cabinet'); this.openCareItem(i.id); } }));
                    c.routines.forEach(r => out.push({ id: 'rt-' + r.id, label: `${r.emoji || '✨'} ${r.name}`, icon: 'list-checks', sub: 'Routine', keywords: r.steps.join(' '), run: () => { this.setCareView('routines'); this.openRoutine(r.id); } }));
                    c.appts.forEach(a => out.push({ id: 'ap-' + a.id, label: a.name, icon: 'stethoscope', sub: 'Appointment', keywords: `${a.who || ''} doctor appointment`, run: () => { this.setCareView('appts'); this.openAppt(a.id); } }));
                }
            } catch (e) { console.warn('search index', e); }
            return out;
        },

        // ── 4. Calendar "Life" layer ───────────────────────────────
        _calFeed(start, end) {
            const out = orig._calFeed.call(this, start, end);
            if (!this.calLayers || this.calLayers.life === false) return out;
            try {
                const from = ymd(start), to = addDays(ymd(end), -1);
                const push = (date, title, color, go, tip) => { if (date >= from && date <= to) out.push({ title, start: date, allDay: true, editable: false, backgroundColor: color, borderColor: color, extendedProps: { kind: 'life', go, tip } }); };
                if (this.money) this.money.subs.filter(s => s.status !== 'cancelled' && s.next).forEach(s => {
                    const FREQ_DAYS = { weekly: 7, biweekly: 14 };
                    let d = s.next, guard = 0;
                    const step = x => { const dt = parse(x); if (FREQ_DAYS[s.freq]) dt.setDate(dt.getDate() + FREQ_DAYS[s.freq]); else dt.setMonth(dt.getMonth() + (s.freq === 'quarterly' ? 3 : s.freq === 'yearly' ? 12 : 1)); return ymd(dt); };
                    while (d < from && guard++ < 400) d = step(d);
                    while (d <= to && guard++ < 800) { push(d, `${s.trial ? '🆓 Trial ends' : s.status === 'cancel' ? '✂️ Cancel' : '🔁'} ${s.name} ${$m(s.amount)}`, s.trial || s.status === 'cancel' ? '#e11d48' : '#7c3aed', { money: 'recurring', sub: s.id }, `${s.freq} · ${$m(s.amount)}`); if (s.trial) break; d = step(d); }
                });
                if (this.care) {
                    this.care.appts.forEach(a => { const n = this._apptNext(a); if (n) push(n, `🩺 ${a.name}${a.next ? '' : ' (due)'}`, '#db2777', { care: 'appts', appt: a.id }, a.who || ''); });
                    this.care.items.filter(i => !i.paused).forEach(i => { const d = this._supplyDays(i); if (d != null && d < 120) push(addDays(todayStr(), d), `💊 ${i.name} runs out`, '#f97316', { care: 'cabinet', item: i.id }, 'Refill before this day'); });
                }
                if (this.groc) Object.entries(this.groc.meals).forEach(([d, v]) => { const l = this._mealLabel(v); if (l) push(d, `🍽️ ${l}`, '#0d9488', { groceries: true }, 'Dinner plan'); });
            } catch (e) { console.warn('life layer', e); }
            return out;
        },
        openLifeItem(x) {
            const g = x.go || {};
            if (g.money) { this.setMoneyView(g.money); if (g.sub) this.openSubModal(g.sub); }
            else if (g.care) { this.setCareView(g.care); if (g.appt) this.openAppt(g.appt); if (g.item) this.openCareItem(g.item); }
            else if (g.groceries) this.switchTab('groceries');
        },

        // ── 5. Get set up ─────────────────────────────────────────
        _setupSteps() {
            const m = this.money || {}, c = this.care || {}, gr = this.groc || {};
            const remind = (() => { try { return JSON.parse(localStorage.getItem('wd_reminder_prefs') || '{}').on; } catch (e) { return false; } })();
            return [
                ['💰', 'Tell Money what you earn', 'Powers “safe to spend”.', !!(m.prefs && ((m.prefs.income && !m.prefs.demoIncome) || m.prefs.pay)) || (m.txns || []).some(t => t.amount > 0 && !t.demo), () => this.openMoneySettings()],
                ['🧾', 'Add your bills', 'Rent, utilities, phone — due dates land on your calendar.', (this.bills || []).length > 0, () => { this.setMoneyView('bills'); this.openBillModal(); }],
                ['🏦', 'Add an account or import a CSV', 'See your net worth and spending.', (m.accounts || []).some(a => !a.demo) || (m.txns || []).some(t => !t.demo), () => { this.setMoneyView('transactions'); this.openImportCSV(); }],
                ['🔁', 'List your subscriptions', 'And see what they cost a year.', (m.subs || []).some(s => !s.demo), () => { this.setMoneyView('recurring'); this.openSubPicker(); }],
                ['💊', 'Add a med, vitamin or skincare product', 'Get it lined up by time of day.', (c.items || []).length > 0, () => { this.setCareView('cabinet'); this.openCareItem(); }],
                ['✨', 'Pick a routine', 'Morning launch and Wind-down are good starts.', (c.routines || []).length > 0, () => this.setCareView('routines')],
                ['🛒', 'Start a grocery list', 'Type it how you’d say it.', (gr.lists || []).some(l => l.items.length) || (gr.trips || []).length > 0, () => this.switchTab('groceries')],
                ['🏋️', 'Open Fitness', 'Workouts, meals, water and sleep.', localStorage.getItem('webdesks-fitness-opened') === '1', () => { localStorage.setItem('webdesks-fitness-opened', '1'); this.switchTab('fitness'); }],
                ['🔔', 'Turn on reminders', 'Doses, bills and renewals nudge you.', !!remind, () => this.openReminderSettings && this.openReminderSettings()]
            ];
        },
        openSetupGuide() {
            const steps = this._setupSteps();
            const done = steps.filter(s => s[3]).length;
            this.lifeModal('🧭 Get set up', `
                <div class="flex items-center gap-4 mb-4">${window.WDViz ? WDViz.ring(done / steps.length, { size: 72, sub: `${done}/${steps.length}`, label: 'Setup progress', color: 'var(--vz-good)' }) : ''}<p class="text-sm text-slate-500 flex-1">A few minutes now and WebDesks can remind you of the rest. Each step ticks itself off when it's done — skip anything that doesn't fit your life.</p></div>
                <div class="space-y-2">${steps.map(([icon, title, sub, ok], i) => `<button data-step="${i}" class="w-full flex items-center gap-3 p-3 rounded-2xl text-left ${ok ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'glass hover:ring-2 hover:ring-indigo-400'}"><span class="text-xl">${icon}</span><span class="flex-1 min-w-0"><span class="block font-bold ${ok ? 'line-through text-slate-400' : ''}">${esc(title)}</span><span class="block text-xs text-slate-500">${esc(sub)}</span></span>${ok ? '<span class="text-emerald-600 font-black">✓</span>' : '<span class="text-indigo-500 font-bold text-sm">Go →</span>'}</button>`).join('')}</div>
                <label class="flex items-center gap-2 mt-4 text-xs text-slate-500"><input id="sg-hide" type="checkbox" ${localStorage.getItem('webdesks-setup-hidden') === '1' ? 'checked' : ''} class="accent-indigo-500"> Don't show this on Today</label>`, w => {
                w.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { const s = steps[+b.dataset.step]; if (s[3]) return; this.closeLifeModal(); s[4](); });
                w.querySelector('#sg-hide').onchange = e => { localStorage.setItem('webdesks-setup-hidden', e.target.checked ? '1' : '0'); this.renderToday?.(); };
            });
        },
        renderToday(...a) {
            const r = orig.renderToday.apply(this, a);
            try {
                const wrap = document.querySelector('#today-root .lp-glance-wrap');
                if (!wrap || localStorage.getItem('webdesks-setup-hidden') === '1') return r;
                const steps = this._setupSteps(), done = steps.filter(s => s[3]).length;
                if (done >= steps.length) return r;
                const next = steps.find(s => !s[3]);
                wrap.insertAdjacentHTML('afterbegin', `<button onclick="app.openSetupGuide()" class="w-full glass p-3 rounded-2xl mb-3 flex items-center gap-3 text-left hover:ring-2 hover:ring-indigo-400"><span class="text-xl">🧭</span><span class="flex-1 min-w-0"><span class="block text-sm font-bold">Finish setting up · ${done}/${steps.length}</span><span class="block text-xs text-slate-500 truncate">Next: ${esc(next[1])}</span></span><span class="h-2 w-24 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden shrink-0"><span class="block h-full bg-emerald-500" style="width:${done / steps.length * 100}%"></span></span></button>`);
            } catch (e) { console.warn('setup card', e); }
            return r;
        },

        _lnPalette() {
            if (this._lnPaletteDone || !this.paletteActions) return;
            this._lnPaletteDone = true;
            this.paletteActions.push(
                { id: 'act-setup', label: 'Get set up (checklist)', icon: 'compass', keywords: 'setup onboarding getting started checklist guide', run: () => app.openSetupGuide() },
                { id: 'act-add-bill', label: 'Add a bill', icon: 'receipt', keywords: 'bill due rent utility add', run: () => { app.setMoneyView('bills'); app.openBillModal(); } },
                { id: 'act-fitness', label: 'Open Fitness', icon: 'dumbbell', keywords: 'fitness workout gym exercise', run: () => app.switchTab('fitness') }
            );
        }
    });
    // Remember that Fitness has been opened (for the setup checklist).
    const sw = app.switchTab;
    app.switchTab = function (tabId, ...rest) { if (tabId === 'fitness') localStorage.setItem('webdesks-fitness-opened', '1'); return sw.call(this, tabId, ...rest); };
})();
