/**
 * Tall-north layout for one bed (northern hemisphere, so the midday sun is to the south).
 *
 * Rule: put tall crops on the north side so they do not shade shorter ones.
 * Virginia Tech 426-312, Rutgers FS129 and Iowa State Extension all state it; Texas A&M E-289
 * gives the example "Group tall vegetables such as okra, corn and tomatoes together on the north side".
 * Trellised crops count as tall: Virginia Tech says "place tall and trellised crops on the north side".
 */

export const HEIGHT_CLASSES = ['tall', 'medium', 'short'] as const;
export type HeightClass = (typeof HEIGHT_CLASSES)[number];

export type BedOrientation = 'east-west' | 'north-south';

export interface LayoutItem {
  cropId: string;
  height: HeightClass;
  /** Grown up a trellis or stakes; always placed with the tall crops. */
  trellised?: boolean;
}

export interface LayoutBand {
  height: HeightClass;
  cropIds: string[];
}

export interface BedLayout {
  orientation: BedOrientation;
  /**
   * Where the bands run. East-west beds get bands along their length, stacked from the north
   * long side to the south long side. North-south beds get bands across, from the north end.
   */
  bandsRun: 'along-length' | 'across-width';
  /** Ordered north to south. Empty height classes are left out. */
  bands: LayoutBand[];
}

/** Beds whose long side is within this many degrees of due east-west count as east-west. */
export const EAST_WEST_TOLERANCE_DEG = 45;

/** Normalizes any compass heading to 0-179, since a bed's long side runs both ways. */
export function normalizeHeading(headingDeg: number): number {
  if (!Number.isFinite(headingDeg)) throw new RangeError('heading must be a number of degrees');
  return ((Math.round(headingDeg) % 180) + 180) % 180;
}

/**
 * Classifies a bed by the compass direction of its long side (0 = runs north-south, 90 = east-west).
 * Exactly 45 degrees off counts as east-west.
 */
export function bedOrientation(headingDeg: number): BedOrientation {
  const h = normalizeHeading(headingDeg);
  return Math.abs(h - 90) <= EAST_WEST_TOLERANCE_DEG ? 'east-west' : 'north-south';
}

/** A trellised planting grows up, so it is placed as tall whatever its usual height. */
export function effectiveHeight(item: LayoutItem): HeightClass {
  return item.trellised ? 'tall' : item.height;
}

/** Groups crops into height bands ordered north to south. Crops keep their input order within a band. */
export function planLayout(headingDeg: number, items: readonly LayoutItem[]): BedLayout {
  const orientation = bedOrientation(headingDeg);

  for (const item of items) {
    if (!HEIGHT_CLASSES.includes(item.height)) throw new RangeError(`${item.cropId}: unknown height "${item.height}"`);
  }

  const bands = HEIGHT_CLASSES.map((height) => ({
    height,
    cropIds: items.filter((i) => effectiveHeight(i) === height).map((i) => i.cropId)
  })).filter((band) => band.cropIds.length > 0);

  return {
    orientation,
    bandsRun: orientation === 'east-west' ? 'along-length' : 'across-width',
    bands
  };
}
