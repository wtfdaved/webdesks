// ═══════════════════════════════════════════════════════════════
// TOOL ROUTES — clean, indexable URLs for every tool.
//
//   /tools/whiteboard, /tools/alarm-clock, /tools/json-formatter …
//
// One table, used in two places:
//   • the browser (index.html): /tools/<slug> opens that tool, and
//     switching tools updates the address bar (old #hash links still work
//     and are rewritten to the clean URL);
//   • the build (scripts/build-tool-pages.mjs): writes a static
//     tools/<slug>/index.html for each entry with its own title,
//     description, canonical URL, structured data and an "about" section,
//     so every tool can rank on its own.
//
// `tab` is the app panel; `dt` picks a Dev Toolkit tool. `blog` is the
// matching guide in /blog/. Keep slugs stable — they are public URLs.
// ═══════════════════════════════════════════════════════════════
(function (root) {
    const ROUTES = [
        { slug: 'daily-planner', tab: 'today', name: 'Daily Planner', title: 'Free Daily Planner & Morning Check-in Online', desc: 'Plan your day in one screen: mood and energy check-in, top 3 priorities, a one-line journal and an agenda that merges events, tasks, chores and bills. Free, no sign-up.', features: ['Top 3 priorities and a one-line journal', 'One agenda for events, tasks, chores and bills', 'Brain-dump box that files tasks into today, tomorrow or the inbox'], related: ['calendar', 'todo-list', 'chore-chart'] },
        { slug: 'calendar', tab: 'calendar', name: 'Online Calendar', title: 'Free Online Calendar & Planner — Month, Week, Day', desc: 'A free online calendar with month, week, day and agenda views. Drag to reschedule, layer tasks, chores and bills, and export to Google, Apple or Outlook (.ics).', features: ['Month, week, day and agenda views', 'Drag and drop to reschedule events and tasks', 'Export events and bills to .ics'], related: ['daily-planner', 'todo-list', 'bill-tracker'] },
        { slug: 'notes', tab: 'pages', name: 'Notion-style Notes', title: 'Free Notion-style Notes & Journal Online', desc: 'Block-based notes in your browser: headings, checklists, tables, quotes and / commands, plus templates for journals, weekly reviews, mood boards and meal plans. Export to Markdown.', features: ['Block editor with / commands', 'Journal, weekly review and mood board templates', 'Export any page to Markdown'], related: ['notepad', 'daily-planner', 'todo-list'] },
        { slug: 'chore-chart', tab: 'chores', name: 'ADHD Chore Chart', title: 'Free ADHD Chore Chart & Routine Organizer', desc: 'An ADHD-friendly chore organizer with 70+ premade chores, tiny steps, energy levels, routine packs, a smart weekly scheduler, body-doubling timer and streaks.', features: ['70+ premade chores with tiny steps', 'Scheduler that respects your daily minute budget', '"Just pick one for me" and a body-doubling timer'], related: ['daily-planner', 'calendar', 'pomodoro-timer'], blog: 'adhd-chore-chart-free' },
        { slug: 'bill-tracker', tab: 'bills', name: 'Bill Tracker', title: 'Free Bill Tracker & Due Date Reminder', desc: 'Track recurring bills from weekly to yearly, mark them paid, see overdue alerts, monthly totals and spending by category — part of Money, next to your budgets and subscriptions. Private, in your browser.', features: ['Recurring due dates, weekly to yearly', 'Paid tracking and overdue alerts', 'Monthly totals by category'], related: ['calendar', 'daily-planner', 'calculator'] },
        { slug: 'budget-planner', tab: 'money', name: 'Money & Bills', title: 'Free Budget Planner, Subscription Tracker & Net Worth — Private', desc: 'A private money hub in your browser: budgets with pace markers, safe-to-spend, bank CSV import with auto-categorising, subscription tracking and cancel help, net worth, savings goals, debt payoff, credit score and reports. No bank login.', features: ['Budgets, safe-to-spend and spending insights', 'Subscriptions found from your transactions, with cancel and negotiate helpers', 'Net worth, goals, snowball / avalanche debt payoff and 9 kinds of charts'], related: ['bill-tracker', 'grocery-list', 'daily-planner'] },
        { slug: 'grocery-list', tab: 'groceries', name: 'Grocery List & Meal Planner', title: 'Free Grocery List App — Sorted by Aisle, with Meal Planner', desc: 'A grocery list that sorts itself by aisle. Type "2 lb chicken $8, milk, eggs", shop in a big-button shopping mode, plan the week\'s dinners, keep a pantry and log each trip\'s spend.', features: ['Smart add with quantities and prices, sorted by aisle', 'Shopping mode, buy-again suggestions and a pantry', 'Weekly meal plan and recipes that fill the list'], related: ['budget-planner', 'medication-tracker', 'chore-chart'] },
        { slug: 'fitness-tracker', tab: 'fitness', name: 'Fitness Tracker', title: 'Free Fitness Tracker — Workouts, Meals, Water & Sleep, Gamified', desc: 'Level up Strength, Cardio and Focus by actually training. Workout windows, guided routines with a live timer, a calorie budget and protein target, water, steps, sleep, weight and daily challenges — right inside WebDesks.', features: ['Strength, Cardio and Focus levels earned by training', 'Guided routines, workout windows and recovery', 'Meals, protein, water, sleep, weight and daily challenges'], related: ['medication-tracker', 'grocery-list', 'daily-planner'] },
        { slug: 'medication-tracker', tab: 'selfcare', name: 'Medication, Vitamin & Skincare Tracker', title: 'Free Medication & Vitamin Tracker with Skincare Routine Planner', desc: 'Track prescriptions, vitamins and skincare in one place: doses by time of day, refill countdowns, as-needed logging with a too-soon guard, skincare order and ingredient checks, routines and check-ups. Private, in your browser.', features: ['Doses by time of day, refills and supply countdown', 'Skincare routine order, expiry dates and ingredient conflict checks', 'Routines, appointments, adherence charts and a printable med list'], related: ['grocery-list', 'daily-planner', 'chore-chart'], blog: 'free-medication-tracker-online' },
        { slug: 'notepad', tab: 'scratchpad', name: 'Online Notepad', title: 'Free Online Notepad with Markdown & Code Mode', desc: 'A distraction-free online notepad that saves as you type. Markdown preview, a code mode with syntax highlighting, copy and download as .txt.', features: ['Autosaves as you type', 'Markdown preview and code highlighting', 'Copy or download in one click'], related: ['notes', 'todo-list', 'json-formatter'], blog: 'online-notepad-markdown-editor' },
        { slug: 'todo-list', tab: 'tasks', name: 'To-Do List', title: 'Free Online To-Do List & Task Manager', desc: 'A fast to-do list with smart dates ("pay rent next friday 5pm"), Today / Upcoming / Inbox filters, reminders, drag-and-drop ordering and CSV export.', features: ['Type dates naturally: "call mom tomorrow 6pm"', 'Today, Upcoming and Inbox views', 'Reminders and drag-and-drop ordering'], related: ['kanban-board', 'daily-planner', 'pomodoro-timer'], blog: 'online-task-manager-todo-list' },
        { slug: 'kanban-board', tab: 'board', name: 'Kanban Board', title: 'Free Online Kanban Board for Personal Projects', desc: 'A simple kanban board — To Do, Doing, Done — that works with a mouse or a finger. No account, no setup; your board stays in your browser.', features: ['To Do, Doing and Done columns', 'Drag cards on desktop and phone', 'Saves automatically'], related: ['todo-list', 'whiteboard', 'pomodoro-timer'], blog: 'kanban-board-personal-productivity' },
        { slug: 'whiteboard', tab: 'whiteboard', name: 'Online Whiteboard', title: 'Free Online Whiteboard — Draw & Sketch in Your Browser', desc: 'A free online whiteboard for quick sketches, diagrams and brainstorming. Pens, colours, eraser and PNG export — no sign-up, nothing to install.', features: ['Pen, colours and eraser', 'Works with mouse, trackpad and touch', 'Save your drawing as a PNG'], related: ['kanban-board', 'notepad', 'screen-recorder'], blog: 'free-online-whiteboard' },
        { slug: 'alarm-clock', tab: 'clock', name: 'Alarm Clock & Desk Clock', title: 'Free Online Alarm Clock & Desk Clock', desc: 'Set an online alarm in seconds and keep a big, readable desk clock on screen. Works in any browser tab, with a loud chime and vibration on phones.', features: ['Set an alarm in two taps', 'Full-screen desk clock', 'Chime and vibration when it rings'], related: ['pomodoro-timer', 'stopwatch', 'world-clock'], blog: 'online-alarm-clock-desk-clock' },
        { slug: 'pomodoro-timer', tab: 'timer', name: 'Pomodoro Timer', title: 'Free Online Pomodoro Timer — 25, 45 & 60 Minute Focus', desc: 'A clean Pomodoro timer with 25, 45 and 60 minute sessions, a focus lock, session stats and streaks. Every session grows your Focus Town.', features: ['25 / 45 / 60 minute sessions', 'Focus lock and keep-screen-awake', 'Session stats, streaks and Focus Town coins'], related: ['focus-town', 'ambient-sounds', 'todo-list'], blog: 'pomodoro-techniques-deep-work' },
        { slug: 'stopwatch', tab: 'stopwatch', name: 'Stopwatch', title: 'Free Online Stopwatch with Laps', desc: 'An accurate online stopwatch with lap times, splits and keyboard shortcuts. Free and instant in any browser.', features: ['Lap and split times', 'Keyboard shortcuts', 'Keeps running in the background'], related: ['alarm-clock', 'pomodoro-timer', 'calculator'], blog: 'free-online-stopwatch-lap-timer' },
        { slug: 'focus-town', tab: 'focustown', name: 'Focus Town', title: 'Focus Town — a Cozy Town That Grows While You Focus', desc: 'Gamify your focus: earn coins every minute (4× during Pomodoros), build houses, farms and a town hall, and watch villagers move in. Free, in your browser.', features: ['Coins for every focused minute', 'Six levels from Campsite to Capital', 'Daily gifts, quests and streaks'], related: ['pomodoro-timer', 'ambient-sounds', 'daily-planner'], blog: 'focus-town-gamified-productivity' },
        { slug: 'ambient-sounds', tab: 'audio', name: 'Lo-fi & Ambient Sound Mixer', title: 'Free Ambient Sound Mixer & Ad-free Lo-fi Music', desc: 'Mix rain, thunder, ocean, fireplace, café chatter, birds and white, pink or brown noise — plus ad-free generative lo-fi and SomaFM radio. Sleep timer included.', features: ['14 procedural ambience sounds', 'Ad-free generative lo-fi stations', 'Presets, saved mixes and a sleep timer'], related: ['pomodoro-timer', 'breathing-exercise', 'focus-town'], blog: 'pink-noise-studying' },
        { slug: 'breathing-exercise', tab: 'breathing', name: 'Breathing Exercise', title: 'Free Guided Breathing Exercise — Box, 4-7-8 & Coherence', desc: 'Follow an animated guide for box breathing, 4-7-8 and coherent breathing. A calm minute before a meeting, an exam or sleep.', features: ['Box, 4-7-8 and coherence patterns', 'Animated in-and-out guide', 'Works full-screen'], related: ['ambient-sounds', 'pomodoro-timer', 'focus-town'], blog: 'box-breathing-technique' },
        { slug: 'calculator', tab: 'calculator', name: 'Calculator', title: 'Free Online Calculator', desc: 'A quick online calculator that opens instantly in any browser tab, with a big readable display and your last calculation shown above.', features: ['Big, readable display', 'Shows your last calculation', 'Works on phone and desktop'], related: ['unit-converter', 'bill-tracker', 'stopwatch'], blog: 'free-online-calculator' },
        { slug: 'unit-converter', tab: 'converter', name: 'Unit Converter', title: 'Free Online Unit Converter — Length, Weight, Temperature', desc: 'Convert length, weight, temperature, volume and speed instantly as you type. Metric and imperial, all in your browser.', features: ['Length, weight, temperature, volume, speed', 'Converts as you type', 'Metric and imperial'], related: ['calculator', 'color-picker', 'world-clock'], blog: 'free-online-unit-converter' },
        { slug: 'color-picker', tab: 'colorpicker', name: 'Colour Picker', title: 'Free Online Color Picker — HEX, RGB & HSL', desc: 'Pick a colour and copy it as HEX, RGB or HSL, and keep the ones you like as saved swatches. Free and instant in your browser.', features: ['HEX, RGB and HSL values', 'One-click copy', 'Saved swatches'], related: ['dev-toolkit', 'whiteboard', 'image-to-text'], blog: 'online-color-picker-hex-code' },
        { slug: 'pdf-merger', tab: 'pdf', name: 'PDF Merger', title: 'Merge PDF Free Online — Combine PDFs, No Upload', desc: 'Combine PDF files in your browser. Drag to reorder, then download one PDF. Files never leave your device — no upload, no watermark.', features: ['Drag to reorder files', 'No upload: everything stays on your device', 'No watermark, no sign-up'], related: ['image-to-text', 'webm-to-mp4', 'screen-recorder'], blog: 'merge-pdf-free-online' },
        { slug: 'world-clock', tab: 'zones', name: 'World Clock', title: 'Free World Clock & Time Zone Converter for Remote Teams', desc: 'See your team\'s cities side by side, find a meeting time that works across time zones and jump to standup, lunch or evening in one tap.', features: ['Your cities, side by side', 'Meeting-time presets', 'Add any city or time zone'], related: ['on-air-sign', 'alarm-clock', 'calendar'], blog: 'time-zones-remote-teams' },
        { slug: 'on-air-sign', tab: 'onair', name: 'On Air Sign', title: 'Free On Air / Do Not Disturb Sign for Your Screen', desc: 'Turn any spare screen, tablet or phone into a big Busy, Focus or Free sign so housemates know when you\'re on a call.', features: ['Busy, Focus and Free signs', 'Full-screen and readable across a room', 'Perfect for a spare tablet or phone'], related: ['world-clock', 'pomodoro-timer', 'ambient-sounds'], blog: 'status-signal-do-not-disturb-remote-work' },
        { slug: 'screen-recorder', tab: 'recorder', name: 'Screen Recorder', title: 'Free Online Screen Recorder — No Install, No Watermark', desc: 'Record your screen, a window or a tab with audio, right in your browser. Download the video — nothing is uploaded.', features: ['Record a screen, window or tab', 'With system or mic audio', 'No upload, no watermark'], related: ['webm-to-mp4', 'whiteboard', 'pdf-merger'], blog: 'record-screen-online-free' },
        { slug: 'webm-to-mp4', tab: 'mediaconv', name: 'Media Converter', title: 'Convert WebM to MP4 Free Online — Private, No Upload', desc: 'Convert WebM recordings to MP4 and resize or compress images in your browser with ffmpeg.wasm. Nothing is uploaded.', features: ['WebM to MP4 in the browser', 'Image resize and compress', 'Private: files stay on your device'], related: ['screen-recorder', 'pdf-merger', 'image-to-text'], blog: 'convert-webm-to-mp4-free-online' },
        { slug: 'dev-toolkit', tab: 'devtools', name: 'Dev Toolkit', title: 'Free Developer Toolkit — JSON, Base64, JWT, Regex & More', desc: 'Thirteen developer utilities in one tab: JSON formatter, Base64 and URL encoders, hash and UUID generators, JWT decoder, regex tester, text diff, QR codes and more.', features: ['13 tools, all client-side', 'Live results as you type', 'Copy output in one click'], related: ['json-formatter', 'jwt-decoder', 'regex-tester'] },
        { slug: 'json-formatter', tab: 'devtools', dt: 'json', name: 'JSON Formatter', title: 'JSON Formatter & Validator — Free Online, Private', desc: 'Pretty-print, validate and minify JSON in your browser. Errors point at the exact character. Nothing is sent to a server.', features: ['Pretty-print with 2, 4 spaces or tabs', 'Minify in one click', 'Precise error positions'], related: ['dev-toolkit', 'base64-encoder', 'jwt-decoder'], blog: 'json-formatter-validator-online' },
        { slug: 'base64-encoder', tab: 'devtools', dt: 'base64', name: 'Base64 Encoder / Decoder', title: 'Base64 Encode & Decode Online — UTF-8 Safe', desc: 'Encode or decode Base64 with full UTF-8 support and an optional URL-safe alphabet. Runs locally in your browser.', features: ['UTF-8 safe', 'URL-safe alphabet option', 'Live as you type'], related: ['url-encoder', 'json-formatter', 'hash-generator'] },
        { slug: 'url-encoder', tab: 'devtools', dt: 'url', name: 'URL Encoder / Decoder', title: 'URL Encode & Decode Online', desc: 'Percent-encode or decode URLs and query strings instantly in your browser.', features: ['Encode or decode', 'Component or full-URL mode', 'Live as you type'], related: ['base64-encoder', 'json-formatter', 'dev-toolkit'] },
        { slug: 'hash-generator', tab: 'devtools', dt: 'hash', name: 'Hash Generator', title: 'SHA-256, SHA-1 & SHA-512 Hash Generator Online', desc: 'Generate SHA-1, SHA-256, SHA-384 and SHA-512 hashes of any text with the browser\'s Web Crypto API. Nothing leaves your device.', features: ['SHA-1, SHA-256, SHA-384, SHA-512', 'Web Crypto, client-side', 'Hex output, one-click copy'], related: ['uuid-generator', 'password-generator', 'base64-encoder'] },
        { slug: 'jwt-decoder', tab: 'devtools', dt: 'jwt', name: 'JWT Decoder', title: 'JWT Decoder — Inspect JSON Web Tokens Online, Privately', desc: 'Decode a JWT\'s header and payload and see when it expires. The token never leaves your browser.', features: ['Header and payload as JSON', 'Expiry shown in plain time', 'Private: decoded locally'], related: ['json-formatter', 'base64-encoder', 'hash-generator'] },
        { slug: 'uuid-generator', tab: 'devtools', dt: 'uuid', name: 'UUID Generator', title: 'UUID / GUID Generator Online — v4', desc: 'Generate one or many random v4 UUIDs (GUIDs) with crypto-strength randomness.', features: ['v4 UUIDs', 'Up to 500 at once', 'Upper or lower case'], related: ['password-generator', 'hash-generator', 'dev-toolkit'] },
        { slug: 'password-generator', tab: 'devtools', dt: 'password', name: 'Password Generator', title: 'Strong Password Generator Online', desc: 'Create strong random passwords with your choice of length, symbols and numbers, using crypto-strength randomness in your browser.', features: ['Choose length, symbols and numbers', 'Crypto-strength randomness', 'Generated locally, never sent'], related: ['uuid-generator', 'hash-generator', 'dev-toolkit'], blog: 'strong-password-generator-online' },
        { slug: 'regex-tester', tab: 'devtools', dt: 'regex', name: 'Regex Tester', title: 'Regex Tester Online — Test JavaScript Regular Expressions', desc: 'Test JavaScript regular expressions against your text and see every match and group highlighted.', features: ['JavaScript regex flavour', 'Every match and capture group listed', 'Flags: g, i, m, s, u, y'], related: ['text-diff', 'json-formatter', 'dev-toolkit'] },
        { slug: 'text-diff', tab: 'devtools', dt: 'diff', name: 'Text Diff', title: 'Text Diff Checker Online — Compare Two Texts', desc: 'Paste two versions of a text and see what was added and removed.', features: ['Compare two versions', 'Added and removed parts marked', 'Private, in your browser'], related: ['regex-tester', 'notepad', 'dev-toolkit'] },
        { slug: 'unix-timestamp-converter', tab: 'devtools', dt: 'timestamp', name: 'Unix Timestamp Converter', title: 'Unix Timestamp Converter — Epoch to Date Online', desc: 'Convert a Unix timestamp to a readable date, or any date to a timestamp. Leave it empty for right now.', features: ['Timestamp to date', 'Date to timestamp', 'Relative time ("3 hours ago")'], related: ['world-clock', 'dev-toolkit', 'json-formatter'] },
        { slug: 'qr-code-generator', tab: 'devtools', dt: 'qr', name: 'QR Code Generator', title: 'Free QR Code Generator — Download PNG, No Sign-up', desc: 'Make a QR code for any link or text and download it as a PNG. Free, no sign-up, no tracking redirects.', features: ['Any link or text', 'Three sizes, four error-correction levels', 'Direct codes — no tracking redirect'], related: ['dev-toolkit', 'color-picker', 'url-encoder'], blog: 'free-qr-code-generator-no-signup' },
        { slug: 'case-converter', tab: 'devtools', dt: 'case', name: 'Case Converter', title: 'Case Converter Online — camelCase, snake_case, Title Case', desc: 'See your text in every common casing at once — camelCase, snake_case, kebab-case, dot.case, Title Case, Sentence case and more.', features: ['camel, snake, kebab and dot case', 'Title and Sentence case', 'Live as you type'], related: ['lorem-ipsum-generator', 'text-diff', 'dev-toolkit'] },
        { slug: 'lorem-ipsum-generator', tab: 'devtools', dt: 'lorem', name: 'Lorem Ipsum Generator', title: 'Lorem Ipsum Generator Online', desc: 'Generate paragraphs of lorem ipsum placeholder text for mockups and layouts.', features: ['1 to 50 paragraphs', 'Classic "Lorem ipsum" opening', 'One-click copy'], related: ['case-converter', 'color-picker', 'dev-toolkit'] },
        { slug: 'image-to-text', tab: 'ocr', name: 'Image to Text (OCR)', title: 'Image to Text Converter — Free Online OCR, No Upload', desc: 'Extract text from screenshots and photos with OCR that runs in your browser (tesseract.js). Your images are never uploaded.', features: ['Screenshots, photos and scans', 'Runs in your browser — no upload', 'Copy the text in one click'], related: ['pdf-merger', 'notepad', 'dev-toolkit'], blog: 'image-to-text-ocr-free-online' }
    ];


    // Affiliate gear shown in a small "Gear for this tool" box under a tool
    // (only where the product is a real fit). Amazon Associates links: the
    // tag only, no UTM tags, never a price, disclosure shown with the links.
    // ASINs are the ones already on /gear and the blog, or ones confirmed on
    // amazon.com product addresses.
    const GEAR = {
        'benq-screenbar': { name: 'BenQ ScreenBar monitor light', asin: 'B076VNFZJG', why: 'Lights your desk without glare on the screen, for long evening sessions.' },
        'mx-master-3s': { name: 'Logitech MX Master 3S', asin: 'B0BS96LG8J', why: 'A quiet, ergonomic mouse for dragging cards and drawing all day.' },
        'mx-keys-s': { name: 'Logitech MX Keys S', asin: 'B0BKW3LB2B', why: 'A low-profile keyboard for anything you type a lot.' },
        'sony-wh-1000xm5': { name: 'Sony WH-1000XM5 headphones', asin: 'B09XS7JWHH', why: 'Noise-canceling headphones that cut down room noise while you focus.' },
        'soundcore-q20': { name: 'Soundcore Life Q20 headphones', asin: 'B0DLKB5V35', why: 'Hybrid noise-canceling over-ear headphones with a long battery life.' },
        'logitech-c920': { name: 'Logitech C920 HD Pro webcam', asin: 'B006JH8T3S', why: 'A 1080p widescreen webcam for video calls and recordings.' },
        'blue-yeti': { name: 'Blue Yeti USB microphone', asin: 'B00N1YPXW2', why: 'A plug-and-play USB microphone for recordings and calls.' }
    };
    const GEAR_FOR = {
        'pomodoro-timer': ['sony-wh-1000xm5', 'benq-screenbar'],
        'ambient-sounds': ['sony-wh-1000xm5', 'soundcore-q20'],
        'focus-town': ['soundcore-q20', 'benq-screenbar'],
        'screen-recorder': ['blue-yeti', 'logitech-c920'],
        'on-air-sign': ['logitech-c920', 'blue-yeti'],
        'notepad': ['mx-keys-s', 'benq-screenbar'],
        'todo-list': ['mx-keys-s'],
        'kanban-board': ['mx-master-3s'],
        'whiteboard': ['mx-master-3s']
    };
    const gearEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    // The box's HTML for a tool slug, or '' when the tool has no gear.
    const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    function gearHtml(slug) {
        // Own keys only: a slug like "constructor" must not reach Object's built-ins.
        const items = (own(GEAR_FOR, slug) ? GEAR_FOR[slug] : []).filter(id => own(GEAR, id)).map(id => GEAR[id]);
        if (!items.length) return '';
        return `<aside class="tool-gear" aria-label="Gear for this tool"><div class="tool-gear-head"><span class="tool-gear-label">Affiliate</span><b>Gear for this tool</b></div>`
            + `<p class="tool-gear-note">As an Amazon Associate I earn from qualifying purchases. Links go to Amazon, where you'll see the current price. The tool stays free either way.</p>`
            + `<ul>${items.map(g => `<li><a href="https://www.amazon.com/dp/${g.asin}?tag=webdesks-20" target="_blank" rel="sponsored nofollow noopener">${gearEsc(g.name)}</a><span>${gearEsc(g.why)}</span></li>`).join('')}</ul>`
            + `<a class="tool-gear-more" href="/gear">More desk gear →</a></aside>`;
    }

    // Tools with a paper version on /printables get one plain line in their
    // related links. Not an affiliate or paid link.
    const PRINT_FOR = ['daily-planner', 'calendar', 'chore-chart', 'budget-planner'];
    function printHtml(slug) {
        return PRINT_FOR.includes(slug) ? '<a href="/printables">Prefer paper? See free printable planners and worksheets</a>' : '';
    }

    // No prototype, so "constructor", "toString" or "__proto__" in an address
    // is just an unknown slug, never one of Object's built-ins.
    const bySlug = Object.create(null), byTab = Object.create(null);
    ROUTES.forEach(r => {
        bySlug[r.slug] = r;
        // The first route for a tab (without a Dev Toolkit pick) is its canonical URL.
        if (!r.dt && !byTab[r.tab]) byTab[r.tab] = r;
    });
    const api = {
        ROUTES, bySlug, byTab, GEAR, GEAR_FOR, gearHtml, PRINT_FOR, printHtml,
        // Path for an app tab (and optional Dev Toolkit tool).
        pathFor(tab, dt) {
            if (!tab || tab === 'dashboard') return '/';
            if (dt) { const r = ROUTES.find(x => x.tab === tab && x.dt === dt); if (r) return '/tools/' + r.slug; }
            return byTab[tab] ? '/tools/' + byTab[tab].slug : '/';
        },
        // The tool slug in a /tools/ path, the same way in the browser and on the server:
        // any letter case, an optional .html or .htm, an optional trailing slash or
        // /index.html. Anything else (deeper paths, odd characters) gives null.
        // /tools/, /tools/index.html and /tools/index.htm (any case) are the tools index.
        isIndexPath(path) {
            return /^\/tools\/(?:index\.html?)?$/i.test(String(path || ''));
        },
        slugFromPath(path) {
            const m = String(path || '').match(/^\/tools\/([A-Za-z0-9-]+?)(?:\.html?)?(?:\/|\/index\.html)?$/i);
            return m ? m[1].toLowerCase() : null;
        },
        // { tab, dt } for a path like /tools/json-formatter, or null.
        fromPath(path) {
            const slug = api.slugFromPath(path);
            return slug && bySlug[slug] ? { tab: bySlug[slug].tab, dt: bySlug[slug].dt || null, slug } : null;
        }
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.WD_ROUTES = api;
})(typeof window !== 'undefined' ? window : this);
