#!/usr/bin/env node
// Sitemap check for webdesks.app. Reads files only and changes nothing.
// Fails (exit 1) when sitemap.xml:
//   - has a <url> block with no <loc> or more than one <loc>,
//   - lists the same address twice,
//   - leaves out a blog post (blog/*.html) or a tool page (tool-routes.js),
//   - has an entry with no <lastmod>, or one that isn't a real YYYY-MM-DD day
//     on or before today (fill a missing one with
//     node .github/scripts/page-lastmod.cjs --fill, which dates it from git).
// Run it from the repo root: node .github/scripts/check-sitemap.cjs
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const ORIGIN = 'https://webdesks.app';
const xml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const problems = [];

// 1. One <loc> per <url>.
const blocks = xml.match(/<url>[\s\S]*?<\/url>/g) || [];
const locs = [];
blocks.forEach((b, i) => {
  const found = [...b.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
  if (found.length !== 1) problems.push(`url entry ${i + 1} has ${found.length} <loc> tags${found.length ? ': ' + found.join(', ') : ''}`);
  locs.push(...found);
});
const stray = (xml.replace(/<url>[\s\S]*?<\/url>/g, '').match(/<loc>/g) || []).length;
if (stray) problems.push(`${stray} <loc> tag(s) outside any <url> entry`);

// 2. No address listed twice.
const seen = new Map();
locs.forEach((l) => seen.set(l, (seen.get(l) || 0) + 1));
for (const [l, n] of seen) if (n > 1) problems.push(`${l} is listed ${n} times`);

// 3. Every blog post and tool page is listed.
const listed = new Set(locs);
const blogDir = path.join(ROOT, 'blog');
fs.readdirSync(blogDir)
  .filter((f) => f.endsWith('.html') && f !== 'index.html')
  .forEach((f) => {
    const html = fs.readFileSync(path.join(blogDir, f), 'utf8');
    if (/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html)) return;
    const url = `${ORIGIN}/blog/${f.replace(/\.html$/, '')}`;
    if (!listed.has(url)) problems.push(`blog post missing from the sitemap: ${url}`);
  });
const { ROUTES } = require(path.join(ROOT, 'tool-routes.js'));
ROUTES.forEach((r) => {
  const url = `${ORIGIN}/tools/${r.slug}`;
  if (!listed.has(url)) problems.push(`tool page missing from the sitemap: ${url}`);
});

// 4. Every entry has a real last-updated day, never in the future.
const tomorrow = new Date(Date.now() + 36 * 3600 * 1000).toISOString().slice(0, 10);
blocks.forEach((b) => {
  const loc = (b.match(/<loc>\s*([^<\s]+)/) || [])[1] || '(no loc)';
  const mods = [...b.matchAll(/<lastmod>\s*([^<\s]*)\s*<\/lastmod>/g)].map((m) => m[1]);
  if (mods.length !== 1) return problems.push(`${loc} has ${mods.length} <lastmod> tags (run node .github/scripts/page-lastmod.cjs --fill)`);
  const d = mods[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d + 'T00:00:00Z')) || new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) !== d) problems.push(`${loc} has a <lastmod> that isn't a YYYY-MM-DD day: ${d}`);
  else if (d > tomorrow) problems.push(`${loc} has a <lastmod> in the future: ${d}`);
});

if (problems.length) {
  console.error(`✖ sitemap.xml check failed (${problems.length}):`);
  problems.forEach((p) => console.error('  - ' + p));
  process.exit(1);
}
console.log(`✔ sitemap.xml: ${blocks.length} entries, one address each, no repeats, every blog post and all ${ROUTES.length} tool pages listed, every entry dated`);
