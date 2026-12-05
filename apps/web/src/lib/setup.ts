import { cleanGardenSetup, type GardenSetup } from '@sun-and-soil/domain';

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

/** Merges new answers into what is saved. Storage can be blocked (private windows); the app still works. */
export function saveSetup(patch: SavedSetup): void {
  const next = { ...loadSetup(), ...patch };
  replaceSetup(next, new Date().toISOString());
  for (const fn of listeners) fn(next);
}

/** Called after every saveSetup; the sync module uses it to send changes to the server. */
export function onSetupSaved(fn: (setup: SavedSetup) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
