// Groceries smart add: runs groceries.js against a stand-in page and checks
// that quantities, prices and aisles land where they should. Covers the fixes
// from Jan 2027: a newly typed price replaces the old one on an item already
// on the list, an unpriced repeat keeps the price, a remembered price never
// overwrites a typed one (even $0), and the built-in recipe items "Frozen
// stir-fry vegetables" and "Chickpeas" go to Frozen and Pantry.
// Run: node .github/scripts/check-groceries-add.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(dir, 'groceries.js'), 'utf8');

function freshApp(saved) {
  const store = new Map();
  if (saved) store.set('wd_grocery', JSON.stringify(saved));
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const app = { showToast() {}, escapeHtml: (s) => s, _grocChanged() {} };
  const document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const ctx = { app, localStorage, document, console, Date, Math, JSON, Object, Number, String, window: {} };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  app.initGroceries();
  return app;
}
const items = (app) => app._gList().items;
const find = (app, name) => items(app).find((i) => i.name.toLowerCase() === name.toLowerCase());
const total = (app) => items(app).reduce((s, i) => s + (Number(i.price) || 0), 0);

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`ok   ${label}`);
  else { failed++; console.log(`FAIL ${label}${detail ? ` (${detail})` : ''}`); }
}

{
  const app = freshApp();
  app.groceryAdd('2 lb chicken $8, milk, eggs x12');
  const c = find(app, 'chicken'), m = find(app, 'milk'), e = find(app, 'eggs');
  check('the advertised line makes three items', items(app).length === 3, String(items(app).length));
  check('chicken keeps quantity, price and aisle', c && c.qty === '2 lb' && c.price === 8 && c.aisle === 'Meat & seafood', JSON.stringify(c));
  check('milk goes to Dairy & eggs', m && m.aisle === 'Dairy & eggs', m && m.aisle);
  check('eggs x12 keeps its count', e && e.qty === '12', e && e.qty);
}
{
  const app = freshApp();
  app.groceryAdd('2 lb chicken $8');
  app.groceryAdd('3 lb chicken $10.50');
  const c = find(app, 'chicken');
  check('adding again with a new price replaces the old price', c && c.price === 10.5, c && String(c.price));
  check('adding again updates the quantity', c && c.qty === '3 lb', c && c.qty);
  check('no second chicken row', items(app).length === 1, String(items(app).length));
  check('the cart total uses the new price', total(app) === 10.5, String(total(app)));
  app.groceryAdd('chicken');
  check('an unpriced repeat keeps the price', find(app, 'chicken').price === 10.5, String(find(app, 'chicken').price));
}
{
  const app = freshApp({ lists: [{ id: 'a', name: 'Groceries', emoji: '', items: [] }], active: 'a', prices: { milk: 99 }, history: {}, recipes: [{ id: 'r', name: 'x', ingredients: [] }] });
  app.groceryAdd('milk $0');
  check('a typed $0 is not replaced by a remembered price', find(app, 'milk').price === 0, String(find(app, 'milk').price));
  app.groceryAdd('milk');
  check('an unpriced repeat does not bring back the remembered price', find(app, 'milk').price === 0, String(find(app, 'milk').price));
}
{
  const app = freshApp({ lists: [{ id: 'a', name: 'Groceries', emoji: '', items: [] }], active: 'a', prices: { bread: 3.5 }, history: {}, recipes: [{ id: 'r', name: 'x', ingredients: [] }] });
  app.groceryAdd('bread');
  check('a new unpriced item still fills in its remembered price', find(app, 'bread').price === 3.5, String(find(app, 'bread').price));
}
{
  const app = freshApp();
  const stir = app.groc.recipes.find((r) => r.name === 'Stir-fry');
  const salad = app.groc.recipes.find((r) => r.name === 'Big salad bowls');
  app.recipeToList = undefined;
  app.groceryAdd(stir.ingredients.join(','));
  app.groceryAdd(salad.ingredients.join(','));
  const fz = find(app, 'Frozen stir-fry vegetables'), cp = find(app, 'Chickpeas');
  check('Frozen stir-fry vegetables goes to Frozen', fz && fz.aisle === 'Frozen', fz && fz.aisle);
  check('Chickpeas goes to Pantry', cp && cp.aisle === 'Pantry', cp && cp.aisle);
  check('plain vegetables still go to Produce', app._aisleFor('Broccoli') === 'Produce', app._aisleFor('Broccoli'));
  check('ice cream still goes to Frozen', app._aisleFor('Ice cream') === 'Frozen', app._aisleFor('Ice cream'));
}
{
  const app = freshApp({ lists: [{ id: 'a', name: 'Groceries', emoji: '', items: [] }], active: 'a', prices: {}, history: { 'frozen pizza': { aisle: 'Other' } }, recipes: [{ id: 'r', name: 'x', ingredients: [] }] });
  check('an aisle the reader picked still wins', app._aisleFor('Frozen pizza') === 'Other', app._aisleFor('Frozen pizza'));
}

if (failed) { console.log(`\n${failed} grocery check(s) failed`); process.exit(1); }
console.log('\nAll grocery smart-add checks passed');
