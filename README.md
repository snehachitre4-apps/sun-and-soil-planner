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

## License

MIT
