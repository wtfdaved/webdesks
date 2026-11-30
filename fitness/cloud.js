// ═══════════════════════════════════════════════════════════════
// WebDesks Fitness — accounts and cloud save (Supabase)
//
// Local-first: the app always reads and writes localStorage. When someone
// signs in with their WebDesks account, their log is mirrored into one row
// of public.fitness_data (supabase/migrations/20261130120000_fitness.sql).
//
// - Every item and the profile carry `t` (epoch ms). A sync merges local and
//   cloud per item, newest wins; deletions are tombstones.
// - Writes use optimistic concurrency on `version`, retrying on a clash.
// - It runs on webdesks.app/fitness/ and shares the main app's session key
//   (`sb-webdesks-auth`): anyone signed in to WebDesks is signed in here.
//   Sign-in and sign-up happen on /login, which sends people back here.
// - Signing out saves the log, clears this browser's copy, then hands off to
//   WebDesks' own sign-out so the Desk is saved and cleared too.
// ═══════════════════════════════════════════════════════════════

(() => {
    const CFG = window.WDFIT_CONFIG || {};
    const ENABLED = !!(CFG.supabaseUrl && CFG.anonKey);
    const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js';
    const TABLE = 'fitness_data';
    const PUSH_DELAY = 2500;
    const PULL_EVERY = 5 * 60 * 1000;
    const TOMBSTONE_DAYS = 60;

    // ── Merge (pure) ────────────────────────────────────────────
    const newer = (a, b) => ((a && a.t) || 0) >= ((b && b.t) || 0) ? a : b;
    function merge(local, remote) {
        const out = { profile: newer(local.profile || {}, (remote && remote.profile) || {}), items: {} };
        const li = local.items || {}, ri = (remote && remote.items) || {};
        const cutoff = Date.now() - TOMBSTONE_DAYS * 864e5;
        new Set([...Object.keys(li), ...Object.keys(ri)]).forEach(id => {
            const it = li[id] && ri[id] ? newer(li[id], ri[id]) : (li[id] || ri[id]);
            if (it && !(it.del && it.t < cutoff)) out.items[id] = it;
        });
        return out;
    }
    // True when `b` is missing something `a` has (or has an older copy).
    function ahead(a, b) {
        if (((a.profile || {}).t || 0) > (((b || {}).profile || {}).t || 0)) return true;
        const bi = (b && b.items) || {};
        return Object.entries(a.items || {}).some(([id, it]) => !bi[id] || (it.t || 0) > (bi[id].t || 0));
    }

    const loadScript = src => new Promise((res, rej) => {
        if (window.supabase && window.supabase.createClient) return res();
        const s = document.createElement('script');
        s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new Error('Could not load the sign-in library'));
        document.head.appendChild(s);
    });

    const missingTable = e => e && (e.code === 'PGRST205' || e.code === '42P01' || /fitness_data/.test(e.message || '') && /not find|does not exist/i.test(e.message || ''));

    // `store` is provided by app.js: get(), replace(data, {remote}), wipe(), onStatus(), toast().
    window.FitCloud = function (store) {
        let sb = null, user = null, profile = null;
        let status = ENABLED ? 'idle' : 'off';  // off | idle | syncing | synced | offline | setup | error
        let lastSync = 0, version = null, hasRow = false;
        let pushTimer = null, running = null, again = false, setupDone = false;

        const setStatus = s => { status = s; store.onStatus(); };

        async function client() {
            if (sb) return sb;
            await loadScript(SDK);
            sb = window.supabase.createClient(CFG.supabaseUrl, CFG.anonKey, {
                auth: { storageKey: 'sb-webdesks-auth', flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
            });
            sb.auth.onAuthStateChange((event, session) => {
                if (event === 'SIGNED_OUT' && user) {
                    // Ended elsewhere (WebDesks sign-out, revoked). The cloud copy is safe.
                    user = null; profile = null; version = null; hasRow = false;
                    store.wipe();
                    setStatus('idle');
                    store.toast('Signed out. Your log is saved to your account.');
                } else if (event === 'SIGNED_IN' && session && !user) {
                    claim(session.user);
                }
            });
            return sb;
        }

        async function loadProfile() {
            try {
                const { data } = await sb.from('profiles').select('display_name, avatar_emoji').eq('id', user.id).maybeSingle();
                profile = data || null;
                store.onStatus();
            } catch (e) { /* optional */ }
        }

        async function claim(u) {
            user = { id: u.id, email: u.email };
            const s = store.get();
            if (s.owner && s.owner !== u.id) store.wipe();   // someone else's copy on this browser
            store.setOwner(u.id);                           // guest entries move into the account
            loadProfile();
            await sync();
        }

        async function init() {
            if (!ENABLED) { store.onStatus(); return; }
            try {
                await client();
                const { data } = await sb.auth.getSession();
                if (data && data.session) await claim(data.session.user);
                else if (store.get().owner) { store.wipe(); store.onStatus(); }
            } catch (e) {
                setStatus(navigator.onLine ? 'error' : 'offline');
            }
            setInterval(() => { if (user && !document.hidden) sync(); }, PULL_EVERY);
            document.addEventListener('visibilitychange', () => { if (!document.hidden && user && Date.now() - lastSync > 30000) sync(); });
            window.addEventListener('online', () => user && sync());
            window.addEventListener('pagehide', () => { if (pushTimer && user) { clearTimeout(pushTimer); sync(); } });
        }

        async function syncOnce() {
            const local = store.get();
            const { data: row, error } = await sb.from(TABLE).select('data, version').eq('user_id', user.id).maybeSingle();
            if (error) throw error;
            hasRow = !!row; version = row ? row.version : null;
            const remote = row ? row.data : null;
            const merged = merge(local, remote);
            if (remote && ahead(remote, local)) store.replace(merged, { remote: true });
            if (!row || ahead(merged, remote)) {
                if (!row) {
                    const { error: e2 } = await sb.from(TABLE).insert({ user_id: user.id, data: merged, version: 1 });
                    if (e2) { if (e2.code === '23505') return false; throw e2; }   // another device created it first
                    version = 1; hasRow = true;
                } else {
                    const { data: upd, error: e3 } = await sb.from(TABLE).update({ data: merged, version: version + 1 })
                        .eq('user_id', user.id).eq('version', version).select('version');
                    if (e3) throw e3;
                    if (!upd || !upd.length) return false;          // someone saved in between
                    version = upd[0].version;
                }
                if (ahead(merged, store.get()) || ahead(store.get(), merged)) { /* local changed during push: next round */ again = true; }
            }
            return true;
        }

        async function sync() {
            if (!user || !sb) return;
            if (running) { again = true; return running; }
            clearTimeout(pushTimer); pushTimer = null;
            running = (async () => {
                setStatus('syncing');
                try {
                    let ok = false;
                    for (let i = 0; i < 4 && !ok; i++) ok = await syncOnce();
                    lastSync = Date.now();
                    setupDone = true;
                    setStatus(ok ? 'synced' : 'error');
                } catch (e) {
                    if (missingTable(e)) setStatus('setup');
                    else setStatus(navigator.onLine ? 'error' : 'offline');
                    console.warn('[fitness sync]', e);
                }
            })();
            await running;
            running = null;
            if (again) { again = false; schedule(); }
        }

        function schedule() {
            if (!user) return;
            clearTimeout(pushTimer);
            pushTimer = setTimeout(sync, PUSH_DELAY);
        }

        async function signOut() {
            if (!sb || !user) return;
            try { await sync(); } catch (e) {}
            // Clear the fitness copy, then let WebDesks save the Desk and sign out.
            user = null;
            store.wipe();
            location.href = '/tools/daily-planner?signout';
        }

        return {
            enabled: ENABLED,
            init, sync, schedule, signOut,
            get user() { return user; },
            get profile() { return profile; },
            get status() { return status; },
            get lastSync() { return lastSync; },
            get everSynced() { return setupDone; }
        };
    };
    window.FitCloud.merge = merge;
})();
