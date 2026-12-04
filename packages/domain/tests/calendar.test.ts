import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCountdown, frostDateFor, parsePlantingTimeFile, parseCropFile, thisWeek, toIcs, upcoming, type CountdownCrop } from '../src/index.ts';

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../data/${name}`, import.meta.url), 'utf8'));
const crops = parseCropFile(read('crops.json'));
const cropIds = new Set(crops.crops.map((c) => c.id));
const raw = read('planting-times.json');
const times = parsePlantingTimeFile(raw, cropIds);
const crop = (id: string): CountdownCrop => crops.crops.find((c) => c.id === id)!;

describe('data/planting-times.json', () => {
  it('cites every timing with a real link', () => {
    for (const t of times.times) expect(times.sources[t.source]?.url, t.crop).toMatch(/^https:\/\//);
    expect(times.sources[times.hardenOff.source]?.url).toMatch(/^https:/);
    expect(times.sources[times.thinning.source]?.url).toMatch(/^https:/);
  });

  it('rejects an unknown crop, a missing timing and an unlisted source', () => {
    const one = (t: object) => ({ ...raw, times: [t] });
    expect(() => parsePlantingTimeFile(one({ crop: 'zucchini', sow: { method: 'seed', soilTempF: 70 }, source: 'unh-when-to-plant' }), cropIds)).toThrow(/unknown crop/);
    expect(() => parsePlantingTimeFile(one({ crop: 'tomato', source: 'unh-when-to-plant' }), cropIds)).toThrow(/plantOut or sow/);
    expect(() => parsePlantingTimeFile(one({ crop: 'tomato', sow: { method: 'seed', soilTempF: 70 }, source: 'blog' }), cropIds)).toThrow(/not listed/);
  });
});

describe('frostDateFor', () => {
  it('plans for next spring in December and this spring before the frost', () => {
    expect(frostDateFor('04-15', '2026-12-04')).toBe('2027-04-15');
    expect(frostDateFor('04-15', '2027-02-01')).toBe('2027-04-15');
    expect(frostDateFor('04-15', '2027-05-10')).toBe('2027-04-15');
    expect(frostDateFor('04-15', '2027-05-20')).toBe('2028-04-15');
  });
});

describe('buildCountdown', () => {
  const frost = '2027-04-15';

  it('gives tomatoes a seedling path: start indoors, harden off, plant out', () => {
    const c = buildCountdown(frost, [crop('tomato')], times);
    const by = Object.fromEntries(c.tasks.map((t) => [t.kind, t]));
    expect(by['plant-out']).toMatchObject({ from: '2027-04-22', to: '2027-04-29' }); // 1-2 weeks after
    expect(by['start-indoors']).toMatchObject({ from: '2027-02-25', to: '2027-03-18' }); // 6-8 weeks before
    expect(by['harden-off']).toMatchObject({ from: '2027-04-12', to: '2027-04-22' }); // 7-10 days before
  });

  it('sows radishes before the frost and adds a thinning task with the cited spacing', () => {
    const c = buildCountdown(frost, [crop('radish-spring')], times);
    expect(c.tasks.map((t) => t.kind)).toEqual(['sow', 'thin']);
    expect(c.tasks[0]).toMatchObject({ from: '2027-03-18', to: '2027-04-01' });
    expect(c.tasks[1]!.thinToIn).toBe(crop('radish-spring').spacingInRowIn.min);
  });

  it('never adds thinning for bush beans or transplants', () => {
    const kinds = buildCountdown(frost, [crop('beans-bush'), crop('peppers')], times).tasks.map((t) => t.kind);
    expect(kinds).not.toContain('thin');
  });

  it('keeps soil temperature, words-only and missing timings as notes, not dates', () => {
    const c = buildCountdown(frost, [crop('carrots'), crop('peas'), crop('okra')], times);
    expect(c.tasks).toEqual([]);
    expect(c.notes.map((n) => [n.cropId, n.kind])).toEqual([['carrots', 'soil-temp'], ['peas', 'words'], ['okra', 'no-timing']]);
  });
});

describe('thisWeek and upcoming', () => {
  const c = buildCountdown('2027-04-15', [crop('tomato'), crop('radish-spring')], times);
  it('finds tasks whose window touches the next 7 days', () => {
    expect(thisWeek(c.tasks, '2027-03-10').map((t) => `${t.cropId}:${t.kind}`)).toEqual(['tomato:start-indoors']);
    expect(thisWeek(c.tasks, '2027-03-15').map((t) => t.kind).sort()).toEqual(['sow', 'start-indoors']);
  });
  it('drops tasks that have ended', () => {
    expect(upcoming(c.tasks, '2027-04-23').map((t) => t.kind).sort()).toEqual(['plant-out', 'thin']);
  });
});

describe('toIcs', () => {
  it('writes all-day events with an end date the day after, escaped text and CRLF lines', () => {
    const ics = toIcs([{ uid: 'a@sun-and-soil', from: '2027-04-22', to: '2027-04-29', title: 'Plant out tomatoes', description: 'Tomato, 2 plants; see guide' }], '20261204T000000Z');
    expect(ics).toContain('DTSTART;VALUE=DATE:20270422\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270430\r\n');
    expect(ics).toContain('DESCRIPTION:Tomato\\, 2 plants\; see guide');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
});
