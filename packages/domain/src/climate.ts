/**
 * Zone and frost-date lookups. Pure functions over rows from three official files
 * (loaded into the database in checkpoint 8):
 * - USDA 2023 Plant Hardiness Zone ZIP table from PRISM/Oregon State: zipcode,zone,trange,zonetitle
 * - US Census ZCTA gazetteer: GEOID, INTPTLAT, INTPTLONG (centre of each ZIP area)
 * - NOAA NCEI 1991-2020 annual/seasonal normals, one CSV per station
 */

export interface LatLon {
  lat: number;
  lon: number;
}

export const ZIP_PATTERN = /^\d{5}$/;

export function isZip(value: string): boolean {
  return ZIP_PATTERN.test(value);
}

// ---------- USDA zones ----------

export interface Zone {
  /** e.g. "6b" */
  label: string;
  number: number;
  half: 'a' | 'b';
  /** Average annual extreme minimum temperature range, °F. */
  lowF: number;
  highF: number;
}

/** USDA zones are 10 °F wide, halves 5 °F wide: zone 1a starts at -60 °F. */
export function parseZone(label: string): Zone | null {
  const m = /^(\d{1,2})([ab])$/.exec(label.trim().toLowerCase());
  if (!m) return null;
  const number = Number(m[1]);
  if (number < 1 || number > 13) return null;
  const half = m[2] as 'a' | 'b';
  const lowF = -60 + (number - 1) * 10 + (half === 'b' ? 5 : 0);
  return { label: `${number}${half}`, number, half, lowF, highF: lowF + 5 };
}

export interface ZipZone {
  zip: string;
  zone: Zone;
}

/** One PRISM row. The temperature range must agree with the zone, or the row is rejected. */
export function parseZipZoneRow(row: Record<string, string>): ZipZone | null {
  const zip = row.zipcode?.trim() ?? '';
  const zone = parseZone(row.zone ?? '');
  if (!isZip(zip) || !zone) return null;
  const range = /^(-?\d+) to (-?\d+)$/.exec(row.trange?.trim() ?? '');
  if (!range || Number(range[1]) !== zone.lowF || Number(range[2]) !== zone.highF) return null;
  return { zip, zone };
}

// ---------- ZIP locations ----------

export interface ZipLocation extends LatLon {
  zip: string;
}

/** One Census gazetteer row. Header names in that file carry trailing spaces, so keys are trimmed. */
export function parseGazetteerRow(row: Record<string, string>): ZipLocation | null {
  const clean = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim(), v.trim()]));
  const zip = clean.GEOID ?? '';
  const lat = Number(clean.INTPTLAT);
  const lon = Number(clean.INTPTLONG);
  if (!isZip(zip) || !validLatLon({ lat, lon })) return null;
  return { zip, lat, lon };
}

// ---------- NOAA freeze stations ----------

export interface FreezeStation extends LatLon {
  stationId: string;
  name: string;
  state: string;
  elevationFt: number;
  /** "MM-DD": 50% chance the last 32 °F night of spring is after this date. Null when frost-free. */
  lastSpring32F: string | null;
  /** "MM-DD": 50% chance the first 32 °F night of fall is before this date. Null when frost-free. */
  firstFall32F: string | null;
  frostFree: boolean;
}

export const LAST_SPRING_FIELD = 'ANN-TMIN-PRBLST-T32FP50';
export const FIRST_FALL_FIELD = 'ANN-TMIN-PRBFST-T32FP50';
const SEASON_FIELD = 'ANN-TMIN-PRBGSL-T32FP50';

/** NOAA writes dates as "   04/16" (MM/DD) and missing values as -9999. */
export function parseNoaaDate(raw: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})$/.exec(raw?.trim() ?? '');
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  const daysIn = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (!daysIn || day < 1 || day > daysIn) return null;
  return `${m[1]}-${m[2]}`;
}

/**
 * One NOAA by-station row. Returns null when the station has no usable 32 °F dates.
 * A station with no dates but a 365-day growing season (flag Y, e.g. Honolulu, Miami) is frost-free.
 */
export function parseNormalsRow(row: Record<string, string>): FreezeStation | null {
  const get = (k: string) => row[k]?.trim() ?? '';
  const stationId = get('STATION');
  const lat = Number(get('LATITUDE'));
  const lon = Number(get('LONGITUDE'));
  const elevationM = Number(get('ELEVATION'));
  if (!stationId || !validLatLon({ lat, lon }) || !Number.isFinite(elevationM)) return null;

  const nameField = get('NAME'); // "MANHATTAN, KS US"
  const nm = /^(.*),\s*([A-Z]{2})\s+US$/.exec(nameField);
  const name = nm ? nm[1]!.trim() : nameField;
  const state = nm ? nm[2]! : '';

  const lastSpring32F = parseNoaaDate(row[LAST_SPRING_FIELD]);
  const firstFall32F = parseNoaaDate(row[FIRST_FALL_FIELD]);
  const frostFree = !lastSpring32F && !firstFall32F && Number(get(SEASON_FIELD)) >= 365;
  if (!frostFree && (!lastSpring32F || !firstFall32F)) return null;

  return {
    stationId,
    name,
    state,
    lat,
    lon,
    elevationFt: Math.round(elevationM * 3.28084),
    lastSpring32F,
    firstFall32F,
    frostFree,
  };
}

// ---------- distance and nearest ----------

export function validLatLon(p: LatLon): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}

const EARTH_RADIUS_MI = 3958.8;

/** Great-circle distance in miles (haversine). */
export function distanceMi(a: LatLon, b: LatLon): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The closest item to a point, with its distance in miles rounded to 0.1. Null for an empty list. */
export function nearest<T extends LatLon>(point: LatLon, items: readonly T[]): { item: T; distanceMi: number } | null {
  let best: { item: T; distanceMi: number } | null = null;
  for (const item of items) {
    const d = distanceMi(point, item);
    if (!best || d < best.distanceMi) best = { item, distanceMi: d };
  }
  return best && { item: best.item, distanceMi: Math.round(best.distanceMi * 10) / 10 };
}

// ---------- the whole lookup ----------

export interface ClimateTables {
  zones: ReadonlyMap<string, Zone>;
  locations: ReadonlyMap<string, ZipLocation>;
  stations: readonly FreezeStation[];
}

export interface ClimateResult {
  zip: string;
  zone: Zone | null;
  location: LatLon;
  station: FreezeStation;
  stationDistanceMi: number;
}

/** ZIP → zone, ZIP centre, and the nearest NOAA freeze station. Null if the ZIP is unknown. */
export function lookupByZip(zip: string, t: ClimateTables): ClimateResult | null {
  if (!isZip(zip)) return null;
  const location = t.locations.get(zip);
  if (!location) return null;
  const near = nearest(location, t.stations);
  if (!near) return null;
  return {
    zip,
    zone: t.zones.get(zip) ?? null,
    location: { lat: location.lat, lon: location.lon },
    station: near.item,
    stationDistanceMi: near.distanceMi,
  };
}

/** "Use my location": the nearest ZIP centre, then the same lookup. */
export function lookupByPoint(point: LatLon, t: ClimateTables): ClimateResult | null {
  if (!validLatLon(point)) return null;
  const zip = nearest(point, [...t.locations.values()]);
  return zip ? lookupByZip(zip.item.zip, t) : null;
}

// ---------- words for the screen ----------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "04-16" → "April 16". Null for anything that is not a real month and day. */
export function monthDayLabel(mmdd: string | null): string | null {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd ?? '');
  if (!m) return null;
  const month = MONTHS[Number(m[1]) - 1];
  const day = Number(m[2]);
  return month && day >= 1 && day <= 31 ? `${month} ${day}` : null;
}

/** NOAA names stations in capitals ("MANHATTAN", "WICHITA AP"); show "Manhattan, KS", "Wichita Airport, KS". */
export function stationPlaceName(station: Pick<FreezeStation, 'name' | 'state'>): string {
  const words = station.name
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (/^[nsew]{1,3}$/.test(w) ? w.toUpperCase() : w === 'ap' ? 'Airport' : w.charAt(0).toUpperCase() + w.slice(1)));
  return station.state ? `${words.join(' ')}, ${station.state}` : words.join(' ');
}
