// The home page's title and description are kept twice in index.html: in
// <title>/<meta name="description">, and on <html data-home-title/-desc>,
// which the app uses to restore them when a reader comes back to the
// dashboard from a tool (a /tools/<slug> page arrives with the tool's own
// <title>). This fails when the two copies drift apart.
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const pick = (re) => (html.match(re) || [])[1];
const pairs = [
  ['title', pick(/<title>([\s\S]*?)<\/title>/), pick(/<html[^>]*\sdata-home-title="([^"]*)"/)],
  ['description', pick(/<meta name="description" content="([^"]*)">/), pick(/<html[^>]*\sdata-home-desc="([^"]*)"/)],
];
let bad = 0;
for (const [name, head, attr] of pairs) {
  if (!head || !attr || head !== attr) {
    console.error(`index.html: the home ${name} on <html> (${attr}) doesn't match the one in <head> (${head}).`);
    bad++;
  }
}
if (/Free Online Planner, Focus & Developer Tools/.test(html)) {
  console.error('index.html still restores the old home title.');
  bad++;
}
if (bad) process.exit(1);
console.log('Home title and description match on <html> and in <head>.');
