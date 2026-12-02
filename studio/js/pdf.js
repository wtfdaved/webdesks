// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — PDF in and out.
//
// Import, two ways:
//  • "Edit text"  — each page becomes a design page: the artwork is rendered
//    without its text as a locked background, and every line of text becomes
//    an editable text box in place (font size, weight and colour detected).
//  • "Keep original" — the page is a locked background; you annotate, fill,
//    sign and add images on top. Exporting writes your additions onto the
//    ORIGINAL vector PDF with pdf-lib, so the source stays sharp.
// Export: any design to a multi-page PDF (jsPDF).
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;
    const PX = 96 / 72; // PDF points → CSS pixels

    async function pdfjs() {
        await S.loadScript('vendor/pdf.min.js');
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
        return window.pdfjsLib;
    }

    const fontFor = (name = '', family = '') => {
        const n = (name + ' ' + family).toLowerCase();
        const known = S.FONTS.find(([f]) => n.replace(/[\s_-]/g, '').includes(f.toLowerCase().replace(/\s/g, '')));
        if (known) return known[0];
        if (/courier|mono|consol|menlo/.test(n)) return 'Courier New';
        if (/times|serif|garamond|georgia|cambria|minion|book|roman|palat/.test(n) && !/sans/.test(n)) return 'Georgia';
        if (/helvet|arial|calibri|segoe|verdana|tahoma|sans|gothic/.test(n)) return 'Arial';
        return 'Arial';
    };

    async function renderPage(page, scale, withText) {
        const vp = page.getViewport({ scale });
        const c = document.createElement('canvas');
        c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        if (!withText) { ctx.fillText = () => { }; ctx.strokeText = () => { }; }
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        return c;
    }

    // Returns {w, h, pages:[pageJSON], source}
    S.importPDF = async (file, mode = 'edit', busy) => {
        const lib = await pdfjs();
        const bytes = new Uint8Array(await S.readAs(file, 'buffer'));
        const doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
        const n = Math.min(doc.numPages, 60);
        const first = await doc.getPage(1);
        const v1 = first.getViewport({ scale: PX });
        const W = Math.round(v1.width), H = Math.round(v1.height);
        const pages = [];
        const RES = 2;
        for (let i = 1; i <= n; i++) {
            if (busy && busy.cancelled) break;
            busy && busy.set((i - 1) / n, `Page ${i} of ${n}`);
            const page = i === 1 ? first : await doc.getPage(i);
            const vp0 = page.getViewport({ scale: PX });
            const fit = Math.min(W / vp0.width, H / vp0.height); // other page sizes fit inside
            const scale = PX * fit;
            const vp = page.getViewport({ scale });
            const ox = (W - vp.width) / 2, oy = (H - vp.height) / 2;
            const objs = [];
            if (mode === 'edit') {
                const plain = await renderPage(page, scale * RES, false);
                const full = await renderPage(page, scale * RES, true);
                objs.push(bgImage(plain.toDataURL('image/jpeg', .9), ox, oy, vp.width, plain.width, plain.height, i));
                const tc = await page.getTextContent();
                objs.push(...textLines(tc, vp, lib, page, full, plain, RES, ox, oy));
            } else {
                const full = await renderPage(page, scale * RES, true);
                objs.push(bgImage(full.toDataURL('image/jpeg', .9), ox, oy, vp.width, full.width, full.height, i));
            }
            const pj = S.pageJSON(W, H, '#ffffff', objs);
            pj.wdPdfPage = i - 1;
            pages.push(pj);
        }
        busy && busy.set(1, 'Finishing…');
        const fonts = new Set();
        pages.forEach(p => p.objects.forEach(o => o.fontFamily && fonts.add(o.fontFamily)));
        await S.loadFonts(Array.from(fonts));
        let assetId = null;
        if (mode === 'keep') {
            assetId = S.uid();
            await S.db.put('assets', { id: assetId, kind: 'pdf', name: file.name, blob: new Blob([bytes], { type: 'application/pdf' }), createdAt: Date.now(), hidden: true });
        }
        return { w: W, h: H, pages, source: { type: 'pdf', mode, assetId, name: file.name, pages: n, truncated: doc.numPages > n } };
    };

    const bgImage = (src, x, y, w, natW, natH, i) => ({
        type: 'image', src, left: x, top: y, width: natW, height: natH, scaleX: w / natW, scaleY: w / natW, originX: 'left', originY: 'top',
        selectable: false, evented: false, hoverCursor: 'default', wdRole: 'pdfbg', wdName: 'PDF page ' + i, crossOrigin: 'anonymous'
    });

    function textLines(tc, vp, lib, page, full, plain, RES, ox, oy) {
        const items = [];
        tc.items.forEach(it => {
            if (!it.str || !it.str.trim() && it.str !== ' ') return;
            const tx = lib.Util.transform(vp.transform, it.transform);
            const fs = Math.hypot(tx[2], tx[3]);
            if (fs < 3) return;
            const angle = Math.atan2(tx[1], tx[0]) * 180 / Math.PI;
            const style = tc.styles[it.fontName] || {};
            let fname = '', bold = false, italic = false;
            try { const f = page.commonObjs.get(it.fontName); fname = (f && (f.name || f.loadedName)) || ''; bold = !!(f && (f.bold || f.black)) || /bold|black|heavy|semibold/i.test(fname); italic = !!(f && f.italic) || /italic|oblique/i.test(fname); } catch (e) { }
            const asc = style.ascent || .8;
            items.push({ str: it.str, x: tx[4], y: tx[5], fs, w: it.width * vp.scale, angle, family: fontFor(fname, style.fontFamily), bold, italic, asc, vertical: style.vertical });
        });
        // Merge into lines.
        items.sort((a, b) => Math.abs(a.y - b.y) < Math.min(a.fs, b.fs) * .35 ? a.x - b.x : a.y - b.y);
        const lines = [];
        items.forEach(it => {
            const L = lines[lines.length - 1];
            if (L && Math.abs(it.angle - L.angle) < 1 && Math.abs(it.y - L.y) < Math.min(it.fs, L.fs) * .35 && Math.abs(it.fs - L.fs) / L.fs < .2 && it.x - (L.x + L.w) < L.fs * 1.2 && it.x > L.x + L.w - L.fs * .5 && it.family === L.family && it.bold === L.bold) {
                const gap = it.x - (L.x + L.w);
                L.str += (gap > L.fs * .12 && !/\s$/.test(L.str) && !/^\s/.test(it.str) ? ' ' : '') + it.str;
                L.w = it.x + it.w - L.x;
            } else lines.push(Object.assign({}, it));
        });
        const fctx = full.getContext('2d', { willReadFrequently: true }), pctx = plain.getContext('2d', { willReadFrequently: true });
        return lines.filter(l => l.str.trim()).map(l => {
            const top = l.y - l.fs * l.asc;
            const color = sampleColor(fctx, pctx, l.x * RES, top * RES, l.w * RES, l.fs * RES * 1.05);
            const o = {
                type: 'i-text', text: l.str.replace(/\s+$/, ''), left: l.x + ox, top: top + oy, fontSize: +l.fs.toFixed(2), fontFamily: l.family,
                fontWeight: l.bold ? 700 : 400, fontStyle: l.italic ? 'italic' : 'normal', fill: color, originX: 'left', originY: 'top', lineHeight: 1,
                angle: Math.abs(l.angle) > .5 ? l.angle : 0, wdPdfW: l.w, wdName: 'PDF text'
            };
            return o;
        });
    }

    // Colour of the pixels that differ most between the page with and without text.
    function sampleColor(fctx, pctx, x, y, w, h) {
        x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y)); w = Math.max(1, Math.min(Math.ceil(w), fctx.canvas.width - x)); h = Math.max(1, Math.min(Math.ceil(h), fctx.canvas.height - y));
        if (w < 1 || h < 1) return '#000000';
        const a = fctx.getImageData(x, y, w, h).data, b = pctx.getImageData(x, y, w, h).data;
        let best = [], n = 0;
        for (let i = 0; i < a.length; i += 4) {
            const dlt = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
            if (dlt > 160) best.push([dlt, a[i], a[i + 1], a[i + 2]]);
        }
        if (!best.length) return '#000000';
        best.sort((p, q) => q[0] - p[0]);
        best = best.slice(0, Math.max(4, Math.floor(best.length * .3)));
        let r = 0, g = 0, bl = 0;
        best.forEach(p => { r += p[1]; g += p[2]; bl += p[3]; n++; });
        const hex = v => Math.round(v / n).toString(16).padStart(2, '0');
        return '#' + hex(r) + hex(g) + hex(bl);
    }

    // After an imported page loads, nudge letter spacing so each line keeps
    // its original width with the substitute font.
    S.fitPdfText = (canvas) => {
        canvas.getObjects().forEach(o => {
            if (!o.wdPdfW || o.type !== 'i-text' || o._wdFitted) return;
            o._wdFitted = true;
            o.initDimensions();
            const n = Math.max(1, o.text.length - 1);
            const diff = o.wdPdfW - o.width;
            if (Math.abs(diff) / o.wdPdfW > .02) {
                o.set('charSpacing', S.clamp(diff / n / o.fontSize * 1000, -120, 200));
                o.initDimensions();
            }
        });
    };

    // ── Export ──────────────────────────────────────────────────
    // renders: [{dataUrl, w, h, overlay?}] built by the editor.
    S.exportPDF = async (design, renderPage, busy, opts = {}) => {
        const n = design.pages.length;
        // Keep-original PDFs: draw additions onto the source pages.
        if (design.source && design.source.mode === 'keep' && design.source.assetId && !opts.flatten) {
            const asset = await S.db.get('assets', design.source.assetId);
            if (asset && asset.blob) {
                await S.loadScript('vendor/pdf-lib.min.js');
                const { PDFDocument } = window.PDFLib;
                const src = await PDFDocument.load(await asset.blob.arrayBuffer(), { ignoreEncryption: true });
                const out = await PDFDocument.create();
                for (let i = 0; i < n; i++) {
                    busy && busy.set(i / n, `Page ${i + 1} of ${n}`);
                    const pj = design.pages[i];
                    if (pj.wdPdfPage != null && pj.wdPdfPage < src.getPageCount()) {
                        const [p] = await out.copyPages(src, [pj.wdPdfPage]);
                        out.addPage(p);
                        const ov = await renderPage(i, { overlay: true, multiplier: 2, format: 'png' });
                        if (ov) {
                            const img = await out.embedPng(ov);
                            const { width, height } = p.getSize();
                            // Overlay covers the whole design page; the PDF page sits centred inside it.
                            const bgo = (pj.objects || []).find(o => o.wdRole === 'pdfbg');
                            const k = bgo ? width / ((bgo.scaleX || 1) * bgo.width) : 1;
                            const dx = bgo ? -bgo.left * k : 0, dy = bgo ? -bgo.top * k : 0;
                            p.drawImage(img, { x: dx, y: height - (design.h * k) - dy, width: design.w * k, height: design.h * k });
                        }
                    } else {
                        const png = await renderPage(i, { multiplier: 2, format: 'jpeg' });
                        const img = await out.embedJpg(png);
                        const p = out.addPage([design.w * .75, design.h * .75]);
                        p.drawImage(img, { x: 0, y: 0, width: design.w * .75, height: design.h * .75 });
                    }
                }
                out.setTitle(design.title || 'Design');
                out.setProducer('WebDesks Studio');
                return new Blob([await out.save()], { type: 'application/pdf' });
            }
        }
        await S.loadScript('vendor/jspdf.umd.min.js');
        const { jsPDF } = window.jspdf;
        const wpt = design.w * .75, hpt = design.h * .75;
        const pdf = new jsPDF({ unit: 'pt', format: [wpt, hpt], orientation: wpt > hpt ? 'landscape' : 'portrait', compress: true });
        for (let i = 0; i < n; i++) {
            busy && busy.set(i / n, `Page ${i + 1} of ${n}`);
            if (i) pdf.addPage([wpt, hpt], wpt > hpt ? 'landscape' : 'portrait');
            const url = await renderPage(i, { multiplier: opts.multiplier || 2, format: 'jpeg', quality: .92 });
            pdf.addImage(url, 'JPEG', 0, 0, wpt, hpt, undefined, 'FAST');
            // Clickable links on elements that have one.
            (opts.links && opts.links[i] || []).forEach(l => pdf.link(l.x * .75, l.y * .75, l.w * .75, l.h * .75, { url: l.url }));
        }
        pdf.setProperties({ title: design.title || 'Design', creator: 'WebDesks Studio' });
        return pdf.output('blob');
    };
})();
