// ═══════════════════════════════════════════════════════════════
// GROCERIES — lists that sort themselves, built for ADHD brains
//
//   • Several lists (weekly shop, Costco, pharmacy run…)
//   • Smart add: "2 lb chicken $8, milk, eggs x12" → three items,
//     quantities, prices and the right aisle, in one go
//   • Grouped by aisle, so you walk the store once
//   • Shopping mode: giant tap targets, checked items fall away,
//     running total, screen stays awake; Finish trip logs the spend
//     to Money and remembers prices for next time
//   • Staples & "buy again" suggestions, a pantry with Full / Low /
//     Out (Out puts it on the list), a week meal plan and recipes
//     whose ingredients drop onto the list with one tap
//   • Spending per trip and month, and your most-bought items
//
// Storage: wd_grocery (lists + everything else in one object)
// ═══════════════════════════════════════════════════════════════
(() => {
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
    const todayStr = () => ymd(new Date());
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const load = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch (e) { return fb; } };
    const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { app.showToast('Storage is full — export something and clear space'); } };
    const esc = s => app.escapeHtml(String(s ?? ''));
    const $m = n => app.moneyFmt ? app.moneyFmt.$m(n) : (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
    const M = n => `<span class="wd-amt">${$m(n)}</span>`;
    const sum = (a, f = x => x) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
    const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1');
    const V = () => window.WDViz;

    const AISLES = [
        ['Produce', '🥬', 'apple banana orange lemon lime grape berry berries strawberry blueberry raspberry avocado tomato potato onion garlic lettuce spinach kale salad carrot celery cucumber pepper broccoli cauliflower zucchini squash mushroom herb cilantro parsley basil ginger fruit veg vegetable pear peach plum melon watermelon cantaloupe mango pineapple corn green bean asparagus cabbage scallion jalapeno sweet potato'],
        ['Bakery', '🥖', 'bread bagel bun roll tortilla pita croissant muffin cake cookie donut baguette english muffin'],
        ['Meat & seafood', '🥩', 'chicken beef pork turkey bacon sausage ham steak ground mince salmon tuna fish shrimp lamb meatball hot dog deli salami pepperoni'],
        ['Dairy & eggs', '🥛', 'milk egg cheese yogurt yoghurt butter cream sour cream cottage half and half creamer oat milk almond milk mozzarella cheddar parmesan'],
        ['Frozen', '🧊', 'frozen ice cream pizza waffle fries nugget popsicle peas ice'],
        ['Pantry', '🥫', 'rice pasta noodle flour sugar oil olive vinegar sauce salsa soup can canned bean beans lentil cereal oat oats oatmeal peanut butter jam jelly honey syrup spice salt pepper broth stock ketchup mustard mayo mayonnaise baking tea coffee chickpea garbanzo'],
        ['Snacks', '🍿', 'chip chips cracker pretzel popcorn nut nuts almond cashew granola bar candy chocolate snack trail mix'],
        ['Drinks', '🥤', 'water soda juice sparkling seltzer beer wine kombucha lemonade gatorade energy drink'],
        ['Household', '🧻', 'paper towel toilet paper tissue trash bag foil wrap ziploc detergent laundry dish soap sponge bleach cleaner battery light bulb'],
        ['Personal care', '🧴', 'shampoo conditioner soap body wash toothpaste toothbrush floss deodorant razor lotion sunscreen tampon pad vitamin medicine'],
        ['Baby & pets', '🐾', 'diaper wipe formula baby dog cat litter pet food treat'],
        ['Other', '🛒', '']
    ];
    const AISLE_NAMES = AISLES.map(a => a[0]);
    const AISLE_ICON = Object.fromEntries(AISLES.map(a => [a[0], a[1]]));
    const STAPLES = ['Milk', 'Eggs', 'Bread', 'Bananas', 'Coffee', 'Butter', 'Cheese', 'Chicken', 'Rice', 'Pasta', 'Yogurt', 'Apples', 'Onions', 'Garlic', 'Toilet paper', 'Paper towels'];
    const RECIPES = [
        { name: 'Sheet-pan chicken & veg', emoji: '🍗', ingredients: ['Chicken thighs', 'Broccoli', 'Sweet potato', 'Olive oil', 'Garlic'] },
        { name: 'Pasta night', emoji: '🍝', ingredients: ['Pasta', 'Pasta sauce', 'Ground beef', 'Parmesan', 'Salad'] },
        { name: 'Tacos', emoji: '🌮', ingredients: ['Tortillas', 'Ground turkey', 'Taco seasoning', 'Cheese', 'Lettuce', 'Salsa', 'Sour cream'] },
        { name: 'Breakfast for dinner', emoji: '🍳', ingredients: ['Eggs', 'Bread', 'Bacon', 'Fruit'] },
        { name: 'Stir-fry', emoji: '🥢', ingredients: ['Rice', 'Frozen stir-fry vegetables', 'Chicken', 'Soy sauce', 'Ginger'] },
        { name: 'Big salad bowls', emoji: '🥗', ingredients: ['Salad greens', 'Chickpeas', 'Cucumber', 'Cherry tomatoes', 'Feta', 'Dressing'] }
    ];
    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    Object.assign(app, {
        groc: null,

        initGroceries() {
            const g = load('wd_grocery', null);
            this.groc = Object.assign({ lists: [], active: '', pantry: [], recipes: [], meals: {}, prices: {}, history: {}, trips: [], staples: STAPLES.slice(0, 8), budget: 0, aisleOrder: AISLE_NAMES }, g || {});
            if (!this.groc.lists.length) { const id = uid(); this.groc.lists.push({ id, name: 'Groceries', emoji: '🛒', items: [] }); this.groc.active = id; }
            if (!this.groc.recipes.length && !g) this.groc.recipes = RECIPES.map(r => ({ id: uid(), ...r }));
        },
        _saveGroc() { save('wd_grocery', this.groc); },
        _gList() { return this.groc.lists.find(l => l.id === this.groc.active) || this.groc.lists[0]; },
        _aisleFor(name) {
            const k = ' ' + key(name) + ' ';
            const remembered = this.groc.history[key(name)]?.aisle;
            if (remembered) return remembered;
            // "Frozen stir-fry vegetables" lives in the freezer, not with the vegetables.
            if (/^frozen\b/i.test(String(name).trim())) return 'Frozen';
            let best = 'Other', len = 0;
            AISLES.forEach(([a, , kw]) => kw.split(' ').forEach(w => { if (w.length > 2 && k.includes(w) && w.length > len) { best = a; len = w.length; } }));
            // Two-word keywords ("ice cream", "paper towel").
            AISLES.forEach(([a, , kw]) => { const words = kw.split(' '); for (let i = 0; i < words.length - 1; i++) { const p = words[i] + ' ' + words[i + 1]; if (k.includes(' ' + p) && p.length > len) { best = a; len = p.length; } } });
            return best;
        },
        // "2 lb chicken $8.50" → {qty:'2 lb', name:'chicken', price:8.5}
        _parseItem(raw) {
            let s = raw.trim();
            let price = null;
            s = s.replace(/\$\s?(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s?\$/, (_, a, b) => { price = parseFloat(a || b); return ''; }).trim();
            let qty = '';
            const m1 = s.match(/^(\d+(?:[.,/]\d+)?)\s*(lbs?|pounds?|oz|ounces?|kg|g|grams?|l|liters?|ml|gal(?:lons?)?|dozen|doz|packs?|pk|bags?|boxes|box|cans?|bottles?|jars?|bunch(?:es)?|heads?|cartons?|loaf|loaves|x)?\s+(.+)$/i);
            const m2 = s.match(/^(.+?)\s+(?:x\s?(\d+)|(\d+)\s?x|\((\d+)\))$/i);
            if (m1) { qty = (m1[1] + (m1[2] && m1[2].toLowerCase() !== 'x' ? ' ' + m1[2] : '')).trim(); s = m1[3]; }
            else if (m2) { qty = m2[2] || m2[3] || m2[4]; s = m2[1]; }
            s = s.replace(/\s+/g, ' ').trim();
            const name = s.charAt(0).toUpperCase() + s.slice(1);
            // A price typed with the item counts as new; a remembered one is only a fill-in.
            const explicitPrice = price != null;
            if (price == null) price = this.groc.prices[key(name)] ?? null;
            return { name, qty, price, explicitPrice };
        },
        groceryAdd(text, listId) {
            const list = this.groc.lists.find(l => l.id === (listId || this.groc.active)) || this._gList();
            const parts = String(text).split(/,|;|\n/).map(x => x.trim()).filter(Boolean);
            const added = [];
            parts.forEach(p => {
                const it = this._parseItem(p);
                if (!it.name) return;
                const existing = list.items.find(x => key(x.name) === key(it.name) && !x.done);
                if (existing) {
                    if (it.qty) existing.qty = it.qty;
                    // A newly typed price replaces the old one; an unpriced repeat keeps it.
                    if (it.explicitPrice) existing.price = it.price;
                    added.push(existing.name);
                    return;
                }
                list.items.push({ id: uid(), name: it.name, qty: it.qty, price: it.price, aisle: this._aisleFor(it.name), done: false, at: Date.now() });
                added.push(it.name);
            });
            this._saveGroc();
            this._grocChanged();
            return added;
        },
        groceryQuickAdd(e) {
            if (e && e.key !== 'Enter') return;
            const input = document.getElementById('gr-add');
            if (!input || !input.value.trim()) return;
            const added = this.groceryAdd(input.value);
            input.value = '';
            this.showToast(added.length > 1 ? `Added ${added.length} items` : `Added ${added[0]}`);
            setTimeout(() => document.getElementById('gr-add')?.focus(), 30);
        },
        groceryToggle(id) {
            const it = this._gList().items.find(x => x.id === id);
            if (!it) return;
            it.done = !it.done;
            it.doneAt = it.done ? Date.now() : null;
            this.vibrate?.(15);
            this._saveGroc();
            this._grocChanged();
        },
        groceryRemove(id) {
            const l = this._gList();
            const i = l.items.findIndex(x => x.id === id);
            if (i < 0) return;
            const [it] = l.items.splice(i, 1);
            this._saveGroc();
            this.closeLifeModal();
            this._grocChanged();
            this.offerUndo?.(`Removed ${it.name}`, () => { l.items.splice(i, 0, it); this._saveGroc(); this._grocChanged(); });
        },
        groceryEdit(id) {
            const it = this._gList().items.find(x => x.id === id);
            if (!it) return;
            this.lifeModal('Edit item', `
                ${this._field('Item', `<input id="gi-n" class="${this._inputCls}" value="${esc(it.name)}">`)}
                <div class="grid grid-cols-3 gap-3">
                    ${this._field('Qty', `<input id="gi-q" class="${this._inputCls}" value="${esc(it.qty || '')}" placeholder="2 lb">`)}
                    ${this._field('Price', `<input id="gi-p" type="number" step="0.01" min="0" class="${this._inputCls}" value="${it.price ?? ''}">`)}
                    ${this._field('Aisle', `<select id="gi-a" class="${this._inputCls}">${AISLE_NAMES.map(a => `<option ${it.aisle === a ? 'selected' : ''}>${a}</option>`).join('')}</select>`)}
                </div>
                ${this._field('Note', `<input id="gi-note" class="${this._inputCls}" value="${esc(it.note || '')}" placeholder="brand, size, coupon…">`)}
                <div class="flex justify-between gap-2 mt-4"><button onclick="app.groceryRemove('${it.id}')" class="text-red-500 font-bold text-sm px-3">Remove</button><div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="gi-s" class="${this._btnCls}">Save</button></div></div>`, w => {
                w.querySelector('#gi-s').onclick = () => {
                    it.name = w.querySelector('#gi-n').value.trim() || it.name;
                    it.qty = w.querySelector('#gi-q').value.trim();
                    const p = parseFloat(w.querySelector('#gi-p').value);
                    it.price = p >= 0 ? p : null;
                    const a = w.querySelector('#gi-a').value;
                    if (a !== it.aisle) { it.aisle = a; const k = key(it.name); this.groc.history[k] = Object.assign(this.groc.history[k] || { n: 0 }, { aisle: a }); }
                    it.note = w.querySelector('#gi-note').value.trim();
                    if (it.price != null) this.groc.prices[key(it.name)] = it.price;
                    this._saveGroc(); this.closeLifeModal(); this._grocChanged();
                };
            });
        },
        groceryClearDone() {
            const l = this._gList();
            const done = l.items.filter(x => x.done);
            l.items = l.items.filter(x => !x.done);
            this._saveGroc(); this._grocChanged();
            if (done.length) this.offerUndo?.(`Cleared ${done.length} item${done.length > 1 ? 's' : ''}`, () => { l.items.push(...done); this._saveGroc(); this._grocChanged(); });
        },
        groceryNewList() {
            const name = prompt('Name the list', 'Costco run');
            if (!name) return;
            const id = uid();
            this.groc.lists.push({ id, name: name.trim(), emoji: '🛍️', items: [] });
            this.groc.active = id;
            this._saveGroc(); this._grocChanged();
        },
        groceryPickList(id) { this.groc.active = id; this._saveGroc(); this.renderGroceries(); },
        groceryDeleteList() {
            if (this.groc.lists.length < 2) return this.showToast('Keep at least one list');
            const l = this._gList();
            if (!confirm(`Delete the “${l.name}” list?`)) return;
            this.groc.lists = this.groc.lists.filter(x => x.id !== l.id);
            this.groc.active = this.groc.lists[0].id;
            this._saveGroc(); this.renderGroceries();
        },
        groceryShare() {
            const l = this._gList();
            const by = {};
            l.items.filter(x => !x.done).forEach(x => (by[x.aisle] = by[x.aisle] || []).push(x));
            const text = `${l.emoji} ${l.name}\n` + this.groc.aisleOrder.filter(a => by[a]).map(a => `\n${a}\n` + by[a].map(x => `☐ ${x.name}${x.qty ? ' (' + x.qty + ')' : ''}${x.note ? ' — ' + x.note : ''}`).join('\n')).join('\n');
            if (navigator.share) navigator.share({ title: l.name, text }).catch(() => {});
            else navigator.clipboard?.writeText(text).then(() => this.showToast('List copied — paste it in a text'));
        },
        _suggestions() {
            const onList = new Set(this._gList().items.filter(x => !x.done).map(x => key(x.name)));
            const freq = Object.entries(this.groc.history).filter(([k, h]) => h.n >= 2 && !onList.has(k)).sort((a, b) => b[1].n - a[1].n).map(([k, h]) => h.name || k);
            const staples = this.groc.staples.filter(s => !onList.has(key(s)));
            const out = [...new Set([...staples, ...freq])].slice(0, 14);
            return out;
        },

        // ── Pantry ──────────────────────────────────────────────────
        pantryCycle(id) {
            const p = this.groc.pantry.find(x => x.id === id);
            if (!p) return;
            p.state = p.state === 'full' ? 'low' : p.state === 'low' ? 'out' : 'full';
            if (p.state === 'out' && p.auto !== false) { this.groceryAdd(p.name); this.showToast(`${p.name} is out — added to your list`); }
            this._saveGroc(); this._grocChanged();
        },
        pantryAdd() {
            const name = prompt('What do you keep in stock?', '');
            if (!name) return;
            name.split(',').map(s => s.trim()).filter(Boolean).forEach(n => this.groc.pantry.push({ id: uid(), name: n.charAt(0).toUpperCase() + n.slice(1), state: 'full', aisle: this._aisleFor(n) }));
            this._saveGroc(); this._grocChanged();
        },
        pantryRemove(id) { this.groc.pantry = this.groc.pantry.filter(x => x.id !== id); this._saveGroc(); this._grocChanged(); },
        pantryRestock() { const low = this.groc.pantry.filter(p => p.state !== 'full'); low.forEach(p => this.groceryAdd(p.name)); this.showToast(low.length ? `Added ${low.length} low/out item${low.length > 1 ? 's' : ''}` : 'Pantry is full'); },

        // ── Meals & recipes ─────────────────────────────────────────
        _weekStart(offset = 0) { const d = parse(todayStr()); d.setDate(d.getDate() - d.getDay() + offset * 7); return ymd(d); },
        mealSet(date, value) {
            if (value) this.groc.meals[date] = value; else delete this.groc.meals[date];
            // Keep the plan small: drop anything older than 8 weeks.
            const cutoff = addDays(todayStr(), -56);
            Object.keys(this.groc.meals).forEach(d => { if (d < cutoff) delete this.groc.meals[d]; });
            this._saveGroc();
        },
        mealPick(date) {
            this.lifeModal(`Dinner · ${parse(date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}`, `
                <input id="ml-free" class="${this._inputCls} mb-3" placeholder="Type anything — leftovers, eat out, soup…" value="${esc((this.groc.meals[date] || '').replace(/^r:.*/, ''))}">
                <div class="grid grid-cols-2 gap-2 max-h-[45vh] overflow-y-auto">${this.groc.recipes.map(r => `<button data-r="${r.id}" class="glass p-3 rounded-xl text-left text-sm font-bold hover:ring-2 hover:ring-indigo-400">${esc(r.emoji || '🍽️')} ${esc(r.name)}</button>`).join('')}</div>
                <div class="flex justify-between gap-2 mt-4"><button id="ml-clear" class="text-sm font-bold text-slate-400">Clear</button><button id="ml-s" class="${this._btnCls}">Save</button></div>`, w => {
                w.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { this.mealSet(date, 'r:' + b.dataset.r); this.closeLifeModal(); this.renderGroceries(); });
                w.querySelector('#ml-clear').onclick = () => { this.mealSet(date, ''); this.closeLifeModal(); this.renderGroceries(); };
                w.querySelector('#ml-s').onclick = () => { this.mealSet(date, w.querySelector('#ml-free').value.trim()); this.closeLifeModal(); this.renderGroceries(); };
            });
        },
        _mealLabel(v) {
            if (!v) return '';
            if (v.startsWith('r:')) { const r = this.groc.recipes.find(x => x.id === v.slice(2)); return r ? `${r.emoji || '🍽️'} ${r.name}` : ''; }
            return v;
        },
        mealsToList(offset = 0) {
            const start = this._weekStart(offset);
            let n = 0;
            for (let i = 0; i < 7; i++) {
                const v = this.groc.meals[addDays(start, i)];
                if (v && v.startsWith('r:')) { const r = this.groc.recipes.find(x => x.id === v.slice(2)); if (r) n += this.groceryAdd(r.ingredients.join(',')).length; }
            }
            this.showToast(n ? `Added ${n} ingredient${n > 1 ? 's' : ''} from this week's meals` : 'Pick recipes for this week first');
        },
        recipeToList(id) { const r = this.groc.recipes.find(x => x.id === id); if (r) { const a = this.groceryAdd(r.ingredients.join(',')); this.showToast(`Added ${a.length} ingredients for ${r.name}`); } },
        recipeEdit(id) {
            const r = this.groc.recipes.find(x => x.id === id) || { name: '', emoji: '🍽️', ingredients: [], link: '' };
            const isEdit = !!r.id;
            this.lifeModal(isEdit ? 'Edit recipe' : 'New recipe', `
                <div class="grid grid-cols-[4rem_1fr] gap-3">${this._field('Icon', `<input id="rc-e" class="${this._inputCls} text-center text-xl" value="${esc(r.emoji)}" maxlength="4">`)}${this._field('Name', `<input id="rc-n" class="${this._inputCls}" value="${esc(r.name)}">`)}</div>
                ${this._field('Ingredients (one per line)', `<textarea id="rc-i" rows="7" class="${this._inputCls}">${esc(r.ingredients.join('\n'))}</textarea>`)}
                ${this._field('Link (optional)', `<input id="rc-l" type="url" class="${this._inputCls}" value="${esc(r.link || '')}">`)}
                <div class="flex justify-between gap-2 mt-4">${isEdit ? `<button id="rc-del" class="text-red-500 font-bold text-sm px-3">Delete</button>` : '<span></span>'}<div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="rc-s" class="${this._btnCls}">Save</button></div></div>`, w => {
                if (isEdit) w.querySelector('#rc-del').onclick = () => { this.groc.recipes = this.groc.recipes.filter(x => x.id !== r.id); this._saveGroc(); this.closeLifeModal(); this.renderGroceries(); };
                w.querySelector('#rc-s').onclick = () => {
                    const name = w.querySelector('#rc-n').value.trim();
                    if (!name) return;
                    const rec = isEdit ? r : { id: uid() };
                    Object.assign(rec, { name, emoji: w.querySelector('#rc-e').value || '🍽️', ingredients: w.querySelector('#rc-i').value.split('\n').map(s => s.trim()).filter(Boolean), link: w.querySelector('#rc-l').value.trim() });
                    if (!isEdit) this.groc.recipes.push(rec);
                    this._saveGroc(); this.closeLifeModal(); this.renderGroceries();
                };
            });
        },

        // ── Shopping mode & finishing a trip ────────────────────────
        shoppingMode(on = true) {
            let el = document.getElementById('gr-shop');
            if (!on) { el?.remove(); this._wakeLock?.release?.().catch(() => {}); this._wakeLock = null; this.renderGroceries(); return; }
            if (!el) { el = document.createElement('div'); el.id = 'gr-shop'; el.className = 'fixed inset-0 z-[350] bg-white dark:bg-slate-950 overflow-y-auto'; document.body.appendChild(el); }
            navigator.wakeLock?.request?.('screen').then(l => { this._wakeLock = l; }).catch(() => {});
            this._renderShop();
        },
        _renderShop() {
            const el = document.getElementById('gr-shop');
            if (!el) return;
            const l = this._gList();
            const left = l.items.filter(x => !x.done), got = l.items.filter(x => x.done);
            const by = {};
            left.forEach(x => (by[x.aisle] = by[x.aisle] || []).push(x));
            const est = sum(l.items, x => x.price || 0), cart = sum(got, x => x.price || 0);
            el.innerHTML = `
                <div class="sticky top-0 z-10 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center gap-3">
                    <button onclick="app.shoppingMode(false)" class="p-2 rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Exit shopping mode"><i data-lucide="x" class="w-6 h-6"></i></button>
                    <div class="flex-1 min-w-0"><div class="font-black text-lg truncate">${esc(l.emoji)} ${esc(l.name)}</div><div class="text-xs text-slate-500">${got.length}/${l.items.length} in cart${cart ? ` · ${M(cart)}` : ''}${est ? ` of ~${M(est)}` : ''}</div></div>
                    <button onclick="app.finishTrip()" class="bg-emerald-600 text-white font-black px-4 py-3 rounded-2xl">Finish</button>
                </div>
                <div class="h-1.5 bg-slate-100 dark:bg-slate-800"><div class="h-full bg-emerald-500 transition-all" style="width:${l.items.length ? got.length / l.items.length * 100 : 0}%"></div></div>
                <div class="max-w-xl mx-auto p-4 pb-24">
                    ${left.length ? this.groc.aisleOrder.filter(a => by[a]).map(a => `<div class="mt-4 mb-2 text-sm font-black uppercase tracking-widest text-slate-400">${AISLE_ICON[a]} ${a}</div>${by[a].map(x => `
                        <button onclick="app.groceryToggle('${x.id}')" class="w-full flex items-center gap-4 p-4 mb-2 rounded-2xl bg-slate-100 dark:bg-slate-900 active:scale-[.98] transition text-left">
                            <span class="w-9 h-9 rounded-full border-[3px] border-slate-300 dark:border-slate-600 shrink-0"></span>
                            <span class="flex-1 min-w-0"><span class="block text-xl font-bold">${esc(x.name)}</span>${x.qty || x.note ? `<span class="block text-sm text-slate-500">${esc([x.qty, x.note].filter(Boolean).join(' · '))}</span>` : ''}</span>
                            ${x.price ? `<span class="text-sm text-slate-400 wd-amt">${$m(x.price)}</span>` : ''}
                        </button>`).join('')}`).join('') : '<div class="text-center py-16"><div class="text-6xl mb-3">🎉</div><div class="text-2xl font-black mb-1">Got everything!</div><p class="text-slate-500 mb-6">Tap Finish to log what you spent.</p></div>'}
                    ${got.length ? `<details class="mt-6"><summary class="text-sm font-bold text-slate-400 cursor-pointer">In the cart (${got.length})</summary>${got.map(x => `<button onclick="app.groceryToggle('${x.id}')" class="w-full flex items-center gap-3 p-3 text-left text-slate-400"><span class="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center">✓</span><span class="line-through">${esc(x.name)}</span></button>`).join('')}</details>` : ''}
                    <div class="mt-6 flex gap-2"><input id="gr-shop-add" placeholder="Forgot something? Add it" class="flex-1 bg-slate-100 dark:bg-slate-900 rounded-2xl px-4 py-3 text-lg" onkeydown="if(event.key==='Enter'&&this.value.trim()){app.groceryAdd(this.value);this.value='';}"></div>
                </div>`;
            this._rebuildIcons();
        },
        finishTrip() {
            const l = this._gList();
            const got = l.items.filter(x => x.done);
            const est = sum(got, x => x.price || 0);
            this.lifeModal('🧾 Finish trip', `
                <p class="text-sm text-slate-500 mb-3">${got.length} item${got.length === 1 ? '' : 's'} in the cart. What did the receipt say?</p>
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Total paid', `<input id="ft-t" type="number" step="0.01" min="0" class="${this._inputCls} text-xl font-black" value="${est ? est.toFixed(2) : ''}">`)}
                    ${this._field('Store', `<input id="ft-s" class="${this._inputCls}" value="${esc(l.name === 'Groceries' ? '' : l.name)}" placeholder="Store name">`)}
                </div>
                ${this.money?.accounts.length ? this._field('Paid with', `<select id="ft-a" class="${this._inputCls}"><option value="">—</option>${this.money.accounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>`) : ''}
                ${got.length ? `<details class="mb-3"><summary class="text-sm font-bold cursor-pointer">Update item prices (optional)</summary><div class="grid gap-1 mt-2 max-h-48 overflow-y-auto">${got.map(x => `<label class="flex items-center gap-2 text-sm"><span class="flex-1 truncate">${esc(x.name)}</span><input data-p="${x.id}" type="number" step="0.01" min="0" value="${x.price ?? ''}" class="w-20 bg-white/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-right"></label>`).join('')}</div></details>` : ''}
                <label class="flex items-center gap-2 mb-2 text-sm"><input id="ft-log" type="checkbox" ${this.money ? 'checked' : 'disabled'} class="w-4 h-4 accent-indigo-500"> Log it in Money as Groceries</label>
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Back</button><button id="ft-go" class="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold">Done shopping</button></div>`, w => {
                w.querySelector('#ft-go').onclick = () => {
                    const total = parseFloat(w.querySelector('#ft-t').value) || 0;
                    w.querySelectorAll('[data-p]').forEach(inp => { const it = got.find(x => x.id === inp.dataset.p); const v = parseFloat(inp.value); if (it && v >= 0) { it.price = v; } });
                    got.forEach(x => {
                        const k = key(x.name);
                        const h = this.groc.history[k] = Object.assign({ n: 0, name: x.name }, this.groc.history[k] || {});
                        h.n++; h.last = todayStr(); h.aisle = x.aisle; h.name = x.name;
                        if (x.price != null) this.groc.prices[k] = x.price;
                        const pan = this.groc.pantry.find(p => key(p.name) === k);
                        if (pan) pan.state = 'full';
                    });
                    const store = w.querySelector('#ft-s').value.trim();
                    this.groc.trips.push({ d: todayStr(), total, n: got.length, store: store || l.name });
                    this.groc.trips = this.groc.trips.slice(-200);
                    if (total && w.querySelector('#ft-log')?.checked && this.addTxn) this.addTxn({ payee: store || l.name, amount: -total, cat: 'Groceries', acct: w.querySelector('#ft-a')?.value || '', note: `${got.length} items`, tags: ['groceries'] });
                    l.items = l.items.filter(x => !x.done);
                    this._saveGroc();
                    this.closeLifeModal();
                    this.shoppingMode(false);
                    this._celebrate?.(total ? `Trip logged: ${$m(total)} 🛒` : 'Shopping done 🛒');
                };
            });
        },

        _grocChanged() {
            if (document.getElementById('gr-shop')) this._renderShop();
            if (this.currentTab === 'groceries') this.renderGroceries();
            if (this.currentTab === 'today') this.renderToday?.();
        },

        renderGroceries() {
            const root = document.getElementById('groceries-root');
            if (!root || !this.groc) return;
            const l = this._gList();
            const left = l.items.filter(x => !x.done), done = l.items.filter(x => x.done);
            const by = {};
            left.forEach(x => (by[x.aisle] = by[x.aisle] || []).push(x));
            const est = sum(left, x => x.price || 0);
            const sugg = this._suggestions();
            const ws = this._weekStart(this._mealWeek || 0);
            const month = todayStr().slice(0, 7);
            const monthSpend = sum(this.groc.trips.filter(t => t.d.startsWith(month)), t => t.total);
            const moneyMonth = this.money ? -sum(this.money.txns.filter(t => t.cat === 'Groceries' && t.date.startsWith(month) && t.amount < 0 && !t.excluded), t => t.amount) : 0;
            const spentMonth = Math.max(monthSpend, moneyMonth);
            const budget = this.money?.budgets?.Groceries || 0;
            const weeks = Array.from({ length: 8 }, (_, i) => this._weekStart(i - 7));
            const weekly = weeks.map(w => { const end = addDays(w, 7); const trips = sum(this.groc.trips.filter(t => t.d >= w && t.d < end), t => t.total); const tx = this.money ? -sum(this.money.txns.filter(t => t.cat === 'Groceries' && t.amount < 0 && !t.excluded && t.date >= w && t.date < end), t => t.amount) : 0; return Math.round(Math.max(trips, tx) * 100) / 100; });
            const top = Object.values(this.groc.history).sort((a, b) => b.n - a.n).slice(0, 8).map(h => ({ label: h.name, value: h.n }));
            const row = x => `
                <div class="flex items-center gap-3 py-2 group">
                    <button onclick="app.groceryToggle('${x.id}')" class="w-6 h-6 shrink-0 rounded-full border-2 ${x.done ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300 dark:border-slate-600 hover:border-emerald-500'} flex items-center justify-center" aria-label="${x.done ? 'Uncheck' : 'Check'} ${esc(x.name)}">${x.done ? '<i data-lucide="check" class="w-4 h-4 text-white"></i>' : ''}</button>
                    <button onclick="app.groceryEdit('${x.id}')" class="flex-1 min-w-0 text-left"><span class="${x.done ? 'line-through text-slate-400' : 'font-medium'}">${esc(x.name)}</span>${x.qty ? ` <span class="text-xs text-slate-400">${esc(x.qty)}</span>` : ''}${x.note ? `<span class="block text-[11px] text-slate-400 truncate">${esc(x.note)}</span>` : ''}</button>
                    ${x.price ? `<span class="text-xs text-slate-400 tabular-nums wd-amt">${$m(x.price)}</span>` : ''}
                    <button onclick="app.groceryRemove('${x.id}')" class="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-rose-500" aria-label="Remove ${esc(x.name)}"><i data-lucide="x" class="w-4 h-4"></i></button>
                </div>`;
            const pantryCls = { full: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300', low: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300', out: 'bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-300' };
            root.innerHTML = `
            <div class="max-w-6xl mx-auto pb-24 md:pb-10">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div><h2 class="text-3xl font-black">Groceries</h2><p class="text-sm text-slate-500">Type it how you'd say it — “2 lb chicken $8, milk, eggs x12”. It sorts itself by aisle.</p></div>
                    <div class="flex flex-wrap gap-2">
                        <button onclick="app.groceryShare()" class="${this._ghostBtnCls} flex items-center gap-2"><i data-lucide="share-2" class="w-4 h-4"></i><span class="hidden sm:inline">Share</span></button>
                        <button onclick="app.shoppingMode()" class="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2" ${l.items.length ? '' : 'disabled style="opacity:.5"'}><i data-lucide="shopping-cart" class="w-4 h-4"></i> Start shopping</button>
                    </div>
                </div>
                <div class="flex gap-2 overflow-x-auto no-scrollbar mb-4">
                    ${this.groc.lists.map(x => `<button onclick="app.groceryPickList('${x.id}')" class="shrink-0 px-3 py-2 rounded-xl text-sm font-bold ${x.id === l.id ? 'bg-indigo-600 text-white' : 'glass'}">${esc(x.emoji)} ${esc(x.name)} <span class="opacity-70">${x.items.filter(i => !i.done).length}</span></button>`).join('')}
                    <button onclick="app.groceryNewList()" class="shrink-0 px-3 py-2 rounded-xl text-sm font-bold glass">+ List</button>
                </div>
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div class="lg:col-span-2 space-y-6">
                        <section class="glass p-5 rounded-2xl">
                            <div class="flex gap-2 mb-3"><input id="gr-add" onkeydown="app.groceryQuickAdd(event)" placeholder="Add items… (comma-separated works)" class="${this._inputCls} flex-1" autocomplete="off"><button onclick="app.groceryQuickAdd()" class="${this._btnCls}" aria-label="Add">Add</button></div>
                            ${sugg.length ? `<div class="flex flex-wrap gap-1.5 mb-2"><span class="text-[11px] font-bold uppercase tracking-widest text-slate-400 mr-1 self-center">Buy again</span>${sugg.map(s => `<button onclick="app.groceryAdd(${esc(JSON.stringify(s))})" class="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/40">+ ${esc(s)}</button>`).join('')}</div>` : ''}
                            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mt-3 mb-1"><span>${left.length} to get${est ? ` · about ${M(est)}` : ''}</span><span class="flex gap-3">${done.length ? `<button onclick="app.groceryClearDone()" class="font-bold hover:text-indigo-500">Clear ${done.length} checked</button>` : ''}${this.groc.lists.length > 1 ? `<button onclick="app.groceryDeleteList()" class="font-bold hover:text-rose-500">Delete list</button>` : ''}</span></div>
                            ${left.length ? this.groc.aisleOrder.filter(a => by[a]).map(a => `<div class="mt-3"><div class="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-0.5">${AISLE_ICON[a]} ${a} <span class="opacity-60">${by[a].length}</span></div>${by[a].map(row).join('')}</div>`).join('') : `<div class="text-center py-8"><div class="text-4xl mb-2">🧺</div><p class="text-slate-500 text-sm">Your list is empty. Add items above, tap “Buy again”, or add this week's meals.</p></div>`}
                            ${done.length ? `<details class="mt-4"><summary class="text-xs font-bold uppercase tracking-widest text-slate-400 cursor-pointer">Checked off (${done.length})</summary>${done.map(row).join('')}</details>` : ''}
                        </section>
                        <section class="glass p-5 rounded-2xl">
                            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                                <h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Meal plan · week of ${parse(ws).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</h3>
                                <div class="flex gap-1"><button onclick="app._mealWeek=(app._mealWeek||0)-1;app.renderGroceries()" class="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Previous week"><i data-lucide="chevron-left" class="w-4 h-4"></i></button><button onclick="app._mealWeek=(app._mealWeek||0)+1;app.renderGroceries()" class="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Next week"><i data-lucide="chevron-right" class="w-4 h-4"></i></button><button onclick="app.mealsToList(app._mealWeek||0)" class="text-xs font-bold bg-indigo-600 text-white px-3 py-1.5 rounded-lg ml-1">Add ingredients to list</button></div>
                            </div>
                            <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">${Array.from({ length: 7 }, (_, i) => { const d = addDays(ws, i), v = this._mealLabel(this.groc.meals[d]); return `<button onclick="app.mealPick('${d}')" class="text-left p-2.5 rounded-xl min-h-[72px] ${d === todayStr() ? 'ring-2 ring-indigo-500' : ''} ${v ? 'bg-indigo-50 dark:bg-indigo-900/30' : 'bg-slate-100/70 dark:bg-slate-800/50'} hover:ring-2 hover:ring-indigo-300"><div class="text-[10px] font-bold uppercase text-slate-400">${DAYS[parse(d).getDay()]} ${parse(d).getDate()}</div><div class="text-xs font-bold mt-1 line-clamp-2">${v ? esc(v) : '<span class="text-slate-400 font-normal">+ dinner</span>'}</div></button>`; }).join('')}</div>
                        </section>
                        <section class="glass p-5 rounded-2xl">
                            <div class="flex items-center justify-between mb-3"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Recipes</h3><button onclick="app.recipeEdit()" class="text-[11px] font-bold text-indigo-500 hover:underline">+ Recipe</button></div>
                            <div class="grid sm:grid-cols-2 gap-2">${this.groc.recipes.map(r => `<div class="flex items-center gap-2 p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-800/50"><button onclick="app.recipeEdit('${r.id}')" class="flex-1 min-w-0 text-left"><span class="block text-sm font-bold truncate">${esc(r.emoji || '🍽️')} ${esc(r.name)}</span><span class="block text-[11px] text-slate-400 truncate">${esc(r.ingredients.join(', '))}</span></button><button onclick="app.recipeToList('${r.id}')" class="text-xs font-bold text-indigo-500 shrink-0 px-2" title="Add ingredients to list">+ List</button></div>`).join('') || '<p class="text-sm text-slate-400">Save your go-to meals here.</p>'}</div>
                        </section>
                    </div>
                    <div class="space-y-6">
                        <section class="glass p-5 rounded-2xl">
                            <div class="flex items-center justify-between mb-3"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Grocery spending · ${parse(todayStr()).toLocaleDateString(undefined, { month: 'long' })}</h3></div>
                            <div class="flex items-center gap-4 mb-4">${V().ring(budget ? spentMonth / budget : 0, { size: 80, center: budget ? undefined : '—', label: 'Grocery budget used' })}<div><div class="text-2xl font-black tabular-nums">${M(spentMonth)}</div><div class="text-xs text-slate-500">${budget ? `of ${M(budget)} budget` : `<button onclick="app.setMoneyView('budgets')" class="text-indigo-500 font-bold">Set a grocery budget</button>`}</div></div></div>
                            ${V().bars(weeks.map(w => parse(w).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })), [{ name: 'Spent', values: weekly, color: 'var(--vz-s3)' }], { height: 150, title: 'Grocery spending per week' })}
                            ${this.groc.trips.length ? `<div class="mt-3 text-[11px] text-slate-400">Last trip: ${esc(this.groc.trips[this.groc.trips.length - 1].store)} · ${M(this.groc.trips[this.groc.trips.length - 1].total)}</div>` : '<p class="text-[11px] text-slate-400 mt-2">Tap Finish after shopping to log trips here.</p>'}
                        </section>
                        <section class="glass p-5 rounded-2xl">
                            <div class="flex items-center justify-between mb-3"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Pantry</h3><div class="flex gap-3"><button onclick="app.pantryRestock()" class="text-[11px] font-bold text-indigo-500 hover:underline">Add low items</button><button onclick="app.pantryAdd()" class="text-[11px] font-bold text-indigo-500 hover:underline">+ Item</button></div></div>
                            ${this.groc.pantry.length ? `<p class="text-[11px] text-slate-400 mb-2">Tap to cycle Full → Low → Out. Out goes on your list.</p><div class="flex flex-wrap gap-1.5">${this.groc.pantry.map(p => `<span class="inline-flex items-center rounded-full text-xs font-bold ${pantryCls[p.state]}"><button onclick="app.pantryCycle('${p.id}')" class="pl-2.5 pr-1 py-1">${esc(p.name)} · ${p.state}</button><button onclick="app.pantryRemove('${p.id}')" class="pr-2 opacity-50 hover:opacity-100" aria-label="Remove ${esc(p.name)}">×</button></span>`).join('')}</div>` : `<p class="text-sm text-slate-400 mb-2">Track what you keep at home — rice, coffee, olive oil, TP.</p><button onclick="['Coffee','Rice','Olive oil','Toilet paper','Dish soap','Pasta'].forEach(n=>app.groc.pantry.push({id:Math.random().toString(36).slice(2),name:n,state:'full'}));app._saveGroc();app.renderGroceries()" class="text-sm font-bold text-indigo-500 hover:underline">Start with common items</button>`}
                        </section>
                        <section class="glass p-5 rounded-2xl">
                            <div class="flex items-center justify-between mb-3"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Staples</h3></div>
                            <p class="text-[11px] text-slate-400 mb-2">Always suggested under “Buy again”.</p>
                            <div class="flex flex-wrap gap-1.5">${STAPLES.concat(this.groc.staples.filter(s => !STAPLES.includes(s))).map(s => { const on = this.groc.staples.includes(s); return `<button onclick="app.toggleStaple(${esc(JSON.stringify(s))})" class="text-xs font-bold px-2.5 py-1 rounded-full ${on ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}">${esc(s)}</button>`; }).join('')}<button onclick="const s=prompt('Add a staple');if(s)app.toggleStaple(s.trim())" class="text-xs font-bold px-2.5 py-1 rounded-full glass">+</button></div>
                        </section>
                        ${top.length ? `<section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Most bought</h3>${V().hbars(top, { money: false, unit: '×', color: 'var(--vz-s3)' })}</section>` : ''}
                    </div>
                </div>
            </div>`;
            this._rebuildIcons();
        },
        toggleStaple(s) {
            if (!s) return;
            const i = this.groc.staples.indexOf(s);
            if (i >= 0) this.groc.staples.splice(i, 1); else this.groc.staples.push(s);
            this._saveGroc(); this.renderGroceries();
        }
    });
})();
