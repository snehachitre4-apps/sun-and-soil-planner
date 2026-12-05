import { describe, expect, it } from 'vitest';
import { cleanGardenSetup, MAX_GARDEN_ITEMS } from '../src/index.ts';

describe('cleanGardenSetup', () => {
  it('keeps a valid garden', () => {
    const g = {
      zip: '66502',
      bed: { lengthIn: 96, widthIn: 48, orientation: 'east-west' },
      plantings: [{ cropId: 'tomato', quantity: 2, trellised: false }],
      helpers: [{ plantId: 'basil', quantity: 2 }, { plantId: 'thyme', quantity: 1, spacingIn: 12 }]
    };
    const { zip, ...bedParts } = g;
    expect(cleanGardenSetup(g)).toEqual({ ...g, zip, beds: [{ id: 'bed-1', name: 'Bed 1', ...bedParts }], activeBedId: 'bed-1' });
  });

  it('drops bad parts and extra fields instead of failing', () => {
    const g = cleanGardenSetup({
      zip: '6650',
      bed: { lengthIn: 5, widthIn: 48, orientation: 'east-west' },
      plantings: [{ cropId: 'tomato', quantity: 0, trellised: false }, { cropId: 'kale', quantity: 3, trellised: false, extra: 'x' }],
      helpers: [{ plantId: 'thyme', quantity: 1, spacingIn: 500 }],
      admin: true
    });
    const plantings = [{ cropId: 'kale', quantity: 3, trellised: false }];
    expect(g).toEqual({ plantings, helpers: [], beds: [{ id: 'bed-1', name: 'Bed 1', plantings, helpers: [] }], activeBedId: 'bed-1' });
  });

  it('accepts nothing that is not an object, and caps long lists', () => {
    expect(cleanGardenSetup('hello')).toEqual({});
    expect(cleanGardenSetup([1, 2])).toEqual({});
    const many = Array.from({ length: 500 }, () => ({ cropId: 'kale', quantity: 1, trellised: false }));
    expect(cleanGardenSetup({ plantings: many }).plantings).toHaveLength(MAX_GARDEN_ITEMS);
  });
});
