import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  parseCompanionFile,
  parseCompanionPlantFile,
  parseCropFile,
  placeCrops,
  suggestHelpers,
  underplantTips,
  helperCrop,
  helperTargets,
  placeHelpers,
  type CompanionPair,
  type LayoutItem
} from '../src/index.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../data/${name}`, import.meta.url), 'utf8'));
const crops = parseCropFile(read('crops.json'));
const cropIds = new Set(crops.crops.map((c) => c.id));
const pairs = parseCompanionFile(read('companions.json'), cropIds).pairs;
const helpers = parseCompanionPlantFile(read('companion-plants.json'), cropIds);

const pair = (a: string, b: string, relation: 'good' | 'avoid'): CompanionPair =>
  ({ a, b, relation, reason: 'Test reason text.', evidence: 'guidance', source: 'umn' });
const item = (cropId: string, height: LayoutItem['height'] = 'short', trellised = false): LayoutItem => ({ cropId, height, trellised });

describe('placeCrops', () => {
  it('keeps tall and trellised crops on the north side', () => {
    const p = placeCrops(90, [item('lettuce'), item('tomato', 'tall'), item('cucumbers', 'medium', true)], []);
    expect(p.bands[0]).toEqual({ height: 'tall', cropIds: ['tomato', 'cucumbers'] });
    expect(p.bands.at(-1)!.cropIds).toEqual(['lettuce']);
  });

  it('puts good companions side by side within a band', () => {
    const p = placeCrops(90, [item('a'), item('b'), item('c')], [pair('a', 'c', 'good')]);
    expect(p.bands[0]!.cropIds).toEqual(['a', 'c', 'b']);
    expect(p.notes).toEqual([{ kind: 'side-by-side', pair: pair('a', 'c', 'good') }]);
  });

  it('puts an avoid pair at the two ends of a band', () => {
    const p = placeCrops(90, [item('a'), item('b'), item('c'), item('d')], [pair('a', 'b', 'avoid')]);
    const band = p.bands[0]!.cropIds;
    expect(band[0]).toBe('a');
    expect(band.at(-1)).toBe('b');
    expect(p.notes).toEqual([{ kind: 'apart', pair: pair('a', 'b', 'avoid'), separated: true }]);
  });

  it('flips a neighbouring band so an avoid pair ends up at opposite ends', () => {
    const items = [item('a', 'medium'), item('x', 'medium'), item('b'), item('y')];
    const p = placeCrops(90, items, [pair('a', 'b', 'avoid')]);
    expect(p.bands[0]!.cropIds).toEqual(['a', 'x']);
    expect(p.bands[1]!.cropIds).toEqual(['y', 'b']);
    expect(p.notes[0]).toMatchObject({ kind: 'apart', separated: true });
  });

  it('says when a small bed cannot keep an avoid pair apart', () => {
    const p = placeCrops(90, [item('a', 'medium'), item('b')], [pair('a', 'b', 'avoid')]);
    expect(p.notes[0]).toMatchObject({ kind: 'apart', separated: false });
  });

  it('places the cited three sisters next to each other with real data', () => {
    const p = placeCrops(90, [item('sweet-corn', 'tall'), item('beans-pole', 'tall'), item('lettuce'), item('squash-winter')], pairs);
    expect(p.notes.filter((n) => n.kind === 'side-by-side').length).toBeGreaterThan(0);
    expect(p.notes.every((n) => n.kind !== 'apart')).toBe(true);
  });
});

describe('data/companion-plants.json', () => {
  it('cites every effect, caution and spacing with a real link', () => {
    const url = (s: string) => helpers.sources[s]?.url;
    for (const e of helpers.effects) expect(url(e.source), `${e.plant}: ${e.effect}`).toMatch(/^https:\/\//);
    for (const c of helpers.cautions) expect(url(c.source)).toMatch(/^https:\/\//);
    for (const p of helpers.plants) for (const s of p.spacing) expect(url(s.source), p.id).toMatch(/^https:\/\//);
  });

  it('gives no spacing where no source does', () => {
    const none = helpers.plants.filter((p) => p.spacing.length === 0).map((p) => p.id).sort();
    expect(none).toEqual(['calendula', 'chamomile', 'chives', 'parsley', 'sage', 'thyme']);
  });

  it('rejects an unknown crop, an unlisted source and spacing without a source', () => {
    const base = read('companion-plants.json');
    const withEffect = (e: object) => ({ ...base, effects: [e] });
    const ok = { plant: 'basil', crops: ['tomato'], effect: 'Fewer thrips on tomatoes', evidence: 'research', source: 'umn' };
    expect(() => parseCompanionPlantFile(withEffect({ ...ok, crops: ['zucchini'] }), cropIds)).toThrow(/unknown crop "zucchini"/);
    expect(() => parseCompanionPlantFile(withEffect({ ...ok, source: 'blog' }), cropIds)).toThrow(/not listed/);
    expect(() => parseCompanionPlantFile(withEffect({ ...ok, evidence: 'maybe' }), cropIds)).toThrow(/evidence/);
    const plants = [{ id: 'basil', name: 'Basil', kind: 'herb', spacing: [{ minIn: 6, maxIn: 12 }] }];
    expect(() => parseCompanionPlantFile({ ...base, plants, effects: [] }, cropIds)).toThrow(/source "undefined"/);
  });
});

describe('suggestHelpers', () => {
  it('lists research-backed helpers first for a squash bed', () => {
    const r = suggestHelpers(helpers, ['squash-summer']);
    expect(r.suggested.map((s) => s.plant.id).slice(0, 3)).toEqual(['marigold', 'nasturtium', 'sweet-alyssum']);
    expect(r.suggested[0]!.forYourCrops.every((e) => e.evidence === 'research')).toBe(true);
  });

  it('warns that marigolds do not stop potato beetles', () => {
    const r = suggestHelpers(helpers, ['potatoes']);
    expect(r.doesNotWork.map((e) => e.plant)).toEqual(['marigold']);
    expect(r.suggested.some((s) => s.plant.id === 'marigold')).toBe(false);
  });

  it('offers general helpers when nothing targets the bed', () => {
    const r = suggestHelpers(helpers, ['carrots']);
    expect(r.suggested).toEqual([]);
    expect(r.general.map((s) => s.plant.id)).toContain('parsley');
  });
});

describe('underplantTips', () => {
  it('suggests lettuce under trellised pole beans and spinach under corn (Iowa State)', () => {
    const tips = underplantTips([item('lettuce'), item('beans-pole', 'tall', true), item('spinach'), item('sweet-corn', 'tall')]);
    expect(tips).toEqual([
      { under: 'lettuce', over: 'beans-pole', source: 'isu-planning' },
      { under: 'spinach', over: 'sweet-corn', source: 'isu-planning' }
    ]);
    expect(crops.sources['isu-planning']?.url).toMatch(/^https:/);
  });

  it('says nothing when the tall crop is missing', () => {
    expect(underplantTips([item('lettuce'), item('spinach')])).toEqual([]);
  });
});

describe('growing helpers in the bed', () => {
  const plant = (id: string) => helpers.plants.find((p) => p.id === id)!;

  it('uses cited spacing, or the user\'s own when no guide gives one', () => {
    expect(helperCrop(plant('basil'))).toMatchObject({ id: 'helper-basil', spacingInRowIn: { min: 6, max: 12 }, yourNumbers: false });
    expect(helperCrop(plant('marigold'))!.spacingInRowIn).toEqual({ min: 8, max: 10 }); // French first
    expect(helperCrop(plant('thyme'))).toBeNull();
    expect(helperCrop(plant('thyme'), 12)).toMatchObject({ spacingInRowIn: { min: 12, max: 12 }, yourNumbers: true });
    expect(helperCrop(plant('thyme'), 0)).toBeNull();
  });

  it('finds the crops a helper is cited for, skipping ones that do not work', () => {
    expect(helperTargets(helpers, 'marigold', ['potatoes', 'tomato'])).toEqual(['tomato']);
    expect(helperTargets(helpers, 'parsley', ['tomato'])).toEqual([]);
  });

  it('puts basil right beside the tomatoes and a general helper at the south end', () => {
    const base = placeCrops(90, [item('tomato', 'tall'), item('peppers', 'medium'), item('lettuce')], []);
    const p = placeHelpers(base, [
      { id: 'helper-basil', targets: ['tomato'] },
      { id: 'helper-parsley', targets: [] }
    ]);
    expect(p.bands[0]!.cropIds).toEqual(['tomato', 'helper-basil']);
    expect(p.bands.at(-1)!.cropIds).toEqual(['lettuce', 'helper-parsley']);
    expect(p.notes).toContainEqual({ kind: 'helper-beside', helperId: 'helper-basil', cropId: 'tomato' });
  });
});
