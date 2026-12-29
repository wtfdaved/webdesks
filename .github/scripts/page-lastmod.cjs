#!/usr/bin/env node
// Last-updated dates for sitemap.xml, from git history.
// A page's date is the day (El Paso / Denver time) of the newest commit that
// changed what a reader or a search engine sees on it: the <title>, the meta
// description, and the text of the page outside its header, nav and footer.
// Commits that only touch markup, scripts, styles or the shared site chrome
// (a new logo, an accessibility landmark, an asset version tag) don't count,
// so a page doesn't claim to be new when its words haven't changed.
//
//   node .github/scripts/page-lastmod.cjs            list the date for every
//                                                    sitemap entry with no <lastmod>
//   node .github/scripts/page-lastmod.cjs --fill     write those dates into sitemap.xml
//   node .github/scripts/page-lastmod.cjs --stale    list entries whose <lastmod> is older
//                                                    than the page's last text change
//   node .github/scripts/page-lastmod.cjs --stale --fill   move those dates forward
//   node .github/scripts/page-lastmod.cjs FILE...    print the date for each file
//
// Needs full git history (git fetch --unshallow on a shallow clone).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = process.cwd();
const ORIGIN = 'https://webdesks.app';
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });

const decode = (s) =>
  s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&[a-z]+;|&#\d+;/g, ' ');

// The byline under a post's title ("By WebDesks Team · March 17, 2026 · 9 min
// read · Wellbeing") carries its own publish date and reading time. Those two,
// and the · between parts, are left out, so adding or changing a byline date
// doesn't date the page. Every other date stays in: an effective date, an
// example date or a date in the title or description is a real change.
const BYLINE = /<span>By [^<]*<\/span>[\s\S]*?<\/div>/gi;
function dropBylineDate(html) {
  return html.replace(BYLINE, (byline) =>
    byline
      .replace(/<time\b[^>]*>[\s\S]*?<\/time>/gi, ' ')
      .replace(/<span>\s*\d+\s+min read\s*<\/span>/gi, ' ')
      .replace(/<span>\s*·\s*<\/span>/g, ' '));
}

/** What a reader sees: title, description and the words outside the chrome. */
function readerText(html) {
  const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const desc = (html.match(/<meta\s+name="description"\s+content="([^"]*)"/i) || [])[1] || '';
  let body = (html.match(/<body[\s\S]*<\/body>/i) || [html])[0];
  body = dropBylineDate(body)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(header|nav|footer)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return [title, desc, decode(body)]
    .map((s) => decode(s).replace(/\s+/g, ' ').trim())
    .join('\n');
}

function denverDay(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

/** Newest day the reader text of `file` changed (today if it differs from HEAD). */
function lastChanged(file) {
  const rel = path.relative(ROOT, path.resolve(ROOT, file));
  const commits = git('log', '--format=%H %cI', '--follow', '--', rel).trim().split('\n').filter(Boolean).map((l) => l.split(' '));
  if (!commits.length) return null;
  const at = (sha) => {
    try { return readerText(git('show', `${sha}:${rel}`)); } catch { return null; }
  };
  const working = fs.existsSync(path.join(ROOT, rel)) ? readerText(fs.readFileSync(path.join(ROOT, rel), 'utf8')) : null;
  if (working !== null && working !== at('HEAD')) return denverDay(new Date().toISOString());
  for (let i = 0; i < commits.length; i++) {
    const [sha, when] = commits[i];
    const before = i + 1 < commits.length ? at(commits[i + 1][0]) : null;
    if (at(sha) !== before) return denverDay(when);
  }
  return denverDay(commits[commits.length - 1][1]);
}

/** Which file serves a sitemap address. */
function fileFor(url) {
  const p = url.replace(ORIGIN, '').replace(/^\//, '');
  const tries = p === '' ? ['index.html'] : p.endsWith('/') ? [`${p}index.html`] : [`${p}.html`, `${p}/index.html`];
  return tries.find((t) => fs.existsSync(path.join(ROOT, t))) || null;
}

module.exports = { readerText };
if (require.main !== module) return;

const args = process.argv.slice(2);
if (args.length && !args[0].startsWith('--')) {
  for (const f of args) console.log(`${lastChanged(f) || 'no history'}  ${f}`);
  process.exit(0);
}
const fill = args.includes('--fill');
const stale = args.includes('--stale');
const sitemapPath = path.join(ROOT, 'sitemap.xml');
let xml = fs.readFileSync(sitemapPath, 'utf8');
let missing = 0, filled = 0;
xml = xml.replace(/<url>([\s\S]*?)<\/url>/g, (block, inner) => {
  const loc = (inner.match(/<loc>\s*([^<\s]+)\s*<\/loc>/) || [])[1];
  const current = (inner.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/) || [])[1];
  if (current && !stale) return block;
  const file = loc && fileFor(loc);
  const day = file && lastChanged(file);
  // Only ever move a date forward: an older git date may just mean the words
  // were set by hand on a day git can't see.
  if (current) {
    if (!day || day <= current.slice(0, 10)) return block;
    missing++;
    console.log(`${current} -> ${day}  ${loc}  (${file})`);
    if (!fill) return block;
    filled++;
    return block.replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${day}</lastmod>`);
  }
  missing++;
  console.log(`${day || '??????????'}  ${loc}${file ? `  (${file})` : '  (no file found)'}`);
  if (!fill || !day) return block;
  filled++;
  return block.replace(/(<loc>[^<]*<\/loc>)(\s*)/, `$1$2<lastmod>${day}</lastmod>$2`);
});
if (fill) fs.writeFileSync(sitemapPath, xml);
const what = stale ? 'out-of-date' : 'missing';
console.log(fill ? `filled ${filled} of ${missing} ${what} dates` : `${missing} entries have ${stale ? 'an out-of-date' : 'no'} <lastmod>`);
