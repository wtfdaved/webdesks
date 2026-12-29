# WebDesks

A browser-native productivity suite: 28 tools in a single tab, no required
account, no upload, no bundler. `index.html` is the whole application — vanilla JS on top
of Tailwind and Lucide, with everything persisted to `localStorage` and every
file operation done locally.

**Live:** https://webdesks.app

## Tools

| Group | Tools |
| --- | --- |
| **Life planner** | **Today** (morning check-in), **Calendar** (month / week / day / agenda), **Pages** (Notion-style), **Chores** (ADHD organiser), **Money & Bills** (bills, budgets, subscriptions, net worth), **Groceries**, **Self Care** (meds, vitamins, skincare), **Fitness** |
| Focus | Focus Timer (Pomodoro), **Focus Town**, **Sounds** (ad-free Lo-fi + ambience mixer), Breathing Guide, On Air, Desk Clock, Stopwatch |
| Work | Scratchpad, Task Manager, Project Board, Whiteboard, Time Zones |
| Files & media | PDF Merger, Screen Recorder, Media Converter (WebM → MP4, image resize) |
| Utilities | Calculator, Unit Converter, Colour Picker, **Dev Toolkit**, **Image to Text (OCR)** |
| **Studio** (`/studio/`, members) | Design editor with 25 templates, PDF editor, photo editor + background remover, video editor — see v0.42 |
| **Fitness** (`/fitness/`) | Strength / Cardio / Focus levels, workout windows, routines, meals, water, sleep, weight, daily challenges — see v0.36 |
| **Group Games** (`/games/`) | **Survey Says** — a survey game show: collect answers with one link, then play the board live in a call or on the TV · **Magic 8 Ball** — funny answers in Classic, Cat, Dog, Office and Random themes |

Press <kbd>⌘K</kbd> / <kbd>Ctrl</kbd>+<kbd>K</kbd> anywhere to open the command
palette and jump to any tool or action.

## Life planner

The planner is built to be the tab you open every morning. It lives in
`life.js`, which extends `app` and shares its storage and helpers.

- **Today** — mood (shared with the dashboard tracker), energy level, a
  one-line journal, top 3 priorities, and one agenda that merges calendar
  events, due and overdue tasks, today's chores and bills due in the next week.
  A brain-dump box drops tasks into today, tomorrow or the inbox. It opens
  automatically on the first visit of each day (toggle at the bottom).
- **Calendar** — FullCalendar month, week, day and agenda views. Events, dated
  tasks, chores and bills are separate layers you can toggle. Drag a task or
  event to reschedule it; click a bill to mark it paid. Events and bills
  export to `.ics` for Google, Apple or Outlook.
- **Tasks** gained a due date plus Today / Upcoming / Inbox filters, so the
  Task Manager *is* the planner's to-do list; dated tasks show on the calendar.
- **Pages** — an Editor.js block editor with headings, lists, checklists,
  quotes, tables, highlights and `/` commands. Templates for a mood board, a
  daily journal, a weekly review, a brain dump, money notes, a meal plan and
  goals. Pages export to Markdown.
- **Chores** — 70+ premade chores in 11 categories, each with minutes, an
  energy level (🔋 ⚡ 🔥), how often it repeats and tiny steps. One-click
  routine packs (Morning launch, Evening shutdown, Weekly home reset, Money on
  autopilot, ADHD starter kit). The scheduler spreads chores across the week
  using your scheduling needs: a daily minute budget, chore-free days, a
  preferred weekday per chore and your best time of day. ADHD helpers: "Just
  pick one for me", a body-doubling countdown timer, "Not today" snoozing,
  low-energy sorting, streaks, points and confetti.
- **Bills** — recurring due dates (weekly to yearly), autopay, paid tracking
  per due date, overdue alerts, monthly totals and a by-category breakdown.
- **Back up / Restore** (in the Pages sidebar) saves every planner store to one
  JSON file.

## Survey Says (`/family-feud`, `/survey`)

A Family Feud–style game for meetings and parties.

1. **Create** (signed in): a name, 3–5 questions, when to stop collecting
   (15 minutes to a week, or no timer) and how many people must give an answer
   for it to make the board (default 2).
2. **Share** the link (`/survey?g=<code>`) or show the QR code — **📺 Join
   screen** puts a giant QR code, the link and a live answer count full-screen
   for a TV or a shared call window. People answer on
   any phone, one question per screen, no account; one set of answers per
   device. The close time is enforced in the database, and **Close survey** stops
   it immediately (**Reopen** restarts it).
3. **Review**: answers are grouped automatically ("Apple", "apples", "an apple"
   count together, typos like "strawbery" too). Merge answers that mean the same
   thing, rename them or hide them; edits are saved and still apply to answers
   that arrive later.
4. **Play**: a full-screen game-show board. Up to 8 answers, scored out of 100
   by how many people said them. Type what a team guesses: if it matches an
   answer on the board the tile flips, otherwise it's a strike (3 strikes and
   the other team can steal). Award the round's points, then move on to the
   next question. **Open board in its own window** lets you screen-share just
   the board and keep the controls private. Keys: Enter = check, 1–8 = reveal,
   X = strike. A demo board works without an account.

`survey-logic.js` holds the grouping and matching (no dependencies). Data
lives in `survey_games`, `survey_questions` and `survey_responses`
(`supabase/migrations/20261029120000_survey_says.sql`). Hosts reach only their
own rows through row-level security. Respondents never touch the tables; they
call `get_survey(code)` and `submit_survey(code, token, answers)`, which only
accept answers while the game is open.

### Group Games & SEO

`/games/` is the Group Games hub (more games will be listed there) and
`/games/survey-says` is the Survey Says landing page: how it works, playing in
Microsoft Teams / Zoom / Meet, casting to a TV, question ideas and an FAQ. Both
are plain HTML with a small shared stylesheet (`games/games.css`, no Tailwind
runtime) and carry JSON-LD (`WebApplication`, `HowTo`, `FAQPage`,
`CollectionPage`/`ItemList`, `BreadcrumbList`). Two guides in the blog
(`survey-game-microsoft-teams-meeting`, `family-game-night-tv-survey-game`)
link back to them. `sitemap.xml` lists all of them and `robots.txt` points
crawlers at it and keeps personal `/survey` links and `/login` out of search.
Survey Says is described as "Family Feud–style" with a non-affiliation note.

## Dashboard upgrades (`desks.js`, v0.28)

- **Get started checklist** — brand-new visitors see three interactive steps
  in the tasks card instead of empty `0 / 0` / `--:--` widgets: *Try pressing
  ⌘K*, *Start a 25m Pomodoro*, *Save your Desk to your profile*. Each ticks
  itself off when you actually do it (palette opened, timer started, signed
  in). The empty alarm card steps aside while the checklist shows, and new
  visitors land on the Dashboard instead of the Today check-in. Anyone with
  existing data never sees it (`wd_onboard`).
- **Desk presets** — chips above the toolkit switch between *All tools*,
  **Developer** (Dev Toolkit, code Scratchpad, Pomodoro…), **Student** (Focus
  Town, Sounds mixer, Hydration…) and **Remote Work** (World Clock, On Air,
  Kanban…). A preset trims the sidebar to Dashboard/Today/Calendar/Tasks plus
  its tools ("show all" link at the bottom), swaps the toolkit tiles, adds a
  spotlight card for its three headline tools and re-orders the widgets. Also
  in ⌘K. Saved as `wd_desk_preset`, so it syncs with your Desk.
- **Morning brief & daily shutdown** — one hero button. Before noon it opens
  the brief (yesterday's log, today's tasks and meetings, a standup to copy);
  after noon it becomes **Shut down day**: unfinished tasks dated today or
  earlier move to tomorrow (`rolled` counter), today's Focus Town minutes and
  Pomodoros are logged, and a standup summary is copied to the clipboard. The
  log is kept locally (`wd_daily_log`, 90 days) and, when signed in, upserted
  to Supabase `daily_logs`. Tasks now record `doneOn` when checked off.
- **Workspace launchers** — Quick Actions gained folders ("Morning Routine",
  "Client Work", "Deep Work") that open a set of URLs, start a Sounds preset or
  saved mix, open a tool and optionally start a 25-minute focus session, in one
  click. If the browser blocks the extra tabs you get the links to click.
  `wd_launchers`; also runnable from ⌘K.
- **Daily life widgets**
  - **Snippet vault** — one-click copy for text and links you paste often,
    sorted by use, searchable, in ⌘K as "Copy: …" (`wd_snippets`).
  - **Money** — subscriptions (monthly/yearly totals, renewals this week,
    auto-advancing renewal dates) and quick expenses (today / 7 days / month),
    currency picker (`wd_subs`, `wd_expenses`, `wd_money_cur`).
  - **Calendar agenda** — paste a Google/Outlook/iCloud `.ics` (or `webcal://`)
    link and see the next 7 days, read-only. Parsed in the browser (time zones
    incl. Windows names, RRULE daily/weekly/monthly/yearly with BYDAY,
    BYMONTHDAY, COUNT, UNTIL, EXDATE, RECURRENCE-ID overrides). Calendar servers
    block browser CORS, so the feed is fetched by `/api/ics`
    (`functions/api/ics.js` → `lib/ics-proxy.js`), which refuses private-network hosts and
    anything that isn't `BEGIN:VCALENDAR`, and stores nothing. The parsed feed
    is cached on the device only (`wdl_ics_cache`, outside Desk sync).

## Sitemap dates (`sitemap.xml`)

Every entry carries a `<lastmod>`: the day its words last changed, not the
day of a deploy. `node .github/scripts/page-lastmod.cjs` reads git history and
dates a page by the newest commit that changed its title, meta description or
the text outside its header, nav and footer, so markup-only sweeps (a logo, a
landmark, an asset version, or the post byline's own date and reading time)
don't make old pages look new. Any other date in the text, like an effective date,
counts as a change (`check-page-lastmod.cjs` tests this).
`--stale` lists entries whose date is older than their last text change
(`--stale --fill` moves them forward; it never moves a date back). Add a page to the
sitemap without a date and run it with `--fill` to date it; when you change a
page's words, set its `<lastmod>` to that day. `check-sitemap.cjs` (the
Sitemap check workflow) fails on an entry with no date, a bad date or one in
the future.

## Hosting — Cloudflare Pages

WebDesks is hosted on **Cloudflare Pages**, straight from this repository:
no build step, no bundler. Pushing to `main` deploys. (v0.32 removed the
unused Netlify files.) Cloudflare only falls back to `index.html` for
unknown URLs while there is no `404.html`, so clean URLs are handled
explicitly:

| File | Does |
| --- | --- |
| `functions/tools/[[path]].js` | `/tools/` and `/tools/<slug>`: renders each tool's SEO page from `index.html` (`tool-pages.js`) |
| `functions/u/[username].js` | `/u/<username>`: Public Desk with the member's details for link previews (`lib/public-desk-page.js`) |
| `functions/api/ics.js` | `/api/ics`: calendar feed proxy (`lib/ics-proxy.js`) |
| `_redirects` | Static fallbacks: `/tools/*` → the app, `/u/*` → `u.html` |
| `_headers` | Security and cache headers |
| `u.html` | Loads a Public Desk in the browser (`public-desk-render.js`) |
| `404.html` | Branded 404 that also self-heals tool and Desk URLs |

`lib/` holds code imported by the functions (it lives outside `functions/`
because Cloudflare turns every file there into a route). Optional Pages
environment variables `SUPABASE_URL` / `SUPABASE_ANON_KEY` override
`supabase-config.js` for the Public Desk function.

Test locally exactly as Cloudflare serves it: `npx wrangler pages dev .`

## v0.51: a smoother, easier calendar (`calendar-plus.js`)

The Calendar tab has a new layout: a type-to-add bar, a sidebar (mini month,
day panel, unscheduled tasks, and the "What fits?" card), and the calendar with
layer and category chips. `life.js` gained small hooks (`dateClick`, `drop`,
`eventsSet`, `eventContent`, `eventDidMount`, `select`/`eventClick` overrides,
category / repeat fields in the event form); everything else is in
`calendar-plus.js`.

1. **A fresh look** — soft tinted event chips with an accent edge and category
   emoji, round "today" marker, tinted weekends, segmented view switcher, a
   busy bar on each day (time planned), fade/slide transitions between views and
   dates, a cleaner time grid, compact chips on phones.
2. **Type to add** — plain-English quick add with a live preview: dates
   (today, tomorrow, Fri, next Mon, Dec 20, 12/20, the 1st, in 3 days), times
   (3pm, 15:30, noon, tonight), ranges (10-11am), durations (for 90m),
   categories (#work) and repeats (every Mon, daily, every weekday, monthly).
   Event or Task toggle, or start with "task:".
3. **Click to create** — click a day or drag across hours for a small card
   anchored where you clicked: title, Event/Task, category, Enter to save,
   "More options" for the full form.
4. **Day panel** — everything on the selected day (events, tick-off tasks,
   chores, bills, life items), free time within your 9–6 day, add a task to that
   day in one line, and move unfinished tasks to tomorrow (with Undo).
5. **Drag to schedule & mini month** — undated tasks list in the sidebar and
   drag onto any day or time (FullCalendar `Draggable`), or tap "→ day" to
   schedule on the selected day. A mini month with busy dots jumps anywhere.
6. **Categories** — Work, Personal, Health, Family, Social, Errands, Focus,
   Travel (`e.cat`), each with a colour and emoji; filter chips hide/show them
   (`wd_cal_prefs.hiddenCats`).
7. **Repeating events** — daily, weekdays, weekly, every 2 weeks, monthly,
   yearly, with an end date (`e.repeat = { freq, until, skip[] }`); skip one
   date, duplicate, and they show on Today, in reminders and as `RRULE` /
   `EXDATE` in the .ics export.

Keyboard on the Calendar tab: ← → previous/next, T today, M/W/D/A views,
E type to add (G-chords still go to other tools).

## v0.50: Money — easy sample data, cash flow, splits, bulk edit, currency, statements

**Sample data** (`money.js`, `moneyplus.js`): while it's loaded, every Money
section shows a banner with **Remove sample data** and **Start with my own**
(removes it and opens the setup checklist). Sample rows carry a *Sample* tag.
Removing keeps everything you added yourself, also clears the expected income
and the budgets the sample filled in (unless you changed them), and offers
Undo. Loading twice is prevented; it's also in ⌘K ("Remove Money sample data").

**Six upgrades to Money** (`moneyplus.js`):

1. **Cash flow** section — a paycheck schedule (weekly, every 2 weeks, twice a
   month, monthly; also feeds safe-to-spend) and a 45-day balance forecast from
   checking/cash balances, paydays, bills, subscriptions and optional everyday
   spending (60-day average of non-fixed categories), with the lowest point,
   a low-balance warning and the next 14 money events.
2. **Spending calendar & no-spend days** — the month shaded by daily spend
   (tap a day for its transactions); no-spend days this month, current and best
   streak (bills and subscriptions don't break a streak).
3. **Split transactions** — divide one purchase into categories (must add up);
   parts keep the account balance unchanged; *Merge split back* restores it.
4. **Bulk edit** — *Select & bulk edit* in Transactions: select all (filtered)
   or some, then move to a category, tag, leave out / include, or delete — all
   with Undo.
5. **Currency** — chosen in Money settings (stored in `wd_money_cur`, shared
   with the Dashboard money widget); amounts and chart axes in Money,
   Groceries and the planner follow it.
6. **Monthly statement** — Reports → *Monthly statement*: a printable / PDF
   page with totals, savings rate, categories vs budget, top merchants, bills
   and subscriptions due, largest purchases and every transaction.

A settings button now sits in the Money header.

## v0.49: Money & Bills in one tab, Fitness as a tab, an Apps group

- **Bills lives inside Money** (`money.js` Bills section, `lifenav.js`). The
  Bills view is the same `renderBills()` (due dates, autopay, paid tracking,
  overdue, totals, by category, free-trial & return-by rescues from
  `adhd.js`), rendered into Money → Bills. `switchTab('bills')`, the Bills
  palette entry, reminders, the calendar, hub cards and `/tools/bill-tracker`
  all land there. The separate Bills panel and sidebar button are gone; the
  nav badge for bills due now sits on Money.
- **Fitness is a tab** (`#fitness`, `/tools/fitness-tracker`): the Fitness app
  loads in place on first open (an iframe of `/fitness/?embed=1`, same origin,
  so it shares storage and the account) and keeps running while you switch
  tools. Embedded, it hides its "back to my Desk" button and sends links that
  leave Fitness to the whole window. Any `/fitness/` link in the app opens the
  tab; `/fitness/` still works on its own.
- **Apps group**: Studio, Cut and Circle moved out of Life Planner into a new
  *Apps* sidebar group (they still open as their own pages).

**Five site-wide comforts** (`lifenav.js`):

1. **Go-to keys** — <kbd>G</kbd> then T Today · C Calendar · M Money · B Bills
   · G Groceries · S Self Care · F Fitness · K Tasks · P Pages · H Chores ·
   D Dashboard, with an on-screen hint. Listed in the <kbd>?</kbd> sheet with
   Q and Shift+H.
2. **Deep links & Back** — Money and Self Care sections have their own address
   (`/tools/budget-planner#view=recurring`); Back / Forward step between
   sections and bookmarks reopen them. (`#view=` avoids the old `#<tab>` links.)
3. **Search everything** — ⌘K also finds transactions, subscriptions,
   accounts, goals, grocery items, recipes, meds and products, routines and
   appointments, and opens each one directly.
4. **Calendar "Life" layer** — subscription renewals (and trials / ones to
   cancel), check-ups, the day each med runs out, and planned dinners; click
   one to open it.
5. **Get set up** — a nine-step checklist that ticks itself off (income,
   bills, an account, subscriptions, meds, a routine, groceries, Fitness,
   reminders), shown on Today until done or hidden.

## v0.48: Money, Groceries and Self Care in the Life Planner

Three new Life Planner tabs, each its own file that extends `app` like
`life.js`, plus a tiny shared chart kit. Everything is localStorage (and
synced like every other `wd_` key); no bank login, nothing uploaded.

- **Money** (`money.js`, `/tools/budget-planner`) — nine views, covering what
  people use Rocket Money, Monarch, Copilot and YNAB for:
  - *Overview*: safe-to-spend (income − spent − bills/subscriptions still due −
    goal saving, with a per-day figure and an explainer), spending pace this
    month vs last against the budget, category donut, insights (category
    spikes, budgets near/over, biggest purchase, untracked repeating charges,
    price hikes, low balance, card utilisation, round-ups), the next 14 days of
    charges, budgets and goals.
  - *Transactions*: quick add, **bank CSV import** (auto-detects date /
    description / amount or debit+credit columns, US or EU dates, sign
    convention, de-duplicates), auto-categorising (your rules → your history →
    keywords), learning rules when you re-categorise, search, month / category
    / account / in-out filters, tags, notes, exclude from reports, CSV export,
    sample data to explore.
  - *Budgets*: monthly limit per category, an even-pace tick on every bar,
    per-day allowance, optional rollover, "suggest from my spending", spending
    without a budget, 6-month budget-vs-actual.
  - *Recurring*: subscriptions + Bills in one place, **detected from your
    transactions** (weekly to yearly, steady amounts), price history and hike
    badges, free-trial and "to cancel" flags, last-used date, a month
    calendar, a **cancel helper** (steps, app-store paths, a cancellation
    email) and a **negotiate helper** for phone / internet / insurance bills,
    with a running "you've saved" total.
  - *Net worth*: accounts (checking, savings, cash, investments, property,
    cards, loans) with balance history and sparklines, assets vs debts,
    low-balance alert. Transactions on an account move its balance.
  - *Goals*: target, date, monthly need, quick contributions, round-ups.
  - *Debt payoff*: avalanche vs snowball simulation with extra payments,
    debt-free date, interest saved, payoff order.
  - *Credit*: score log with bands and trend, card utilisation.
  - *Reports*: income vs spending, savings rate, an income → spending flow
    chart, category trends, category donut, daily heatmap, top merchants,
    day-of-week, and a table view.
  - Marking a bill paid in **Bills** logs a transaction (unmarking removes it).
- **Groceries** (`groceries.js`, `/tools/grocery-list`) — several lists;
  smart add (`2 lb chicken $8, milk, eggs x12`) with quantities, prices and
  aisle; grouped by aisle; buy-again from staples and history; **shopping
  mode** (big targets, screen stays awake, running total); **Finish trip**
  logs the spend in Money and remembers prices; pantry Full / Low / Out (Out
  adds it to the list); week meal plan; recipes that fill the list; weekly
  spend and most-bought charts; share / copy the list.
- **Self Care** (`selfcare.js`, `/tools/medication-tracker`) — *Today*
  (Morning / Midday / Evening / Bedtime with doses, skincare in layering order
  and routine steps; Take / Skip; as-needed meds with a too-soon and max-per-day
  guard; water; a low-energy self-care menu), *Meds & vitamins* (Rx, OTC,
  supplements; dose, form, with food, schedule, prescriber, pharmacy, Rx #,
  refills; on-hand count → days of supply and refill alerts; 30-day adherence;
  **printable med list**), *Skincare* (AM / PM order, active ingredients with
  conflict checks, missing-SPF warning, opened date + shelf life → expiry, the
  next 7 nights of actives), *Routines* (templates, any slot or days,
  step-by-step mode), *Appointments* (repeat every N months, due / overdue,
  add to calendar), *Insights* (13-week heatmap, 30-day trend, adherence by
  item, as-needed use per week). A tracker, not medical advice.
- **Charts** (`lifeviz.js`) — dependency-free SVG: donut, bars (grouped /
  stacked, target line), line (crosshair, area, budget line), ranked bars,
  calendar heatmap, flow, ring, sparkline, table. Every mark has a hover /
  focus tooltip; separate validated light and dark palettes.

**Five comforts** (`lifeplus.js`):

1. **Smart capture** — press <kbd>Q</kbd> (or the link in Quick capture): “$14
   lunch”, “got paid 2350” → Money; “buy milk, eggs” → Groceries; “took vitamin
   d”, “took my morning meds”, “water” → Self Care; anything else → a task with
   smart dates. Shows where it's going before you press Enter.
2. **Life at a glance** on Today — safe-to-spend, doses due now, the grocery
   list and tonight's dinner, and alerts, each one tap from its tab.
3. **Smart nudges** through the existing reminders — dose times, low supply,
   expiring products, check-ups, trials ending, subscriptions renewing (and
   ones marked to cancel), going over a budget.
4. **Weekly review** — wins, spending by day, top categories, self care by
   day, tasks; copy the summary or save it to Pages with one small intention
   for next week (added as a task).
5. **Hide amounts** — <kbd>Shift</kbd>+<kbd>H</kbd> or the eye button blurs
   every amount and money chart for screen sharing (hover to peek).

The planner backup (Back up planner) now includes every new store.

## v0.47: one inbox, a guide to everything, five contact & reading improvements

**One inbox.** Every address on the site (contact, privacy, terms, disclaimer,
Trade terms, login and the Security center) is now **hello@webdesks.app**, the
same inbox `/api/inbox` emails (`lib/mail.js` → `INBOX`). The old bugs@,
ideas@, privacy@, legal@, security@, support@ and ads@ addresses are gone;
`noreply@` is still only the sender. The contact page leads with a single
“One inbox for everything” card; the topic cards open the mail app with a
subject line already filled in.

**Content**
- `about.html` — the stats, story and tool list now cover everything: the
  28 everyday tools plus Studio, Cut, Circle, Fitness, profile pages, Group
  Games and the account features. Every entry links to its tool.
- `blog/whats-new-webdesks-december-2026.html` — a new post: the biggest
  additions, then a table of every tool. It's linked from the blog index
  (a banner plus a “What's New” row), About, the in-app changelog (⌘K → What's
  new, `essentials.js` v0.47) and `sitemap.xml`.
- The contact form's *Related tool* list has every current tool, grouped.

**Five improvements**
1. **Copy buttons on email addresses** (`ux.js`, every content page) — for
   people with no mail app set up, where a `mailto:` link does nothing.
2. **Topic tips on the contact form** — choosing a topic shows a one-line tip
   on what to include.
3. **Device details for bug reports** — an opt-in, pre-ticked box adds
   browser, OS, screen size and language to bug reports, with a preview of
   exactly what is added.
4. **Searchable tool directory on About** — a search box filters by name and
   description (`#tools`), with a “suggest it to us” link when nothing matches.
5. **“New” badges on the blog index** (`ux.js`) — cards with
   `data-published` from the last 30 days get a badge.

Also: ⌘/Ctrl+Enter sends the contact form, and after sending the success
note names the inbox and offers **Send another message**. `ux.js` links carry
`?v=47` and the service worker cache is `webdesks-v47.0`.

## v0.46: header fixes and five focus comforts

**Fixes**
- **Two wordmarks in the app header** — a browser holding an old cached
  `brand.css` stacked the black and white wordmarks. The header's brand and
  account styles now sit inline in `index.html`, shared CSS/JS links carry
  `?v=46`, and `_headers` makes `brand.css`, `ux.js`, `comfort.js` and
  `games.css` revalidate on every load.
- **Squashed account avatar** — the round header-button rule forced the
  account button (avatar + name) into a 40 px circle. It is now a pill with a
  round avatar in the brand blue and the sync dot on the avatar.

**Five comforts** (`comfort.js`, the app):
1. **Undo delete** — deleting a task shows “Deleted … · Undo” for 6 seconds.
2. **Timer in your tab** — while the Focus timer runs, the tab title shows the
   time left and the tab icon fills as a progress ring.
3. **Break nudge** — when a session ends: “Take a 5-minute break?”, a break
   countdown (also in the tab), and a ping when it is over.
4. **Safety net** — closing or reloading mid-session, mid-break or while
   screen recording asks first.
5. **Space bar** — on the Focus tab, Space starts and pauses the timer.

What's new (⌘K) has a v0.46 entry, so returning visitors hear about them once.

## v0.45: the new logo, and five reading comforts

**Brand** — the "webdesks" wordmark and the square "wd" app icon replace the
🖥️ emoji, the grid tile and the plain-text name everywhere.

| File | Use |
| --- | --- |
| `logo.png`, `logowhite.png`, `appicon.png` | Masters (2000 px) — keep them; everything below is made from them |
| `logo-wordmark.png` | Black wordmark, trimmed, 120 px tall — light pages |
| `logo-wordmark-white.png` | White wordmark — dark pages and footers |
| `favicon.ico`, `favicon-16/32/48.png` | Browser tabs |
| `apple-touch-icon.png` | iOS Home Screen (full-bleed, iOS rounds it) |
| `icon-96/192/512.png` | Square icon (header, install banner, PWA) |
| `icon-maskable-512.png` | Android adaptive icon (art inside the safe zone) |
| `icon.svg` | Wraps the PNG so older references keep working |
| `og-image.png` | Social share card, redrawn with the new marks |

`brand.css` has `.wd-logo`, `.wd-wm` and `.wd-wm-swap`: a swap holds both
wordmarks and shows the white one on `html.dark` (the app, login) or on
`html.auto-dark` pages when the OS is dark (Group Games, 404). Image URLs carry
`?v=45` so the 30-day image cache picks up the new artwork. In the app header
the icon and wordmark are buttons back to Home; on phones the wordmark gives
way to the tool's name once you scroll (`shell.js`). Studio, Fitness, Cut,
Circle and Trade keep their own product marks.

**Five reading comforts** (`ux.js`, every content page):

1. **Phone menu** — the header links were desktop-only; phones get a menu
   button with the same links and the page's call-to-action (Esc or a tap
   outside closes it).
2. **Header tucks away** — on phones the sticky header slides up while you
   read down and comes back as soon as you scroll up.
3. **Pick up where you left off** — articles remember how far you read (on
   this device, 60 days) and offer a one-tap Resume when you come back.
4. **Link to a section** — a `#` button on every article heading copies a
   link straight to that section.
5. **Skip to content + clean jumps** — a keyboard "Skip to content" link, and
   every `#anchor` lands below the sticky header instead of under it.

## v0.53: WebDesks Trade is open to the public

Trade no longer needs an invite, two-step step-up or access code.

- **`/trade/`** is a public landing page (live BTC price + window clock, what’s
  free vs with an account, FAQ, `WebApplication` / `FAQPage` JSON-LD; in the
  sitemap). **`/trade/app/`** is the terminal, open to anyone.
- **Without an account** (basic): live price and header stats, chart, window
  clock and P(UP), model forecast, 15-min contracts, order book, depth, time &
  sales, probability ladder, key levels, signals, timeframe confluence, window
  history, system health, glossary/tour, focus view, layout. Preferences stay
  on the device (`localStorage` `wdTradeGuest`).
- **With a free account** (everything else): best position, checklist,
  ticket, open positions, journal, recap (+ email), P&L calendar, discipline,
  edge report, alerts, Kalshi book/flow, hourly strikes, model vs market,
  probability map, late flips, what-if, timing, volatility, outlook, backtest,
  paper autopilot, labs, risk guard, sizer, backup. Saved to the account via
  `trade_my_data()` / `trade_my_data_put()`.
- **Enforced on the server:** account data and recap email go through
  `SECURITY DEFINER` functions that require `auth.uid()` and respect
  per-person blocks/bans; `/api/trade/kalshi` checks the Supabase session with
  Supabase Auth; `/api/trade/markets` is public. Per-person blocks still work.
- **Admin is unchanged and still private:** `/trade/admin/` needs the owner’s
  unlocked session (two-step + access code). The owner unlock screen moved to
  **`/trade/unlock/`** (old `/trade/?next=admin` links redirect there).
- **Homepage:** “Trade · Open” in the header, a Trade item in the sidebar’s
  Apps group, a Trade app tile, and the sneak peek now says “Open Trade — free”
  (the request-access form is gone).
- **Database:** `supabase/migrations/20261214120000_trade_public.sql` — opens
  Trade (removes any invite-only/off mode for `trade`), adds
  `trade_user_data` (existing members’ data is copied over), `trade_open_status`,
  `trade_my_data(_put)`, `trade_open_mail_prepare/_done`.

**Seven launch features**
1. **Free-account previews** — member tiles show what they do with “Create
   free account / Sign in” instead of disappearing; J / A / ticket / recap /
   backup actions open a “what a free account adds” sheet.
2. **Bring your setup along** — the first time a guest signs in, their guest
   layout and preferences move into the account (and leave the device).
3. **Public launch switch** — Admin → Safety → Trade: *Everyone* (public),
   *Invite-only* (guests keep the basics, member tools only for invited
   accounts) or *Off* (a “Back soon” screen for everyone but the owner).
4. **Fair use + shared edge cache** — `/api/trade/markets` and
   `/api/trade/kalshi` allow 120 requests a minute per connection and share
   answers through Cloudflare’s cache, so a crowd makes one upstream call.
5. **Share the call** — header button, menu and Ctrl/⌘ K: this window’s odds,
   price vs strike and time left with a link (share sheet on phones,
   clipboard elsewhere).
6. **Take-a-break reminder** — after 60 minutes on screen (Settings; 0 = off)
   a gentle nudge to step away; plus the one-time 18+ / information-only
   acknowledgement for everyone, guests included.
7. **Public landing page + SEO** — `/trade/` with live price and clock,
   free-vs-account comparison, FAQ and structured data; indexable, in the
   sitemap; admin and unlock are `noindex` and disallowed in `robots.txt`.

## v0.44: WebDesks Trade (`/trade/`) — private BTC 15-minute terminal

A private, members-only trading terminal for Bitcoin's 15-minute windows (the
"Bitcoin up or down in 15 minutes" event contracts Robinhood offers through
its prediction-markets hub, series `KXBTC15M`). Not linked from the rest of
the site, never indexed, never cached, same Glass look.

### What it shows

- **Live price** (every trade), bid/ask/spread, 24 h stats, feed health and a
  countdown ring for the current quarter-hour window (ET).
- **Chart** — 1m / 5m / 15m / 1h candles with volume, EMA 9/21, VWAP,
  Bollinger, the window-open (strike) line, alert lines; wheel zoom, drag pan.
- **Depth chart + order book** (±0.25–2 %) and book imbalance near price.
- **This window** — open/strike, change, time left, typical 15-min move,
  likely close range and **P(close ≥ open)** with its path through the window.
- **Best position now** — the contract side with the largest expected value
  after fees (edge = model probability − ask; Kelly sizing capped by your max
  risk), or fair prices to buy below when nothing has edge; a spot plan
  (entry / ATR stop / target). No entries are suggested in the final minute,
  while settlement is being averaged.
- **15-min contracts** with model probability and YES/NO edge per contract.
- **Signals** — trend (EMA), RSI, MACD, 5-min momentum, order book, trade
  flow and VWAP, each scored −1…+1, combined into a small drift tilt.
- **Probability ladder** — P(above/below) for strikes around the price.
- Time & sales (whales flagged), window history (up rate, streaks, ranges),
  a **model scorecard** (hit rate + Brier score of its own calls), position
  sizer, trade journal (CSV export), price alerts and an alert when a contract
  shows edge. Keys: `1–4` timeframe, `L` lock, `S` settings, `J` journal, `A` alert.

**Site update — real users, account deletion, access to every tool**
- **Email verification:** members confirm their address with a 6-digit code
  (`/api/account/verify`). The database accepts a “verified” mark only when it
  is signed with a key shared by the edge and the database (paired
  automatically when the owner opens Admin; derived from `RESEND_API_KEY`, or
  set `VERIFY_SECRET`). 5 guesses per code, 1 code a minute, 5 a day.
  Policy in Admin → Safety: Off · Ask (banner) · Required (after N days,
  counted from sign-up or from the day it was switched on).
- **Real-user score** for every account: verified, two-step, saved data,
  came back after sign-up, minus throwaway domain / random-looking address /
  never returned. “Look suspicious” filter.
- **Delete accounts** (one or up to 50): type the email (or `DELETE n`) and
  re-enter the Trade access code (valid 5 minutes; 5 wrong tries lock the
  session). The owner can never be deleted; a record is kept.
- **Access to every app and tool:** per person (allow / block / invite) and a
  site-wide mode per feature (everyone · invite-only · off). Apps are enforced
  by the database; browser-only tools are hidden and refused for that account.
- **Extras:** bulk actions (ask to verify, turn off/on, delete), account
  details with activity, CSV export, blocked email domains, and a sign-up hook
  that refuses throwaway/blocked domains — enable it in Supabase →
  Authentication → Hooks → *Before user created* → `public.hook_before_user_created`.
- **Database:** apply `supabase/migrations/20261213120000_site_trust.sql`.

**Site update — email you can work with**
- **Confirmations:** people who use the contact form or request Trade access
  get a short fixed-text confirmation (once per address per day, at most 200 a
  day; nothing they typed is echoed back, so the form can't be used to spam).
- **Reply from Admin → Inbox:** pick a template, edit it, and send from the
  site (Reply-To hello@webdesks.app, so answers land in your inbox) — or open
  it in your email app. Replied messages are marked done with the time.
- **Welcome emails:** granting Trade from the Inbox or approving the Waitlist
  offers a ready “You're in” email with the setup steps.
- **Email health:** Inbox shows whether sending is on, sent/failed today, a
  “Send test email” button and a delivery log with Resend's error for any
  failure; each message shows “Alert failed” / “Confirmed to sender” / “Replied”.
- **Email me today's recap** from the Journal tab (or Ctrl/⌘ K), to your own
  account address, up to 5 a day.
- Owner/member email goes through `/api/trade/mail`: same-site, the unlocked
  Trade cookie and your two-step session; the database picks the recipient and
  rate-limits; every send is logged and audited.
- **Database:** apply `supabase/migrations/20261212120000_site_mail.sql`.

**Site update — reading & reply comforts**
- **Articles:** a thin reading-progress bar and an “On this page” contents list
  (open on desktop, folded on phones) that highlights where you are (`ux.js`).
- **Blog index:** instant search across every article plus topic filters.
- **Back to top** on long pages (returns focus to the heading).
- **Contact form:** drafts are kept on the device until sent (restored after a
  refresh), with a 4,000-character counter.
- **Admin Inbox reply templates:** “You’re in — how to open Trade”, “Create an
  account first”, “Not right now”, “Thanks — looking into it” or blank; your
  email app opens with it filled in and their message quoted. The home sneak
  peek also remembers that you already asked.

**Site update — Trade sneak peek, inbox, support links**
- **Trade sneak peek on the home page** — a glass preview of the terminal
  (live BTC price and window clock; the model's numbers are blurred sample
  values). Guests leave an email to request access; signed-in people go to the
  Trade waitlist.
- **Inbox** — `/api/inbox` receives the contact form and access requests:
  stored in `site_inbox` (owner-only) and emailed to **hello@webdesks.app**
  with Reply-To set to the sender. Same-origin JSON only, honeypot, minimum
  time on the form, per-connection / per-email / daily limits, IPs kept only
  as a daily-rotating hash. The owner reads and handles everything in
  **/trade/admin/ → Inbox** (reply by email, mark done, give Trade in one click
  when the sender has an account).
  - **Database:** apply `supabase/migrations/20261211120000_site_inbox.sql`.
  - **Email delivery** (Cloudflare Pages → Settings → Environment variables):
    set `RESEND_API_KEY` (and optionally `MAIL_FROM`, e.g.
    `WebDesks <noreply@webdesks.app>`, on a domain verified in Resend). Or bind
    Cloudflare Email Routing as `SEND_EMAIL`. Without either, messages are still
    stored and shown in the admin Inbox.
- **Contact form fixed** — it posted to an invalid Formspree address; it now
  uses `/api/inbox`, with inline errors instead of alert boxes.
- **Buy Me a Coffee** (`https://buymeacoffee.com/webdesks`) — in every page
  footer (`coffee.js`), the app footer, About, the 404 page, blog share bars,
  the Trade lock screen, terminal footer, menu and Ctrl/⌘ K, and the member
  apps' entry screens.
- **Smaller improvements** — screen-reader labels on 10 icon-only buttons;
  “Report this broken link” on the 404 page pre-fills the contact form with the
  broken address; share bar on every blog article (native share, copy link,
  X, LinkedIn, Reddit, email); the Trade lock page has a description.

**v0.52 additions**
- **Calmer phone header** — two rows plus a slim quote line (123 px instead of
  ~380): brand, feed, search and a menu; the price can no longer run under the
  window clock. Glossary, focus, layout, admin, settings and lock live in a
  menu of tiles (⋯). Labels wrap instead of being cut off; toasts sit above the
  dock.
- **Self-learning model** (Journal → Model lab) — a small logistic model learns
  from every finished window how to correct the base odds (momentum, trend,
  volatility, time left). Every snapshot is scored *before* it learns from it,
  and the learned odds are only used once they beat the base model on 200+
  unseen snapshots. It keeps learning across sessions (saved with your data)
  and explains what it has learned in plain words.
- **Strategy lab** — 27 rules (model / learned / consensus odds × 3¢ / 6¢ / 10¢
  minimum edge × early / mid / late entry) paper-trade every window at the real
  Kalshi ask, settle on the official result, and report trades, win rate,
  average and total per contract, drawdown and whether the edge is likely real
  (t-statistic). “Use its settings” applies the best rule's edge and odds source.
- Five new features:
  1. **Why this probability** — the forecast's “More detail” shows each step
     from the raw odds to the final number.
  2. **Install as an app** — manifest and icons, so Trade opens full-screen
     from the home screen (steps shown on iPhone).
  3. **Keep the screen on** while trading (menu or Ctrl/⌘ K).
  4. **Live tab title** — price, call and time left in the browser tab.
  5. **Undo** for deleted trades and alerts (no more confirm dialogs).

**v0.51 additions**
- **Fits the window** — the chart sizes itself to your screen, and the pick
  and forecast beside it are tighter (top two reasons shown, the rest one click
  away; secondary forecast chips under “More detail”), so the Trade tab's top
  row sits above the dock at common sizes (1366×768 to 2560×1440).
- **Learn as you go** — an ⓘ next to every panel title explains what it does
  and how to read it; labels with a dotted underline (stat tiles, table
  headers, header stats) define themselves on hover (tap on phones). Switch it
  off in Settings.
- Five improvements:
  1. **Guided tour** — six steps on first open (replay from Ctrl/⌘ K).
  2. **Glossary** (`G` or the book icon) — every term and panel, searchable.
  3. **Battery saver** — only the open tab's panels are redrawn, and none
     while the browser tab is hidden; the model, picks and alerts keep running.
  4. **Swipe between tabs** on phones.
  5. **Compact layout** — on by itself for short screens, or choose it in
     Settings.
- Fix: the device-clock check now uses the server's `Date` header (cached
  responses could falsely report a stale clock and pause picks).

**v0.50 additions**
- **Late flips** — how often price crosses the strike in a window's last
  minutes: live counts (last 3 and 5 min), the replayed history (average flips,
  how often the leader is overtaken by minutes left, and how often a leader
  holds by how far ahead it is). Near the close the checklist adds a
  “Late-flip risk” check and the pick explains it.
- **Sleeker dock** — one clean frosted pill with a single soft shadow and a
  quieter sliding highlight (the old half-width gloss layer is gone).
- **Legal** — `/disclaimer` (risk disclaimer) and `/trade-terms` (terms of
  use). Members accept them once per version before the terminal opens (saved
  with the time); joining the waitlist needs the box ticked too.
- Five new tools:
  1. **System health** — the age of every data source and the device clock vs
     the server; stale prices or contracts pause picks, edge alerts and paper
     trades automatically.
  2. **Flip alert** — a smart alert each time price crosses the strike in the
     last N minutes.
  3. **Today's recap** — P&L, best/worst, green-light vs other trades, model
     accuracy and late flips today; one-click copy.
  4. **Command palette** (`Ctrl/⌘ K`) — jump to any panel or run any action.
  5. **Backup & restore** — export your journal, alerts, scorecard and settings
     as a file and restore it (validated before anything is replaced).

**v0.49 additions**
- **Glass interface** — frosted, translucent tiles over a slow aurora, and a
  floating **liquid-glass dock** for the tabs (on every screen size) whose lens
  slides to the open tab.
- **No scrolling inside boxes** — tiles grow to fit what they show and line up
  in rows; a tile keeps its tallest height on a tab, so live updates never make
  the page jump. Long lists are capped (journal: 8, with “Show all”).
- **Site-wide admin** (`/trade/admin/`) — every WebDesks account: search,
  filters, site stats; switch off Trade, Circle, Cut, Studio or Fitness per
  person (enforced by the database, not just hidden), private notes, and ban /
  unban for the whole site.
- **Trade waitlist** — people without access can ask to join from the lock
  screen; approve or decline from the admin Waitlist tab.
- **Kalshi data** (`/api/trade/kalshi`, members only) — the contract's order
  book, trade flow and 1-minute quote history.
- Five tools to help win:
  1. **Model vs market** — the model's and Kalshi's odds at minutes 5 and 10 of
     settled windows: who is better calibrated, the best blend, and what backing
     the model when they disagree has paid.
  2. **Consensus odds** — the model blended with the market by that weight
     (shown everywhere; can drive the picks from Settings).
  3. **Hourly strikes** — the same model priced against the hourly Bitcoin
     strikes (KXBTCD), with the best edge highlighted.
  4. **Book fill** — the average price an order would really fill at on the
     Kalshi book (in the ticket and the book panel).
  5. **Contract price alerts** — “Alert at price” in the ticket notifies once
     when that side's ask reaches your price.
- **Database:** apply `supabase/migrations/20261210120000_site_admin.sql` for
  the site admin, feature switches, bans and the waitlist.

**v0.48 additions**
- **Tabs instead of one long page** — Trade · Market · Analysis · Journal · Plan
  (a bottom bar on phones; `Shift+1–5` or `[` `]` on a keyboard).
- **Locked tiles** — every panel is a fixed-size tile (1×1, wide, tall or large)
  that scrolls inside itself, so live updates never move the page.
- Customize (`E`) now also resizes tiles and moves them between tabs.
- **Trade ticket** — check any price/size before placing it: odds, break-even,
  edge, payoff, Kelly size and the checklist at your price; logs to the journal.
- **What-if explorer** — sliders for price and time left, plus the BTC price
  needed for 60–90% UP.
- **When the model is right** — accuracy and calibration by minutes left, and
  your own results by entry time.
- **Goals & discipline** — daily profit goal vs loss limit, results by checklist
  verdict at entry, and a discipline score.
- **Focus view** (`F`) — full-screen clock, price, P(UP) and the pick; keeps the
  screen awake.

**v0.47 additions**
- **Mobile header** — three tidy rows (brand · feed · icons, price · window
  clock, swipeable stat chips) that fold into a single price/clock bar on scroll.
- **Model forecast** under the chart beside Best position: fan chart to the
  close, expected settle, 50%/80% ranges, the move that flips the call and its
  odds, and "if price holds" probabilities. P(UP) also shows in the header clock.
- **Customize layout** (`E` or the grid icon) — drag, move up/down/across
  columns, make wide or hide any panel; saved per member, with Reset.
- **Open positions** — hold-or-sell advice from the live bid vs model value,
  and "I sold it" to record an early exit.
- **Pre-trade checklist** — 8 checks with a go / caution / skip verdict.
- **Smart alerts** — probability threshold, model–market gap and green-light.
- **Next window outlook** — history-based up-rates for the next window.
- **P&L calendar** — monthly daily P&L with green-day and best/worst stats.

**v0.46 additions**
- **Auto-settling journal** — contract trades record their window, strike and
  ticker and settle themselves: first from the live settlement average, then
  confirmed (or corrected) with the exchange’s official result. Spot trades
  with a stop or target close themselves when price gets there.
- **Settlement tracker** — inside the final minute, P(UP) uses the part of the
  60-second average already locked in, and shows what the rest must average.
- **Self-calibration** — the backtest fits a Platt correction to the model’s
  probabilities; it is applied only when it beats the raw model on windows it
  wasn’t fitted on. History backfills to ~2.5 days of 1-minute data.
- **Volatility regime** — live σ vs what this hour of the day usually does
  (12 days of 15-minute bars), blended into the model’s σ forecast.
- **Probability map** — P(UP) by minutes left × distance from the strike, with
  this window’s path; plus the market-implied probability on the window spark.
- **Your edge report** — win rate, P&L, profit factor and drawdown of your
  settled trades (or the paper autopilot) by side, confidence, edge and minute.
- Chart redesign: no vertical grid, price tags pushed apart instead of stacked,
  tag colour follows the candle (not every tick), levels as faint labelled
  lines that never rescale the chart, the current window shaded, a bar-close
  countdown. Order book: per-level size bars that glide, price grouping
  (0.01 / $1 / $5 / $10). Depth chart scale eases instead of jumping.

**v0.45 additions**
- **Risk guard** — daily loss limit (% of bankroll), max trades per day and a
  cool-down after N losses in a row, counted from the journal. While it is
  tripped, “Best position” still shows the model’s pick but sizes it at 0.
- **Paper autopilot** — in every window where the model finds an edge it
  records one contract at the ask (fees included) and settles it at the
  window close: win rate, P&L, ROI and an equity curve of following the model.
- **Model backtest** — replays the window model at minutes 5 and 10 over the
  last ~20 h of 1-minute data: hit rate, Brier score and calibration by
  confidence band (on target / over- / under-confident).
- **Timeframe confluence** — 1m / 5m / 15m / 1h trend scores and how many agree.
- **Key levels & walls** — previous window and 1 h high/low, today’s open,
  yesterday’s high/low and large resting orders, listed and drawn on the chart.
- Fix: the order book is now built once and updated in place, with a
  full-width depth shade per row — no more flashing slivers every refresh.

**The model** (`trade/app/analysis.js`): EWMA volatility of 1-minute returns;
lognormal P(settle ≥ K) with the settlement's 60-second averaging (variance
σ²(τ − ⅔) for τ ≥ 1 min, σ²τ³/3 inside the last minute); blended 75/25 with
how often the last ~10 hours of the same-length stretches moved that far;
exchange fee `ceil(0.07·C·P·(1−P))` plus your per-contract fee. It is
information, not advice.

**Data.** Robinhood has no public market-data API, so prices, candles and the
book come straight from the public Coinbase Exchange feed in the browser, with
automatic fail-over to Kraken. Contract quotes come through
`/api/trade/markets` (members only, one fixed upstream, not an open proxy).

### Security — four locks, enforced on the server

1. A WebDesks account, 2. **two-step verification passed in this session**
(aal2 — accounts without an authenticator are asked to add one), 3. a row in
`trade_members`, added by the owner, 4. the member's own **access code**, set
the first time they enter (8+ characters, no runs/repeats; stored as a bcrypt
hash; 5 wrong tries lock for 15 min, doubling each time up to 24 h).

- `supabase/migrations/20261209120000_trade_terminal.sql`: the tables have RLS
  on with **no policies and no grants** — the browser can only call
  `SECURITY DEFINER` functions that check the caller every time. A correct code
  returns a 256-bit session token; only its SHA-256 is stored. Sessions expire
  after 8 h or 30 min idle; at most 5 per member.
- The token lives in the tab's `sessionStorage` and in an `HttpOnly; Secure;
  SameSite=Strict` `__Host-` cookie set by `/api/trade/session` (Origin-checked).
- `functions/trade/_middleware.js` re-checks the cookie with the database on
  **every** request for `/trade/app/*` and `/trade/admin/*` (admin: owner
  only), so a lock, pause or removal applies on the next request. Encoded,
  double-slash and upper-case variants of those paths are refused.
- `_headers`: `script-src 'self'` (supabase-js is self-hosted in
  `trade/vendor/`), `connect-src` limited to Supabase and the two exchanges,
  `no-store`, `noindex`, no framing. The service worker skips `/trade/`.
- Auto-lock after 1–30 idle minutes, `L` to lock, locking one tab locks all.
- **Admin** (`/trade/admin/`): find WebDesks accounts by exact username or
  email (no partial search), grant, pause/resume, reset code, clear lockout,
  end sessions, notes, and a 180-day security log. Members are WebDesks
  accounts, so deleting an account removes its access.

### Setup

1. The migration runs with the others on merge (or paste it into the SQL editor).
2. Open `webdesks.app/trade`, sign in, pass two-step and **Claim as owner**.
   Only the oldest WebDesks account (the site owner's) can claim. If that
   isn't yours, in the SQL editor: `select public.trade_make_owner('you@example.com');`
3. Forgotten owner code (SQL editor):
   `update public.trade_members set code_hash = null, failed_count = 0, locked_until = null where role = 'owner';`

## v0.43: Cut, Circle, the encrypted vault and two-step verification

Two new member apps in the Glass look, plus account security that covers the
whole site. Both apps share the main session (`sb-webdesks-auth`) and show a
sign-in wall (`/login?next=/cut/`, `/login?next=/circle/`) without one.

### Cut (`/cut/`) — video editor

A CapCut-style editor that runs entirely in the browser (`cut/engine.js` is the
compositor, media store and audio mixer; `cut/app.js` is the UI).

- **Projects** in 8 aspect ratios (16:9, 9:16, 1:1, 4:5, 4:3, 3:4, 21:9,
  2.35:1), with rename / duplicate / delete. Drop footage anywhere to start.
- **Timeline** — magnetic main track plus unlimited overlay, text, sticker,
  effect, adjustment and audio tracks; filmstrips and waveforms, markers,
  snapping, zoom, split / trim / duplicate / copy / paste / freeze frame /
  detach audio / replace / flip, undo and redo.
- **Keyframes** on position, scale, rotation, opacity and volume with eases;
  on-canvas move, scale and rotate handles.
- **Speed** (0.1×–10×) and speed curves (montage, hero, bullet, jump cut,
  flash in/out), with an option to keep voice pitch.
- **Chroma key** (green screen) with strength and edge softness, crop, shape
  **masks** (linear, mirror, circle, rectangle, heart, star) with feather and
  invert, 17 **blend modes**.
- **Effects** (20 GPU shader and canvas effects: glitch, VHS, RGB split,
  grain, pixelate, mirror, wave, shake, zoom pulse, flash, letterbox…), 20
  **filters**, **adjust** (brightness, contrast, saturation, temperature,
  tint, hue, sharpen, blur, vignette, grain) per clip or as an adjustment
  layer, 17
  **transitions**, in / out / loop **animations**.
- **Text** with 18 fonts, 14 styles, animations and templates; **stickers**
  and shapes.
- **Audio** — music and sound import, 10 built-in synthesized sound effects,
  voice-over recording, 9 voice effects, fades, volume keyframes and
  **beat detection** with beat markers.
- **Captions** — speech-to-text while recording voice-over (browser speech
  recognition, with a notice that it may use the browser vendor's service),
  script to captions, SRT import / export, styled caption track.
- **Export** at 480p–4K, 24–60 fps, MP4 (H.264 where the browser supports it)
  or WebM, plus PNG frame, audio only and SRT. Export records in real time.

Footage stays in IndexedDB on the device and is never uploaded. Project files
(edits, not media) can sync between devices through the encrypted vault.

### Circle (`/circle/`) — personal CRM and life journal

- **People** — name, nickname, photo or emoji, relationship, circles, how you
  met, work, family, likes, gift ideas, notes, contact details, birthday and
  other dates, a keep-in-touch cadence and a health ring.
- **Conversations** — log a call, text, coffee or visit: who, when, what you
  talked about, topics, mood and a follow-up with a due date.
- **Home** — who's due a reach-out, upcoming birthdays and dates, today's
  journal prompt, on-this-day, open follow-ups and recent conversations.
- **Journal** — daily entries with mood, tags, gratitude and the people in
  them, a year heatmap and search.
- vCard import and export, readable JSON export, encrypted backup, search
  and keyboard shortcuts (`/`, `n`, `l`, `j`). Installable (PWA).

### The vault (`secure/vault.js`) — end-to-end encryption

Circle data and Cut project files are encrypted in the browser before they
are saved locally or synced, so the server only ever stores ciphertext.

- A **vault password**, separate from the sign-in password, goes through
  **Argon2id** (64 MiB, 3 passes; `secure/vendor/argon2.umd.min.js` from
  hash-wasm) to a key that wraps a random 256-bit data key with AES-256-GCM.
- A 125-bit **recovery code** wraps the same data key, so a forgotten vault
  password can be reset without the server ever holding a key. WebDesks can't
  recover a vault without the password or the code.
- Each record is sealed with AES-256-GCM, a fresh IV and the user id, app and
  record id as associated data (records can't be swapped between users or
  apps), padded to hide exact lengths.
- The data key is a non-extractable `CryptoKey` held only in memory.
  **Auto-lock** after 1–60 minutes of inactivity; failed unlocks back off.
- Local-first: ciphertext lives in IndexedDB and syncs to
  `public.vault_items` (last writer wins).

### Two-step verification and the Security center (`/secure/`)

- **TOTP two-step verification** with any authenticator app (Supabase Auth
  MFA). `login.html` asks for the code after the password, magic link or
  social sign-in, and before a password reset.
- Database policies are **restrictive**: with two-step on, the vault tables
  only answer a session that passed the second step (`aal2`).
- The Security center shows a score, adds and removes authenticators,
  changes the vault password, makes a new recovery code, sets auto-lock and
  signs out every device. It's linked from the account panel.

### Setup (one time)

1. Run `supabase/migrations/20261204120000_vault_circle_cut.sql` in the
   Supabase SQL editor. It creates `vaults`, `vault_items`,
   `vault_mfa_ok()` and their row-level security. Until it runs, Circle and
   Cut work fully but only on each device (the vault reports "local only").
2. In Supabase → Authentication → Multi-Factor, make sure **TOTP** is enabled
   (it is by default).

## v0.42: WebDesks Studio (`/studio/`)

A full design suite for signed-in members, in the same Glass look. Like
Fitness it is its own app in its own folder (`studio/`), sharing the main
WebDesks session (`sb-webdesks-auth`). Without a session it shows a sign-in
wall that sends people to `/login?next=/studio/` and back.

- **Home** — quick starts (custom size, Edit a PDF, Edit a photo, Remove
  background, Edit a video, Presentation, Social post, Story, Thumbnail,
  Document, Poster, Logo), recent designs, 25 templates in 7 categories,
  your designs (filter by designs / PDFs / videos), and the brand kit. Drop a
  photo, PDF or video anywhere on home to start editing it.
- **Design editor** (`js/editor.js`, Fabric.js) — multi-page designs with a
  page strip (drag to reorder, duplicate, delete, timing, transitions,
  speaker notes). Text with 40+ Google Fonts, font combinations, effects
  (shadow, lift, hollow, outline, echo, neon, glitch, background), spacing,
  lists and case. 21 shapes, lines and arrows, photo frames you drop pictures
  into, gradients, stickers and 1,500+ searchable icons (Lucide). Charts
  (bar, line, pie, donut, progress) and QR codes stay editable. Freehand
  drawing (pen, marker, highlighter, spray). Layers (reorder, hide, lock,
  rename), align and distribute, snapping guides, group, lock, transparency,
  links (clickable in PDFs), copy/paste between pages, paste images from the
  clipboard, undo/redo per page and keyboard shortcuts. **Magic resize**
  scales every page to a new size (or a resized copy). **Brand kit** colours,
  fonts and logos. **Animations** (fade, rise, pan, pop, tumble, drift, wipe,
  typewriter, breathe, bounce) play in **Present** mode and video downloads.
- **Photo editor** — 15 filter presets, 12 adjustments (brightness, contrast,
  saturation, vibrance, warmth, tint, hue, blur, sharpen, grain, pixelate,
  vignette), auto-enhance, crop (double-click), flip, shape masks, corner
  rounding, flatten and **background remover** (`js/media.js`: finds the
  background colours along the edges and flood-fills them with a soft edge —
  great for products, logos and portraits on plain backgrounds; it is not an
  AI model).
- **PDF editor** (`js/pdf.js`, pdf.js + pdf-lib) — two ways in. *Edit text &
  layout*: each page's artwork is rendered without its text as a locked
  background, and every line of text becomes an editable text box with its
  size, weight and colour detected (fonts are matched to the closest
  available). *Fill, sign & annotate*: the original page stays untouched and
  your additions (text, signature pad, highlights, white-out, ticks, dates,
  images) are written onto the **original vector PDF** on download.
- **Video editor** (`js/video.js`) — a main track of videos and photos, a
  text track and an audio track. Trim by dragging clip edges, split at the
  playhead, reorder by dragging, duplicate, speed (0.25–4×), volume, mute,
  fit/fill, zoom, Ken Burns on photos, 10 filters plus adjustments, 7
  transitions, fade to black, animated titles, music with fades, recorded
  voice-overs, frame grabs, and design pages sent over from the design editor.
  Export plays the timeline once in real time into MediaRecorder (MP4 where the
  browser can, otherwise WebM), with all audio mixed through Web Audio.
- **Downloads** — PNG (up to 4×, transparent background), JPG, PDF (with
  links), SVG, and video of animated pages.
- **Saving** — local-first in IndexedDB (one database per member). Designs
  are mirrored to the member's account: the design JSON goes to the private
  `studio` storage bucket at `<user id>/<design id>.json`, with a small index
  row (title, size, thumbnail) in `public.studio_designs`; newest copy wins.
  The brand kit syncs as `<user id>/brand.json`. Video projects and their
  media stay on the device. Until the migration below has run, Studio keeps
  working and says designs are saved on this device.

Libraries are vendored in `studio/vendor/` (no build step): Fabric.js 5.3.0
(MIT), jsPDF 2.5.2 (MIT), pdf.js 3.11.174 (Apache-2.0, eval disabled), pdf-lib
1.17.1 (MIT) and the Lucide icon set (ISC) as `icons.json`. `/studio/*` gets
its own Content-Security-Policy in `_headers`.

**Setup:** run `supabase/migrations/20261203120000_studio.sql` (table, RLS,
private `studio` bucket and folder policies). Safe to run twice.

## v0.41: the Glass look (`brand.css`, `glass.js`)

One new look across the whole site, modelled on a frosted "spatial" dashboard:
warm-smoke glass panels over a soft blurred room, one electric-blue accent,
clean Inter headings (the condensed italics are gone), pill buttons and
iOS-style switches. `brand.css` still loads last on every page and re-points the
existing tokens (`--sunset` is now the blue accent gradient, `--display` is
Inter), so every tool, Group Games, the blog, legal pages, login and the 404
follow without per-page rewrites. Fitness gets the same palette through a block
at the end of `fitness/styles.css`. Icons (`icon.svg`, PNGs, Fitness icon) are
blue. Touch devices still get no backdrop blur: glass falls back to near-opaque
tinted panels.

**Landing page (guests)** — five improvements, built by `glass.js`:

1. **Hero preview** — a live mini-dashboard beside the pitch: an arc gauge,
   a sample task list, a green Focus tile and a blue Sync tile.
2. **Stat strip** — 28 tools · 0 installs · 100% in your browser · $0.
3. **How it works** — open it → make it yours → take it everywhere.
4. **Feature tiles** — Life planner, Deep focus, Fitness and Group games; flip
   a tile's switch to light it up, click to open the tool.
5. **FAQ + closing CTA** — free? account? where's my data? phone? work? —
   then a final "Create my free Desk" band.

**Dashboard (everyone)** — five improvements:

1. **Ask WebDesks** — a search pill in the header opens ⌘K; the mic dictates
   into it where the browser supports speech recognition.
2. **Compact rail** — "Compact sidebar" collapses the sidebar into a floating
   icon column with tooltips (`wd_rail_compact`, per device).
3. **Nav badges** — red counts on Tasks (due today or overdue) and Bills (due
   in the next 3 days or overdue and unpaid).
4. **Dock** — on desktop the Today / Focus / Life / Tools tabs move to a
   floating pill dock at the bottom with Customize and a big + for quick
   capture.
5. **Day gauge + control center** — members get an arc gauge in the hero for
   today's tasks and focus minutes; everyone gets toggle tiles for Focus timer,
   Lo-Fi music, Dark mode and Zen mode.

## v0.40: Fitness, in depth (`fitness/`)

On desktop Fitness is no longer a phone in a box: from 960px wide it's a full
app, and phones get the same new depth. Ten enhancements:

1. **Desktop layout:**
   - 960px and up: a sidebar for the six sections, the dashboard in two
     columns (stats ×3, routines ×4, challenges ×2), and sheets as centred
     dialogs.
   - 1280px and up: also a right rail with *Today* (calorie ring, protein,
     water, steps, sleep), the weekly plan, the coach and keyboard shortcuts.
   - Below 960px it's the full-screen phone app (now with six tabs).
2. **Progress tab:**
   - XP per track for the last 90 days, replayed with
     `computeStats(asOf)`, which now ignores workouts and meals after that
     moment. It's cached per log change and hour.
   - Level lines and a level-up / level-down timeline.
   - Lifetime totals.
3. **Training calendar:** a 26-week heatmap of minutes per day, with active
   days, current and longest streak, and best weekday.
4. **Sets, reps and records:**
   - Log sets during a live workout (Enter adds a set) or type them in the
     save sheet: `Bench press 8 x 60`, `Squat 3x5x100` (sets × reps ×
     weight), `Pull-up 10`. Weight is in kg or lb, following the profile.
   - Stored as `workout.sets` (≤ 60).
   - Per exercise: best estimated 1-rep max (Epley), heaviest set, set count
     and a 1RM trend. Weekly volume for 8 weeks.
   - New records are announced with a 🏆 PR toast.
5. **Macros and nutrition trends:**
   - Optional carbs and fat on meals, already filled in for the quick-add
     foods.
   - A day macro bar, and a 30-day chart of calories against budget.
   - 7- and 30-day averages, days on budget, protein-target consistency,
     and a 7-day macro split.
6. **Body trend and goal:**
   - A 7-day moving average drawn over the weigh-ins, and the rate per week
     from a least-squares fit over 28 days.
   - A goal weight (profile), with a goal line and a projected date when
     the trend is heading that way.
7. **Sleep analysis:**
   - 30-day average, share of 7h+ nights, 7-day sleep debt, best night,
     and usual bedtime.
   - A consistency score (100 minus the bedtime standard deviation in
     minutes), and how often you trained after good vs short nights.
8. **Weekly review:**
   - Last 7 days vs the 7 before: sessions, minutes, burned, average eaten,
     protein days, sleep, steps and challenges, with coloured deltas.
   - *Export CSV* of the whole log.
9. **Weekly plan:** target sessions per track (`profile.plan`, default
   3 / 2 / 3), counted Monday to Sunday (15+ min sessions, 5+ for Focus),
   with rings on Home and in the rail.
10. **Coach:** ranked, rule-based tips, each with a one-tap action, e.g.:
    - XP decay soon or under way;
    - a protein meal to halve recovery;
    - an open window when the plan is behind (it suggests a routine);
    - short sleep, low protein days, water, calories over budget;
    - a stalled lift;
    - the weight trend moving away from the goal.

    Also on desktop: keyboard shortcuts `1`–`6` (tabs), `M` (meal),
    `W` (workout), `S` (sleep), `+` (water).

All new data lives in the same items/profile JSON, so cloud sync and the
per-item merge are unchanged, and no migration is needed.

## v0.39: profile pages, part two — the main link in bio

Eight upgrades so a WebDesks page can be someone's only link in bio:

1. **Smoother pages:** staggered entrance animations, tactile link presses
   and a shimmer on featured links, all CSS. They're off under
   `prefers-reduced-motion`, or when the member sets *Animations: Off*
   (`theme.motion`).
2. **Social icon row:** any link can be shown as a round icon under the
   name (`style: "icon"`) instead of a button. The glyphs are simple
   outlines chosen by domain (Instagram, TikTok, YouTube, X, GitHub,
   LinkedIn, Spotify, Twitch, Facebook, Discord, Threads, Bluesky, shops,
   tips, Patreon, Substack, Strava, email, web), not brand artwork.
3. **Featured and scheduled links:** `featured: true` makes a link bigger,
   with an accent ring and a shimmer. `from` / `until` (UTC days) hide a link
   outside its dates. The page, the click endpoint and the database all
   enforce them, and the editor preview shows scheduled links dimmed.
4. **Private insights:**
   - Page views are logged by the `/u/<name>` function after the page is
     sent (people only: bots, link-preview fetchers and prefetches are
     skipped).
   - Links point at `/u/<name>/go/<link id>`
     (`functions/u/[username]/go/[link].js`), which calls
     `profile_link_target()`: that counts the click and returns the saved
     URL, only for public pages, existing links and live dates, so it can't
     be used as an open redirect. The function re-checks the URL before its
     302.
   - Counts live in `profile_stats_daily` (one row per day and link, no
     visitor identifiers, 90 days, readable only by the owner). The
     editor's *Insights* shows 30-day views, clicks, click rate, a daily
     chart and the top links.
   - Tracked links are used only when `get_public_desk()` says
     `insights: true` (the new migration), so links keep working before it
     runs.
5. **Share kit:** a *Share* button on every page (the native share sheet on
   phones; elsewhere a panel with a QR code, Copy link and Download QR) and
   a *Share & QR* section in the editor. QR codes come from
   `vendor/qrcode.js` (qrcode-generator 1.4.4, MIT) and are verified in tests
   by decoding them.
6. **More embeds:** SoundCloud (tracks and sets), Apple Music (albums,
   playlists) and Vimeo, alongside Spotify and YouTube. Each is rebuilt from a
   validated ID, and the CSP `frame-src` lists exactly these hosts.
7. **Countdown widget:** for launches, drops or events. The server renders
   the time left; `u-page.js` ticks it each second, shows the moment in the
   visitor's time zone and swaps in "When it ends, show" text at zero.
8. **Smoother editor:**
   - drag ⋮⋮ to reorder links and widgets (mouse, pen and touch);
   - undo/redo (buttons and ⌘/Ctrl+Z, ⇧⌘/Ctrl+Z);
   - automatic drafts in `wdl_profile_draft:<user>` (device only) with a
     *Restore / Discard* bar after a reload;
   - ⌘/Ctrl+S saves.

Also: **Hide my page from search engines** (`page.noindex` → `noindex`), and
`ProfilePage` JSON-LD on every page.

**Security notes:**
- The server-rendered page now allows `script-src 'self'`: only
  `u-page.js` and `vendor/qrcode.js`, never inline script. `u-page.js`
  builds the share panel with `textContent` and reads only the validated
  username and countdown dates.
- The JSON-LD is serialized with `<` escaped.
- The validator (`profile_page_check`, replaced by
  `20261202120000_profile_pages_v2.sql`) checks the new link options
  (booleans, a fixed `style` list, real dates), the countdown date, the
  embed IDs for each provider and `noindex`.

**Setup:** run `supabase/migrations/20261202120000_profile_pages_v2.sql` after
the v0.38 migration (safe to run twice).

## v0.38: profile pages — your own link in bio (`/profile`, `/u/<username>`)

Members design their public page like an old-school MySpace profile, built
as a link-in-bio page:

- **Editor at `/profile`** (`profile.html`, `profile-editor.js`; reached from
  the account menu → *Design*, the Public Desk dialog and ⌘K → *Design my
  profile page*). Controls on the left, a live phone preview on the right
  (Edit / Preview tabs on phones). Sections:
  - *Basics*: name, link (`webdesks.app/u/…`), public on/off, tagline, bio,
    pronouns, location, mood with an emoji.
  - *Picture & header*: upload a photo or GIF, or pick an emoji. Picture
    shape (circle, rounded, square, hexagon, star, blob) and frame (ring,
    glow, polaroid, double). Header: sunset, gradient, solid, your own image
    or none, in three heights.
  - *Theme*: presets (Sunset, 2006, Y2K Glitter, Midnight, Matcha, Terminal,
    Ocean, Paper, Bubblegum), five colour pickers, 8 fonts, 9 background
    patterns, 6 link-button styles, 4 box styles (incl. retro 2006 boxes) and
    alignment.
  - *Links*: up to 24, with an optional emoji. The icon comes from the site,
    and each button shows its domain.
  - *Widgets* (up to 12, any order): links, about me, **fitness** (levels,
    streak, 8 weeks of workout minutes), Focus Town, badges, favourite sounds,
    **song or video** (Spotify / YouTube), **Top 8** and text boxes.
- **Rendering** (`public-desk-render.js`, shared by the Pages Function, the
  `u.html` fallback and the editor preview). Pages saved before v0.38 keep
  the classic Public Desk layout.

### Safety

- **No free-form HTML or CSS.** Every design choice is a colour (`#rrggbb`)
  or a value from a fixed list. Text is escaped everywhere.
- **The database validates every save** (`profile_page_check()` trigger in
  `20261201120000_profile_pages.sql`; the browser writes the row directly, so
  this is the line that matters):
  - colours, fonts and options must come from the lists;
  - links must be `http(s)://` (no user:password) or `mailto:`;
  - images must be files in the member's own storage folder;
  - embeds must be a Spotify or YouTube ID;
  - Top 8 entries must be usernames;
  - lengths and counts are capped, and a page is at most 32 KB.

  `public-desk-render.js` re-checks all of it when it renders.
- **Uploads** go to the `profile-media` bucket:
  - public read, 2 MB, JPEG / PNG / WebP / GIF only (no SVG);
  - storage policies allow writing, replacing and deleting only in your
    own `<user id>/` folder;
  - the editor checks the file's real type from its bytes, then resizes and
    re-encodes photos (512² picture, 1500×500 header), which strips EXIF
    data such as GPS location; GIFs of 2 MB or less upload unchanged so they
    stay animated;
  - images the page no longer uses are deleted on save, and all of a
    member's uploads are removed when they delete their account.
- **Content-Security-Policy:**
  - the server-rendered `/u/<name>` page runs no script at all
    (`script-src 'none'`);
  - images load only from the site and Supabase; only Spotify and
    YouTube (no-cookie) can be framed; no forms, no `<base>`, and the page
    can't be framed itself;
  - `_headers` gives `/u` (static fallback) and `/profile` matching
    policies;
  - the editor's preview is a sandboxed `srcdoc` iframe with scripts off.
- **Links** open with `rel="noopener noreferrer nofollow ugc"` and show
  their domain. Embeds are rebuilt from the ID in sandboxed iframes.
- **Reporting:** every page has *Report this page* →
  `/contact?topic=report&u=<name>` (new "Report a profile page" subject).
- **Fitness privacy:** only levels, streak, workouts this week and 8 weeks of
  minutes are published, and only while the Fitness widget is on the page
  (the editor and `growth.js` both follow that rule). Meals, weight and sleep
  are never shared.

**Setup:** run `supabase/migrations/20261201120000_profile_pages.sql` in the
Supabase SQL editor (safe to run twice). It adds `profiles.page`, the
validation trigger, the updated `get_public_desk()`, and the
`profile-media` bucket with its policies. If the Supabase project URL changes,
update the host in the `/u` and `/profile` CSP lines in `_headers`.

## v0.37: the Sunset look + a daily hub (`brand.css`, `hub.js`)

**One look everywhere.** `brand.css` is loaded last on every page (app, login,
blog, Group Games, legal pages, 404) and brings the whole site in line with
WebDesks Fitness: neon-sunset accents (pink → orange → gold), a deep-purple
night mode, Barlow Condensed italic display headings and HUD-style labels. It
re-points the design tokens (`html:root` / `html.dark` out-rank the older
`:root` / `.dark` blocks) and remaps the indigo/violet utility classes the
pages already use (`:root .bg-indigo-600` out-ranks Tailwind's runtime
`.bg-indigo-600`), so no tool had to be rewritten. Pages that follow the OS
theme without a `.dark` class carry `class="auto-dark"`; the app shell is
`<html class="wd-app">` (content-page heading rules skip it). The icon set
(`icon.svg` and every PNG size) is redrawn in the sunset gradient.

**The home screen as a daily check-in (`hub.js`).**

- **Signed out:** the hero becomes a sign-up pitch ("Run your whole life
  from one tab", Create my free Desk / Sign in). Below it, a **sandbox**: a
  sample Desk you can click around (tick tasks, log a run and level up, pay a
  bill, start a focus block). Nothing in it is saved, and after the first
  action a nudge appears ("Make it yours…"). Under it, "Or start for real":
  every real tool still works, saved in the browser. The old guest strip is
  retired.
- **Signed in:** the hero keeps the greeting, today's focus, the "Next" chip and
  the buttons (the count chips moved into the brief). **On your radar** sits
  right under it: a done-today ring and one line ("3 tasks to go · 2 bills
  this week" or "Nothing urgent"), then four cards: *Up next* (same pick as
  the Next chip, then tomorrow), *Tasks due* (tick them right there),
  *Bills · 7 days* (total, mark paid) and *Fitness*. Calm "Clear" / "Free" /
  "$0 due" states instead of empty boxes.
- Guest vs member is decided from the saved session before Supabase answers
  (`sb-webdesks-auth`), so members never see the pitch flash.

**Fitness is easy to find:** a one-time "NEW Fitness" chip in the hero
(`wd_seen_fitness`), the Fitness card in the brief, a **Fitness widget** on
the Life tab (levels, open windows, streak, calories), the sidebar entry and
dashboard tile, and What's new (v0.36 / v0.37). The fitness app writes a small
summary to `wdfit_summary` (device only, not Desk-synced) for these, and has a
"Desk" button back to the dashboard.

## v0.36: WebDesks Fitness (`/fitness/`)

A real-world fitness tracker that plays like an open-world game's phone
fitness app: the same loop (train → recover → level up, with food and sleep
feeding back in), mapped onto actual training science. It's an original
design, not affiliated with any game publisher.

- **Stats HUD** — **Strength** (max health), **Cardio** (max stamina) and
  **Focus** (calm & control), each with levels 1–4 shown as four skewed
  segments (level 2 at 400 XP, 3 at 1,200, 4 at 2,600). XP = minutes ×
  intensity (Light 1 / Moderate 1.5 / Hard 2) × 2.
- **Workout windows** — a 15-minute-plus session (5+ for Focus) starts
  recovery: strength 48h, cardio 20h, focus 12h. Training inside an open window
  earns full XP; training while recovering earns 35%. A meal with 25 g+ protein
  after a strength or cardio session halves the wait; a night under 6h
  stretches it by 25%.
- **Rest** — log sleep (hours or bed/wake times). 7h+ = *Well rested* (+15%
  XP that day), under 6h = *Tired* (−20%). Weekly sleep chart and sleep debt.
- **Decay** — after 7 days without training a track loses 30 XP a day, so
  levels reflect current fitness. Warnings show 2 days ahead.
- **Train** — 10 guided routines (push / pull / legs, no-gym full body, 5K,
  HIIT, punching-bag rounds, zone-2 ride, meditation, mobility) with a live
  timer and step checklist that survives reloads, 27 activities with MET
  values, past-workout logging, a 7-day minutes chart and XP history.
- **Food** — calorie budget from Mifflin-St Jeor × activity (−500 to lose,
  +300 to gain, or a manual target), exercise calories added back, protein
  target (1.6 g/kg), 24 quick-add foods plus your recent ones, water glasses.
- **Tasks** — six automatic daily challenges (train, water, steps, protein,
  calorie budget, sleep), steps entry and your own once / daily / weekday
  habit tasks.
- **Body** — weigh-ins with optional body fat %, 90-day trend chart, 7/30-day
  change, BMI and lean mass; profile, units (kg/cm or lb/ft) and targets;
  JSON export/import.
- **Look** — a neon-sunset phone HUD (Barlow Condensed italics, glowing
  stat bars, level-up banner). On desktop the app sits in a phone frame over
  a synthwave horizon; on phones it is full-screen and installable (PWA).

### Accounts and saving

Fitness lives at **webdesks.app/fitness/**, on the same site as WebDesks, so
it uses the same accounts and the same session (`sb-webdesks-auth`): anyone
signed in to WebDesks is already signed in. Supabase settings come from
`/supabase-config.js` (`fitness/config.js` only maps them).

- It is local-first (`localStorage` key `wdfit_state`, which Desk sync ignores
  because it doesn't start with `wd_`). When signed in, the whole log mirrors
  into one row of `public.fitness_data`
  (`supabase/migrations/20261130120000_fitness.sql`, row-level security: own
  row only). Every item carries a timestamp, so devices merge per item (newest
  wins, deletions as tombstones), with optimistic concurrency on `version`.
- **Sign in / Create account** go to `/login?next=/fitness/`, which comes back
  with `?signedin=1`. Guest entries are kept and added to the account.
- **Sign out** saves the log, clears this browser's copy, then hands off to
  WebDesks' sign-out (`/tools/daily-planner?signout`), which saves and clears
  the Desk. Signing out of WebDesks anywhere also clears the fitness copy on
  the next visit.
- Until the migration has been run, the app works locally and the account
  sheet says cloud save isn't switched on yet.

### Setup

Run `supabase/migrations/20261130120000_fitness.sql` in the Supabase SQL
editor (safe to run twice). Nothing else: `fitness/` is plain static files
with relative paths, deployed with the rest of the site. The WebDesks sidebar,
dashboard tile, ⌘K and the phone More sheet link to it, and it is in
`sitemap.xml`.

## v0.35: talk to the 8 Ball, nothing hidden under the dock

- **Voice in, voice out** — a 🎤 button on the 8 Ball page and the dashboard
  widget (Web Speech API: Chrome, Edge, Safari incl. iPhone; hidden where
  unsupported). Speak, and the ball asks itself when you stop; questions asked
  out loud are answered out loud, in a voice per theme (the cat is higher, the
  dog faster). "🔈 Read answers aloud" does it for typed questions too.
  Friendly messages for a blocked mic, no speech or no network.
- **This or that** — "Pizza, tacos or sushi?" / "Should I go to bed or watch
  another episode?" makes the ball pick one, with lines per theme. "…or not?"
  stays a yes-or-no question.
- Keyboard: <kbd>/</kbd> focuses the question box, <kbd>Space</kbd> shakes.
  New "this or that" question ideas, FAQ and JSON-LD entries for voice and
  picking. Fixed the Ask button being pushed off-screen on small phones.
- **Phone dock fix** — every tool's last ~80px (more with the iPhone home bar)
  sat behind the floating dock: a `#main-content > .tab-content` rule set the
  bottom padding to 1.5rem and out-ranked the 6.5rem one. Tools now pad by
  `--dock-clear` (dock + gap + safe area, plus Safari's toolbar when shown).
- **Squashed tools** — Focus Timer, Stopwatch and Breathing cards were shrunk
  by flexbox to a sliver above their About card (desktop too); Calendar and
  On Air spilled over theirs on phones. Tool sections now keep their height.

## v0.34: Magic 8 Ball (`/games/magic-8-ball`)

A just-for-fun Magic 8 Ball: type any yes-or-no question, then press Ask, tap
the ball or shake your phone, and a witty answer floats up in the window.

- **Five themes** — Classic (sarcastic), **Cat** (purr-dictions, with ears),
  **Dog** (floppy ears, zero chill), Office (corporate jargon) and **Random**
  (any theme plus its own chaos answers; says which ball answered).
  `?theme=cat` deep-links a theme; the last one is remembered.
- Answers lean yes / no / maybe (45 / 30 / 25, like the toy's optimism) and
  never repeat one of the last eight. "What/why/how" questions usually get a
  "try a yes-or-no question" joke; asking the same thing twice gets a note.
- Shake to ask (asks once for motion permission on iPhone), share the answer
  (native share sheet or clipboard), the last 8 answers kept on the device,
  one-tap question ideas, reduced-motion support. Nothing is sent anywhere.
- **SEO page**: `games/magic-8-ball.html` (plain HTML + `games/games.css`) with
  `WebApplication`, `FAQPage` and `BreadcrumbList` JSON-LD, theme sections,
  how-to, the 20 classic answers, FAQ and a Mattel non-affiliation note. Listed
  on the Group Games hub, in `sitemap.xml` and the service-worker cache.
- **In the app**: a sidebar entry under Group Games, ⌘K search, the More sheet,
  a "New" tile on the dashboard and a mini 8 Ball widget in the dashboard's
  Life tab (hideable from Customize). Answers and widget live in
  `games/magic-8-ball.js`, shared by the page and the dashboard.

## v0.33: ADHD mode (`adhd.js`)

Standard planners fail ADHD brains with wall-of-text lists, red "overdue"
shame and zero help *starting*. v0.33 designs around the five friction points
(starting, time blindness, overwhelm, shame, working memory):

- **🎡 Pick 1 for me** (Today, Tasks, Chores, ⌘K) — hides the list, asks for
  your energy (🔋 Low / ⚡ Medium / 🔥 High), spins and lands on *one* task,
  top-3 priority or chore that fits, then starts a 5-minute starter. Tasks get
  an optional energy tag (tap the 🔋? chip on a task row).
- **⏳ What fits before my next event?** (Today, Calendar) — exact free minutes
  before the next timed event (WebDesks Calendar + your connected `.ics` feed),
  one task that fits (leaves 5 min to switch), and a **transition alarm** 5/10/15
  minutes before, with a chime, notification and a "leave a breadcrumb" note.
  **Connect my calendar** is a plain-English `.ics` guide: what an `.ics` link
  is (a private, read-only window onto your calendar), step-by-step for
  Google / Outlook / Apple, and a paste box. Linked from the agenda widget too.
- **🌱 Fresh start** (Tasks, Chores, Today) — one click sweeps every overdue
  task and chore into the **Someday Vault** (`wd_someday`). Nothing is deleted,
  streaks and points are untouched; bring things back to Today / Inbox or
  "let go". Carried-over dates are amber instead of red.
- **🛟 Trial rescue** (Bills) — free trials ("charges on") and "return by"
  dates (`wd_rescues`). From 48 hours before, an urgent countdown pins to the
  top of the Dashboard with *Cancel page ↗*, *I cancelled ✓* and *Keep it*
  (turns it into a monthly bill). Notifications at 48h / 24h / 3h if allowed.
- **⚡ Just 5 minutes** — next to the 25m/45m/60m timers, on the dashboard
  timer widget and in Focus Town (5 / 25 / 50). When it ends: *"You're rolling!
  Keep going for 20 more minutes, or bank your win now?"* (`wd_micro_wins`).
- **⚡ Tiny steps** on every task, chore and priority — splits "Clean
  apartment" or "File taxes" into 3-minute micro-checkboxes (built-in recipes
  for cleaning, taxes, email, laundry, writing, calls, groceries, study, bills,
  packing, job applications, workouts, cooking… plus a generic fallback).
  Editable; progress shows on the row (⚡ 2/5).
- **One-thing Focus Tunnel** — *▶ Start* on a priority or task hides the
  sidebar and everything else: just the task, a big countdown bar, its tiny
  steps, Scratchpad (or a calculator) side by side and the Sounds player.
- **Day depleting bar + gentle chime** — a 4px bar across the top fills as
  your workday (default 9–5, weekdays) drains; hover for "3h 2m left". Optional
  soft chime every 30 or 60 minutes (`wd_daybar`; click the bar for settings).
- **🧭 Where was I?** — after 3+ minutes away, the Dashboard pins "Last active
  42m ago: you were working on *File taxes* with Scratchpad open → 1-click
  resume", with your last Scratchpad line or transition note (`wdl_where`,
  device only).
- **🧠 Doom pile** — dump thoughts all day: the Today brain-dump box (new
  "Doom pile" option, default), **B** on any page, or Quick capture → Brain
  dump. **Sort my doom pile** is a 2-minute game: one card at a time, **T** →
  Tasks (dates parsed), **C** → Chores, **B** → Bills ($ amounts parsed),
  **P** → a "Sorted from my doom pile" page, **⌫** → delete, **S** → later,
  **U** → undo. An evening nudge appears on the Dashboard (`wd_doom`).

## v0.31: fixes and five more improvements

- **404 on refresh / Public Desk 404** — fixed with the Cloudflare Pages
  functions and rewrites described under Hosting.
- **White bar under the phone dock** — v0.30 pinned the body with `inset: 0`,
  which stops at the *small* viewport; behind Safari's translucent toolbar the
  white page showed. The body now spans the large viewport (`100lvh`), the
  page background matches the theme, and tools pad by the toolbar's height.
- **Five improvements (`polish.js`)**
  1. *New version bar* — one-tap reload when a deploy lands while you're in.
  2. *Offline pill* — tells you when you're offline and that work is saved.
  3. *Daily focus goal* — progress ring, goal line and green "met" days on the
     weekly chart, a celebration when reached (`wd_focus_goal`).
  4. *Jump back in* — your last tools as chips on the Today tab
     (`wd_recent_tools`).
  5. *Share* — "Copy link" on every tool's About card and a downloadable QR
     code for your Public Desk.

## v0.30: dashboard tabs, fixes and five improvements

- **Dashboard tabs (`home.js`)** — the home screen was one long scroll. Now:
  a compact hero, search, and four tabs — **Today** (tasks / get-started,
  calendar agenda, launchers, alarm), **Focus** (timer, this week's focus,
  latest note, quote), **Life** (snippets, money, mood, hydration) and
  **Tools** (Desk presets + toolkit). Each tab is an even two-column grid
  (an odd widget out stretches across), the tab bar sticks while scrolling,
  the last tab is remembered (`wd_home_tab`), **Customize** hides widgets
  (`wd_home_hidden`, synced) and the guest card is a dismissible strip.
- **Public Desk fix** — saving now *upserts* the profile row (accounts made
  before the profiles trigger had no row, so the old update silently saved
  nothing) and checks `get_public_desk()` before saying the link is live;
  sharing defaults to on when you first pick a username. The page function
  reads the username from the path, sends only the `apikey` header, tries
  several config sources, and if it still can't reach the database it serves
  a page that loads the Desk in the browser (`public-desk-render.js` is shared
  by both).
- **iOS Safari header** — the body is pinned (`position: fixed; inset: 0`,
  Tailwind's `h-screen`/100vh removed) and `shell.js` resets any window pan
  left by the keyboard or toolbar, so the header can't get stuck off-screen.
- **Five improvements**
  1. *Faster first load* — PDF-lib, Marked, highlight.js and FFmpeg.wasm
     (hundreds of KB) load the first time a tool needs them (`app.LAZY_LIBS`).
  2. *Quick capture* — press **N** anywhere (or the floating **+** on phones)
     to add a task (smart dates), a Scratchpad note or a snippet.
  3. *This week's focus* — a Focus-tab chart of minutes per day for the last
     7 days (`wd_focus_history`, filled from Focus Town minutes and shutdown
     logs).
  4. *Branded 404 page* (`404.html`) — guesses the tool from the broken URL
     and searches every tool page.
  5. *Accessibility* — skip-to-content link, visible keyboard focus rings,
     `aria-current` on the active tool, keyboard-navigable dashboard tabs and
     a global reduced-motion rule.

## Clean tool URLs (`tool-routes.js`, v0.29)

Every tool has its own indexable URL — `/tools/whiteboard`,
`/tools/alarm-clock`, `/tools/pdf-merger` — and each Dev Toolkit utility has
one too (`/tools/json-formatter`, `/tools/jwt-decoder`, `/tools/qr-code-generator`
…): 38 in all, plus a `/tools/` index.

- `tool-routes.js` is the single table (slug, tab, title, description,
  features, related tools, matching blog post). Keep slugs stable.
- **In the app**, `/tools/<slug>` opens that tool; switching tools
  `pushState`s the clean URL (back/forward work), updates the title, meta
  description and canonical, and adds an "About this tool" card (features,
  guide, related tools) at the bottom of the panel. Old `#hash` links still
  work and are rewritten. Sidebar items and toolkit tiles are real `<a href>`
  links (⌘/Ctrl-click opens a new tab).
- **On the server**, `functions/tools/[[path]].js` serves each
  `/tools/<slug>` as the app with that tool's `<title>`, description,
  canonical, Open Graph/Twitter tags, `WebApplication` + `BreadcrumbList`
  JSON-LD and the About card baked in (`tool-pages.js`), so crawlers get a
  distinct page without running JS. All URLs are in `sitemap.xml`.

## Live tools in blog posts (`embed/mini-tools.js`)

`<div class="wd-mini" data-tool="pomodoro"></div>` plus the script puts a
working mini tool at the top of an article: pomodoro, todo
(`data-target="board"` for Kanban), notepad, worldclock, status (On Air),
breathing, noise, color, stopwatch, calculator, converter, alarm. 15 posts
carry one, and the new **Remote Worker Productivity Guide**
(`/blog/remote-worker-productivity-guide`) has three. **Save to My WebDesk**
writes what the reader made into the app's own keys (tasks, board, notes,
cities, mixes, swatches, alarm, focus minutes), stamps them for Desk sync,
then offers a free account (`/login?mode=signup&next=/tools/<slug>?saved=…`)
or opens the tool; the app confirms with a toast. Self-contained: no
Tailwind or other dependencies.

## Public Desks (`/u/<username>`)

Members can share a read-only page from the account menu (or ⌘K → "Share my
Desk"): pick a username, switch on *Make my Desk public*, copy or share the
link. The page shows Focus Town's level and skyline, focus streak, Pomodoros,
hours focused, badges (`desk-badges.js`: streaks, Pomodoros, hours, town
level, daily gifts, plus the next ones to earn) and the most-played Sounds
preset (counted in `wd_mix_usage`). `growth.js` publishes that summary to
`profiles.public_stats` and refreshes it every few hours; nothing else from
the Desk leaves the account. `functions/u/[username].js` renders the page on the
server (so link previews show the stats) via the `get_public_desk()` RPC,
which only answers for public Desks. Migration:
`20261101120000_public_desks_and_sponsors.sql`.

## Desk Sponsor (`sponsors.json`)

The app no longer runs AdSense or A-ADS (`ads.js data-programmatic="off"` on
`index.html` and `/tools/*`); the dashboard shows one curated sponsor or
affiliate card instead, hidden for signed-in members. Book a sponsor through
hello@webdesks.app / the contact form's *Advertising* topic (`/contact#sponsor`
describes the slot), then add an entry to `sponsors.json` (id, name, tagline,
https url, cta, logo emoji or image, `Sponsor`/`Affiliate` label, category,
Desk presets to target, start/end dates, weight) and deploy. Links get UTM
tags and `rel="sponsored"`; daily views/clicks go to `sponsor_stats` through
`log_sponsor_event()` (no user identifiers). With no live sponsor the card
invites brands to book the slot. Blog and landing pages keep their existing
ad units for guests.

## Ads (`ads.js`)

Every page loads `/ads.js` instead of the AdSense tag. Signed-in members
(a saved `sb-webdesks-auth` session) never load AdSense or A-ADS (their iframe
`src` lives in `data-src`) and every ad slot is hidden; guests get the same
ads as before plus a "Free profile = no ads" nudge on the dashboard slots. If
`account.js` finds the saved session has expired it calls `wdAds.enable()`.

## App shell (`shell.js`)

- **More sheet** (phones): every tool grouped like the sidebar, with colourful
  tiles and quick actions (Add to Home Screen, dark mode, privacy screen).
  Search opens only when you tap it, full-screen, so the keyboard can't cover
  the list.
- **Add to Home Screen**: uses the browser's install prompt where there is one
  (Android/desktop Chrome and Edge) and step-by-step instructions on
  iPhone/iPad, from the More sheet, a banner on a return visit, or ⌘K →
  "Install". The manifest has real icons (`icon-*.png`, maskable, Apple touch
  icon), screenshots and shortcuts.
- **Phone header** respects the iPhone safe area (it used to be a fixed 64 px,
  so the notch padding cut it in half) and shows the tool's name once its title
  scrolls away.
- **Offline**: registers `sw.js`, which is network-first for the site's own
  files (a deploy is live on the next load) and falls back to the cache when
  offline.
- The status bar colour follows light/dark mode.

## Focus Town (`town.js`)

A cozy isometric town that grows while WebDesks is open. Coins come in every
minute (4× while a focus session runs, plus bonuses for finished Pomodoros,
tasks and chores); spend them on houses, farms, bakeries, a windmill, a
fountain, a town hall and more. Villagers move in when there's housing and
food, wander the streets, and can be tapped for a treat. The town keeps
growing at a quarter speed while you're away (up to 12 h), there's a daily
gift with a streak, a sequence of quests, day/night lighting from your clock,
and six levels from Campsite to Capital that expand the island. Terrain is
shaped with [simplex-noise](https://github.com/jwagner/simplex-noise.js); the
town is saved under `wd_town` and syncs with your Desk.

## Sounds (`sound.js`)

The old Lo-Fi button streamed a third-party station that inserted ads (and
paid us nothing). It's replaced by two ad-free sources:

- **WebDesks Lo-fi** — four stations (Lo-fi Beats, Jazzy Café, Night Chill,
  Deep Focus) composed live by [Tone.js](https://github.com/Tonejs/Tone.js):
  jazz chord progressions with voice-leading, Rhodes-style keys, swung drums,
  walking or lo-fi bass, a repeating melody motif, tape wobble, vinyl crackle
  and a low-pass "dusty" filter. Every track gets a new key, tempo and name and
  it works offline once cached.
- **Radio** — five listener-supported [SomaFM](https://somafm.com) channels
  (Fluid, Groove Salad, Lush, Drone Zone, Deep Space One) played with
  [howler.js](https://github.com/goldfire/howler.js), with host failover and
  now-playing titles.

The **ambience mixer** synthesises 14 sounds procedurally (rain with
droplets, rolling thunder, individual ocean waves, wind gusts, a bubbling
creek, a crackling fireplace, café chatter with cup clinks, bird calls,
crickets, a fan, vinyl, white/pink/brown noise). Beds are rendered offline as
seamless stereo loops and one-shot events are scheduled at random, so it
never audibly repeats. There are eight presets, saved mixes (`wd_mixes`), a
sleep timer that fades out over the last minute, and Media Session controls
(lock screen, media keys).

## Everyday helpers (`extras.js`)

- **Smart quick add** — type "pay rent next friday 5pm" in Tasks, the
  dashboard, Today's brain dump or the ⌘K palette and it becomes a task dated
  Fri 5:00 PM titled "Pay rent". A live hint shows what was understood.
- **Search everything** — ⌘K finds tasks, events, pages (including their
  text), chores and bills as well as tools, typo-tolerant, and can add what
  you typed as a task.
- **Touch drag & drop** — reorder tasks and move board cards with a finger
  (HTML5 drag events never fire on phones).
- **Reminders** — timed tasks and events (at the time or up to an hour
  before), all-day events, bills due today/tomorrow and chore time. System
  notifications when allowed, otherwise an in-app alert with a chime. They run
  while WebDesks is open; on iPhone, system notifications need WebDesks added
  to the Home Screen.
- **Undo** — deleting a task, event, bill, chore, page or board card shows an
  Undo button for a few seconds.

## Accounts & Desk sync

Signing in is optional. Guests keep everything in `localStorage` exactly as
before; an account keeps a copy of that **Desk** in Supabase so it follows you
to any browser.

| File | Role |
| --- | --- |
| `login.html` (`/login`) | Sign in, create account (13+ consent), email magic link, forgot / set new password, Google sign-in, email-link callbacks (PKCE) |
| `account.js` | Header account button and menu (profile, sync status, download my data, change password, sign out, delete account) and the sync engine |
| `supabase-config.js` | Public project URL + anon key. Empty = accounts hidden, site runs guest-only |
| `supabase/migrations/` | `profiles` + `desks` tables, row-level security, sign-up trigger, `delete_my_account()` |

**How sync works.** `account.js` timestamps every write to a `wd_*` /
`webdesks_*` key. A sync reads the user's single `desks` row, keeps the newest
value of each key from either side, and writes back using an optimistic
`version` check (retrying if another device saved in between). Changes are
pushed 2 s after you stop editing, when the tab is hidden, and pulled on focus
and every 5 minutes. When newer data arrives the page reloads to pick it up,
or shows a "Load it" bar if you're mid-typing. On first sign-in in a browser
that already has guest data you choose: combine (cloud wins per tool), use the
cloud Desk, or overwrite the cloud with this browser. Signing out saves, then
clears this browser's copy.

### One-time Supabase setup

1. **Database.** Run each file in `supabase/migrations/` in order
   (`…_profiles_and_desks.sql`, then `…_survey_says.sql`, then
   `…_daily_logs.sql`, then `…_public_desks_and_sponsors.sql`, and the
   later ones by date, ending with `…_studio.sql`).
   The Supabase GitHub integration applies it on merge to `main` when
   "Deploy to production" is on; otherwise paste it into **SQL Editor → New
   query → Run** (it's safe to run twice).
2. **Auth URLs** (Authentication → URL Configuration): Site URL
   `https://webdesks.app`; Redirect URLs `https://webdesks.app/**` (add
   `https://*.<your-project>.pages.dev/**` to test Cloudflare preview deploys).
3. **Email.** Supabase's built-in mailer only delivers to your own team's
   addresses, so until you add an email provider:
   - In Authentication → Sign In / Providers → Email, turn **Confirm email
     off** and set the minimum password length to 8. New accounts are signed
     in straight away.
   - Leave `emailEnabled: false` in `supabase-config.js`. The login page then
     hides email sign-in links and "Forgot password" (it points people to
     support instead). Changing a password from the account menu still works.

   Later, add custom SMTP (Authentication → Emails → SMTP; Resend's free tier
   or a Gmail app password both work), turn Confirm email back on, and set
   `emailEnabled: true`.
4. **Google sign-in (optional, needs no email).** Create an OAuth client in
   Google Cloud with redirect URI
   `https://<project-ref>.supabase.co/auth/v1/callback`, paste its ID and
   secret into Authentication → Providers → Google, and add `'google'` to
   `providers` in `supabase-config.js`.
5. **Keys.** Put the Project URL and the **anon / publishable** key (Project
   Settings → API; never the `service_role` / secret key) into
   `supabase-config.js` and merge to `main` (Cloudflare Pages deploys it as-is).

## Design & performance

v0.31 fixed clean URLs on Cloudflare Pages, fixed the
white bar under the phone dock and added five polish features (see above).

v0.30 reorganised the dashboard into tabs and fixed Public Desks and the
iOS Safari header (see above).

v0.29 added clean `/tools/<slug>` URLs, live tools in blog posts, Public
Desks and the Desk Sponsor card (see above).

v0.28 added the dashboard upgrades in `desks.js` and ad-free browsing for
signed-in members (see above).

v0.27 fixed the iPhone header, rebuilt the phone More sheet, added Add to Home
Screen and offline support, and started the Group Games section (see above).

v0.26 rebuilt Focus Town as a growing isometric town and replaced the ad-supported
Lo-Fi stream and the old mixer with the ad-free Sounds tab (see above).

v0.25 redesigned the home screen: a gradient hero with your greeting, today's
focus, counts of events, tasks, chores and bills due and a check-in button; a
"toolkit" grid of the main tools; and an "At a glance" bento of widgets. On
phones the header is compact, the toolkit is a two-column launcher and the
bottom bar floats with a highlighted active tab. Guests see a short "sync on
every device" sign-up card.


v0.24 replaced the frosted-glass look with solid "paper" cards, a static
background and roomier spacing (`<style id="wd-design">` in `index.html`). It
also fixed iOS Safari's "A problem repeatedly occurred" crash loop: every tab
used to stay painted as an invisible full-screen layer full of
`backdrop-filter` blurs over an animated background, roughly 790 MB of layer
memory on a 3× iPhone. Now only the active tab is painted (`visibility:
hidden` on the rest), there's no blur on touch devices, the background is
static and Focus Town only animates while it's on screen (about 57 MB).

The sidebar groups (Life Planner, Workspace, Focus, Tools) collapse on desktop;
Focus and Tools start collapsed and open automatically when you jump to one of
their tools.

## Architecture

Everything lives in `index.html`:

- A single `app` object holds state and behaviour. Tools are `.tab-content`
  panels switched by `app.switchTab(id)`.
- `app.searchItems` is the tool registry that drives the sidebar search, the
  command palette, the pinned quick actions and the mobile More drawer.
  Adding a tool means: a nav button, a `.tab-content` panel, a registry entry,
  and entries in `tabOrder` / `tabIcons` / `tabLabels` / the title map.
- `app._loadScript(url)` lazily fetches heavy libraries (qrcode, tesseract.js,
  FullCalendar, Editor.js, canvas-confetti)
  on first use and memoises the promise, so the initial page load stays light.
- `sw.js` caches the shell plus the CDN bundles, so the suite keeps working
  offline after the first visit.
- Tools are deep-linkable at clean URLs: `https://webdesks.app/tools/dev-toolkit`
  opens that tool directly (see `tool-routes.js`), which is also what the PWA
  manifest shortcuts use. Old `/#tab` links are rewritten.

Open `index.html` directly, or serve the folder (`npx http-server`) if you want
the service worker to register.

## Prior art

The tool catalogue and interaction patterns here are informed by these
open-source projects. Apart from the Studio libraries marked "vendored", none of their code is copied in — the implementations in
this repo are written against the browser platform directly — but the shape of
the features is theirs, and they are worth your stars:

| Project | Stars | What we took from it |
| --- | --- | --- |
| [wanasit/chrono](https://github.com/wanasit/chrono) | ~5k | Powers smart quick add (natural-language dates); loaded on first use |
| [krisk/Fuse](https://github.com/krisk/Fuse) | ~21k | Powers "search everything" in the ⌘K palette |
| [SortableJS/Sortable](https://github.com/SortableJS/Sortable) | ~31k | Touch-friendly drag & drop for Tasks and the Project Board |
| [fullcalendar/fullcalendar](https://github.com/fullcalendar/fullcalendar) | ~21k | Powers the Calendar's month/week/day/agenda views; loaded lazily |
| [fabricjs/fabric.js](https://github.com/fabricjs/fabric.js) | ~29k | Powers the Studio design editor (vendored in `studio/vendor/`) |
| [mozilla/pdf.js](https://github.com/mozilla/pdf.js) | ~49k | Reads PDFs for Studio's PDF editor (vendored) |
| [Hopding/pdf-lib](https://github.com/Hopding/pdf-lib) | ~7k | Writes your additions onto original PDFs in Studio (vendored) |
| [parallax/jsPDF](https://github.com/parallax/jsPDF) | ~29k | Studio's PDF downloads (vendored) |
| [codex-team/editor.js](https://github.com/codex-team/editor.js) | ~32k | Powers Pages, the Notion-style block editor, plus its official header/list/checklist/quote/table/marker plugins |
| [catdad/canvas-confetti](https://github.com/catdad/canvas-confetti) | ~13k | The celebration when you finish a chore, task or bill |
| [super-productivity/super-productivity](https://github.com/super-productivity/super-productivity) | ~23k | The daily planning ritual and time-boxing behind Today and chore time blocks |
| [iSoron/uhabits](https://github.com/iSoron/uhabits) | ~10k | Frequency-based repeats and streaks for Chores |
| [Demizo/Daily_You](https://github.com/Demizo/Daily_You) | ~1.4k | Mood journaling and the year-in-pixels view |
| [Illyism/sidejot](https://github.com/Illyism/sidejot) | ~0.1k | ADHD-first task flow: one thing at a time, timer-led starts |
| [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw) | ~133k | Whiteboard interaction model |
| [Stirling-Tools/Stirling-PDF](https://github.com/Stirling-Tools/Stirling-PDF) | ~93k | Local-first PDF tooling; the merge/reorder flow |
| [CorentinTh/it-tools](https://github.com/CorentinTh/it-tools) | ~41k | The Dev Toolkit catalogue and its one-input/one-output UX |
| [naptha/tesseract.js](https://github.com/naptha/tesseract.js) | ~39k | Powers Image to Text; loaded lazily from a CDN |
| [gchq/CyberChef](https://github.com/gchq/CyberChef) | ~36k | Encoder/decoder and hashing recipes, all run client-side |
| [GoogleChromeLabs/squoosh](https://github.com/GoogleChromeLabs/squoosh) | ~26k | In-browser image compression, no upload |
| [ffmpegwasm/ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | ~15k | Powers the Media Converter |
| [soldair/node-qrcode](https://github.com/soldair/node-qrcode) | ~8k | Powers the QR code generator |
| [Hopding/pdf-lib](https://github.com/Hopding/pdf-lib) | ~8k | Powers the PDF Merger |
| [Tonejs/Tone.js](https://github.com/Tonejs/Tone.js) | ~14k | Powers the generative WebDesks Lo-fi stations; loaded on first play |
| [goldfire/howler.js](https://github.com/goldfire/howler.js) | ~24k | Plays the SomaFM radio streams; loaded on first play |
| [jwagner/simplex-noise.js](https://github.com/jwagner/simplex-noise.js) | ~1.7k | Shapes Focus Town's island terrain |

The command palette itself follows the launcher pattern popularised by VS Code
and adopted by it-tools: substring matches rank first, then subsequence matches
with a penalty proportional to how scattered the letters are.

## Privacy

No analytics beyond AdSense (never loaded for signed-in members) and no file ever leaves the device. For guests,
planner data (tasks, events, chores, bills, pages, moods) stays in
`localStorage` too. Signed-in users' Desks are stored in Supabase behind
row-level security; see `privacy.html` §2.5 for exactly what is stored and the
in-app download and delete controls. The only other network calls are CDN assets, the weather and quote APIs on the dashboard,
and the one-time OCR language pack download.
