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
    // name, kcal, protein, carbs, fat (g) — typical portions, approximate.
    const FOODS = [
        ['2 eggs', 140, 12, 1, 10], ['Oatmeal bowl', 300, 10, 54, 5], ['Greek yogurt', 150, 15, 8, 5], ['Protein shake', 160, 30, 6, 2],
        ['Chicken breast 150 g', 250, 46, 0, 5], ['Salmon fillet', 360, 34, 0, 24], ['Steak 200 g', 460, 50, 0, 28], ['Tuna can', 120, 26, 0, 1],
        ['Tofu stir-fry', 350, 22, 30, 15], ['Rice, 1 cup', 205, 4, 45, 0], ['Pasta plate', 600, 20, 95, 14], ['Salad bowl', 150, 4, 12, 9],
        ['Banana', 105, 1, 27, 0], ['Apple', 95, 0, 25, 0], ['Almonds, handful', 165, 6, 6, 14], ['Peanut butter toast', 280, 10, 28, 15],
        ['Burger', 550, 30, 40, 30], ['Pizza slice', 285, 12, 36, 10], ['Burrito', 650, 28, 80, 22], ['Fries, medium', 365, 4, 48, 17],
        ['Coffee with milk', 60, 3, 5, 3], ['Soda can', 150, 0, 39, 0], ['Beer', 150, 2, 13, 0], ['Smoothie', 250, 6, 50, 3]
    ];
    const EXERCISES = ['Bench press', 'Incline bench press', 'Overhead press', 'Dumbbell press', 'Squat', 'Front squat', 'Deadlift', 'Romanian deadlift', 'Barbell row', 'Pull-up', 'Lat pulldown', 'Lunge', 'Leg press', 'Hip thrust', 'Bicep curl', 'Tricep extension', 'Dips', 'Push-ups', 'Kettlebell swing', 'Calf raise'];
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
        const meals = all('meal').filter(m => m.protein >= 25 && m.at <= now).map(m => m.at).sort((a, b) => a - b);
        const out = {}, gains = {};
        Object.keys(TRACKS).forEach(track => {
            const list = all('workout').filter(w => w.track === track && w.at <= now).sort((a, b) => a.at - b.at);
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


    // ═══ Deep analytics (v0.40) ════════════════════════════════
    // Everything below is derived from the log, so it merges across devices
    // like the rest of the app.
    const weekStart = k => addDays(k, -((parseDay(k).getDay() + 6) % 7));     // Monday
    const span = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
    const realSession = w => w.minutes >= (w.track === 'focus' ? 5 : 15);
    const e1rm = x => (+x.kg || 0) * (1 + (+x.reps || 0) / 30);           // Epley estimate
    const plan = () => ({ strength: 3, cardio: 2, focus: 3, ...(P().plan || {}) });
    const avgOf = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

    // Lifting: per-exercise records, est. 1RM history and weekly volume.
    function liftStats() {
        const ex = {}, weekly = {}, best = {};
        all('workout').filter(w => Array.isArray(w.sets) && w.sets.length).sort((a, b) => a.at - b.at).forEach(w => w.sets.forEach(x => {
            if (!x || !x.ex || !(x.reps > 0)) return;
            const key = String(x.ex).trim().toLowerCase(), kg = +x.kg || 0, est = e1rm(x);
            const r = ex[key] || (ex[key] = { name: String(x.ex).trim(), sets: 0, reps: 0, volume: 0, best: 0, bestDay: '', heavy: 0, heavyDay: '', last: '', byDay: {} });
            r.sets++; r.reps += x.reps; r.volume += kg * x.reps; r.last = w.day > r.last ? w.day : r.last;
            if (est > r.best) { r.best = est; r.bestDay = w.day; }
            if (kg > r.heavy) { r.heavy = kg; r.heavyDay = w.day; }
            r.byDay[w.day] = Math.max(r.byDay[w.day] || 0, est);
            const wk = weekStart(w.day); weekly[wk] = (weekly[wk] || 0) + kg * x.reps;
            best[key] = Math.max(best[key] || 0, est);
        }));
        return { list: Object.values(ex).sort((a, b) => b.sets - a.sets), weekly, best };
    }

    // XP per track at the end of each of the last `days` days.
    let xpCache = { key: '', val: null };
    function xpHistory(days = 90) {
        // Replaying 90 days is the costliest thing here: reuse it until the log, the day or the hour changes.
        const items = Object.values(S.items), key = `${days}|${items.length}|${Math.max(0, ...items.map(i => i.t || 0))}|${today()}|${new Date().getHours()}`;
        if (xpCache.key === key) return xpCache.val;
        xpCache = { key, val: xpHistoryRaw(days) };
        return xpCache.val;
    }
    function xpHistoryRaw(days) {
        const end = today(), now = Date.now();
        return span(addDays(end, -(days - 1)), end).map(d => {
            const t = Math.min(now, parseDay(d).getTime() + DAY - 1), st = computeStats(t).tracks;
            return { d, xp: { strength: st.strength.xp, cardio: st.cardio.xp, focus: st.focus.xp }, lv: { strength: st.strength.level, cardio: st.cardio.level, focus: st.focus.level } };
        });
    }
    function levelEvents(hist) {
        const ev = [];
        hist.forEach((h, i) => { if (!i) return; Object.keys(TRACKS).forEach(k => { if (h.lv[k] !== hist[i - 1].lv[k]) ev.push({ d: h.d, track: k, from: hist[i - 1].lv[k], to: h.lv[k] }); }); });
        return ev.reverse();
    }

    function activity(weeks = 26) {
        const mins = {};
        all('workout').forEach(w => { mins[w.day] = (mins[w.day] || 0) + w.minutes; });
        const start = weekStart(addDays(today(), -7 * (weeks - 1)));
        const days = span(start, today());
        const byWeekday = [0, 0, 0, 0, 0, 0, 0];
        days.forEach(d => { byWeekday[(parseDay(d).getDay() + 6) % 7] += mins[d] || 0; });
        const active = Object.keys(mins).sort();
        let longest = 0, run = 0, prev = null;
        active.forEach(d => { run = prev && addDays(prev, 1) === d ? run + 1 : 1; longest = Math.max(longest, run); prev = d; });
        return { mins, start, days, byWeekday, longest, activeDays: active.length, current: activeStreak() };
    }

    function nutritionStats(days = 30) {
        const rows = span(addDays(today(), -(days - 1)), today()).map(d => {
            const m = mealsOn(d), n = dayNutrition(d);
            const mac = m.filter(x => x.carbs != null || x.fat != null);
            return { d, logged: m.length > 0, kcal: n.eaten, budget: n.budget, protein: n.protein, carbs: sum(mac, x => x.carbs), fat: sum(mac, x => x.fat), macP: sum(mac, x => x.protein), macro: mac.length > 0 };
        });
        const logged = rows.filter(r => r.logged), t = targets();
        const last14 = logged.filter(r => r.d >= addDays(today(), -13));
        const mac = rows.filter(r => r.macro && r.d >= addDays(today(), -6));
        const P4 = sum(mac, r => r.macP) * 4, C4 = sum(mac, r => r.carbs) * 4, F9 = sum(mac, r => r.fat) * 9;
        return {
            rows, logged: logged.length,
            avg7: avgOf(logged.filter(r => r.d >= addDays(today(), -6)).map(r => r.kcal)), avg30: avgOf(logged.map(r => r.kcal)),
            proteinHit: last14.filter(r => r.protein >= t.protein).length, proteinDays: last14.length,
            onBudget: logged.filter(r => onBudget({ eaten: r.kcal, budget: r.budget, left: r.budget - r.kcal })).length,
            macro: P4 + C4 + F9 > 0 ? { p: P4, c: C4, f: F9 } : null
        };
    }

    function weightTrend() {
        const ws = weights();
        const ma = ws.map(w => { const from = addDays(w.day, -6); const win = ws.filter(x => x.day >= from && x.day <= w.day); return { d: w.day, kg: w.kg, avg: avgOf(win.map(x => x.kg)) }; });
        const recent = ws.filter(w => w.day >= addDays(today(), -28));
        let rate = null;                                                     // kg per week, least squares
        if (recent.length >= 3 && daysBetweenK(recent[0].day, recent[recent.length - 1].day) >= 7) {
            const xs = recent.map(w => daysBetweenK(recent[0].day, w.day)), ys = recent.map(w => w.kg);
            const mx = avgOf(xs), my = avgOf(ys);
            const slope = sum(xs.map((x, i) => (x - mx) * (ys[i] - my)), v => v) / Math.max(1e-9, sum(xs, x => (x - mx) ** 2));
            rate = slope * 7;
        }
        const goal = P().goalKg, cur = ma.length ? ma[ma.length - 1].avg : null;
        let eta = null;
        if (goal && cur != null && rate && Math.abs(goal - cur) > 0.2 && Math.sign(goal - cur) === Math.sign(rate)) {
            const daysLeft = Math.round((goal - cur) / (rate / 7));
            if (daysLeft > 0 && daysLeft < 3 * 365) eta = addDays(today(), daysLeft);
        }
        return { ma, rate, goal, cur, eta, reached: goal && cur != null && Math.abs(goal - cur) <= 0.2 };
    }
    const daysBetweenK = (a, b) => Math.round((parseDay(b) - parseDay(a)) / DAY);

    function sleepStats(days = 30) {
        const nights = span(addDays(today(), -(days - 1)), today()).map(d => ({ d, s: sleepOn(d) })).filter(x => x.s);
        const hrs = nights.map(x => x.s.hours), t = targets();
        const beds = nights.filter(x => /^\d{2}:\d{2}$/.test(x.s.bed || '')).map(x => { const [h, m] = x.s.bed.split(':').map(Number); let v = h * 60 + m; if (v < 12 * 60) v += 1440; return v; });
        let consistency = null, avgBed = null;
        if (beds.length >= 3) {
            const mb = avgOf(beds), sd = Math.sqrt(avgOf(beds.map(b => (b - mb) ** 2)));
            consistency = Math.round(clamp(100 - sd, 0, 100));
            const v = Math.round(mb) % 1440; avgBed = `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
        }
        const trainedOn = new Set(all('workout').map(w => w.day));
        const good = nights.filter(x => x.s.hours >= 7), poor = nights.filter(x => x.s.hours < 7);
        const rate = a => a.length ? Math.round(a.filter(x => trainedOn.has(x.d)).length / a.length * 100) : null;
        const week = nights.filter(x => x.d >= addDays(today(), -6));
        return { n: nights.length, avg: avgOf(hrs), pct7: hrs.length ? Math.round(hrs.filter(h => h >= 7).length / hrs.length * 100) : null,
            debt: sum(week, x => Math.max(0, t.sleep - x.s.hours)), best: nights.slice().sort((a, b) => b.s.hours - a.s.hours)[0], worst: nights.slice().sort((a, b) => a.s.hours - b.s.hours)[0],
            consistency, avgBed, trainGood: rate(good), trainPoor: rate(poor), nights };
    }

    // Last 7 days vs the 7 before.
    function weekReview() {
        const block = (from, to) => {
            const ds = span(from, to), ws = all('workout').filter(w => w.day >= from && w.day <= to);
            const logged = ds.filter(d => mealsOn(d).length), t = targets();
            const sl = ds.map(d => sleepOn(d)).filter(Boolean);
            return {
                sessions: ws.filter(realSession).length, minutes: sum(ws, w => w.minutes), burned: Math.round(sum(ws, burned)),
                kcal: avgOf(logged.map(d => dayNutrition(d).eaten)), proteinDays: logged.filter(d => dayNutrition(d).protein >= t.protein).length,
                sleep: avgOf(sl.map(x => x.hours)), steps: avgOf(ds.map(stepsOn).filter(n => n > 0)),
                challenges: sum(ds, d => challenges(d).filter(c => c.done).length)
            };
        };
        const t = today();
        return { cur: block(addDays(t, -6), t), prev: block(addDays(t, -13), addDays(t, -7)) };
    }

    function planProgress() {
        const from = weekStart(today()), pl = plan();
        const done = { strength: 0, cardio: 0, focus: 0 };
        all('workout').filter(w => w.day >= from && realSession(w)).forEach(w => { done[w.track]++; });
        const daysLeft = 7 - ((parseDay(today()).getDay() + 6) % 7);
        return { done, plan: pl, daysLeft };
    }

    // Rule-based coach: the few things worth doing next, most useful first.
    function coachTips() {
        const st = computeStats(), tips = [], t = today(), now = Date.now();
        const trainedToday = workoutsOn(t).some(realSession);
        const pp = planProgress(), n = dayNutrition(t), sl = sleepOn(t), tg = targets();
        Object.entries(st.tracks).forEach(([k, s]) => {
            if (s.decaying) tips.push({ p: 95, icon: '⚠️', text: `${TRACKS[k].name} is losing XP — any ${TRACKS[k].name.toLowerCase()} session stops the drop.`, act: 'tab', tab: 'train' });
            else if (s.decayIn != null && s.decayIn > 0 && s.decayIn < 2 * DAY && s.xp > 0) tips.push({ p: 80, icon: '⏳', text: `Train ${TRACKS[k].name.toLowerCase()} within ${dur(s.decayIn)} to keep your level.`, act: 'tab', tab: 'train' });
            if (!s.open && k !== 'focus' && !s.boosted && s.windowFrom && now - s.windowFrom < (s.windowAt - s.windowFrom) / 2)
                tips.push({ p: 70, icon: '🥩', text: `Have a 25 g+ protein meal in the next ${dur(s.windowFrom + (s.windowAt - s.windowFrom) / 2 - now)} to halve your ${TRACKS[k].name.toLowerCase()} recovery.`, act: 'meal' });
        });
        const open = Object.entries(st.tracks).filter(([, s]) => s.open).map(([k]) => k);
        const behind = Object.keys(TRACKS).filter(k => pp.plan[k] > pp.done[k]).sort((a, b) => (pp.plan[b] - pp.done[b]) - (pp.plan[a] - pp.done[a]));
        const pick = behind.find(k => open.includes(k)) || open[0];
        if (pick && !trainedToday) {
            const r = ROUTINES.find(x => ACT[x.act].track === pick);
            tips.push({ p: 85, icon: '▶️', text: `${TRACKS[pick].name} window is open${behind.includes(pick) ? ` and you're ${pp.plan[pick] - pp.done[pick]} short of this week's plan` : ''} — try ${r.name} (${r.min} min).`, act: 'start', r: r.id });
        }
        const left = sum(behind, k => pp.plan[k] - pp.done[k]);
        if (left > pp.daysLeft + 1) tips.push({ p: 60, icon: '📅', text: `${left} planned sessions left with ${pp.daysLeft} day${pp.daysLeft === 1 ? '' : 's'} to go — double up with a short Focus session.`, act: 'start', r: 'med10' });
        if (sl && sl.hours < 6) tips.push({ p: 75, icon: '😴', text: `Only ${sl.hours}h of sleep — recovery is 25% slower today. Go lighter and aim for an early night.` });
        if (!sl && new Date().getHours() < 14) tips.push({ p: 40, icon: '🌙', text: 'Log last night\'s sleep — it changes your XP and recovery today.', act: 'sleep' });
        const ns = nutritionStats(14);
        if (ns.proteinDays >= 4 && ns.proteinHit / ns.proteinDays < 0.5) tips.push({ p: 55, icon: '🍗', text: `You hit your protein target on ${ns.proteinHit} of ${ns.proteinDays} logged days — add a protein snack.`, act: 'meal' });
        if (new Date().getHours() >= 15 && waterOn(t) < tg.water / 2) tips.push({ p: 45, icon: '💧', text: `${waterOn(t)} of ${tg.water} glasses so far — have a glass now.`, act: 'water' });
        if (n.eaten > n.budget * 1.15 && n.eaten > 0) tips.push({ p: 35, icon: '🔥', text: `${fmtInt(n.eaten - n.budget)} kcal over today — a 30-min walk burns about ${fmtInt(burned({ activity: 'walking', intensity: 2, minutes: 30 }))}.` });
        const L = liftStats().list.find(x => x.last && x.last >= addDays(t, -21) && x.bestDay < addDays(t, -21));
        if (L) tips.push({ p: 30, icon: '🏆', text: `No new ${L.name.toLowerCase()} record in 3 weeks — try +2.5 kg on your top set.` });
        const wt = weightTrend();
        if (wt.goal && wt.rate != null && !wt.eta && !wt.reached && Math.abs(wt.rate) > 0.05) tips.push({ p: 50, icon: '⚖️', text: `Your weight is moving ${wt.rate > 0 ? 'up' : 'down'} but your goal is ${wt.goal > (wt.cur || 0) ? 'higher' : 'lower'} — check your calorie budget.`, act: 'profile' });
        if (!tips.length) tips.push({ p: 0, icon: '✨', text: trainedToday ? 'Great work today. Rest, refuel and sleep well — that\'s where you get stronger.' : 'All caught up. Log a meal or a workout and I\'ll have ideas.' });
        return tips.sort((a, b) => b.p - a.p);
    }
    const tipHtml = x => `<${x.act ? 'button' : 'div'} class="tip-row" ${x.act ? `data-act="${x.act}" ${x.tab ? `data-tab="${x.tab}"` : ''} ${x.r ? `data-r="${x.r}"` : ''}` : ''}><span>${x.icon}</span><p>${esc(x.text)}</p>${x.act ? '<em>›</em>' : ''}</${x.act ? 'button' : 'div'}>`;

    function exportCsv() {
        const q = v => v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
        const rows = [['type', 'date', 'time', 'name', 'track', 'minutes', 'intensity', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'weight_kg', 'body_fat_pct', 'sleep_h', 'sets', 'notes']];
        all().sort((a, b) => (a.day || '').localeCompare(b.day || '') || (a.at || 0) - (b.at || 0)).forEach(i => {
            const tm = i.at ? new Date(i.at).toTimeString().slice(0, 5) : '';
            if (i.kind === 'workout') rows.push(['workout', i.day, tm, (ACT[i.activity] || {}).name || i.activity, i.track, i.minutes, INTENSITY[i.intensity].name, Math.round(burned(i)), '', '', '', '', '', '', fmtSets(i.sets).replace(/\n/g, '; '), i.notes]);
            else if (i.kind === 'meal') rows.push(['meal', i.day, tm, i.name, i.slot, '', '', i.kcal, i.protein, i.carbs, i.fat, '', '', '', '', '']);
            else if (i.kind === 'weight') rows.push(['weight', i.day, '', '', '', '', '', '', '', '', '', i.kg, i.fat, '', '', '']);
            else if (i.kind === 'sleep') rows.push(['sleep', i.day, i.bed || '', '', '', '', '', '', '', '', '', '', '', i.hours, '', '']);
            else if (i.kind === 'water') rows.push(['water', i.day, '', `${i.glasses} glasses`, '', '', '', '', '', '', '', '', '', '', '', '']);
            else if (i.kind === 'steps') rows.push(['steps', i.day, '', `${i.steps} steps`, '', '', '', '', '', '', '', '', '', '', '', '']);
        });
        const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `webdesks-fitness-${today()}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }

    // ── Chart helpers (inline SVG) ──────────────────────────────
    function lineChart(series, { W = 640, H = 180, max = null, min = 0, guides = [], labels = [] } = {}) {
        const n = Math.max(...series.map(s => s.pts.length));
        if (n < 2) return '<div class="chart-empty">Not enough data yet</div>';
        const top = max || Math.max(1, ...series.flatMap(s => s.pts.filter(v => v != null)));
        const X = i => 6 + i / (n - 1) * (W - 12), Y = v => H - 18 - ((v - min) / Math.max(1e-9, top - min)) * (H - 30);
        const path = pts => pts.map((v, i) => v == null ? '' : `${i && pts[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
        return `<svg class="lchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px" role="img" aria-label="${esc(series.map(s => s.name).join(', '))} over time">
            ${guides.map(g => `<line x1="0" x2="${W}" y1="${Y(g.v).toFixed(1)}" y2="${Y(g.v).toFixed(1)}" class="guide"/><text x="${W - 4}" y="${(Y(g.v) - 4).toFixed(1)}" text-anchor="end" class="glabel">${esc(g.label)}</text>`).join('')}
            ${series.map(s => `<path d="${path(s.pts)}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2.5}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="4 4"' : ''}/>`).join('')}
            ${labels.map(l => `<text x="${X(l.i).toFixed(1)}" y="${H - 3}" text-anchor="${l.i === 0 ? 'start' : l.i >= n - 1 ? 'end' : 'middle'}" class="glabel">${esc(l.t)}</text>`).join('')}
        </svg>`;
    }
    const donut = (parts, size = 120) => {
        const total = sum(parts, x => x.v) || 1, r = 44, c = 2 * Math.PI * r;
        let off = 0;
        return `<svg viewBox="0 0 120 120" width="${size}" height="${size}" class="donut" role="img" aria-label="${esc(parts.map(x => `${x.label} ${Math.round(x.v / total * 100)}%`).join(', '))}">${parts.map(x => { const len = x.v / total * c; const el = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${x.color}" stroke-width="16" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 60 60)"/>`; off += len; return el; }).join('')}</svg>`;
    };
    const delta = (a, b, { unit = '', better = 'up', digits = 0 } = {}) => {
        if (a == null || b == null) return '<em class="dl">—</em>';
        const d = a - b; if (Math.abs(d) < Math.pow(10, -digits) / 2) return '<em class="dl">±0</em>';
        const good = better === 'up' ? d > 0 : d < 0;
        return `<em class="dl ${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(digits)}${unit}</em>`;
    };
    function planRings() {
        const pp = planProgress();
        return `<div class="plan-rings">${Object.keys(TRACKS).map(k => { const goal = pp.plan[k], d = pp.done[k]; return `<div class="pr" style="--c:${TRACKS[k].color}">${ring(goal ? d / goal : 1, TRACKS[k].color, `${d}/${goal}`, TRACKS[k].name, 86)}</div>`; }).join('')}</div>
            <p class="note center">${pp.daysLeft} day${pp.daysLeft === 1 ? '' : 's'} left this week · <button class="link" data-act="profile">edit plan</button></p>`;
    }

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
            <h1>${esc(hello)}${name ? ', <br>' + esc(name.split(' ')[0]) : ''}</h1>
            <div class="chips"><span class="chip">🔥 ${streak}-day streak</span><span class="chip">✅ ${done}/${ch.length} challenges</span></div>
        </section>
        ${session ? `<button class="live-banner" data-act="tab" data-tab="train"><span class="dot"></span>Workout in progress · <b data-live>${dur(Date.now() - session.start)}</b><em>Open ›</em></button>` : ''}
        <div class="dk-grid">
        <section class="card coach span2 no-rail"><h3 class="card-h">Coach</h3><div class="tips">${coachTips().slice(0, 3).map(tipHtml).join('')}</div></section>
        <div class="span2"><h2 class="sec">Stats</h2>
        <div class="stats">${Object.keys(TRACKS).map(k => statCard(k, st.tracks[k])).join('')}</div></div>
        <section class="card no-rail"><h3 class="card-h">This week's plan</h3>${planRings()}</section>
        <div class="grid2 home-pair">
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
        </div>
        <div class="actions">
            <button class="btn primary" data-act="tab" data-tab="train">▶ Start workout</button>
            <button class="btn" data-act="meal">🍽 Log meal</button>
            <button class="btn" data-act="weight">⚖️ Weigh in</button>
            <button class="btn" data-act="water">💧 +1 water</button>
        </div>
        <h2 class="sec">Today's challenges <small>${done}/${ch.length}</small></h2>
        <div class="list cols">${ch.map(c => `<div class="row ${c.done ? 'done' : ''}"><span class="row-ic">${c.done ? '✔' : c.icon}</span><div><b>${esc(c.name)}</b><small>${esc(c.hint)}</small></div></div>`).join('')}</div>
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
                <div class="setlog">
                    <p class="lbl">Log sets</p>
                    <div class="set-form"><input id="set-ex" list="ex-list" placeholder="Exercise" maxlength="40" value="${esc(session.lastEx || '')}" aria-label="Exercise"><input id="set-reps" type="number" inputmode="numeric" min="1" max="500" placeholder="Reps" value="${esc(session.lastReps || '')}" aria-label="Reps"><input id="set-kg" type="number" inputmode="decimal" step="0.5" min="0" max="1000" placeholder="${wUnit()}" value="${esc(session.lastKg || '')}" aria-label="Weight in ${wUnit()}"><button class="btn primary" data-act="addset">＋ Set</button></div>
                    <datalist id="ex-list">${EXERCISES.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
                    ${(session.sets || []).length ? `<div class="sets">${session.sets.map((x, i) => `<span class="set">${esc(x.ex)} <b>${x.reps}${x.kg ? ' × ' + +kgUnit(x.kg).toFixed(1) : ''}</b><button data-act="delset" data-i="${i}" aria-label="Remove set">×</button></span>`).join('')}</div><p class="note">${session.sets.length} sets · ${fmtInt(kgUnit(sum(session.sets, x => (x.kg || 0) * x.reps)))} ${wUnit()} volume</p>` : '<p class="note">Optional — add sets to track records and volume.</p>'}
                </div>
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
        ${(() => { const L = liftStats().list.slice(0, 4); return L.length ? `<h2 class="sec">Records <small><button class="link" data-act="tab" data-tab="progress">All progress ›</button></small></h2><div class="recs">${L.map(x => `<div class="rec"><small>${esc(x.name)}</small><b>${kgShow(x.best)}<em>${wUnit()} e1RM</em></b><span>top ${kgShow(x.heavy)} · ${x.sets} sets</span></div>`).join('')}</div>` : ''; })()}
        <h2 class="sec">History</h2>
        ${recent.length ? `<div class="list">${recent.map(w => { const a = ACT[w.activity] || { name: w.activity, icon: '🏋️' }, g = st.gains[w.id] || {}; return `<div class="row"><span class="row-ic" style="--c:${TRACKS[w.track].color}">${a.icon}</span><div><b>${esc(a.name)}</b><small>${esc(dayLabel(w.day))} · ${w.minutes} min · ${INTENSITY[w.intensity].name}${w.sets && w.sets.length ? ` · ${w.sets.length} sets` : ''}${w.notes ? ' · ' + esc(w.notes) : ''}</small></div><div class="row-end"><b class="xpg ${g.inWindow ? '' : 'low'}">+${g.gain || 0} XP</b><small>${g.inWindow ? 'in window' : 'recovering'}</small></div><button class="x" data-act="del" data-id="${esc(w.id)}" aria-label="Delete">×</button></div>`; }).join('')}</div>` : empty('🏁', 'No workouts yet. Start a routine above — your first session always lands in an open window.')}`;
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
                ${(() => { const ms = meals.filter(m => m.carbs != null || m.fat != null); if (!ms.length) return ''; const c = sum(ms, m => m.carbs), f = sum(ms, m => m.fat), p = sum(ms, m => m.protein); const tot = p * 4 + c * 4 + f * 9 || 1; return `<div class="full"><div class="macbar" role="img" aria-label="Macros: protein ${Math.round(p)} g, carbs ${Math.round(c)} g, fat ${Math.round(f)} g"><i style="width:${p * 4 / tot * 100}%;background:var(--strength)"></i><i style="width:${c * 4 / tot * 100}%;background:var(--cardio)"></i><i style="width:${f * 9 / tot * 100}%;background:var(--focus)"></i></div><div class="mini"><span>P ${Math.round(p)}g · C ${Math.round(c)}g · F ${Math.round(f)}g</span><b>macros</b></div></div>`; })()}
            </div>
            ${n.t.estimated ? `<button class="link" data-act="profile">Budget is a guess — set your body stats for a real one ›</button>` : ''}
        </section>
        <h2 class="sec">Water <small>${w}/${n.t.water} glasses</small></h2>
        <div class="glasses">${Array.from({ length: Math.max(n.t.water, w) }, (_, i) => `<button data-act="setwater" data-n="${i < w ? i : i + 1}" class="${i < w ? 'full' : ''}" aria-label="${i + 1} glasses">💧</button>`).join('')}</div>
        ${SLOTS.map(([id, label, icon]) => { const ms = meals.filter(m => m.slot === id); return `
            <h2 class="sec">${icon} ${label} <small>${ms.length ? fmtInt(sum(ms, m => m.kcal)) + ' kcal' : ''}</small><button class="sec-add" data-act="meal" data-slot="${id}" aria-label="Add to ${label}">＋</button></h2>
            ${ms.length ? `<div class="list">${ms.map(m => `<div class="row"><div><b>${esc(m.name)}</b><small>${fmtInt(m.kcal)} kcal · ${Math.round(m.protein || 0)}p${m.carbs != null ? ` · ${m.carbs}c` : ''}${m.fat != null ? ` · ${m.fat}f` : ''}</small></div><button class="x" data-act="del" data-id="${esc(m.id)}" aria-label="Delete">×</button></div>`).join('')}</div>` : ''}`; }).join('')}`;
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
            ${(() => { const wt = weightTrend(); return wt.ma.length > 1 ? `<p class="note">Trend (7-day average): <b>${kgShow(wt.cur)} ${wUnit()}</b>${wt.rate != null ? ` · ${wt.rate > 0 ? '+' : ''}${kgShow(wt.rate)} ${wUnit()}/week` : ''}${wt.goal ? ` · goal ${kgShow(wt.goal)} ${wUnit()}${wt.eta ? ` by ~${esc(parseDay(wt.eta).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))}` : ''}` : ''}</p>` : ''; })()}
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
            ${(() => { const ss = sleepStats(30); return ss.n >= 3 ? `<div class="kpis"><div><small>30-day avg</small><b class="sm">${ss.avg.toFixed(1)}h</b></div><div><small>Consistency</small><b class="sm">${ss.consistency != null ? ss.consistency : '—'}</b></div><div><small>Bedtime</small><b class="sm">${ss.avgBed || '—'}</b></div></div>` : ''; })()}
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
        const wide = matchMedia('(min-width: 960px)').matches;
        const W = wide ? 760 : 320, Hh = wide ? 200 : 110, xs = pts.map(w => parseDay(w.day).getTime()), ys = pts.map(w => w.kg);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - 0.5, y1 = Math.max(...ys) + 0.5;
        const X = x => 8 + (x - x0) / Math.max(1, x1 - x0) * (W - 16), Y = y => 8 + (1 - (y - y0) / (y1 - y0)) * (Hh - 16);
        const line = pts.map((w, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(w.kg).toFixed(1)}`).join('');
        const trend = weightTrend().ma.filter(w => w.d >= addDays(today(), -90));
        const tl = trend.map((w, i) => `${i ? 'L' : 'M'}${X(parseDay(w.d).getTime()).toFixed(1)},${Y(w.avg).toFixed(1)}`).join('');
        const goal = P().goalKg && P().goalKg >= y0 - 3 && P().goalKg <= y1 + 3 ? `<line x1="0" x2="${W}" y1="${Y(clamp(P().goalKg, y0, y1)).toFixed(1)}" y2="${Y(clamp(P().goalKg, y0, y1)).toFixed(1)}" class="guide"/><text x="${W - 4}" y="${(Y(clamp(P().goalKg, y0, y1)) - 4).toFixed(1)}" text-anchor="end" class="glabel">goal</text>` : '';
        return `<svg class="wchart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Weight trend, ${pts.length} weigh-ins">${goal}<path d="${tl}" fill="none" stroke="var(--gold)" stroke-width="2" stroke-dasharray="5 4" opacity=".9"/><defs><linearGradient id="wg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--pink)" stop-opacity=".45"/><stop offset="1" stop-color="var(--pink)" stop-opacity="0"/></linearGradient></defs><path d="${line}L${X(x1).toFixed(1)},${Hh}L${X(x0).toFixed(1)},${Hh}Z" fill="url(#wg)"/><path d="${line}" fill="none" stroke="var(--pink)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((w, i) => `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(w.kg).toFixed(1)}" r="3" fill="var(--gold)"><title>${esc(dayLabel(w.day))}: ${kgShow(w.kg)} ${wUnit()}</title></circle>`).join('')}</svg>`;
    }


    // ── Progress tab (v0.40) ────────────────────────────────────
    function viewProgress() {
        const wr = weekReview(), c = wr.cur, pv = wr.prev;
        const hist = xpHistory(90), ev = levelEvents(hist).slice(0, 8);
        const act = activity(26), lifts = liftStats(), ns = nutritionStats(30), sl = sleepStats(30), wt = weightTrend();
        const ticks = [0, 30, 60, 89].map(i => ({ i, t: parseDay(hist[i].d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }));
        const cell = v => v ? (v < 20 ? 1 : v < 45 ? 2 : v < 75 ? 3 : 4) : 0;
        const weeks = []; for (let i = 0; i < act.days.length; i += 7) weeks.push(act.days.slice(i, i + 7));
        const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const bestWd = act.byWeekday.indexOf(Math.max(...act.byWeekday));
        const wkKeys = Array.from({ length: 8 }, (_, i) => weekStart(addDays(today(), -7 * (7 - i))));
        const vol = wkKeys.map(k => Math.round(lifts.weekly[k] || 0)), volMax = Math.max(1, ...vol);
        const top = lifts.list[0];
        const topSeries = top ? Object.entries(top.byDay).sort().map(([, v]) => +kgUnit(v).toFixed(1)) : [];
        const kmax = Math.max(1, ...ns.rows.map(r => Math.max(r.kcal, r.budget)));
        const all7 = all('workout');
        const life = { sessions: all7.filter(realSession).length, minutes: sum(all7, w => w.minutes), kcal: Math.round(sum(all7, burned)), sets: sum(all7, w => (w.sets || []).length), volume: Math.round(sum(all7, w => sum(w.sets || [], x => (x.kg || 0) * x.reps))) };
        return `
        <section class="hero slim"><p class="eyebrow">Progress</p><h1>Your numbers</h1></section>
        <div class="dk-grid">
        <section class="card span2">
            <h3 class="card-h">This week vs last week <button class="link right" data-act="csv">⬇ Export CSV</button></h3>
            <div class="review">
                <div><small>Sessions</small><b>${c.sessions}</b>${delta(c.sessions, pv.sessions)}</div>
                <div><small>Minutes</small><b>${fmtInt(c.minutes)}</b>${delta(c.minutes, pv.minutes)}</div>
                <div><small>Burned</small><b>${fmtInt(c.burned)}</b>${delta(c.burned, pv.burned, { unit: ' kcal' })}</div>
                <div><small>Avg eaten</small><b>${c.kcal != null ? fmtInt(c.kcal) : '—'}</b>${delta(c.kcal, pv.kcal, { better: P().goal === 'gain' ? 'up' : 'down' })}</div>
                <div><small>Protein days</small><b>${c.proteinDays}/7</b>${delta(c.proteinDays, pv.proteinDays)}</div>
                <div><small>Avg sleep</small><b>${c.sleep != null ? c.sleep.toFixed(1) + 'h' : '—'}</b>${delta(c.sleep, pv.sleep, { unit: 'h', digits: 1 })}</div>
                <div><small>Avg steps</small><b>${c.steps != null ? fmtInt(c.steps) : '—'}</b>${delta(c.steps, pv.steps)}</div>
                <div><small>Challenges</small><b>${c.challenges}/42</b>${delta(c.challenges, pv.challenges)}</div>
            </div>
        </section>
        <section class="card span2">
            <h3 class="card-h">XP · last 90 days</h3>
            ${lineChart(Object.keys(TRACKS).map(k => ({ name: TRACKS[k].name, color: TRACKS[k].color, pts: hist.map(h => h.xp[k]) })), { max: MAX_XP, guides: [{ v: LEVELS[1], label: 'L2' }, { v: LEVELS[2], label: 'L3' }, { v: LEVELS[3], label: 'L4' }], labels: ticks })}
            <div class="legend">${Object.keys(TRACKS).map(k => `<span><i style="background:${TRACKS[k].color}"></i>${TRACKS[k].name} · ${fmtInt(hist[hist.length - 1].xp[k])} XP</span>`).join('')}</div>
            ${ev.length ? `<div class="events">${ev.map(e => `<span class="ev" style="--c:${TRACKS[e.track].color}">${e.to > e.from ? '⬆' : '⬇'} ${TRACKS[e.track].name} L${e.to} <small>${esc(dayLabel(e.d))}</small></span>`).join('')}</div>` : ''}
        </section>
        <section class="card span2">
            <h3 class="card-h">Training calendar · 26 weeks</h3>
            <div class="heat-wrap"><div class="heat-days">${WD.map((d, i) => `<span>${i % 2 ? '' : d}</span>`).join('')}</div>
            <div class="heat" role="img" aria-label="Training minutes per day for the last 26 weeks">${weeks.map(w => `<div class="hw">${w.map(d => `<i class="h${cell(act.mins[d])}" title="${esc(dayLabel(d))}: ${act.mins[d] || 0} min"></i>`).join('')}</div>`).join('')}</div></div>
            <div class="kpis four"><div><small>Active days</small><b class="sm">${act.activeDays}</b></div><div><small>Current streak</small><b class="sm">${act.current}d</b></div><div><small>Longest streak</small><b class="sm">${act.longest}d</b></div><div><small>Best day</small><b class="sm">${act.byWeekday[bestWd] ? WD[bestWd] : '—'}</b></div></div>
        </section>
        <section class="card">
            <h3 class="card-h">Lifting records</h3>
            ${lifts.list.length ? `<table class="prs"><thead><tr><th>Exercise</th><th>Best e1RM</th><th>Heaviest</th><th>Sets</th></tr></thead><tbody>${lifts.list.slice(0, 8).map(x => `<tr><td>${esc(x.name)}${x.bestDay >= addDays(today(), -7) ? ' <span class="pr-new">PR</span>' : ''}</td><td>${x.best ? kgShow(x.best) : '—'}</td><td>${x.heavy ? kgShow(x.heavy) : '—'}</td><td>${x.sets}</td></tr>`).join('')}</tbody></table>
            ${top && topSeries.length > 1 ? `<p class="lbl">${esc(top.name)} · estimated 1-rep max (${wUnit()})</p>${lineChart([{ name: top.name, color: 'var(--strength)', pts: topSeries }], { H: 120, min: Math.floor(Math.min(...topSeries) * 0.97), max: Math.ceil(Math.max(...topSeries) * 1.02), labels: [{ i: 0, t: `${kgShow(Math.min(...topSeries.map(unitKg)))}` }, { i: topSeries.length - 1, t: `${kgShow(Math.max(...topSeries.map(unitKg)))}` }] })}` : ''}
            <p class="lbl">Weekly volume (reps × ${wUnit()})</p><div class="vbars">${vol.map((v, i) => `<span title="Week of ${esc(wkKeys[i])}: ${fmtInt(kgUnit(v))}"><i style="height:${Math.round(v / volMax * 100)}%"></i></span>`).join('')}</div>`
            : empty('🏋️', 'Log sets in a workout (e.g. “Bench press 8 x 60”) and your records, estimated 1-rep max and weekly volume show up here.')}
        </section>
        <section class="card">
            <h3 class="card-h">Nutrition · 30 days</h3>
            ${ns.logged ? `<div class="kbars" role="img" aria-label="Calories eaten per day against budget">${ns.rows.map(r => `<span title="${esc(dayLabel(r.d))}: ${fmtInt(r.kcal)} / ${fmtInt(r.budget)} kcal"><i class="${r.kcal > r.budget * 1.1 ? 'over' : ''}" style="height:${Math.round(r.kcal / kmax * 100)}%"></i><b style="bottom:${Math.round(r.budget / kmax * 100)}%"></b></span>`).join('')}</div>
            <div class="kpis"><div><small>Avg 7 days</small><b class="sm">${ns.avg7 != null ? fmtInt(ns.avg7) : '—'}</b></div><div><small>Avg 30 days</small><b class="sm">${ns.avg30 != null ? fmtInt(ns.avg30) : '—'}</b></div><div><small>On budget</small><b class="sm">${ns.onBudget}/${ns.logged}</b></div></div>
            <div class="macro-row">${ns.macro ? `${donut([{ v: ns.macro.p, color: 'var(--strength)', label: 'Protein' }, { v: ns.macro.c, color: 'var(--cardio)', label: 'Carbs' }, { v: ns.macro.f, color: 'var(--focus)', label: 'Fat' }], 96)}
                <div class="macro-leg">${[['Protein', ns.macro.p, 'var(--strength)'], ['Carbs', ns.macro.c, 'var(--cardio)'], ['Fat', ns.macro.f, 'var(--focus)']].map(([l, v, c2]) => `<span><i style="background:${c2}"></i>${l} <b>${Math.round(v / (ns.macro.p + ns.macro.c + ns.macro.f) * 100)}%</b></span>`).join('')}<small>Macro split, last 7 days (meals with carbs & fat)</small></div>` : '<p class="note">Add carbs and fat to meals (quick-add foods include them) to see your macro split.</p>'}</div>
            <p class="note">Protein target hit on <b>${ns.proteinHit}</b> of the last ${ns.proteinDays} logged days.</p>` : empty('🍽', 'Log meals for a few days to see your calorie trend, averages and macro split.')}
        </section>
        <section class="card">
            <h3 class="card-h">Sleep · 30 days</h3>
            ${sl.n ? `<div class="kpis"><div><small>Average</small><b class="sm">${sl.avg.toFixed(1)}h</b></div><div><small>7h+ nights</small><b class="sm">${sl.pct7}%</b></div><div><small>Debt (7 days)</small><b class="sm">${sl.debt.toFixed(1)}h</b></div></div>
            <div class="kpis"><div><small>Consistency</small><b class="sm">${sl.consistency != null ? sl.consistency + '/100' : '—'}</b></div><div><small>Usual bedtime</small><b class="sm">${sl.avgBed || '—'}</b></div><div><small>Best night</small><b class="sm">${sl.best.s.hours}h</b></div></div>
            <p class="note">${sl.trainGood != null && sl.trainPoor != null ? `After 7h+ nights you trained <b>${sl.trainGood}%</b> of days; after shorter nights, <b>${sl.trainPoor}%</b>.` : 'Keep logging — after a couple of weeks you\'ll see how sleep affects your training.'}${sl.consistency == null ? ' Add bed and wake times to get a consistency score.' : ''}</p>` : empty('🌙', 'Log your sleep each morning to see averages, debt and consistency.')}
        </section>
        <section class="card">
            <h3 class="card-h">Body</h3>
            ${wt.ma.length ? `<div class="kpis"><div><small>Trend weight</small><b class="sm">${kgShow(wt.cur)} ${wUnit()}</b></div><div><small>Rate</small><b class="sm">${wt.rate != null ? `${wt.rate > 0 ? '+' : ''}${kgShow(wt.rate)}/wk` : '—'}</b></div><div><small>Goal</small><b class="sm">${wt.goal ? kgShow(wt.goal) : '—'}</b></div></div>
            <p class="note">${wt.reached ? '🎉 You\'re at your goal weight.' : wt.eta ? `At this rate you'll reach ${kgShow(wt.goal)} ${wUnit()} around <b>${esc(parseDay(wt.eta).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }))}</b>.` : wt.goal ? 'Keep weighing in — a projection appears once there\'s a steady trend toward your goal.' : '<button class="link" data-act="profile">Set a goal weight</button> to see a projected date.'}</p>` : empty('⚖️', 'Weigh in a few times to see your trend.')}
        </section>
        <section class="card span2">
            <h3 class="card-h">Lifetime</h3>
            <div class="kpis five"><div><small>Sessions</small><b class="sm">${fmtInt(life.sessions)}</b></div><div><small>Hours</small><b class="sm">${fmtInt(life.minutes / 60)}</b></div><div><small>kcal burned</small><b class="sm">${fmtInt(life.kcal)}</b></div><div><small>Sets</small><b class="sm">${fmtInt(life.sets)}</b></div><div><small>Volume</small><b class="sm">${fmtInt(kgUnit(life.volume))} ${wUnit()}</b></div></div>
        </section>
        </div>`;
    }

    // Desktop right rail: today at a glance, plan, coach, shortcuts.
    function renderRail() {
        const el = $('#rail');
        if (!el || !matchMedia('(min-width: 1280px)').matches) return;
        const t = today(), n = dayNutrition(t), sl = sleepOn(t), rest = restOf(sl ? sl.hours : null);
        el.innerHTML = `
            <section class="card"><h3 class="card-h">Today</h3>
                <div class="rail-today">${ring(n.eaten / Math.max(1, n.budget), n.left < 0 ? 'var(--red)' : 'var(--gold)', fmtInt(Math.abs(n.left)), n.left < 0 ? 'kcal over' : 'kcal left', 104)}
                <div class="rail-nums"><div class="mini"><span>Protein</span><b>${Math.round(n.protein)}/${n.t.protein} g</b></div>${bar(n.protein / n.t.protein, 'var(--strength)')}
                <div class="mini"><span>Water</span><b>${waterOn(t)}/${n.t.water}</b></div>${bar(waterOn(t) / n.t.water, 'var(--focus)')}
                <div class="mini"><span>Steps</span><b>${fmtInt(stepsOn(t))}</b></div>${bar(stepsOn(t) / n.t.steps, 'var(--cardio)')}
                <div class="mini"><span>Sleep</span><b>${sl ? sl.hours + 'h · ' + rest.label : '—'}</b></div></div></div>
            </section>
            <section class="card"><h3 class="card-h">This week's plan</h3>${planRings()}</section>
            <section class="card"><h3 class="card-h">Coach</h3><div class="tips">${coachTips().slice(0, 5).map(tipHtml).join('')}</div></section>
            <section class="card keys"><h3 class="card-h">Shortcuts</h3><p><kbd>1</kbd>–<kbd>6</kbd> switch tabs · <kbd>M</kbd> log meal · <kbd>W</kbd> log workout · <kbd>S</kbd> sleep · <kbd>+</kbd> water</p></section>`;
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
        all('meal').sort((a, b) => b.at - a.at).forEach(m => { if (!seen.has(m.name) && recent.length < 8) { seen.add(m.name); recent.push([m.name, m.kcal, m.protein || 0, m.carbs, m.fat]); } });
        const chip = f => `<button type="button" class="food" data-food='${esc(JSON.stringify(f))}'><b>${esc(f[0])}</b><small>${f[1]} kcal · ${f[2]}p${f[3] != null ? ` ${f[3]}c ${f[4]}f` : ''}</small></button>`;
        const form = openSheet('Log food', `
            <div class="seg-pick" role="radiogroup">${SLOTS.map(([id, l, ic]) => `<label><input type="radio" name="slot" value="${id}" ${id === slot ? 'checked' : ''}><span>${ic} ${l}</span></label>`).join('')}</div>
            ${recent.length ? `<p class="lbl">Recent</p><div class="foods">${recent.map(chip).join('')}</div>` : ''}
            <p class="lbl">Quick add — tap to log</p><div class="foods">${FOODS.map(chip).join('')}</div>
            <p class="lbl">Or enter it yourself</p>
            ${field('Food', '<input name="name" maxlength="60" placeholder="e.g. Chicken wrap">')}
            <div class="two">${field('Calories', '<input name="kcal" type="number" inputmode="numeric" min="0" max="5000" placeholder="kcal">')}${field('Protein (g)', '<input name="protein" type="number" inputmode="decimal" min="0" max="300" placeholder="g">')}</div>
            <div class="two">${field('Carbs (g, optional)', '<input name="carbs" type="number" inputmode="decimal" min="0" max="600" placeholder="g">')}${field('Fat (g, optional)', '<input name="fat" type="number" inputmode="decimal" min="0" max="300" placeholder="g">')}</div>
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">Add food</button>`, fd => {
            if (!fd.name || !fd.kcal) throw new Error('Add a name and calories, or tap a quick-add food.');
            addMeal(fd.slot, fd.name.trim(), num(fd.kcal), num(fd.protein), fd.carbs === '' ? null : num(fd.carbs), fd.fat === '' ? null : num(fd.fat));
        });
        form.addEventListener('click', e => {
            const b = e.target.closest('[data-food]');
            if (!b) return;
            const f = JSON.parse(b.dataset.food);
            addMeal(form.querySelector('[name=slot]:checked').value, f[0], f[1], f[2], f[3], f[4]);
            b.classList.add('added'); setTimeout(() => b.classList.remove('added'), 600);
        });
    }
    function addMeal(slot, name, kcal, protein, carbs, fat) {
        const day = ui.tab === 'food' ? ui.day : today();
        const at = day === today() ? Date.now() : parseDay(day).getTime() + 12 * H;
        const m = { id: uid(), kind: 'meal', day, at, slot, name: name.slice(0, 60), kcal: clamp(Math.round(kcal), 0, 5000), protein: clamp(Math.round(protein * 10) / 10, 0, 300) };
        if (carbs != null && Number.isFinite(+carbs)) m.carbs = clamp(Math.round(carbs), 0, 600);
        if (fat != null && Number.isFinite(+fat)) m.fat = clamp(Math.round(fat), 0, 300);
        put(m);
        toast(`+ ${name} · ${Math.round(kcal)} kcal${protein >= 25 ? ' · 🥩 recovery boost' : ''}`);
        render();
    }

    // Sets: one per line — "Bench press 8 x 60", "Squat 3x5x100" (sets × reps × weight) or "Pull-up 10".
    const unitKg = v => imperial() ? v / 2.20462 : v;
    const kgUnit = v => imperial() ? v * 2.20462 : v;
    function parseSets(text) {
        const out = [];
        String(text || '').split(/\n+/).forEach(line => {
            const l = line.trim(); if (!l) return;
            let m = l.match(/^(.*?)[\s,:-]+(\d{1,2})\s*[x×]\s*(\d{1,3})\s*(?:[x×@]\s*(\d+(?:[.,]\d+)?))?\s*(?:kg|lbs?)?$/i);
            if (m && m[4] !== undefined) { for (let i = 0; i < Math.min(+m[2], 20); i++) out.push({ ex: m[1].trim(), reps: +m[3], kg: unitKg(num(m[4])) }); return; }
            m = l.match(/^(.*?)[\s,:-]+(\d{1,3})\s*(?:reps?)?\s*(?:[x×@]\s*(\d+(?:[.,]\d+)?))?\s*(?:kg|lbs?)?$/i);
            if (m && m[1].trim()) out.push({ ex: m[1].trim(), reps: +m[2], kg: m[3] ? unitKg(num(m[3])) : 0 });
        });
        return out.filter(x => x.ex && x.reps > 0 && x.reps <= 500).slice(0, 60).map(x => ({ ex: x.ex.slice(0, 40), reps: Math.round(x.reps), kg: Math.round(clamp(x.kg, 0, 1000) * 100) / 100 }));
    }
    const fmtSets = sets => (sets || []).map(x => `${x.ex} ${x.reps}${x.kg ? ' x ' + +kgUnit(x.kg).toFixed(1) : ''}`).join('\n');

    function sheetWorkout(prefill) {
        const pf = prefill || {};
        const opts = Object.keys(TRACKS).map(k => `<optgroup label="${TRACKS[k].name}">${ACTIVITIES.filter(a => a.track === k).map(a => `<option value="${a.id}" ${a.id === (pf.activity || 'weights') ? 'selected' : ''}>${a.icon} ${esc(a.name)}</option>`).join('')}</optgroup>`).join('');
        openSheet(pf.finish ? 'Save workout' : 'Log a workout', `
            ${field('Activity', `<select name="activity">${opts}</select>`)}
            <div class="two">${field('Minutes', `<input name="minutes" type="number" inputmode="numeric" min="1" max="600" value="${pf.minutes || 30}" required>`)}${field('Intensity', `<select name="intensity">${[1, 2, 3].map(i => `<option value="${i}" ${(pf.intensity || 2) === i ? 'selected' : ''}>${INTENSITY[i].name}</option>`).join('')}</select>`)}</div>
            ${pf.finish ? '' : field('When', `<input name="when" type="datetime-local" value="${nowLocal()}" max="${nowLocal()}">`)}
            ${field(`Sets (optional, one per line, weight in ${wUnit()})`, `<textarea name="sets" rows="4" placeholder="Bench press 8 x 60&#10;Squat 3x5x100&#10;Pull-up 10">${esc(fmtSets(pf.sets))}</textarea>`)}
            ${field('Notes', `<input name="notes" maxlength="120" placeholder="How did it feel?" value="${esc(pf.notes || '')}">`)}
            <p class="form-msg" hidden></p>
            <button class="btn primary wide">Save workout</button>`, fd => {
            const minutes = clamp(Math.round(num(fd.minutes)), 1, 600);
            const at = pf.finish ? pf.start : (fd.when ? new Date(fd.when).getTime() : Date.now() - minutes * 6e4);
            if (!Number.isFinite(at) || at > Date.now() + 6e4) throw new Error('Pick a time that isn\'t in the future.');
            const a = ACT[fd.activity] || ACT.weights;
            const before = computeStats().tracks[a.track];
            const sets = parseSets(fd.sets);
            const prBefore = sets.length ? liftStats().best : {};
            const rec = { id: uid(), kind: 'workout', at, day: dayKey(at), activity: a.id, track: a.track, minutes, intensity: clamp(+fd.intensity || 2, 1, 3), notes: (fd.notes || '').trim().slice(0, 120) };
            if (sets.length) rec.sets = sets;
            const w = put(rec);
            const prs = sets.filter(x => x.kg > 0 && e1rm(x) > (prBefore[x.ex.toLowerCase()] || 0) + 0.01).map(x => x.ex);
            if (pf.finish) { session = null; saveSession(); }
            const after = computeStats();
            const g = after.gains[w.id];
            if (after.tracks[a.track].level > before.level) levelUp(a.track, after.tracks[a.track].level);
            else toast(`${TRACKS[a.track].name} +${g.gain} XP${g.inWindow ? '' : ' (recovering — 35%)'}${prs.length ? ` · 🏆 PR: ${[...new Set(prs)].slice(0, 2).join(', ')}` : ''}`);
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
            <div class="two">${field(`Goal weight (${wUnit()}, optional)`, `<input name="goalW" type="number" inputmode="decimal" step="0.1" value="${p.goalKg ? kgShow(p.goalKg) : ''}">`)}<div></div></div>
            <p class="lbl">Weekly plan — sessions per week</p>
            <div class="three">${field('💪 Strength', `<input name="planS" type="number" min="0" max="14" value="${plan().strength}">`)}${field('🫀 Cardio', `<input name="planC" type="number" min="0" max="14" value="${plan().cardio}">`)}${field('🎯 Focus', `<input name="planF" type="number" min="0" max="14" value="${plan().focus}">`)}</div>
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
                goalKg: (() => { const g = toKg(fd.goalW); return g >= 20 && g <= 320 ? Math.round(g * 10) / 10 : undefined; })(),
                plan: { strength: clamp(Math.round(num(fd.planS, 3)), 0, 14), cardio: clamp(Math.round(num(fd.planC, 2)), 0, 14), focus: clamp(Math.round(num(fd.planF, 3)), 0, 14) },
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

    function sheetAccount() {
        if (!cloud.enabled) return openSheet('Account', '<p class="note">Accounts are switched off on this copy of WebDesks Fitness. Your log is saved in this browser.</p>', () => {});
        if (cloud.user) {
            const st = { syncing: 'Saving…', synced: `Saved ${cloud.lastSync ? 'at ' + timeLabel(cloud.lastSync) : ''}`, offline: 'Offline — will save when you reconnect', error: 'Couldn\'t save just now — will retry', setup: 'Cloud save isn\'t switched on for Fitness yet (database table missing). Your log is safe on this device.', idle: 'Ready' }[cloud.status] || '';
            const pr = cloud.profile || {};
            return openSheet('Your account', `
                <div class="acct"><span class="avatar big">${esc(pr.avatar_emoji || '💪')}</span><div><b>${esc(pr.display_name || P().name || 'WebDesks member')}</b><small>${esc(cloud.user.email || '')}</small></div></div>
                <p class="sync ${cloud.status}">☁️ ${esc(st)}</p>
                <p class="note">Your workouts, meals, tasks, sleep and weight are saved to your WebDesks account and follow you to any device. Signing out also signs you out of WebDesks on this browser.</p>
                <a class="btn wide" href="/tools/daily-planner">Open my Desk</a>
                <button type="button" class="btn wide" data-act="syncnow">↻ Sync now</button>
                <button class="btn ghost wide" name="do" value="out">Sign out</button>`, async fd => {
                if (fd.do !== 'out') return false;
                await cloud.signOut();
            });
        }
        const next = encodeURIComponent('/fitness/');
        return openSheet('Save your progress', `
            <p class="note">Sign in with your free <b>WebDesks</b> account to save your workouts, meals, tasks, sleep and weight and pick up on any device. ${all().length ? 'What you\'ve logged on this device is kept and added to your account.' : ''}</p>
            <a class="btn primary wide" href="/login?next=${next}">Sign in</a>
            <a class="btn wide" href="/login?mode=signup&amp;next=${next}">Create a free account</a>
            <p class="fine">One account for WebDesks and Fitness. By continuing you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>`, () => false);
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
        sheetWorkout({ finish: true, start: session.start, minutes: mins, activity: session.activity, intensity: session.intensity, sets: session.sets || [], notes: r ? `${r.name}${done ? ` (${done}/${r.steps.length} steps)` : ''}` : '' });
    }

    // ── Shell ──────────────────────────────────────────────────
    const TABS = [['home', 'Home', '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'], ['train', 'Train', '<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>'], ['food', 'Food', '<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8M3 3v8a2 2 0 0 0 2 2M17 3c-2 2-2 6 0 8v10"/>'], ['tasks', 'Tasks', '<path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>'], ['body', 'Body', '<circle cx="12" cy="5" r="2"/><path d="M5 9h14M12 9v6M9 21l3-6 3 6"/>'], ['progress', 'Progress', '<path d="M3 20h18M6 16v-5M11 16V8M16 16v-3M21 4l-6 6-3-3-5 5"/>']];
    function render() {
        const views = { home: viewHome, train: viewTrain, food: viewFood, tasks: viewTasks, body: viewBody, progress: viewProgress };
        const v = $('#view'), y = v.scrollTop, same = v.dataset.tab === ui.tab;
        v.innerHTML = views[ui.tab]();
        v.dataset.tab = ui.tab;
        v.scrollTop = same ? y : 0;
        $('#tabs').innerHTML = TABS.map(([id, label, path]) => `<button data-act="tab" data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg><span>${label}</span>${id === 'train' && session ? '<i class="badge"></i>' : ''}</button>`).join('');
        renderAvatar();
        writeSummary();
        document.title = `${{ home: 'Fitness', train: 'Train', food: 'Food', tasks: 'Tasks', body: 'Body', progress: 'Progress' }[ui.tab]} · WebDesks Fitness`;
        renderRail();
    }
    // A small summary for the WebDesks dashboard (hub.js reads `wdfit_summary`).
    function writeSummary() {
        try {
            const st = computeStats(), t = today(), n = dayNutrition(t);
            const weekAgo = addDays(t, -6);
            const sum = {
                t: Date.now(),
                tracks: Object.fromEntries(Object.entries(st.tracks).map(([k, s]) => [k, { level: s.level, progress: +s.progress.toFixed(3), open: s.open, xp: s.xp }])),
                openTracks: Object.entries(st.tracks).filter(([, s]) => s.open).map(([k]) => TRACKS[k].name),
                streak: activeStreak(),
                week: all('workout').filter(w => w.day >= weekAgo).length,
                // Workout minutes per week, oldest first (last 8 weeks) — for the profile page widget.
                weeks: Array.from({ length: 8 }, (_, i) => { const hi = addDays(t, -7 * (7 - i)), lo = addDays(hi, -6); return Math.round(sum(all('workout').filter(w => w.day >= lo && w.day <= hi), w => w.minutes)); }),
                today: { eaten: n.eaten, budget: n.budget, protein: n.protein }
            };
            if (!all().length) { localStorage.removeItem('wdfit_summary'); return; }
            localStorage.setItem('wdfit_summary', JSON.stringify(sum));
        } catch (e) {}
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
            csv: () => exportCsv(),
            addset: () => {
                const ex = ($('#set-ex').value || '').trim().slice(0, 40), reps = Math.round(num($('#set-reps').value)), w = num($('#set-kg').value, 0);
                if (!ex || !(reps > 0)) { toast('Add an exercise and reps'); return; }
                session.sets = [...(session.sets || []), { ex, reps: clamp(reps, 1, 500), kg: Math.round(clamp(unitKg(w), 0, 1000) * 100) / 100 }].slice(0, 60);
                Object.assign(session, { lastEx: ex, lastReps: reps, lastKg: w || '' });
                saveSession(); render();
                if (navigator.vibrate) navigator.vibrate(12);
            },
            delset: () => { session.sets.splice(+b.dataset.i, 1); saveSession(); render(); },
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
    // Keyboard shortcuts (handy on desktop): 1–6 tabs, M meal, W workout, S sleep, + water. Enter adds a set.
    document.addEventListener('keydown', e => {
        const a = document.activeElement;
        if (a && (a.id === 'set-reps' || a.id === 'set-kg' || a.id === 'set-ex') && e.key === 'Enter') { e.preventDefault(); const b = document.querySelector('[data-act="addset"]'); b && b.click(); return; }
        if (e.metaKey || e.ctrlKey || e.altKey || !$('#sheet').hidden) return;
        if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
        const k = e.key.toLowerCase();
        if (/^[1-6]$/.test(k)) { ui.tab = TABS[+k - 1][0]; try { localStorage.setItem('wdfit_tab', ui.tab); } catch (x) {} render(); }
        else if (k === 'm') sheetMeal();
        else if (k === 'w') sheetWorkout();
        else if (k === 's') sheetSleep();
        else if (k === '+' || k === '=') { const d = today(); put({ id: 'water-' + d, kind: 'water', day: d, glasses: waterOn(d) + 1 }); toast(`💧 ${waterOn(d)} / ${targets().water} glasses`); render(); }
        else return;
        e.preventDefault();
    });
    // Crossing the desktop breakpoints changes what's drawn (rail, layout).
    [matchMedia('(min-width: 1280px)'), matchMedia('(min-width: 960px)')].forEach(mq => mq.addEventListener('change', () => render()));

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
        wipe: () => { S = blank(); session = null; saveSession(); persist(); try { localStorage.removeItem('wdfit_summary'); } catch (e) {} render(); },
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
    // Back from /login: say so and tidy the URL.
    const params = new URLSearchParams(location.search);
    if (params.has('signedin')) {
        params.delete('signedin');
        history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash);
        setTimeout(() => toast('Signed in — syncing your progress…'), 400);
    }
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

    window.wdFitness = { computeStats, targets, challenges, state: () => S };
})();
