import { describe, expect, it } from 'vitest';
import { addBed, allPlantings, applySetupPatch, cleanGardenSetup, defaultBedName, removeBed, renameBed, switchBed, MAX_BEDS, type GardenSetup } from '../src/index.ts';

const bed8x4 = { lengthIn: 96, widthIn: 48, orientation: 'east-west' as const };
const bed4x4 = { lengthIn: 48, widthIn: 48, orientation: 'east-west' as const };
const tomatoes = [{ cropId: 'tomato', quantity: 4, trellised: true }];
const lettuce = [{ cropId: 'lettuce', quantity: 8, trellised: false }];

describe('several beds', () => {
  it('turns an older one-bed garden into "Bed 1"', () => {
    const s = cleanGardenSetup({ zip: '66502', bed: bed8x4, plantings: tomatoes });
    expect(s.beds).toEqual([{ id: 'bed-1', name: 'Bed 1', bed: bed8x4, plantings: tomatoes }]);
    expect(s.activeBedId).toBe('bed-1');
    expect(s.bed).toEqual(bed8x4);
  });

  it('leaves a garden with no bed yet without a list', () => {
    expect(cleanGardenSetup({ zip: '66502' }).beds).toBeUndefined();
  });

  it('adds an empty bed, picks it, and keeps the first one as it was', () => {
    const one = cleanGardenSetup({ bed: bed8x4, plantings: tomatoes });
    const two = addBed(one, '  Patio  ')!;
    expect(two.beds!.map((b) => [b.id, b.name])).toEqual([['bed-1', 'Bed 1'], ['bed-2', 'Patio']]);
    expect(two.activeBedId).toBe('bed-2');
    expect(two.bed).toBeUndefined();
    expect(two.plantings).toBeUndefined();
    expect(two.beds![0]!.plantings).toEqual(tomatoes);
  });

  it('names a bed with no name "Bed N"', () => {
    const one = cleanGardenSetup({ bed: bed8x4 });
    expect(defaultBedName(one)).toBe('Bed 2');
    expect(addBed(one, '   ')!.beds![1]!.name).toBe('Bed 2');
  });

  it('saves bed answers to the picked bed only', () => {
    let s = addBed(cleanGardenSetup({ bed: bed8x4, plantings: tomatoes }), 'Patio')!;
    s = applySetupPatch(s, { bed: bed4x4 });
    s = applySetupPatch(s, { plantings: lettuce });
    expect(s.beds![1]).toEqual({ id: 'bed-2', name: 'Patio', bed: bed4x4, plantings: lettuce });
    expect(s.beds![0]!.plantings).toEqual(tomatoes);
    s = switchBed(s, 'bed-1');
    expect(s.bed).toEqual(bed8x4);
    expect(s.plantings).toEqual(tomatoes);
  });

  it('saves garden answers (ZIP) for every bed', () => {
    const s = applySetupPatch(addBed(cleanGardenSetup({ bed: bed8x4 }), 'Patio')!, { zip: '67202' });
    expect(s.zip).toBe('67202');
    expect(s.beds).toHaveLength(2);
  });

  it('ignores an unknown bed id', () => {
    const s = addBed(cleanGardenSetup({ bed: bed8x4 }), 'Patio')!;
    expect(switchBed(s, 'bed-9').activeBedId).toBe('bed-2');
  });

  it('renames, but never to an empty name', () => {
    const s = cleanGardenSetup({ bed: bed8x4 });
    expect(renameBed(s, 'bed-1', 'Back fence').beds![0]!.name).toBe('Back fence');
    expect(renameBed(s, 'bed-1', '  ').beds![0]!.name).toBe('Bed 1');
    expect(renameBed(s, 'bed-1', 'x'.repeat(50)).beds![0]!.name).toHaveLength(30);
  });

  it('removes a bed and picks the first one left, but never removes the last bed', () => {
    let s = addBed(cleanGardenSetup({ bed: bed8x4, plantings: tomatoes }), 'Patio')!;
    s = removeBed(s, 'bed-2');
    expect(s.beds!.map((b) => b.id)).toEqual(['bed-1']);
    expect(s.activeBedId).toBe('bed-1');
    expect(s.plantings).toEqual(tomatoes);
    expect(removeBed(s, 'bed-1').beds).toHaveLength(1);
  });

  it('gives a new bed an id that is not taken after a removal', () => {
    let s = addBed(addBed(cleanGardenSetup({ bed: bed8x4 }), 'B')!, 'C')!;
    s = removeBed(s, 'bed-2');
    s = addBed(s, 'D')!;
    expect(new Set(s.beds!.map((b) => b.id)).size).toBe(3);
  });

  it('stops at the most beds a garden keeps', () => {
    let s: GardenSetup = cleanGardenSetup({ bed: bed8x4 });
    for (let i = 1; i < MAX_BEDS; i++) s = addBed(s, `B${i}`)!;
    expect(s.beds).toHaveLength(MAX_BEDS);
    expect(addBed(s, 'one more')).toBeNull();
  });

  it('drops bad beds from a hand-edited copy and keeps the good ones', () => {
    const s = cleanGardenSetup({
      beds: [{ id: 'bed-1', name: 'A', bed: bed8x4 }, { id: 'nope', name: 'B' }, { id: 'bed-1', name: 'dupe' }, { id: 'bed-3', name: 7, bed: { lengthIn: 1 } }],
      activeBedId: 'bed-3'
    });
    expect(s.beds).toEqual([{ id: 'bed-1', name: 'A', bed: bed8x4 }, { id: 'bed-3', name: 'Bed 3' }]);
    expect(s.activeBedId).toBe('bed-3');
    expect(s.bed).toBeUndefined();
  });

  it('lists every planting in every bed', () => {
    const s = applySetupPatch(addBed(cleanGardenSetup({ bed: bed8x4, plantings: tomatoes }), 'Patio')!, { plantings: lettuce });
    expect(allPlantings(s).map((p) => p.cropId)).toEqual(['tomato', 'lettuce']);
  });
});
