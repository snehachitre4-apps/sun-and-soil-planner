import { BED_MAX_IN, BED_MIN_IN, isZip, type BedSetup, type ClimateResult } from '@sun-and-soil/domain';

/**
 * Setup answers saved on this device, so a guest never types them twice.
 * Signed-in users will save the same answers with their garden (checkpoint 13).
 */
export interface SavedSetup {
  zip?: string;
  climate?: ClimateResult;
  bed?: BedSetup;
}

const KEY = 'sun-and-soil:setup:v1';

const side = (n: unknown) => typeof n === 'number' && n >= BED_MIN_IN && n <= BED_MAX_IN;

/** Reads what was saved, dropping anything that does not look right (an old version, a hand edit). */
export function loadSetup(): SavedSetup {
  let raw: unknown;
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null) return {};
  const r = raw as Record<string, unknown>;
  const out: SavedSetup = {};
  if (typeof r.zip === 'string' && isZip(r.zip)) out.zip = r.zip;
  const c = r.climate as ClimateResult | undefined;
  if (out.zip && c && c.zip === out.zip && typeof c.station?.name === 'string') out.climate = c;
  const b = r.bed as BedSetup | undefined;
  if (b && side(b.lengthIn) && side(b.widthIn) && b.lengthIn >= b.widthIn && (b.orientation === 'east-west' || b.orientation === 'north-south'))
    out.bed = {
      lengthIn: b.lengthIn,
      widthIn: b.widthIn,
      orientation: b.orientation,
      ...(Number.isInteger(b.headingDeg) && b.headingDeg! >= 0 && b.headingDeg! < 360 ? { headingDeg: b.headingDeg } : {})
    };
  return out;
}

/** Merges new answers into what is saved. Storage can be blocked (private windows); the app still works. */
export function saveSetup(patch: SavedSetup): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadSetup(), ...patch }));
  } catch {
    // Not saved: the user just types it again next time.
  }
}
