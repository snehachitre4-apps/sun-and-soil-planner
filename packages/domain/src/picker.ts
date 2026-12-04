import { checkCapacity, footprintSqIn, type Bed, type Planting, type SpacedCrop, type SpacingStyle } from './capacity.ts';
import type { Crop, PlantingMethod } from './crops.ts';
import { HEIGHT_CLASSES, type HeightClass } from './layout.ts';

/**
 * Rules behind setup step 3, "What do you want to grow?".
 */

/** Shown before the user searches. A starting list for beginners, not a claim about what grows best. */
export const POPULAR_PICKS = ['tomato', 'beans-pole', 'peppers', 'cucumbers', 'kale', 'lettuce', 'carrots', 'beans-bush'] as const;

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * True when a typed word matches a name word: a prefix ("tom"), a plural ("tomatoes"),
 * or, from 4 letters, a part of a joined word ("melon" in "watermelon").
 */
function wordMatches(typed: string, nameWord: string): boolean {
  if (nameWord.startsWith(typed)) return true;
  if (typed.startsWith(nameWord) && typed.length - nameWord.length <= 2 && nameWord.length >= 3) return true;
  return typed.length >= 4 && nameWord.includes(typed);
}

/**
 * Finds crops by name. Every typed word must match a word in the name, in any order,
 * so "pole beans" finds "Beans, pole" and "tomatoes" finds "Tomato".
 */
export function searchCrops<C extends Pick<Crop, 'name'>>(crops: readonly C[], query: string): C[] {
  const typed = words(query);
  if (typed.length === 0) return [];
  return crops.filter((c) => {
    const name = words(c.name);
    return typed.every((t) => name.some((n) => wordMatches(t, n)));
  });
}

/** The guide lists "Beans, pole" so it sorts well; people say "Pole beans". */
export function everydayName(name: string): string {
  const m = /^([^,]+),\s*(.+)$/.exec(name);
  if (!m) return name;
  const out = `${m[2]} ${m[1]!.toLowerCase()}`;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** "Pole beans" → "pole bean", "Potatoes" → "potato": the word before "plant" in a sentence. */
export function singularName(name: string): string {
  const n = everydayName(name).toLowerCase();
  if (n.endsWith('oes')) return n.slice(0, -2);
  if (n.endsWith('s') && !n.endsWith('ss')) return n.slice(0, -1);
  return n;
}

/** Crops sown thickly (3 in or closer) change by 10 per tap; everything else by 1. */
export function quantityStep(crop: Pick<Crop, 'spacingInRowIn'>): number {
  return crop.spacingInRowIn.max <= 3 ? 10 : 1;
}

const METHOD_WORDS: Record<PlantingMethod, string> = {
  seed: 'sow seeds',
  transplant: 'small plants',
  set: 'plant sets',
  tuber: 'plant seed pieces',
  slip: 'plant slips'
};

/** "Sow seeds", "Seeds or small plants", "Buy as small plants": from the guide's planting methods. */
export function howToPlant(crop: Pick<Crop, 'plantingMethods'>): string {
  const m = crop.plantingMethods;
  if (m.length === 1 && m[0] === 'transplant') return 'Buy as small plants';
  if (m.includes('seed') && m.includes('transplant')) return 'Seeds or small plants';
  const text = m.map((x) => METHOD_WORDS[x]).join(' or ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------- the user's own crops ("your numbers") ----------

export interface CustomCrop extends SpacedCrop {
  custom: true;
  height: { class: HeightClass; source: null };
}

export interface CustomCropInput {
  name: string;
  spacingIn: number;
  height: HeightClass;
}

/**
 * A crop the user adds with their own spacing. It has no source, so the app labels it "your numbers".
 * Spacing is the distance between plants, used both ways (block style).
 */
export function makeCustomCrop(
  input: CustomCropInput,
  takenIds: ReadonlySet<string>
): { ok: true; crop: CustomCrop } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const typed = input.name.trim().replace(/\s+/g, ' ');
  const name = typed.charAt(0).toUpperCase() + typed.slice(1);
  if (name.length < 2 || name.length > 40) errors.push('Give it a name of 2 to 40 letters.');
  if (!Number.isFinite(input.spacingIn) || input.spacingIn < 1 || input.spacingIn > 120)
    errors.push('Spacing must be from 1 to 120 inches.');
  if (!HEIGHT_CLASSES.includes(input.height)) errors.push('Pick tall, medium or short.');
  const id = `custom-${words(name).join('-') || 'crop'}`;
  if (takenIds.has(id)) errors.push('You already have a crop with that name.');
  if (errors.length > 0) return { ok: false, errors };
  const spacing = { min: input.spacingIn, max: input.spacingIn };
  return {
    ok: true,
    crop: { id, name, custom: true, spacingInRowIn: spacing, spacingBetweenRowsIn: spacing, height: { class: input.height, source: null } }
  };
}

// ---------- too full: the smallest fix ----------

export type FitFix =
  | { kind: 'fewer'; cropId: string; count: number; overSqIn: number; orTrellis: boolean }
  | { kind: 'remove-more'; overSqIn: number };

/**
 * When the plants do not fit at typical spacing, suggests the smallest change that makes them fit:
 * the fewest plants to remove of one crop (the crop with the biggest footprint wins ties of count).
 * orTrellis says a trellis with cited spacing would also free room for that crop.
 * Returns null when the bed already fits at typical spacing.
 */
export function smallestFix(bed: Bed, plantings: readonly Planting<SpacedCrop>[], style: SpacingStyle): FitFix | null {
  const report = checkCapacity(bed, plantings, style);
  const used = report.plantings.reduce((sum, p) => sum + p.areaSqIn, 0);
  const overSqIn = used - report.bedAreaSqIn;
  if (overSqIn <= 0) return null;

  let best: { cropId: string; count: number; each: number; orTrellis: boolean } | null = null;
  for (const { crop, quantity, trellised = false } of plantings) {
    const each = footprintSqIn(crop, style, 'typical', trellised);
    const count = Math.ceil(overSqIn / each - 1e-9);
    if (count > quantity) continue;
    if (!best || count < best.count || (count === best.count && each > best.each)) {
      const orTrellis = !trellised && crop.trellis !== undefined && footprintSqIn(crop, style, 'typical', true) < each;
      best = { cropId: crop.id, count, each, orTrellis };
    }
  }
  const round = Math.round(overSqIn);
  return best
    ? { kind: 'fewer', cropId: best.cropId, count: best.count, overSqIn: round, orTrellis: best.orTrellis }
    : { kind: 'remove-more', overSqIn: round };
}
