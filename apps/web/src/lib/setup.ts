import { BED_MAX_IN, BED_MIN_IN, HEIGHT_CLASSES, isZip, type BedSetup, type ClimateResult, type CustomCrop } from '@sun-and-soil/domain';

/**
 * Setup answers saved on this device, so a guest never types them twice.
 * Signed-in users will save the same answers with their garden (checkpoint 13).
 */
export interface SavedSetup {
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

export interface SavedHelper {
  plantId: string;
  quantity: number;
  /** The user's own spacing, only for plants no guide gives a spacing for. */
  spacingIn?: number;
}

export interface SavedPlanting {
  cropId: string;
  quantity: number;
  trellised: boolean;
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
  if (Array.isArray(r.customCrops))
    out.customCrops = (r.customCrops as CustomCrop[]).filter(
      (c) =>
        c?.custom === true &&
        typeof c.id === 'string' &&
        c.id.startsWith('custom-') &&
        typeof c.name === 'string' &&
        typeof c.spacingInRowIn?.min === 'number' &&
        c.spacingInRowIn.min >= 1 &&
        c.spacingInRowIn.min <= 120 &&
        HEIGHT_CLASSES.includes(c.height?.class)
    );
  if (Array.isArray(r.plantings))
    out.plantings = (r.plantings as SavedPlanting[]).filter(
      (p) => typeof p?.cropId === 'string' && Number.isInteger(p.quantity) && p.quantity >= 1 && p.quantity <= 500 && typeof p.trellised === 'boolean'
    );
  if (Array.isArray(r.helpers))
    out.helpers = (r.helpers as SavedHelper[]).filter(
      (h) =>
        typeof h?.plantId === 'string' &&
        Number.isInteger(h.quantity) &&
        h.quantity >= 1 &&
        h.quantity <= 100 &&
        (h.spacingIn === undefined || (typeof h.spacingIn === 'number' && h.spacingIn >= 1 && h.spacingIn <= 60))
    );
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
