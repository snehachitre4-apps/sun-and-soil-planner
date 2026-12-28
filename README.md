# Sun & Soil Planner

Plan a vegetable bed from your gardening zone, frost dates, sun and the seeds you have on hand. Every answer comes from tested rules and cited extension data, not a trained model.

[Read the design doc](docs/DESIGN.md) · [Code walkthrough](docs/WALKTHROUGH.md)

Complete and deployed. The live app is at https://sun-and-soil.onrender.com. Source, tests and design notes are below.

## Screenshots

An example garden in Manhattan, KS (ZIP 66502), in late April.

**Bed layout:** tall crops and the trellis on the north side, with helpful herbs and flowers beside the crops they help.

![Bed layout tab: a 4 × 8 ft bed drawn with trellised tomatoes, marigolds and basil on the north side, peppers in the middle, and lettuce, carrots and onions on the south side, next to lists of neighbours and helpful herbs](docs/screenshots/bed-layout.png)

**Calendar:** the days each job can be done, counted from the average last frost.

![Calendar tab: April 2027 with coloured bars for hardening off and planting out tomatoes and peppers, next to This week and Coming up lists](docs/screenshots/calendar.png)

**On a phone:**

<img src="docs/screenshots/bed-layout-phone.png" alt="The bed layout on a phone, with the bed picker above the drawing" width="300">

## Stack

- **Web:** SvelteKit (Svelte 5, TypeScript)
- **API:** Fastify (Node.js, TypeScript)
- **Database:** PostgreSQL 18 + Drizzle ORM, run locally with Docker Compose, Neon when deployed
- **Tests:** Vitest

## Run it locally

Needs Node.js 22.17 or newer, and [Docker Desktop](https://www.docker.com/products/docker-desktop/) for the database.

```bash
npm install
cp .env.example .env    # Windows Command Prompt: copy .env.example .env
npm run db:up           # starts PostgreSQL in Docker and waits until it is ready
npm run db:migrate      # creates the tables
npm run db:load-climate # one time: downloads the zone, ZIP and frost files and loads them (about a minute)
npm run dev             # API on http://127.0.0.1:3001, web on http://localhost:5173
```

The API also runs without a database: crops and bed checks work, `/api/health` reports the
database as `not-configured`, and `/api/climate` answers 503 until the climate data is loaded.

Other commands:

```bash
npm run verify          # type checks, then all tests (run before each commit)
npm test                # unit and route tests
npm run check           # type checks for every workspace
npm run db:down         # stops the database; your data stays in the Docker volume
npm run db:load-climate -- --refresh   # download the climate files again (new editions come about once a decade)
npm run build           # builds the web app for production
npm start               # the API plus the built web app, on API_PORT (or PORT)
```

## Production

The web app is built into a plain folder of files (SvelteKit's static adapter, `apps/web/build`) and served by a
free Render static site, which never sleeps. That site forwards `/api/*` to the Fastify server, so the browser
sees one address and the sign-in cookie needs no CORS setup. The database is Neon's free Postgres.

- `render.yaml` describes both services. The server runs `npm start` and is checked at `/api/health`; with
  `MIGRATE_ON_START=true` it applies migrations as it starts. Visits to the server's own address are sent on to
  the static site. `npm start` also serves the built pages itself, for running everything locally.
- Every response gets safe browser headers (no sniffing, no framing, HSTS on HTTPS), and the page carries a
  Content-Security-Policy from SvelteKit that allows only this site's own scripts.
- Sign-in and sign-up allow 5 tries a minute per address (Better Auth's rate limit); password-reset emails 3.
- The app is installable on phones (web manifest and icons). A service worker keeps app files, pages and the
  cited reference data, so the plan opens offline; gardens, seeds, the log and sign-in are never cached.
- The free server sleeps after about 15 minutes without visitors and takes up to a minute to wake. Pages
  still open at once from the static site, and say "Waking up the garden…" until the server answers.
- `.github/workflows/ci.yml` runs `npm run verify` and the build on every pull request.
- Step-by-step deployment, free-tier limits and fixes for common problems: [docs/DEPLOY.md](docs/DEPLOY.md).

## Database and Docker

PostgreSQL runs in a Docker container defined in `docker-compose.yml`, not as a program installed on the
computer. Why:

- **One command each way:** `npm run db:up` and `npm run db:down`. No installer, background service or PATH setup.
- **Same version everywhere:** the compose file pins PostgreSQL 18, so every computer and the CI runner get the
  same database. The deployed app uses [Neon](https://neon.com), which also runs PostgreSQL.
- **Easy reset:** data lives in the named volume `sun-and-soil-pgdata`. Removing that volume gives a clean
  database; nothing else is left on the computer.
- **No clashes:** each project has its own container, port and volume.

Tables are defined in TypeScript with [Drizzle ORM](https://orm.drizzle.team) in `apps/api/src/db/schema.ts`.
`npm run db:generate -w apps/api` writes a SQL migration into `apps/api/drizzle/` after a schema change, and
`npm run db:migrate` applies it. Check constraints repeat the key rules (zone labels 1a to 13b, 5 °F zone
ranges, MM-DD dates, a station has both freeze dates or is frost-free), so bad rows are refused by the
database too. Tests run the real migrations against [PGlite](https://pglite.dev), PostgreSQL compiled to
WebAssembly, so `npm test` needs no Docker.

**Memory on Windows.** Docker Desktop runs containers in a WSL 2 virtual machine, which by default may use
up to half the computer's memory (the "Vmmem" process in Task Manager). The database container is capped at
512 MB in `docker-compose.yml`. To cap the whole virtual machine, create `%UserProfile%\.wslconfig` with:

```ini
[wsl2]
memory=2GB
```

then run `wsl --shutdown` and restart Docker Desktop. Quit Docker Desktop when you are not working on the project.

**"Ports are not available" on `db:up`.** Port 5432 is taken by another PostgreSQL or reserved by Windows.
In `.env`, change `POSTGRES_PORT` and the port in `DATABASE_URL` to the same free port (for example 15432) and run
`npm run db:up` again. `netsh interface ipv4 show excludedportrange protocol=tcp` lists the ports Windows reserves.

## Repo layout

```
apps/api    Fastify API (routes under /api)
apps/web    SvelteKit app; in dev, /api requests are proxied to the API
            src/lib/theme.css holds the colours and fonts; src/routes/+page.svelte is setup step 1,
            src/routes/bed/+page.svelte is step 2 (bed size and direction),
            src/routes/grow/+page.svelte is step 3 (pick crops, live fit meter)
packages/domain   pure, tested garden rules shared by the API and web app
data/crops.json   crop reference data, every record cited
render.yaml       the Render service (production)
.github/workflows/ci.yml   tests on every pull request
.github/workflows/reminders.yml   daily phone reminders
docs/DEPLOY.md    how to deploy
docs/DESIGN.md    technical design doc
docs/WALKTHROUGH.md  code walkthrough, feature by feature
docs/screenshots/  images used in this README
```

## Source of truth for crop data

`data/crops.json` holds 43 annual vegetables copied from the K-State Research and Extension
[Vegetable Garden Planting Guide (MF315, rev. February 2023)](https://bookstore.ksre.ksu.edu/download/vegetable-garden-planting-guide-revised_MF315),
"Vegetable Crop Information" table: planting method, days to first harvest, plants per 10 ft row,
germination days and temperature, planting depth, in-row and between-row spacing, and frost resistance.
Ranges keep the guide's low and high values. `packages/domain` validates the file on load, and a test
fails if any cited crop lacks a source or has an out-of-range value. Users' custom crops use the same
checks but carry no source and are shown as "your numbers".

### Heights, layout and trellises

Tall crops go on the north side so they don't shade shorter ones (Virginia Tech 426-312, Rutgers FS129, Iowa State).
Each crop has a height group (tall, medium or short). Eleven are cited from
[Texas A&M E-289](https://aggie-horticulture.tamu.edu/vegetable/files/2010/10/E-289_planning.pdf) and
[Iowa State Extension](https://yardandgarden.extension.iastate.edu/how-to/planning-your-vegetable-garden);
the other 32 are estimates, marked with a null source and shown as "estimate" in the app, because no extension
guide we found lists heights per crop. Users can override the height for each planting, and a trellised planting
always counts as tall. Trellised cucumbers and tomatoes use the trellis spacing from
[Colorado State GardenNotes #713](https://extension.colostate.edu/resource/block-style-layout-in-raised-bed-vegetable-gardens/).

### Companion plants and support

`data/companions.json` lists 26 vegetable pairs to plant together or keep apart, each with a reason and its source:
[University of Minnesota Extension](https://extension.umn.edu/planting-and-growing-guides/companion-planting-home-gardens),
[UMass Amherst](https://www.umass.edu/agriculture-food-environment/home-lawn-garden/fact-sheets/companion-planting-in-vegetable-garden)
and [University of Arizona Extension](https://extension.arizona.edu/sites/default/files/attachment/CompanionPlantingApr2023.pdf).
Each pair is marked `research` (the guide cites studies or intercropping practice) or `guidance` (traditional advice).
Popular companion charts were not used, because these guides say most of them are not backed by research.

`data/companion-plants.json` lists 12 herbs and flowers (basil, marigold, nasturtium, sweet alyssum, dill, cilantro,
thyme, sage, parsley, chives, calendula, chamomile) with what each does for which vegetable, a short quote and its
source. Each effect is `research`, `guidance` or `no-effect`: marigolds for Colorado potato beetle and for flea beetles
are shown as "Doesn't work", because University of Minnesota Extension says studies found no help. Spacing appears only
where a guide gives it (UMN basil and dill, Clemson marigolds, Wisconsin cilantro). Nasturtium and sweet alyssum use
[Illinois Extension's](https://extension.illinois.edu/flowers/planting-annuals) "one-half of their mature height" rule,
labelled as such. The other six have no spacing, and the app says so.

Any of them can be added to the bed from the plan screen. A herb or flower goes right beside the first crop in the bed
it is cited for (basil beside tomatoes, nasturtium beside squash), or at the south end when it only helps the garden in
general, and the fit meter counts its space. Plants with no cited spacing ask for the user's own spacing ("your numbers").

### Optional sign-in

Guests can use everything, and their garden stays in the browser. Signing in (email and password, with
[Better Auth](https://better-auth.com)) also saves the garden to Postgres, so it shows up on any device.
Passwords are hashed by Better Auth and the session is an HTTP-only cookie. The API checks a saved garden with the
same `cleanGardenSetup` rule the browser uses, so nothing invalid is stored. At sign-in the newer copy wins
(this browser or the account), and after that every change is saved to the account a moment later.

Password fields have an eye button to check what was typed. "Forgot password?" emails a link that works for
1 hour; setting a new password signs out every other device. It appears only when SMTP is set up (`SMTP_*` and
`MAIL_FROM` in `.env.example`; any provider, the deploy guide uses Brevo's free plan). The answer is the same
whether or not an email has an account, so the form can't be used to find out who signed up.

To turn it on locally: run `npm run db:up` and `npm run db:migrate`, then set `BETTER_AUTH_SECRET` in `.env`
(the command to make one is in `.env.example`). Without a secret the API logs a note and sign-in answers 503.

### My seeds

A list of the seeds you have and the ones you want, with favourites, packet counts, the year the packet was packed
for, and notes. Typed crop names are matched to the guides ("tomatoes", "beans, pole"); anything else is kept as
typed. One rule (`checkSeed` in `packages/domain`) checks a seed in the browser, the CSV import and the API.

CSV import reads a `crop` column plus any of `variety, status, favourite, packets, year, notes`, in any order.
Bad rows are listed by row number and left out; seeds already on the list (same crop and variety) are skipped.
Export writes the same columns, and a cell starting with `=`, `+`, `-` or `@` gets a leading `'` so a spreadsheet
does not run it as a formula. Guests keep the list in the browser; at sign-in it moves into the account.

### Care log

A season record of what was done and when: started indoors, sowed, hardened off, planted out, thinned, watered,
fed, weeded, pest seen, harvested, or a note. Each entry has a date (never in the future), an optional crop
(empty means the whole garden) and a note; harvests can have an amount in lb, oz or a count. The Log page lists
entries newest first, filters by kind and crop, and adds up the harvest per crop (ounces turned into pounds).
"Done" on a This week task adds it to the log. One rule (`checkCareEntry`) checks entries in the browser and the
API. Guests keep the log in the browser; at sign-in it moves into the account.

### Phone reminders

Off until a signed-in person turns them on (Account page), per device, and one tap turns them off. Once a day
a scheduled GitHub Action calls `POST /api/push/send-due` with a shared secret; for each device the server
builds that garden's countdown and sends the planting jobs whose window opens that day (`dueReminder` in
`packages/domain`), at most one notification a day. Notifications use the standard Web Push protocol (VAPID
keys, the `web-push` library), so no app store or paid service is involved. Devices the push service reports
as gone are removed. Setup is in [docs/DEPLOY.md](docs/DEPLOY.md).

### When to plant

`data/planting-times.json` gives 31 crops a planting time counted from your average last spring frost (the NOAA
station above), from [UNH Extension, When to Plant Your Vegetable Garden](https://extension.unh.edu/resource/growing-vegetables-when-plant-your-vegetable-garden-fact-sheet):
weeks to start seeds indoors, and when to set plants out or sow seed. Crops UNH times by soil temperature (carrots,
corn, beets) show the temperature, not a made-up date, and crops with no cited timing say so. Hardening off is 7 to 10
days before planting out ([Utah State Extension](https://extension.usu.edu/vegetableguide/production/transplant-production)).
Thinning is 3 to 5 weeks after sowing, down to the crop's MF315 in-row spacing, for the crops
[WSU Extension](https://wpcdn.web.wsu.edu/extension/uploads/sites/57/2020/04/06-07-13_Thining-Vegetables-June-Garden.pdf)
names (never peas, bush beans or transplants). The plan page has two tabs. **Bed layout** shows the drawing with
neighbours, helpful herbs and flowers, and the plan in words beside it, so a change to the bed shows up at once.
**Calendar** shows one month at a time, each crop in its own colour and each job as a bar across the days it can be
done, next to "This week" and "Coming up". "Add dates to my calendar" (on the Calendar tab only, pinned to the bottom
on phones) downloads an `.ics` file of every task. Step pills above every setup step and the plan go back to any
earlier step with its answers kept, and a square bed skips the "which way does the long side run" question.

### Several beds

A garden holds up to 12 beds, each with its own name, size, direction, crops and herbs. "Your beds" above the Bed
layout tab picks a bed, adds one (then walks through the bed and crop steps for it), renames or removes one. The
calendar, the .ics file and phone reminders cover every bed together, since all beds share one frost date: a crop
grown in two beds is one job. A garden saved before beds existed opens as "Bed 1". The browser and the server use
the same `cleanGardenSetup` check, so the list is validated in both places.

### Where crops go in the bed

The plan screen places crops with cited rules only: tall and trellised crops on the north side, good companions side by
side, and pairs to keep apart at opposite ends (or a warning when the bed is too small). It suggests lettuce beneath
trellised pole beans and spinach beneath sweet corn, from
[Iowa State Extension](https://yardandgarden.extension.iastate.edu/how-to/planning-your-vegetable-garden).

Pole beans are marked as needing support, and cucumbers and tomatoes as able to use a trellis. When a bed is nearly
full, the app suggests trellising and shows the space it would free.

Peas, melons, watermelon, winter squash and pumpkin can also go up a support, citing
[UNH Extension, Intensive Vegetable Gardening](https://extension.unh.edu/sites/default/files/migrated_unmanaged_files/Resource000612_Rep634.pdf):
"tall peas and cucumbers ... are naturals for growing vertically", and melons, pumpkins and squash "can be trained to
grow vertically if they are tied to strong supports". UNH also says "slings to support individual fruit are needed for
melons and winter squash", so a trellised melon, watermelon or winter squash gets a sling reminder. No guide we found
gives trellis spacing for these crops, so trellising them does not change the space they need.

### Sun and shade

`packages/domain/src/sun.ts` finds the sun's height and compass direction with NOAA's
[General Solar Position Calculations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF), the method behind the
NOAA Solar Calculator. A bed's sun hours for a day come from checking the sun every 10 minutes: a step counts
when the sun is above the horizon and above every shade object in that direction. A shade object blocks the
sun below the angle arctan(height / distance), so a 6 ft fence 6 ft away blocks the sun below 45 degrees.
The season view checks the 21st of April through September and reports the fewest sun hours.

Sun classes follow University of Illinois Extension,
[Gardening Terms Defined](https://extension.illinois.edu/news-releases/gardening-terms-defined):
full sun 6 or more hours, part sun 4 to 6, part shade 2 to 4, full shade under 2.

Golden fixtures in `packages/domain/tests/fixtures/solar-fixtures.json` come from NREL's Solar Position
Algorithm (via pvlib), an independent and more precise method, for ten US places and dates. Tests fail if
our angles differ by 0.1 degree or more; today they agree within 0.05 degree. The worked example from the
SPA paper (Golden, CO, 17 October 2003) is tested too.

### Zone and frost dates

`packages/domain/src/climate.ts` turns a ZIP code (or a phone's location, snapped to the nearest ZIP centre)
into a gardening zone and frost dates:

- Zone: the [USDA 2023 Plant Hardiness Zone ZIP table](https://prism.oregonstate.edu/phzm) from PRISM,
  Oregon State University. Credit: USDA Agricultural Research Service and Oregon State University PRISM.
  A row is rejected if its temperature range does not match its zone (zone 1a starts at -60 °F; each half-zone is 5 °F).
- ZIP centres: the US Census Bureau ZCTA gazetteer.
- Frost dates: the nearest station in [NOAA NCEI 1991-2020 U.S. Climate Normals](https://www.ncei.noaa.gov/products/land-based-station/us-climate-normals),
  fields `ANN-TMIN-PRBLST-T32FP50` and `ANN-TMIN-PRBFST-T32FP50`: the dates with a 50% chance of the last
  spring and first fall 32 °F night. The app shows the station's name and distance. Stations with no 32 °F
  dates and a 365-day season (Honolulu, Miami) are shown as frost-free.

**Loading the files.** `npm run db:load-climate` (`apps/api/scripts/load-climate.ts`) downloads each
file once into `data/raw/` (git ignores it), checks every row with the rules above, and replaces the three
climate tables in one transaction, so a failed load leaves the old data in place. It stops before writing
if any file gives far fewer rows than the real one (a cut-off download or a changed format). The files:

| Data | File | Rows kept |
| --- | --- | --- |
| Zones | PRISM `phzm_us/ak/hi/pr_zipcode_2023.csv` | 40,502 ZIP codes |
| ZIP centres | Census `2026_Gaz_zcta_national.zip` (columns separated by `\|`) | 33,791 ZIP areas |
| Frost dates | NOAA normals archive, 15,616 station files in one `.tar.gz` (54 MB) | 7,067 stations with 32 °F dates or frost-free |

The NOAA archive is read as a stream, one station file at a time, so the 570 MB of unpacked files never
sit in memory or on disk. The running API keeps the 7,067 stations in memory (under 2 MB) and queries
ZIP rows per request; tests check it gives exactly the same answers as the in-memory lookup.

Distances use the haversine formula; tests check it against GeographicLib's WGS84 geodesic within 0.5%.
Golden rows in `packages/domain/tests/fixtures/climate-samples.json` are copied unchanged from the NOAA and
PRISM files, for example Manhattan, KS: last spring freeze April 16, first fall freeze October 19.

## API

All routes are under `/api`. Request bodies are checked with JSON Schema; unknown fields and out-of-range
values get a 400 with a message. The rules themselves live in `packages/domain`, so the API only validates,
looks up crops and calls them.

| Route | What it returns |
| --- | --- |
| `GET /api/health` | `{ status: "ok" }` |
| `GET /api/crops` | the cited crop list and its sources |
| `GET /api/companions` | the companion pairs and their sources |
| `POST /api/beds/check` | capacity, tall-north layout, companion warnings, support tips, and season sun hours when a location is sent |
| `GET /api/climate?zip=66502` or `?lat=..&lon=..` | zone, nearest NOAA station, its frost dates and distance (503 until `npm run db:load-climate` has run) |
| `GET /api/seeds`, `POST /api/seeds` | your seeds; add one (signed in only, 401 otherwise) |
| `PUT /api/seeds/:id`, `DELETE /api/seeds/:id` | change or remove one of your seeds (404 for anyone else's) |
| `POST /api/seeds/bulk` | add up to 1000 seeds at once, all or none (CSV import, guest list at sign-in) |
| `GET /api/care-log`, `POST /api/care-log` | your care log, newest first; add an entry (signed in only) |
| `PUT /api/care-log/:id`, `DELETE /api/care-log/:id` | change or remove one of your entries (404 for anyone else's) |
| `POST /api/care-log/bulk` | add many entries at once, all or none (a guest's log at sign-in) |
| `GET /api/push/key` | the public key a browser needs to turn on reminders (503 when not set up) |
| `POST /api/push/subscribe`, `POST /api/push/unsubscribe` | turn reminders on or off for this browser (signed in only) |
| `POST /api/push/test` | send "Reminders are on" to your devices |
| `POST /api/push/send-due` | the daily trigger: send today's jobs (needs `Authorization: Bearer CRON_SECRET`) |

Example:

```bash
curl -X POST http://127.0.0.1:3001/api/beds/check -H "content-type: application/json" \
  -d '{"bed":{"lengthIn":96,"widthIn":48,"headingDeg":90},"plantings":[{"cropId":"tomato","quantity":4}]}'
```

## Why it is built this way

Each decision, the reason, and what was weighed against it. New rows are added as the project grows.

| Decision | Why | Considered instead |
| --- | --- | --- |
| Rules and cited data, not machine learning | Every answer can be traced to a formula or an extension guide, and tested against known values | A trained model, which could not show where an answer came from |
| TypeScript everywhere | One language for the web app, API and rules; the web app and API share the same rule code and types | A separate backend language |
| npm workspaces monorepo with `packages/domain` | Garden rules live in one pure, tested package that both the API and the web app use | Rules inside API routes, which the browser could not reuse |
| SvelteKit for the web app | Small, fast pages and simple components; it builds an installable web app (PWA) | React or Next.js, which ship more JavaScript for this size of app |
| Installable web app (PWA), not a store app | Friends add it to their home screen on iPhone or Android for free; one codebase; no store fees or reviews | React Native, which needs a separate web version and an Apple developer account |
| Fastify for the API | Fast, built-in JSON Schema validation, and `inject()` tests without opening a port | Express, which needs extra packages for validation |
| Optional sign-in, guest first | Anyone can try it with no account; friends who come back all season can save gardens | Required sign-in, which adds friction for a first visit |
| K-State MF315 for crop data | A Kansas extension guide with one consistent table for about 40 vegetables | Popular seed-company charts, which vary and rarely cite sources |
| Block spacing by default (CSU GardenNotes #713) | Raised beds are planted in blocks, not farm rows; row spacing would waste half the bed | MF315 row spacing only |
| Companion pairs only from extension guides, labelled research or guidance | Most popular companion charts are not backed by research, so the app says how strong each claim is | Large companion charts from blogs |
| NOAA solar position formulas | The method behind the NOAA Solar Calculator, accurate to well under a degree | A weather or sun API, which would add limits and a network call |
| NREL Solar Position Algorithm for test fixtures | An independent, more precise method; NOAA's calculator website could not be reached by automated tools | Copying values by hand from the NOAA calculator |
| Sun classes from University of Illinois Extension | Clear hour bands (6+, 4 to 6, 2 to 4, under 2) from a cited source | Unsourced "full sun / part shade" labels |
| USDA 2023 zone table (PRISM) and NOAA 1991-2020 freeze normals | Official, free, and the current versions; the app shows the station and its distance | Open-Meteo or other weather APIs, which give forecasts, not official zones or normals |
| NOAA files from its AWS open-data mirror | NOAA's own site blocks automated downloads; the mirror has the same files | Scraping the NOAA website |
| PostgreSQL | Reliable, free, and the same database locally and on Neon | SQLite, which Neon and most hosts do not run |
| PostgreSQL in Docker locally | One command to start or stop, a pinned version, an easy reset, and no clashes with other projects | Installing PostgreSQL on Windows |
| Drizzle ORM | Typed queries that stay close to SQL, and migrations as plain SQL files that can be read and reviewed | Prisma (own schema language, further from SQL), TypeORM, Sequelize, Kysely |
| PGlite in tests | Runs the real migrations in memory, so tests need no Docker and run in CI | Mocking the database, which would not test the SQL |
| Check constraints in the database | Bad rows are refused even if a bug slips past the code | Validation in code only |
| Render (API) and Neon (database) free tiers | Free for a small app shared with friends; the worst case is a pause until next month, never a bill | Paid hosting |
| Feet, inches and °F only | The app is for US gardeners | Unit switching, which adds screens and tests |
| Download the climate files once and store them in PostgreSQL | Zones and frost dates are 30-year averages that change about once a decade, so lookups need no API keys, limits or network | Calling a climate or weather API on every lookup |
| Replace the climate tables in one transaction, after a row-count check | A failed or partial download can never leave the app with half the data | Loading row by row straight into the live tables |
| A small built-in tar reader for the NOAA archive | About 50 lines, tested, and no extra dependency; the popular tar packages released several versions a week at the time | The `tar` or `tar-stream` packages |
| fflate to unzip the Census file | Tiny, no dependencies, MIT licensed; Node has no built-in unzip | Shelling out to `unzip`, which Windows may not have |
| Stations kept in memory, ZIP rows queried | 7,067 stations fit in under 2 MB and the nearest-station math stays in the tested domain code | PostGIS, which is more setup than one distance search needs |
| Sage & Soil palette, Day and Evening from the phone's setting | Chosen from HTML mockups; every text colour passes 4.5:1 contrast; no extra toggle to learn | A manual light/dark switch on every screen |
| Seed paper background, fainter in Evening | A quiet texture drawn in CSS (no image to download), kept faint so text stays easy to read | A plain background, or an image texture |
| Fonts self-hosted with Fontsource | Works offline in the installed app and sends no visitor data to a font service; SIL Open Font License | Loading Source Serif 4 and Source Sans 3 from Google Fonts |
| `#lib/...` subpath imports | SvelteKit 3 replaced the `$lib` alias with standard Node subpath imports | Keeping `$lib` through an extra alias setting |
| Setup answers saved in the browser for guests | Nobody types their ZIP or bed size twice, with no account needed; signed-in users will save them with their garden | Asking again on every visit, or requiring sign-in |
| Bed size rules in `packages/domain/src/bed.ts` | Feet-and-inches parsing and the 1 to 100 ft limits are tested once and match the API's bed check | Checking sizes only in the form |
| Phone compass through the browser's device-orientation events | No app install; on phones it reads the bed's direction in a tap, and the exact heading is kept for the sun math. It is hidden on computers, which have no compass | Asking beginners to work out compass directions themselves |
| Live fit meter on step 3, with the smallest fix when too full | Beginners see straight away whether plants fit and the one change that fixes it (fewest plants of one crop, or a trellis where a guide gives trellis spacing) | Checking only at the end |
| "Your numbers" for crops not in the guides | Users can grow anything; the app never invents a source, so these are clearly marked | Only the 43 cited crops, or unlabelled custom values |
| No bed size pre-selected | A beginner picks their real bed instead of keeping a default that may be wrong | Starting with 4 × 8 ft filled in |
| Herbs and flowers marked "Studies show", "Traditional advice" or "Doesn't work" | Beginners can tell research from folklore; extension guides warn most companion charts are not backed by research | One list of companion plants with no evidence level |
| Crops drawn in bands with room by space needed, not plant by plant | Matches the cited tall-north rule and the fit math without inventing exact positions no guide gives | A plant-by-plant grid layout |
| Calendar file (.ics) download instead of reminders from a server | Works with any calendar app, needs no sign-in or server; push reminders come later as an opt-in | Email reminders, or a calendar account sign-in |
| Planting windows as date ranges, not single days | Guides give ranges ("1-2 weeks after last frost"); a single day would claim more precision than the source | One "plant on" date per crop |
| Source links kept in the data and README, not on every line of the plan screen | A calm screen for beginners; every fact is still cited and tested | A source link after each tip |
| Sign-in optional, guest first | Anyone can try the planner straight away; an account only adds saving across devices | Requiring an account to start |
| Garden saved as one checked JSON document | It is always read and written whole, and one shared rule (`cleanGardenSetup`) checks it in the browser and the API | A table per bed, planting and helper before anything needs to query them |
| Better Auth inside the Fastify API, behind the same /api proxy | One origin, so the cookie works with no CORS setup; passwords and sessions handled by a maintained library | Writing password hashing and sessions by hand |
| Seeds in their own table, not inside the garden JSON | A seed list can reach hundreds of rows and is edited one row at a time; each row is checked and owned by one user | Adding seeds to the saved garden document |
| CSV for seed import and export | Any spreadsheet opens it, and people often already keep a seed list in one | A custom file format, or typing every seed by hand |
| Care log entries by day, with harvests as lb, oz or a count | Gardeners think in days and in "how much did I pick"; a count fits crops like cucumbers that are rarely weighed | Timestamps, or weight only |
| "Done" on This week tasks writes to the log | Logging is one tap at the moment the task is done, so beginners actually keep a record | A separate checklist that is not saved |
| Pages on a free static site that forwards /api to the server | Pages open at once even while the free server wakes, instead of Render's start-up screen; still one address for the cookie | One server for pages and API (shows the host's waking screen), or a paid always-on server |
| Service worker caches only answers marked as ours (X-Sun-And-Soil header) | A host's "waking up" page can arrive with status 200; it must never be saved as the app | Caching every 200 answer |
| Password reset by emailed link over plain SMTP | Any free provider works and can be swapped by changing settings, not code | A provider's own API and SDK, or no way back into a forgotten account |
| Migrations when the server starts | Render's free plan has no release step; Drizzle migrations only add and are safe to run again | Running migrations by hand after each deploy |
| Offline app shell, but personal data never cached | The plan opens on a phone in the garden with no signal, and nobody's saved data sits in a shared cache | No offline support, or caching every API answer |
| Daily reminders from a scheduled GitHub Action calling the app | Free, and the call wakes the sleeping server; Render's cron jobs are paid | A paid cron job, or a timer inside a server that sleeps |
| A reminder only on the day a job's window opens | One clear nudge per job, never a daily nag; the This week list covers the rest | A notification every day a window is open |
| One server, plain Web Push | Works in every major browser and on installed iPhone apps, with no app store or paid push service | A native app, or a hosted notification service |
| Plan page in two tabs, Bed layout first | The bed and its neighbours stay together, so changes to the bed are easy to see; dates get a page of their own | One long page, where the calendar button fell off screen with many crops |
| Month calendar with coloured windows | A planting window is a range of days, so bars across a month show "any day in here works" at a glance | A list only, or a week-by-week table that gets long |
| Calendar button only on the Calendar tab | It belongs with the dates, and on phones it stays pinned where a thumb can reach it | A button under every list |
| Step pills that link back | Anyone can fix an earlier answer without starting over | A plain "Step 2 of 3" bar |
| Many beds in one saved garden, the picked bed mirrored at the top level | Every setup screen keeps working on "the bed" unchanged, old saved copies still load, and one save sends the whole garden | A table row per bed, which needs new API routes and a migration for a list that is rarely over a few beds |
| One shared calendar for all beds | Beds share a frost date, so a crop's jobs are the same in every bed | A calendar per bed, which would repeat the same dates |
| One branch and pull request per checkpoint | Small, reviewed, tested steps with a written record of what changed and why | Committing straight to main |

## License

MIT
