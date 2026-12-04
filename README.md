# Sun & Soil Planner

Plan a vegetable bed from your gardening zone, frost dates, sun and the seeds you have on hand. Every answer comes from tested rules and cited extension data, not a trained model.

> Work in progress. This README grows with each checkpoint; the full version (architecture, data sources, "How answers are produced & validated") lands at the end.

## Stack

- **Web:** SvelteKit (Svelte 5, TypeScript)
- **API:** Fastify (Node.js, TypeScript)
- **Database (from checkpoint 8):** PostgreSQL + Drizzle, run locally with Docker Compose
- **Tests:** Vitest, later Playwright

## Run it locally

Needs Node.js 22.17 or newer.

```bash
npm install
cp .env.example .env    # optional; the defaults work
npm run dev             # API on http://127.0.0.1:3001, web on http://localhost:5173
```

Other commands:

```bash
npm run verify          # type checks, then all tests (run before each commit)
npm test                # unit and route tests
npm run check           # type checks for every workspace
```

## Repo layout

```
apps/api    Fastify API (routes under /api)
apps/web    SvelteKit app; in dev, /api requests are proxied to the API
packages/domain   pure, tested garden rules shared by the API and web app
data/crops.json   crop reference data, every record cited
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

Pole beans are marked as needing support, and cucumbers and tomatoes as able to use a trellis. When a bed is nearly
full, the app suggests trellising and shows the space it would free.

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
| `GET /api/climate?zip=66502` or `?lat=..&lon=..` | zone, nearest NOAA station, its frost dates and distance (503 until climate data is loaded in checkpoint 8) |

Example:

```bash
curl -X POST http://127.0.0.1:3001/api/beds/check -H "content-type: application/json" \
  -d '{"bed":{"lengthIn":96,"widthIn":48,"headingDeg":90},"plantings":[{"cropId":"tomato","quantity":4}]}'
```

## License

MIT
