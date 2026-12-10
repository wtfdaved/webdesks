// WebDesks — site access notice. The database already refuses a feature the
// owner has turned off for an account (row-level security); this script just
// explains it instead of letting the app fail, and hides links to features
// that are off. Signed-out visitors are untouched.
(() => {
    const CFG = window.WEBDESKS_SUPABASE || {};
    if (!CFG.url || !CFG.anonKey) return;
    const PATHS = { trade: '/trade/', circle: '/circle/', cut: '/cut/', studio: '/studio/', fitness: '/fitness/' };
    const NAMES = { trade: 'Trade', circle: 'Circle', cut: 'Cut', studio: 'Studio', fitness: 'Fitness' };
    let tok = null;
    try { const v = JSON.parse(localStorage.getItem('sb-webdesks-auth') || 'null'); tok = v && (v.access_token || (v.currentSession && v.currentSession.access_token)); } catch (e) { }
    if (!tok) return;
    const KEY = 'wdAccess';
    const apply = a => {
        if (!a || !Array.isArray(a.blocked)) return;
        const off = a.banned ? Object.keys(PATHS) : a.blocked.filter(f => PATHS[f]);
        const run = () => {
            off.forEach(f => document.querySelectorAll(`a[href^="${PATHS[f]}"], a[href="${PATHS[f].slice(0, -1)}"]`).forEach(el => { el.style.display = 'none'; }));
            const here = Object.keys(PATHS).find(f => location.pathname.startsWith(PATHS[f]));
            if (!(a.banned || (here && off.includes(here)))) return;
            if (document.getElementById('wd-access')) return;
            const d = document.createElement('div');
            d.id = 'wd-access'; d.setAttribute('role', 'alertdialog');
            d.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:24px;background:rgba(14,12,11,.82);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);font-family:Inter,system-ui,sans-serif;color:#f4efe9';
            const c = document.createElement('div');
            c.style.cssText = 'max-width:420px;width:100%;padding:28px;border-radius:26px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 30px 60px -20px rgba(0,0,0,.6);text-align:center';
            const h = document.createElement('h1'); h.style.cssText = 'font-size:22px;margin:0 0 8px';
            const p = document.createElement('p'); p.style.cssText = 'margin:0 0 18px;color:#c9bfb5;line-height:1.5;font-size:14.5px';
            h.textContent = a.banned ? 'Account suspended' : `${NAMES[here]} isn’t available`;
            p.textContent = a.banned ? 'This WebDesks account has been suspended by the site owner.' : `${NAMES[here]} has been turned off for your WebDesks account by the site owner.`;
            const b = document.createElement('a'); b.href = '/'; b.textContent = 'Back to WebDesks';
            b.style.cssText = 'display:inline-block;padding:10px 18px;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;text-decoration:none;font-weight:600';
            c.append(h, p); if (!a.banned || location.pathname !== '/') c.append(b);
            d.append(c); document.body.append(d);
        };
        if (document.body) run(); else document.addEventListener('DOMContentLoaded', run);
    };
    try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.t < 120000) return apply(c.a); } catch (e) { }
    fetch(CFG.url.replace(/\/$/, '') + '/rest/v1/rpc/site_access_mine', { method: 'POST', headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: '{}' })
        .then(r => (r.ok ? r.json() : null))
        .then(a => { if (!a) return; try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), a })); } catch (e) { } apply(a); })
        .catch(() => { });
})();
