import { count } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import {
  parseCsv,
  parseGazetteerRow,
  parseNormalsRow,
  parseZipZoneRow,
  type FreezeStation,
  type ZipLocation,
  type ZipZone,
} from '@sun-and-soil/domain';
import { freezeStations, zipLocations, zipZones } from '../db/schema.js';

// Works with node-postgres (the app, the loader) and PGlite (tests).
export type AnyPgDatabase = PgDatabase<any, any>;

export interface Parsed<T> {
  rows: T[];
  /** Rows the domain rules refused, e.g. a zone whose temperature range does not match. */
  rejected: number;
}

function parseAll<T>(records: Record<string, string>[], parse: (r: Record<string, string>) => T | null): Parsed<T> {
  const rows: T[] = [];
  for (const record of records) {
    const row = parse(record);
    if (row) rows.push(row);
  }
  return { rows, rejected: records.length - rows.length };
}

/** A PRISM ZIP zone CSV (zipcode,zone,trange,zonetitle). */
export function zonesFromCsv(text: string): Parsed<ZipZone> {
  return parseAll(parseCsv(text), parseZipZoneRow);
}

/**
 * The Census ZCTA gazetteer. Older editions separate columns with tabs, the 2026 edition with "|",
 * so the separator is read from the header line.
 */
export function locationsFromGazetteer(text: string): Parsed<ZipLocation> {
  const header = text.slice(0, text.indexOf('\n'));
  const delimiter = header.includes('|') ? '|' : '\t';
  return parseAll(parseCsv(text, delimiter), parseGazetteerRow);
}

/**
 * One NOAA by-station CSV (a single data row). Null when the station has no usable 32 °F dates,
 * or is outside the US states and territories (the archive holds a few Canadian stations).
 */
export function stationFromNormalsCsv(text: string): FreezeStation | null {
  const [record] = parseCsv(text);
  const station = record ? parseNormalsRow(record) : null;
  return station && station.state ? station : null;
}

export interface ClimateRows {
  zones: ZipZone[];
  locations: ZipLocation[];
  stations: FreezeStation[];
}

/**
 * Fewest rows each full official file gives. Fewer means a download was cut short or the format
 * changed, so the loader stops before touching the tables. The real files give 40,502
 * zones, 33,791 ZIP centres and 7,067 stations.
 */
export const MIN_ROWS = { zones: 30_000, locations: 30_000, stations: 5_000 } as const;

export function tooFewRows(rows: ClimateRows, min: Record<keyof ClimateRows, number> = MIN_ROWS): string[] {
  return (Object.keys(min) as (keyof ClimateRows)[])
    .filter((k) => rows[k].length < min[k])
    .map((k) => `${k}: ${rows[k].length} rows, expected at least ${min[k]}`);
}

const BATCH = 1000;

/**
 * Replaces the three climate tables in one transaction: if anything fails, the old data stays.
 * Running it twice gives the same result.
 */
export async function writeClimate(db: AnyPgDatabase, rows: ClimateRows): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(zipZones);
    await tx.delete(zipLocations);
    await tx.delete(freezeStations);

    for (let i = 0; i < rows.zones.length; i += BATCH) {
      await tx.insert(zipZones).values(
        rows.zones.slice(i, i + BATCH).map((z) => ({
          zip: z.zip,
          zone: z.zone.label,
          tempLowF: z.zone.lowF,
          tempHighF: z.zone.highF,
        })),
      );
    }
    for (let i = 0; i < rows.locations.length; i += BATCH) {
      await tx
        .insert(zipLocations)
        .values(rows.locations.slice(i, i + BATCH).map((l) => ({ zip: l.zip, latitude: l.lat, longitude: l.lon })));
    }
    for (let i = 0; i < rows.stations.length; i += BATCH) {
      await tx.insert(freezeStations).values(
        rows.stations.slice(i, i + BATCH).map((s) => ({
          stationId: s.stationId,
          name: s.name,
          state: s.state,
          latitude: s.lat,
          longitude: s.lon,
          elevationFt: s.elevationFt,
          lastSpring32F: s.lastSpring32F,
          firstFall32F: s.firstFall32F,
          frostFree: s.frostFree,
        })),
      );
    }
  });
}

export async function tableCounts(db: AnyPgDatabase): Promise<Record<keyof ClimateRows, number>> {
  const [[z], [l], [s]] = await Promise.all([
    db.select({ n: count() }).from(zipZones),
    db.select({ n: count() }).from(zipLocations),
    db.select({ n: count() }).from(freezeStations),
  ]);
  return { zones: z?.n ?? 0, locations: l?.n ?? 0, stations: s?.n ?? 0 };
}
