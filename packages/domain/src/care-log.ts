import type { TaskKind } from './calendar.ts';

/**
 * The care log: what a gardener did and when (sowed, watered, thinned, harvested...).
 * One rule checks an entry everywhere: the form, the browser copy and the API.
 */

export const CARE_KINDS = [
  'started-indoors',
  'sowed',
  'hardened-off',
  'planted',
  'thinned',
  'watered',
  'fertilized',
  'weeded',
  'pest',
  'harvested',
  'note'
] as const;
export type CareKind = (typeof CARE_KINDS)[number];

/** Plain words for each kind, as a beginner would say it. */
export const CARE_LABELS: Record<CareKind, string> = {
  'started-indoors': 'Started indoors',
  sowed: 'Sowed seeds',
  'hardened-off': 'Hardened off',
  planted: 'Planted out',
  thinned: 'Thinned',
  watered: 'Watered',
  fertilized: 'Fed',
  weeded: 'Weeded',
  pest: 'Pest seen',
  harvested: 'Harvested',
  note: 'Note'
};

/** Harvest amounts: by weight (lb or oz) or by count ("12 cucumbers"). */
export const HARVEST_UNITS = ['lb', 'oz', 'count'] as const;
export type HarvestUnit = (typeof HARVEST_UNITS)[number];

export interface CareEntryInput {
  /** The day it happened, YYYY-MM-DD. */
  date: string;
  kind: CareKind;
  /** A crop id from our guides, or null for the whole garden or a crop not in the guides. */
  cropId: string | null;
  /** "Tomato", or "" for the whole garden (watering every bed, say). */
  cropName: string;
  /** Harvests only. */
  amount: number | null;
  unit: HarvestUnit | null;
  note: string;
}

export interface CareEntry extends CareEntryInput {
  id: string;
}

export const CARE_LIMITS = { name: 60, note: 500, amountMax: 9999, oldestYear: 2000, perUser: 5000 } as const;

export type CareCheck = { ok: true; entry: CareEntryInput } | { ok: false; errors: string[] };

const text = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Checks and tidies one entry. today: YYYY-MM-DD in the gardener's own time zone; entries can't be in the future. */
export function checkCareEntry(input: unknown, today: string): CareCheck {
  const r = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const errors: string[] = [];

  const date = text(r.date);
  if (!isDay(date)) errors.push('Pick a date.');
  else if (date > today) errors.push('The date cannot be in the future.');
  else if (Number(date.slice(0, 4)) < CARE_LIMITS.oldestYear) errors.push(`The date must be ${CARE_LIMITS.oldestYear} or later.`);

  const kind = r.kind as CareKind;
  if (!CARE_KINDS.includes(kind)) errors.push('Pick what you did.');

  const cropName = text(r.cropName);
  if (cropName.length > CARE_LIMITS.name) errors.push(`Keep the crop name under ${CARE_LIMITS.name} letters.`);
  const cropId = cropName && typeof r.cropId === 'string' && /^[a-z0-9-]{1,60}$/.test(r.cropId) ? r.cropId : null;
  const wholeGarden: readonly CareKind[] = ['watered', 'fertilized', 'weeded', 'pest', 'note'];
  if (!cropName && CARE_KINDS.includes(kind) && !wholeGarden.includes(kind)) errors.push('Say which crop.');

  const note = typeof r.note === 'string' ? r.note.trim() : '';
  if (note.length > CARE_LIMITS.note) errors.push(`Keep the note under ${CARE_LIMITS.note} letters.`);

  let amount: number | null = r.amount === null || r.amount === undefined || r.amount === '' ? null : Number(r.amount);
  let unit: HarvestUnit | null = null;
  if (amount !== null) {
    if (kind !== 'harvested') amount = null;
    else if (!(Number.isFinite(amount) && amount > 0 && amount <= CARE_LIMITS.amountMax))
      errors.push(`The amount must be above 0 and at most ${CARE_LIMITS.amountMax}.`);
    else {
      amount = Math.round(amount * 100) / 100;
      unit = HARVEST_UNITS.includes(r.unit as HarvestUnit) ? (r.unit as HarvestUnit) : null;
      if (!unit) errors.push('Pick lb, oz or count for the amount.');
      else if (unit === 'count' && !Number.isInteger(amount)) errors.push('A count must be a whole number.');
    }
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, entry: { date, kind, cropId, cropName, amount, unit, note } };
}

/** Newest day first. On one day, later steps in the season (harvest) come before earlier ones (sowing). */
export function sortLog<E extends CareEntryInput>(entries: readonly E[]): E[] {
  return [...entries].sort((a, b) => b.date.localeCompare(a.date) || CARE_KINDS.indexOf(b.kind) - CARE_KINDS.indexOf(a.kind));
}

export interface HarvestTotal {
  cropName: string;
  cropId: string | null;
  /** Weight in pounds (ounces converted), or 0 when only counted. */
  lb: number;
  /** Items counted ("12 cucumbers"), or 0. */
  count: number;
  /** How many harvest entries. */
  picks: number;
}

/** Harvest totals per crop for the given entries (filter by year first if needed). Biggest weight first. */
export function harvestTotals(entries: readonly CareEntryInput[]): HarvestTotal[] {
  const by = new Map<string, HarvestTotal>();
  for (const e of entries) {
    if (e.kind !== 'harvested' || !e.cropName) continue;
    const k = e.cropName.toLowerCase();
    const t = by.get(k) ?? { cropName: e.cropName, cropId: e.cropId, lb: 0, count: 0, picks: 0 };
    t.picks += 1;
    if (e.amount !== null && e.unit === 'lb') t.lb += e.amount;
    if (e.amount !== null && e.unit === 'oz') t.lb += e.amount / 16;
    if (e.amount !== null && e.unit === 'count') t.count += e.amount;
    by.set(k, t);
  }
  return [...by.values()]
    .map((t) => ({ ...t, lb: Math.round(t.lb * 100) / 100 }))
    .sort((a, b) => b.lb - a.lb || b.count - a.count || a.cropName.localeCompare(b.cropName));
}

/** A planting task from the countdown, as the log entry its "Done" button adds. */
export const TASK_TO_CARE: Record<TaskKind, CareKind> = {
  'start-indoors': 'started-indoors',
  'harden-off': 'hardened-off',
  'plant-out': 'planted',
  sow: 'sowed',
  thin: 'thinned'
};

/** Two entries are the same when date, kind, crop, amount and note all match (used when a guest's log moves into an account). */
export const careKey = (e: CareEntryInput) =>
  [e.date, e.kind, e.cropName.toLowerCase(), e.amount ?? '', e.unit ?? '', e.note].join('|');
