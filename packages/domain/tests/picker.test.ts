import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  POPULAR_PICKS,
  checkCapacity,
  everydayName,
  singularName,
  howToPlant,
  makeCustomCrop,
  parseCropFile,
  quantityStep,
  searchCrops,
  smallestFix,
  type Crop
} from '../src/index.ts';

const file = parseCropFile(JSON.parse(readFileSync(new URL('../../../data/crops.json', import.meta.url), 'utf8')));
const crop = (id: string): Crop => file.crops.find((c) => c.id === id)!;
const names = (list: { name: string }[]) => list.map((c) => c.name);
const bed4x8 = { lengthIn: 96, widthIn: 48 };

describe('popular picks', () => {
  it('are all real crops in the data file', () => {
    for (const id of POPULAR_PICKS) expect(crop(id), id).toBeDefined();
  });
});

describe('searchCrops', () => {
  it('finds a crop by the start of any word, in any order', () => {
    expect(names(searchCrops(file.crops, 'tom'))).toEqual(['Tomatillo', 'Tomato']);
    expect(names(searchCrops(file.crops, 'pole beans'))).toEqual(['Beans, pole']);
    expect(names(searchCrops(file.crops, 'MELON'))).toEqual(['Melons', 'Watermelon']);
  });

  it('accepts plurals people type', () => {
    expect(names(searchCrops(file.crops, 'tomatoes'))).toEqual(['Tomato']);
    expect(names(searchCrops(file.crops, 'beets'))).toEqual(['Beets']);
  });

  it('returns nothing for an empty search or an unknown crop', () => {
    expect(searchCrops(file.crops, '  ')).toEqual([]);
    expect(searchCrops(file.crops, 'zucchini')).toEqual([]);
  });
});

describe('picker labels', () => {
  it('says how each crop is usually planted, from MF315', () => {
    expect(howToPlant(crop('carrots'))).toBe('Sow seeds');
    expect(howToPlant(crop('peppers'))).toBe('Buy as small plants');
    expect(howToPlant(crop('cucumbers'))).toBe('Seeds or small plants');
    expect(howToPlant(crop('potatoes'))).toBe('Plant seed pieces');
  });

  it('writes names the way people say them', () => {
    expect(everydayName('Beans, pole')).toBe('Pole beans');
    expect(everydayName('Radish, spring')).toBe('Spring radish');
    expect(everydayName('Tomato')).toBe('Tomato');
    expect(everydayName('Onion (sets)')).toBe('Onion (sets)');
  });

  it('gives the word to put before "plant"', () => {
    expect(singularName('Tomato')).toBe('tomato');
    expect(singularName('Beans, pole')).toBe('pole bean');
    expect(singularName('Carrots')).toBe('carrot');
    expect(singularName('Potatoes')).toBe('potato');
    expect(singularName('Kale')).toBe('kale');
  });

  it('steps thickly sown crops by 10', () => {
    expect(quantityStep(crop('carrots'))).toBe(10);
    expect(quantityStep(crop('tomato'))).toBe(1);
  });
});

describe('makeCustomCrop ("your numbers")', () => {
  it('makes a crop with the spacing used both ways and no source', () => {
    const r = makeCustomCrop({ name: '  Thai  basil ', spacingIn: 10, height: 'short' }, new Set());
    expect(r).toEqual({
      ok: true,
      crop: {
        id: 'custom-thai-basil',
        name: 'Thai basil',
        custom: true,
        spacingInRowIn: { min: 10, max: 10 },
        spacingBetweenRowsIn: { min: 10, max: 10 },
        height: { class: 'short', source: null }
      }
    });
  });

  it('fits in the capacity check like any crop: 10 in spacing uses 100 sq in each', () => {
    const r = makeCustomCrop({ name: 'Basil', spacingIn: 10, height: 'short' }, new Set());
    if (!r.ok) throw new Error('expected ok');
    expect(checkCapacity(bed4x8, [{ crop: r.crop, quantity: 4 }], 'block').percentTypical).toBe(8.7); // 400 / 4,608
  });

  it('explains what is wrong', () => {
    const r = makeCustomCrop({ name: 'x', spacingIn: 0, height: 'giant' as never }, new Set());
    expect(r).toEqual({ ok: false, errors: ['Give it a name of 2 to 40 letters.', 'Spacing must be from 1 to 120 inches.', 'Pick tall, medium or short.'] });
    expect(makeCustomCrop({ name: 'basil', spacingIn: 10, height: 'short' }, new Set(['custom-basil']))).toEqual({
      ok: false,
      errors: ['You already have a crop with that name.']
    });
  });
});

describe('smallestFix', () => {
  it('returns null while the bed fits', () => {
    expect(smallestFix(bed4x8, [{ crop: crop('tomato'), quantity: 2 }], 'block')).toBeNull();
  });

  it('6 tomatoes in a 4 x 8 bed: remove 1, or trellis them', () => {
    // MF315 tomato in-row 24-36 in, typical 30 in: 900 sq in each, 5,400 of 4,608.
    expect(smallestFix(bed4x8, [{ crop: crop('tomato'), quantity: 6 }], 'block')).toEqual({
      kind: 'fewer', cropId: 'tomato', count: 1, overSqIn: 792, orTrellis: true
    });
  });

  it('prefers removing 1 big plant over many small ones', () => {
    const plantings = [{ crop: crop('tomato'), quantity: 5 }, { crop: crop('carrots'), quantity: 100 }];
    const fix = smallestFix(bed4x8, plantings, 'block');
    expect(fix).toMatchObject({ kind: 'fewer', cropId: 'tomato', count: 1 });
  });

  it('says to remove more when no single crop can make room', () => {
    const plantings = [{ crop: crop('tomato'), quantity: 1 }, { crop: crop('peppers'), quantity: 1 }, { crop: crop('squash-winter'), quantity: 1 }];
    expect(smallestFix({ lengthIn: 48, widthIn: 12 }, plantings, 'block')).toMatchObject({ kind: 'remove-more' });
  });
});
