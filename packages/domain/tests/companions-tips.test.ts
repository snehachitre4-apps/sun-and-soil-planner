import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkNeighbours, parseCompanionFile, parseCropFile, supportTips, type Crop } from '../src/index.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../data/${name}`, import.meta.url), 'utf8'));
const crops = parseCropFile(read('crops.json'));
const cropIds = new Set(crops.crops.map((c) => c.id));
const companions = parseCompanionFile(read('companions.json'), cropIds);
const crop = (id: string): Crop => crops.crops.find((c) => c.id === id)!;

describe('data/companions.json', () => {
  it('is valid: known crops, ordered pairs, no repeats, every pair sourced', () => {
    expect(companions.pairs.length).toBeGreaterThan(20);
    for (const p of companions.pairs) expect(companions.sources[p.source]?.url, `${p.a}+${p.b}`).toMatch(/^https:\/\//);
  });

  it('rejects a pair with an unknown crop, the wrong order, or no source', () => {
    const bad = (pair: object) => ({ sources: companions.sources, pairs: [pair] });
    const ok = { a: 'carrots', b: 'radish-spring', relation: 'good', reason: 'Saves space side by side.', evidence: 'research', source: 'umn' };
    expect(() => parseCompanionFile(bad({ ...ok, b: 'zucchini' }), cropIds)).toThrow(/unknown crop "zucchini"/);
    expect(() => parseCompanionFile(bad({ ...ok, a: 'radish-spring', b: 'carrots' }), cropIds)).toThrow(/in order/);
    expect(() => parseCompanionFile(bad({ ...ok, source: 'pinterest' }), cropIds)).toThrow(/not listed/);
  });
});

describe('checkNeighbours', () => {
  it('finds the three sisters in a corn, pole bean and winter squash bed', () => {
    const r = checkNeighbours(['sweet-corn', 'beans-pole', 'squash-winter'], companions.pairs);
    expect(r.good.map((p) => `${p.a}+${p.b}`).sort()).toEqual(['beans-pole+squash-winter', 'beans-pole+sweet-corn', 'squash-winter+sweet-corn']);
    expect(r.avoid).toEqual([]);
  });

  it('warns about bush beans with tomatoes and with onions', () => {
    const r = checkNeighbours(['tomato', 'beans-bush', 'onion-sets', 'lettuce'], companions.pairs);
    expect(r.avoid.map((p) => `${p.a}+${p.b}`).sort()).toEqual(['beans-bush+onion-sets', 'beans-bush+tomato']);
    expect(r.good.map((p) => `${p.a}+${p.b}`)).toEqual(['lettuce+tomato']);
  });

  it('reports nothing for crops with no cited pairs', () => {
    expect(checkNeighbours(['okra', 'kale'], companions.pairs)).toEqual({ good: [], avoid: [] });
  });
});

describe('supportTips', () => {
  const bed = { lengthIn: 96, widthIn: 48 };

  it('tells the user pole beans need a trellis or poles', () => {
    expect(supportTips(bed, [{ crop: crop('beans-pole'), quantity: 6 }], 'block')).toEqual([
      { kind: 'needs-support', cropId: 'beans-pole', source: 'isu-planning' }
    ]);
  });

  it('says nothing once the pole beans are trellised', () => {
    expect(supportTips(bed, [{ crop: crop('beans-pole'), quantity: 6, trellised: true }], 'block')).toEqual([]);
  });

  it('in a crowded bed, trellising frees 720 sq in for 4 tomatoes and 468 for 1 cucumber', () => {
    const plantings = [{ crop: crop('tomato'), quantity: 4 }, { crop: crop('cucumbers'), quantity: 1 }];
    // 3,600 + 576 = 4,176 of 4,608 = 90.6%: nearly full
    expect(supportTips(bed, plantings, 'block')).toEqual([
      { kind: 'trellis-saves-space', cropId: 'tomato', savesSqIn: 720, source: 'csu-713' },
      { kind: 'trellis-saves-space', cropId: 'cucumbers', savesSqIn: 468, source: 'csu-713' }
    ]);
  });

  it('gives no space tip when the bed has room', () => {
    expect(supportTips(bed, [{ crop: crop('cucumbers'), quantity: 1 }], 'block')).toEqual([]);
  });

  it('reminds the user to add slings once melons or winter squash go up a trellis', () => {
    const plantings = [
      { crop: crop('melons'), quantity: 2, trellised: true },
      { crop: crop('squash-winter'), quantity: 1, trellised: true },
      { crop: crop('peas'), quantity: 20, trellised: true }
    ];
    expect(supportTips(bed, plantings, 'block')).toEqual([
      { kind: 'needs-slings', cropId: 'melons', source: 'unh-rep634' },
      { kind: 'needs-slings', cropId: 'squash-winter', source: 'unh-rep634' }
    ]);
  });

  it('says nothing about slings for melons left on the ground', () => {
    expect(supportTips(bed, [{ crop: crop('melons'), quantity: 1 }], 'block')).toEqual([]);
  });
});
