import { parseCsvRows } from './csv.ts';
import { everydayName } from './picker.ts';

/**
 * "My seeds": the packets a gardener has, and the ones they want (a wishlist).
 * One rule checks a seed everywhere: the form, a CSV import, the browser copy and the API.
 */

export const SEED_STATUSES = ['have', 'want'] as const;
export type SeedStatus = (typeof SEED_STATUSES)[number];

export interface SeedInput {
  /** A crop id from our guides (or a "custom-" crop), or null when the name matches none. */
  cropId: string | null;
  /** The name as the user sees it, such as "Tomato". */
  cropName: string;
  variety: string;
  status: SeedStatus;
  favourite: boolean;
  /** How many packets, when known. */
  packets: number | null;
  /** The year printed on the packet ("packed for"), when known. */
  packetYear: number | null;
  notes: string;
}

export interface Seed extends SeedInput {
  id: string;
}

export const SEED_LIMITS = { name: 60, variety: 80, notes: 500, packets: 99, oldestYear: 1990, perUser: 1000 } as const;

export type SeedCheck = { ok: true; seed: SeedInput } | { ok: false; errors: string[] };

const text = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

/** Checks and tidies one seed. thisYear: the current year, so a packet can be at most one year ahead. */
export function checkSeed(input: unknown, thisYear: number): SeedCheck {
  const r = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const errors: string[] = [];

  const cropName = text(r.cropName);
  if (cropName.length < 1 || cropName.length > SEED_LIMITS.name) errors.push(`Give the crop a name of 1 to ${SEED_LIMITS.name} letters.`);
  const variety = text(r.variety);
  if (variety.length > SEED_LIMITS.variety) errors.push(`Keep the variety under ${SEED_LIMITS.variety} letters.`);
  const notes = typeof r.notes === 'string' ? r.notes.trim() : '';
  if (notes.length > SEED_LIMITS.notes) errors.push(`Keep notes under ${SEED_LIMITS.notes} letters.`);

  const status = r.status ?? 'have';
  if (!SEED_STATUSES.includes(status as SeedStatus)) errors.push('Status must be "have" or "want".');

  const packets = r.packets === null || r.packets === undefined || r.packets === '' ? null : Number(r.packets);
  if (packets !== null && !(Number.isInteger(packets) && packets >= 0 && packets <= SEED_LIMITS.packets))
    errors.push(`Packets must be a whole number from 0 to ${SEED_LIMITS.packets}.`);

  const packetYear = r.packetYear === null || r.packetYear === undefined || r.packetYear === '' ? null : Number(r.packetYear);
  if (packetYear !== null && !(Number.isInteger(packetYear) && packetYear >= SEED_LIMITS.oldestYear && packetYear <= thisYear + 1))
    errors.push(`Packet year must be from ${SEED_LIMITS.oldestYear} to ${thisYear + 1}.`);

  const cropId = typeof r.cropId === 'string' && /^[a-z0-9-]{1,60}$/.test(r.cropId) ? r.cropId : null;

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    seed: { cropId, cropName, variety, status: status as SeedStatus, favourite: r.favourite === true, packets, packetYear, notes }
  };
}

/** Finds the crop a typed name means: "tomatoes", "Pole beans" and "beans, pole" all match. */
export function matchCrop<C extends { id: string; name: string }>(crops: readonly C[], name: string): C | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim().replace(/(es|s)$/, '');
  const want = norm(name);
  if (!want) return null;
  return crops.find((c) => norm(c.name) === want || norm(everydayName(c.name)) === want) ?? null;
}

// ---------- CSV ----------

export const SEED_CSV_COLUMNS = ['crop', 'variety', 'status', 'favourite', 'packets', 'year', 'notes'] as const;

export interface SeedImport {
  seeds: SeedInput[];
  /** Rows left out, numbered as a spreadsheet shows them (the header is row 1). */
  skipped: { row: number; reason: string }[];
}

const YES = new Set(['yes', 'y', 'true', '1', '★', '*', 'x']);
const header = (h: string) => {
  const k = h.trim().toLowerCase();
  if (k === 'favorite' || k === 'fav' || k === 'star') return 'favourite';
  if (k === 'packet year' || k === 'packetyear' || k === 'packed for') return 'year';
  if (k === 'name' || k === 'vegetable') return 'crop';
  return k;
};

/**
 * Reads a CSV of seeds. Only "crop" is needed; other columns are optional and may be in any order.
 * Status: "have" (default) or "want"/"wishlist". Crop names are matched to our guides where possible.
 */
export function importSeedsCsv<C extends { id: string; name: string }>(csv: string, crops: readonly C[], thisYear: number): SeedImport {
  const rows = parseCsvRows(csv);
  const head = (rows.shift() ?? []).map(header);
  const col = (name: string) => head.indexOf(name);
  if (col('crop') < 0) return { seeds: [], skipped: [{ row: 1, reason: 'No "crop" column. The first row should name the columns, like: crop,variety,status' }] };

  const seeds: SeedInput[] = [];
  const skipped: SeedImport['skipped'] = [];
  rows.forEach((cells, i) => {
    const row = i + 2;
    if (cells.every((c) => c.trim() === '')) return;
    if (seeds.length >= SEED_LIMITS.perUser) return void skipped.push({ row, reason: `Only the first ${SEED_LIMITS.perUser} seeds are read.` });
    const get = (name: string) => (col(name) >= 0 ? (cells[col(name)] ?? '').trim() : '');
    const statusText = get('status').toLowerCase();
    const crop = matchCrop(crops, get('crop'));
    const check = checkSeed(
      {
        cropId: crop?.id ?? null,
        cropName: crop ? everydayName(crop.name) : get('crop'),
        variety: get('variety'),
        status: statusText === '' ? 'have' : statusText === 'wishlist' || statusText === 'wish' ? 'want' : statusText,
        favourite: YES.has(get('favourite').toLowerCase()),
        packets: get('packets'),
        packetYear: get('year'),
        notes: get('notes')
      },
      thisYear
    );
    if (check.ok) seeds.push(check.seed);
    else skipped.push({ row, reason: check.errors.join(' ') });
  });
  return { seeds, skipped };
}

const cell = (v: string | number | null) => {
  const s = v === null ? '' : String(v);
  // Quote fields with commas, quotes or line breaks; and stop spreadsheet formulas (=, +, -, @) from running.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Writes seeds as CSV with the same columns the import reads, so a file can go out and back in. */
export function seedsToCsv(seeds: readonly SeedInput[]): string {
  const lines = [SEED_CSV_COLUMNS.join(',')];
  for (const s of seeds)
    lines.push([s.cropName, s.variety, s.status, s.favourite ? 'yes' : '', s.packets, s.packetYear, s.notes].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}

/** Two entries are the same seed when crop and variety match, ignoring case. */
export const seedKey = (s: Pick<SeedInput, 'cropName' | 'variety'>) => `${s.cropName.toLowerCase()}|${s.variety.toLowerCase()}`;
