import type { CompanionPair } from './companions.ts';
import { planLayout, type BedLayout, type LayoutItem } from './layout.ts';

/**
 * Where each crop goes in the bed. Only cited rules are used:
 * - Tall and trellised crops on the north side (layout.ts).
 * - Cited "good" companions side by side within a band (data/companions.json).
 * - Cited "avoid" pairs as far apart as the bed allows: opposite ends of a band, or opposite
 *   ends of neighbouring bands.
 */

export type PlacementNote =
  | { kind: 'side-by-side'; pair: CompanionPair }
  | { kind: 'apart'; pair: CompanionPair; separated: boolean }
  | { kind: 'helper-beside'; helperId: string; cropId: string };

export interface BedPlacement extends BedLayout {
  notes: PlacementNote[];
}

const key = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/** Orders one band: an avoid pair goes to the two ends, then each next crop is a good companion of the last if one is left. */
function orderBand(ids: readonly string[], good: ReadonlySet<string>, avoid: ReadonlySet<string>): string[] {
  const rest = [...ids];
  const take = (id: string) => rest.splice(rest.indexOf(id), 1)[0]!;

  let first: string | undefined;
  let last: string | undefined;
  outer: for (const x of ids)
    for (const y of ids)
      if (x < y && avoid.has(key(x, y))) {
        first = take(x);
        last = take(y);
        break outer;
      }

  const order: string[] = [];
  let current = first ?? rest.shift();
  if (current !== undefined) order.push(current);
  while (rest.length > 0) {
    const cur = current!;
    const next =
      rest.find((id) => good.has(key(cur, id))) ??
      rest.find((id) => !avoid.has(key(cur, id))) ??
      rest[0]!;
    order.push(take(next));
    current = next;
  }
  if (last !== undefined) order.push(last);
  return order;
}

/** 0 at the start of a band, 1 at the end, 0.5 when the crop has the band to itself. */
const position = (band: readonly string[], id: string) => (band.length === 1 ? 0.5 : band.indexOf(id) / (band.length - 1));

export function placeCrops(headingDeg: number, items: readonly LayoutItem[], pairs: readonly CompanionPair[]): BedPlacement {
  const layout = planLayout(headingDeg, items);
  const inBed = new Set(items.map((i) => i.cropId));
  const found = pairs.filter((p) => inBed.has(p.a) && inBed.has(p.b));
  const good = new Set(found.filter((p) => p.relation === 'good').map((p) => key(p.a, p.b)));
  const avoid = new Set(found.filter((p) => p.relation === 'avoid').map((p) => key(p.a, p.b)));

  const bands = layout.bands.map((b) => ({ ...b, cropIds: orderBand(b.cropIds, good, avoid) }));
  const bandOf = (id: string) => bands.findIndex((b) => b.cropIds.includes(id));

  // An avoid pair in neighbouring bands: flip the second band if that puts them at opposite ends.
  for (const p of found.filter((p) => p.relation === 'avoid')) {
    const [i, j] = [bandOf(p.a), bandOf(p.b)];
    if (Math.abs(i - j) !== 1) continue;
    const band = bands[j]!;
    if (Math.abs(position(bands[i]!.cropIds, p.a) - position(band.cropIds, p.b)) < 0.5) band.cropIds = [...band.cropIds].reverse();
  }

  const notes: PlacementNote[] = [];
  for (const p of found) {
    const [i, j] = [bandOf(p.a), bandOf(p.b)];
    if (p.relation === 'good') {
      const sameBand = i === j && Math.abs(bands[i]!.cropIds.indexOf(p.a) - bands[i]!.cropIds.indexOf(p.b)) === 1;
      const touching = Math.abs(i - j) === 1 && Math.abs(position(bands[i]!.cropIds, p.a) - position(bands[j]!.cropIds, p.b)) < 0.5;
      if (sameBand || touching) notes.push({ kind: 'side-by-side', pair: p });
    } else {
      const ends = i === j && bands[i]!.cropIds.length > 1 && Math.abs(position(bands[i]!.cropIds, p.a) - position(bands[i]!.cropIds, p.b)) === 1;
      const far = Math.abs(i - j) >= 2 || (Math.abs(i - j) === 1 && Math.abs(position(bands[i]!.cropIds, p.a) - position(bands[j]!.cropIds, p.b)) >= 0.5);
      notes.push({ kind: 'apart', pair: p, separated: ends || far });
    }
  }

  return { ...layout, bands, notes };
}

export interface UnderplantTip {
  under: string;
  over: string;
  source: string;
}

/**
 * Iowa State Extension: lettuce can grow beneath trellised pole beans, and spinach beneath sweet corn,
 * using shade the tall crop casts. Only these two cited pairs are suggested.
 */
const UNDERPLANT = [
  { under: 'lettuce', over: 'beans-pole', needsTrellis: true },
  { under: 'spinach', over: 'sweet-corn', needsTrellis: false }
] as const;

export function underplantTips(items: readonly LayoutItem[]): UnderplantTip[] {
  const find = (id: string) => items.find((i) => i.cropId === id);
  return UNDERPLANT.filter((u) => {
    const over = find(u.over);
    return find(u.under) && over && (!u.needsTrellis || over.trellised);
  }).map((u) => ({ under: u.under, over: u.over, source: 'isu-planning' }));
}

export interface HelperToPlace {
  /** "helper-basil" */
  id: string;
  /** Crops in the bed it has a cited benefit for, best first. Empty for whole-garden helpers. */
  targets: string[];
}

/**
 * Puts each herb or flower right beside the first crop it helps, in that crop's band.
 * A helper with no crop of its own in the bed goes at the south end, where short plants are not shaded.
 */
export function placeHelpers(placement: BedPlacement, helpers: readonly HelperToPlace[]): BedPlacement {
  const bands = placement.bands.map((b) => ({ ...b, cropIds: [...b.cropIds] }));
  const notes = [...placement.notes];
  for (const h of helpers) {
    const target = h.targets.find((t) => bands.some((b) => b.cropIds.includes(t)));
    if (target) {
      const band = bands.find((b) => b.cropIds.includes(target))!;
      band.cropIds.splice(band.cropIds.indexOf(target) + 1, 0, h.id);
      notes.push({ kind: 'helper-beside', helperId: h.id, cropId: target });
    } else {
      const south = bands.at(-1);
      if (south) south.cropIds.push(h.id);
      else bands.push({ height: 'short', cropIds: [h.id] });
    }
  }
  return { ...placement, bands, notes };
}
