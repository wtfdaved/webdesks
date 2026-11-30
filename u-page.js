// Profile page extras (webdesks.app/u/<username>), v0.39.
//
// The page works fully without this file; it only adds:
//  • the Share button: native share sheet on phones, plus a panel with a QR
//    code (vendor/qrcode.js), Copy link and Download QR;
//  • live ticking for countdown widgets.
// Loaded as a same-origin file so the page's Content-Security-Policy can stay
// `script-src 'self'` with no inline script. It reads nothing from the
// member's content except the validated username and countdown dates.
(function () {
    'use strict';
    var USER = /^[a-z0-9_]{3,24}$/;
    // u.html renders the page after load, then calls this again.
    window.WDPageInit = init;
    init();
    function init() {

    // ── Countdowns ─────────────────────────────────────────────
    var cds = [].slice.call(document.querySelectorAll('[data-countdown]'));
    function pad(n) { return String(n).padStart(2, '0'); }
    function tick() {
        var now = Date.now();
        cds.forEach(function (el) {
            var t = Date.parse(el.getAttribute('data-countdown'));
            if (isNaN(t) || el.hasAttribute('data-done')) return;
            var ms = t - now;
            if (ms <= 0) { el.setAttribute('data-done', ''); el.textContent = ''; var b = document.createElement('b'); b.className = 'pp-cd-done'; b.textContent = "It's here! 🎉"; el.appendChild(b); return; }
            var v = [Math.floor(ms / 864e5), pad(Math.floor(ms / 36e5) % 24), pad(Math.floor(ms / 6e4) % 60), pad(Math.floor(ms / 1e3) % 60)];
            var bs = el.querySelectorAll('b');
            for (var i = 0; i < bs.length && i < 4; i++) if (bs[i].textContent !== String(v[i])) bs[i].textContent = v[i];
        });
    }
    // Show the countdown's moment in the visitor's own time zone.
    [].slice.call(document.querySelectorAll('.pp-count')).forEach(function (card) {
        var cd = card.querySelector('[data-countdown]'), when = card.querySelector('.pp-cd-when');
        var t = cd && Date.parse(cd.getAttribute('data-countdown'));
        if (when && t) try { when.textContent = new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); } catch (e) {}
    });
    if (cds.length && !window.__ppTick) { window.__ppTick = 1; tick(); setInterval(function () { cds = [].slice.call(document.querySelectorAll('[data-countdown]')); tick(); }, 1000); }

    // ── Share ──────────────────────────────────────────────────
    var btn = document.querySelector('[data-share]');
    if (!btn || btn.getAttribute('data-bound')) return;
    btn.setAttribute('data-bound', '1');
    var user = btn.getAttribute('data-share');
    if (!USER.test(user)) return;
    var url = 'https://webdesks.app/u/' + user;
    btn.hidden = false;

    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
    function qrSvg() {
        if (typeof window.qrcode !== 'function') return '';
        var q = window.qrcode(0, 'M');
        q.addData(url);
        q.make();
        return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    }
    function copy(b) {
        var done = function () { b.textContent = 'Copied ✓'; setTimeout(function () { b.textContent = 'Copy link'; }, 1600); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link:', url); });
        else prompt('Copy this link:', url);
    }
    function panel() {
        var sheet = el('div', 'pp-sheet');
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-label', 'Share this page');
        var box = el('div');
        box.appendChild(el('h2', '', 'Share @' + user));
        var link = el('p', 'pp-handle', url.replace('https://', ''));
        box.appendChild(link);
        var svg = qrSvg();
        if (svg) { var q = el('div', 'pp-qr'); q.innerHTML = svg; q.setAttribute('aria-label', 'QR code for ' + url); q.setAttribute('role', 'img'); box.appendChild(q); }
        var row = el('div', 'pp-sheet-btns');
        var c = el('button', 'main', 'Copy link'); c.type = 'button'; c.onclick = function () { copy(c); };
        var d = el('button', '', 'Download QR'); d.type = 'button';
        d.onclick = function () {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([svg.replace('<svg ', '<svg style="background:#fff" ')], { type: 'image/svg+xml' }));
            a.download = 'webdesks-' + user + '-qr.svg';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
        };
        row.appendChild(c); if (svg) row.appendChild(d);
        box.appendChild(row);
        var x = el('button', '', 'Close'); x.type = 'button'; x.style.marginTop = '.5rem'; x.style.width = '100%';
        box.appendChild(x);
        sheet.appendChild(box);
        var close = function () { sheet.remove(); document.removeEventListener('keydown', esc); btn.focus(); };
        var esc = function (e) { if (e.key === 'Escape') close(); };
        x.onclick = close;
        sheet.addEventListener('click', function (e) { if (e.target === sheet) close(); });
        document.addEventListener('keydown', esc);
        document.body.appendChild(sheet);
        c.focus();
    }
    btn.addEventListener('click', function () {
        var phone = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
        if (phone && navigator.share) {
            navigator.share({ title: document.title, url: url }).catch(function (e) { if (e && e.name !== 'AbortError') panel(); });
        } else panel();
    });
    }
})();
