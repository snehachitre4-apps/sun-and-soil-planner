import { HEIGHT_CLASSES, type HeightClass } from './layout.ts';

/** A low-high range exactly as the source prints it (a single value has min = max). */
export interface Range {
  min: number;
  max: number;
}

export const PLANTING_METHODS = ['seed', 'transplant', 'set', 'tuber', 'slip'] as const;
export type PlantingMethod = (typeof PLANTING_METHODS)[number];

/** K-State MF315's frost resistance classes, hardiest first. */
export const FROST_RESISTANCE = ['hardy', 'half-hardy', 'half-tender', 'tender', 'very-tender'] as const;
export type FrostResistance = (typeof FROST_RESISTANCE)[number];

export interface Crop {
  id: string;
  name: string;
  plantingMethods: PlantingMethod[];
  /** True when the guide gives indoor seed-starting values (start 4-8 weeks before transplanting). */
  indoorSeedStart: boolean;
  daysToFirstHarvest: Range;
  plantsPer10ftRow: Range;
  daysToGerminate: Range | null;
  optimumGerminationTempF: Range | null;
  depthIn: Range | null;
  spacingInRowIn: Range;
  spacingBetweenRowsIn: Range;
  frostResistance: FrostResistance;
  /** Height group for the tall-north layout. A null source means an estimate, shown as such. */
  height: { class: HeightClass; source: string | null };
  /** Cited spacing when grown up a trellis. Only present where a source gives it. */
  trellis?: { inRowIn: Range; betweenRowsIn: Range; source: string };
  /**
   * Whether the crop needs, or can use, a trellis or poles. Only present where a source says so.
   * fruitSling: the source says each fruit needs a sling when the vine is grown up a support.
   */
  support?: { need: 'needed' | 'optional'; fruitSling?: boolean; source: string };
  /** Key into the file's `sources` map. Null only for a user's custom crop ("your numbers"). */
  source: string | null;
}

export interface Source {
  title: string;
  publisher: string;
  url: string;
  table?: string;
  note?: string;
}

export interface CropFile {
  sources: Record<string, Source>;
  crops: Crop[];
}

/** Plausible bounds per field. Anything outside is almost certainly a typo. */
const BOUNDS = {
  daysToFirstHarvest: [1, 200],
  plantsPer10ftRow: [1, 200],
  daysToGerminate: [1, 60],
  optimumGerminationTempF: [32, 100],
  depthIn: [0.1, 6],
  spacingInRowIn: [0.5, 120],
  spacingBetweenRowsIn: [1, 144]
} as const satisfies Record<string, readonly [number, number]>;

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function checkRange(value: unknown, field: keyof typeof BOUNDS, nullable: boolean, errors: string[]): void {
  if (value === null && nullable) return;
  if (!isRecord(value) || typeof value.min !== 'number' || typeof value.max !== 'number') {
    errors.push(`${field} must be {min, max}${nullable ? ' or null' : ''}`);
    return;
  }
  const [lo, hi] = BOUNDS[field];
  if (value.min > value.max) errors.push(`${field} min ${value.min} is above max ${value.max}`);
  if (value.min < lo || value.max > hi) errors.push(`${field} must stay within ${lo} to ${hi}`);
}

/**
 * Checks one crop record and returns readable problems (empty = valid).
 * Cited crops must name a known source; custom crops (id "custom-...") may have none.
 */
export function validateCrop(input: unknown, knownSources: ReadonlySet<string>): string[] {
  if (!isRecord(input)) return ['crop must be an object'];
  const errors: string[] = [];
  const id = input.id;

  if (typeof id !== 'string' || !ID_PATTERN.test(id)) errors.push('id must be lowercase words joined by dashes');
  if (typeof input.name !== 'string' || input.name.trim().length < 2 || input.name.length > 60)
    errors.push('name must be 2 to 60 characters');

  const methods = input.plantingMethods;
  if (!Array.isArray(methods) || methods.length === 0 || !methods.every((m) => PLANTING_METHODS.includes(m)))
    errors.push(`plantingMethods must list one or more of: ${PLANTING_METHODS.join(', ')}`);
  if (typeof input.indoorSeedStart !== 'boolean') errors.push('indoorSeedStart must be true or false');

  checkRange(input.daysToFirstHarvest, 'daysToFirstHarvest', false, errors);
  checkRange(input.plantsPer10ftRow, 'plantsPer10ftRow', false, errors);
  checkRange(input.daysToGerminate, 'daysToGerminate', true, errors);
  checkRange(input.optimumGerminationTempF, 'optimumGerminationTempF', true, errors);
  checkRange(input.depthIn, 'depthIn', true, errors);
  checkRange(input.spacingInRowIn, 'spacingInRowIn', false, errors);
  checkRange(input.spacingBetweenRowsIn, 'spacingBetweenRowsIn', false, errors);

  if (!FROST_RESISTANCE.includes(input.frostResistance as FrostResistance))
    errors.push(`frostResistance must be one of: ${FROST_RESISTANCE.join(', ')}`);

  const height = input.height;
  if (!isRecord(height) || !HEIGHT_CLASSES.includes(height.class as HeightClass))
    errors.push(`height.class must be one of: ${HEIGHT_CLASSES.join(', ')}`);
  else if (height.source !== null && (typeof height.source !== 'string' || !knownSources.has(height.source)))
    errors.push(`height.source "${String(height.source)}" is not in the sources list`);

  if (input.trellis !== undefined) {
    const t = input.trellis;
    if (!isRecord(t) || typeof t.source !== 'string' || !knownSources.has(t.source)) {
      errors.push('trellis needs inRowIn, betweenRowsIn and a known source');
    } else {
      checkRange(t.inRowIn, 'spacingInRowIn', false, errors);
      checkRange(t.betweenRowsIn, 'spacingBetweenRowsIn', false, errors);
    }
  }

  if (input.support !== undefined) {
    const sp = input.support;
    if (!isRecord(sp) || (sp.need !== 'needed' && sp.need !== 'optional') || typeof sp.source !== 'string' || !knownSources.has(sp.source))
      errors.push('support needs need "needed" or "optional" and a known source');
    else if (sp.fruitSling !== undefined && typeof sp.fruitSling !== 'boolean')
      errors.push('support.fruitSling must be true or false');
  }

  const isCustom = typeof id === 'string' && id.startsWith('custom-');
  if (input.source === null) {
    if (!isCustom) errors.push('source is required unless the crop is a custom crop');
  } else if (typeof input.source !== 'string' || !knownSources.has(input.source)) {
    errors.push(`source "${String(input.source)}" is not in the sources list`);
  }

  return errors.map((e) => `${typeof id === 'string' ? id : '(no id)'}: ${e}`);
}

/** Validates a whole crop file and returns it typed, or throws with every problem listed. */
export function parseCropFile(input: unknown): CropFile {
  if (!isRecord(input) || !isRecord(input.sources) || !Array.isArray(input.crops))
    throw new Error('crop file must have a "sources" object and a "crops" array');

  const errors: string[] = [];
  for (const [key, src] of Object.entries(input.sources)) {
    if (!isRecord(src) || typeof src.title !== 'string' || typeof src.url !== 'string' || !src.url.startsWith('https://'))
      errors.push(`source ${key}: needs a title and an https url`);
  }

  const known = new Set(Object.keys(input.sources));
  const seen = new Set<string>();
  for (const crop of input.crops) {
    errors.push(...validateCrop(crop, known));
    const id = isRecord(crop) ? crop.id : undefined;
    if (typeof id === 'string') {
      if (seen.has(id)) errors.push(`${id}: duplicate id`);
      seen.add(id);
    }
  }

  if (errors.length > 0) throw new Error(`Invalid crop file:\n- ${errors.join('\n- ')}`);
  return input as unknown as CropFile;
}
