// ═══════════════════════════════════════════════════════════════
// Home page: a sneak peek of WebDesks Trade + "Request access".
// The preview uses the live public BTC price and the real 15-minute window
// clock; the model's numbers are sample values, blurred behind a lock.
// Signed-in people go to /trade/ (the waitlist there); everyone else can
// leave an email, which /api/inbox stores and sends to hello@webdesks.app.
// ═══════════════════════════════════════════════════════════════
(function () {
    'use strict';
    var sec = document.getElementById('home-trade');
    if (!sec) return;
    var signedIn = false;
    try { signedIn = !!localStorage.getItem('sb-webdesks-auth'); } catch (e) { }
    var openedAt = Date.now();

    var css = document.createElement('style');
    css.textContent = [
        '.home-trade{position:relative;overflow:hidden;max-width:100%;box-sizing:border-box;border-radius:2rem;padding:clamp(1.25rem,3vw,2rem);color:#f2eee9;background:radial-gradient(120% 120% at 0% 0%,#2a2340 0%,#17141f 55%,#100e14 100%);box-shadow:0 30px 60px -30px rgba(23,20,31,.7);isolation:isolate}',
        '.home-trade:before{content:"";position:absolute;inset:-30%;z-index:-1;background:radial-gradient(40% 40% at 15% 20%,rgba(91,123,255,.35),transparent 70%),radial-gradient(35% 35% at 85% 15%,rgba(247,147,26,.28),transparent 70%),radial-gradient(40% 40% at 70% 90%,rgba(52,210,170,.18),transparent 70%)}',
        '.ht-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:clamp(1rem,3vw,2rem);align-items:center}',
        '@media (max-width:860px){.ht-grid{grid-template-columns:minmax(0,1fr)}}',
        '.ht-badge{display:inline-flex;align-items:center;gap:.45rem;font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:.35rem .7rem;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#ffcf8a}',
        '.ht-badge i{width:.45rem;height:.45rem;border-radius:50%;background:#34d27b;box-shadow:0 0 8px #34d27b}',
        '.home-trade h2{font-family:"Bricolage Grotesque","Inter",sans-serif;font-weight:800;font-size:clamp(1.4rem,3vw,2rem);line-height:1.15;letter-spacing:-.02em;margin:.8rem 0 .5rem;color:#fff}',
        '.ht-lead{color:rgba(242,238,233,.72);font-size:.95rem;margin:0 0 1rem;max-width:34rem}',
        '.ht-list{list-style:none;padding:0;margin:0 0 1.2rem;display:grid;gap:.45rem;font-size:.9rem;color:rgba(242,238,233,.85)}',
        '.ht-list li{display:flex;gap:.55rem;align-items:flex-start}.ht-list b{color:#fff}',
        '.ht-form{display:flex;flex-wrap:wrap;gap:.5rem;align-items:stretch}',
        '.home-trade .ht-form input[type=email]{flex:1 1 14rem;min-width:0;min-height:2.9rem;padding:.6rem .95rem;border-radius:.9rem;border:1px solid rgba(255,255,255,.18)!important;background:rgba(0,0,0,.3)!important;color:#fff!important;font:inherit;outline:none;box-shadow:none}.home-trade .ht-form input[type=email]::placeholder{color:rgba(242,238,233,.45)}',
        '.ht-form input[type=email]:focus{border-color:#8ea2ff;box-shadow:0 0 0 3px rgba(142,162,255,.25)}',
        '.ht-btn{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;min-height:2.9rem;padding:0 1.2rem;border-radius:.9rem;border:0;font:inherit;font-weight:800;color:#1d1916;background:linear-gradient(135deg,#ffc56b,#f7931a);cursor:pointer;text-decoration:none;white-space:nowrap;box-shadow:0 10px 24px -10px rgba(247,147,26,.8)}',
        '.ht-btn:disabled{opacity:.6;cursor:default}',
        '.ht-ghost{display:inline-flex;align-items:center;min-height:2.9rem;padding:0 1rem;border-radius:.9rem;color:#fff;border:1px solid rgba(255,255,255,.2);text-decoration:none;font-weight:700}',
        '.ht-note{width:100%;font-size:.75rem;color:rgba(242,238,233,.55);margin:.35rem 0 0}.ht-note a{color:rgba(242,238,233,.8)}',
        '.ht-link{background:none;border:0;padding:0;font:inherit;color:rgba(242,238,233,.85);text-decoration:underline;cursor:pointer}',
        '.ht-hp{position:absolute!important;left:-9999px!important;width:1px;height:1px;opacity:0}',
        '.ht-msg{width:100%;font-size:.88rem;margin:.4rem 0 0;font-weight:600}.ht-msg.ok{color:#5fe39b}.ht-msg.bad{color:#ff9a9a}',
        // the mock terminal
        '.ht-term{position:relative;border-radius:1.4rem;padding:1rem;background:linear-gradient(155deg,rgba(255,255,255,.1),rgba(255,255,255,.035));border:1px solid rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 24px 50px -24px rgba(0,0,0,.8)}',
        '.ht-top{display:flex;align-items:center;gap:.7rem;margin-bottom:.8rem}',
        '.ht-logo{display:grid;place-items:center;width:2rem;height:2rem;border-radius:.65rem;font-weight:900;color:#fff;background:linear-gradient(135deg,#ffb547,#f7931a 55%,#e2761b)}',
        '.ht-px{font-size:1.45rem;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:#fff}.ht-px small{display:block;font-size:.66rem;font-weight:700;letter-spacing:.06em;color:rgba(242,238,233,.5);text-transform:uppercase}',
        '.ht-clock{margin-left:auto;display:flex;align-items:center;gap:.5rem;padding:.25rem .6rem .25rem .3rem;border-radius:999px;background:rgba(255,255,255,.08)}',
        '.ht-clock svg{width:1.7rem;height:1.7rem;transform:rotate(-90deg)}.ht-clock b{font-variant-numeric:tabular-nums;font-size:1rem}',
        '.ht-chart{display:block;width:100%;height:7.5rem;border-radius:.9rem;background:rgba(0,0,0,.18)}',
        '.ht-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.6rem;margin-top:.7rem}',
        '.ht-card{position:relative;border-radius:1rem;padding:.75rem .85rem;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);overflow:hidden}',
        '.ht-card small{display:block;font-size:.62rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:rgba(242,238,233,.5);margin-bottom:.3rem}',
        '.ht-blur{filter:blur(5px);user-select:none;pointer-events:none}',
        '.ht-bar{display:flex;height:1.6rem;border-radius:.6rem;overflow:hidden;font-size:.75rem;font-weight:800}.ht-bar span{display:flex;align-items:center;padding:0 .5rem}',
        '.ht-lock{position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-size:.78rem;font-weight:700;color:#fff;background:rgba(16,14,22,.35)}',
        '.ht-lock span{padding:.35rem .7rem;border-radius:999px;background:rgba(16,14,22,.75);border:1px solid rgba(255,255,255,.15)}',
        '.ht-cap{margin:.6rem 0 0;font-size:.7rem;color:rgba(242,238,233,.45);text-align:right}'
    ].join('');
    document.head.appendChild(css);

    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    // A fixed sample price path for the mini chart (the preview's shape, not live data).
    var path = [40, 46, 43, 52, 49, 58, 55, 63, 60, 57, 66, 70, 64, 72, 69, 78, 74, 81, 77, 85];
    var chart = '<svg class="ht-chart" viewBox="0 0 200 75" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="htg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34d27b" stop-opacity=".35"/><stop offset="1" stop-color="#34d27b" stop-opacity="0"/></linearGradient></defs>'
        + '<line x1="0" x2="200" y1="45" y2="45" stroke="#8ea2ff" stroke-width=".8" stroke-dasharray="3 3" opacity=".8"/>'
        + '<path d="M0 ' + (75 - path[0] * .8) + path.map(function (v, i) { return ' L' + (i * 200 / (path.length - 1)).toFixed(1) + ' ' + (75 - v * .8).toFixed(1); }).join('') + ' L200 75 L0 75 Z" fill="url(#htg)"/>'
        + '<polyline fill="none" stroke="#34d27b" stroke-width="1.6" vector-effect="non-scaling-stroke" points="' + path.map(function (v, i) { return (i * 200 / (path.length - 1)).toFixed(1) + ',' + (75 - v * .8).toFixed(1); }).join(' ') + '"/></svg>';

    var cta = signedIn
        ? '<div class="ht-form"><a class="ht-btn" href="/trade/">Request access →</a><a class="ht-ghost" href="/trade/">Already a member? Open Trade</a><p class="ht-note">You’ll join the waitlist from your account; the owner reviews every request.</p></div>'
        : '<form class="ht-form" id="ht-form" novalidate><label class="ht-hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>'
        + '<input type="email" id="ht-email" name="email" required autocomplete="email" placeholder="you@example.com" aria-label="Your email address" maxlength="254">'
        + '<button class="ht-btn" type="submit" id="ht-send">Request access</button>'
        + '<p class="ht-note">Invite-only. We’ll only use your email to reply about access. See the <a href="/trade-terms">Trade terms</a> and <a href="/disclaimer">risk disclaimer</a>. Have an account? <a href="/login">Sign in</a> to request from it.</p>'
        + '<p class="ht-msg" id="ht-msg" role="status" aria-live="polite"></p></form>';

    sec.innerHTML = '<div class="ht-grid"><div>'
        + '<span class="ht-badge"><i></i>WebDesks Trade · private beta</span>'
        + '<h2 id="ht-title">A pro terminal for Bitcoin’s 15-minute markets</h2>'
        + '<p class="ht-lead">Live odds for every 15-minute window, the Kalshi order book and flow, and a model that tests and improves itself — all in one calm, glassy dashboard.</p>'
        + '<ul class="ht-list"><li>📈<span><b>Model odds every second</b> and the best position right now</span></li><li>🧠<span><b>Self-learning model</b> plus a strategy lab that paper-trades 27 rules</span></li><li>🛡️<span><b>Risk guard</b>, pre-trade checklist and an auto-settling journal</span></li></ul>'
        + cta + '</div>'
        + '<div class="ht-term" aria-label="Preview of the Trade dashboard">'
        + '<div class="ht-top"><span class="ht-logo">₿</span><div class="ht-px"><small>BTC · live</small><span id="ht-px">—</span></div>'
        + '<div class="ht-clock" title="Time left in this 15-minute window"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="4"/><circle id="ht-ring" cx="18" cy="18" r="15" fill="none" stroke="#5b7bff" stroke-width="4" stroke-linecap="round" stroke-dasharray="94.25"/></svg><b id="ht-left">--:--</b></div></div>'
        + chart
        + '<div class="ht-row"><div class="ht-card"><small>Best position now</small><div class="ht-blur"><b style="font-size:1.05rem">Buy UP @ 42¢</b><div style="font-size:.75rem;opacity:.7">Edge +9¢ · EV $0.07</div></div><div class="ht-lock"><span>🔒 Members only</span></div></div>'
        + '<div class="ht-card"><small>Model odds</small><div class="ht-blur"><div class="ht-bar"><span style="width:62%;background:rgba(52,210,123,.55)">▲ 62%</span><span style="flex:1;justify-content:flex-end;background:rgba(255,91,91,.45)">38% ▼</span></div></div><div class="ht-lock"><span>🔒 Request access</span></div></div></div>'
        + '<p class="ht-cap">Preview · live BTC price and window clock, sample analysis</p></div></div>';

    // Live price (public Coinbase ticker) and the real window clock, only while visible.
    var pxEl = document.getElementById('ht-px'), leftEl = document.getElementById('ht-left'), ring = document.getElementById('ht-ring');
    var visible = false, pxAt = 0;
    function tick() {
        if (!visible || document.hidden) return;
        var now = Date.now(), len = 900000, left = len - (now % len);
        var m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
        leftEl.textContent = m + ':' + (s < 10 ? '0' : '') + s;
        ring.setAttribute('stroke-dashoffset', String(94.25 * (1 - left / len)));
        if (now - pxAt > 10000) {
            pxAt = now;
            fetch('https://api.exchange.coinbase.com/products/BTC-USD/ticker', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
                var p = j && +j.price;
                if (p > 0) pxEl.textContent = '$' + p.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            }).catch(function () { });
        }
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es.some(function (e) { return e.isIntersecting; }); if (visible) tick(); }).observe(sec);
    else visible = true;
    setInterval(tick, 1000);

    // Request access (guests)
    var form = document.getElementById('ht-form');
    if (!form) return;
    // Already asked from this device: say so instead of showing the form again.
    var asked = ''; try { asked = localStorage.getItem('wdTradeAsked') || ''; } catch (e) { }
    if (asked) {
        var note = document.createElement('div');
        note.innerHTML = '<p class="ht-msg ok" role="status">✓ Request received' + (asked.indexOf('@') > 0 ? ' for <b>' + esc(asked) + '</b>' : '') + ' — we’ll email you about access.</p><p class="ht-note"><button type="button" class="ht-link" id="ht-again">Use a different email</button> · <a href="/login?mode=signup">Create a free account</a> to request from Trade.</p>';
        form.hidden = true; form.parentNode.insertBefore(note, form);
        document.getElementById('ht-again').onclick = function () { note.remove(); form.hidden = false; try { localStorage.removeItem('wdTradeAsked'); } catch (e) { } document.getElementById('ht-email').focus(); };
    }
    form.addEventListener('submit', function (e) {
        e.preventDefault();
        var email = document.getElementById('ht-email'), btn = document.getElementById('ht-send'), msg = document.getElementById('ht-msg');
        var v = email.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { msg.className = 'ht-msg bad'; msg.textContent = 'Please enter a valid email address.'; email.focus(); return; }
        btn.disabled = true; btn.textContent = 'Sending…'; msg.textContent = '';
        fetch('/api/inbox', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind: 'trade_access', email: v, website: form.website.value, t: Date.now() - openedAt })
        }).then(function (r) { return r.json().catch(function () { return { ok: false }; }); }).then(function (j) {
            if (j && j.ok) {
                form.innerHTML = '<p class="ht-msg ok" role="status">✓ Thanks! We’ll email <b>' + esc(v) + '</b> about access.</p><p class="ht-note">Want it sooner? <a href="/login?mode=signup">Create a free account</a> and request from Trade.</p>';
                try { localStorage.setItem('wdTradeAsked', v); } catch (x) { }
            } else {
                btn.disabled = false; btn.textContent = 'Request access';
                msg.className = 'ht-msg bad'; msg.textContent = (j && j.error) || 'Something went wrong — please email hello@webdesks.app.';
            }
        }).catch(function () {
            btn.disabled = false; btn.textContent = 'Request access';
            msg.className = 'ht-msg bad'; msg.textContent = 'Couldn’t send — check your connection or email hello@webdesks.app.';
        });
    });
})();
