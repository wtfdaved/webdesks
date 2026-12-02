// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — accounts and cloud save (Supabase)
//
// Studio is for signed-in WebDesks members. It shares the main app's
// session (`sb-webdesks-auth`), so anyone signed in to WebDesks is signed in
// here; sign-in happens on /login?next=/studio/.
//
// Local-first: designs are saved to IndexedDB on every change. For members,
// each design's JSON is mirrored to the private `studio` storage bucket at
// <user id>/<design id>.json, with a small index row in public.studio_designs
// (title, size, thumbnail, updated_at) — see
// supabase/migrations/20261203120000_studio.sql. Newest copy wins.
// Video projects stay on the device (their media files are too big to sync).
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    const MAIN = window.WEBDESKS_SUPABASE || {};
    const ENABLED = !!(MAIN.url && MAIN.anonKey);
    const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js';
    const BUCKET = 'studio', TABLE = 'studio_designs';

    let sb = null;
    const C = S.cloud = { user: null, profile: null, status: ENABLED ? 'idle' : 'off', ready: false, setup: true };
    const listeners = new Set();
    C.on = fn => listeners.add(fn);
    const setStatus = s => { C.status = s; listeners.forEach(f => { try { f(s); } catch (e) { } }); };

    const missing = e => e && (e.code === 'PGRST205' || e.code === '42P01' || /studio_designs|Bucket not found|bucket/i.test(e.message || '') && /not find|does not exist|not found/i.test(e.message || ''));

    async function client() {
        if (sb) return sb;
        await S.loadScript(SDK);
        sb = window.supabase.createClient(MAIN.url, MAIN.anonKey, {
            auth: { storageKey: 'sb-webdesks-auth', flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
        });
        sb.auth.onAuthStateChange((event) => {
            if (event === 'SIGNED_OUT' && C.user) location.reload();
        });
        return sb;
    }

    // Quick check without the SDK so the wall or the app shows instantly.
    C.hasStoredSession = () => {
        try { const v = JSON.parse(localStorage.getItem('sb-webdesks-auth') || 'null'); return !!(v && (v.access_token || (v.currentSession && v.currentSession.access_token))); } catch (e) { return false; }
    };

    // → user or null
    C.init = async () => {
        if (!ENABLED) return null;
        try {
            await client();
            const { data } = await sb.auth.getSession();
            if (!data || !data.session) return null;
            C.user = { id: data.session.user.id, email: data.session.user.email };
            sb.from('profiles').select('display_name, avatar_emoji').eq('id', C.user.id).maybeSingle()
                .then(({ data }) => { C.profile = data || null; setStatus(C.status); }).catch(() => { });
            setStatus('synced');
            return C.user;
        } catch (e) {
            if (C.hasStoredSession() && !navigator.onLine) {
                // Offline with a saved session: open Studio on the device copy.
                try { const v = JSON.parse(localStorage.getItem('sb-webdesks-auth')); C.user = { id: v.user.id, email: v.user.email }; setStatus('offline'); return C.user; } catch (e2) { }
            }
            throw e;
        }
    };

    C.signOut = async () => {
        try { await client(); await sb.auth.signOut(); } catch (e) { }
        location.href = '/';
    };

    // ── Design sync ─────────────────────────────────────────────
    const pending = new Map();
    let flushing = false;

    // Queue a design to upload (debounced by the caller's save).
    C.push = (design) => {
        if (!C.user || design.kind === 'video' || !C.setup) return;
        pending.set(design.id, design);
        clearTimeout(C._t);
        C._t = setTimeout(flush, 1500);
    };
    async function flush() {
        if (flushing || !pending.size || !C.user) return;
        flushing = true; setStatus('syncing');
        try {
            await client();
            for (const [id, d] of Array.from(pending)) {
                pending.delete(id);
                const body = JSON.stringify({ v: 1, id: d.id, title: d.title, w: d.w, h: d.h, pages: d.pages, source: d.source || null, updatedAt: d.updatedAt });
                const path = `${C.user.id}/${d.id}.json`;
                const up = await sb.storage.from(BUCKET).upload(path, new Blob([body], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' });
                if (up.error) throw up.error;
                const row = { id: d.id, user_id: C.user.id, title: (d.title || 'Untitled design').slice(0, 200), kind: d.kind || 'design', width: d.w, height: d.h, thumb: (d.thumb || '').length < 120000 ? d.thumb || null : null, pages: (d.pages || []).length, bytes: body.length, updated_ms: d.updatedAt, deleted: false };
                const { error } = await sb.from(TABLE).upsert(row);
                if (error) throw error;
            }
            setStatus('synced');
        } catch (e) {
            if (missing(e)) { C.setup = false; setStatus('setup'); }
            else { setStatus(navigator.onLine ? 'error' : 'offline'); console.warn('[studio] cloud save', e); }
        } finally {
            flushing = false;
            if (pending.size) setTimeout(flush, 4000);
        }
    }
    C.flush = flush;
    window.addEventListener('pagehide', () => { if (pending.size) flush(); });
    window.addEventListener('online', () => { if (pending.size) flush(); });

    // Index of cloud designs: [{id, title, width, height, thumb, updated_ms, deleted}]
    C.list = async () => {
        if (!C.user) return [];
        try {
            await client();
            const { data, error } = await sb.from(TABLE).select('id, title, kind, width, height, thumb, pages, updated_ms, deleted').eq('user_id', C.user.id).order('updated_ms', { ascending: false }).limit(500);
            if (error) throw error;
            C.setup = true;
            return data || [];
        } catch (e) {
            if (missing(e)) { C.setup = false; setStatus('setup'); } else setStatus(navigator.onLine ? 'error' : 'offline');
            return [];
        }
    };

    C.fetchDesign = async (id) => {
        await client();
        const { data, error } = await sb.storage.from(BUCKET).download(`${C.user.id}/${id}.json`);
        if (error) throw error;
        return JSON.parse(await data.text());
    };

    C.remove = async (id) => {
        if (!C.user || !C.setup) return;
        try {
            await client();
            await sb.from(TABLE).update({ deleted: true, updated_ms: Date.now(), thumb: null }).eq('id', id).eq('user_id', C.user.id);
            await sb.storage.from(BUCKET).remove([`${C.user.id}/${id}.json`]);
        } catch (e) { console.warn('[studio] cloud delete', e); }
    };

    // Brand kit travels as one small file.
    C.pushBrand = async (brand) => {
        if (!C.user || !C.setup) return;
        try {
            await client();
            const slim = Object.assign({}, brand, { logos: (brand.logos || []).filter(l => (l.url || '').length < 400000) });
            await sb.storage.from(BUCKET).upload(`${C.user.id}/brand.json`, new Blob([JSON.stringify(slim)], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' });
        } catch (e) { }
    };
    C.pullBrand = async () => {
        if (!C.user || !C.setup) return null;
        try {
            await client();
            const { data, error } = await sb.storage.from(BUCKET).download(`${C.user.id}/brand.json`);
            if (error) return null;
            return JSON.parse(await data.text());
        } catch (e) { return null; }
    };

    C.label = () => ({
        off: 'Saved on this device', idle: 'Saved', syncing: 'Saving…', synced: 'Saved to your account',
        offline: 'Offline — saved on this device', error: 'Cloud save failed — saved on this device',
        setup: 'Saved on this device (cloud save not set up yet)'
    }[C.status] || 'Saved');
})();
