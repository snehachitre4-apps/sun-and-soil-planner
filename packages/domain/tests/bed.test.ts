import { describe, expect, it } from 'vitest';
import {
  BED_PRESETS,
  bedAreaSqFt,
  compassPoint,
  headingFromOrientation,
  bedSizeLabel,
  checkBedSize,
  feetInchesLabel,
  headingFor,
  bedOrientation,
  parseFeetInches
} from '../src/index.ts';

describe('bed presets', () => {
  it('offers 4 x 8, 4 x 4 and 3 x 6 ft, long side first', () => {
    expect(BED_PRESETS.map((p) => bedSizeLabel(p))).toEqual(['4 × 8 ft', '4 × 4 ft', '3 × 6 ft']);
    expect(BED_PRESETS.map((p) => bedAreaSqFt(p))).toEqual([32, 16, 18]);
  });
});

describe('parseFeetInches', () => {
  it('reads feet, inches, or both', () => {
    expect(parseFeetInches('8', '')).toEqual({ ok: true, inches: 96 });
    expect(parseFeetInches('8', '6')).toEqual({ ok: true, inches: 102 });
    expect(parseFeetInches('', '30')).toMatchObject({ ok: false });
    expect(parseFeetInches('', '11')).toEqual({ ok: true, inches: 11 });
    expect(parseFeetInches(' 2.5 ', '')).toEqual({ ok: true, inches: 30 });
  });

  it('explains what is wrong', () => {
    expect(parseFeetInches('', '')).toEqual({ ok: false, error: 'Enter feet, inches, or both.' });
    expect(parseFeetInches('eight', '')).toMatchObject({ ok: false, error: expect.stringMatching(/numbers only/) });
    expect(parseFeetInches('-4', '')).toMatchObject({ ok: false });
    expect(parseFeetInches('4', '12')).toMatchObject({ ok: false, error: expect.stringMatching(/under 12/) });
  });
});

describe('checkBedSize', () => {
  it('puts the long side first, so 8 x 4 and 4 x 8 are the same bed', () => {
    expect(checkBedSize(48, 96)).toEqual({ ok: true, bed: { lengthIn: 96, widthIn: 48 } });
    expect(checkBedSize(96, 48)).toEqual({ ok: true, bed: { lengthIn: 96, widthIn: 48 } });
  });

  it('keeps the same 1 ft to 100 ft limits as the API', () => {
    expect(checkBedSize(12, 1200)).toMatchObject({ ok: true });
    expect(checkBedSize(11, 48)).toEqual({ ok: false, errors: ['Each side must be at least 1 ft.'] });
    expect(checkBedSize(48, 1201)).toEqual({ ok: false, errors: ['Each side must be 100 ft or less.'] });
    expect(checkBedSize(6, 9)).toEqual({ ok: false, errors: ['Each side must be at least 1 ft.'] });
    expect(checkBedSize(Number.NaN, 48)).toEqual({ ok: false, errors: ['Each side needs a size.'] });
  });
});

describe('labels', () => {
  it('writes feet and inches the way people say them', () => {
    expect(feetInchesLabel(96)).toBe('8 ft');
    expect(feetInchesLabel(102)).toBe('8 ft 6 in');
    expect(feetInchesLabel(9)).toBe('9 in');
    expect(bedSizeLabel({ lengthIn: 102, widthIn: 48 })).toBe('4 ft × 8 ft 6 in');
    expect(bedAreaSqFt({ lengthIn: 102, widthIn: 48 })).toBe(34);
  });
});

describe('direction', () => {
  it('turns the choice into the heading the layout rules read back the same way', () => {
    expect(headingFor('east-west')).toBe(90);
    expect(headingFor('north-south')).toBe(0);
    expect(bedOrientation(headingFor('east-west'))).toBe('east-west');
    expect(bedOrientation(headingFor('north-south'))).toBe('north-south');
  });
});

describe('phone compass', () => {
  it('uses the iOS compass heading as is', () => {
    expect(headingFromOrientation({ alpha: 10, webkitCompassHeading: 92.4 })).toBe(92);
  });

  it('turns an absolute Android alpha into a clockwise heading', () => {
    expect(headingFromOrientation({ alpha: 270, absolute: true })).toBe(90);
    expect(headingFromOrientation({ alpha: 0, absolute: true })).toBe(0);
    expect(headingFromOrientation({ alpha: 359.6, absolute: true })).toBe(0);
  });

  it('refuses a reading that is not tied to north', () => {
    expect(headingFromOrientation({ alpha: 120, absolute: false })).toBeNull();
    expect(headingFromOrientation({ alpha: null, absolute: true })).toBeNull();
  });

  it('names the nearest compass point', () => {
    expect([0, 44, 87, 135, 181, 225, 268, 315, 350].map(compassPoint)).toEqual(
      ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north']
    );
  });

  it('a bed measured at 70 degrees counts as east to west, at 20 degrees as north to south', () => {
    expect(bedOrientation(70)).toBe('east-west');
    expect(bedOrientation(20)).toBe('north-south');
    expect(bedOrientation(250)).toBe('east-west'); // the same line, measured from the other end
  });
});
