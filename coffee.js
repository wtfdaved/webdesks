// ═══════════════════════════════════════════════════════════════
// "Buy us a coffee" — adds a small support link to the page footer.
// WebDesks is free; this helps cover hosting and data costs.
// Pages that place the link themselves (class "wd-coffee") are left alone.
// ═══════════════════════════════════════════════════════════════
(function () {
    'use strict';
    var URL_BMC = 'https://buymeacoffee.com/webdesks';
    function run() {
        if (document.querySelector('.wd-coffee')) return;
        var foot = document.querySelector('footer');
        if (!foot) return;
        var css = document.createElement('style');
        css.textContent = '.wd-coffee-wrap{display:flex;justify-content:center;padding:14px 12px 6px}' +
            '.wd-coffee{display:inline-flex;align-items:center;gap:8px;padding:8px 16px;border-radius:999px;font:600 13.5px/1.2 Inter,system-ui,sans-serif;text-decoration:none!important;color:#1d1916!important;background:#ffdd00;box-shadow:0 6px 18px -8px rgba(0,0,0,.45);transition:transform .15s,box-shadow .15s}' +
            '.wd-coffee:hover{transform:translateY(-1px);box-shadow:0 10px 22px -8px rgba(0,0,0,.5)}' +
            '.wd-coffee:focus-visible{outline:3px solid #4f46e5;outline-offset:2px}';
        document.head.appendChild(css);
        var wrap = document.createElement('div');
        wrap.className = 'wd-coffee-wrap';
        var a = document.createElement('a');
        a.className = 'wd-coffee'; a.href = URL_BMC; a.target = '_blank'; a.rel = 'noopener';
        a.setAttribute('aria-label', 'Buy us a coffee — support WebDesks (opens Buy Me a Coffee)');
        a.textContent = '☕ Buy us a coffee — keep WebDesks free';
        wrap.appendChild(a);
        foot.insertBefore(wrap, foot.firstChild);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
