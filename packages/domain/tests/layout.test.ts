import { describe, expect, it } from 'vitest';
import { bedOrientation, normalizeHeading, planLayout, type LayoutItem } from '../src/layout.ts';

const items: LayoutItem[] = [
  { cropId: 'lettuce', height: 'short' },
  { cropId: 'tomato', height: 'tall' },
  { cropId: 'peppers', height: 'medium' },
  { cropId: 'sweet-corn', height: 'tall' },
  { cropId: 'radish-spring', height: 'short' }
];

describe('bedOrientation', () => {
  it.each([
    [90, 'east-west'],
    [0, 'north-south'],
    [45, 'east-west'], // exactly on the boundary counts as east-west
    [135, 'east-west'],
    [44, 'north-south'],
    [136, 'north-south'],
    [270, 'east-west'], // same line as 90
    [180, 'north-south'],
    [-90, 'east-west']
  ] as const)('heading %i is %s', (heading, expected) => {
    expect(bedOrientation(heading)).toBe(expected);
  });

  it('rejects a heading that is not a number', () => {
    expect(() => normalizeHeading(Number.NaN)).toThrow(/heading/);
  });
});

describe('planLayout', () => {
  it('east-west bed: tall band on the north long side, short on the south', () => {
    const layout = planLayout(90, items);
    expect(layout.orientation).toBe('east-west');
    expect(layout.bandsRun).toBe('along-length');
    expect(layout.bands).toEqual([
      { height: 'tall', cropIds: ['tomato', 'sweet-corn'] },
      { height: 'medium', cropIds: ['peppers'] },
      { height: 'short', cropIds: ['lettuce', 'radish-spring'] }
    ]);
  });

  it('north-south bed: tall crops at the north end, bands across the width', () => {
    const layout = planLayout(10, items);
    expect(layout.orientation).toBe('north-south');
    expect(layout.bandsRun).toBe('across-width');
    expect(layout.bands[0]).toEqual({ height: 'tall', cropIds: ['tomato', 'sweet-corn'] });
  });

  it('places a trellised cucumber with the tall crops on the north side', () => {
    const layout = planLayout(90, [
      { cropId: 'lettuce', height: 'short' },
      { cropId: 'cucumbers', height: 'medium', trellised: true }
    ]);
    expect(layout.bands).toEqual([
      { height: 'tall', cropIds: ['cucumbers'] },
      { height: 'short', cropIds: ['lettuce'] }
    ]);
  });

  it('leaves out empty height classes', () => {
    const layout = planLayout(90, [{ cropId: 'carrots', height: 'short' }]);
    expect(layout.bands).toEqual([{ height: 'short', cropIds: ['carrots'] }]);
  });

  it('an empty bed has no bands', () => {
    expect(planLayout(90, []).bands).toEqual([]);
  });

  it('rejects an unknown height class', () => {
    expect(() => planLayout(90, [{ cropId: 'x', height: 'giant' as never }])).toThrow(/unknown height/);
  });
});
