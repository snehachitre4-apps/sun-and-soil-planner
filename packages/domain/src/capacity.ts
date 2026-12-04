import type { Crop, Range } from './crops.ts';

/**
 * How plants are spaced in a bed.
 * - "block": every plant sits the crop's in-row spacing from its neighbours in both directions.
 *   This is the raised-bed method in Colorado State University Extension, CMG GardenNotes #713,
 *   "Block Style Layout in Raised Bed Vegetable Gardens" (equal distance in both directions).
 * - "rows": traditional rows, in-row spacing times between-row spacing, as printed in K-State MF315.
 */
export type SpacingStyle = 'block' | 'rows';

export interface Bed {
  lengthIn: number;
  widthIn: number;
}

/** What the space math needs from a crop. Cited crops and a user's own crops both have it. */
export type SpacedCrop = Pick<Crop, 'id' | 'name' | 'spacingInRowIn' | 'spacingBetweenRowsIn' | 'trellis'>;

export interface Planting<C extends SpacedCrop = Crop> {
  crop: C;
  quantity: number;
  /** Grown up a trellis. Uses the crop's cited trellis spacing when it has one. */
  trellised?: boolean;
}

export type CapacityStatus = 'ok' | 'near' | 'tight' | 'over';

export interface PlantingUse {
  cropId: string;
  quantity: number;
  /** Area for all plants of this crop at typical (midpoint) spacing, in square inches. */
  areaSqIn: number;
  /** True when even the tightest spacing is wider than the bed. */
  tooWide: boolean;
}

export interface CapacityReport {
  bedAreaSqIn: number;
  /** Share of the bed used at typical (midpoint) spacing, as a percent with one decimal. */
  percentTypical: number;
  /** Share of the bed used at the guide's tightest spacing. */
  percentTightest: number;
  status: CapacityStatus;
  plantings: PlantingUse[];
}

/** At or above this share of the bed (typical spacing), the meter warns that the bed is nearly full. */
export const NEAR_FULL_PERCENT = 90;

const MIN_BED_IN = 12;
const MAX_BED_IN = 1200;

const mid = (r: Range): number => (r.min + r.max) / 2;
const round1 = (n: number): number => Math.round(n * 10) / 10;

export function validateBed(bed: Bed): void {
  for (const [name, value] of [['lengthIn', bed.lengthIn], ['widthIn', bed.widthIn]] as const) {
    if (!Number.isFinite(value) || value < MIN_BED_IN || value > MAX_BED_IN)
      throw new RangeError(`${name} must be between ${MIN_BED_IN} and ${MAX_BED_IN} inches`);
  }
}

/**
 * Square inches one plant needs, at the tightest or typical spacing.
 * A trellised plant uses the crop's cited trellis spacing (in-row times between-row) when it has one;
 * otherwise trellising does not change the space it needs.
 */
export function footprintSqIn(crop: SpacedCrop, style: SpacingStyle, at: 'tightest' | 'typical', trellised = false): number {
  const pick = at === 'tightest' ? (r: Range) => r.min : mid;
  if (trellised && crop.trellis) return pick(crop.trellis.inRowIn) * pick(crop.trellis.betweenRowsIn);
  const inRow = pick(crop.spacingInRowIn);
  return style === 'block' ? inRow * inRow : inRow * pick(crop.spacingBetweenRowsIn);
}

/**
 * Live capacity check for one bed.
 * Status: "over" when the plants do not fit even at the tightest spacing, "tight" when they fit
 * only tighter than typical, "near" when typical spacing uses 90% or more, otherwise "ok".
 */
export function checkCapacity(bed: Bed, plantings: readonly Planting<SpacedCrop>[], style: SpacingStyle): CapacityReport {
  validateBed(bed);
  const bedAreaSqIn = bed.lengthIn * bed.widthIn;
  const shortSide = Math.min(bed.lengthIn, bed.widthIn);

  let typical = 0;
  let tightest = 0;
  const uses: PlantingUse[] = plantings.map(({ crop, quantity, trellised = false }) => {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500)
      throw new RangeError(`${crop.id}: quantity must be a whole number from 1 to 500`);
    const areaSqIn = quantity * footprintSqIn(crop, style, 'typical', trellised);
    typical += areaSqIn;
    tightest += quantity * footprintSqIn(crop, style, 'tightest', trellised);
    const minInRow = trellised && crop.trellis ? crop.trellis.inRowIn.min : crop.spacingInRowIn.min;
    return { cropId: crop.id, quantity, areaSqIn, tooWide: minInRow > shortSide };
  });

  const percentTypical = round1((typical / bedAreaSqIn) * 100);
  const percentTightest = round1((tightest / bedAreaSqIn) * 100);
  const status: CapacityStatus =
    tightest > bedAreaSqIn ? 'over'
    : typical > bedAreaSqIn ? 'tight'
    : percentTypical >= NEAR_FULL_PERCENT ? 'near'
    : 'ok';

  return { bedAreaSqIn, percentTypical, percentTightest, status, plantings: uses };
}

/** How many more plants of a crop fit in the space left, at typical spacing. */
export function remainingFit(
  bed: Bed,
  plantings: readonly Planting<SpacedCrop>[],
  crop: SpacedCrop,
  style: SpacingStyle,
  trellised = false
): number {
  const report = checkCapacity(bed, plantings, style);
  const used = report.plantings.reduce((sum, p) => sum + p.areaSqIn, 0);
  const left = report.bedAreaSqIn - used;
  return left <= 0 ? 0 : Math.floor(left / footprintSqIn(crop, style, 'typical', trellised));
}
