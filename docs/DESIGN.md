# Sun & Soil Planner: Technical Design Document

Last updated: 2026-12-05 · matches commit 33dff7e plus checkpoint 18 (multiple beds)

Also: [Code walkthrough](WALKTHROUGH.md) · [Deployment runbook](DEPLOY.md)

## Overview

Sun & Soil Planner turns a ZIP code, a bed size and a crop list into a placed bed layout and a dated planting calendar. Every answer comes from cited extension guides and plain math, not a trained model.

**Goals**

- Beginner gardeners in the US get a layout (tall crops north, good neighbours side by side) and dates counted from their own average last frost.
- Anyone can use it as a guest; signing in saves gardens, seeds and a care log across devices.
- Installable on a phone (PWA), free to host, and every fact traceable to a source in `data/` and the README.

**Audience**

- Primary: friends and beginner gardeners in US zones, starting from Kansas (zone 6b).
- Secondary: hiring reviewers reading the repo for architecture, testing and trade-offs.

**Non-goals**

- Machine-learned advice, weather forecasts or a paid API.
- Metric units or places outside the US.
- Shade objects and per-spot sun hours on screen (the sun math exists in the domain package but the screens were dropped as too complex for beginners).
- Separate gardens per account: one garden holds up to 12 beds.

## Architecture

The app is a single-page SvelteKit app served as static files, a Fastify API, and one PostgreSQL database. Pages load from Render's CDN even while the free API server sleeps; the first data call after a quiet spell waits about 30 seconds while it wakes.

```mermaid
flowchart LR
  GH["GitHub<br/>Tests on every pull request<br/>Daily reminders schedule"]
  BR["Your browser (PWA)<br/>SvelteKit 3 app, Svelte 5<br/>Guest garden in localStorage<br/>Service worker for offline"]
  ST["Render static site<br/>CDN, never sleeps<br/>Serves pages and assets<br/>Rewrites /api/* to the API"]
  API["Render web service<br/>Fastify 5 API on Node 22<br/>Better Auth, push, mail<br/>Free tier sleeps when idle"]
  DB[("Neon PostgreSQL<br/>Climate tables, accounts,<br/>gardens, seeds, log, push")]
  MP["Brevo SMTP, Web Push<br/>Password reset emails<br/>Reminders to devices"]
  BR -- pages --> ST
  ST -- "/api/*" --> API
  GH -- deploys main --> ST
  GH -- daily send-due call --> API
  API -- SQL --> DB
  API -- "email, push" --> MP
  MP -- reminder --> BR
```

The static site rewrites `/api/*` to the API, so the browser sees one origin and the sign-in cookie stays first-party. The same pure rules package runs in the browser and in the API.

| Layer | Folder | What lives there |
| --- | --- | --- |
| Rules | `packages/domain` | Pure TypeScript: spacing, layout, companions, dates, climate lookups, validation. No I/O. |
| Web app | `apps/web` | SvelteKit 3 / Svelte 5 runes, adapter-static, `ssr = false`, service worker, setup steps and plan page. |
| API | `apps/api` | Fastify 5 routes, Better Auth, Drizzle ORM, climate loader, Web Push, SMTP mail, production file server (`web.ts`). |
| Cited data | `data/` | `crops.json`, `companions.json`, `companion-plants.json`, `planting-times.json`, each with sources. |
| Database | `apps/api/drizzle` | Five SQL migrations (climate, auth and gardens, seeds, care log, push). |
| Hosting | `render.yaml` | One static site and one web service on Render, database on Neon. |
| CI | `.github/workflows` | `ci.yml` (verify + build on every PR) and `reminders.yml` (daily push trigger). |

## Content model and data

One saved garden object (`GardenSetup`) is the source of truth for a user's answers; four cited JSON files are the source of truth for gardening facts. The same `cleanGardenSetup` check runs in the browser and in the API, so a hand-edited or old copy can never break either side.

**Saved garden (`packages/domain/src/garden.ts`)**

| Field | Type | Rule | Used for |
| --- | --- | --- | --- |
| `zip` | string | 5 digits | Climate lookup |
| `climate` | ClimateResult | kept only when its `zip` matches | Zone, nearest NOAA station, frost dates |
| `beds` | SavedBed[] | up to 12; id `bed-N`; name 1 to 30 characters | Several beds in one garden |
| `activeBedId` | string | must name a bed, else the first | Which bed the setup screens edit |
| `bed` | BedSetup | sides 1 ft to 100 ft, length ≥ width, `east-west` or `north-south`, optional compass heading 0 to 359 | Mirror of the picked bed |
| `plantings` | SavedPlanting[] | quantity 1 to 500, `trellised` boolean, at most 200 | Mirror of the picked bed |
| `helpers` | SavedHelper[] | quantity 1 to 100, own spacing 1 to 60 in | Herbs and flowers in the picked bed |
| `customCrops` | CustomCrop[] | id `custom-…`, name ≤ 40, spacing 1 to 120 in | Crops with the user's own numbers, shared by all beds |

Guests keep this object in `localStorage` (`sun-and-soil:setup:v1`); signed-in users also keep it in the `gardens` table as JSON. A copy saved before beds existed opens as "Bed 1".

**Cited data (`data/`)**

| File | Rows | Main source |
| --- | --- | --- |
| `crops.json` | 43 crops | K-State MF315 spacing, CSU block spacing, heights and trellis notes |
| `companions.json` | 26 pairs | Extension guides, each labelled research or guidance |
| `companion-plants.json` | 12 herbs and flowers, 27 effects | Extension guides; spacing only where a source gives it |
| `planting-times.json` | 31 crops | UNH "When to Plant" weeks from last frost; USU hardening off; WSU thinning |

**Database tables (`apps/api/src/db/schema.ts`)**

| Table | Holds |
| --- | --- |
| `zip_zones`, `zip_locations`, `freeze_stations` | USDA 2023 zones by ZIP, Census ZIP centres, NOAA 1991-2020 freeze normals (loaded once by `npm run db:load-climate`) |
| `users`, `sessions`, `accounts`, `verifications` | Better Auth email and password sign-in |
| `gardens` | One garden per account, the `GardenSetup` JSON |
| `user_seeds` | My seeds list |
| `care_log` | Watering, feeding, harvest and planting entries |
| `push_subscriptions` | Browsers that turned on reminders |

## Domain logic

Every gardening decision is a pure function in `packages/domain/src` (about 2,450 lines, no I/O), so the browser and the API give the same answer and tests can pin each rule.

| Module | Decides | Key rule |
| --- | --- | --- |
| `crops.ts` | Which crop records are valid | Spacing ranges, height class and trellis data must parse; bad rows are refused at load |
| `capacity.ts` | Whether the crops fit the bed | Area per plant = in-row spacing squared (block planting), or the trellis spacing when trellised; `checkCapacity` reports used vs bed area and the closest-spacing fallback |
| `picker.ts` | Crop search, names, quantity steps, the smallest fix | `smallestFix` suggests the fewest plants to remove so the bed fits |
| `layout.ts`, `placement.ts` | Where each crop goes | Tall and trellised crops on the north side; companion pairs side by side, "avoid" pairs at opposite ends; helpers beside the crop they help |
| `companions.ts`, `companion-plants.ts` | Good and bad neighbours, helpful herbs and flowers | Only cited pairs; each effect labelled research, guidance or no effect |
| `tips.ts` | Support and underplanting tips | Trellis or sling notes only where a source says so |
| `bed.ts` | Bed size and direction | Sides 1 to 100 ft, feet-and-inches parsing, compass heading to east-west or north-south |
| `climate.ts` | Zone and frost dates for a ZIP | Nearest NOAA station by great-circle distance; USDA 2023 zone by ZIP |
| `calendar.ts` | Dated jobs from the last frost | Start indoors, harden off (7 to 10 days), plant out, sow, thin (3 to 5 weeks after sowing); `.ics` export |
| `month-view.ts` | The Calendar tab grid | Sunday-first weeks; each job a bar across its days, stacked in lanes |
| `reminders.ts` | The phone reminder for today | Only jobs whose window opens today, across every bed, one job per crop |
| `garden.ts`, `beds.ts` | Saved garden shape and bed operations | Validate everything; add, pick, rename, remove beds; bed answers go to the picked bed |
| `seeds.ts`, `care-log.ts`, `csv.ts` | Seed list, care log, CSV import | Field limits, harvest totals, CSV round-trip |
| `sun.ts` | Sun position and sun hours | NOAA solar formulas (kept and tested; its screens were dropped) |

## UI composition

Setup is three short steps and a plan page, each one main action; the plan page has two tabs. Step pills (`StepNav.svelte`) sit above every step and link back with answers kept; phones show a back link and "Step N of 4".

| Route | Screen | Main components |
| --- | --- | --- |
| `/` | 1 Where: ZIP or "use my location", zone and frost date | `SetupFrame`, `StepNav` |
| `/bed` | 2 Bed: size (4 × 8, 4 × 4, 3 × 6 or own) and long-side direction; square beds skip direction | `BedPreview`, phone compass (`lib/compass.ts`) |
| `/grow` | 3 Crops: search, quantity, trellis, own crops, live fit check | `CropIcon`, `FitMeter` |
| `/plan` | 4 Your plan: "Preparing your plan", then tabs | `BedPicker`, `BedPlan`, `FitMeter`, `MonthCalendar`, `Countdown`, `PreparingPlan` |
| `/seeds` | My seeds: have or want, CSV import and export | |
| `/log` | Care log with "Done" from This week | |
| `/account`, `/reset-password` | Sign in, sign up, forgot password | `PasswordInput` |
| `/sources` | Every reference behind the facts | |

**Plan page, top to bottom**

1. Step pills, title, the bed's name and size.
2. "Your beds" chips with "+ Add a bed", rename and remove (Bed layout tab only); the Calendar tab instead says which beds its dates cover.
3. Tabs "Bed layout" and "Calendar" (`role=tablist`, arrow keys, kept in `?tab=calendar`).
4. Bed layout: the drawing, fit meter and Change crops / Change bed on the left (sticky on computers); neighbours, herbs and flowers with "Add to bed", the plan in words, how it works and Sources on the right.
5. Calendar: the month grid on the left; When to plant (This week with Done, Coming up, notes, tips) on the right; "Add dates to my calendar" in the header on computers, pinned to the bottom on phones.

## Theming and design tokens

One palette, "Sage & Soil", in two themes that follow the phone or computer setting (Day and Evening). All tokens live in `apps/web/src/lib/theme.css`; components use tokens only.

| Token | Day | Evening | Used for |
| --- | --- | --- | --- |
| `--bg` | `#f7f5ef` | `#151a16` | Page, seed-paper flecks on top |
| `--surface` | `#ffffff` | `#1f2621` | Cards, inputs, bed cells |
| `--text` | `#1f2a22` | `#e8ece6` | Body text |
| `--muted` | `#4f5a4d` | `#aab4a7` | Secondary text |
| `--line` | `#d6d9cf` | `#343e37` | Borders, dividers |
| `--accent` | `#3d6b47` | `#8cc59a` | Buttons, selected tabs and chips |
| `--accent-2` | `#9a5b2e` | `#e0a274` | Trellis line, notes |
| `--soil` | `#6e4b32` | `#4a3527` | The bed's soil |
| `--danger` | `#9b2c2c` | `#f2a0a0` | Warnings, Remove |

- **Type:** Source Serif 4 for headings, Source Sans 3 for body, self-hosted through `@fontsource-variable` (SIL Open Font License). This pairing is fixed for every portfolio project.
- **Size and space:** `--tap: 48px` touch targets, `--radius: 10px`, `--page-max: 1120px`, `--gutter` 20 px on phones and 40 px from 900 px wide.
- **Calendar colours:** eight crop colours in `MonthCalendar.svelte`, each dark enough for white text; hardening off is drawn lighter with an outline.

## Backend services

The API is small: reference data, climate lookups, and per-user records behind sign-in. Each service has a fallback so the app still works when it is missing.

| Module | What it does | Fallback |
| --- | --- | --- |
| `routes/reference.ts` | `GET /api/crops`, `/companions`, `/companion-plants`, `/planting-times` from the cited JSON files | None needed (files ship with the server) |
| `routes/climate.ts`, `climate-store.ts` | `GET /api/climate?zip=` or `?lat=&lon=`: zone, nearest station, frost dates, distance | 503 until the climate tables are loaded; the store retries the database |
| `routes/bed-check.ts` | `POST /api/beds/check`: capacity, layout, companion warnings, tips | The web app runs the same rules locally |
| `auth.ts` | Better Auth email and password at `/api/auth/*`; 5 sign-in tries a minute | Sign-in hidden (`/api/account/features`) when no database or secret |
| `routes/gardens.ts` | `GET` and `PUT /api/gardens/mine`: the saved garden, checked by `cleanGardenSetup`, up to 256 KB | Guests keep the garden in the browser; newer copy wins at sign-in |
| `routes/seeds.ts`, `routes/care-log.ts` | CRUD and bulk import for My seeds and the care log, scoped to the user (404 for anyone else's) | Guests keep both in the browser |
| `routes/push.ts` | Subscribe, unsubscribe, test, and `POST /api/push/send-due` (needs `CRON_SECRET`) | 503 when VAPID keys are not set |
| `mail.ts` | Password reset email over any SMTP provider (Brevo free plan planned) | "Forgot password?" hidden when SMTP is not set |
| `web.ts` | Serves the built app with an `index.html` fallback; redirects page visits on the API host to the static site | Pages also come from the static site |
| `climate-load/` | One-time loader for USDA, Census and NOAA files into PostgreSQL, in one transaction after a row-count check | A failed download leaves the old tables in place |

## Accessibility and performance

The target is WCAG 2.2 AA for a beginner on a phone outdoors: readable contrast, big tap targets, and pages that open instantly.

- **Contrast:** every text colour passes 4.5:1 on its background in both themes (stated in `theme.css`); calendar bar colours were picked for white text at 4.5:1 or better.
- **Touch:** 48 px minimum targets (`--tap`); step pills, chips, tabs and quantity buttons all meet it.
- **Keyboard and screen readers:** tabs use `role=tablist` with arrow, Home and End keys; chips use `aria-pressed`; the current step has `aria-current="step"`; the bed drawing has a text twin ("Your plan in words"); the month grid is `aria-hidden` and repeated as the "This month" list.
- **Motion:** the "Preparing your plan" sprout respects `prefers-reduced-motion`.
- **Widths:** separate phone and computer layouts; two columns from 900 px, one column below; no horizontal scroll at 390 px.
- **Speed:** pages are static files on a CDN with immutable hashed assets; the service worker caches pages for offline use; the only slow moment is the first API call after the free server sleeps, shown by the app's own "waking up" note.

Open question: no automated accessibility audit (axe or Lighthouse) runs in CI yet.

## Testing strategy

295 automated tests run on every pull request: 217 for the rules and 78 for the API, plus type checks on all three packages. Rules are tested hardest because every answer on screen comes from them.

| Layer | Tool | What is covered | Tests |
| --- | --- | --- | --- |
| Rules | Vitest | Spacing, capacity, layout, companions, climate parsing and lookup, dates, month grid, reminders, beds, seeds, care log, CSV, sun math; golden values from the cited guides and NREL SPA fixtures | 217 |
| API | Vitest + Fastify `inject()` + PGlite | Routes, validation, sign-in and saved gardens, password reset, push, climate loader (real migrations in memory, no Docker) | 78 |
| Types | `tsc`, `svelte-check` | API, domain and every Svelte component | 0 errors |
| Browser | Playwright scripts, run by hand per checkpoint | Phone (390 px) and computer (1280 px) walk-throughs of the changed screens, console errors | Not in CI |

**Rules are written test-first.** A new rule starts as a failing test with a value taken from its source (for example MF315's spacing for a crop, or UNH's weeks before frost); the function is written until it passes; then the data file gains the cited row. Bugs get a test that reproduces them before the fix.

**Commands**

```bash
npm run verify   # type checks + all tests
npm test -w packages/domain
npm test -w apps/api
npm run build    # static web build
```

## Build, CI and deployment

A merge to `main` deploys both Render services; nothing is deployed by hand. The full runbook is [`docs/DEPLOY.md`](DEPLOY.md).

1. **Branch and pull request:** one branch per checkpoint (`cpN-name`), squash-merged.
2. **CI (`ci.yml`):** `npm ci`, `npm run verify`, `npm run build` on Node 22 for every pull request and push to `main`.
3. **Static site `sun-and-soil`:** Render builds the web app with adapter-static (`index.html` fallback), serves it from its CDN, rewrites `/api/*` to the API, then `/*` to `/index.html`, and adds security headers plus `X-Sun-And-Soil: 1`.
4. **Web service `sun-and-soil-planner`:** `npm start` runs Fastify with `tsx`; `MIGRATE_ON_START=true` applies Drizzle migrations at boot.
5. **Database:** Neon PostgreSQL (free tier); climate tables loaded once with `npm run db:load-climate`.
6. **Reminders (`reminders.yml`):** a daily GitHub schedule (13:00 UTC) calls `POST /api/push/send-due` with `CRON_SECRET`.

**Environment**

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API | Neon connection string |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | API | Sign-in; the URL is the static site's address |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET` | API (+ GitHub secret) | Web Push and the daily trigger |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | API | Password reset email |
| `APP_URL` | GitHub variable | Where the daily trigger calls |

**Known pitfalls**

- The free API sleeps; opening the API's own address shows Render's waking screen before it can redirect, so share only the static site's link.
- `package-lock.json` must be committed whenever dependencies change, or `npm ci` fails in CI.
- `.github/workflows` files are added by hand (the remote tools cannot write there).

## Decisions, risks and future work

The main trade-off throughout: cited rules and free hosting over cleverness and scale. The README's "Why it is built this way" table holds every decision; these are the ones that shape the system.

| Decision | Chosen | Rejected | Why |
| --- | --- | --- | --- |
| How answers are made | Rules and cited data | A trained model | Every answer traces to a formula or an extension guide and can be tested |
| Code sharing | `packages/domain` used by web and API | Rules inside API routes | The browser runs the same rules offline and for guests |
| App type | Installable PWA (SvelteKit) | React Native | One codebase, free, no store fees or reviews |
| Hosting pages | Render static site with an `/api/*` rewrite | Pages from the API server | Pages never wait for the sleeping free server; one origin keeps cookies simple |
| Database | PostgreSQL (Docker locally, Neon live), Drizzle | SQLite, Prisma | Same database everywhere; typed queries close to SQL; plain SQL migrations |
| Climate data | USDA, Census and NOAA files loaded into PostgreSQL once | A weather API per lookup | 30-year normals change rarely; no keys, limits or network per lookup |
| Sign-in | Optional, guest first (Better Auth) | Required accounts | Anyone can try it with no account |
| Several beds | Beds inside the one saved garden, picked bed mirrored at the top level | A table row per bed | Setup screens and old saves keep working; no migration |
| Calendar | One month grid for all beds, button only on the Calendar tab | A long list with the button under it | Windows read at a glance; the button no longer falls off screen |
| Reminders | Daily GitHub schedule + Web Push | A paid cron service | Free, and the call also wakes the server |

**Risks**

- Free tiers: the API sleeps (about 30 seconds to wake) and Neon or Render limits could pause the app until the next month; the worst case is a pause, never a bill.
- Data coverage: 31 of 43 crops have cited planting times; the rest say so instead of guessing.
- Companion planting has few studies; the app labels each claim research or traditional advice.
- Reminders need a signed-in, installed app on iPhone, and the daily call depends on GitHub's schedule, which can run late.

**Future work**

- Automated accessibility checks (axe) and Playwright smoke tests in CI.
- A live sign-in check through the static site's rewrite, and README screenshots.
- Fall planting dates from the first fall frost, and more cited crops.
- Separate gardens per account if anyone needs them (the `gardens` table already allows it).
