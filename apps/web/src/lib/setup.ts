import { addBed, applySetupPatch, cleanGardenSetup, removeBed, renameBed, switchBed, type GardenSetup } from '@sun-and-soil/domain';

export type { SavedHelper, SavedPlanting } from '@sun-and-soil/domain';

/**
 * Setup answers saved on this device, so a guest never types them twice.
 * Signed-in users also keep them on the server (lib/sync.ts).
 */
export type SavedSetup = GardenSetup;

const KEY = 'sun-and-soil:setup:v1';
/** When this device last changed its answers, to tell which copy is newer at sign-in. */
const SAVED_AT_KEY = 'sun-and-soil:setup:saved-at';

const listeners = new Set<(setup: SavedSetup) => void>();

/** Reads what was saved, dropping anything that does not look right (an old version, a hand edit). */
export function loadSetup(): SavedSetup {
  try {
    return cleanGardenSetup(JSON.parse(localStorage.getItem(KEY) ?? '{}'));
  } catch {
    return {};
  }
}

/** When this device's copy was last changed, or null if never. */
export function setupSavedAt(): string | null {
  try {
    return localStorage.getItem(SAVED_AT_KEY);
  } catch {
    return null;
  }
}

/** Replaces this device's copy, for example with the one from the user's account. */
export function replaceSetup(setup: SavedSetup, savedAt: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(cleanGardenSetup(setup)));
    localStorage.setItem(SAVED_AT_KEY, savedAt);
  } catch {
    // Storage blocked (private window): the app still works for this visit.
  }
}

function commit(next: SavedSetup): void {
  replaceSetup(next, new Date().toISOString());
  for (const fn of listeners) fn(next);
}

/**
 * Merges new answers into what is saved. Answers about the bed (size, crops, herbs) go to the picked bed.
 * Storage can be blocked (private windows); the app still works.
 */
export function saveSetup(patch: SavedSetup): void {
  commit(applySetupPatch(loadSetup(), patch));
}

/** Adds an empty bed and picks it. False when the garden already has the most beds it can keep. */
export function addSavedBed(name: string): boolean {
  const next = addBed(loadSetup(), name);
  if (next) commit(next);
  return next !== null;
}

export const pickSavedBed = (id: string) => commit(switchBed(loadSetup(), id));
export const renameSavedBed = (id: string, name: string) => commit(renameBed(loadSetup(), id, name));
export const removeSavedBed = (id: string) => commit(removeBed(loadSetup(), id));

/** Called after every saveSetup; the sync module uses it to send changes to the server. */
export function onSetupSaved(fn: (setup: SavedSetup) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
