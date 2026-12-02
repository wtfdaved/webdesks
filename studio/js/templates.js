// ═══════════════════════════════════════════════════════════════
// WebDesks Studio — templates. Each template builds Fabric page JSON with
// a tiny DSL. "Frames" are photo placeholders: drop or pick an image and it
// fills the frame's shape.
// ═══════════════════════════════════════════════════════════════
(() => {
    const S = window.S;

    // ── DSL ─────────────────────────────────────────────────────
    const grad = (c1, c2, w, h, angle = 135) => {
        const a = angle * Math.PI / 180, cx = w / 2, cy = h / 2, r = Math.abs(w * Math.cos(a) / 2) + Math.abs(h * Math.sin(a) / 2);
        return { type: 'linear', gradientUnits: 'pixels', coords: { x1: cx - Math.cos(a) * r, y1: cy - Math.sin(a) * r, x2: cx + Math.cos(a) * r, y2: cy + Math.sin(a) * r }, colorStops: [{ offset: 0, color: c1 }, { offset: 1, color: c2 }], offsetX: 0, offsetY: 0 };
    };
    S.grad = grad;
    const base = { originX: 'left', originY: 'top', strokeUniform: true };
    const bg = (w, h, fill) => Object.assign({}, base, { type: 'rect', left: 0, top: 0, width: w, height: h, fill: Array.isArray(fill) ? grad(fill[0], fill[1], w, h, fill[2] || 135) : fill, selectable: false, evented: false, hoverCursor: 'default', wdRole: 'bg', strokeWidth: 0 });
    const rect = (x, y, w, h, fill, o = {}) => Object.assign({}, base, { type: 'rect', left: x, top: y, width: w, height: h, fill: Array.isArray(fill) ? grad(fill[0], fill[1], w, h, fill[2] || 135) : fill, strokeWidth: 0, rx: o.r || 0, ry: o.r || 0 }, o.x || {});
    const circ = (cx, cy, r, fill, o = {}) => Object.assign({}, base, { type: 'circle', left: cx - r, top: cy - r, radius: r, fill: Array.isArray(fill) ? grad(fill[0], fill[1], r * 2, r * 2) : fill, strokeWidth: 0 }, o);
    const ring = (cx, cy, r, stroke, sw) => Object.assign({}, base, { type: 'circle', left: cx - r - sw / 2, top: cy - r - sw / 2, radius: r, fill: 'transparent', stroke, strokeWidth: sw });
    const line = (x1, y1, x2, y2, stroke, sw = 4, o = {}) => Object.assign({}, base, { type: 'line', x1, y1, x2, y2, left: Math.min(x1, x2), top: Math.min(y1, y2) - sw / 2, stroke, strokeWidth: sw, strokeLineCap: 'round' }, o);
    const txt = (text, x, y, w, size, o = {}) => Object.assign({}, base, {
        type: 'textbox', text, left: x, top: y, width: w, fontSize: size, fontFamily: o.font || 'Inter', fontWeight: o.weight || 400,
        fill: o.color || '#111111', textAlign: o.align || 'left', lineHeight: o.lh || 1.16, charSpacing: o.ls || 0, fontStyle: o.italic ? 'italic' : 'normal',
        splitByGrapheme: false, editable: true, wdName: o.name, shadow: o.shadow || null, stroke: o.stroke || null, strokeWidth: o.sw || 0, paintFirst: 'stroke',
        textBackgroundColor: o.bgc || ''
    }, o.x || {});
    const frame = (x, y, w, h, shape = 'rect', fill = ['#d9dce6', '#b9bfd0'], o = {}) => Object.assign({}, base, {
        type: 'rect', left: x, top: y, width: w, height: h, fill: grad(fill[0], fill[1], w, h), rx: shape === 'rounded' ? Math.min(w, h) * .08 : 0, ry: shape === 'rounded' ? Math.min(w, h) * .08 : 0,
        strokeWidth: 0, wdRole: 'frame', wdShape: shape, wdName: 'Photo frame'
    }, shape === 'circle' ? { rx: w / 2, ry: h / 2 } : {}, o);
    const poly = (points, fill, o = {}) => {
        const xs = points.map(p => p.x), ys = points.map(p => p.y);
        return Object.assign({}, base, { type: 'polygon', points, left: Math.min(...xs), top: Math.min(...ys), fill, strokeWidth: 0 }, o);
    };
    const star = (cx, cy, r, fill, n = 5, inner = .45) => poly(S.shapePoints('star', r * 2, r * 2, n, inner).map(p => ({ x: p.x + cx - r, y: p.y + cy - r })), fill);
    const page = (w, h, fill, objs) => ({ version: '5.3.0', objects: [bg(w, h, fill), ...objs] });

    // Shape point generator, shared with the editor.
    S.shapePoints = (kind, w, h, n = 5, inner = .45) => {
        const cx = w / 2, cy = h / 2, pts = [];
        if (kind === 'star') {
            for (let i = 0; i < n * 2; i++) { const r = i % 2 ? inner : 1, a = -Math.PI / 2 + i * Math.PI / n; pts.push({ x: cx + Math.cos(a) * r * w / 2, y: cy + Math.sin(a) * r * h / 2 }); }
        } else if (kind === 'polygon') {
            for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / n; pts.push({ x: cx + Math.cos(a) * w / 2, y: cy + Math.sin(a) * h / 2 }); }
        } else if (kind === 'triangle') pts.push({ x: cx, y: 0 }, { x: w, y: h }, { x: 0, y: h });
        else if (kind === 'diamond') pts.push({ x: cx, y: 0 }, { x: w, y: cy }, { x: cx, y: h }, { x: 0, y: cy });
        else if (kind === 'arrow') pts.push({ x: 0, y: h * .3 }, { x: w * .6, y: h * .3 }, { x: w * .6, y: 0 }, { x: w, y: cy }, { x: w * .6, y: h }, { x: w * .6, y: h * .7 }, { x: 0, y: h * .7 });
        else if (kind === 'chevron') pts.push({ x: 0, y: 0 }, { x: w * .7, y: 0 }, { x: w, y: cy }, { x: w * .7, y: h }, { x: 0, y: h }, { x: w * .3, y: cy });
        else if (kind === 'parallelogram') pts.push({ x: w * .25, y: 0 }, { x: w, y: 0 }, { x: w * .75, y: h }, { x: 0, y: h });
        else if (kind === 'cross') { const t = w * .32, u = h * .32; pts.push({ x: t, y: 0 }, { x: w - t, y: 0 }, { x: w - t, y: u }, { x: w, y: u }, { x: w, y: h - u }, { x: w - t, y: h - u }, { x: w - t, y: h }, { x: t, y: h }, { x: t, y: h - u }, { x: 0, y: h - u }, { x: 0, y: u }, { x: t, y: u }); }
        else if (kind === 'burst') { for (let i = 0; i < 32; i++) { const r = i % 2 ? .82 : 1, a = i * Math.PI / 16; pts.push({ x: cx + Math.cos(a) * r * w / 2, y: cy + Math.sin(a) * r * h / 2 }); } }
        return pts;
    };
    S.SHAPE_PATHS = {
        heart: 'M50 88 C20 66 4 48 4 30 C4 16 15 6 28 6 C38 6 46 12 50 20 C54 12 62 6 72 6 C85 6 96 16 96 30 C96 48 80 66 50 88 Z',
        bubble: 'M12 8 H88 Q96 8 96 16 V60 Q96 68 88 68 H40 L22 86 L26 68 H12 Q4 68 4 60 V16 Q4 8 12 8 Z',
        cloud: 'M26 78 Q6 78 6 60 Q6 44 22 42 Q22 20 44 18 Q60 10 72 26 Q94 24 94 48 Q98 78 74 78 Z',
        blob: 'M52 6 C74 4 94 20 94 44 C96 70 76 94 50 94 C24 94 6 76 6 52 C4 26 28 8 52 6 Z',
        arch: 'M8 96 V50 A42 42 0 0 1 92 50 V96 Z',
        moon: 'M64 6 A44 44 0 1 0 94 70 A36 36 0 1 1 64 6 Z',
        leaf: 'M8 92 C8 40 40 8 92 8 C92 60 60 92 8 92 Z'
    };

    const W = '#ffffff', K = '#111111';
    const sh = (c = 'rgba(0,0,0,.25)', b = 20, y = 8) => ({ color: c, blur: b, offsetX: 0, offsetY: y });

    // ── Templates ───────────────────────────────────────────────
    const T = [];
    const add = (id, name, cat, size, pages, tags = '') => {
        const s = S.size(size);
        T.push({ id, name, cat, size, w: s.w, h: s.h, tags, build: () => ({ w: s.w, h: s.h, pages: pages(s.w, s.h) }) });
    };

    add('sale', 'Big Sale', 'Social', 'ig-post', (w, h) => [page(w, h, '#ffe14d', [
        circ(w * .85, h * .12, 260, '#ff4f4f'), circ(w * .08, h * .92, 200, '#111'),
        txt('WEEKEND', 80, 260, 920, 120, { font: 'Anton', color: K, ls: 40 }),
        txt('SALE', 70, 380, 940, 380, { font: 'Anton', color: '#ff3b3b', lh: .9, shadow: sh('rgba(0,0,0,.18)', 0, 14) }),
        txt('UP TO 50% OFF EVERYTHING', 80, 820, 920, 54, { font: 'Montserrat', weight: 800, color: K, ls: 60 }),
        rect(80, 960, 420, 110, K, { r: 55 }), txt('SHOP NOW', 80, 990, 420, 46, { font: 'Montserrat', weight: 800, color: W, align: 'center', ls: 100 }),
        txt('yourshop.com', 80, 1180, 920, 38, { font: 'Inter', weight: 600, color: K, align: 'right' })
    ])], 'promo discount offer shop');

    add('quote', 'Soft Quote', 'Social', 'ig-square', (w, h) => [page(w, h, ['#fbc2eb', '#a6c1ee'], [
        rect(90, 90, 900, 900, 'rgba(255,255,255,.55)', { r: 48 }),
        txt('“', 140, 110, 300, 300, { font: 'Playfair Display', color: '#6a5acd', weight: 700 }),
        txt('Do small things with great love.', 160, 360, 760, 92, { font: 'Playfair Display', color: '#2d2a4a', italic: true, lh: 1.1 }),
        line(160, 720, 320, 720, '#6a5acd', 6),
        txt('MOTHER TERESA', 160, 760, 700, 34, { font: 'Montserrat', weight: 700, color: '#2d2a4a', ls: 200 })
    ])], 'inspiration motivation words');

    add('launch', 'Product Launch', 'Social', 'ig-post', (w, h) => [page(w, h, '#0f0f14', [
        frame(0, 0, w, 760, 'rect', ['#3a3f58', '#1d2030']),
        rect(0, 700, w, 120, ['rgba(15,15,20,0)', '#0f0f14', 90]),
        txt('NEW', 80, 820, 300, 40, { font: 'Space Grotesk', weight: 700, color: '#7c8cff', ls: 300 }),
        txt('Meet the all-new\nAurora One', 80, 880, 920, 96, { font: 'Space Grotesk', weight: 700, color: W, lh: 1.02 }),
        txt('Lighter. Faster. Yours from $199.', 80, 1110, 920, 42, { font: 'Inter', color: '#b7bad0' }),
        rect(80, 1200, 300, 84, '#5b7bff', { r: 42 }), txt('Pre-order', 80, 1222, 300, 36, { font: 'Inter', weight: 700, color: W, align: 'center' })
    ])], 'product tech new release');

    add('event-story', 'Event Story', 'Social', 'story', (w, h) => [page(w, h, ['#30cfd0', '#330867', 160], [
        circ(w * .9, 300, 340, 'rgba(255,255,255,.12)'), circ(80, h - 200, 260, 'rgba(255,255,255,.1)'),
        txt('LIVE MUSIC', 90, 260, 900, 56, { font: 'Montserrat', weight: 800, color: '#7ff5ff', ls: 300 }),
        txt('Summer\nNights', 80, 360, 920, 230, { font: 'Pacifico', color: W, lh: 1, shadow: sh('rgba(0,0,0,.35)', 30, 12) }),
        frame(140, 920, 800, 560, 'rounded', ['#5ce1e6', '#5e17eb']),
        txt('SAT · JULY 12 · 8PM', 90, 1560, 900, 54, { font: 'Montserrat', weight: 800, color: W, align: 'center', ls: 120 }),
        txt('Riverside Park — free entry', 90, 1650, 900, 42, { font: 'Inter', color: '#d6f7ff', align: 'center' })
    ])], 'party concert festival');

    add('tips', 'Tips Carousel', 'Social', 'ig-square', (w, h) => {
        const p = (n, title, body) => page(w, h, '#f4efe8', [
            rect(0, 0, w, 16, '#ff6b4a'),
            txt(String(n).padStart(2, '0'), 90, 110, 400, 170, { font: 'DM Serif Display', color: '#ff6b4a' }),
            txt(title, 90, 340, 900, 84, { font: 'DM Serif Display', color: '#1e1b18', lh: 1.05 }),
            txt(body, 90, 600, 860, 40, { font: 'Inter', color: '#5b544d', lh: 1.45 }),
            txt('@yourhandle', 90, 950, 500, 30, { font: 'Inter', weight: 600, color: '#1e1b18' }),
            txt('SWIPE →', 640, 950, 350, 30, { font: 'Inter', weight: 700, color: '#ff6b4a', align: 'right', ls: 150 })
        ]);
        return [
            page(w, h, '#ff6b4a', [txt('5 habits for\ncalmer mornings', 90, 300, 900, 110, { font: 'DM Serif Display', color: W, lh: 1.02 }), txt('A quick guide — swipe through', 90, 600, 900, 44, { font: 'Inter', color: '#ffe3da' }), txt('SWIPE →', 640, 950, 350, 30, { font: 'Inter', weight: 700, color: W, align: 'right', ls: 150 })]),
            p(1, 'Wake at the same time', 'Your body loves rhythm. Pick a wake-up time and keep it — even on weekends.'),
            p(2, 'Light before screens', 'Open the curtains or step outside for five minutes before you check your phone.'),
            p(3, 'One tiny win', 'Make the bed, drink water, or stretch. Start the day with something done.')
        ];
    }, 'carousel education guide');

    add('announce-story', 'Minimal Announcement', 'Social', 'story', (w, h) => [page(w, h, '#f6f3ee', [
        txt('WE’RE MOVING', 90, 300, 900, 46, { font: 'Inter', weight: 700, color: '#9c8f80', ls: 400, align: 'center' }),
        txt('New home,\nsame team.', 90, 420, 900, 140, { font: 'Cormorant Garamond', weight: 700, color: '#2a2520', align: 'center', lh: 1 }),
        frame(190, 820, 700, 700, 'arch', ['#e8dccb', '#c9b79f']),
        txt('From 1 March · 24 Harbour Street', 90, 1640, 900, 40, { font: 'Inter', color: '#5c534b', align: 'center' })
    ])], 'news update moving');

    add('podcast', 'Podcast Episode', 'Social', 'ig-square', (w, h) => [page(w, h, '#151515', [
        frame(540, 0, 540, 1080, 'rect', ['#ff914d', '#ff3131']),
        txt('EPISODE 42', 70, 120, 440, 32, { font: 'Space Mono', color: '#ffbd59', ls: 200 }),
        txt('The art of doing less', 70, 200, 440, 86, { font: 'Archivo Black', color: W, lh: 1.02 }),
        txt('with Sam Rivera', 70, 640, 440, 36, { font: 'Inter', color: '#bdbdbd' }),
        circ(130, 900, 60, '#ffbd59'), poly([{ x: 115, y: 870 }, { x: 155, y: 900 }, { x: 115, y: 930 }], '#151515'),
        txt('Listen now', 220, 880, 300, 36, { font: 'Inter', weight: 700, color: W })
    ])], 'audio show interview');

    add('motivation', 'Monday Motivation', 'Social', 'story', (w, h) => [page(w, h, ['#fa709a', '#fee140', 100], [
        txt('MONDAY', 80, 220, 920, 50, { font: 'Bebas Neue', color: W, ls: 500, align: 'center' }),
        txt('Start\nwhere\nyou are.', 80, 480, 920, 230, { font: 'Bebas Neue', color: W, align: 'center', lh: .88, shadow: sh('rgba(160,40,60,.35)', 0, 16) }),
        txt('Use what you have. Do what you can.', 120, 1380, 840, 48, { font: 'Inter', weight: 600, color: W, align: 'center' })
    ])], 'quote inspiration');

    add('yt-bold', 'Bold Thumbnail', 'Video', 'yt-thumb', (w, h) => [page(w, h, '#111', [
        frame(560, 0, 720, 720, 'rect', ['#5271ff', '#8c52ff']),
        rect(0, 0, 640, 720, ['#111', 'rgba(17,17,17,.6)', 0]),
        txt('I TRIED IT\nFOR 30 DAYS', 50, 150, 640, 120, { font: 'Anton', color: W, lh: .95, stroke: '#000', sw: 4, shadow: sh('rgba(0,0,0,.6)', 0, 10) }),
        rect(50, 470, 320, 90, '#ffde59', { r: 12, x: { angle: -4 } }), txt('RESULTS?!', 60, 485, 300, 56, { font: 'Anton', color: K, align: 'center', x: { angle: -4 } })
    ])], 'youtube clickbait challenge');

    add('yt-tutorial', 'Tutorial Thumbnail', 'Video', 'yt-thumb', (w, h) => [page(w, h, ['#43e97b', '#38f9d7', 0], [
        frame(700, 80, 520, 560, 'circle', ['#0f2027', '#2c5364']),
        txt('EASY', 60, 120, 600, 80, { font: 'Bungee', color: '#0b3d2e' }),
        txt('Sourdough\nin 5 steps', 60, 220, 640, 120, { font: 'Bungee', color: W, lh: .95, stroke: '#0b3d2e', sw: 6 }),
        rect(60, 560, 260, 80, '#0b3d2e', { r: 40 }), txt('BEGINNER', 60, 578, 260, 40, { font: 'Inter', weight: 800, color: W, align: 'center' })
    ])], 'how to guide');

    add('pitch', 'Pitch Deck', 'Presentations', 'presentation', (w, h) => {
        const head = (t, k) => [txt(k, 120, 110, 800, 30, { font: 'Inter', weight: 700, color: '#5b7bff', ls: 300 }), txt(t, 120, 160, 1300, 84, { font: 'Inter', weight: 800, color: '#14161f' })];
        return [
            page(w, h, ['#141e30', '#243b55'], [circ(1650, 200, 420, 'rgba(91,123,255,.25)'), txt('NOVA', 140, 120, 600, 40, { font: 'Inter', weight: 800, color: '#8ea2ff', ls: 600 }),
                txt('Making team planning\neffortless.', 140, 380, 1600, 120, { font: 'Inter', weight: 800, color: W, lh: 1.05 }), txt('Seed round · 2027', 140, 720, 800, 44, { font: 'Inter', color: '#aeb8d8' })]),
            page(w, h, '#f7f8fc', [...head('The problem', '01 — WHY'), rect(120, 380, 520, 460, W, { r: 28, x: { shadow: sh('rgba(20,22,31,.1)', 40, 18) } }), rect(700, 380, 520, 460, W, { r: 28, x: { shadow: sh('rgba(20,22,31,.1)', 40, 18) } }), rect(1280, 380, 520, 460, W, { r: 28, x: { shadow: sh('rgba(20,22,31,.1)', 40, 18) } }),
                txt('6 hrs', 170, 430, 420, 90, { font: 'Inter', weight: 800, color: '#5b7bff' }), txt('lost per week to status meetings', 170, 560, 420, 36, { font: 'Inter', color: '#4b5063', lh: 1.3 }),
                txt('73%', 750, 430, 420, 90, { font: 'Inter', weight: 800, color: '#5b7bff' }), txt('of plans change after kickoff', 750, 560, 420, 36, { font: 'Inter', color: '#4b5063', lh: 1.3 }),
                txt('12', 1330, 430, 420, 90, { font: 'Inter', weight: 800, color: '#5b7bff' }), txt('tools the average team juggles', 1330, 560, 420, 36, { font: 'Inter', color: '#4b5063', lh: 1.3 })]),
            page(w, h, '#f7f8fc', [...head('Our solution', '02 — WHAT'), frame(1000, 120, 800, 840, 'rounded', ['#a1c4fd', '#5b7bff']),
                txt('• One shared plan that updates itself\n• Smart check-ins instead of meetings\n• Works with the tools you already use', 120, 420, 820, 44, { font: 'Inter', color: '#2c3040', lh: 1.7 })]),
            page(w, h, '#f7f8fc', [...head('Traction', '03 — PROOF'), S.chartJSON('bar', [['Q1', 12], ['Q2', 28], ['Q3', 51], ['Q4', 94]], { x: 120, y: 360, w: 1100, h: 600 }), txt('94k', 1350, 420, 500, 140, { font: 'Inter', weight: 800, color: '#14161f' }), txt('weekly active users', 1350, 590, 500, 40, { font: 'Inter', color: '#4b5063' })]),
            page(w, h, ['#141e30', '#243b55'], [txt('Thank you', 140, 380, 1300, 140, { font: 'Inter', weight: 800, color: W }), txt('hello@nova.app', 140, 580, 800, 48, { font: 'Inter', color: '#aeb8d8' })])
        ];
    }, 'slides deck startup business');

    add('minimal-slides', 'Minimal Slides', 'Presentations', 'presentation', (w, h) => [
        page(w, h, '#fffaf3', [rect(0, 0, 40, h, '#ff6b4a'), txt('Quarterly\nReview', 200, 300, 1200, 170, { font: 'DM Serif Display', color: '#1e1b18', lh: 1 }), txt('Marketing team · Q3', 200, 720, 800, 46, { font: 'Inter', color: '#7a7067' })]),
        page(w, h, '#fffaf3', [rect(0, 0, 40, h, '#ff6b4a'), txt('Highlights', 200, 140, 1200, 90, { font: 'DM Serif Display', color: '#1e1b18' }),
            txt('Launched the spring campaign two weeks early\nGrew newsletter subscribers by 38%\nCut cost per lead from $14 to $9', 200, 340, 1100, 48, { font: 'Inter', color: '#3b352f', lh: 1.8 }), frame(1340, 300, 440, 560, 'arch', ['#ffd3c4', '#ff8a65'])]),
        page(w, h, '#1e1b18', [txt('Questions?', 200, 420, 1400, 150, { font: 'DM Serif Display', color: '#fffaf3' })])
    ], 'report review slides');

    add('resume', 'Clean Resume', 'Documents', 'resume', (w, h) => [page(w, h, W, [
        rect(0, 0, 260, h, '#1f2a44'),
        frame(50, 60, 160, 160, 'circle', ['#9aa7c7', '#5a6a92']),
        txt('CONTACT', 40, 270, 190, 15, { font: 'Inter', weight: 700, color: '#9fb0d9', ls: 200 }),
        txt('alex@email.com\n+1 555 0100\nPortland, OR\nalexmorgan.dev', 40, 300, 200, 14, { font: 'Inter', color: W, lh: 1.7 }),
        txt('SKILLS', 40, 450, 190, 15, { font: 'Inter', weight: 700, color: '#9fb0d9', ls: 200 }),
        txt('Product design\nUser research\nFigma & prototyping\nHTML / CSS\nWorkshop facilitation', 40, 480, 200, 14, { font: 'Inter', color: W, lh: 1.7 }),
        txt('Alex Morgan', 300, 60, 450, 46, { font: 'Inter', weight: 800, color: '#1f2a44' }),
        txt('Senior Product Designer', 300, 118, 450, 20, { font: 'Inter', weight: 500, color: '#5b7bff' }),
        txt('Designer with 8 years of experience shipping friendly, accessible products for millions of people.', 300, 160, 450, 14, { font: 'Inter', color: '#4b5063', lh: 1.5 }),
        line(300, 240, 750, 240, '#e3e6ee', 2),
        txt('EXPERIENCE', 300, 262, 450, 15, { font: 'Inter', weight: 700, color: '#1f2a44', ls: 200 }),
        txt('Lead Designer — Brightside\n2021 – present', 300, 292, 450, 15, { font: 'Inter', weight: 600, color: '#1f2a44', lh: 1.4 }),
        txt('Led a team of four designers; rebuilt onboarding and lifted activation by 22%.', 300, 340, 450, 13, { font: 'Inter', color: '#4b5063', lh: 1.5 }),
        txt('Product Designer — Fieldnote\n2017 – 2021', 300, 400, 450, 15, { font: 'Inter', weight: 600, color: '#1f2a44', lh: 1.4 }),
        txt('Designed the mobile app from scratch to 1M downloads; ran weekly research sessions.', 300, 448, 450, 13, { font: 'Inter', color: '#4b5063', lh: 1.5 }),
        txt('EDUCATION', 300, 530, 450, 15, { font: 'Inter', weight: 700, color: '#1f2a44', ls: 200 }),
        txt('BA Interaction Design — Oregon State, 2016', 300, 560, 450, 14, { font: 'Inter', color: '#4b5063' })
    ])], 'cv job career');

    add('biz-card', 'Business Card', 'Print', 'card', (w, h) => [
        page(w, h, '#14161f', [circ(900, 120, 260, 'rgba(91,123,255,.35)'), txt('JORDAN LEE', 80, 200, 700, 64, { font: 'Montserrat', weight: 800, color: W, ls: 150 }), txt('Creative Director', 80, 290, 700, 34, { font: 'Montserrat', color: '#8ea2ff' })]),
        page(w, h, W, [rect(0, 0, 24, h, '#5b7bff'), txt('jordan@studio.co\n+1 555 0199\nstudio.co', 100, 180, 700, 38, { font: 'Montserrat', color: '#14161f', lh: 1.6 }), S.qrJSON('https://webdesks.app', 760, 170, 220, '#14161f')])
    ], 'contact print');

    add('logo', 'Badge Logo', 'Business', 'logo', (w, h) => [page(w, h, '#f5efe6', [
        circ(500, 500, 360, '#2f4a3a'), ring(500, 500, 320, '#e9d8b4', 6),
        txt('EST. 2026', 300, 300, 400, 32, { font: 'Montserrat', weight: 700, color: '#e9d8b4', align: 'center', ls: 400 }),
        txt('Pine &\nFern', 250, 380, 500, 110, { font: 'DM Serif Display', color: '#f5efe6', align: 'center', lh: .95 }),
        txt('COFFEE CO.', 300, 640, 400, 32, { font: 'Montserrat', weight: 700, color: '#e9d8b4', align: 'center', ls: 400 }),
        star(500, 760, 18, '#e9d8b4')
    ])], 'brand badge emblem');

    add('banner', 'Web Banner', 'Business', 'banner', (w, h) => [page(w, h, ['#667eea', '#764ba2', 0], [
        circ(1700, 300, 420, 'rgba(255,255,255,.1)'),
        txt('Build your best year yet.', 120, 170, 1200, 96, { font: 'Poppins', weight: 700, color: W }),
        txt('Plans, habits and focus — all in one free desk.', 120, 300, 1200, 44, { font: 'Poppins', color: '#e7e2ff' }),
        rect(120, 400, 320, 90, W, { r: 45 }), txt('Get started', 120, 422, 320, 38, { font: 'Poppins', weight: 700, color: '#5a4bb0', align: 'center' })
    ])], 'hero header website ad');

    add('poster', 'Event Poster', 'Print', 'poster', (w, h) => [page(w, h, '#101820', [
        frame(0, 0, w, 1000, 'rect', ['#f2aa4c', '#c0392b']),
        rect(0, 900, w, 120, ['rgba(16,24,32,0)', '#101820', 90]),
        txt('JAZZ', 80, 960, 1031, 260, { font: 'Abril Fatface', color: '#f2aa4c', lh: .9 }),
        txt('FESTIVAL 2027', 90, 1230, 1000, 72, { font: 'Montserrat', weight: 800, color: W, ls: 260 }),
        line(90, 1360, 1100, 1360, '#f2aa4c', 3),
        txt('AUG 14—16\nCITY HALL GARDENS', 90, 1400, 700, 48, { font: 'Montserrat', weight: 700, color: W, lh: 1.3 }),
        txt('Tickets from $25\njazzfest.example', 700, 1400, 400, 36, { font: 'Montserrat', color: '#c9cfd6', lh: 1.5, align: 'right' })
    ])], 'music concert gig');

    add('flyer', 'Grand Opening Flyer', 'Print', 'flyer', (w, h) => [page(w, h, '#fff6e9', [
        star(1080, 200, 170, '#ffbd59', 16, .78),
        txt('FREE\nCOFFEE', 990, 150, 180, 34, { font: 'Bebas Neue', color: '#3b1d0e', align: 'center', lh: .95, x: { angle: 12 } }),
        txt('Grand', 100, 140, 900, 190, { font: 'Great Vibes', color: '#c2410c' }),
        txt('OPENING', 100, 330, 1100, 200, { font: 'Bebas Neue', color: '#3b1d0e', lh: .9 }),
        frame(100, 580, 1075, 640, 'rounded', ['#fcd9b8', '#e8a87c']),
        txt('Saturday, May 3 · 9am – 4pm', 100, 1290, 1075, 56, { font: 'Montserrat', weight: 700, color: '#3b1d0e' }),
        txt('Live music, tastings and 20% off everything all day. Bring a friend!', 100, 1380, 1000, 40, { font: 'Montserrat', color: '#6b4a3a', lh: 1.45 }),
        txt('12 Market Lane · Riverside', 100, 1530, 1075, 40, { font: 'Montserrat', weight: 700, color: '#c2410c' })
    ])], 'store launch shop cafe');

    add('wedding', 'Wedding Invitation', 'Print', 'invite', (w, h) => [page(w, h, '#fbf8f3', [
        rect(50, 50, w - 100, h - 100, 'transparent', { x: { stroke: '#c8a97e', strokeWidth: 3 } }),
        rect(70, 70, w - 140, h - 140, 'transparent', { x: { stroke: '#c8a97e', strokeWidth: 1 } }),
        txt('TOGETHER WITH THEIR FAMILIES', 100, 220, 850, 28, { font: 'Cormorant Garamond', weight: 700, color: '#8a7356', align: 'center', ls: 250 }),
        txt('Olivia\n&\nJames', 100, 360, 850, 140, { font: 'Great Vibes', color: '#3d3226', align: 'center', lh: 1 }),
        txt('request the pleasure of your company\nat the celebration of their marriage', 100, 880, 850, 36, { font: 'Cormorant Garamond', color: '#5a4b3a', align: 'center', lh: 1.4, italic: true }),
        txt('SATURDAY, JUNE 20, 2027\nFOUR O’CLOCK IN THE AFTERNOON', 100, 1060, 850, 32, { font: 'Cormorant Garamond', weight: 700, color: '#3d3226', align: 'center', ls: 150, lh: 1.5 }),
        txt('Rosewood Estate · Napa Valley', 100, 1220, 850, 34, { font: 'Cormorant Garamond', color: '#8a7356', align: 'center' })
    ])], 'marriage elegant');

    add('birthday', 'Birthday Party', 'Print', 'invite', (w, h) => [page(w, h, ['#a18cd1', '#fbc2eb', 90], [
        circ(150, 180, 90, '#ffde59'), circ(900, 260, 60, '#5ce1e6'), circ(860, 1300, 110, '#ff66c4'), circ(160, 1360, 70, '#7ed957'),
        txt('You’re invited!', 100, 330, 850, 60, { font: 'Poppins', weight: 700, color: W, align: 'center' }),
        txt('Mia’s', 100, 420, 850, 150, { font: 'Pacifico', color: W, align: 'center', shadow: sh('rgba(90,40,120,.35)', 0, 10) }),
        txt('7th', 100, 600, 850, 260, { font: 'Bungee', color: '#ffde59', align: 'center', stroke: '#6a3fa0', sw: 8 }),
        txt('BIRTHDAY PARTY', 100, 880, 850, 56, { font: 'Poppins', weight: 800, color: W, align: 'center', ls: 150 }),
        txt('Sunday 14 March · 2pm\n18 Maple Road\nRSVP to Dana · 555 0142', 100, 1010, 850, 40, { font: 'Poppins', color: W, align: 'center', lh: 1.5 })
    ])], 'kids party celebration');

    add('report', 'Report Document', 'Documents', 'a4', (w, h) => [
        page(w, h, W, [rect(0, 0, w, 400, ['#4facfe', '#00f2fe', 120]), txt('ANNUAL REPORT 2026', 60, 90, 674, 18, { font: 'Inter', weight: 700, color: W, ls: 300 }),
            txt('Growing together', 60, 150, 674, 56, { font: 'Inter', weight: 800, color: W }), txt('A look back at a year of community, impact and new ideas.', 60, 300, 600, 18, { font: 'Inter', color: '#e8fbff', lh: 1.5 }),
            txt('Summary', 60, 460, 674, 28, { font: 'Inter', weight: 800, color: '#0b2540' }),
            txt('This year we welcomed 4,200 new members, opened two community spaces and ran more than 300 free workshops. Volunteers gave 18,000 hours, and our partners helped us reach families in 14 new neighbourhoods.\n\nThe pages that follow cover our programmes, finances and plans for next year.', 60, 510, 674, 15, { font: 'Inter', color: '#3b4a5a', lh: 1.65 }),
            S.chartJSON('donut', [['Programmes', 68], ['Operations', 20], ['Fundraising', 12]], { x: 60, y: 780, w: 674, h: 280 })]),
        page(w, h, W, [txt('Programmes', 60, 70, 674, 28, { font: 'Inter', weight: 800, color: '#0b2540' }), frame(60, 130, 674, 360, 'rounded', ['#a1c4fd', '#c2e9fb']),
            txt('Add your story here. Double-click any text to edit it, drag photos into frames, and use Pages at the bottom to add more.', 60, 520, 674, 15, { font: 'Inter', color: '#3b4a5a', lh: 1.65 })])
    ], 'document annual newsletter');

    add('menu', 'Restaurant Menu', 'Print', 'a4', (w, h) => {
        const item = (y, n, d, p) => [txt(n, 80, y, 480, 20, { font: 'Playfair Display', weight: 700, color: '#2b2118' }), txt(p, 560, y, 150, 20, { font: 'Playfair Display', weight: 700, color: '#a3542b', align: 'right' }), txt(d, 80, y + 28, 560, 13, { font: 'Lato', color: '#6d5f52', italic: true })];
        return [page(w, h, '#fbf5ec', [
            txt('Trattoria Luna', 60, 70, 674, 54, { font: 'Great Vibes', color: '#a3542b', align: 'center' }),
            txt('DINNER MENU', 60, 150, 674, 16, { font: 'Lato', weight: 700, color: '#2b2118', align: 'center', ls: 500 }),
            line(300, 190, 494, 190, '#a3542b', 2),
            txt('STARTERS', 80, 230, 600, 18, { font: 'Lato', weight: 700, color: '#2b2118', ls: 300 }),
            ...item(270, 'Burrata & tomatoes', 'basil oil, sea salt, grilled bread', '14'), ...item(340, 'Fried calamari', 'lemon aioli, chilli', '13'),
            txt('PASTA', 80, 440, 600, 18, { font: 'Lato', weight: 700, color: '#2b2118', ls: 300 }),
            ...item(480, 'Cacio e pepe', 'pecorino, black pepper, tonnarelli', '19'), ...item(550, 'Wild mushroom tagliatelle', 'thyme, parmesan, truffle butter', '22'), ...item(620, 'Lasagne della nonna', 'slow-cooked beef ragù, béchamel', '21'),
            txt('DESSERT', 80, 720, 600, 18, { font: 'Lato', weight: 700, color: '#2b2118', ls: 300 }),
            ...item(760, 'Tiramisu', 'espresso, mascarpone, cocoa', '9'), ...item(830, 'Panna cotta', 'vanilla, seasonal berries', '8'),
            txt('Via Roma 4 · Open Tue–Sun · 6pm–11pm', 60, 1020, 674, 14, { font: 'Lato', color: '#6d5f52', align: 'center' })
        ])];
    }, 'food restaurant cafe');

    add('certificate', 'Certificate', 'Documents', 'presentation', (w, h) => [page(w, h, '#fffdf7', [
        rect(40, 40, w - 80, h - 80, 'transparent', { x: { stroke: '#1f3a5f', strokeWidth: 10 } }),
        rect(70, 70, w - 140, h - 140, 'transparent', { x: { stroke: '#c9a64b', strokeWidth: 3 } }),
        txt('CERTIFICATE', 160, 170, 1600, 90, { font: 'Cormorant Garamond', weight: 700, color: '#1f3a5f', align: 'center', ls: 400 }),
        txt('OF ACHIEVEMENT', 160, 280, 1600, 34, { font: 'Montserrat', weight: 600, color: '#c9a64b', align: 'center', ls: 500 }),
        txt('This certificate is proudly presented to', 160, 390, 1600, 34, { font: 'Cormorant Garamond', italic: true, color: '#4a4a4a', align: 'center' }),
        txt('Taylor Brooks', 160, 450, 1600, 130, { font: 'Great Vibes', color: '#1f3a5f', align: 'center' }),
        line(560, 620, 1360, 620, '#c9a64b', 2),
        txt('for outstanding dedication and excellence in leadership, 2026.', 160, 650, 1600, 32, { font: 'Cormorant Garamond', color: '#4a4a4a', align: 'center' }),
        line(300, 880, 700, 880, '#1f3a5f', 2), txt('Director', 300, 900, 400, 26, { font: 'Montserrat', color: '#4a4a4a', align: 'center' }),
        line(1220, 880, 1620, 880, '#1f3a5f', 2), txt('Date', 1220, 900, 400, 26, { font: 'Montserrat', color: '#4a4a4a', align: 'center' }),
        star(960, 860, 70, '#c9a64b', 12, .8), txt('★', 910, 815, 100, 70, { font: 'Inter', color: '#fffdf7', align: 'center' })
    ])], 'award diploma');

    add('wallpaper', 'Gradient Wallpaper', 'Other', 'phone', (w, h) => [page(w, h, ['#b224ef', '#7579ff', 160], [
        circ(w * .2, h * .25, 380, 'rgba(255,255,255,.12)'), circ(w * .9, h * .7, 520, 'rgba(255,255,255,.08)'),
        txt('stay\ncurious', 100, h * .42, w - 200, 200, { font: 'Caveat', color: W, align: 'center', lh: .9 })
    ])], 'background phone lock screen');

    S.TEMPLATES = T;
    S.TEMPLATE_CATS = ['Social', 'Video', 'Presentations', 'Documents', 'Business', 'Print', 'Other'];

    // A blank design of a size.
    S.blankPages = (w, h, fill = '#ffffff') => [page(w, h, fill, [])];
    S.pageJSON = page;
    S.dsl = { rect, circ, txt, frame, line, poly, star, ring, bg, grad };
})();
