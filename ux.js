// ═══════════════════════════════════════════════════════════════
// Reading comforts for content pages (blog, guides, legal, about):
//   • articles: a thin reading-progress bar and an "On this page" list;
//   • the blog index: instant search and topic filters;
//   • long pages: a back-to-top button.
// v0.45:
//   • phones: a menu button for the header links (they were desktop-only);
//   • phones: the sticky header tucks away while you read down, back on scroll up;
//   • articles: "Pick up where you left off" when you come back to one;
//   • articles: a link button on each section heading copies a link to it;
//   • a "Skip to content" link, and every #jump lands below the sticky header.
// Everything is built from text already on the page (textContent only).
// v0.47:
//   • every email address shown on a page gets a Copy button (for people without a mail app);
//   • the blog index marks posts from the last 30 days as New.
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

    // ═════════════ v0.45 additions ═════════════
    var css2 = document.createElement('style');
    css2.textContent = [
        'html{scroll-padding-top:84px}',
        '.wd-skip{position:fixed;left:12px;top:-60px;z-index:10000;padding:.6rem 1rem;border-radius:12px;background:#3f5efb;color:#fff;font:700 14px/1.2 Inter,system-ui,sans-serif;text-decoration:none;box-shadow:0 10px 24px -8px rgba(63,94,251,.7);transition:top .15s}',
        '.wd-skip:focus{top:12px;outline:3px solid #a5b4fc;outline-offset:2px}',
        '.wd-mbtn{display:none;width:42px;height:42px;border-radius:12px;border:1px solid rgba(15,23,42,.1);background:rgba(255,255,255,.7);color:#1e293b;cursor:pointer;align-items:center;justify-content:center;flex:none}',
        '.wd-mbtn svg{width:22px;height:22px}',
        '.wd-mbtn:focus-visible{outline:3px solid #a5b4fc;outline-offset:2px}',
        '.wd-mmenu{position:absolute;left:10px;right:10px;top:calc(100% + 6px);padding:8px;border-radius:18px;background:#fff;border:1px solid #e2e8f0;box-shadow:0 24px 48px -18px rgba(15,23,42,.35);display:grid;gap:2px;transform-origin:top center;animation:wdMenu .16s ease-out}',
        '.wd-mmenu[hidden]{display:none}',
        '.wd-mmenu a{display:flex;align-items:center;min-height:46px;padding:0 14px;border-radius:12px;color:#1e293b;font:600 16px/1.2 Inter,system-ui,sans-serif;text-decoration:none}',
        '.wd-mmenu a:hover,.wd-mmenu a:focus-visible{background:#eef2ff;color:#3f5efb;outline:none}',
        '.wd-mmenu a.wd-cta{margin-top:6px;justify-content:center;background:#3f5efb;color:#fff}',
        '@keyframes wdMenu{from{opacity:0;transform:translateY(-6px) scale(.98)}to{opacity:1;transform:none}}',
        '.wd-mbtn .i-close,.wd-mbtn[aria-expanded="true"] .i-open{display:none}.wd-mbtn[aria-expanded="true"] .i-close{display:block}',
        '@media (max-width:767px){.wd-mbtn{display:inline-flex}header.wd-has-menu nav>a.wd-hcta{display:none!important}}',
        'header.wd-tuck{transition:transform .25s ease}',
        'header.wd-tuck.wd-away{transform:translateY(-110%)}',
        '.wd-resume{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:9991;transform:translate(-50%,20px);opacity:0;display:flex;align-items:center;gap:6px;padding:6px 6px 6px 16px;border-radius:999px;background:#1e293b;color:#fff;font:600 14px/1.2 Inter,system-ui,sans-serif;box-shadow:0 18px 40px -14px rgba(15,23,42,.6);transition:opacity .2s,transform .2s;max-width:calc(100vw - 24px)}',
        '.wd-resume.show{opacity:1;transform:translate(-50%,0)}',
        '.wd-resume button{border:0;border-radius:999px;cursor:pointer;font:inherit}',
        '.wd-resume .go{background:#3f5efb;color:#fff;padding:8px 14px}',
        '.wd-resume .x{background:transparent;color:#cbd5e1;width:32px;height:32px;font-size:18px;line-height:1}',
        '.wd-hlink{margin-left:.4rem;opacity:0;border:0;background:none;color:#94a3b8;cursor:pointer;font-size:.8em;vertical-align:middle;padding:2px 6px;border-radius:8px;transition:opacity .15s}',
        'h2:hover .wd-hlink,h3:hover .wd-hlink,.wd-hlink:focus-visible{opacity:1}',
        '.wd-hlink:hover{color:#3f5efb;background:#eef2ff}',
        '@media (hover:none){.wd-hlink{opacity:.55}}',
        '.wd-toast{position:fixed;left:50%;top:18px;z-index:10001;transform:translate(-50%,-12px);opacity:0;padding:10px 16px;border-radius:999px;background:#1e293b;color:#fff;font:600 14px/1.2 Inter,system-ui,sans-serif;transition:opacity .2s,transform .2s;pointer-events:none}',
        '.wd-toast.show{opacity:1;transform:translate(-50%,0)}',
        '@media (prefers-reduced-motion: reduce){.wd-mmenu{animation:none}header.wd-tuck,.wd-resume,.wd-toast,.wd-skip{transition:none}}'
    ].join('');
    document.head.appendChild(css2);

    function toast(msg) {
        var t = document.createElement('div'); t.className = 'wd-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
        document.body.appendChild(t);
        requestAnimationFrame(function () { t.classList.add('show'); });
        setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 250); }, 1800);
    }
    function copy(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
        return new Promise(function (ok, no) {
            var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
            document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy') ? ok() : no(); } catch (e) { no(e); }
            ta.remove();
        });
    }

    // ── 1. Skip to content ──
    var target = document.querySelector('main, article, #main-content');
    if (target && !document.querySelector('a[href^="#main"].sr-only, .wd-skip')) {
        if (!target.id) target.id = 'content';
        var skip = document.createElement('a'); skip.className = 'wd-skip'; skip.href = '#' + target.id; skip.textContent = 'Skip to content';
        skip.addEventListener('click', function () { target.setAttribute('tabindex', '-1'); setTimeout(function () { target.focus({ preventScroll: true }); }, 0); });
        document.body.insertBefore(skip, document.body.firstChild);
    }

    // ── 2. Phone menu for the header links ──
    var hdr = document.querySelector('body > header.sticky, body > header');
    var hnav = hdr && hdr.querySelector('nav');
    var group = hnav && hnav.querySelector('.hidden.md\\:flex');
    if (group && group.querySelector('a')) {
        hdr.classList.add('wd-has-menu');
        if (getComputedStyle(hdr).position === 'static') hdr.style.position = 'relative';
        var mb = document.createElement('button');
        mb.type = 'button'; mb.className = 'wd-mbtn'; mb.setAttribute('aria-label', 'Menu'); mb.setAttribute('aria-expanded', 'false'); mb.setAttribute('aria-controls', 'wd-mmenu');
        mb.innerHTML = '<svg class="i-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><svg class="i-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        var menu = document.createElement('div'); menu.className = 'wd-mmenu'; menu.id = 'wd-mmenu'; menu.hidden = true;
        var seen = {};
        [].forEach.call(group.querySelectorAll('a'), function (a) {
            var key = a.getAttribute('href') + '|' + a.textContent.trim(); if (seen[key]) return; seen[key] = 1;
            var c = a.cloneNode(true); c.removeAttribute('class'); if (a.className.indexOf('font-semibold') >= 0) c.setAttribute('aria-current', 'page');
            menu.appendChild(c);
        });
        // The header's call-to-action button(s) move into the menu on phones.
        var ctas = [].filter.call(hnav.children, function (el) { return el.tagName === 'A' && !el.classList.contains('wd-logo'); });
        ctas.forEach(function (el) { el.classList.add('wd-hcta'); });
        var cta = ctas[ctas.length - 1];
        if (cta) { var cc = cta.cloneNode(true); cc.className = 'wd-cta'; menu.appendChild(cc); }
        hnav.appendChild(mb); hdr.appendChild(menu);
        var setOpen = function (open, focusBtn) {
            menu.hidden = !open; mb.setAttribute('aria-expanded', String(open));
            if (open) { var f = menu.querySelector('a'); if (f) f.focus(); hdr.classList.remove('wd-away'); }
            else if (focusBtn) mb.focus();
        };
        mb.addEventListener('click', function () { setOpen(menu.hidden); });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) setOpen(false, true); });
        document.addEventListener('click', function (e) { if (!menu.hidden && e.target.isConnected && !hdr.contains(e.target)) setOpen(false); });
        menu.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
        addEventListener('resize', function () { if (innerWidth >= 768 && !menu.hidden) setOpen(false); });
    }

    // ── 3. Phones: the sticky header tucks away while reading down ──
    if (hdr && /sticky|fixed/.test(getComputedStyle(hdr).position)) {
        hdr.classList.add('wd-tuck');
        var lastY = scrollY, acc = 0;
        addEventListener('scroll', function () {
            var y = scrollY, dy = y - lastY; lastY = y;
            var phone = innerWidth < 768, menuOpen = menu && !menu.hidden;
            if (!phone || menuOpen || y < 120 || reduce) { hdr.classList.remove('wd-away'); acc = 0; return; }
            acc = (dy > 0) === (acc > 0) ? acc + dy : dy;
            if (acc > 40) hdr.classList.add('wd-away');
            else if (acc < -24) hdr.classList.remove('wd-away');
        }, { passive: true });
        hdr.addEventListener('focusin', function () { hdr.classList.remove('wd-away'); });
    }

    // ── 4. Articles: pick up where you left off ──
    if (art) {
        var key = 'wd_read:' + location.pathname, store = null;
        try { store = localStorage; } catch (e) { }
        if (store) {
            var saved = null;
            try { saved = JSON.parse(store.getItem(key) || 'null'); } catch (e) { }
            var docH = function () { return document.documentElement.scrollHeight - innerHeight; };
            if (saved && saved.y > innerHeight * 1.5 && saved.y < docH() - innerHeight * 0.5 && scrollY < 200 && !location.hash && Date.now() - saved.t < 60 * 864e5) {
                var pill = document.createElement('div'); pill.className = 'wd-resume'; pill.setAttribute('role', 'region'); pill.setAttribute('aria-label', 'Resume reading');
                var pct = Math.round(saved.y / Math.max(1, docH()) * 100);
                pill.innerHTML = '<span>Pick up where you left off? (' + pct + '%)</span><button type="button" class="go">Resume</button><button type="button" class="x" aria-label="Dismiss">×</button>';
                document.body.appendChild(pill);
                var close = function () { pill.classList.remove('show'); setTimeout(function () { pill.remove(); }, 250); };
                pill.querySelector('.go').onclick = function () { scrollTo({ top: saved.y, behavior: reduce ? 'auto' : 'smooth' }); close(); };
                pill.querySelector('.x').onclick = function () { close(); try { store.removeItem(key); } catch (e) { } };
                setTimeout(function () { pill.classList.add('show'); }, 400);
                setTimeout(function () { if (pill.isConnected) close(); }, 12000);
            }
            var saveT = 0;
            addEventListener('scroll', function () {
                clearTimeout(saveT);
                saveT = setTimeout(function () {
                    try {
                        // Finished (near the end) or still at the top: nothing to resume.
                        if (scrollY < innerHeight || scrollY > docH() - innerHeight * 0.5) store.removeItem(key);
                        else store.setItem(key, JSON.stringify({ y: Math.round(scrollY), t: Date.now() }));
                    } catch (e) { }
                }, 400);
            }, { passive: true });
        }

        // ── 5. Articles: copy a link to any section ──
        var usedIds = {};
        [].forEach.call(art.querySelectorAll('h2, h3'), function (h) {
            if (h.closest('.wd-toc, .wd-share')) return;
            var text = h.textContent.trim(); if (!text) return;
            if (!h.id) { var id = slug(text); while (usedIds[id] || document.getElementById(id)) id += '-2'; h.id = id; }
            usedIds[h.id] = 1;
            var b = document.createElement('button'); b.type = 'button'; b.className = 'wd-hlink'; b.textContent = '#';
            b.setAttribute('aria-label', 'Copy link to “' + text + '”'); b.title = 'Copy link to this section';
            b.onclick = function () {
                var url = location.origin + location.pathname + '#' + h.id;
                if (history.replaceState) history.replaceState(null, '', '#' + h.id);
                copy(url).then(function () { toast('Link to this section copied'); }, function () { toast('Copy failed — the link is in the address bar'); });
            };
            h.appendChild(b);
        });
    }

    // ═════════════ v0.47 additions ═════════════
    var css3 = document.createElement('style');
    css3.textContent = [
        '.wd-mcopy{display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:2px 8px;border-radius:999px;border:1px solid #c7d2fe;background:#fff;color:#4f46e5;font:600 12px/1.4 Inter,system-ui,sans-serif;cursor:pointer;vertical-align:middle}',
        '.wd-mcopy:hover{background:#eef2ff}.wd-mcopy:focus-visible{outline:3px solid #a5b4fc;outline-offset:2px}',
        '.wd-new{display:inline-block;margin-left:6px;padding:.25rem .55rem;border-radius:999px;background:#db2777;color:#fff;font:800 10px/1 Inter,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;vertical-align:middle}'
    ].join('');
    document.head.appendChild(css3);

    // ── 1. Copy buttons on email addresses ──
    // A mailto: link does nothing for people without a mail app set up (common on
    // work laptops and web-only email), so every address shown as text gets a Copy button.
    [].forEach.call(document.querySelectorAll('a[href^="mailto:"]'), function (a) {
        var addr = decodeURIComponent(a.getAttribute('href').slice(7).split('?')[0]);
        if (!/^[^@\s]+@[^@\s]+$/.test(addr) || a.textContent.indexOf(addr) < 0 || a.closest('header, .wd-mmenu')) return;
        if (a.nextElementSibling && a.nextElementSibling.classList.contains('wd-mcopy')) return;
        var b = document.createElement('button'); b.type = 'button'; b.className = 'wd-mcopy'; b.textContent = 'Copy';
        b.setAttribute('aria-label', 'Copy ' + addr); b.title = 'Copy the address';
        b.onclick = function (e) {
            e.preventDefault(); e.stopPropagation();
            copy(addr).then(function () { b.textContent = 'Copied ✓'; toast(addr + ' copied'); setTimeout(function () { b.textContent = 'Copy'; }, 1800); },
                function () { toast('Couldn’t copy. The address is ' + addr); });
        };
        a.insertAdjacentElement('afterend', b);
    });

    // ── 2. Blog index: a "New" badge on posts from the last 30 days ──
    if (/^\/blog\/?(index\.html)?$/.test(location.pathname)) {
        [].forEach.call(document.querySelectorAll('article[data-published]'), function (c) {
            var d = Date.parse(c.getAttribute('data-published') + 'T00:00:00');
            if (!d || Date.now() - d > 30 * 864e5 || Date.now() < d) return;
            var pill = c.querySelector('span.rounded-full');
            if (!pill || c.querySelector('.wd-new')) return;
            var n = document.createElement('span'); n.className = 'wd-new'; n.textContent = 'New';
            pill.insertAdjacentElement('afterend', n);
        });
    }
})();
