// ═══════════════════════════════════════════════════════════════
// WebDesks Vault — end-to-end encryption for Circle and Cut.
//
// Nothing a member writes in Circle (people, conversations, journal) or the
// project files of Cut ever leaves the browser unencrypted, and the server
// never sees a key that can read them.
//
//   vault password ──Argon2id (64 MiB, 3 passes)──▶ key-encryption key
//                                                       │ AES-256-GCM
//   random 256-bit data key ◀── unwrap ─────────────────┘
//        │ AES-256-GCM, fresh 96-bit IV per write, record id + user id
//        │ bound in as associated data, plaintext padded to 256-byte steps
//        ▼
//   "v1.<iv>.<ciphertext>"  → IndexedDB on this device + public.vault_items
//
// A one-time recovery code (125 random bits) wraps the same data key, so a
// forgotten vault password can be replaced without losing anything. The
// header with the salts and wrapped keys lives in public.vaults. Row-level
// security keeps rows to their owner and, once two-step verification is on,
// requires a session that passed it (aal2). See
// supabase/migrations/20261204120000_vault_circle_cut.sql.
//
// The unlocked key is a non-extractable CryptoKey kept in memory only. The
// vault locks itself after a period of inactivity by reloading the page,
// which throws away every decrypted record.
// ═══════════════════════════════════════════════════════════════
(() => {
    const K = window.K;
    const V = window.WDVault = { key: null, header: null, remote: 'unknown', ready: false };
    const enc = new TextEncoder(), dec = new TextDecoder();
    const KDF = { alg: 'argon2id', m: 65536, t: 3, p: 1 }; // KiB, passes, lanes
    const ARGON = '/secure/vendor/argon2.umd.min.js';
    const listeners = {};
    V.on = (ev, fn) => (listeners[ev] = listeners[ev] || new Set()).add(fn);
    const emit = (ev, x) => (listeners[ev] || []).forEach(f => { try { f(x); } catch (e) { console.error(e); } });

    // ── Encoding ───────────────────────────────────────────────
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
    const unb64 = s => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
    const rand = n => crypto.getRandomValues(new Uint8Array(n));
    V.b64 = b64; V.unb64 = unb64;

    // ── Key derivation ─────────────────────────────────────────
    async function derive(secret, salt, kdf) {
        await K.loadScript(ARGON);
        const raw = await window.hashwasm.argon2id({ password: secret.normalize('NFKC'), salt, parallelism: kdf.p, iterations: kdf.t, memorySize: kdf.m, hashLength: 32, outputType: 'binary' });
        const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
        raw.fill(0);
        return key;
    }
    async function wrap(raw, secret, label, uid) {
        const salt = rand(16), iv = rand(12);
        const kek = await derive(secret, salt, KDF);
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`wdvault|v1|${uid}|${label}`) }, kek, raw));
        return { kdf: Object.assign({}, KDF, { salt: b64(salt) }), iv: b64(iv), ct: b64(ct) };
    }
    // → raw data key bytes, or throws on a wrong secret (GCM tag fails).
    async function unwrap(w, secret, label, uid) {
        const kek = await derive(secret, unb64(w.kdf.salt), w.kdf);
        return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv), additionalData: enc.encode(`wdvault|v1|${uid}|${label}`) }, kek, unb64(w.ct)));
    }
    const importData = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

    // Recovery code: 25 Crockford base-32 characters (125 bits) in 5 groups.
    const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    function newRecovery() {
        const r = rand(25);
        const s = Array.from(r, x => ALPHA[x & 31]).join('');
        return s.match(/.{5}/g).join('-');
    }
    const normRecovery = s => String(s || '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');

    // ── Records ────────────────────────────────────────────────
    // Plaintext is padded to the next 256 bytes so sizes say little.
    V.seal = async (app, id, data) => {
        const body = enc.encode(JSON.stringify(data));
        const total = Math.ceil((body.length + 4) / 256) * 256;
        const pt = new Uint8Array(total);
        new DataView(pt.buffer).setUint32(0, body.length);
        pt.set(body, 4);
        const iv = rand(12);
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`wdvault|v1|${V.uid}|${app}|${id}`) }, V.key, pt));
        pt.fill(0);
        return 'v1.' + b64(iv) + '.' + b64(ct);
    };
    V.open = async (app, id, blob) => {
        const [v, iv, ct] = blob.split('.');
        if (v !== 'v1') throw new Error('Unknown format');
        const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(`wdvault|v1|${V.uid}|${app}|${id}`) }, V.key, unb64(ct)));
        const n = new DataView(pt.buffer).getUint32(0);
        const out = JSON.parse(dec.decode(pt.subarray(4, 4 + n)));
        pt.fill(0);
        return out;
    };

    // ── Local store (IndexedDB, ciphertext only) ───────────────
    let db = null;
    const idb = (store, mode, fn) => new Promise((res, rej) => {
        const tx = db.transaction(store, mode); const st = tx.objectStore(store);
        let out; const r = fn(st);
        if (r) r.onsuccess = () => { out = r.result; };
        tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    });
    const openDb = uid => new Promise((res, rej) => {
        const r = indexedDB.open('wdvault-' + uid, 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta'); const it = d.createObjectStore('items', { keyPath: 'id' }); it.createIndex('app', 'app'); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const metaGet = k => idb('meta', 'readonly', s => s.get(k));
    const metaSet = (k, v) => idb('meta', 'readwrite', s => s.put(v, k));

    // ── Server ─────────────────────────────────────────────────
    const missing = e => e && (e.code === 'PGRST205' || e.code === '42P01' || /vault/i.test(e.message || '') && /not find|does not exist|schema cache/i.test(e.message || ''));
    async function remoteHeader() {
        if (!K.online) { V.remote = 'offline'; return null; }
        try {
            const sb = await K.client();
            const { data, error } = await sb.from('vaults').select('header, updated_ms').eq('user_id', V.uid).maybeSingle();
            if (error) throw error;
            V.remote = 'ok';
            return data ? Object.assign({}, data.header, { updated_ms: data.updated_ms }) : null;
        } catch (e) {
            V.remote = missing(e) ? 'setup' : (navigator.onLine ? 'error' : 'offline');
            if (V.remote === 'error') console.warn('[vault] header', e);
            return null;
        }
    }
    async function saveHeader(h) {
        h.updated_ms = Date.now();
        V.header = h;
        await metaSet('header', h);
        if (V.remote !== 'ok') return;
        const sb = await K.client();
        const body = Object.assign({}, h); delete body.updated_ms;
        const { error } = await sb.from('vaults').upsert({ user_id: V.uid, header: body, updated_ms: h.updated_ms });
        if (error) { console.warn('[vault] save header', error); K.toast('Couldn’t save the vault to your account — it’s safe on this device.', 4000); }
    }

    // Open the vault store for this member. → 'new' | 'locked'
    V.init = async uid => {
        V.uid = uid;
        db = await openDb(uid);
        const local = await metaGet('header');
        const remote = await remoteHeader();
        if (remote && (!local || remote.kid !== local.kid || (remote.updated_ms || 0) >= (local.updated_ms || 0))) {
            if (local && remote.kid !== local.kid) {
                // Another device made the account's vault first: this device's
                // copy belonged to a vault that never reached the server.
                await idb('items', 'readwrite', s => s.clear());
                await metaSet('cursor', 0);
            }
            V.header = remote; await metaSet('header', remote);
        } else if (local) {
            V.header = local;
            // Made while the server wasn't set up yet: send it up now.
            if (!remote && V.remote === 'ok') await saveHeader(local);
        }
        V.ready = true;
        return V.header ? 'locked' : 'new';
    };

    // ── Create / unlock / change ───────────────────────────────
    // → recovery code (show once)
    V.create = async password => {
        const raw = rand(32), recovery = newRecovery();
        const h = { v: 1, kid: K.uid(), created: Date.now(), pw: await wrap(raw, password, 'password', V.uid), rc: await wrap(raw, normRecovery(recovery), 'recovery', V.uid) };
        V.key = await importData(raw); raw.fill(0);
        await saveHeader(h);
        afterUnlock();
        return recovery;
    };
    const FAIL_KEY = () => 'wdvault_fail_' + V.uid;
    V.waitTime = () => { try { const f = JSON.parse(localStorage.getItem(FAIL_KEY()) || '{}'); return Math.max(0, (f.until || 0) - Date.now()); } catch (e) { return 0; } };
    function failed() {
        let f = {}; try { f = JSON.parse(localStorage.getItem(FAIL_KEY()) || '{}'); } catch (e) { }
        f.n = (f.n || 0) + 1;
        if (f.n >= 5) f.until = Date.now() + Math.min(15 * 60e3, 30e3 * 2 ** (f.n - 5));
        localStorage.setItem(FAIL_KEY(), JSON.stringify(f));
    }
    V.unlock = async password => {
        if (V.waitTime()) throw new Error('wait');
        let raw;
        try { raw = await unwrap(V.header.pw, password, 'password', V.uid); }
        catch (e) { failed(); throw new Error('wrong'); }
        localStorage.removeItem(FAIL_KEY());
        V.key = await importData(raw); raw.fill(0);
        afterUnlock();
    };
    // Recovery code → sets a new vault password and a new recovery code.
    V.recover = async (code, newPassword) => {
        if (V.waitTime()) throw new Error('wait');
        let raw;
        try { raw = await unwrap(V.header.rc, normRecovery(code), 'recovery', V.uid); }
        catch (e) { failed(); throw new Error('wrong'); }
        localStorage.removeItem(FAIL_KEY());
        const recovery = newRecovery();
        const h = Object.assign({}, V.header, { pw: await wrap(raw, newPassword, 'password', V.uid), rc: await wrap(raw, normRecovery(recovery), 'recovery', V.uid) });
        V.key = await importData(raw); raw.fill(0);
        await saveHeader(h);
        afterUnlock();
        return recovery;
    };
    V.changePassword = async (current, next) => {
        let raw;
        try { raw = await unwrap(V.header.pw, current, 'password', V.uid); } catch (e) { throw new Error('wrong'); }
        const h = Object.assign({}, V.header, { pw: await wrap(raw, next, 'password', V.uid) });
        raw.fill(0);
        await saveHeader(h);
    };
    V.newRecoveryCode = async current => {
        let raw;
        try { raw = await unwrap(V.header.pw, current, 'password', V.uid); } catch (e) { throw new Error('wrong'); }
        const recovery = newRecovery();
        const h = Object.assign({}, V.header, { rc: await wrap(raw, normRecovery(recovery), 'recovery', V.uid) });
        raw.fill(0);
        await saveHeader(h);
        return recovery;
    };
    V.lock = () => { V.key = null; emit('lock'); location.reload(); };

    // Password strength: rough entropy estimate. → { score 0–4, label, ok }
    V.strength = pw => {
        if (!pw) return { score: 0, label: '', ok: false };
        let pool = 0;
        if (/[a-z]/.test(pw)) pool += 26; if (/[A-Z]/.test(pw)) pool += 26; if (/\d/.test(pw)) pool += 10; if (/[^\w]/.test(pw)) pool += 33; if (/\s/.test(pw)) pool += 1;
        let bits = pw.length * Math.log2(Math.max(pool, 2));
        if (/^(.)\1+$/.test(pw) || /password|qwerty|123456|letmein|webdesks/i.test(pw)) bits = Math.min(bits, 20);
        const score = bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
        return { score, bits: Math.round(bits), label: ['', 'Weak', 'Fair', 'Strong', 'Very strong'][score], ok: pw.length >= 10 && score >= 2 };
    };

    // ── Auto-lock ──────────────────────────────────────────────
    const LOCK_KEY = () => 'wdvault_lock_' + V.uid;
    V.lockMinutes = () => +(localStorage.getItem(LOCK_KEY()) || 10);
    V.setLockMinutes = m => localStorage.setItem(LOCK_KEY(), String(m));
    let last = Date.now(), lockTimer = null;
    function afterUnlock() {
        const bump = () => { last = Date.now(); };
        ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(e => window.addEventListener(e, bump, { passive: true, capture: true }));
        clearInterval(lockTimer);
        lockTimer = setInterval(() => {
            const m = V.lockMinutes();
            if (m > 0 && Date.now() - last > m * 60e3 && !V.busy) V.lock();
        }, 10e3);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) { const m = V.lockMinutes(); if (m > 0 && Date.now() - last > m * 60e3 && !V.busy) V.lock(); } });
        emit('unlock');
        V.sync().catch(() => { });
    }

    // ── Items ──────────────────────────────────────────────────
    // Decrypted records for one app: [{...data, id}]
    V.all = async app => {
        const rows = await idb('items', 'readonly', s => s.index('app').getAll(app));
        const out = [];
        for (const r of rows || []) {
            if (r.deleted || !r.blob) continue;
            try { const d = await V.open(app, r.id, r.blob); d.id = r.id; d._ms = r.updated_ms; out.push(d); }
            catch (e) { console.warn('[vault] could not open', r.id); }
        }
        return out;
    };
    V.get = async (app, id) => {
        const r = await idb('items', 'readonly', s => s.get(id));
        if (!r || r.deleted || r.app !== app) return null;
        const d = await V.open(app, id, r.blob); d.id = id; d._ms = r.updated_ms; return d;
    };
    V.put = async (app, data) => {
        if (!V.key) throw new Error('locked');
        const id = data.id || K.uid();
        const clean = Object.assign({}, data); delete clean.id; delete clean._ms;
        const blob = await V.seal(app, id, clean);
        const row = { id, app, blob, updated_ms: Date.now(), deleted: false, dirty: true };
        await idb('items', 'readwrite', s => s.put(row));
        schedulePush();
        return id;
    };
    V.del = async (app, id) => {
        await idb('items', 'readwrite', s => s.put({ id, app, blob: null, updated_ms: Date.now(), deleted: true, dirty: true }));
        schedulePush();
    };

    // ── Sync (newest copy wins) ────────────────────────────────
    let pushT = null, syncing = false;
    const setStatus = s => { V.status = s; emit('status', s); };
    function schedulePush() { clearTimeout(pushT); pushT = setTimeout(() => V.sync().catch(() => { }), 1200); }
    V.sync = async () => {
        if (syncing || !V.key) return;
        if (V.remote !== 'ok') { setStatus(V.remote === 'setup' ? 'local' : 'offline'); return; }
        syncing = true; setStatus('syncing');
        try {
            const sb = await K.client();
            // Pull
            let cursor = (await metaGet('cursor')) || 0, changed = false;
            for (let page = 0; page < 50; page++) {
                const { data, error } = await sb.from('vault_items').select('id, app, blob, updated_ms, deleted').eq('user_id', V.uid).gt('updated_ms', cursor).order('updated_ms', { ascending: true }).limit(500);
                if (error) throw error;
                for (const r of data || []) {
                    const mine = await idb('items', 'readonly', s => s.get(r.id));
                    if (!mine || (!mine.dirty && r.updated_ms > mine.updated_ms) || (mine.dirty && r.updated_ms > mine.updated_ms)) {
                        await idb('items', 'readwrite', s => s.put({ id: r.id, app: r.app, blob: r.blob, updated_ms: r.updated_ms, deleted: r.deleted, dirty: false }));
                        changed = true;
                    }
                    cursor = Math.max(cursor, r.updated_ms);
                }
                if (!data || data.length < 500) break;
            }
            await metaSet('cursor', cursor);
            // Push
            const dirty = (await idb('items', 'readonly', s => s.getAll())).filter(r => r.dirty);
            for (let i = 0; i < dirty.length; i += 50) {
                const batch = dirty.slice(i, i + 50).map(r => ({ id: r.id, user_id: V.uid, app: r.app, blob: r.deleted ? null : r.blob, updated_ms: r.updated_ms, deleted: !!r.deleted }));
                const { error } = await sb.from('vault_items').upsert(batch);
                if (error) throw error;
                await idb('items', 'readwrite', s => { dirty.slice(i, i + 50).forEach(r => { r.dirty = false; s.put(r); }); });
            }
            setStatus('synced');
            if (changed) emit('change');
        } catch (e) {
            if (missing(e)) { V.remote = 'setup'; setStatus('local'); }
            else { console.warn('[vault] sync', e); setStatus(navigator.onLine ? 'error' : 'offline'); }
        } finally { syncing = false; }
    };
    window.addEventListener('online', () => { if (V.key) { K.online = true; if (V.remote === 'offline') V.remote = 'ok'; V.sync().catch(() => { }); } });
    setInterval(() => { if (V.key && !document.hidden) V.sync().catch(() => { }); }, 60e3);
    V.label = () => ({ syncing: 'Syncing…', synced: 'Encrypted & synced', local: 'Encrypted on this device', offline: 'Offline — encrypted on this device', error: 'Sync paused — encrypted on this device' }[V.status] || 'Encrypted');

    // Everything for one app as an encrypted backup file (still ciphertext).
    V.exportEncrypted = async () => {
        const rows = (await idb('items', 'readonly', s => s.getAll())).filter(r => !r.deleted).map(r => ({ id: r.id, app: r.app, blob: r.blob, updated_ms: r.updated_ms }));
        const h = Object.assign({}, V.header);
        return { format: 'webdesks-vault', v: 1, user: V.uid, exported: new Date().toISOString(), header: h, items: rows };
    };

    // ── Lock screen UI ─────────────────────────────────────────
    // Shows create / unlock / recover. Resolves once unlocked.
    V.screen = (opts = {}) => new Promise(resolve => {
        const name = opts.appName || 'Vault';
        const state = V.header ? 'locked' : 'new';
        const wrapEl = K.h(`<div class="gate vault-gate"><div class="gate-card glass narrow"></div></div>`);
        const card = K.$('.gate-card', wrapEl);
        document.body.appendChild(wrapEl);
        const pwField = (id, label, auto) => `<label class="lbl" for="${id}">${label}</label><div class="pw-wrap"><input class="inp" type="password" id="${id}" autocomplete="${auto}" spellcheck="false"><button type="button" class="icon-btn xs pw-eye" data-eye="${id}" aria-label="Show password">${K.I('eye', 'sm')}</button></div>`;
        const eyes = () => K.$$('[data-eye]', card).forEach(b => b.onclick = () => { const i = K.$('#' + b.dataset.eye, card); i.type = i.type === 'password' ? 'text' : 'password'; b.innerHTML = K.I(i.type === 'password' ? 'eye' : 'eye-off', 'sm'); });
        const meter = (inp, out) => inp.addEventListener('input', () => { const s = V.strength(inp.value); out.innerHTML = inp.value ? `<span class="meter m${s.score}"><i></i><i></i><i></i><i></i></span> ${s.label}${inp.value.length < 10 ? ' · 10+ characters' : ''}` : ''; });
        const done = () => { wrapEl.remove(); resolve(); };

        function showRecovery(code, then) {
            card.innerHTML = `<div class="shield-ico">${K.I('key-round', 'big')}</div><h1 class="h-sm">Save your recovery code</h1>
                <p class="lead">This is the only way back in if you forget your vault password. We can’t reset it for you — nobody but you can unlock your data.</p>
                <div class="recovery mono" id="rc">${K.esc(code)}</div>
                <div class="row gap"><button class="btn sm" id="rc-copy">${K.I('copy', 'sm')} Copy</button><button class="btn sm" id="rc-dl">${K.I('download', 'sm')} Download</button></div>
                <label class="check"><input type="checkbox" id="rc-ok"> I’ve saved it somewhere safe (a password manager or printed)</label>
                <button class="btn primary lg wide" id="rc-go" disabled>Continue</button>`;
            K.$('#rc-copy', card).onclick = () => navigator.clipboard.writeText(code).then(() => K.toast('Copied'));
            K.$('#rc-dl', card).onclick = () => K.download(new Blob([`WebDesks Vault recovery code\n\n${code}\n\nAccount: ${K.user && K.user.email}\nCreated: ${new Date().toLocaleString()}\n\nKeep this private. Anyone with this code AND access to your account can open your vault.\n`], { type: 'text/plain' }), 'webdesks-vault-recovery-code.txt');
            K.$('#rc-ok', card).onchange = e => { K.$('#rc-go', card).disabled = !e.target.checked; };
            K.$('#rc-go', card).onclick = then;
        }

        function renderNew() {
            card.innerHTML = `<div class="shield-ico">${K.I('shield-check', 'big')}</div>
                <h1 class="h-sm">Create your vault password</h1>
                <p class="lead">${K.esc(name)} is end-to-end encrypted. Choose a second password, different from your sign-in password — it encrypts everything on your device before it’s saved, so not even WebDesks can read it.</p>
                <form id="vf" autocomplete="off">${pwField('v1', 'Vault password', 'new-password')}<div class="small dim strength" id="vs"></div>
                ${pwField('v2', 'Confirm vault password', 'new-password')}
                <p class="err" id="ve" hidden></p>
                <button class="btn primary lg wide" id="vgo">${K.I('lock', 'sm')} Create encrypted vault</button></form>
                <p class="small dim center">AES-256-GCM · Argon2id key derivation · keys never leave your device</p>`;
            eyes(); meter(K.$('#v1', card), K.$('#vs', card));
            setTimeout(() => K.$('#v1', card).focus(), 50);
            K.$('#vf', card).onsubmit = async e => {
                e.preventDefault();
                const a = K.$('#v1', card).value, b = K.$('#v2', card).value, err = K.$('#ve', card);
                const s = V.strength(a);
                if (!s.ok) { err.textContent = 'Use at least 10 characters — a short phrase of 3–4 random words works well.'; err.hidden = false; return; }
                if (a !== b) { err.textContent = 'Those passwords don’t match.'; err.hidden = false; return; }
                const btn = K.$('#vgo', card); btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Encrypting…';
                try { const code = await V.create(a); showRecovery(code, done); }
                catch (ex) { console.error(ex); err.textContent = 'Couldn’t create the vault: ' + ex.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Create encrypted vault'; }
            };
        }

        function renderLocked(msg) {
            card.innerHTML = `<div class="shield-ico">${K.I('lock', 'big')}</div>
                <h1 class="h-sm">${K.esc(name)} is locked</h1>
                <p class="lead">Enter your vault password to decrypt your data on this device.</p>
                <form id="vf" autocomplete="off"><input type="text" autocomplete="username" value="${K.esc((K.user && K.user.email) || '')}" hidden>
                ${pwField('v1', 'Vault password', 'current-password')}
                <p class="err" id="ve" ${msg ? '' : 'hidden'}>${K.esc(msg || '')}</p>
                <button class="btn primary lg wide" id="vgo">${K.I('lock-open', 'sm')} Unlock</button></form>
                <button class="btn ghost wide" id="vforgot">Forgot vault password? Use recovery code</button>
                <p class="small dim center">Signed in as ${K.esc((K.user && K.user.email) || '')} · <a href="/" >WebDesks</a> · <a href="#" id="vout">Sign out</a></p>`;
            eyes();
            setTimeout(() => K.$('#v1', card).focus(), 50);
            K.$('#vout', card).onclick = e => { e.preventDefault(); K.signOut(); };
            K.$('#vforgot', card).onclick = renderRecover;
            K.$('#vf', card).onsubmit = async e => {
                e.preventDefault();
                const err = K.$('#ve', card), btn = K.$('#vgo', card);
                const w = V.waitTime();
                if (w) { err.textContent = `Too many attempts. Try again in ${Math.ceil(w / 1000)} s.`; err.hidden = false; return; }
                btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Decrypting…'; err.hidden = true;
                try { await V.unlock(K.$('#v1', card).value); done(); }
                catch (ex) {
                    err.textContent = ex.message === 'wait' ? 'Too many attempts. Please wait a moment.' : 'That vault password isn’t right.';
                    err.hidden = false; btn.disabled = false; btn.innerHTML = K.I('lock-open', 'sm') + ' Unlock';
                    K.$('#v1', card).select();
                }
            };
        }

        function renderRecover() {
            card.innerHTML = `<div class="shield-ico">${K.I('key-round', 'big')}</div>
                <h1 class="h-sm">Recover your vault</h1>
                <p class="lead">Enter the recovery code you saved when you created the vault, then choose a new vault password.</p>
                <form id="vf" autocomplete="off"><label class="lbl" for="vr">Recovery code</label><input class="inp mono" id="vr" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" spellcheck="false" autocapitalize="characters">
                ${pwField('v1', 'New vault password', 'new-password')}<div class="small dim strength" id="vs"></div>
                ${pwField('v2', 'Confirm new password', 'new-password')}
                <p class="err" id="ve" hidden></p>
                <button class="btn primary lg wide" id="vgo">Recover vault</button></form>
                <button class="btn ghost wide" id="vback">${K.I('arrow-left', 'sm')} Back</button>`;
            eyes(); meter(K.$('#v1', card), K.$('#vs', card));
            K.$('#vback', card).onclick = () => renderLocked();
            K.$('#vf', card).onsubmit = async e => {
                e.preventDefault();
                const err = K.$('#ve', card), a = K.$('#v1', card).value, b = K.$('#v2', card).value;
                if (!V.strength(a).ok) { err.textContent = 'Use at least 10 characters for the new password.'; err.hidden = false; return; }
                if (a !== b) { err.textContent = 'Those passwords don’t match.'; err.hidden = false; return; }
                const btn = K.$('#vgo', card); btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Checking…';
                try { const code = await V.recover(K.$('#vr', card).value, a); showRecovery(code, done); }
                catch (ex) { err.textContent = ex.message === 'wait' ? 'Too many attempts. Please wait a moment.' : 'That recovery code isn’t right.'; err.hidden = false; btn.disabled = false; btn.textContent = 'Recover vault'; }
            };
        }

        if (state === 'new') renderNew(); else renderLocked();
    });
})();
