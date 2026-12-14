// WebDesks Trade — public landing page (/trade/): a live BTC price and the
// current 15-minute window clock (ET), straight from the public Coinbase feed.
(() => {
    const $ = id => document.getElementById(id);
    const fmt = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const LEN = 900000;
    const clock = () => {
        const now = Date.now(), end = Math.floor(now / LEN) * LEN + LEN, s = Math.max(0, Math.round((end - now) / 1000));
        $('ll-left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        $('ll-end').textContent = new Date(end).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET';
    };
    let fails = 0;
    const price = async () => {
        if (document.hidden) return;
        try {
            const r = await fetch('https://api.exchange.coinbase.com/products/BTC-USD/ticker', { cache: 'no-store' });
            const j = await r.json();
            if (isFinite(+j.price)) { $('ll-px').textContent = fmt(+j.price); fails = 0; }
        } catch (e) { if (++fails > 3) $('ll-px').textContent = 'offline'; }
    };
    clock(); price();
    setInterval(clock, 1000);
    setInterval(price, 5000);
    // Signed in already? Skip the sign-up pitch.
    try {
        const v = JSON.parse(localStorage.getItem('sb-webdesks-auth') || 'null');
        if (v && (v.access_token || (v.currentSession && v.currentSession.access_token))) {
            $('land-join').hidden = true;
            $('land-signin').textContent = 'Open terminal'; $('land-signin').href = '/trade/app/';
        }
    } catch (e) { }
})();
