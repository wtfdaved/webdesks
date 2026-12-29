// QR code and image-to-text: only the newest run counts. Reads the two tools'
// code out of index.html and runs it against a stand-in page, with the QR
// library and the OCR engine replaced by ones that finish when the test says.
// Checks that a settings change or a new image clears the old result and
// cancels the old run, and that a late older run can't write its result or
// take over the Extract button. Run: node .github/scripts/check-tool-runs.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const lines = html.split('\n');

/** The source of one method of the app object, by name. */
function method(name) {
  const start = lines.findIndex((l) => new RegExp(`^ {12}(async )?${name}\\(`).test(l));
  if (start < 0) throw new Error(`index.html has no app.${name}()`);
  let end = start + 1;
  while (!/^ {12}},?\s*$/.test(lines[end])) end++;
  return lines.slice(start, end + 1).join('\n').replace(/,\s*$/, '');
}
const NAMES = ['ocrAccept', '_ocrCancel', 'ocrSettingsChanged', 'ocrRun', 'ocrReset', 'dtSetOption', 'dtRun', 'dtQR'];

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const tick = () => new Promise((r) => setImmediate(r));

function makePage() {
  const els = {};
  const el = (id) =>
    els[id] || (els[id] = {
      id, value: '', textContent: '', innerHTML: '', disabled: false, src: '', style: {}, className: '',
      children: [],
      classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, on) { on ? this.set.add(c) : this.set.delete(c); } },
      appendChild(c) { this.children.push(c); this.innerHTML = '[node]'; return c; },
      removeAttribute(k) { this[k] = ''; },
      addEventListener() {},
    });
  const document = {
    getElementById: el,
    createElement: () => ({ style: {}, appendChild() {}, toBlob() {} }),
    querySelectorAll: () => [],
  };
  const qrJobs = [];
  const ocrJobs = [];
  const ctx = {
    document, console, Promise, setTimeout, clearTimeout,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    QRCode: { toCanvas: (canvas, text, opts) => { const d = deferred(); qrJobs.push({ text, opts, d }); return d.promise; } },
    Tesseract: { recognize: (file, lang, o) => { const d = deferred(); ocrJobs.push({ file, lang, o, d }); return d.promise; } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const app = vm.runInContext(`({\n${NAMES.map(method).join(',\n')}\n})`, ctx);
  Object.assign(app, {
    showToast() {}, vibrate() {}, _loadScript: async () => {},
    dtCurrent: 'qr', dtLastOutput: '', _dtRunId: 0,
    dtOptValues: { qr: { size: '512', ec: 'M' } },
    dtTools: [{ id: 'qr', visual: true, async run(input, _b, o) { return await app.dtQR(input, o); } }],
  });
  return { app, el, qrJobs, ocrJobs };
}

let fails = 0;
const ok = (name, cond, detail = '') => { if (!cond) fails++; console.log(cond ? 'PASS' : 'FAIL', name, cond ? '' : detail); };

(async () => {
  // ── QR code ──
  {
    const { app, el, qrJobs } = makePage();
    el('dt-input').value = 'https://webdesks.app';
    const run = app.dtRun(false);
    await tick();
    ok('QR: a run starts at the old size', qrJobs.length === 1 && qrJobs[0].opts.width === 512);
    app.dtSetOption('size', { type: 'select', value: '1024' });
    ok('QR: a size change clears the old result right away', el('dt-output').textContent === '' && el('dt-visual').innerHTML === '' && app.dtLastOutput === '');
    qrJobs[0].d.resolve();
    await run;
    ok('QR: the run with the old size draws nothing', el('dt-visual').innerHTML === '' && el('dt-output').textContent === '', `visual=${el('dt-visual').innerHTML} out=${el('dt-output').textContent}`);
    const run2 = app.dtRun(false);
    await tick();
    qrJobs[1].d.resolve();
    await run2;
    ok('QR: the next run uses the new size and shows', qrJobs[1].opts.width === 1024 && el('dt-visual').innerHTML !== '' && /1024×1024/.test(el('dt-output').textContent), el('dt-output').textContent);
    app.dtSetOption('ec', { type: 'select', value: 'H' });
    ok('QR: an error-correction change takes the finished code down', el('dt-visual').innerHTML === '' && el('dt-output').textContent === '' && app.dtLastOutput === '');
  }
  {
    // Two runs in flight; the older one finishes last.
    const { app, el, qrJobs } = makePage();
    el('dt-input').value = 'first';
    const a = app.dtRun(false);
    await tick();
    el('dt-input').value = 'second';
    const b = app.dtRun(false);
    await tick();
    qrJobs[1].d.resolve();
    await b;
    const shown = el('dt-output').textContent;
    qrJobs[0].d.resolve();
    await a;
    ok('QR: an older run finishing late leaves the newer result alone', el('dt-output').textContent === shown && shown !== '');
  }

  // ── Image to text ──
  const img = (name) => ({ name, type: 'image/png' });
  {
    const { app, el, ocrJobs } = makePage();
    app.ocrAccept(img('one.png'));
    const r1 = app.ocrRun();
    await tick();
    ok('OCR: Extract is off while the run goes', el('ocr-run-btn').disabled === true);
    app.ocrAccept(img('two.png'));
    ok('OCR: a new image turns Extract back on at once', el('ocr-run-btn').disabled === false);
    const r2 = app.ocrRun();
    await tick();
    ok('OCR: Extract works for the new image while the old run is still going', ocrJobs.length === 2 && ocrJobs[1].file.name === 'two.png');
    ocrJobs[0].d.resolve({ data: { text: 'old image text' } });
    await r1;
    ok('OCR: the old run writes nothing', el('ocr-output').value === '');
    ok('OCR: the old run leaves Extract off while the new run goes', el('ocr-run-btn').disabled === true);
    ocrJobs[1].d.resolve({ data: { text: 'new image text' } });
    await r2;
    ok('OCR: the newest run writes its text and frees Extract', el('ocr-output').value === 'new image text' && el('ocr-run-btn').disabled === false);
  }
  {
    // The old run finishes after the new image is in but before Extract is pressed.
    const { app, el, ocrJobs } = makePage();
    app.ocrAccept(img('one.png'));
    const r1 = app.ocrRun();
    await tick();
    app.ocrAccept(img('two.png'));
    ocrJobs[0].d.reject(new Error('network'));
    await r1;
    ok('OCR: a failing old run leaves Extract on for the new image', el('ocr-run-btn').disabled === false && el('ocr-output').value === '');
  }
  {
    const { app, el, ocrJobs } = makePage();
    app.ocrAccept(img('one.png'));
    const r1 = app.ocrRun();
    await tick();
    el('ocr-lang').value = 'spa';
    app.ocrSettingsChanged();
    ok('OCR: a language change cancels the run and turns Extract back on', el('ocr-run-btn').disabled === false);
    ocrJobs[0].d.resolve({ data: { text: 'english text' } });
    await r1;
    ok('OCR: the run with the old language writes nothing', el('ocr-output').value === '');
    app.ocrRun();
    await tick();
    ok('OCR: the next run uses the new language', ocrJobs[1].lang === 'spa');
    app.ocrReset();
    ok('OCR: Reset turns Extract off with no image', el('ocr-run-btn').disabled === true);
    ocrJobs[1].d.resolve({ data: { text: 'texto' } });
    await tick(); await tick();
    ok('OCR: a run cancelled by Reset writes nothing and keeps Extract off', el('ocr-output').value === '' && el('ocr-run-btn').disabled === true);
  }

  console.log(fails ? `${fails} check(s) failed` : 'all QR and image-to-text run checks passed');
  process.exit(fails ? 1 : 0);
})();
