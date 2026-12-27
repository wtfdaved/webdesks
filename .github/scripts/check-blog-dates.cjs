// Blog dates agree: the blog card (data-published), the post's share date
// (article:published_time), its search data (JSON-LD datePublished) and the
// date shown on the page (<time datetime>). Run: node .github/scripts/check-blog-dates.cjs
const fs = require('fs'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..', '..');
const blog = path.join(dir, 'blog');
const index = fs.readFileSync(path.join(blog, 'index.html'), 'utf8');
const cards = {};
for (const m of index.matchAll(/<a href="\/blog\/([a-z0-9-]+)"[^>]*data-published="(\d{4}-\d{2}-\d{2})"/g)) cards[m[1]] = m[2];
let fails = 0, checked = 0;
for (const f of fs.readdirSync(blog).filter(f => f.endsWith('.html') && f !== 'index.html')) {
  const slug = f.replace(/\.html$/, ''), html = fs.readFileSync(path.join(blog, f), 'utf8');
  const og = (html.match(/<meta property="article:published_time" content="([^"]+)"/) || [])[1];
  const ld = (html.match(/"datePublished":\s*"([^"]+)"/) || [])[1];
  const shown = (html.match(/<time datetime="([^"]+)"/) || [])[1];
  const dates = { card: cards[slug], share: og && og.slice(0, 10), search: ld && ld.slice(0, 10), page: shown && shown.slice(0, 10) };
  const present = Object.entries(dates).filter(([, v]) => v);
  const same = new Set(present.map(([, v]) => v)).size <= 1;
  checked++;
  if (!same) { fails++; console.log('FAIL', slug, JSON.stringify(dates)); }
}
console.log(fails ? `${fails} of ${checked} posts have dates that disagree` : `all ${checked} posts agree`);
process.exit(fails ? 1 : 0);
