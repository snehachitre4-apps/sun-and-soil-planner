import { cleanGardenSetup, MAX_BED_NAME, MAX_BEDS, type GardenSetup, type SavedBed, type SavedPlanting } from './garden.ts';

/**
 * Several beds in one garden. Every function here is pure: it takes a saved garden and returns a new
 * one, already checked by cleanGardenSetup, so the browser and the server always agree on the result.
 */

const BED_PARTS = ['bed', 'plantings', 'helpers'] as const;

/** Merges new answers in. Answers about "the bed" go to the picked bed. */
export function applySetupPatch(setup: GardenSetup, patch: GardenSetup): GardenSetup {
  const next: GardenSetup = { ...setup, ...patch };
  const touched = BED_PARTS.filter((k) => k in patch);
  if (setup.beds && touched.length) {
    next.beds = setup.beds.map((b) => {
      if (b.id !== setup.activeBedId) return b;
      const copy: SavedBed = { ...b };
      for (const k of touched) (copy as unknown as Record<string, unknown>)[k] = patch[k];
      return copy;
    });
  }
  return cleanGardenSetup(next);
}

/** The next free id: bed-1, bed-2, … */
function nextId(beds: readonly SavedBed[]): string {
  const used = new Set(beds.map((b) => b.id));
  let n = beds.length + 1;
  while (used.has(`bed-${n}`)) n++;
  return `bed-${n}`;
}

/** "Bed 2", or the next number not taken. */
export function defaultBedName(setup: GardenSetup): string {
  const names = new Set((setup.beds ?? []).map((b) => b.name.toLowerCase()));
  let n = (setup.beds?.length ?? 0) + 1;
  while (names.has(`bed ${n}`)) n++;
  return `Bed ${n}`;
}

/** Adds an empty bed and picks it. Null when the garden already has MAX_BEDS beds. */
export function addBed(setup: GardenSetup, name: string): GardenSetup | null {
  const beds = cleanGardenSetup(setup).beds ?? [];
  if (beds.length >= MAX_BEDS) return null;
  // A garden that has never had a bed still gets a list, so the new bed is not mistaken for "Bed 1".
  const id = nextId(beds);
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_BED_NAME) || defaultBedName(setup);
  return cleanGardenSetup({ ...setup, beds: [...beds, { id, name: clean }], activeBedId: id });
}

/** Picks another bed; unknown ids change nothing. */
export function switchBed(setup: GardenSetup, id: string): GardenSetup {
  return cleanGardenSetup({ ...setup, activeBedId: (setup.beds ?? []).some((b) => b.id === id) ? id : setup.activeBedId });
}

/** Renames a bed. An empty name is refused (the garden comes back unchanged). */
export function renameBed(setup: GardenSetup, id: string, name: string): GardenSetup {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_BED_NAME);
  if (!clean) return cleanGardenSetup(setup);
  return cleanGardenSetup({ ...setup, beds: (setup.beds ?? []).map((b) => (b.id === id ? { ...b, name: clean } : b)) });
}

/** Removes a bed. The last bed cannot be removed. If the picked bed goes, the first bed left is picked. */
export function removeBed(setup: GardenSetup, id: string): GardenSetup {
  const beds = setup.beds ?? [];
  if (beds.length <= 1 || !beds.some((b) => b.id === id)) return cleanGardenSetup(setup);
  const left = beds.filter((b) => b.id !== id);
  const active = setup.activeBedId === id ? left[0]!.id : setup.activeBedId;
  // Drop the mirrored fields so the cleaner fills them from the bed now picked.
  const { bed: _b, plantings: _p, helpers: _h, ...rest } = setup;
  return cleanGardenSetup({ ...rest, beds: left, activeBedId: active });
}

/** Every planting in every bed, for the shared calendar and reminders. */
export function allPlantings(setup: GardenSetup): SavedPlanting[] {
  return setup.beds ? setup.beds.flatMap((b) => b.plantings ?? []) : (setup.plantings ?? []);
}
