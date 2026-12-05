import { describe, expect, it } from 'vitest';
import { careKey, checkCareEntry, harvestTotals, sortLog, TASK_TO_CARE, type CareEntryInput } from '../src/index.ts';

const today = '2026-06-15';
const base = { date: '2026-06-10', kind: 'harvested', cropId: 'tomato', cropName: 'Tomato', amount: 2, unit: 'lb', note: '' };

describe('checkCareEntry', () => {
  it('accepts a harvest with an amount', () => {
    const c = checkCareEntry(base, today);
    expect(c).toEqual({ ok: true, entry: { ...base } });
  });

  it('rejects future dates, bad dates and dates before 2000', () => {
    for (const date of ['2026-06-16', '2026-02-30', 'June 1', '1999-12-31']) expect(checkCareEntry({ ...base, date }, today).ok).toBe(false);
    expect(checkCareEntry({ ...base, date: today }, today).ok).toBe(true);
  });

  it('needs a crop for crop steps, but not for watering the whole garden', () => {
    expect(checkCareEntry({ ...base, kind: 'thinned', cropName: '', amount: null }, today)).toMatchObject({ ok: false, errors: ['Say which crop.'] });
    const w = checkCareEntry({ date: today, kind: 'watered', cropId: 'tomato', cropName: '', note: '1 inch' }, today);
    expect(w).toEqual({ ok: true, entry: { date: today, kind: 'watered', cropId: null, cropName: '', amount: null, unit: null, note: '1 inch' } });
  });

  it('keeps amounts for harvests only, and checks units', () => {
    const w = checkCareEntry({ ...base, kind: 'watered' }, today);
    expect(w.ok && w.entry.amount).toBe(null);
    expect(checkCareEntry({ ...base, unit: 'kg' }, today).ok).toBe(false);
    expect(checkCareEntry({ ...base, amount: 0 }, today).ok).toBe(false);
    expect(checkCareEntry({ ...base, amount: 2.5, unit: 'count' }, today).ok).toBe(false);
    const c = checkCareEntry({ ...base, amount: '1.234' }, today);
    expect(c.ok && c.entry.amount).toBe(1.23);
  });

  it('rejects an unknown kind and a long note', () => {
    expect(checkCareEntry({ ...base, kind: 'dug' }, today).ok).toBe(false);
    expect(checkCareEntry({ ...base, note: 'x'.repeat(501) }, today).ok).toBe(false);
  });
});

describe('harvestTotals', () => {
  it('adds pounds and ounces together and counts separately, per crop', () => {
    const log = [
      { ...base, amount: 2, unit: 'lb' },
      { ...base, amount: 8, unit: 'oz' },
      { ...base, cropName: 'tomato', amount: null, unit: null },
      { ...base, cropId: 'cucumbers', cropName: 'Cucumbers', amount: 12, unit: 'count' },
      { ...base, kind: 'watered', amount: null, unit: null }
    ] as CareEntryInput[];
    expect(harvestTotals(log)).toEqual([
      { cropName: 'Tomato', cropId: 'tomato', lb: 2.5, count: 0, picks: 3 },
      { cropName: 'Cucumbers', cropId: 'cucumbers', lb: 0, count: 12, picks: 1 }
    ]);
  });
});

describe('sortLog and keys', () => {
  it('puts the newest day first', () => {
    const log = [
      { ...base, date: '2026-05-01', kind: 'sowed' },
      { ...base, date: '2026-06-01' },
      { ...base, date: '2026-06-01', kind: 'thinned' }
    ] as CareEntryInput[];
    expect(sortLog(log).map((e) => `${e.date} ${e.kind}`)).toEqual(['2026-06-01 harvested', '2026-06-01 thinned', '2026-05-01 sowed']);
  });

  it('maps every countdown task to a log kind, and spots duplicates', () => {
    expect(Object.values(TASK_TO_CARE)).toEqual(['started-indoors', 'hardened-off', 'planted', 'sowed', 'thinned']);
    expect(careKey(base as CareEntryInput)).toBe(careKey({ ...base, cropName: 'TOMATO' } as CareEntryInput));
  });
});
