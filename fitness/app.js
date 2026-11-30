// ═══════════════════════════════════════════════════════════════
// WebDesks Fitness — app
//
// A real-world fitness tracker with a game-HUD feel:
// - Three tracks — STRENGTH, CARDIO, FOCUS — each with levels 1–4.
// - Workout windows: after a session a track recovers (strength 48h,
//   cardio 20h, focus 12h). Training inside an open window earns full XP;
//   training while recovering earns 35%. A protein-rich meal (25 g+) after a
//   strength or cardio session halves the wait; a short night (< 6h)
//   stretches it. Sleep 7h+ adds 15% XP, under 6h takes 20% off.
// - Stop training for more than 7 days and a track slowly loses XP.
// - Food (calories + protein vs targets from Mifflin-St Jeor), water,
//   steps, sleep, weight / body fat, daily challenges and your own tasks.
//
// Everything is derived from the log, so two devices merge cleanly (cloud.js).
// ═══════════════════════════════════════════════════════════════

(() => {
    const KEY = 'wdfit_state';
    const SESSION_KEY = 'wdfit_session';   // live workout timer, this device only
    const CFG = window.WDFIT_CONFIG || {};

    // ── Helpers ────────────────────────────────────────────────
    const $ = s => document.querySelector(s);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const pad = n => String(n).padStart(2, '0');
    const dayKey = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const today = () => dayKey(Date.now());
    const parseDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
    const addDays = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const num = (v, fb = 0) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : fb; };
    const fmtInt = n => Math.round(n).toLocaleString();
    const H = 3600e3, DAY = 864e5;
    const dur = ms => {
        if (ms <= 0) return 'now';
        const h = Math.floor(ms / H), m = Math.ceil((ms % H) / 6e4);
        if (h >= 24) { const d = Math.floor(h / 24); return `${d}d ${h % 24}h`; }
        return h ? `${h}h ${m === 60 ? 59 : m}m` : `${m}m`;
    };
    const dayLabel = k => {
        const t = today();
        if (k === t) return 'Today';
        if (k === addDays(t, -1)) return 'Yesterday';
        if (k === addDays(t, 1)) return 'Tomorrow';
        return parseDay(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    };
    const timeLabel = ms => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

    // ── Reference data ─────────────────────────────────────────
    const TRACKS = {
        strength: { name: 'Strength', sub: 'Max health', color: 'var(--strength)', icon: '💪', recovery: 48 },
        cardio:   { name: 'Cardio',   sub: 'Max stamina', color: 'var(--cardio)', icon: '🫀', recovery: 20 },
        focus:    { name: 'Focus',    sub: 'Calm & control', color: 'var(--focus)', icon: '🎯', recovery: 12 }
    };
    const LEVELS = [0, 400, 1200, 2600];   // XP to reach level 1..4
    const MAX_XP = 3000;                   // a buffer above level 4 to absorb decay
    const GRACE_DAYS = 7, DECAY_PER_DAY = 30;

    // MET values from the Compendium of Physical Activities (approximate).
    const ACTIVITIES = [
        ['weights', 'Weight training', 'strength', 5, '🏋️'],
        ['bench', 'Bench press', 'strength', 6, '🏋️'],
        ['squats', 'Squats & legs', 'strength', 6, '🦵'],
        ['deadlift', 'Deadlifts & pull', 'strength', 6, '🏋️'],
        ['calisthenics', 'Push-ups & bodyweight', 'strength', 4.5, '🤸'],
        ['kettlebell', 'Kettlebell', 'strength', 6, '🔔'],
        ['bands', 'Resistance bands', 'strength', 3.5, '🎗️'],
        ['running', 'Running', 'cardio', 9.8, '🏃'],
        ['jogging', 'Jogging', 'cardio', 7, '🏃'],
        ['walking', 'Brisk walk', 'cardio', 4.3, '🚶'],
        ['treadmill', 'Treadmill', 'cardio', 8, '🏃'],
        ['cycling', 'Cycling', 'cardio', 7.5, '🚴'],
        ['bike', 'Exercise bike', 'cardio', 6.8, '🚴'],
        ['swimming', 'Swimming', 'cardio', 7, '🏊'],
        ['boxing', 'Punching bag / boxing', 'cardio', 7.8, '🥊'],
        ['rowing', 'Rowing', 'cardio', 7, '🚣'],
        ['kayak', 'Kayak / paddle', 'cardio', 5, '🛶'],
        ['hiit', 'HIIT', 'cardio', 8, '⚡'],
        ['rope', 'Jump rope', 'cardio', 11, '🪢'],
        ['hiking', 'Hiking', 'cardio', 6, '🥾'],
        ['dance', 'Dancing', 'cardio', 5, '💃'],
        ['sports', 'Sports (ball, court)', 'cardio', 7, '🏀'],
        ['meditation', 'Meditation', 'focus', 1.3, '🧘'],
        ['breathwork', 'Breathwork', 'focus', 1.3, '🌬️'],
        ['yoga', 'Yoga', 'focus', 2.8, '🧘'],
        ['stretching', 'Stretching & mobility', 'focus', 2.3, '🤸'],
        ['pilates', 'Pilates', 'focus', 3, '🧘']
    ].map(([id, name, track, met, icon]) => ({ id, name, track, met, icon }));
    const ACT = Object.fromEntries(ACTIVITIES.map(a => [a.id, a]));
    const INTENSITY = [null, { name: 'Light', mult: 1, met: 0.8 }, { name: 'Moderate', mult: 1.5, met: 1 }, { name: 'Hard', mult: 2, met: 1.2 }];

    const ROUTINES = [
        { id: 'push', name: 'Push day', act: 'bench', min: 45, int: 2, steps: ['Warm-up: 5 min easy cardio', 'Bench press — 4 × 8', 'Overhead press — 3 × 10', 'Incline dumbbell press — 3 × 10', 'Triceps dips — 3 × 12', 'Push-ups — 2 × as many as you can'] },
        { id: 'pull', name: 'Pull day', act: 'deadlift', min: 45, int: 2, steps: ['Warm-up: 5 min rowing', 'Deadlift — 4 × 5', 'Pull-ups or lat pulldown — 3 × 8', 'Bent-over row — 3 × 10', 'Face pulls — 3 × 15', 'Biceps curls — 3 × 12'] },
        { id: 'legs', name: 'Leg day', act: 'squats', min: 50, int: 3, steps: ['Warm-up: 5 min bike', 'Back squat — 4 × 8', 'Romanian deadlift — 3 × 10', 'Walking lunges — 3 × 12 each leg', 'Leg press — 3 × 12', 'Calf raises — 3 × 15'] },
        { id: 'home', name: 'No-gym full body', act: 'calisthenics', min: 25, int: 2, steps: ['Jumping jacks — 1 min', 'Push-ups — 3 × 12', 'Bodyweight squats — 3 × 20', 'Glute bridges — 3 × 15', 'Plank — 3 × 40 s', 'Superman holds — 3 × 30 s'] },
        { id: '5k', name: '5K run', act: 'running', min: 30, int: 2, steps: ['Walk 3 min to warm up', 'Run 5 km at a pace you can talk at', 'Last 500 m: pick it up', 'Walk 3 min, then stretch calves and hips'] },
        { id: 'hiit20', name: '20-min HIIT', act: 'hiit', min: 20, int: 3, steps: ['Warm-up 3 min', '8 rounds: 30 s burpees / 30 s rest', '8 rounds: 30 s mountain climbers / 30 s rest', 'Cool-down 2 min'] },
        { id: 'bag', name: 'Punching bag rounds', act: 'boxing', min: 30, int: 3, steps: ['Shadow box 3 min', '6 × 3-min rounds on the bag, 1 min rest', 'Core: 3 × 20 bicycle crunches', 'Stretch shoulders and wrists'] },
        { id: 'zone2', name: 'Easy zone-2 ride', act: 'bike', min: 40, int: 1, steps: ['Keep a pace where you can still chat', 'Steady 40 minutes', 'Sip water every 10 minutes'] },
        { id: 'med10', name: '10-min meditation', act: 'meditation', min: 10, int: 1, steps: ['Sit comfortably, set a 10-min timer', 'Breathe in 4 s, out 6 s', 'When your mind wanders, come back to the breath', 'Finish with 3 slow breaths'] },
        { id: 'mobility', name: 'Mobility flow', act: 'stretching', min: 15, int: 1, steps: ['Cat-cow — 1 min', 'World\'s greatest stretch — 5 each side', 'Hip flexor stretch — 45 s each', 'Thoracic rotations — 10 each side', 'Hamstring fold — 1 min'] }
    ];

    // name, kcal, protein (g)
    const FOODS = [
        ['2 eggs', 140, 12], ['Oatmeal bowl', 300, 10], ['Greek yogurt', 150, 15], ['Protein shake', 160, 30],
        ['Chicken breast 150 g', 250, 46], ['Salmon fillet', 360, 34], ['Steak 200 g', 460, 50], ['Tuna can', 120, 26],
        ['Tofu stir-fry', 350, 22], ['Rice, 1 cup', 205, 4], ['Pasta plate', 600, 20], ['Salad bowl', 150, 4],
        ['Banana', 105, 1], ['Apple', 95, 0], ['Almonds, handful', 165, 6], ['Peanut butter toast', 280, 10],
        ['Burger', 550, 30], ['Pizza slice', 285, 12], ['Burrito', 650, 28], ['Fries, medium', 365, 4],
        ['Coffee with milk', 60, 3], ['Soda can', 150, 0], ['Beer', 150, 2], ['Smoothie', 250, 6]
    ];
    const SLOTS = [['breakfast', 'Breakfast', '🌅'], ['lunch', 'Lunch', '☀️'], ['dinner', 'Dinner', '🌙'], ['snack', 'Snacks', '🍎']];
    const TASK_IDEAS = ['Stretch for 10 minutes', 'Meal prep for tomorrow', 'Pack my gym bag', 'Walk after dinner', 'No screens 30 min before bed', 'Take my vitamins', 'Foam roll', 'Plan this week\'s workouts'];
    const ACTIVITY_LEVELS = [[1.2, 'Mostly sitting'], [1.375, 'Lightly active'], [1.55, 'Active'], [1.725, 'Very active']];

    // ── State ──────────────────────────────────────────────────
    const blank = () => ({ v: 1, owner: null, profile: { t: 0 }, items: {} });
    let S = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.items) return s; } catch (e) {} return blank(); })();
    let session = (() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; } })();
    const ui = { tab: (() => { try { return localStorage.getItem('wdfit_tab') || 'home'; } catch (e) { return 'home'; } })(), day: today() };

    const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Storage is full — export a backup from Body → Data.'); } };
    const save = () => { persist(); cloud && cloud.schedule(); };
    const P = () => S.profile || {};
    const setProfile = patch => { S.profile = { ...P(), ...patch, t: Date.now() }; save(); };
    const put = it => { it.t = Date.now(); S.items[it.id] = it; save(); return it; };
    const del = id => { const it = S.items[id]; if (!it) return; S.items[id] = { id, kind: it.kind, del: true, t: Date.now() }; save(); };
    const all = kind => Object.values(S.items).filter(i => !i.del && (!kind || i.kind === kind));
    const get = id => { const i = S.items[id]; return i && !i.del ? i : null; };

    // ── Units ──────────────────────────────────────────────────
    const imperial = () => P().units === 'imperial';
    const kgShow = kg => imperial() ? (kg * 2.20462).toFixed(1) : (+kg).toFixed(1);
    const wUnit = () => imperial() ? 'lb' : 'kg';
    const toKg = v => imperial() ? num(v) / 2.20462 : num(v);
    const heightShow = cm => { if (!cm) return '—'; if (!imperial()) return `${Math.round(cm)} cm`; const i = Math.round(cm / 2.54); return `${Math.floor(i / 12)}′${i % 12}″`; };

    // ── Derived numbers ────────────────────────────────────────
    const weights = () => all('weight').sort((a, b) => a.day < b.day ? -1 : 1);
    const latestKg = () => { const w = weights(); return w.length ? w[w.length - 1].kg : (P().kg || null); };
    const sleepOn = day => get('sleep-' + day);
    const waterOn = day => (get('water-' + day) || {}).glasses || 0;
    const stepsOn = day => (get('steps-' + day) || {}).steps || 0;
    const mealsOn = day => all('meal').filter(m => m.day === day).sort((a, b) => a.at - b.at);
    const workoutsOn = day => all('workout').filter(w => w.day === day).sort((a, b) => a.at - b.at);
    const sum = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);

    function targets() {
        const p = P(), kg = latestKg() || 75;
        let bmr = null;
        if (p.age && p.cm) bmr = 10 * kg + 6.25 * p.cm - 5 * p.age + (p.sex === 'f' ? -161 : p.sex === 'm' ? 5 : -78);
        const tdee = bmr ? bmr * (p.activity || 1.375) : 2200;
        const adj = { lose: -500, maintain: 0, gain: 300 }[p.goal || 'maintain'];
        return {
            kcal: p.kcal || Math.round((tdee + adj) / 10) * 10,
            protein: Math.round(p.protein || kg * 1.6),
            water: p.water || 8,
            steps: p.steps || 8000,
            sleep: p.sleep || 8,
            estimated: !bmr && !p.kcal
        };
    }
    const burned = w => { const a = ACT[w.activity] || { met: 5 }; return a.met * (INTENSITY[w.intensity] || INTENSITY[2]).met * (latestKg() || 75) * (w.minutes / 60); };
    function dayNutrition(day) {
        const m = mealsOn(day), t = targets();
        const eaten = sum(m, x => x.kcal), protein = sum(m, x => x.protein), out = sum(workoutsOn(day), burned);
        return { eaten, protein, out, budget: t.kcal + out, left: t.kcal + out - eaten, t };
    }

    function restOf(hours) {
        if (hours == null) return { label: 'Not logged', tone: 'muted', mult: 1 };
        if (hours >= 7) return { label: 'Well rested', tone: 'good', mult: 1.15 };
        if (hours >= 6) return { label: 'Rested', tone: 'ok', mult: 1 };
        if (hours >= 4.5) return { label: 'Tired', tone: 'warn', mult: 0.8 };
        return { label: 'Exhausted', tone: 'bad', mult: 0.8 };
    }

    // The heart of it: replay the log to get each track's XP and window.
    function computeStats(now = Date.now()) {
        const meals = all('meal').filter(m => m.protein >= 25).map(m => m.at).sort((a, b) => a - b);
        const out = {}, gains = {};
        Object.keys(TRACKS).forEach(track => {
            const list = all('workout').filter(w => w.track === track).sort((a, b) => a.at - b.at);
            let xp = 0, windowAt = -Infinity, windowFrom = null, lastEnd = null, boosted = false;
            const decayTo = t => {
                if (lastEnd == null) return;
                const idle = (t - lastEnd) / DAY - GRACE_DAYS;
                if (idle > 0) xp = Math.max(0, xp - idle * DECAY_PER_DAY);
            };
            list.forEach(w => {
                const sl = sleepOn(w.day), rest = restOf(sl ? sl.hours : null);
                const inWindow = w.at >= windowAt;
                decayTo(w.at);
                const gain = Math.round(w.minutes * (INTENSITY[w.intensity] || INTENSITY[2]).mult * 2 * (inWindow ? 1 : 0.35) * rest.mult);
                xp = Math.min(MAX_XP, xp + gain);
                gains[w.id] = { gain, inWindow, rest: rest.label };
                const end = w.at + w.minutes * 6e4;
                // Short sessions (a warm-up, a test) earn XP but don't use up the window.
                if (w.minutes < (track === 'focus' ? 5 : 15)) { lastEnd = Math.max(lastEnd ?? 0, end); return; }
                let rec = TRACKS[track].recovery * H * (sl && sl.hours < 6 ? 1.25 : 1);
                boosted = false;
                if (track !== 'focus' && meals.some(t => t >= end && t < end + rec / 2)) { rec /= 2; boosted = true; }
                windowFrom = end; windowAt = end + rec; lastEnd = end;
            });
            decayTo(now);
            xp = Math.round(xp);
            let level = 1; LEVELS.forEach((th, i) => { if (xp >= th) level = i + 1; });
            const lo = LEVELS[level - 1], hi = LEVELS[level] ?? MAX_XP;
            const idleDays = lastEnd == null ? null : (now - lastEnd) / DAY;
            out[track] = {
                xp, level, lo, hi,
                progress: level === 4 ? 1 : (xp - lo) / (hi - lo),
                overall: xp / LEVELS[3],
                open: now >= windowAt,
                windowAt, windowFrom, boosted,
                recoverPct: windowFrom == null || now >= windowAt ? 1 : (now - windowFrom) / (windowAt - windowFrom),
                idleDays, sessions: list.length,
                decaying: idleDays != null && idleDays > GRACE_DAYS && xp > 0,
                decayIn: idleDays != null ? (GRACE_DAYS - idleDays) * DAY : null
            };
        });
        return { tracks: out, gains };
    }

    function activeStreak() {
        const days = new Set(all('workout').map(w => w.day));
        let d = today(), n = 0;
        if (!days.has(d)) d = addDays(d, -1);
        while (days.has(d)) { n++; d = addDays(d, -1); }
        return n;
    }

    // On budget: within 10% (min 150 kcal) of the budget; when cutting, anywhere from 75% up to it.
    const onBudget = n => {
        if (!n.eaten) return false;
        const slack = Math.max(150, n.budget * 0.1);
        return P().goal === 'lose' ? n.eaten >= n.budget * 0.75 && n.left >= -slack : Math.abs(n.left) <= slack;
    };
    function challenges(day) {
        const t = targets(), n = dayNutrition(day), sl = sleepOn(day), stats = computeStats();
        const anyOpen = Object.entries(stats.tracks).filter(([, s]) => s.open).map(([k]) => TRACKS[k].name);
        const trained = workoutsOn(day).length > 0;
        return [
            { id: 'train', icon: '🏋️', name: 'Train today', done: trained, hint: trained ? `${workoutsOn(day).length} session${workoutsOn(day).length > 1 ? 's' : ''}` : anyOpen.length ? `${anyOpen.join(' & ')} window open` : 'Any workout counts' },
            { id: 'water', icon: '💧', name: `Drink ${t.water} glasses of water`, done: waterOn(day) >= t.water, hint: `${waterOn(day)} / ${t.water}` },
            { id: 'steps', icon: '👟', name: `Walk ${fmtInt(t.steps)} steps`, done: stepsOn(day) >= t.steps, hint: `${fmtInt(stepsOn(day))} / ${fmtInt(t.steps)}` },
            { id: 'protein', icon: '🥩', name: `Hit ${t.protein} g protein`, done: n.protein >= t.protein, hint: `${Math.round(n.protein)} / ${t.protein} g` },
            { id: 'kcal', icon: '🔥', name: 'Stay on your calorie budget', done: onBudget(n), hint: n.eaten ? `${fmtInt(n.eaten)} / ${fmtInt(n.budget)} kcal` : 'Log your meals' },
            { id: 'sleep', icon: '🌙', name: 'Sleep 7+ hours', done: !!sl && sl.hours >= 7, hint: sl ? `${sl.hours}h logged` : 'Log last night' }
        ];
    }
    const tasksOn = day => all('task').filter(t => t.repeat === 'daily' || (t.repeat === 'weekdays' && parseDay(day).getDay() % 6 !== 0) || (t.repeat === 'once' && t.day === day))
        .sort((a, b) => (a.made || 0) - (b.made || 0));

    // ── Rendering helpers ──────────────────────────────────────
    const segBar = (s, color) => `<div class="segs" style="--c:${color}" role="img" aria-label="Level ${s.level} of 4">${[0, 1, 2, 3].map(i => {
        const lo = LEVELS[i], hi = LEVELS[i + 1] ?? LEVELS[3] + 1;
        const f = i === 3 ? (s.xp >= LEVELS[3] ? 1 : 0) : clamp((s.xp - lo) / (hi - lo), 0, 1);
        return `<span><i style="width:${(f * 100).toFixed(1)}%"></i></span>`;
    }).join('')}</div>`;
    const ring = (pct, color, label, sub, size = 132) => {
        const r = 52, c = 2 * Math.PI * r, p = clamp(pct, 0, 1);
        return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r}" class="ring-bg"/><circle cx="60" cy="60" r="${r}" class="ring-fg" style="stroke:${color};stroke-dasharray:${c};stroke-dashoffset:${c * (1 - p)}"/></svg><div class="ring-txt"><b>${label}</b><small>${sub}</small></div></div>`;
    };
    const bar = (pct, color) => `<div class="bar" style="--c:${color}"><i style="width:${(clamp(pct, 0, 1) * 100).toFixed(1)}%"></i></div>`;
    const empty = (icon, text) => `<div class="empty"><span>${icon}</span><p>${text}</p></div>`;
    const dayNav = () => `<div class="daynav"><button data-act="day" data-n="-1" aria-label="Previous day">‹</button><b>${esc(dayLabel(ui.day))}</b><button data-act="day" data-n="1" aria-label="Next day" ${ui.day >= today() ? 'disabled' : ''}>›</button></div>`;

    function windowLine(s, track) {
        if (s.sessions === 0) return `<div class="win open"><span class="dot"></span>WORKOUT WINDOW OPEN<em>First ${TRACKS[track].name.toLowerCase()} session</em></div>`;
        if (s.open) return `<div class="win open"><span class="dot"></span>WORKOUT WINDOW OPEN<em>Full XP</em></div>`;
        return `<div class="win rec"><div class="win-top"><span>RECOVERING</span><em>opens in ${dur(s.windowAt - Date.now())}${s.boosted ? ' · 🥩 boosted' : ''}</em></div>${bar(s.recoverPct, 'var(--muted)')}</div>`;
    }

    function statCard(track, s) {
        const T = TRACKS[track];
        const warn = s.decaying ? `<p class="warn">⚠ Losing progress — train to stop the drop</p>`
            : (s.decayIn != null && s.decayIn < 2 * DAY && s.xp > 0) ? `<p class="warn soft">Train within ${dur(s.decayIn)} to keep your level</p>` : '';
        return `<article class="stat" style="--c:${T.color}">
            <header><span class="stat-ic">${T.icon}</span><div><h3>${T.name}</h3><small>${T.sub}</small></div>
            <div class="lvl"><b>${s.level}</b><small>/4</small></div></header>
            ${segBar(s, T.color)}
            <div class="xp"><span>${s.level === 4 ? 'MAX LEVEL' : `${fmtInt(s.hi - s.xp)} XP to level ${s.level + 1}`}</span><span>${fmtInt(s.xp)} XP</span></div>
            ${windowLine(s, track)}${warn}
        </article>`;
    }

    // ── Screens ────────────────────────────────────────────────
    function viewHome() {
        const st = computeStats(), t = today(), n = dayNutrition(t), ch = challenges(t), p = P();
        const sl = sleepOn(t), rest = restOf(sl ? sl.hours : null);
        const h = new Date().getHours();
        const hello = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
        const name = p.name || (cloud.profile && cloud.profile.display_name) || '';
        const done = ch.filter(c => c.done).length;
        const streak = activeStreak();
        return `
        <section class="hero">
            <p class="eyebrow">${esc(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}</p>
            <h1>${esc(hello)}${name ? ',<br>' + esc(name.split(' ')[0]) : ''}</h1>
            <div class="chips"><span class="chip">🔥 ${streak}-day streak</span><span class="chip">✅ ${done}/${ch.length} challenges</span></div>
        </section>
        ${session ? `<button class="live-banner" data-act="tab" data-tab="train"><span class="dot"></span>Workout in progress · <b data-live>${dur(Date.now() - session.start)}</b><em>Open ›</em></button>` : ''}
        <h2 class="sec">Stats</h2>
        <div class="stats">${Object.keys(TRACKS).map(k => statCard(k, st.tracks[k])).join('')}</div>
        <div class="grid2">
            <article class="card tap" data-act="tab" data-tab="food">
                <h3 class="card-h">Calorie balance</h3>
                ${ring(n.eaten / Math.max(1, n.budget), n.left < 0 ? 'var(--red)' : 'var(--gold)', fmtInt(Math.abs(n.left)), n.left < 0 ? 'kcal over' : 'kcal left', 112)}
                <div class="mini"><span>Protein</span><b>${Math.round(n.protein)}/${n.t.protein} g</b></div>${bar(n.protein / n.t.protein, 'var(--strength)')}
            </article>
            <article class="card tap" data-act="sleep">
                <h3 class="card-h">Rest</h3>
                <div class="rest ${rest.tone}"><span>🌙</span><b>${sl ? sl.hours + 'h' : '—'}</b><small>${rest.label}</small></div>
                <p class="note">${sl ? (rest.mult > 1 ? '+15% XP today' : rest.mult < 1 ? '−20% XP, slower recovery' : 'Normal recovery') : 'Tap to log last night'}</p>
                <div class="mini"><span>Water</span><b>${waterOn(t)}/${n.t.water}</b></div>${bar(waterOn(t) / n.t.water, 'var(--focus)')}
            </article>
        </div>
        <div class="actions">
            <button class="btn primary" data-act="tab" data-tab="train">▶ Start workout</button>
            <button class="btn" data-act="meal">🍽 Log meal</button>
            <button class="btn" data-act="weight">⚖️ Weigh in</button>
            <button class="btn" data-act="water">💧 +1 water</button>
        </div>
        <h2 class="sec">Today's challenges <small>${done}/${ch.length}</small></h2>
        <div class="list">${ch.map(c => `<div class="row ${c.done ? 'done' : ''}"><span class="row-ic">${c.done ? '✔' : c.icon}</span><div><b>${esc(c.name)}</b><small>${esc(c.hint)}</small></div></div>`).join('')}</div>
        ${!p.setup ? `<button class="card tip" data-act="profile"><b>Set up your body stats</b><small>Age, height and goal give you a real calorie and protein target.</small></button>` : ''}`;
    }

    function viewTrain() {
        const st = computeStats();
        const live = session ? (() => {
            const r = ROUTINES.find(x => x.id === session.routine), a = ACT[session.activity] || ACT.weights;
            return `<section class="live">
                <p class="eyebrow">${a.icon} ${esc(r ? r.name : a.name)} · ${TRACKS[a.track].name}</p>
                <div class="timer" data-live>${clock(Date.now() - session.start)}</div>
                ${r ? `<div class="list steps">${r.steps.map((s, i) => `<label class="row check ${session.checked && session.checked[i] ? 'done' : ''}"><input type="checkbox" data-act="step" data-i="${i}" ${session.checked && session.checked[i] ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('')}</div>` : ''}
                <div class="seg-pick" role="radiogroup" aria-label="Intensity">${[1, 2, 3].map(i => `<button data-act="sint" data-i="${i}" aria-pressed="${(session.intensity || 2) === i}">${INTENSITY[i].name}</button>`).join('')}</div>
                <div class="actions"><button class="btn primary" data-act="finish">✔ Finish & save</button><button class="btn ghost" data-act="cancel">Discard</button></div>
            </section>`;
        })() : '';
        const recent = all('workout').sort((a, b) => b.at - a.at).slice(0, 25);
        return `
        ${live}
        <h2 class="sec">Workout windows</h2>
        <div class="wins">${Object.keys(TRACKS).map(k => { const s = st.tracks[k]; return `<div class="wcard" style="--c:${TRACKS[k].color}"><small>${TRACKS[k].name} · L${s.level}</small><b>${s.open ? 'OPEN' : dur(s.windowAt - Date.now())}</b>${bar(s.recoverPct, TRACKS[k].color)}</div>`; }).join('')}</div>
        <p class="note">Train while a window is open for full XP. Sessions of 15+ min (5+ for Focus) start recovery; a 25 g+ protein meal afterwards halves the wait.</p>
        ${weekChart()}
        ${session ? '' : `<h2 class="sec">Start a routine</h2>
        <div class="routines">${ROUTINES.map(r => { const a = ACT[r.act]; return `<button class="routine" style="--c:${TRACKS[a.track].color}" data-act="start" data-r="${r.id}"><span>${a.icon}</span><b>${esc(r.name)}</b><small>${r.min} min · ${TRACKS[a.track].name}${st.tracks[a.track].open ? ' · <em>window open</em>' : ''}</small></button>`; }).join('')}
        <button class="routine free" data-act="start" data-r=""><span>⏱</span><b>Free workout</b><small>Pick the activity at the end</small></button></div>
        <button class="btn wide" data-act="logworkout">＋ Log a past workout</button>`}
        <h2 class="sec">History</h2>
        ${recent.length ? `<div class="list">${recent.map(w => { const a = ACT[w.activity] || { name: w.activity, icon: '🏋️' }, g = st.gains[w.id] || {}; return `<div class="row"><span class="row-ic" style="--c:${TRACKS[w.track].color}">${a.icon}</span><div><b>${esc(a.name)}</b><small>${esc(dayLabel(w.day))} · ${w.minutes} min · ${INTENSITY[w.intensity].name}${w.notes ? ' · ' + esc(w.notes) : ''}</small></div><div class="row-end"><b class="xpg ${g.inWindow ? '' : 'low'}">+${g.gain || 0} XP</b><small>${g.inWindow ? 'in window' : 'recovering'}</small></div><button class="x" data-act="del" data-id="${esc(w.id)}" aria-label="Delete">×</button></div>`; }).join('')}</div>` : empty('🏁', 'No workouts yet. Start a routine above — your first session always lands in an open window.')}`;
    }
    const clock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' : ''}${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };

    function weekChart() {
        const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
        const data = days.map(d => { const ws = workoutsOn(d); return Object.fromEntries(Object.keys(TRACKS).map(k => [k, sum(ws.filter(w => w.track === k), w => w.minutes)])); });
        const max = Math.max(30, ...data.map(d => d.strength + d.cardio + d.focus));
        const total = sum(data, d => d.strength + d.cardio + d.focus);
        return `<h2 class="sec">Last 7 days <small>${fmtInt(total)} min</small></h2><div class="card chart"><div class="bars">${days.map((d, i) => {
            const x = data[i];
            return `<div class="col" title="${esc(dayLabel(d))}: ${x.strength + x.cardio + x.focus} min"><div class="stack">${['focus', 'cardio', 'strength'].map(k => x[k] ? `<i style="height:${(x[k] / max * 100).toFixed(1)}%;background:${TRACKS[k].color}"></i>` : '').join('')}</div><small>${parseDay(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</small></div>`;
        }).join('')}</div><div class="legend">${Object.keys(TRACKS).map(k => `<span><i style="background:${TRACKS[k].color}"></i>${TRACKS[k].name}</span>`).join('')}</div></div>`;
    }

    function viewFood() {
        const n = dayNutrition(ui.day), meals = mealsOn(ui.day), w = waterOn(ui.day);
        return `
        ${dayNav()}
        <section class="card food-top">
            ${ring(n.eaten / Math.max(1, n.budget), n.left < 0 ? 'var(--red)' : 'var(--gold)', fmtInt(Math.abs(n.left)), n.left < 0 ? 'kcal over' : 'kcal left')}
            <div class="food-nums">
                <div><small>Eaten</small><b>${fmtInt(n.eaten)}</b></div>
                <div><small>Budget</small><b>${fmtInt(n.t.kcal)}</b></div>
                <div><small>Exercise</small><b>+${fmtInt(n.out)}</b></div>
                <div class="full"><div class="mini"><span>Protein</span><b>${Math.round(n.protein)} / ${n.t.protein} g</b></div>${bar(n.protein / n.t.protein, 'var(--strength)')}</div>
            </div>
            ${n.t.estimated ? `<button class="link" data-act="profile">Budget is a guess — set your body stats for a real one ›</button>` : ''}
        </section>
        <h2 class="sec">Water <small>${w}/${n.t.water} glasses</small></h2>
        <div class="glasses">${Array.from({ length: Math.max(n.t.water, w) }, (_, i) => `<button data-act="setwater" data-n="${i < w ? i : i + 1}" class="${i < w ? 'full' : ''}" aria-label="${i + 1} glasses">💧</button>`).join('')}</div>
        ${SLOTS.map(([id, label, icon]) => { const ms = meals.filter(m => m.slot === id); return `
            <h2 class="sec">${icon} ${label} <small>${ms.length ? fmtInt(sum(ms, m => m.kcal)) + ' kcal' : ''}</small><button class="sec-add" data-act="meal" data-slot="${id}" aria-label="Add to ${label}">＋</button></h2>
            ${ms.length ? `<div class="list">${ms.map(m => `<div class="row"><div><b>${esc(m.name)}</b><small>${fmtInt(m.kcal)} kcal · ${Math.round(m.protein || 0)} g protein</small></div><button class="x" data-act="del" data-id="${esc(m.id)}" aria-label="Delete">×</button></div>`).join('')}</div>` : ''}`; }).join('')}`;
    }

    function viewTasks() {
        const ch = challenges(ui.day), tasks = tasksOn(ui.day), steps = stepsOn(ui.day), t = targets();
        return `
        ${dayNav()}
        <h2 class="sec">Daily challenges <small>${ch.filter(c => c.done).length}/${ch.length}</small></h2>
        <div class="list">${ch.map(c => `<div class="row ${c.done ? 'done' : ''}"><span class="row-ic">${c.done ? '✔' : c.icon}</span><div><b>${esc(c.name)}</b><small>${esc(c.hint)}</small></div></div>`).join('')}</div>
        <h2 class="sec">Steps</h2>
        <div class="card steps-card">
            <div class="mini"><span>👟 ${fmtInt(steps)}</span><b>goal ${fmtInt(t.steps)}</b></div>${bar(steps / t.steps, 'var(--cardio)')}
            <form class="inline" data-form="steps"><input name="steps" type="number" inputmode="numeric" min="0" max="200000" placeholder="Steps from your phone/watch" aria-label="Steps"><button class="btn">Set</button></form>
            <div class="quick">${[1000, 2500, 5000].map(n => `<button data-act="addsteps" data-n="${n}">+${fmtInt(n)}</button>`).join('')}</div>
        </div>
        <h2 class="sec">My tasks <small>${tasks.filter(x => x.done && x.done[ui.day]).length}/${tasks.length}</small></h2>
        ${tasks.length ? `<div class="list">${tasks.map(x => { const d = !!(x.done && x.done[ui.day]); return `<div class="row ${d ? 'done' : ''}"><label class="check-wrap"><input type="checkbox" data-act="toggletask" data-id="${esc(x.id)}" ${d ? 'checked' : ''}><span class="box"></span></label><div><b>${esc(x.title)}</b><small>${{ daily: 'Every day', weekdays: 'Weekdays', once: 'Just ' + dayLabel(x.day).toLowerCase() }[x.repeat]}</small></div><button class="x" data-act="del" data-id="${esc(x.id)}" aria-label="Delete">×</button></div>`; }).join('')}</div>` : empty('📝', 'Add the habits that move you forward — meal prep, stretching, packing your gym bag.')}
        <form class="card add-task" data-form="task">
            <input name="title" maxlength="80" placeholder="Add a task…" aria-label="Task" required>
            <select name="repeat" aria-label="Repeat"><option value="once">Once</option><option value="daily">Every day</option><option value="weekdays">Weekdays</option></select>
            <button class="btn primary">Add</button>
        </form>
        <div class="quick ideas">${TASK_IDEAS.filter(i => !all('task').some(x => x.title === i)).map(i => `<button data-act="idea" data-t="${esc(i)}">＋ ${esc(i)}</button>`).join('')}</div>`;
    }

    function viewBody() {
        const ws = weights(), kg = latestKg(), p = P(), t = targets();
        const bmi = kg && p.cm ? kg / Math.pow(p.cm / 100, 2) : null;
        const bmiCat = bmi ? (bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy' : bmi < 30 ? 'Overweight' : 'Obese') : '';
        const change = days => { if (ws.length < 2) return null; const cut = addDays(today(), -days); const base = ws.filter(w => w.day <= cut).pop() || ws[0]; return ws[ws.length - 1].kg - base.kg; };
        const ch7 = change(7), ch30 = change(30);
        const fmtCh = v => v == null ? '—' : `${v > 0 ? '+' : ''}${kgShow(v)} ${wUnit()}`;
        const lastFat = [...ws].reverse().find(w => w.fat);
        const nights = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map(d => ({ d, s: sleepOn(d) }));
        const logged = nights.filter(x => x.s);
        const avg = logged.length ? sum(logged, x => x.s.hours) / logged.length : null;
        const debt = sum(logged, x => Math.max(0, t.sleep - x.s.hours));
        const syncLine = cloud.user ? `Saved to ${esc(cloud.user.email)}` : 'Saved on this device only';
        return `
        <h2 class="sec">Body composition</h2>
        <section class="card">
            <div class="kpis">
                <div><small>Weight</small><b>${kg ? kgShow(kg) : '—'}<em>${wUnit()}</em></b></div>
                <div><small>7 days</small><b class="sm">${fmtCh(ch7)}</b></div>
                <div><small>30 days</small><b class="sm">${fmtCh(ch30)}</b></div>
            </div>
            ${weightChart(ws)}
            <div class="kpis">
                <div><small>BMI</small><b class="sm">${bmi ? bmi.toFixed(1) : '—'}</b><em class="cat">${bmiCat}</em></div>
                <div><small>Body fat</small><b class="sm">${lastFat ? lastFat.fat + '%' : '—'}</b></div>
                <div><small>Lean mass</small><b class="sm">${lastFat && kg ? kgShow(kg * (1 - lastFat.fat / 100)) + ' ' + wUnit() : '—'}</b></div>
            </div>
            <button class="btn wide primary" data-act="weight">⚖️ Log weight</button>
        </section>
        <h2 class="sec">Sleep <small>${avg ? avg.toFixed(1) + 'h avg' : ''}</small></h2>
        <section class="card">
            <div class="bars sleep">${nights.map(x => `<div class="col" title="${esc(dayLabel(x.d))}: ${x.s ? x.s.hours + 'h' : 'not logged'}"><div class="stack"><i style="height:${x.s ? clamp(x.s.hours / 10, 0, 1) * 100 : 0}%;background:${x.s && x.s.hours >= 7 ? 'var(--focus)' : 'var(--purple)'}"></i></div><small>${parseDay(x.d).toLocaleDateString(undefined, { weekday: 'narrow' })}</small></div>`).join('')}</div>
            <p class="note">${logged.length ? `Sleep debt this week: <b>${debt.toFixed(1)}h</b>. 7h+ nights give +15% XP the next day.` : 'Log your sleep each morning — rest changes how fast you recover.'}</p>
            <button class="btn wide" data-act="sleep">🌙 Log sleep</button>
        </section>
        <h2 class="sec">Profile & goals</h2>
        <button class="card row-btn" data-act="profile"><div><b>${esc(p.name || 'Your profile')}</b><small>${p.setup ? `${p.age || '?'} yrs · ${heightShow(p.cm)} · goal: ${{ lose: 'lose fat', maintain: 'maintain', gain: 'build muscle' }[p.goal || 'maintain']} · ${fmtInt(t.kcal)} kcal / ${t.protein} g protein` : 'Add your age, height and goal'}</small></div><span>›</span></button>
        <h2 class="sec">Account & data</h2>
        <button class="card row-btn" data-act="account"><div><b>${cloud.user ? '☁️ WebDesks account' : '👤 Sign in to save progress'}</b><small>${syncLine}</small></div><span>›</span></button>
        <div class="actions"><button class="btn" data-act="export">⬇ Export backup</button><label class="btn">⬆ Import<input type="file" accept="application/json,.json" data-act="import" hidden></label></div>
        <p class="fine">WebDesks Fitness is an independent fitness tracker, not affiliated with any game publisher. Calorie and recovery numbers are estimates, not medical advice.</p>`;
    }

    function weightChart(ws) {
        const pts = ws.filter(w => w.day >= addDays(today(), -90));
        if (pts.length < 2) return `<div class="chart-empty">${pts.length ? 'Log one more weigh-in to see your trend' : 'Your weight trend shows up here'}</div>`;
        const W = 320, Hh = 110, xs = pts.map(w => parseDay(w.day).getTime()), ys = pts.map(w => w.kg);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - 0.5, y1 = Math.max(...ys) + 0.5;
        const X = x => 8 + (x - x0) / Math.max(1, x1 - x0) * (W - 16), Y = y => 8 + (1 - (y - y0) / (y1 - y0)) * (Hh - 16);
        const line = pts.map((w, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(w.kg).toFixed(1)}`).join('');
        return `<svg class="wchart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Weight trend, ${pts.length} weigh-ins"><defs><linearGradient id="wg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--pink)" stop-opacity=".45"/><stop offset="1" stop-color="var(--pink)" stop-opacity="0"/></linearGradient></defs><path d="${line}L${X(x1).toFixed(1)},${Hh}L${X(x0).toFixed(1)},${Hh}Z" fill="url(#wg)"/><path d="${line}" fill="none" stroke="var(--pink)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((w, i) => `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(w.kg).toFixed(1)}" r="3" fill="var(--gold)"><title>${esc(dayLabel(w.day))}: ${kgShow(w.kg)} ${wUnit()}</title></circle>`).join('')}</svg>`;
    }

    // ── Sheets (forms) ─────────────────────────────────────────
    function openSheet(title, body, onSubmit) {
        const el = $('#sheet');
        el.innerHTML = `<div class="sheet-bg" data-act="close"></div><form class="sheet-card" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate><div class="grab"></div><header><h2>${esc(title)}</h2><button type="button" class="x" data-act="close" aria-label="Close">×</button></header><div class="sheet-body">${body}</div></form>`;
        el.hidden = false;
        requestAnimationFrame(() => el.classList.add('open'));
        const form = el.querySelector('form');
        form.onsubmit = async e => {
            e.preventDefault();
            const btn = e.submitter;
            const fd = Object.fromEntries(new FormData(form).entries());
            if (btn && btn.name) fd[btn.name] = btn.value;
            try { if ((await onSubmit(fd, form, btn)) !== false) closeSheet(); }
            catch (err) { const m = form.querySelector('.form-msg'); if (m) { m.textContent = err.message; m.hidden = false; } }
        };
        const first = form.querySelector('[autofocus]') || null;
        if (first && matchMedia('(pointer:fine)').matches) setTimeout(() => first.focus(), 60);
        return form;
    }
    function closeSheet() { const el = $('#sheet'); el.classList.remove('open'); setTimeout(() => { el.hidden = true; el.innerHTML = ''; }, 220); }
    const field = (label, input) => `<label class="field"><span>${label}</span>${input}</label>`;
    const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

    function sheetMeal(slot) {
        const h = new Date().getHours();
        slot = slot || (h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack');
        const recent = []; const seen = new Set(FOODS.map(f => f[0]));
        all('meal').sort((a, b) => b.at - a.at).forEach(m => { if (!seen.has(m.name) && recent.length < 8) { seen.add(m.name); recent.push([m.name, m.kcal, m.protein || 0]); } });
        const chip = f => `<button type="button" class="food" data-food='${esc(JSON.stringify(f))}'><b>${esc(f[0])}</b><small>${f[1]} kcal · ${f[2]}g</small></button>`;
        const form = openSheet('Log food', `
            <div class="seg-pick" role="radiogroup">${SLOTS.map(([id, l, ic]) => `<label><input type="radio" name="slot" value="${id}" ${id === slot ? 'checked' : ''}><span>${ic} ${l}</span></label>`).join('')}</div>
            ${recent.length ? `<p class="lbl">Recent</p><div class="foods">${recent.map(chip).join('')}</div>` : ''}
            <p class="lbl">Quick add — tap to log</p><div class="foods">${FOODS.map(chip).join('')}</div>
            <p class="lbl">Or enter it yourself</p>
            ${field('Food', '<input name="name" maxlength="60" placeholder="e.g. Chicken wrap">')}
            <div class="two">${field('Calories', '<input name="kcal" type="number" inputmode="numeric" min="0" max="5000" placeholder="kcal">')}${field('Protein (g)', '<input name="protein" type="number" inputmode="decimal" min="0" max="300" placeholder="g">')}</div>
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">Add food</button>`, fd => {
            if (!fd.name || !fd.kcal) throw new Error('Add a name and calories, or tap a quick-add food.');
            addMeal(fd.slot, fd.name.trim(), num(fd.kcal), num(fd.protein));
        });
        form.addEventListener('click', e => {
            const b = e.target.closest('[data-food]');
            if (!b) return;
            const f = JSON.parse(b.dataset.food);
            addMeal(form.querySelector('[name=slot]:checked').value, f[0], f[1], f[2]);
            b.classList.add('added'); setTimeout(() => b.classList.remove('added'), 600);
        });
    }
    function addMeal(slot, name, kcal, protein) {
        const day = ui.tab === 'food' ? ui.day : today();
        const at = day === today() ? Date.now() : parseDay(day).getTime() + 12 * H;
        put({ id: uid(), kind: 'meal', day, at, slot, name: name.slice(0, 60), kcal: clamp(Math.round(kcal), 0, 5000), protein: clamp(Math.round(protein * 10) / 10, 0, 300) });
        toast(`+ ${name} · ${Math.round(kcal)} kcal${protein >= 25 ? ' · 🥩 recovery boost' : ''}`);
        render();
    }

    function sheetWorkout(prefill) {
        const pf = prefill || {};
        const opts = Object.keys(TRACKS).map(k => `<optgroup label="${TRACKS[k].name}">${ACTIVITIES.filter(a => a.track === k).map(a => `<option value="${a.id}" ${a.id === (pf.activity || 'weights') ? 'selected' : ''}>${a.icon} ${esc(a.name)}</option>`).join('')}</optgroup>`).join('');
        openSheet(pf.finish ? 'Save workout' : 'Log a workout', `
            ${field('Activity', `<select name="activity">${opts}</select>`)}
            <div class="two">${field('Minutes', `<input name="minutes" type="number" inputmode="numeric" min="1" max="600" value="${pf.minutes || 30}" required>`)}${field('Intensity', `<select name="intensity">${[1, 2, 3].map(i => `<option value="${i}" ${(pf.intensity || 2) === i ? 'selected' : ''}>${INTENSITY[i].name}</option>`).join('')}</select>`)}</div>
            ${pf.finish ? '' : field('When', `<input name="when" type="datetime-local" value="${nowLocal()}" max="${nowLocal()}">`)}
            ${field('Notes', `<input name="notes" maxlength="120" placeholder="e.g. Bench 4×8 @ 60 kg" value="${esc(pf.notes || '')}">`)}
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">Save workout</button>`, fd => {
            const minutes = clamp(Math.round(num(fd.minutes)), 1, 600);
            const at = pf.finish ? pf.start : (fd.when ? new Date(fd.when).getTime() : Date.now() - minutes * 6e4);
            if (!Number.isFinite(at) || at > Date.now() + 6e4) throw new Error('Pick a time that isn\'t in the future.');
            const a = ACT[fd.activity] || ACT.weights;
            const before = computeStats().tracks[a.track];
            const w = put({ id: uid(), kind: 'workout', at, day: dayKey(at), activity: a.id, track: a.track, minutes, intensity: clamp(+fd.intensity || 2, 1, 3), notes: (fd.notes || '').trim().slice(0, 120) });
            if (pf.finish) { session = null; saveSession(); }
            const after = computeStats();
            const g = after.gains[w.id];
            if (after.tracks[a.track].level > before.level) levelUp(a.track, after.tracks[a.track].level);
            else toast(`${TRACKS[a.track].name} +${g.gain} XP${g.inWindow ? '' : ' (recovering — 35%)'}`);
            render();
        });
    }

    function levelUp(track, level) {
        const el = $('#levelup');
        el.innerHTML = `<div class="lu" style="--c:${TRACKS[track].color}"><small>LEVEL UP</small><b>${TRACKS[track].name.toUpperCase()}</b><span>${level}/4</span></div>`;
        el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
        if (navigator.vibrate) navigator.vibrate([30, 40, 60]);
        setTimeout(() => { el.hidden = true; }, 2600);
    }

    function sheetWeight() {
        const last = weights().pop();
        openSheet('Weigh in', `
            <div class="two">${field(`Weight (${wUnit()})`, `<input name="w" type="number" inputmode="decimal" step="0.1" min="20" max="700" value="${last ? kgShow(last.kg) : ''}" required autofocus>`)}${field('Body fat % (optional)', `<input name="fat" type="number" inputmode="decimal" step="0.1" min="2" max="70" value="${last && last.fat ? last.fat : ''}">`)}</div>
            ${field('Day', `<input name="day" type="date" value="${today()}" max="${today()}">`)}
            <p class="note">Weigh at the same time each day — first thing in the morning is most consistent.</p>
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">Save</button>`, fd => {
            const kg = toKg(fd.w);
            if (!(kg >= 20 && kg <= 320)) throw new Error('Enter a weight between 20 and 320 kg (45–700 lb).');
            const day = fd.day || today(), fat = num(fd.fat, 0);
            put({ id: 'weight-' + day, kind: 'weight', day, kg: Math.round(kg * 100) / 100, fat: fat >= 2 && fat <= 70 ? Math.round(fat * 10) / 10 : undefined });
            toast(`Logged ${kgShow(kg)} ${wUnit()}`);
            render();
        });
    }

    function sheetSleep() {
        const s = sleepOn(today());
        openSheet('Log sleep', `
            <p class="note">Enter the hours, or when you went to bed and woke up.</p>
            ${field('Hours slept', `<input name="hours" type="number" inputmode="decimal" step="0.25" min="0" max="16" value="${s ? s.hours : ''}" placeholder="e.g. 7.5" autofocus>`)}
            <div class="two">${field('Went to bed', `<input name="bed" type="time" value="${s && s.bed ? s.bed : ''}">`)}${field('Woke up', `<input name="wake" type="time" value="${s && s.wake ? s.wake : ''}">`)}</div>
            ${field('Night of', `<select name="day"><option value="${today()}">Last night</option><option value="${addDays(today(), -1)}">The night before</option></select>`)}
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">Save</button>`, fd => {
            let hours = num(fd.hours, NaN);
            if (fd.bed && fd.wake) {
                const [bh, bm] = fd.bed.split(':').map(Number), [wh, wm] = fd.wake.split(':').map(Number);
                let m = (wh * 60 + wm) - (bh * 60 + bm); if (m <= 0) m += 1440;
                hours = Math.round(m / 15) / 4;
            }
            if (!(hours >= 0 && hours <= 16)) throw new Error('Enter hours slept, or bed and wake times.');
            put({ id: 'sleep-' + fd.day, kind: 'sleep', day: fd.day, hours, bed: fd.bed || undefined, wake: fd.wake || undefined });
            toast(`${hours}h · ${restOf(hours).label}`);
            render();
        });
    }

    function sheetProfile(first) {
        const p = P(), imp = imperial();
        const inches = p.cm ? Math.round(p.cm / 2.54) : '';
        const form = openSheet(first ? 'Welcome to Fitness' : 'Profile & goals', `
            ${first ? '<p class="note">A few details give you a real calorie budget and protein target. Everything is optional, and you can change it later.</p>' : ''}
            ${field('Name', `<input name="name" maxlength="40" value="${esc(p.name || (cloud.profile && cloud.profile.display_name) || '')}" placeholder="What should we call you?">`)}
            <div class="seg-pick"><label><input type="radio" name="units" value="metric" ${!imp ? 'checked' : ''}><span>kg · cm</span></label><label><input type="radio" name="units" value="imperial" ${imp ? 'checked' : ''}><span>lb · ft</span></label></div>
            <div class="two">${field('Age', `<input name="age" type="number" inputmode="numeric" min="13" max="100" value="${p.age || ''}">`)}${field('Sex (for the formula)', `<select name="sex"><option value="x">Prefer not to say</option><option value="f" ${p.sex === 'f' ? 'selected' : ''}>Female</option><option value="m" ${p.sex === 'm' ? 'selected' : ''}>Male</option></select>`)}</div>
            <div class="two metric-only" ${imp ? 'hidden' : ''}>${field('Height (cm)', `<input name="cm" type="number" inputmode="numeric" min="100" max="250" value="${p.cm ? Math.round(p.cm) : ''}">`)}${field('Weight (kg)', `<input name="kg" type="number" inputmode="decimal" step="0.1" value="${latestKg() ? (+latestKg()).toFixed(1) : ''}">`)}</div>
            <div class="three imperial-only" ${imp ? '' : 'hidden'}>${field('Height ft', `<input name="ft" type="number" min="3" max="8" value="${inches ? Math.floor(inches / 12) : ''}">`)}${field('in', `<input name="in" type="number" min="0" max="11" value="${inches ? inches % 12 : ''}">`)}${field('Weight (lb)', `<input name="lb" type="number" inputmode="decimal" step="0.1" value="${latestKg() ? (latestKg() * 2.20462).toFixed(1) : ''}">`)}</div>
            ${field('Day to day', `<select name="activity">${ACTIVITY_LEVELS.map(([v, l]) => `<option value="${v}" ${(p.activity || 1.375) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
            <div class="seg-pick">${[['lose', 'Lose fat'], ['maintain', 'Maintain'], ['gain', 'Build muscle']].map(([v, l]) => `<label><input type="radio" name="goal" value="${v}" ${(p.goal || 'maintain') === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
            <details ${first ? '' : 'open'}><summary>Daily targets (leave blank for automatic)</summary>
            <div class="two">${field('Calories', `<input name="kcalT" type="number" min="800" max="6000" value="${p.kcal || ''}" placeholder="auto">`)}${field('Protein g', `<input name="proteinT" type="number" min="20" max="400" value="${p.protein || ''}" placeholder="auto">`)}</div>
            <div class="three">${field('Water', `<input name="waterT" type="number" min="1" max="20" value="${p.water || ''}" placeholder="8">`)}${field('Steps', `<input name="stepsT" type="number" min="500" max="50000" step="500" value="${p.steps || ''}" placeholder="8000">`)}${field('Sleep h', `<input name="sleepT" type="number" min="4" max="12" step="0.5" value="${p.sleep || ''}" placeholder="8">`)}</div></details>
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">Save</button>
            ${first ? '<button type="button" class="btn ghost wide" data-act="close">Skip for now</button>' : ''}`, fd => {
            const units = fd.units;
            const cm = units === 'imperial' ? (num(fd.ft) * 12 + num(fd.in)) * 2.54 : num(fd.cm);
            const kg = units === 'imperial' ? num(fd.lb) / 2.20462 : num(fd.kg);
            const opt = (v, a, b) => { const n = num(v, 0); return n >= a && n <= b ? n : undefined; };
            setProfile({
                setup: true, units, name: (fd.name || '').trim().slice(0, 40), sex: fd.sex, age: opt(fd.age, 13, 100),
                cm: cm >= 100 && cm <= 250 ? Math.round(cm) : undefined, activity: num(fd.activity, 1.375), goal: fd.goal,
                kcal: opt(fd.kcalT, 800, 6000), protein: opt(fd.proteinT, 20, 400), water: opt(fd.waterT, 1, 20), steps: opt(fd.stepsT, 500, 50000), sleep: opt(fd.sleepT, 4, 12)
            });
            if (kg >= 20 && kg <= 320 && Math.abs(kg - (latestKg() || 0)) > 0.05) put({ id: 'weight-' + today(), kind: 'weight', day: today(), kg: Math.round(kg * 100) / 100 });
            toast(`Budget: ${fmtInt(targets().kcal)} kcal · ${targets().protein} g protein`);
            render();
        });
        form.addEventListener('change', e => {
            if (e.target.name !== 'units') return;
            const imp2 = e.target.value === 'imperial';
            form.querySelector('.metric-only').hidden = imp2; form.querySelector('.imperial-only').hidden = !imp2;
        });
        if (first) form.querySelector('[data-act=close]').addEventListener('click', () => setProfile({ setup: true }));
    }

    function sheetAccount(mode) {
        if (!cloud.enabled) return openSheet('Account', '<p class="note">Accounts are switched off on this copy of WebDesks Fitness. Your log is saved in this browser.</p>', () => {});
        if (cloud.user) {
            const st = { syncing: 'Saving…', synced: `Saved ${cloud.lastSync ? 'at ' + timeLabel(cloud.lastSync) : ''}`, offline: 'Offline — will save when you reconnect', error: 'Couldn\'t save just now — will retry', setup: 'Cloud save isn\'t switched on for Fitness yet (database table missing). Your log is safe on this device.', idle: 'Ready' }[cloud.status] || '';
            const pr = cloud.profile || {};
            return openSheet('Your account', `
                <div class="acct"><span class="avatar big">${esc(pr.avatar_emoji || '💪')}</span><div><b>${esc(pr.display_name || P().name || 'WebDesks member')}</b><small>${esc(cloud.user.email || '')}</small></div></div>
                <p class="sync ${cloud.status}">☁️ ${esc(st)}</p>
                <p class="note">Your workouts, meals, tasks, sleep and weight are saved to your WebDesks account and follow you to any device.</p>
                <a class="btn wide" href="${esc(CFG.mainSite || 'https://webdesks.app')}/tools/daily-planner" target="_blank" rel="noopener">Open WebDesks ↗</a>
                <button type="button" class="btn wide" data-act="syncnow">↻ Sync now</button>
                <button class="btn ghost wide" name="do" value="out">Sign out</button>`, async fd => {
                if (fd.do !== 'out') return false;
                await cloud.signOut();
                toast('Signed out. This browser\'s copy was cleared.');
                render();
            });
        }
        mode = mode || 'signin';
        const up = mode === 'signup';
        const form = openSheet(up ? 'Create your free account' : 'Sign in', `
            <p class="note">${up ? 'One free WebDesks account saves your fitness progress and your Desk at webdesks.app.' : 'Use your <b>WebDesks</b> account — the same email and password as webdesks.app.'} ${all().length && !up ? 'What you\'ve logged on this device is kept and added to your account.' : ''}</p>
            ${up ? field('Name', '<input name="name" maxlength="60" autocomplete="name" placeholder="Optional">') : ''}
            ${field('Email', '<input name="email" type="email" autocomplete="email" required autofocus>')}
            ${field('Password', `<input name="password" type="password" minlength="6" autocomplete="${up ? 'new-password' : 'current-password'}" required>`)}
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">${up ? 'Create account' : 'Sign in'}</button>
            <button type="button" class="link center" data-act="authmode" data-m="${up ? 'signin' : 'signup'}">${up ? 'Already have a WebDesks account? Sign in' : 'New here? Create a free account'}</button>
            ${!up && cloud.emailEnabled ? `<a class="link center" href="${esc(CFG.mainSite)}/login?mode=forgot" target="_blank" rel="noopener">Forgot password?</a>` : ''}
            <p class="fine">By continuing you agree to the WebDesks <a href="${esc(CFG.mainSite)}/terms" target="_blank" rel="noopener">Terms</a> and <a href="${esc(CFG.mainSite)}/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>`, async (fd, f) => {
            const email = (fd.email || '').trim(), pw = fd.password || '';
            if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
            if (pw.length < 6) throw new Error('Use a password of at least 6 characters.');
            const b = f.querySelector('.btn.primary'); b.disabled = true; b.textContent = up ? 'Creating…' : 'Signing in…';
            try {
                if (up) {
                    const r = await cloud.signUp((fd.name || '').trim(), email, pw);
                    if (r === 'confirm') { toast('Check your email to confirm your account, then sign in.'); return; }
                    if (fd.name && !P().name) setProfile({ name: fd.name.trim().slice(0, 40) });
                    toast('Account created — your progress is now saved.');
                } else {
                    await cloud.signIn(email, pw);
                    toast('Signed in — syncing your progress…');
                }
                render();
            } finally { b.disabled = false; b.textContent = up ? 'Create account' : 'Sign in'; }
        });
        return form;
    }

    // ── Live workout session ───────────────────────────────────
    const saveSession = () => { try { session ? localStorage.setItem(SESSION_KEY, JSON.stringify(session)) : localStorage.removeItem(SESSION_KEY); } catch (e) {} };
    function startSession(routineId) {
        const r = ROUTINES.find(x => x.id === routineId);
        session = { start: Date.now(), routine: r ? r.id : null, activity: r ? r.act : 'weights', intensity: r ? r.int : 2, checked: {} };
        saveSession();
        try { navigator.wakeLock && navigator.wakeLock.request('screen').catch(() => {}); } catch (e) {}
        render();
        $('#view').scrollTo({ top: 0, behavior: 'smooth' });
    }
    function finishSession() {
        const mins = Math.max(1, Math.round((Date.now() - session.start) / 6e4));
        const r = ROUTINES.find(x => x.id === session.routine);
        const done = r ? r.steps.filter((_, i) => session.checked[i]).length : 0;
        sheetWorkout({ finish: true, start: session.start, minutes: mins, activity: session.activity, intensity: session.intensity, notes: r ? `${r.name}${done ? ` (${done}/${r.steps.length} steps)` : ''}` : '' });
    }

    // ── Shell ──────────────────────────────────────────────────
    const TABS = [['home', 'Home', '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'], ['train', 'Train', '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>'], ['food', 'Food', '<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8M3 3v8a2 2 0 0 0 2 2M17 3c-2 2-2 6 0 8v10"/>'], ['tasks', 'Tasks', '<path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>'], ['body', 'Body', '<circle cx="12" cy="5" r="2"/><path d="M5 9h14M12 9v6M9 21l3-6 3 6"/>']];
    function render() {
        const views = { home: viewHome, train: viewTrain, food: viewFood, tasks: viewTasks, body: viewBody };
        const v = $('#view'), y = v.scrollTop, same = v.dataset.tab === ui.tab;
        v.innerHTML = views[ui.tab]();
        v.dataset.tab = ui.tab;
        v.scrollTop = same ? y : 0;
        $('#tabs').innerHTML = TABS.map(([id, label, path]) => `<button data-act="tab" data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><span>${label}</span>${id === 'train' && session ? '<i class="badge"></i>' : ''}</button>`).join('');
        renderAvatar();
        document.title = `${{ home: 'Fitness', train: 'Train', food: 'Food', tasks: 'Tasks', body: 'Body' }[ui.tab]} · WebDesks Fitness`;
    }
    function renderAvatar() {
        const b = $('#avatar');
        if (!b) return;
        const u = cloud && cloud.user, pr = (cloud && cloud.profile) || {};
        b.innerHTML = u ? `<span>${esc(pr.avatar_emoji || (P().name || u.email || '?')[0].toUpperCase())}</span><i class="sync-dot ${cloud.status}"></i>` : '<span class="signin">Sign in</span>';
        b.setAttribute('aria-label', u ? 'Your account' : 'Sign in to save progress');
    }

    let toastTimer;
    function toast(msg) {
        const el = $('#toast');
        el.textContent = msg; el.hidden = false; el.classList.add('show');
        clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 250); }, 2600);
    }

    // Event delegation for everything with data-act.
    document.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (!b || b.tagName === 'INPUT') return;
        const a = b.dataset.act;
        const acts = {
            tab: () => { ui.tab = b.dataset.tab; if (ui.tab !== 'food' && ui.tab !== 'tasks') ui.day = today(); try { localStorage.setItem('wdfit_tab', ui.tab); } catch (x) {} closeSheet(); render(); },
            day: () => { const d = addDays(ui.day, +b.dataset.n); if (d <= today()) { ui.day = d; render(); } },
            close: () => closeSheet(),
            meal: () => sheetMeal(b.dataset.slot),
            weight: () => sheetWeight(),
            sleep: () => sheetSleep(),
            profile: () => sheetProfile(false),
            account: () => sheetAccount(),
            authmode: () => sheetAccount(b.dataset.m),
            syncnow: () => { cloud.sync().then(() => { closeSheet(); toast(cloud.status === 'synced' ? 'Up to date' : 'Couldn\'t sync just now'); render(); }); },
            water: () => { const d = today(); put({ id: 'water-' + d, kind: 'water', day: d, glasses: waterOn(d) + 1 }); toast(`💧 ${waterOn(d)} / ${targets().water} glasses`); render(); },
            setwater: () => { put({ id: 'water-' + ui.day, kind: 'water', day: ui.day, glasses: +b.dataset.n }); render(); },
            addsteps: () => { put({ id: 'steps-' + ui.day, kind: 'steps', day: ui.day, steps: stepsOn(ui.day) + +b.dataset.n }); render(); },
            idea: () => { put({ id: uid(), kind: 'task', title: b.dataset.t, repeat: 'daily', day: ui.day, made: Date.now(), done: {} }); toast('Added to your daily tasks'); render(); },
            del: () => { const it = get(b.dataset.id); if (!it) return; del(it.id); render(); toastUndo(it); },
            start: () => startSession(b.dataset.r),
            finish: () => finishSession(),
            cancel: () => { if (confirm('Discard this workout? Nothing will be saved.')) { session = null; saveSession(); render(); } },
            sint: () => { session.intensity = +b.dataset.i; saveSession(); render(); },
            logworkout: () => sheetWorkout(),
            export: () => exportData()
        };
        if (acts[a]) { e.preventDefault(); acts[a](); }
    });
    document.addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.act === 'toggletask') {
            const it = get(t.dataset.id); if (!it) return;
            const done = { ...(it.done || {}) };
            if (t.checked) done[ui.day] = 1; else delete done[ui.day];
            // Keep only the last 120 days of ticks.
            const cut = addDays(today(), -120); Object.keys(done).forEach(k => { if (k < cut) delete done[k]; });
            put({ ...it, done });
            if (t.checked && navigator.vibrate) navigator.vibrate(15);
            render();
        } else if (t.dataset.act === 'step' && session) {
            session.checked = { ...(session.checked || {}), [t.dataset.i]: t.checked };
            saveSession(); render();
        } else if (t.dataset.act === 'import' && t.files[0]) importData(t.files[0]);
    });
    document.addEventListener('submit', e => {
        const f = e.target.closest('[data-form]');
        if (!f) return;
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(f).entries());
        if (f.dataset.form === 'task' && fd.title.trim()) {
            put({ id: uid(), kind: 'task', title: fd.title.trim().slice(0, 80), repeat: fd.repeat, day: ui.day, made: Date.now(), done: {} });
            render();
        } else if (f.dataset.form === 'steps') {
            const n = Math.round(num(fd.steps, -1));
            if (n >= 0 && n <= 200000) { put({ id: 'steps-' + ui.day, kind: 'steps', day: ui.day, steps: n }); render(); }
        }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

    function toastUndo(it) {
        const el = $('#toast');
        el.innerHTML = `Deleted. <button type="button">Undo</button>`;
        el.hidden = false; el.classList.add('show');
        el.querySelector('button').onclick = () => { put({ ...it }); render(); el.classList.remove('show'); };
        clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 250); }, 4000);
    }

    function exportData() {
        const blob = new Blob([JSON.stringify({ app: 'webdesks-fitness', exported: new Date().toISOString(), profile: S.profile, items: S.items }, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = `webdesks-fitness-${today()}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    function importData(file) {
        const r = new FileReader();
        r.onload = () => {
            try {
                const d = JSON.parse(r.result);
                if (!d || typeof d.items !== 'object') throw new Error();
                const merged = window.FitCloud.merge({ profile: S.profile, items: S.items }, { profile: d.profile || {}, items: d.items });
                S.profile = merged.profile; S.items = merged.items; save(); render();
                toast(`Imported ${Object.keys(d.items).length} entries`);
            } catch (e) { toast('That file isn\'t a WebDesks Fitness backup.'); }
        };
        r.readAsText(file);
    }

    // ── Status bar clock + live timer ──────────────────────────
    function tick() {
        const c = $('#sb-time'); if (c) c.textContent = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
        if (session) document.querySelectorAll('[data-live]').forEach(el => { el.textContent = el.classList.contains('timer') ? clock(Date.now() - session.start) : dur(Date.now() - session.start); });
    }

    // ── Cloud wiring ───────────────────────────────────────────
    const cloud = window.FitCloud({
        get: () => S,
        setOwner: id => { S.owner = id; persist(); },
        replace: data => { S.profile = data.profile; S.items = data.items; persist(); if ($('#sheet').hidden) render(); else renderAvatar(); },
        wipe: () => { S = blank(); session = null; saveSession(); persist(); render(); },
        onStatus: () => renderAvatar(),
        toast
    });

    // Boot.
    if (!TABS.some(t => t[0] === ui.tab)) ui.tab = 'home';
    render();
    tick();
    setInterval(tick, 1000);
    // Re-render every minute so windows and countdowns stay honest.
    setInterval(() => { if ($('#sheet').hidden && !document.hidden) render(); }, 60000);
    // After midnight, the day changes under us.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#sheet').hidden) { if (ui.day > today()) ui.day = today(); render(); } });
    cloud.init().then(() => {
        render();
        if (!P().setup && !all().length) sheetProfile(true);
    });
    const params = new URLSearchParams(location.search);
    if (params.has('signin') || params.has('signup')) setTimeout(() => sheetAccount(params.has('signup') ? 'signup' : 'signin'), 300);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

    window.wdFitness = { computeStats, targets, challenges, state: () => S };
})();
