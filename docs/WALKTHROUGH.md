# Sun & Soil Planner: TypeScript code walkthrough

Last updated: 2026-12-05 · matches commit 33dff7e plus checkpoint 18 · Soori N

One section per thing a gardener can do, from the rule that decides it to the code that puts it on screen. See also the [design doc](DESIGN.md).

## How the pieces fit

Each feature is a pure rule in `packages/domain` plus a thin page or route that calls it. Paths below are from the repo root.

| Feature | Rules module | Page or service |
| --- | --- | --- |
| Zone and frost date | `packages/domain/src/climate.ts` | `apps/api/src/routes/climate.ts`, `apps/web/src/routes/+page.svelte` |
| Will it fit | `capacity.ts`, `picker.ts` | `routes/grow/+page.svelte`, `FitMeter.svelte` |
| Where crops go | `placement.ts`, `companion-plants.ts` | `routes/plan/+page.svelte`, `BedPlan.svelte` |
| Planting dates and calendar | `calendar.ts`, `month-view.ts` | `Countdown.svelte`, `MonthCalendar.svelte`, `lib/plan-calendar.ts` |
| Several beds | `garden.ts`, `beds.ts` | `lib/setup.ts`, `BedPicker.svelte` |
| Guest first, then an account | `garden.ts` | `lib/account.svelte.ts`, `apps/api/src/routes/gardens.ts` |
| Phone reminders | `reminders.ts` | `apps/api/src/routes/push.ts`, `.github/workflows/reminders.yml` |
| Pages while the server sleeps | none | `render.yaml`, `apps/api/src/web.ts` |

## Zone and frost date from a ZIP

A ZIP code becomes a USDA zone and the nearest NOAA freeze station's average last spring frost.

The rule finds the closest station by distance (`packages/domain/src/climate.ts`):

```ts
export function nearest<T extends LatLon>(point: LatLon, items: readonly T[]): { item: T; distanceMi: number } | null {
  let best: { item: T; distanceMi: number } | null = null;
  for (const item of items) {
    const d = distanceMi(point, item);
    if (!best || d < best.distanceMi) best = { item, distanceMi: d };
  }
  return best && { item: best.item, distanceMi: Math.round(best.distanceMi * 10) / 10 };
}
```

The API route validates the query before anything runs (`apps/api/src/routes/climate.ts`, shortened):

```ts
querystring: {
  type: 'object',
  additionalProperties: false,
  properties: {
    zip: { type: 'string', pattern: '^[0-9]{5}$' },
    lat: { type: 'number', minimum: -90, maximum: 90 },
    lon: { type: 'number', minimum: -180, maximum: 180 },
  },
  oneOf: [{ required: ['zip'] }, { required: ['lat', 'lon'] }],
},
…
if (!store.ready) await store.refresh?.();
if (!store.ready) return reply.code(503).send({ error: 'Climate data is not loaded yet.' });
```

- 7,067 stations are held in memory (under 2 MB), so the search is a plain loop; ZIP rows are queried from PostgreSQL.
- "Use my location" maps the point to the nearest ZIP centre, then runs the same lookup.
- The app shows the station's name and distance, so a gardener can judge how close it is.
- `frostDateFor` (in `calendar.ts`) picks next year's frost date once this year's is more than four weeks past.

## Will it fit: the capacity check

As a gardener taps + and − on crops, a meter says whether the bed has room, and if not, the smallest change that fixes it.

Each plant's footprint comes from cited spacing (`packages/domain/src/capacity.ts`):

```ts
export function footprintSqIn(crop: SpacedCrop, style: SpacingStyle, at: 'tightest' | 'typical', trellised = false): number {
  const pick = at === 'tightest' ? (r: Range) => r.min : mid;
  if (trellised && crop.trellis) return pick(crop.trellis.inRowIn) * pick(crop.trellis.betweenRowsIn);
  const inRow = pick(crop.spacingInRowIn);
  return style === 'block' ? inRow * inRow : inRow * pick(crop.spacingBetweenRowsIn);
}
```

The status compares the total with the bed at typical and tightest spacing (same file, shortened):

```ts
const status: CapacityStatus =
  tightest > bedAreaSqIn ? 'over'
  : typical > bedAreaSqIn ? 'tight'
  : percentTypical >= NEAR_FULL_PERCENT ? 'near'
  : 'ok';
```

The crop step recomputes both on every tap (`apps/web/src/routes/grow/+page.svelte`):

```ts
const report = $derived(bed ? checkCapacity(bed, plantings, 'block') : null);
const fix = $derived(bed ? smallestFix(bed, plantings, 'block') : null);
```

- Block spacing (CSU GardenNotes #713) squares the in-row spacing, because raised beds are planted in blocks, not farm rows.
- `smallestFix` (in `picker.ts`) finds the crop where the fewest plants removed clears the overflow, and says when a trellis would save space instead.
- "Tight" means it fits only at the guide's closest spacing; the meter says so rather than refusing.
- The plan page runs the same check with herbs and flowers added, so the meter matches the drawing.

## Tall crops north, good neighbours side by side

The Bed layout tab draws the bed in bands from north to south, with tall and trellised crops on the north side and cited companions next to each other.

`planLayout` (in `layout.ts`) sorts crops into height bands from the bed's compass heading. `placeCrops` then orders each band by companion pairs and moves "avoid" pairs apart (`packages/domain/src/placement.ts`, shortened):

```ts
export function placeCrops(headingDeg: number, items: readonly LayoutItem[], pairs: readonly CompanionPair[]): BedPlacement {
  const layout = planLayout(headingDeg, items);
  const inBed = new Set(items.map((i) => i.cropId));
  const found = pairs.filter((p) => inBed.has(p.a) && inBed.has(p.b));
  const good = new Set(found.filter((p) => p.relation === 'good').map((p) => key(p.a, p.b)));
  const avoid = new Set(found.filter((p) => p.relation === 'avoid').map((p) => key(p.a, p.b)));

  const bands = layout.bands.map((b) => ({ ...b, cropIds: orderBand(b.cropIds, good, avoid) }));
  const bandOf = (id: string) => bands.findIndex((b) => b.cropIds.includes(id));

  // An avoid pair in neighbouring bands: flip the second band if that puts them at opposite ends.
  for (const p of found.filter((p) => p.relation === 'avoid')) {
    const [i, j] = [bandOf(p.a), bandOf(p.b)];
    if (Math.abs(i - j) !== 1) continue;
    const band = bands[j]!;
    if (Math.abs(position(bands[i]!.cropIds, p.a) - position(band.cropIds, p.b)) < 0.5) band.cropIds = [...band.cropIds].reverse();
  }
  …
  return { ...layout, bands, notes };
}
```

The plan page feeds it the picked bed and adds herbs and flowers beside the crop they help (`apps/web/src/routes/plan/+page.svelte`):

```ts
const crops = placeCrops(bed.headingDeg ?? (bed.orientation === 'east-west' ? 90 : 0), items, pairs.pairs);
const cropIds = items.map((i) => i.cropId);
return placeHelpers(
  crops,
  helperPlantings.map((p) => ({ id: p.crop.id, targets: helperTargets(helpers!, p.crop.id.slice('helper-'.length), cropIds) }))
);
```

- Every pair comes from `companions.json` with its source; nothing is invented. Each placement also returns a note ("Carrots next to Tomato", "kept apart", or "close in this bed" when the bed is too small to separate them).
- Each crop gets room in proportion to the space its plants need, so the drawing and the fit meter agree.
- A square bed has no long side, so the bed step skips the direction question and the layout uses east-west; tall crops still go north.

## Planting dates and the month calendar

The Calendar tab shows every job (start indoors, harden off, plant out, sow, thin) as a coloured window counted from the gardener's average last frost.

`buildCountdown` turns UNH's "weeks from last frost" into dated windows (`packages/domain/src/calendar.ts`, shortened):

```ts
if (t.plantOut) {
  const out = weeks(frostDate, t.plantOut.weeksFromLastFrost);
  tasks.push({ cropId: crop.id, kind: 'plant-out', ...out, method: t.plantOut.method, source: t.source });
  if (t.startIndoorsWeeks) {
    // Earliest start: enough weeks before the earliest plant-out. Latest: the shortest time before the latest.
    tasks.push({
      cropId: crop.id,
      kind: 'start-indoors',
      from: addDays(out.from, -t.startIndoorsWeeks.max * 7),
      to: addDays(out.to, -t.startIndoorsWeeks.min * 7),
      source: t.source
    });
    const h = file.hardenOff;
    tasks.push({ cropId: crop.id, kind: 'harden-off', from: addDays(out.from, -h.daysBefore.max), to: addDays(out.to, -h.daysBefore.min), source: h.source });
  }
  …
}
```

`monthWeeks` lays those windows on a Sunday-first grid and stacks overlapping bars in lanes (`packages/domain/src/month-view.ts`):

```ts
for (const task of inMonth) {
  const a = [task.from, start, first].sort().at(-1)!;
  const b = [task.to, end, last].sort()[0]!;
  if (a > b) continue;
  const fromCol = daysBetween(start, a) + 1;
  const toCol = daysBetween(start, b) + 1;
  let lane = 0;
  while (laneEnds[lane] !== undefined && laneEnds[lane]! >= fromCol) lane++;
  laneEnds[lane] = toCol;
  bars.push({ task, fromCol, toCol, lane, continued: task.from < a });
}
```

`MonthCalendar.svelte` turns each bar into a CSS grid item:

```ts
const barStyle = (t: PlantingTask, from: number, to: number, lane: number) =>
  `grid-column: ${from} / ${to + 1}; grid-row: ${lane + 2}; --c: ${colour(t.cropId)}`;
```

- Dates are ISO strings (`YYYY-MM-DD`) compared as text, so there is no time zone to get wrong.
- Crops UNH times by soil temperature get a note ("sow when the soil reaches 60 °F") instead of an invented date; crops with no cited time say so.
- The grid is `aria-hidden`; the "This month" list under it says the same in words.
- "Add dates to my calendar" (`lib/plan-calendar.ts`) builds an `.ics` file with `toIcs`; it shows only on the Calendar tab, pinned to the bottom on phones.

## Several beds in one garden

A garden holds up to 12 named beds; "Your beds" chips pick one, and every setup screen keeps editing "the bed" without knowing there are more.

The trick is a mirror: the picked bed's fields sit at the top level, and answers about the bed are written back into it (`packages/domain/src/beds.ts`):

```ts
export function applySetupPatch(setup: GardenSetup, patch: GardenSetup): GardenSetup {
  const next: GardenSetup = { ...setup, ...patch };
  const touched = BED_PARTS.filter((k) => k in patch);
  if (setup.beds && touched.length) {
    next.beds = setup.beds.map((b) => {
      if (b.id !== setup.activeBedId) return b;
      const copy: SavedBed = { ...b };
      for (const k of touched) (copy as unknown as Record<string, unknown>)[k] = patch[k];
      return copy;
    });
  }
  return cleanGardenSetup(next);
}
```

`cleanGardenSetup` upgrades an older save and refreshes the mirror (`packages/domain/src/garden.ts`, shortened):

```ts
if (kept.length === 0) {
  // An older copy with one bed and no list: that bed becomes "Bed 1".
  if (out.bed || out.plantings || out.helpers) {
    kept.push({ id: 'bed-1', name: 'Bed 1', ...cleanBedParts(out as Record<string, unknown>) });
  }
}
if (kept.length > 0) {
  out.beds = kept;
  const active = kept.find((b) => b.id === r.activeBedId) ?? kept[0]!;
  out.activeBedId = active.id;
  …
}
```

The browser's save goes through the same function (`apps/web/src/lib/setup.ts`):

```ts
export function saveSetup(patch: SavedSetup): void {
  commit(applySetupPatch(loadSetup(), patch));
}
```

- The bed and crop pages did not change: they still call `saveSetup({ bed })` and `saveSetup({ plantings })`.
- "+ Add a bed" calls `addSavedBed(name)` and goes to `/bed`, so a new bed walks through the normal steps.
- The last bed cannot be removed; removing the picked bed picks the first one left.
- The calendar and reminders use `allPlantings(setup)` with crops deduplicated: beds share one frost date, so tomatoes in two beds are one job.

## Guest first, then saved to an account

Anyone can plan without an account; signing in copies the garden to the server, and whichever copy changed last wins.

At sign-in the browser compares its copy with the account's (`apps/web/src/lib/account.svelte.ts`, shortened):

```ts
const server = (await res.json()) as { setup: unknown; updatedAt: string };
const localAt = setupSavedAt();
if (!hasAnything(local) || !localAt || server.updatedAt > localAt) {
  const changed = JSON.stringify(cleanGardenSetup(server.setup)) !== JSON.stringify(local);
  replaceSetup(cleanGardenSetup(server.setup), server.updatedAt);
  …
} else {
  await push(local);
}
```

After that, every change is sent a moment after the last tap (same file):

```ts
onSetupSaved((setup) => {
  if (!account.user) return;
  clearTimeout(timer);
  account.sync = 'saving';
  timer = setTimeout(() => push(setup), 800);
});
```

The server runs the same check before it stores anything (`apps/api/src/routes/gardens.ts`):

```ts
const setup = cleanGardenSetup((request.body as { setup: unknown }).setup);
```

- One validator on both sides means a bad or old copy is cleaned, never rejected, and never breaks the page.
- The body is capped at 256 KB and the schema allows only `{ setup }`; extra fields are dropped.
- Sign-in uses Better Auth with email and password, 5 tries a minute; "Forgot password?" appears only when SMTP is set up.
- My seeds and the care log follow the same pattern: guests keep them in the browser, and a bulk import moves them to the account at sign-in.

## Phone reminders

Signed-in gardeners who turn reminders on get one notification on the morning a job's window opens.

The rule picks only jobs that start today, across every bed (`packages/domain/src/reminders.ts`, shortened):

```ts
// Every bed shares one frost date, so a crop grown in two beds is one job, not two.
const cropIds = [...new Set(allPlantings(setup).map((p) => p.cropId))];
if (!frost || cropIds.length === 0) return null;
…
const { tasks } = buildCountdown(frostDateFor(frost, today), inBed, file);
const due = tasks.filter((t) => t.from === today);
if (due.length === 0) return null;
```

A daily GitHub schedule calls the API (`.github/workflows/reminders.yml`):

```yaml
- cron: '0 13 * * *' # 13:00 UTC: 7 or 8 AM in Central time
```

The route checks the shared secret and skips browsers already sent today (`apps/api/src/routes/push.ts`, shortened):

```ts
const given = (request.headers.authorization ?? '').replace(/^Bearer /, '');
if (!sameSecret(given, push.cronSecret)) return reply.code(401).send({ error: 'Not allowed.' });
const today = (request.body as { today?: string } | null)?.today ?? new Date().toISOString().slice(0, 10);

const subs = await db
  .select()
  .from(pushSubscriptions)
  .where(or(isNull(pushSubscriptions.lastSentOn), ne(pushSubscriptions.lastSentOn, today)));
```

- Each job is sent once, on its first good day, so nobody gets a daily nag for a two-week window.
- The call also wakes the sleeping free server; a paid cron service is not needed.
- `lastSentOn` makes a repeated call harmless; the secret check uses a constant-time compare.
- On iPhone, Web Push works only for an app added to the home screen.

## Pages that open while the server sleeps

The free API server sleeps after 15 idle minutes, but the app still opens at once, because pages come from a static site and only data calls reach the server.

The static site serves the build and forwards `/api/*` (`render.yaml`, shortened):

```yaml
- type: web
  name: sun-and-soil
  runtime: static
  buildCommand: npm ci --include=dev && npm run build
  staticPublishPath: apps/web/build
  routes:
    # First match wins, and a real file always wins over a rule.
    - type: rewrite
      source: /api/*
      destination: https://sun-and-soil-planner.onrender.com/api/*
    - type: rewrite
      source: /*
      destination: /index.html
```

Visits to the API's own address are sent on to the static site (`apps/api/src/web.ts`):

```ts
const site = siteUrl?.startsWith('https://') ? new URL(siteUrl) : null;
…
if (site && request.host !== site.host) return reply.redirect(new URL(request.url, site).href, 302);
```

- The web app is built with adapter-static and `ssr = false`, so any path falls back to `index.html` and the router takes over.
- One origin for pages and `/api` keeps the Better Auth cookie first-party.
- The service worker caches only answers marked `X-Sun-And-Soil: 1`, so it never stores Render's waking page.
- Someone who opens the API's address while it sleeps still sees Render's waking screen first, because the redirect can only run once the server is up; share the static site's link.
