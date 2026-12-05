import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkSeed, importSeedsCsv, matchCrop, parseCropFile, seedKey, seedsToCsv } from '../src/index.ts';

const crops = parseCropFile(JSON.parse(readFileSync(new URL('../../../data/crops.json', import.meta.url), 'utf8'))).crops;
const YEAR = 2026;
const ok = { cropId: 'tomato', cropName: 'Tomato', variety: 'Sungold', status: 'have', favourite: true, packets: 2, packetYear: 2025, notes: '' };

describe('checkSeed', () => {
  it('accepts and tidies a seed', () => {
    expect(checkSeed({ ...ok, cropName: '  Tomato ', variety: 'Sun   gold' }, YEAR)).toEqual({ ok: true, seed: { ...ok, variety: 'Sun gold' } });
  });

  it('defaults to "have", no packets and no year', () => {
    const r = checkSeed({ cropName: 'Kale' }, YEAR);
    expect(r).toEqual({ ok: true, seed: { cropId: null, cropName: 'Kale', variety: '', status: 'have', favourite: false, packets: null, packetYear: null, notes: '' } });
  });

  it('explains every problem in plain words', () => {
    const r = checkSeed({ cropName: '', status: 'maybe', packets: 1.5, packetYear: 2030 }, YEAR);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toHaveLength(4);
  });

  it('drops a crop id that is not a simple id', () => {
    const r = checkSeed({ ...ok, cropId: '<script>' }, YEAR);
    expect(r.ok && r.seed.cropId).toBeNull();
  });
});

describe('matchCrop', () => {
  it('matches plurals and everyday names', () => {
    expect(matchCrop(crops, 'tomatoes')?.id).toBe('tomato');
    expect(matchCrop(crops, 'Pole beans')?.id).toBe('beans-pole');
    expect(matchCrop(crops, 'carrot')?.id).toBe('carrots');
    expect(matchCrop(crops, 'dragon fruit')).toBeNull();
  });
});

describe('CSV import and export', () => {
  it('reads columns in any order, matches crops, and reports skipped rows', () => {
    const csv = 'Variety,Crop,Status,Favorite,Packets,Year,Notes\r\nSungold,tomatoes,have,yes,2,2025,"From Ana, sweet"\r\nBlue Lake,Pole beans,wishlist,,,,\r\n,,,,,,\r\nX,Okra,maybe,,,,\r\nY,Lemon balm,want,,,1980,\r\n';
    const r = importSeedsCsv(csv, crops, YEAR);
    expect(r.seeds).toEqual([
      { cropId: 'tomato', cropName: 'Tomato', variety: 'Sungold', status: 'have', favourite: true, packets: 2, packetYear: 2025, notes: 'From Ana, sweet' },
      { cropId: 'beans-pole', cropName: 'Pole beans', variety: 'Blue Lake', status: 'want', favourite: false, packets: null, packetYear: null, notes: '' }
    ]);
    expect(r.skipped.map((s) => s.row)).toEqual([5, 6]);
  });

  it('keeps crops our guides do not have, with no crop id', () => {
    const r = importSeedsCsv('crop\nLemon balm\n', crops, YEAR);
    expect(r.seeds[0]).toMatchObject({ cropId: null, cropName: 'Lemon balm' });
  });

  it('says what is wrong when there is no crop column', () => {
    expect(importSeedsCsv('name2,variety\nx,y\n', crops, YEAR).skipped[0]!.reason).toMatch(/No "crop" column/);
  });

  it('round-trips through export, quoting commas and blocking spreadsheet formulas', () => {
    const seeds = [{ ...ok, notes: 'Sweet, early' }, { ...ok, cropName: 'Kale', cropId: 'kale', variety: '=HYPERLINK("x")', favourite: false, packets: null, packetYear: null, status: 'want' as const }];
    const csv = seedsToCsv(seeds as never);
    expect(csv).toContain('"Sweet, early"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    const back = importSeedsCsv(csv, crops, YEAR).seeds;
    expect(back[0]).toEqual(seeds[0]);
    expect(back[1]!.variety).toBe(`'=HYPERLINK("x")`);
  });

  it('treats the same crop and variety as one seed', () => {
    expect(seedKey({ cropName: 'Tomato', variety: 'Sungold' })).toBe(seedKey({ cropName: 'tomato', variety: 'SUNGOLD' }));
  });
});
