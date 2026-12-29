// Cloudflare Pages: /tools/ and /tools/<slug>.
//
// Cloudflare Pages serves the repository as-is (no build step), so each
// tool's SEO page is rendered on request from index.html: its own title,
// description, canonical URL, structured data and About card.
// An address that isn't a tool gets the site's 404 page with a 404 status.
// If a real tool's page can't be built, it falls back to the plain app,
// which opens the tool from the URL by itself.
import pages from '../../tool-pages.js';

const HTML = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate' };

export async function onRequestGet(context) {
    const { request, env, params } = context;
    // A trailing slash can arrive as an empty last segment; drop only that one.
    const parts = [].concat(params.path || []);
    if (parts.length && parts[parts.length - 1] === '') parts.pop();
    const app = () => env.ASSETS.fetch(new URL('/', request.url));
    const notFound = async () => {
        const nf = await env.ASSETS.fetch(new URL('/404', request.url));
        return new Response(nf.body, { status: 404, headers: HTML });
    };
    const path = '/tools/' + parts.join('/');
    // /tools/, /tools/index.html, /tools/INDEX.HTM: the tools index.
    if (pages.isIndexPath(path)) return new Response(pages.renderToolsIndex(), { headers: HTML });
    // The same parser the app uses in the browser (tool-routes.js), so both agree on every address.
    // An empty segment (/tools//x) is not a tool address.
    const slug = parts.some(p => !p) ? null : pages.slugFromPath(path);
    const route = slug && Object.prototype.hasOwnProperty.call(pages.bySlug, slug) ? pages.bySlug[slug] : null;
    if (!route) return notFound();
    try {
        const res = await app();
        if (!res.ok) return res;
        return new Response(pages.renderToolPage(await res.text(), route), { headers: HTML });
    } catch (e) {
        // A real tool whose SEO page couldn't be built still opens in the plain app.
        return app();
    }
}
