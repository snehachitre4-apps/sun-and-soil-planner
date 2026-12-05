import { careKey, checkCareEntry, sortLog, type CareEntry, type CareEntryInput } from '@sun-and-soil/domain';
import { account, onSignedIn } from '#lib/account.svelte.ts';

/**
 * The care log. Guests keep it in this browser; signed-in users keep it in their account.
 * At sign-in, a guest's entries move into the account (skipping any already there).
 */
export const careLog = $state<{ list: CareEntry[]; loaded: boolean; problem: string | null }>({ list: [], loaded: false, problem: null });

const KEY = 'sun-and-soil:care-log:v1';

/** Today in the gardener's own time zone, YYYY-MM-DD. */
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readLocal(): CareEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((r) => {
      const c = checkCareEntry(r, localToday());
      return c.ok && typeof r?.id === 'string' ? [{ ...c.entry, id: r.id }] : [];
    });
  } catch {
    return [];
  }
}
function writeLocal(list: CareEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: the log lasts for this visit only.
  }
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin'
  });
  if (!res.ok) {
    const msg = await res.json().then((j: { error?: string }) => j.error).catch(() => null);
    throw new Error(msg ?? 'Something went wrong. Try again.');
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

export async function loadCareLog(): Promise<void> {
  careLog.problem = null;
  try {
    careLog.list = sortLog(account.user ? await api<CareEntry[]>('/api/care-log') : readLocal());
  } catch (e) {
    careLog.problem = (e as Error).message;
  }
  careLog.loaded = true;
}

export async function addEntry(input: CareEntryInput): Promise<void> {
  const entry = account.user ? await api<CareEntry>('/api/care-log', 'POST', input) : { ...input, id: crypto.randomUUID() };
  careLog.list = sortLog([entry, ...careLog.list]);
  if (!account.user) writeLocal(careLog.list);
}

export async function updateEntry(id: string, input: CareEntryInput): Promise<void> {
  const next = account.user ? await api<CareEntry>(`/api/care-log/${id}`, 'PUT', input) : { ...input, id };
  careLog.list = sortLog(careLog.list.map((e) => (e.id === id ? next : e)));
  if (!account.user) writeLocal(careLog.list);
}

export async function removeEntry(id: string): Promise<void> {
  if (account.user) await api(`/api/care-log/${id}`, 'DELETE');
  careLog.list = careLog.list.filter((e) => e.id !== id);
  if (!account.user) writeLocal(careLog.list);
}

// A guest who signs in keeps their log: it moves into the account, then leaves this browser.
onSignedIn(async () => {
  const local = readLocal();
  if (local.length === 0) return;
  try {
    const server = await api<CareEntry[]>('/api/care-log');
    const there = new Set(server.map(careKey));
    const fresh = local.filter((e) => !there.has(careKey(e))).map(({ id: _id, ...rest }) => rest);
    if (fresh.length) await api('/api/care-log/bulk', 'POST', { entries: fresh });
    writeLocal([]);
    if (careLog.loaded) await loadCareLog();
  } catch {
    // Keep them in this browser and try again at the next sign-in.
  }
});
