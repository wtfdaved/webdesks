// Version tags on the app's own scripts in index.html.
// Each local <script src="/file.js"> gets ?v= and the first 8 characters of
// the file's SHA-256, so a changed file has a new address and every visitor
// (and Cloudflare's cache) fetches it fresh, while unchanged files keep
// their cached copy. Hand-set tags like ?v=46 are left alone.
// Check: node .github/scripts/asset-versions.cjs
// Update the tags after changing a script: node .github/scripts/asset-versions.cjs --fix
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const args = process.argv.slice(2);
const fix = args.includes('--fix');
const dir = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', '..');
const page = path.join(dir, 'index.html');
const html = fs.readFileSync(page, 'utf8');
const stale = [];
let tagged = 0;
const out = html.replace(/(<script\b[^>]*\bsrc=")(\/[A-Za-z0-9_\-\/.]+\.js)(\?v=[0-9a-f]{8})?(")/g, (all, pre, src, tag, post) => {
  const file = path.join(dir, src);
  if (!fs.existsSync(file)) return all;
  const want = '?v=' + crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
  tagged++;
  if (tag !== want) stale.push(`${src}: ${tag || 'no tag'} -> ${want}`);
  return pre + src + want + post;
});
// A hand-set tag (like ?v=47) is a choice someone made; leave it.
if (fix) {
  if (out !== html) fs.writeFileSync(page, out);
  console.log(stale.length ? `Updated ${stale.length} of ${tagged} script tags` : `All ${tagged} script tags already current`);
  stale.forEach(s => console.log('  ' + s));
  process.exit(0);
}
if (stale.length) {
  console.log(`${stale.length} of ${tagged} script tags in index.html are out of date. Run: node .github/scripts/asset-versions.cjs --fix`);
  stale.forEach(s => console.log('  ' + s));
  process.exit(1);
}
console.log(`All ${tagged} script tags in index.html match their files`);
