// WebDesks — site access for signed-in people.
// The database already refuses an app the owner has turned off for an account
// (row-level security). This script explains it instead of letting the app
// fail, hides links and tools that are off, and asks unverified accounts to
// confirm their email (code sent by /api/account/verify).
// Tools that run entirely in the browser can only be hidden here, for the
// signed-in account; apps with data are enforced by the database.
(() => {
    const CFG = window.WEBDESKS_SUPABASE || {};
    if (!CFG.url || !CFG.anonKey) return;
    const PATHS = { trade: '/trade/', circle: '/circle/', cut: '/cut/', studio: '/studio/', fitness: '/fitness/' };
    const NAMES = { trade: 'Trade', circle: 'Circle', cut: 'Cut', studio: 'Studio', fitness: 'Fitness' };
    let tok = null;
    try { const v = JSON.parse(localStorage.getItem('sb-webdesks-auth') || 'null'); tok = v && (v.access_token || (v.currentSession && v.currentSession.access_token)); } catch (e) { }
    if (!tok) return;
    const KEY = 'wdAccess';
    const R = window.WD_ROUTES;
    const toolName = tab => { const r = R && R.byTab && R.byTab[tab]; return r ? r.name : 'This tool'; };

    function overlay(title, text, back = true) {
        if (document.getElementById('wd-access')) return null;
        const d = document.createElement('div');
        d.id = 'wd-access'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
        d.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:24px;background:rgba(14,12,11,.82);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);font-family:Inter,system-ui,sans-serif;color:#f4efe9';
        const c = document.createElement('div');
        c.style.cssText = 'max-width:420px;width:100%;padding:28px;border-radius:26px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 30px 60px -20px rgba(0,0,0,.6);text-align:center';
        const h = document.createElement('h1'); h.style.cssText = 'font-size:22px;margin:0 0 8px'; h.textContent = title;
        const p = document.createElement('p'); p.style.cssText = 'margin:0 0 18px;color:#c9bfb5;line-height:1.5;font-size:14.5px'; p.textContent = text;
        c.append(h, p);
        const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap';
        if (back) { const b = document.createElement('a'); b.href = '/'; b.textContent = 'Back to WebDesks'; b.style.cssText = 'display:inline-block;padding:10px 18px;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;text-decoration:none;font-weight:600'; row.append(b); }
        c.append(row);
        d.append(c); document.body.append(d);
        return { card: c, row, close: () => d.remove() };
    }

    // ── Email verification ──
    const btnCss = 'padding:10px 18px;border-radius:999px;border:0;font:600 14px Inter,system-ui,sans-serif;cursor:pointer';
    async function api(body) {
        const res = await fetch('/api/account/verify', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) });
        return res.json().catch(() => ({ ok: false, error: 'Something went wrong' }));
    }
    function verifyDialog(v) {
        const o = overlay('Confirm your email', 'We send a 6-digit code to your account’s email. It keeps WebDesks for real people only.', false);
        if (!o) return;
        o.card.parentElement.id = 'wd-verify-dialog';
        const msg = document.createElement('p'); msg.style.cssText = 'margin:-6px 0 14px;font-size:13.5px;min-height:1em;color:#ffcf8a'; msg.setAttribute('role', 'status'); msg.id = 'wd-verify-msg';
        const inp = document.createElement('input'); inp.inputMode = 'numeric'; inp.autocomplete = 'one-time-code'; inp.maxLength = 7; inp.placeholder = '123 456'; inp.id = 'wd-verify-code'; inp.setAttribute('aria-label', 'Verification code');
        inp.style.cssText = 'display:none;width:100%;margin:0 0 12px;padding:12px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.3);color:#fff;font:700 22px/1 Inter,system-ui,sans-serif;letter-spacing:.25em;text-align:center;box-sizing:border-box';
        const send = document.createElement('button'); send.textContent = 'Send code'; send.id = 'wd-verify-send'; send.style.cssText = btnCss + ';background:#5b7bff;color:#fff';
        const check = document.createElement('button'); check.textContent = 'Confirm'; check.id = 'wd-verify-check'; check.style.cssText = btnCss + ';background:#34d27b;color:#0d1a12;display:none';
        const later = document.createElement('button'); later.textContent = v && v.overdue ? 'Sign out' : 'Later'; later.style.cssText = btnCss + ';background:rgba(255,255,255,.12);color:#fff';
        o.card.insertBefore(msg, o.row); o.card.insertBefore(inp, o.row);
        o.row.append(send, check, later);
        let ticket = '';
        const done = () => { try { sessionStorage.removeItem(KEY); } catch (e) { } o.card.innerHTML = '<h1 style="font-size:22px;margin:0 0 8px">Email confirmed ✓</h1><p style="margin:0;color:#c9bfb5">Thanks — you’re all set.</p>'; setTimeout(() => { o.close(); location.replace(location.pathname); }, 1400); };
        send.onclick = async () => {
            send.disabled = true; msg.textContent = 'Sending…';
            const r = await api({ action: 'send' });
            send.disabled = false;
            if (r.ok) { ticket = r.ticket; msg.textContent = `Code sent to ${r.to} — check your inbox (and spam).`; send.textContent = 'Send again'; inp.style.display = 'block'; check.style.display = ''; inp.focus(); }
            else if (r.verified) done();
            else msg.textContent = r.error || 'Couldn’t send.';
        };
        check.onclick = async () => {
            check.disabled = true; msg.textContent = 'Checking…';
            const r = await api({ action: 'check', ticket, code: inp.value });
            check.disabled = false;
            if (r.ok) done(); else msg.textContent = r.error || 'Not accepted.';
        };
        inp.onkeydown = e => { if (e.key === 'Enter') check.click(); };
        later.onclick = () => { if (v && v.overdue) { try { localStorage.removeItem('sb-webdesks-auth'); sessionStorage.removeItem(KEY); } catch (e) { } location.href = '/login'; } else { try { sessionStorage.setItem('wdVerifyLater', '1'); } catch (e) { } o.close(); } };
    }
    function verifyBanner(v) {
        if (document.getElementById('wd-verify')) return;
        const b = document.createElement('div'); b.id = 'wd-verify'; b.setAttribute('role', 'status');
        b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top,0px));z-index:2147482000;display:flex;align-items:center;gap:10px;max-width:calc(100% - 24px);padding:8px 8px 8px 14px;border-radius:999px;background:rgba(30,28,40,.94);color:#fff;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 12px 30px -10px rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.14)';
        const t = document.createElement('span');
        const due = v.due_at ? new Date(v.due_at) : null;
        t.textContent = v.mode === 'required' && due ? `Confirm your email by ${due.toLocaleDateString([], { month: 'short', day: 'numeric' })} to keep member features` : 'Please confirm your email address';
        const go = document.createElement('button'); go.textContent = 'Confirm'; go.style.cssText = btnCss + ';padding:7px 14px;background:#5b7bff;color:#fff';
        const x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Dismiss'); x.style.cssText = btnCss + ';padding:7px 10px;background:transparent;color:#bbb';
        go.onclick = () => { b.remove(); verifyDialog(v); };
        x.onclick = () => { try { sessionStorage.setItem('wdVerifyLater', '1'); } catch (e) { } b.remove(); };
        b.append(t, go, x); document.body.append(b);
    }

    const apply = a => {
        if (!a || !Array.isArray(a.blocked)) return;
        const off = a.banned ? Object.keys(PATHS) : a.blocked.filter(f => PATHS[f]);
        const tools = a.banned ? [] : a.blocked.filter(f => /^tool:/.test(f)).map(f => f.slice(5));
        const run = () => {
            off.forEach(f => document.querySelectorAll(`a[href^="${PATHS[f]}"], a[href="${PATHS[f].slice(0, -1)}"]`).forEach(el => { el.style.display = 'none'; }));
            // Tools switched off for this account: hide their launchers and refuse to open them.
            if (tools.length) {
                tools.forEach(t => document.querySelectorAll(`[onclick*="switchTab('${t}')"]`).forEach(el => { el.style.display = 'none'; }));
                if (R && R.bySlug) Object.values(R.bySlug).filter(r => tools.includes(r.tab)).forEach(r => document.querySelectorAll(`a[href="/tools/${r.slug}"]`).forEach(el => { el.style.display = 'none'; }));
                const app = window.app;
                if (app && typeof app.switchTab === 'function' && !app.__wdGuard) {
                    const orig = app.switchTab;
                    app.switchTab = function (id, ...rest) {
                        if (tools.includes(id)) { overlay(`${toolName(id)} isn’t available`, `${toolName(id)} has been turned off for your WebDesks account by the site owner.`); return; }
                        return orig.call(this, id, ...rest);
                    };
                    app.__wdGuard = true;
                }
                const at = R && R.fromPath ? R.fromPath(location.pathname) : null;
                const cur = (at && at.tab) || (app && app.currentTab);
                if (cur && tools.includes(cur)) overlay(`${toolName(cur)} isn’t available`, `${toolName(cur)} has been turned off for your WebDesks account by the site owner.`);
            }
            const here = Object.keys(PATHS).find(f => location.pathname.startsWith(PATHS[f]));
            if (a.banned) return overlay('Account suspended', 'This WebDesks account has been suspended by the site owner.', location.pathname !== '/');
            if (here && off.includes(here)) {
                if (a.verify && a.verify.overdue) return verifyDialog(a.verify);
                return overlay(`${NAMES[here]} isn’t available`, `${NAMES[here]} has been turned off for your WebDesks account by the site owner.`);
            }
            // Verification: a banner, or the dialog when asked (?verify=1) or overdue.
            const v = a.verify;
            if (v && v.mode !== 'off' && !v.verified) {
                let later = null; try { later = sessionStorage.getItem('wdVerifyLater'); } catch (e) { }
                if (/[?&]verify=1/.test(location.search) || v.overdue) verifyDialog(v);
                else if (!later) verifyBanner(v);
            }
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
    };
    try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.t < 120000) return apply(c.a); } catch (e) { }
    fetch(CFG.url.replace(/\/$/, '') + '/rest/v1/rpc/site_access_mine', { method: 'POST', headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: '{}' })
        .then(r => (r.ok ? r.json() : null))
        .then(a => { if (!a) return; try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), a })); } catch (e) { } apply(a); })
        .catch(() => { });
})();
