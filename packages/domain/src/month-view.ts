import { addDays, daysBetween, type PlantingTask } from './calendar.ts';

/**
 * The Calendar tab's month view: a normal month grid (weeks start on Sunday) with each planting
 * window drawn as a bar across its days. Pure date math on "YYYY-MM-DD" strings, so it is the same
 * in every time zone.
 */

export interface MonthBar {
  task: PlantingTask;
  /** First and last day column the bar covers this week, 1 (Sunday) to 7 (Saturday). */
  fromCol: number;
  toCol: number;
  /** Stacking row inside the week, from 0, so bars never overlap. */
  lane: number;
  /** True when the window started in an earlier week or month (the label repeats so each week reads alone). */
  continued: boolean;
}

export interface MonthWeek {
  /** Seven days, Sunday first; days outside the month are null. */
  days: (string | null)[];
  bars: MonthBar[];
}

/** "2027-02" style key for a month. */
export type MonthKey = `${number}-${string}`;

const pad = (n: number) => String(n).padStart(2, '0');
const monthStart = (key: string) => `${key}-01`;
const daysInMonth = (key: string) => {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Every month from the first task's window to the last one's, in order. */
export function taskMonths(tasks: readonly PlantingTask[]): string[] {
  if (!tasks.length) return [];
  const first = tasks.reduce((a, t) => (t.from < a ? t.from : a), tasks[0]!.from).slice(0, 7);
  const last = tasks.reduce((a, t) => (t.to > a ? t.to : a), tasks[0]!.to).slice(0, 7);
  const out: string[] = [];
  let [y, m] = first.split('-').map(Number) as [number, number];
  for (let key = first; key <= last; ) {
    out.push(key);
    m += 1;
    if (m > 12) [y, m] = [y + 1, 1];
    key = `${y}-${pad(m)}`;
  }
  return out;
}

/** The month to open on: today's month when it has planting jobs ahead or in it, else the first month with any. */
export function startMonth(tasks: readonly PlantingTask[], today: string): string | null {
  const months = taskMonths(tasks);
  if (!months.length) return null;
  const now = today.slice(0, 7);
  if (months.includes(now)) return now;
  return now < months[0]! ? months[0]! : months[months.length - 1]!;
}

/** Tasks whose window touches the month, earliest first. */
export function tasksInMonth(tasks: readonly PlantingTask[], key: string): PlantingTask[] {
  const from = monthStart(key);
  const to = `${key}-${pad(daysInMonth(key))}`;
  return tasks.filter((t) => t.from <= to && t.to >= from).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

/** The month as weeks of days, with each task's window cut to the month and to each week. */
export function monthWeeks(tasks: readonly PlantingTask[], key: string): MonthWeek[] {
  const first = monthStart(key);
  const last = `${key}-${pad(daysInMonth(key))}`;
  const inMonth = tasksInMonth(tasks, key);
  const weeks: MonthWeek[] = [];
  for (let start = addDays(first, -weekday(first)); start <= last; start = addDays(start, 7)) {
    const end = addDays(start, 6);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i);
      return d >= first && d <= last ? d : null;
    });
    const laneEnds: number[] = [];
    const bars: MonthBar[] = [];
    for (const task of inMonth) {
      const a = [task.from, start, first].sort().at(-1)!;
      const b = [task.to, end, last].sort()[0]!;
      if (a > b) continue;
      const fromCol = daysBetween(start, a) + 1;
      const toCol = daysBetween(start, b) + 1;
      let lane = 0;
      while (laneEnds[lane] !== undefined && laneEnds[lane]! >= fromCol) lane++;
      laneEnds[lane] = toCol;
      bars.push({ task, fromCol, toCol, lane, continued: task.from < a });
    }
    weeks.push({ days, bars });
  }
  return weeks;
}
