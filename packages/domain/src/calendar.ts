import type { Source } from './crops.ts';

/**
 * Planting countdowns from the average last spring frost (data/planting-times.json).
 * Weeks are counted from the frost date: negative = before, positive = after, 0 = on or after it.
 * Dates are plain "YYYY-MM-DD" strings worked out in UTC, so time zones never shift a day.
 */

export interface WeekRange {
  min: number;
  max: number;
}

export interface SowTiming {
  method: 'seed' | 'seed-potato';
  weeksFromLastFrost?: WeekRange;
  /** The guide says to sow when the soil reaches this temperature, with no date. */
  soilTempF?: number;
  /** A timing the guide gives in words only, like "As soon as the soil thaws". */
  note?: string;
}

export interface PlantOutTiming {
  method: 'transplant' | 'slips';
  weeksFromLastFrost: WeekRange;
}

export interface PlantingTime {
  crop: string;
  plantOut?: PlantOutTiming;
  /** Weeks indoors from sowing to a plant ready to set out. */
  startIndoorsWeeks?: WeekRange;
  sow?: SowTiming;
  source: string;
}

export interface PlantingTimeFile {
  sources: Record<string, Source>;
  hardenOff: { daysBefore: WeekRange; source: string };
  thinning: { weeksAfterSowing: WeekRange; crops: string[]; noThinning: string[]; source: string };
  times: PlantingTime[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isRange = (v: unknown, lo: number, hi: number): v is WeekRange =>
  isRecord(v) && Number.isInteger(v.min) && Number.isInteger(v.max) && (v.min as number) <= (v.max as number) && (v.min as number) >= lo && (v.max as number) <= hi;

/** Validates planting-times.json against the known crop ids, or throws listing every problem. */
export function parsePlantingTimeFile(input: unknown, cropIds: ReadonlySet<string>): PlantingTimeFile {
  if (!isRecord(input) || !isRecord(input.sources) || !Array.isArray(input.times) || !isRecord(input.hardenOff) || !isRecord(input.thinning))
    throw new Error('planting time file needs "sources", "hardenOff", "thinning" and "times"');
  const sources = new Set(Object.keys(input.sources));
  const errors: string[] = [];
  const sourced = (at: string, s: unknown) => {
    if (typeof s !== 'string' || !sources.has(s)) errors.push(`${at}: source "${String(s)}" is not listed`);
  };

  if (!isRange(input.hardenOff.daysBefore, 1, 30)) errors.push('hardenOff: daysBefore must be a range of days');
  sourced('hardenOff', input.hardenOff.source);
  const t = input.thinning;
  if (!isRange(t.weeksAfterSowing, 0, 12)) errors.push('thinning: weeksAfterSowing must be a range of weeks');
  for (const list of [t.crops, t.noThinning])
    if (!Array.isArray(list) || list.some((c) => !cropIds.has(c))) errors.push('thinning: every crop must be a known crop id');
  sourced('thinning', t.source);

  const seen = new Set<string>();
  input.times.forEach((x: unknown, i) => {
    const at = `time ${i + 1}`;
    if (!isRecord(x) || typeof x.crop !== 'string' || !cropIds.has(x.crop)) return void errors.push(`${at}: unknown crop`);
    if (seen.has(x.crop)) errors.push(`${at}: ${x.crop} is listed twice`);
    seen.add(x.crop);
    if (!x.plantOut && !x.sow) errors.push(`${at}: needs plantOut or sow`);
    if (x.plantOut !== undefined && (!isRecord(x.plantOut) || !isRange(x.plantOut.weeksFromLastFrost, -12, 12)))
      errors.push(`${at}: plantOut needs weeksFromLastFrost from -12 to 12`);
    if (x.startIndoorsWeeks !== undefined && (!x.plantOut || !isRange(x.startIndoorsWeeks, 1, 16)))
      errors.push(`${at}: startIndoorsWeeks needs a plantOut and 1 to 16 weeks`);
    if (x.sow !== undefined) {
      const s = x.sow;
      const timed = isRecord(s) && (isRange(s.weeksFromLastFrost, -12, 12) || typeof s.soilTempF === 'number' || typeof s.note === 'string');
      if (!timed) errors.push(`${at}: sow needs weeks, a soil temperature or a note`);
    }
    sourced(at, x.source);
  });

  if (errors.length > 0) throw new Error(`Invalid planting time file:\n- ${errors.join('\n- ')}`);
  return input as unknown as PlantingTimeFile;
}

// ---------- dates ----------

const DAY = 86_400_000;
const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso: string, days: number) => new Date(toTime(iso) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / DAY);

/**
 * The spring to plan for: this year's frost date, or next year's once this year's is more than
 * four weeks past (the last cited plant-out is three weeks after the frost).
 */
export function frostDateFor(lastSpringMMDD: string, today: string): string {
  if (!/^\d{2}-\d{2}$/.test(lastSpringMMDD)) throw new RangeError('frost date must be "MM-DD"');
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-${lastSpringMMDD}`;
  return daysBetween(thisYear, today) > 28 ? `${year + 1}-${lastSpringMMDD}` : thisYear;
}

// ---------- tasks ----------

export type TaskKind = 'start-indoors' | 'harden-off' | 'plant-out' | 'sow' | 'thin';

export interface PlantingTask {
  cropId: string;
  kind: TaskKind;
  /** First and last good day, inclusive. */
  from: string;
  to: string;
  /** For thinning: the final distance between plants, from the crop's cited in-row spacing. */
  thinToIn?: number;
  method?: PlantOutTiming['method'] | SowTiming['method'];
  source: string;
}

/** A crop whose timing is not a date: a soil temperature, words only, or no cited timing at all. */
export interface TimingNote {
  cropId: string;
  kind: 'soil-temp' | 'words' | 'also-seed' | 'no-timing';
  soilTempF?: number;
  text?: string;
  source?: string;
}

export interface Countdown {
  frostDate: string;
  tasks: PlantingTask[];
  notes: TimingNote[];
}

export interface CountdownCrop {
  id: string;
  spacingInRowIn: { min: number };
}

const weeks = (frost: string, r: WeekRange) => ({ from: addDays(frost, r.min * 7), to: addDays(frost, r.max * 7) });

/**
 * Every dated task for the crops in a bed, in date order. A crop with a cited plant-out time
 * follows the seedling path (start indoors, harden off, plant out); otherwise it is sown in the bed.
 */
export function buildCountdown(frostDate: string, crops: readonly CountdownCrop[], file: PlantingTimeFile): Countdown {
  const byCrop = new Map(file.times.map((t) => [t.crop, t]));
  const tasks: PlantingTask[] = [];
  const notes: TimingNote[] = [];
  const thinned = new Set(file.thinning.crops);

  for (const crop of crops) {
    const t = byCrop.get(crop.id);
    if (!t) {
      notes.push({ cropId: crop.id, kind: 'no-timing' });
      continue;
    }
    if (t.plantOut) {
      const out = weeks(frostDate, t.plantOut.weeksFromLastFrost);
      tasks.push({ cropId: crop.id, kind: 'plant-out', ...out, method: t.plantOut.method, source: t.source });
      if (t.startIndoorsWeeks) {
        // Earliest start: enough weeks before the earliest plant-out. Latest: the shortest time before the latest.
        tasks.push({
          cropId: crop.id,
          kind: 'start-indoors',
          from: addDays(out.from, -t.startIndoorsWeeks.max * 7),
          to: addDays(out.to, -t.startIndoorsWeeks.min * 7),
          source: t.source
        });
        const h = file.hardenOff;
        tasks.push({ cropId: crop.id, kind: 'harden-off', from: addDays(out.from, -h.daysBefore.max), to: addDays(out.to, -h.daysBefore.min), source: h.source });
      }
      if (t.sow) notes.push({ cropId: crop.id, kind: 'also-seed', soilTempF: t.sow.soilTempF, source: t.source });
      continue;
    }
    const sow = t.sow!;
    if (sow.weeksFromLastFrost) {
      const s = weeks(frostDate, sow.weeksFromLastFrost);
      tasks.push({ cropId: crop.id, kind: 'sow', ...s, method: sow.method, source: t.source });
      if (thinned.has(crop.id)) {
        const w = file.thinning.weeksAfterSowing;
        tasks.push({
          cropId: crop.id,
          kind: 'thin',
          from: addDays(s.from, w.min * 7),
          to: addDays(s.to, w.max * 7),
          thinToIn: crop.spacingInRowIn.min,
          source: file.thinning.source
        });
      }
    } else if (sow.soilTempF !== undefined) notes.push({ cropId: crop.id, kind: 'soil-temp', soilTempF: sow.soilTempF, source: t.source });
    else notes.push({ cropId: crop.id, kind: 'words', text: sow.note, source: t.source });
  }

  tasks.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.cropId.localeCompare(b.cropId));
  return { frostDate, tasks, notes };
}

/** Tasks whose window touches the 7 days starting today. */
export function thisWeek(tasks: readonly PlantingTask[], today: string): PlantingTask[] {
  const end = addDays(today, 6);
  return tasks.filter((t) => t.from <= end && t.to >= today);
}

/** Tasks that have not ended yet, soonest first. */
export function upcoming(tasks: readonly PlantingTask[], today: string): PlantingTask[] {
  return tasks.filter((t) => t.to >= today);
}

// ---------- calendar file ----------

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (iso: string) => iso.replace(/-/g, '');

/** Splits lines longer than 75 octets, as RFC 5545 asks (ASCII text here, so characters = octets). */
const fold = (line: string) => line.match(/.{1,74}/g)!.join('\r\n ');

export interface IcsEvent {
  uid: string;
  from: string;
  to: string;
  title: string;
  description: string;
}

/** An iCalendar file of all-day events. stamp: "YYYYMMDDTHHMMSSZ", passed in so the output is testable. */
export function toIcs(events: readonly IcsEvent[], stamp: string): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sun & Soil Planner//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(e.from)}`,
      `DTEND;VALUE=DATE:${icsDate(addDays(e.to, 1))}`,
      `SUMMARY:${icsText(e.title)}`,
      `DESCRIPTION:${icsText(e.description)}`,
      'END:VEVENT'
    );
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
