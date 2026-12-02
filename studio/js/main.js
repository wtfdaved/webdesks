// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — boot: sign-in check, storage, router.
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    let current = null; // 'home' | 'design' | 'video'

    function gate(msg) {
        S.$('#boot').hidden = true;
        S.$('#app').hidden = true;
        S.$('#gate').hidden = false;
        if (msg) S.$('#gate-note').innerHTML = msg;
    }

    async function route() {
        const h = location.hash || '#/';
        const m = h.match(/^#\/(design|video)\/([\w-]+)(?:\?(.*))?$/);
        if (current === 'design') S.editor.close();
        if (current === 'video') S.video.close();
        S.editor.hideMenus && S.editor.hideMenus();
        S.$$('.modal').forEach(x => x.close && x.close(null));
        if (m) {
            const d = await S.home.load(m[2]).catch(() => null);
            if (!d) { S.toast('That design couldn’t be found.'); current = null; location.replace('#/'); return; }
            const params = new URLSearchParams(m[3] || '');
            if (d.kind === 'video') { current = 'video'; document.title = (d.title || 'Video') + ' — WebDesks Studio'; await S.video.open(d); return; }
            current = 'design';
            document.title = (d.title || 'Design') + ' — WebDesks Studio';
            const tool = params.get('tool');
            await S.editor.open(d, {
                panel: tool === 'photo' || tool === 'bg' ? 'photo' : undefined, select: tool ? 'first-image' : undefined,
                after: tool ? async E => { await E.openPanel('photo', { focus: tool === 'bg' ? 'bg' : null }); if (tool === 'bg') { const b = S.$('#ph-bg'); if (b) b.click(); } } : undefined
            });
            if (m[3]) history.replaceState(null, '', '#/' + m[1] + '/' + m[2]);
            return;
        }
        current = 'home';
        document.title = 'WebDesks Studio — Design, Edit PDFs, Photos & Videos';
        const r = (h.match(/^#\/(designs|templates|brand)/) || [])[1] || 'home';
        await S.home.render(r);
    }

    async function boot() {
        // No session saved in this browser: show the sign-in wall straight away.
        if (!S.cloud.hasStoredSession()) {
            const cfg = window.WEBDESKS_SUPABASE || {};
            if (!cfg.url) return gate('Studio needs WebDesks accounts, which aren’t switched on here. <a href="/">Back to WebDesks</a>');
            return gate();
        }
        let user = null;
        try { user = await S.cloud.init(); }
        catch (e) { return gate('Couldn’t reach the sign-in service. Check your connection and <a href="">try again</a>.'); }
        if (!user) return gate();
        try { await S.db.open(user.id); }
        catch (e) { return gate('Studio needs browser storage (IndexedDB). Private browsing can block it.'); }
        S.$('#boot').hidden = true;
        S.$('#gate').hidden = true;
        S.$('#app').hidden = false;
        window.addEventListener('hashchange', route);
        await S.home.refreshCloud();
        S.brand.pull();
        route();
        if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
        // Ask before leaving with unsaved edits.
        window.addEventListener('beforeunload', () => { if (current === 'design') S.editor.saveNow(); if (current === 'video') S.video.saveNow(); });
    }

    boot().catch(e => { console.error(e); gate('Something went wrong starting Studio. <a href="">Reload</a>'); });
})();
