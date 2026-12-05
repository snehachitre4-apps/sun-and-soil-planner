import { and, between, eq } from 'drizzle-orm';
import {
  lookupByPoint,
  lookupByZip,
  nearest,
  parseZone,
  validLatLon,
  type ClimateResult,
  type ClimateTables,
  type FreezeStation,
  type LatLon,
} from '@sun-and-soil/domain';
import { tableCounts, type AnyPgDatabase } from './climate-load/rows.js';
import { freezeStations, zipLocations, zipZones } from './db/schema.js';

/** Where climate lookups come from: memory in tests, the Postgres tables in the running app. */
export interface ClimateStore {
  ready: boolean;
  byZip(zip: string): Promise<ClimateResult | null>;
  byPoint(point: LatLon): Promise<ClimateResult | null>;
  /** Looks for the data again when it was not ready (loaded after the server started). */
  refresh?(): Promise<void>;
}

/**
 * Wraps a loader so data loaded after the server started is picked up without a restart:
 * while not ready, a lookup tries the loader again, at most once a minute.
 */
export function retryingClimateStore(load: () => Promise<ClimateStore>, everyMs = 60_000, now = () => Date.now()): ClimateStore {
  let inner: ClimateStore = notLoadedClimateStore;
  let lastTry = -Infinity;
  return {
    get ready() {
      return inner.ready;
    },
    byZip: (zip) => inner.byZip(zip),
    byPoint: (point) => inner.byPoint(point),
    async refresh() {
      if (inner.ready || now() - lastTry < everyMs) return;
      lastTry = now();
      try {
        inner = await load();
      } catch {
        // Database unreachable: try again on a later lookup.
      }
    },
  };
}

export function memoryClimateStore(tables: ClimateTables): ClimateStore {
  return {
    ready: true,
    byZip: async (zip) => lookupByZip(zip, tables),
    byPoint: async (point) => lookupByPoint(point, tables),
  };
}

/** Used until the climate files are loaded: every lookup answers 503. */
export const notLoadedClimateStore: ClimateStore = {
  ready: false,
  byZip: async () => null,
  byPoint: async () => null,
};

/**
 * Lookups from the Postgres tables filled by `npm run db:load-climate`. Gives the same answers as
 * memoryClimateStore: the database finds candidate rows, the domain functions pick the nearest.
 * The ~7,000 stations are read once and kept in memory (under 2 MB); ZIP rows are queried per call.
 * Returns notLoadedClimateStore when any table is empty, so the API says so instead of answering 404.
 */
export async function postgresClimateStore(db: AnyPgDatabase): Promise<ClimateStore> {
  const counts = await tableCounts(db);
  if (!counts.zones || !counts.locations || !counts.stations) return notLoadedClimateStore;

  const stations: FreezeStation[] = (await db.select().from(freezeStations)).map((s) => ({
    stationId: s.stationId,
    name: s.name,
    state: s.state,
    lat: s.latitude,
    lon: s.longitude,
    elevationFt: s.elevationFt,
    lastSpring32F: s.lastSpring32F,
    firstFall32F: s.firstFall32F,
    frostFree: s.frostFree,
  }));

  async function byZip(zip: string): Promise<ClimateResult | null> {
    const [location] = await db.select().from(zipLocations).where(eq(zipLocations.zip, zip));
    if (!location) return null;
    const [zoneRow] = await db.select().from(zipZones).where(eq(zipZones.zip, zip));
    const point = { lat: location.latitude, lon: location.longitude };
    const near = nearest(point, stations);
    if (!near) return null;
    return {
      zip,
      zone: zoneRow ? parseZone(zoneRow.zone) : null,
      location: point,
      station: near.item,
      stationDistanceMi: near.distanceMi,
    };
  }

  async function byPoint(point: LatLon): Promise<ClimateResult | null> {
    if (!validLatLon(point)) return null;
    // Look in a box around the point, widening it until it holds a ZIP centre. A box of half-width
    // d degrees always contains everything within d degrees of latitude, so the nearest ZIP in the
    // box is the true nearest once the box holds one at that distance or closer; the final pass
    // searches everything, so a point far from any ZIP still gets an answer.
    for (const d of [0.5, 2, 8, 180]) {
      const lonD = Math.min(180, d / Math.max(0.1, Math.cos((point.lat * Math.PI) / 180)));
      const where =
        d >= 180
          ? undefined
          : and(
              between(zipLocations.latitude, point.lat - d, point.lat + d),
              between(zipLocations.longitude, point.lon - lonD, point.lon + lonD),
            );
      const rows = await db.select().from(zipLocations).where(where);
      const near = nearest(
        point,
        rows.map((r) => ({ zip: r.zip, lat: r.latitude, lon: r.longitude })),
      );
      // Only trust the box if the winner is closer than the box edge (about 69 miles per degree).
      if (near && (d >= 180 || near.distanceMi <= d * 69)) return byZip(near.item.zip);
    }
    return null;
  }

  return { ready: true, byZip, byPoint };
}
