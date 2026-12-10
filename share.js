// ═══════════════════════════════════════════════════════════════
// Share bar for blog articles: the phone's share sheet where available,
// copy link, and plain share links (no third-party scripts or trackers).
// Placed at the end of <article class="article-body">.
// ═══════════════════════════════════════════════════════════════
(function () {
    'use strict';
    function run() {
        var art = document.querySelector('article.article-body');
        if (!art || art.querySelector('.wd-share')) return;
        var url = location.origin + location.pathname, title = (document.querySelector('h1') || {}).textContent || document.title;
        title = title.trim();
        var e = encodeURIComponent;
        var css = document.createElement('style');
        css.textContent = '.wd-share{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:2.2rem 0 .5rem;padding:14px 16px;border-radius:16px;background:#f1f5f9;border:1px solid #e2e8f0}' +
            '.dark .wd-share{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.1)}' +
            '.wd-share b{margin-right:auto;font-size:.95rem}' +
            '.wd-share a,.wd-share button{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#1e293b!important;font:600 13px/1 Inter,system-ui,sans-serif;text-decoration:none!important;cursor:pointer}' +
            '.wd-share a:hover,.wd-share button:hover{border-color:#4f46e5;color:#4f46e5!important}' +
            '.wd-share .coffee{background:#ffdd00;border-color:#ffdd00}';
        document.head.appendChild(css);
        var bar = document.createElement('div');
        bar.className = 'wd-share';
        bar.setAttribute('aria-label', 'Share this article');
        var links = [
            ['X', 'https://twitter.com/intent/tweet?url=' + e(url) + '&text=' + e(title)],
            ['LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + e(url)],
            ['Reddit', 'https://www.reddit.com/submit?url=' + e(url) + '&title=' + e(title)],
            ['Email', 'mailto:?subject=' + e(title) + '&body=' + e(url)]
        ];
        var h = '<b>Found this useful? Share it</b>';
        if (navigator.share) h += '<button type="button" data-native>Share…</button>';
        h += '<button type="button" data-copy>Copy link</button>';
        links.forEach(function (l) { h += '<a href="' + l[1].replace(/"/g, '&quot;') + '" target="_blank" rel="noopener noreferrer">' + l[0] + '</a>'; });
        h += '<a class="coffee" href="https://buymeacoffee.com/webdesks" target="_blank" rel="noopener">☕ Buy us a coffee</a>';
        bar.innerHTML = h;
        art.appendChild(bar);
        var nat = bar.querySelector('[data-native]');
        if (nat) nat.onclick = function () { navigator.share({ title: title, url: url }).catch(function () { }); };
        bar.querySelector('[data-copy]').onclick = function (ev) {
            var b = ev.currentTarget;
            var done = function () { b.textContent = 'Copied ✓'; setTimeout(function () { b.textContent = 'Copy link'; }, 1800); };
            if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link:', url); });
            else prompt('Copy this link:', url);
        };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
