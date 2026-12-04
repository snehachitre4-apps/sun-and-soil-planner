import type { BedOrientation } from './layout.ts';

/**
 * Bed size and direction, as the user enters them in setup step 2.
 * Sizes are stored in whole inches; the screen shows feet and inches (US only).
 */

/** Same limits as the API's bed check: 1 ft to 100 ft on each side. */
export const BED_MIN_IN = 12;
export const BED_MAX_IN = 1200;

export interface BedSize {
  /** The long side. */
  lengthIn: number;
  widthIn: number;
}

export interface BedSetup extends BedSize {
  orientation: BedOrientation;
  /** The long side's compass heading from the phone's compass, when the user measured it (0-359). */
  headingDeg?: number;
}

/** Quick picks on the bed size screen. Nothing is pre-selected: the user always chooses. */
export const BED_PRESETS = [
  { id: '4x8', lengthIn: 96, widthIn: 48 },
  { id: '4x4', lengthIn: 48, widthIn: 48 },
  { id: '3x6', lengthIn: 72, widthIn: 36 }
] as const satisfies readonly ({ id: string } & BedSize)[];

/** The compass heading of the long side that the sun and layout rules use (0 = north-south, 90 = east-west). */
export function headingFor(orientation: BedOrientation): number {
  return orientation === 'east-west' ? 90 : 0;
}

/**
 * Reads one side typed as feet and inches. Empty boxes count as 0; at least one must be filled.
 * Returns whole inches, or an error a person can act on.
 */
export function parseFeetInches(feet: string, inches: string): { ok: true; inches: number } | { ok: false; error: string } {
  const f = feet.trim();
  const i = inches.trim();
  if (f === '' && i === '') return { ok: false, error: 'Enter feet, inches, or both.' };
  const number = /^\d+(\.\d+)?$/;
  if ((f !== '' && !number.test(f)) || (i !== '' && !number.test(i))) return { ok: false, error: 'Use numbers only, like 8 ft 6 in.' };
  const ft = f === '' ? 0 : Number(f);
  const inch = i === '' ? 0 : Number(i);
  if (inch >= 12) return { ok: false, error: 'Inches must be under 12. Put whole feet in the feet box.' };
  return { ok: true, inches: Math.round(ft * 12 + inch) };
}

/**
 * Checks a bed size and puts the longer side first, so "4 x 8" and "8 x 4" are the same bed.
 * Returns the bed, or the problems in plain words.
 */
export function checkBedSize(a: number, b: number): { ok: true; bed: BedSize } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  for (const side of [a, b]) {
    if (!Number.isFinite(side)) errors.push('Each side needs a size.');
    else if (side < BED_MIN_IN) errors.push('Each side must be at least 1 ft.');
    else if (side > BED_MAX_IN) errors.push('Each side must be 100 ft or less.');
  }
  if (errors.length > 0) return { ok: false, errors: [...new Set(errors)] };
  return { ok: true, bed: { lengthIn: Math.max(a, b), widthIn: Math.min(a, b) } };
}

/** 96 → "8 ft", 102 → "8 ft 6 in", 9 → "9 in". */
export function feetInchesLabel(totalIn: number): string {
  const ft = Math.floor(totalIn / 12);
  const inch = Math.round(totalIn - ft * 12);
  if (ft === 0) return `${inch} in`;
  return inch === 0 ? `${ft} ft` : `${ft} ft ${inch} in`;
}

/** Width first, as people say it: "4 × 8 ft", or "4 ft × 8 ft 6 in" when inches are involved. */
export function bedSizeLabel(bed: BedSize): string {
  if (bed.lengthIn % 12 === 0 && bed.widthIn % 12 === 0) return `${bed.widthIn / 12} × ${bed.lengthIn / 12} ft`;
  return `${feetInchesLabel(bed.widthIn)} × ${feetInchesLabel(bed.lengthIn)}`;
}

/** Bed area in square feet, rounded to one decimal. */
export function bedAreaSqFt(bed: BedSize): number {
  return Math.round(((bed.lengthIn * bed.widthIn) / 144) * 10) / 10;
}

// ---------- the phone's compass ----------

/** What a browser's device-orientation event gives us (iOS adds webkitCompassHeading). */
export interface OrientationReading {
  alpha: number | null;
  absolute?: boolean;
  webkitCompassHeading?: number | null;
}

const wrap360 = (d: number) => ((Math.round(d) % 360) + 360) % 360;

/**
 * The direction the top of the phone points, in degrees clockwise from north, or null when the
 * reading is not tied to north (some phones only report turns relative to where they started).
 * - iOS Safari: webkitCompassHeading is already a compass heading.
 * - Android Chrome: an absolute alpha turns counter-clockwise, so the heading is 360 - alpha.
 */
export function headingFromOrientation(r: OrientationReading): number | null {
  if (typeof r.webkitCompassHeading === 'number' && Number.isFinite(r.webkitCompassHeading)) return wrap360(r.webkitCompassHeading);
  if (r.absolute === true && typeof r.alpha === 'number' && Number.isFinite(r.alpha)) return wrap360(360 - r.alpha);
  return null;
}

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'] as const;

/** 87 → "east": the nearest of the eight compass points, for showing a reading in words. */
export function compassPoint(headingDeg: number): (typeof POINTS)[number] {
  return POINTS[Math.round(wrap360(headingDeg) / 45) % 8]!;
}
