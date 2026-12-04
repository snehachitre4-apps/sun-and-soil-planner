import { checkCapacity, footprintSqIn, type Bed, type Planting, type SpacingStyle } from './capacity.ts';

export type Tip =
  | { kind: 'needs-support'; cropId: string; source: string }
  | { kind: 'trellis-saves-space'; cropId: string; savesSqIn: number; source: string }
  | { kind: 'needs-slings'; cropId: string; source: string };

/**
 * Support suggestions for one bed.
 * - A crop whose source says it needs support, planted without a trellis, gets "needs-support".
 * - When the bed is nearly full or more, an untrellised crop that can use a trellis and has cited
 *   trellis spacing gets "trellis-saves-space" with the square inches it would free.
 * - A trellised crop whose source says its fruit needs slings gets "needs-slings".
 */
export function supportTips(bed: Bed, plantings: readonly Planting[], style: SpacingStyle): Tip[] {
  const crowded = plantings.length > 0 && checkCapacity(bed, plantings, style).status !== 'ok';
  const tips: Tip[] = [];

  for (const { crop, quantity, trellised = false } of plantings) {
    if (!crop.support) continue;
    if (trellised) {
      if (crop.support.fruitSling) tips.push({ kind: 'needs-slings', cropId: crop.id, source: crop.support.source });
      continue;
    }
    if (crop.support.need === 'needed') {
      tips.push({ kind: 'needs-support', cropId: crop.id, source: crop.support.source });
    } else if (crowded && crop.trellis) {
      const each = footprintSqIn(crop, style, 'typical') - footprintSqIn(crop, style, 'typical', true);
      if (each > 0)
        tips.push({ kind: 'trellis-saves-space', cropId: crop.id, savesSqIn: Math.round(each * quantity), source: crop.trellis.source });
    }
  }
  return tips;
}
