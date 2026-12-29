// What counts as a text change for sitemap dates (page-lastmod.cjs). The post
// byline's own date and reading time don't count; every other date does.
// Run: node .github/scripts/check-page-lastmod.cjs
const path = require('path');
const { readerText } = require(path.join(__dirname, 'page-lastmod.cjs'));

const page = ({ title = 'Box Breathing', desc = 'Learn box breathing.', byline = '', body = '<p>Breathe in for four.</p>' } = {}) => `<!doctype html><html><head>
<title>${title}</title><meta name="description" content="${desc}"></head><body>
<header><a href="/">WebDesks</a></header>
<div class="hero"><h1>${title}</h1>
<div class="flex"><span>By WebDesks Team</span>${byline}<span>·</span><span>Wellbeing &amp; Focus</span></div></div>
<main>${body}</main><footer>© 2026</footer></body></html>`;
const date = (iso, shown) => `<span>·</span><time datetime="${iso}">${shown}</time>`;
const read = (n) => `<span>·</span><span>${n} min read</span>`;

let fails = 0;
const same = (name, a, b, want) => {
  const got = readerText(a) === readerText(b);
  if (got !== want) fails++;
  console.log(got === want ? 'PASS' : 'FAIL', name, got === want ? '' : `(expected ${want ? 'no change' : 'a change'})`);
};

same('adding a byline date is not a change', page({ byline: read(9) }), page({ byline: date('2026-03-17', 'March 17, 2026') + read(9) }), true);
same('changing the byline date is not a change', page({ byline: date('2026-03-17', 'March 17, 2026') }), page({ byline: date('2026-12-19', 'December 19, 2026') }), true);
same('changing the reading time is not a change', page({ byline: read(9) }), page({ byline: read(10) }), true);
same('a new effective date in the body is a change',
  page({ body: '<p>Effective date: March 17, 2026.</p>' }), page({ body: '<p>Effective date: December 28, 2026.</p>' }), false);
same('a new example date in the body is a change',
  page({ body: '<p>For example, 2027-01-31 rolls to 2027-02-28.</p>' }), page({ body: '<p>For example, 2027-01-31 rolls to 2027-02-29.</p>' }), false);
same('a date in the title is a change', page({ title: 'Plan 2026' }), page({ title: 'Plan 2027' }), false);
same('a date in the description is a change', page({ desc: 'Updated March 2026.' }), page({ desc: 'Updated December 28, 2026.' }), false);
same('a <time> outside the byline is a change',
  page({ body: '<p>Sale ends <time datetime="2027-01-05">January 5, 2027</time>.</p>' }), page({ body: '<p>Sale ends <time datetime="2027-01-12">January 12, 2027</time>.</p>' }), false);
same('a reading-time phrase outside the byline is a change',
  page({ body: '<p>Takes 5 min read aloud.</p>' }), page({ body: '<p>Takes 7 min read aloud.</p>' }), false);
same('header and footer changes are not a change',
  page(), page().replace('© 2026', '© 2027').replace('>WebDesks</a>', '>WebDesks app</a>'), true);

console.log(fails ? `${fails} check(s) failed` : 'all sitemap date checks passed');
process.exit(fails ? 1 : 0);
