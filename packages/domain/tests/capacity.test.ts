import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkCapacity, footprintSqIn, parseCropFile, remainingFit, type Crop } from '../src/index.ts';

const file = parseCropFile(JSON.parse(readFileSync(new URL('../../../data/crops.json', import.meta.url), 'utf8')));
const crop = (id: string): Crop => file.crops.find((c) => c.id === id)!;
const tomato = crop('tomato'); // in-row 24-36, between rows 36-48
const lettuce = crop('lettuce'); // in-row 4-12
const squash = crop('squash-winter'); // in-row 48-60

// A 4 x 8 ft raised bed = 48 x 96 in = 4,608 sq in. Every expected number below is worked by hand.
const bed = { lengthIn: 96, widthIn: 48 };

describe('footprintSqIn', () => {
  it('uses in-row spacing both ways for block style', () => {
    expect(footprintSqIn(tomato, 'block', 'typical')).toBe(900); // 30 x 30
    expect(footprintSqIn(tomato, 'block', 'tightest')).toBe(576); // 24 x 24
  });

  it('uses in-row times between-row spacing for row style', () => {
    expect(footprintSqIn(tomato, 'rows', 'typical')).toBe(1260); // 30 x 42
    expect(footprintSqIn(tomato, 'rows', 'tightest')).toBe(864); // 24 x 36
  });
});

describe('checkCapacity', () => {
  it('4 tomatoes in a 4 x 8 bed is ok: 3,600 of 4,608 sq in', () => {
    const r = checkCapacity(bed, [{ crop: tomato, quantity: 4 }], 'block');
    expect(r.bedAreaSqIn).toBe(4608);
    expect(r.percentTypical).toBe(78.1);
    expect(r.percentTightest).toBe(50);
    expect(r.status).toBe('ok');
  });

  it('4 tomatoes + 8 lettuce stays ok at 89.2%, and 10 lettuce tips it to near-full', () => {
    expect(checkCapacity(bed, [{ crop: tomato, quantity: 4 }, { crop: lettuce, quantity: 8 }], 'block').percentTypical).toBe(89.2);
    const r = checkCapacity(bed, [{ crop: tomato, quantity: 4 }, { crop: lettuce, quantity: 10 }], 'block');
    expect(r.percentTypical).toBe(92); // 3,600 + 640 = 4,240
    expect(r.status).toBe('near');
  });

  it('6 tomatoes only fit at tighter spacing', () => {
    const r = checkCapacity(bed, [{ crop: tomato, quantity: 6 }], 'block');
    expect(r.percentTypical).toBe(117.2); // 5,400
    expect(r.percentTightest).toBe(75); // 3,456
    expect(r.status).toBe('tight');
  });

  it('10 tomatoes do not fit even at the tightest spacing', () => {
    expect(checkCapacity(bed, [{ crop: tomato, quantity: 10 }], 'block').status).toBe('over'); // 5,760 > 4,608
  });

  it('row style needs more room for the same 4 tomatoes', () => {
    const r = checkCapacity(bed, [{ crop: tomato, quantity: 4 }], 'rows');
    expect(r.percentTypical).toBe(109.4); // 5,040
    expect(r.status).toBe('tight');
  });

  it('flags a crop whose tightest spacing is wider than the bed', () => {
    const narrow = { lengthIn: 96, widthIn: 36 };
    const r = checkCapacity(narrow, [{ crop: squash, quantity: 1 }], 'block');
    expect(r.plantings[0]?.tooWide).toBe(true); // needs 48 in, bed is 36 in wide
  });

  it('an empty bed is 0% and ok', () => {
    expect(checkCapacity(bed, [], 'block')).toMatchObject({ percentTypical: 0, status: 'ok' });
  });

  it('rejects impossible beds and quantities', () => {
    expect(() => checkCapacity({ lengthIn: 96, widthIn: 0 }, [], 'block')).toThrow(/widthIn/);
    expect(() => checkCapacity(bed, [{ crop: tomato, quantity: 0 }], 'block')).toThrow(/quantity/);
    expect(() => checkCapacity(bed, [{ crop: tomato, quantity: 1.5 }], 'block')).toThrow(/quantity/);
  });
});

describe('remainingFit', () => {
  it('an empty 4 x 8 bed fits 5 tomatoes at typical spacing (4,608 / 900)', () => {
    expect(remainingFit(bed, [], tomato, 'block')).toBe(5);
  });

  it('after 4 tomatoes, 15 lettuce still fit (1,008 / 64)', () => {
    expect(remainingFit(bed, [{ crop: tomato, quantity: 4 }], lettuce, 'block')).toBe(15);
  });

  it('a full bed fits none', () => {
    expect(remainingFit(bed, [{ crop: tomato, quantity: 6 }], lettuce, 'block')).toBe(0);
  });
});
