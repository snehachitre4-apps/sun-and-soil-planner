import { BED_MAX_IN, BED_MIN_IN, type BedSetup } from './bed.ts';
import { isZip, type ClimateResult } from './climate.ts';
import { HEIGHT_CLASSES } from './layout.ts';
import type { CustomCrop } from './picker.ts';

/**
 * One garden's answers: ZIP and climate, the bed, and what grows in it.
 * Guests keep it in the browser; signed-in users also keep it on the server.
 * The same check runs in both places, so a hand-edited or old copy can never break the app.
 */
export interface GardenSetup {
  zip?: string;
  climate?: ClimateResult;
  bed?: BedSetup;
  /** What the user wants to grow in this bed. */
  plantings?: SavedPlanting[];
  /** Crops the user added with their own spacing ("your numbers"). */
  customCrops?: CustomCrop[];
  /** Herbs and flowers added to the bed from the plan screen. */
  helpers?: SavedHelper[];
}

export interface SavedPlanting {
  cropId: string;
  quantity: number;
  trellised: boolean;
}

export interface SavedHelper {
  plantId: string;
  quantity: number;
  /** The user's own spacing, only for plants no guide gives a spacing for. */
  spacingIn?: number;
}

/** Longest list kept for plantings, custom crops or helpers: far more than any real bed. */
export const MAX_GARDEN_ITEMS = 200;

const side = (n: unknown) => typeof n === 'number' && n >= BED_MIN_IN && n <= BED_MAX_IN;
const list = <T>(v: unknown, ok: (x: T) => boolean): T[] | undefined =>
  Array.isArray(v) ? (v as T[]).filter((x) => x !== null && typeof x === 'object' && ok(x)).slice(0, MAX_GARDEN_ITEMS) : undefined;

/** Keeps only the parts of a saved garden that look right, and drops the rest. */
export function cleanGardenSetup(raw: unknown): GardenSetup {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: GardenSetup = {};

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

  const customCrops = list<CustomCrop>(
    r.customCrops,
    (c) =>
      c.custom === true &&
      typeof c.id === 'string' &&
      c.id.startsWith('custom-') &&
      typeof c.name === 'string' &&
      c.name.length <= 40 &&
      typeof c.spacingInRowIn?.min === 'number' &&
      c.spacingInRowIn.min >= 1 &&
      c.spacingInRowIn.min <= 120 &&
      HEIGHT_CLASSES.includes(c.height?.class)
  );
  if (customCrops) out.customCrops = customCrops;

  const plantings = list<SavedPlanting>(
    r.plantings,
    (p) => typeof p.cropId === 'string' && Number.isInteger(p.quantity) && p.quantity >= 1 && p.quantity <= 500 && typeof p.trellised === 'boolean'
  );
  if (plantings) out.plantings = plantings.map(({ cropId, quantity, trellised }) => ({ cropId, quantity, trellised }));

  const helpers = list<SavedHelper>(
    r.helpers,
    (h) =>
      typeof h.plantId === 'string' &&
      Number.isInteger(h.quantity) &&
      h.quantity >= 1 &&
      h.quantity <= 100 &&
      (h.spacingIn === undefined || (typeof h.spacingIn === 'number' && h.spacingIn >= 1 && h.spacingIn <= 60))
  );
  if (helpers) out.helpers = helpers.map(({ plantId, quantity, spacingIn }) => ({ plantId, quantity, ...(spacingIn !== undefined ? { spacingIn } : {}) }));

  return out;
}
