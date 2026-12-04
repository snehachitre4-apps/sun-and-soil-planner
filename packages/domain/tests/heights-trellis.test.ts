import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkCapacity, footprintSqIn, parseCropFile, validateCrop, type Crop } from '../src/index.ts';

const file = parseCropFile(JSON.parse(readFileSync(new URL('../../../data/crops.json', import.meta.url), 'utf8')));
const crop = (id: string): Crop => file.crops.find((c) => c.id === id)!;
const known = new Set(Object.keys(file.sources));

describe('crop heights', () => {
  it('cites the 11 crops the extension guides name, and marks the rest as estimates', () => {
    const cited = file.crops.filter((c) => c.height.source !== null).map((c) => c.id).sort();
    expect(cited).toEqual(
      ['beans-bush', 'beans-pole', 'beets', 'lettuce', 'okra', 'radish-fall', 'radish-spring', 'spinach', 'sweet-corn', 'tomato', 'turnips']
    );
  });

  it.each([
    ['sweet-corn', 'tall'],
    ['beans-pole', 'tall'],
    ['beans-bush', 'short'],
    ['lettuce', 'short']
  ])('%s is %s as its source says', (id, height) => {
    expect(crop(id).height.class).toBe(height);
  });

  it('rejects an unknown height class or height source', () => {
    const tomato = crop('tomato');
    expect(validateCrop({ ...tomato, height: { class: 'giant', source: null } }, known).join()).toMatch(/height.class/);
    expect(validateCrop({ ...tomato, height: { class: 'tall', source: 'blog' } }, known).join()).toMatch(/height.source/);
  });
});

describe('trellis spacing (CSU GardenNotes #713)', () => {
  const cucumbers = crop('cucumbers');
  const tomato = crop('tomato');
  const lettuce = crop('lettuce');

  it('a trellised cucumber needs 9 x 12 = 108 sq in instead of 24 x 24 = 576', () => {
    expect(footprintSqIn(cucumbers, 'block', 'typical', true)).toBe(108);
    expect(footprintSqIn(cucumbers, 'block', 'typical', false)).toBe(576);
  });

  it('a trellised tomato needs 24 x 30 = 720 sq in instead of 30 x 30 = 900', () => {
    expect(footprintSqIn(tomato, 'block', 'typical', true)).toBe(720);
    expect(footprintSqIn(tomato, 'block', 'tightest', true)).toBe(576); // 24 x 24
  });

  it('trellising a crop with no cited trellis spacing changes nothing', () => {
    expect(footprintSqIn(lettuce, 'block', 'typical', true)).toBe(footprintSqIn(lettuce, 'block', 'typical'));
  });

  it('6 trellised tomatoes fit a 4 x 8 bed (4,320 of 4,608 sq in) where 6 untrellised ones only fit packed tight', () => {
    const bed = { lengthIn: 96, widthIn: 48 };
    const r = checkCapacity(bed, [{ crop: tomato, quantity: 6, trellised: true }], 'block');
    expect(r.percentTypical).toBe(93.8);
    expect(r.status).toBe('near');
  });
});

describe('vertical growing (UNH Intensive Vegetable Gardening)', () => {
  const vining = ['melons', 'peas', 'pumpkin', 'squash-winter', 'watermelon'];

  it('marks peas, melons, watermelon, winter squash and pumpkin as able to use a support, citing UNH', () => {
    for (const id of vining) expect(crop(id).support, id).toMatchObject({ need: 'optional', source: 'unh-rep634' });
  });

  it('says only melons, watermelon and winter squash need slings for their fruit', () => {
    const slings = file.crops.filter((c) => c.support?.fruitSling).map((c) => c.id).sort();
    expect(slings).toEqual(['melons', 'squash-winter', 'watermelon']);
  });

  it('has no cited trellis spacing for them, so trellising does not change the space they need', () => {
    for (const id of vining) {
      expect(crop(id).trellis, id).toBeUndefined();
      expect(footprintSqIn(crop(id), 'block', 'typical', true)).toBe(footprintSqIn(crop(id), 'block', 'typical'));
    }
  });

  it('rejects a fruitSling that is not true or false', () => {
    const melons = crop('melons');
    expect(validateCrop({ ...melons, support: { ...melons.support, fruitSling: 'yes' } }, known).join()).toMatch(/fruitSling/);
  });
});
