import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addDays, buildCountdown, dueReminder, parseCropFile, parsePlantingTimeFile, taskTitle, type GardenSetup } from '../src/index.ts';

const crops = parseCropFile(JSON.parse(readFileSync(new URL('../../../data/crops.json', import.meta.url), 'utf8'))).crops;
const file = parsePlantingTimeFile(
  JSON.parse(readFileSync(new URL('../../../data/planting-times.json', import.meta.url), 'utf8')),
  new Set(crops.map((c) => c.id))
);
const station = { stationId: 'X', name: 'MANHATTAN', state: 'KS', elevationFt: 1000, lat: 39.2, lon: -96.6, lastSpring32F: '04-15', firstFall32F: '10-18', frostFree: false };
const setup = (cropIds: string[]): GardenSetup =>
  ({
    climate: { zip: '66502', zone: null, location: { lat: 39.2, lon: -96.6 }, station, stationDistanceMi: 3 },
    plantings: cropIds.map((cropId) => ({ cropId, quantity: 1, trellised: false }))
  }) as GardenSetup;

const tomatoStart = () => {
  const tomato = crops.find((c) => c.id === 'tomato')!;
  return buildCountdown('2027-04-15', [tomato], file).tasks.find((t) => t.kind === 'start-indoors')!;
};

describe('dueReminder', () => {
  it('reminds on the day a task window opens, and not the day after', () => {
    const start = tomatoStart();
    const r = dueReminder(setup(['tomato']), crops, file, start.from);
    expect(r).toEqual({ title: 'Start tomato seeds indoors', body: 'Its window opens today. Open your plan for details.', tag: `sun-and-soil-${start.from}` });
    expect(dueReminder(setup(['tomato']), crops, file, addDays(start.from, 1))).toBe(null);
  });

  it('covers every bed, and a crop in two beds is one job', () => {
    const start = tomatoStart();
    const g = setup([]);
    g.beds = [
      { id: 'bed-1', name: 'A', plantings: [{ cropId: 'lettuce', quantity: 4, trellised: false }] },
      { id: 'bed-2', name: 'B', plantings: [{ cropId: 'tomato', quantity: 2, trellised: false }] },
      { id: 'bed-3', name: 'C', plantings: [{ cropId: 'tomato', quantity: 1, trellised: false }] }
    ];
    g.activeBedId = 'bed-1';
    expect(dueReminder(g, crops, file, start.from)?.title).toBe('Start tomato seeds indoors');
  });

  it('lists several jobs that start the same day', () => {
    // Find a day where two crops in the bed both open a task.
    const ids = ['tomato', 'peppers', 'eggplant', 'lettuce', 'broccoli', 'cabbage'];
    const all = buildCountdown('2027-04-15', ids.map((id) => crops.find((c) => c.id === id)!), file).tasks;
    const day = all.find((t) => all.filter((u) => u.from === t.from).length > 1)!.from;
    const r = dueReminder(setup(ids), crops, file, day)!;
    expect(r.title).toMatch(/^\d+ garden jobs start today$/);
    expect(r.body.split('\n').length).toBeGreaterThan(1);
  });

  it('stays quiet without a frost date or crops', () => {
    expect(dueReminder({}, crops, file, '2027-03-01')).toBe(null);
    expect(dueReminder(setup([]), crops, file, '2027-03-01')).toBe(null);
  });
});

describe('taskTitle', () => {
  it('uses plain, singular words', () => {
    expect(taskTitle(tomatoStart(), 'Tomatoes')).toBe('Start tomato seeds indoors');
    expect(taskTitle({ cropId: 'carrots', kind: 'thin', from: '', to: '', thinToIn: 2, source: '' }, 'Carrots')).toBe('Thin carrots to 2 in apart');
  });
});
