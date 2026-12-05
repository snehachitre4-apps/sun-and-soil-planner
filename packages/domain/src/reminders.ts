import { buildCountdown, frostDateFor, type PlantingTask, type PlantingTimeFile } from './calendar.ts';
import type { Crop } from './crops.ts';
import type { GardenSetup } from './garden.ts';
import { allPlantings } from './beds.ts';
import { everydayName, singularName } from './picker.ts';

/**
 * Phone reminders: from a saved garden, which planting tasks open today.
 * The same task titles are used on the plan's "When to plant" list.
 */

/** "Start pepper seeds indoors", "Thin carrots to 2 in apart". name: the crop's name as the app shows it. */
export function taskTitle(t: PlantingTask, name: string): string {
  const one = singularName(name);
  switch (t.kind) {
    case 'start-indoors':
      return `Start ${one} seeds indoors`;
    case 'harden-off':
      return `Harden off ${one} seedlings`;
    case 'plant-out':
      return t.method === 'slips' ? `Plant ${one} slips in the bed` : `Plant ${one} seedlings in the bed`;
    case 'sow':
      return t.method === 'seed-potato' ? 'Plant seed potatoes in the bed' : `Sow ${one} seeds in the bed`;
    case 'thin':
      return `Thin ${everydayName(name).toLowerCase()} to ${t.thinToIn} in apart`;
  }
}

export interface Reminder {
  title: string;
  body: string;
  /** Stable per garden, task and year, so a reminder is never sent twice. */
  tag: string;
}

/**
 * The reminder for one garden today, or null when nothing starts today (or the garden has no frost date).
 * today: YYYY-MM-DD. Only tasks whose window opens today, so each task is sent once, on its first good day.
 */
export function dueReminder(setup: GardenSetup, crops: readonly Crop[], file: PlantingTimeFile, today: string): Reminder | null {
  const frost = setup.climate?.station.lastSpring32F;
  // Every bed shares one frost date, so a crop grown in two beds is one job, not two.
  const cropIds = [...new Set(allPlantings(setup).map((p) => p.cropId))];
  if (!frost || cropIds.length === 0) return null;
  const byId = new Map(crops.map((c) => [c.id, c]));
  const inBed = cropIds.flatMap((id) => {
    const c = byId.get(id);
    return c ? [c] : [];
  });
  const { tasks } = buildCountdown(frostDateFor(frost, today), inBed, file);
  const due = tasks.filter((t) => t.from === today);
  if (due.length === 0) return null;
  const lines = due.map((t) => taskTitle(t, everydayName(byId.get(t.cropId)!.name)));
  return {
    title: due.length === 1 ? lines[0]! : `${due.length} garden jobs start today`,
    body: due.length === 1 ? 'Its window opens today. Open your plan for details.' : lines.join('\n'),
    tag: `sun-and-soil-${today}`
  };
}
