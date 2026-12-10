// ═══════════════════════════════════════════════════════════════
// Reading comforts for content pages (blog, guides, legal, about):
//   • articles: a thin reading-progress bar and an "On this page" list;
//   • the blog index: instant search and topic filters;
//   • long pages: a back-to-top button.
// Everything is built from text already on the page (textContent only).
// ═══════════════════════════════════════════════════════════════
(function () {
    'use strict';
    var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var css = document.createElement('style');
    css.textContent = [
        '.wd-prog{position:fixed;left:0;top:0;height:3px;width:100%;z-index:9999;pointer-events:none;background:linear-gradient(90deg,#6366f1,#ec4899);transform-origin:0 50%;transform:scaleX(0)}',
        '.wd-toc{margin:0 0 1.75rem;padding:14px 18px;border-radius:16px;background:#f8fafc;border:1px solid #e2e8f0}',
        '.wd-toc summary{cursor:pointer;font-weight:700;color:#1e293b;list-style:none;display:flex;align-items:center;gap:8px}',
        '.wd-toc summary::-webkit-details-marker{display:none}',
        '.wd-toc summary::before{content:"›";display:inline-block;transition:transform .2s;font-size:1.2em;color:#6366f1}',
        '.wd-toc[open] summary::before{transform:rotate(90deg)}',
        '.wd-toc ol{margin:10px 0 0;padding-left:22px;display:grid;gap:4px}',
        '.wd-toc a{color:#4f46e5;text-decoration:none;font-size:.95rem}.wd-toc a:hover{text-decoration:underline}',
        '.wd-toc a.on{font-weight:700}',
        '.wd-top{position:fixed;right:18px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:9990;width:46px;height:46px;border-radius:50%;border:1px solid rgba(0,0,0,.08);background:#4f46e5;color:#fff;font-size:20px;line-height:1;cursor:pointer;box-shadow:0 10px 24px -8px rgba(79,70,229,.7);opacity:0;transform:translateY(12px);pointer-events:none;transition:opacity .2s,transform .2s}',
        '.wd-top.show{opacity:1;transform:none;pointer-events:auto}',
        '.wd-top:focus-visible{outline:3px solid #a5b4fc;outline-offset:2px}',
        '.wd-bsearch{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 2rem}',
        '.wd-bsearch input{flex:1 1 16rem;min-width:0;padding:.7rem 1rem;border-radius:12px;border:1px solid #cbd5e1;font:inherit;outline:none}',
        '.wd-bsearch input:focus{border-color:#6366f1;box-shadow:0 0 0 3px rgba(99,102,241,.2)}',
        '.wd-chip{padding:.45rem .8rem;border-radius:999px;border:1px solid #e2e8f0;background:#fff;font:600 13px/1 Inter,system-ui,sans-serif;color:#334155;cursor:pointer}',
        '.wd-chip.on{background:#4f46e5;border-color:#4f46e5;color:#fff}',
        '.wd-bempty{padding:2rem;text-align:center;color:#64748b}',
        '@media (prefers-reduced-motion: reduce){.wd-top{transition:none}}'
    ].join('');
    document.head.appendChild(css);

    function slug(t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'section'; }

    // ── Articles: progress bar + "On this page" ──
    var art = document.querySelector('article.article-body');
    if (art) {
        var bar = document.createElement('div'); bar.className = 'wd-prog'; bar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bar);
        var heads = [].slice.call(art.querySelectorAll('h2'));
        var links = [];
        if (heads.length >= 3) {
            var used = {};
            var d = document.createElement('details'); d.className = 'wd-toc';
            if (innerWidth >= 900) d.open = true;
            var sm = document.createElement('summary'); sm.textContent = 'On this page · ' + heads.length + ' sections';
            var ol = document.createElement('ol');
            heads.forEach(function (h) {
                if (!h.id) { var id = slug(h.textContent); while (used[id] || document.getElementById(id)) id += '-2'; used[id] = 1; h.id = id; }
                h.style.scrollMarginTop = '80px';
                var li = document.createElement('li'), a = document.createElement('a');
                a.href = '#' + h.id; a.textContent = h.textContent.trim();
                li.appendChild(a); ol.appendChild(li); links.push(a);
            });
            d.appendChild(sm); d.appendChild(ol);
            art.insertBefore(d, art.firstChild);
        }
        var onScroll = function () {
            var r = art.getBoundingClientRect(), total = r.height - innerHeight * 0.6;
            var p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 1;
            bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
            if (links.length) {
                var cur = 0;
                heads.forEach(function (h, i) { if (h.getBoundingClientRect().top < 120) cur = i; });
                links.forEach(function (a, i) { a.classList.toggle('on', i === cur); });
            }
        };
        addEventListener('scroll', onScroll, { passive: true }); onScroll();
    }

    // ── Blog index: search + topic filters ──
    if (/^\/blog\/?(index\.html)?$/.test(location.pathname)) {
        var cards = [].slice.call(document.querySelectorAll('main article'));
        if (cards.length > 3) {
            var topicOf = function (c) { var s = c.querySelector('span.rounded-full'); return s ? s.textContent.trim() : ''; };
            var topics = []; cards.forEach(function (c) { var t = topicOf(c); if (t && topics.indexOf(t) < 0) topics.push(t); });
            var box = document.createElement('div'); box.className = 'wd-bsearch'; box.setAttribute('role', 'search');
            var inp = document.createElement('input'); inp.type = 'search'; inp.placeholder = 'Search ' + cards.length + ' articles…'; inp.setAttribute('aria-label', 'Search articles');
            box.appendChild(inp);
            var active = '';
            var chips = ['All'].concat(topics).map(function (t) {
                var b = document.createElement('button'); b.type = 'button'; b.className = 'wd-chip' + (t === 'All' ? ' on' : ''); b.textContent = t;
                b.setAttribute('aria-pressed', t === 'All' ? 'true' : 'false');
                b.onclick = function () { active = t === 'All' ? '' : t; chips.forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); apply(); };
                box.appendChild(b); return b;
            });
            var empty = document.createElement('p'); empty.className = 'wd-bempty'; empty.hidden = true; empty.textContent = 'No articles match — try another word.';
            var first = cards[0].parentElement;
            first.parentElement.insertBefore(box, first);
            first.parentElement.insertBefore(empty, first);
            var groups = Array.from(new Set(cards.map(function (c) { return c.parentElement; })));
            var apply = function () {
                var q = inp.value.trim().toLowerCase(), shown = 0;
                cards.forEach(function (c) { var ok = (!q || c.textContent.toLowerCase().indexOf(q) >= 0) && (!active || topicOf(c) === active); c.hidden = !ok; if (ok) shown++; });
                groups.forEach(function (g) { g.hidden = ![].some.call(g.children, function (c) { return c.tagName === 'ARTICLE' && !c.hidden; }); });
                empty.hidden = shown > 0;
            };
            inp.addEventListener('input', apply);
        }
    }

    // ── Long pages: back to top ──
    var top = document.createElement('button');
    top.type = 'button'; top.className = 'wd-top'; top.setAttribute('aria-label', 'Back to top'); top.title = 'Back to top'; top.textContent = '↑';
    top.onclick = function () { scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); var h = document.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } };
    document.body.appendChild(top);
    var check = function () {
        var long = document.documentElement.scrollHeight > innerHeight * 2.5;
        top.classList.toggle('show', long && scrollY > innerHeight * 1.2);
    };
    addEventListener('scroll', check, { passive: true }); addEventListener('resize', check); check();
})();
