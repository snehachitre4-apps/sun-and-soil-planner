/**
 * Sun position and bed sun hours.
 * Solar position follows NOAA's General Solar Position Calculations (the method behind the
 * NOAA Solar Calculator), including NOAA's approximate atmospheric refraction correction.
 * Angles are degrees. Azimuth is clockwise from true north (90 = east, 180 = south).
 */

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const mod = (n: number, m: number) => ((n % m) + m) % m;

export interface SunPosition {
  elevationDeg: number;
  azimuthDeg: number;
}

function refractionDeg(elevation: number): number {
  if (elevation > 85) return 0;
  const t = Math.tan(rad(elevation));
  let arcsec: number;
  if (elevation > 5) arcsec = 58.1 / t - 0.07 / t ** 3 + 0.000086 / t ** 5;
  else if (elevation > -0.575)
    arcsec = 1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)));
  else arcsec = -20.772 / t;
  return arcsec / 3600;
}

/** Where the sun appears at one instant, seen from latitude/longitude (east positive). */
export function solarPosition(when: Date, latDeg: number, lonDeg: number): SunPosition {
  const jd = when.getTime() / 86_400_000 + 2_440_587.5;
  const T = (jd - 2_451_545) / 36_525;

  const L0 = mod(280.46646 + T * (36000.76983 + T * 0.0003032), 360);
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) +
    Math.sin(rad(3 * M)) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const appLong = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(appLong)));

  const y = Math.tan(rad(eps / 2)) ** 2;
  const eqTimeMin =
    4 *
    deg(
      y * Math.sin(2 * rad(L0)) -
        2 * e * Math.sin(rad(M)) +
        4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0)) -
        0.5 * y * y * Math.sin(4 * rad(L0)) -
        1.25 * e * e * Math.sin(2 * rad(M)),
    );

  const utcMinutes = mod(when.getTime() / 60_000, 1440);
  const trueSolarMin = mod(utcMinutes + eqTimeMin + 4 * lonDeg, 1440);
  const hourAngle = trueSolarMin / 4 < 0 ? trueSolarMin / 4 + 180 : trueSolarMin / 4 - 180;

  const lat = rad(latDeg);
  const cosZen = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(rad(hourAngle));
  const zenith = deg(Math.acos(Math.min(1, Math.max(-1, cosZen))));
  const geometric = 90 - zenith;

  const azDen = Math.cos(lat) * Math.sin(rad(zenith));
  let azimuth: number;
  if (Math.abs(azDen) < 1e-9) azimuth = latDeg > 0 ? 180 : 0;
  else {
    const a = deg(Math.acos(Math.min(1, Math.max(-1, (Math.sin(lat) * Math.cos(rad(zenith)) - Math.sin(decl)) / azDen))));
    azimuth = hourAngle > 0 ? mod(a + 180, 360) : mod(540 - a, 360);
  }
  return { elevationDeg: geometric + refractionDeg(geometric), azimuthDeg: azimuth };
}

/** A tree, fence or building that can block sun on a bed. */
export interface ShadeObject {
  label: string;
  /** Compass span it covers, clockwise from `azimuthFromDeg` to `azimuthToDeg`. May wrap past north. */
  azimuthFromDeg: number;
  azimuthToDeg: number;
  heightFt: number;
  distanceFt: number;
}

export function validateShadeObject(s: ShadeObject): string[] {
  const errors: string[] = [];
  const label = s.label?.trim() ?? '';
  if (label.length < 1 || label.length > 40) errors.push('label must be 1 to 40 characters');
  for (const k of ['azimuthFromDeg', 'azimuthToDeg'] as const)
    if (!Number.isInteger(s[k]) || s[k] < 0 || s[k] > 359) errors.push(`${k} must be a whole number from 0 to 359`);
  for (const k of ['heightFt', 'distanceFt'] as const)
    if (!Number.isFinite(s[k]) || s[k] < 0.1 || s[k] > 9999.9) errors.push(`${k} must be from 0.1 to 9999.9 feet`);
  return errors;
}

/** Angle above the horizon, seen from the bed, of the top of a shade object. */
export function blockingAngleDeg(s: ShadeObject): number {
  return deg(Math.atan2(s.heightFt, s.distanceFt));
}

function inSpan(azimuth: number, from: number, to: number): boolean {
  return mod(azimuth - from, 360) <= mod(to - from, 360);
}

export function isShaded(sun: SunPosition, shades: readonly ShadeObject[]): boolean {
  return shades.some(
    (s) => inSpan(sun.azimuthDeg, s.azimuthFromDeg, s.azimuthToDeg) && sun.elevationDeg < blockingAngleDeg(s),
  );
}

/** Sun classes from University of Illinois Extension, "Gardening Terms Defined" (2025). */
export type SunClass = 'full-sun' | 'part-sun' | 'part-shade' | 'full-shade';
export const SUN_CLASS_SOURCE = 'illinois-terms';

export function sunClass(hours: number): SunClass {
  if (hours >= 6) return 'full-sun';
  if (hours >= 4) return 'part-sun';
  if (hours >= 2) return 'part-shade';
  return 'full-shade';
}

export const SAMPLE_MINUTES = 10;

export interface DaySun {
  date: string;
  daylightHours: number;
  sunHours: number;
  sunClass: SunClass;
}

/**
 * Direct sun on a bed for one calendar day ("YYYY-MM-DD"). Samples the middle of every 10-minute
 * step in the 24 hours centred on local solar noon, so no time zone is needed. A step counts as
 * daylight when the sun is above the horizon, and as sun when no shade object blocks it.
 */
export function daySunHours(date: string, latDeg: number, lonDeg: number, shades: readonly ShadeObject[] = []): DaySun {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`date must be YYYY-MM-DD, got "${date}"`);
  const solarNoonMs = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, 12) - (lonDeg / 15) * 3_600_000;
  const start = solarNoonMs - 12 * 3_600_000;
  const steps = (24 * 60) / SAMPLE_MINUTES;

  let daylight = 0;
  let sun = 0;
  for (let i = 0; i < steps; i++) {
    const pos = solarPosition(new Date(start + (i + 0.5) * SAMPLE_MINUTES * 60_000), latDeg, lonDeg);
    if (pos.elevationDeg <= 0) continue;
    daylight++;
    if (!isShaded(pos, shades)) sun++;
  }
  const sunHours = (sun * SAMPLE_MINUTES) / 60;
  return { date, daylightHours: (daylight * SAMPLE_MINUTES) / 60, sunHours, sunClass: sunClass(sunHours) };
}

/** Growing-season view: the 21st of April through September, so spring and summer shade both show. */
export function seasonSunHours(year: number, latDeg: number, lonDeg: number, shades: readonly ShadeObject[] = []) {
  const days = [4, 5, 6, 7, 8, 9].map((month) =>
    daySunHours(`${year}-${String(month).padStart(2, '0')}-21`, latDeg, lonDeg, shades),
  );
  const fewest = Math.min(...days.map((d) => d.sunHours));
  return { days, fewestSunHours: fewest, sunClass: sunClass(fewest) };
}
