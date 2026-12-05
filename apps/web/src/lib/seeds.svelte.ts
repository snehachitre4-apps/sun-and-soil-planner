import { checkSeed, seedKey, type Seed, type SeedInput } from '@sun-and-soil/domain';
import { account, onSignedIn } from '#lib/account.svelte.ts';

/**
 * My seeds. Guests keep the list in this browser; signed-in users keep it in their account.
 * At sign-in, a guest's seeds move into the account (skipping any already there).
 */
export const seeds = $state<{ list: Seed[]; loaded: boolean; problem: string | null }>({ list: [], loaded: false, problem: null });

const KEY = 'sun-and-soil:seeds:v1';
const year = () => new Date().getFullYear();

function readLocal(): Seed[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((r) => {
      const c = checkSeed(r, year());
      return c.ok && typeof r?.id === 'string' ? [{ ...c.seed, id: r.id }] : [];
    });
  } catch {
    return [];
  }
}
function writeLocal(list: Seed[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: the list lasts for this visit only.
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

const sorted = (list: Seed[]) => [...list].sort((a, b) => a.cropName.localeCompare(b.cropName) || a.variety.localeCompare(b.variety));

export async function loadSeeds(): Promise<void> {
  seeds.problem = null;
  try {
    seeds.list = sorted(account.user ? await api<Seed[]>('/api/seeds') : readLocal());
  } catch (e) {
    seeds.problem = (e as Error).message;
  }
  seeds.loaded = true;
}

export async function addSeed(input: SeedInput): Promise<void> {
  if (account.user) seeds.list = sorted([...seeds.list, await api<Seed>('/api/seeds', 'POST', input)]);
  else {
    seeds.list = sorted([...seeds.list, { ...input, id: crypto.randomUUID() }]);
    writeLocal(seeds.list);
  }
}

export async function updateSeed(id: string, input: SeedInput): Promise<void> {
  const next = account.user ? await api<Seed>(`/api/seeds/${id}`, 'PUT', input) : { ...input, id };
  seeds.list = sorted(seeds.list.map((s) => (s.id === id ? next : s)));
  if (!account.user) writeLocal(seeds.list);
}

export async function removeSeed(id: string): Promise<void> {
  if (account.user) await api(`/api/seeds/${id}`, 'DELETE');
  seeds.list = seeds.list.filter((s) => s.id !== id);
  if (!account.user) writeLocal(seeds.list);
}

/** Adds many seeds at once (CSV import). Seeds already on the list (same crop and variety) are left out. */
export async function addMany(input: SeedInput[]): Promise<{ added: number; alreadyThere: number }> {
  const have = new Set(seeds.list.map(seedKey));
  const fresh = input.filter((s) => {
    const k = seedKey(s);
    if (have.has(k)) return false;
    have.add(k);
    return true;
  });
  if (fresh.length) {
    if (account.user) seeds.list = sorted([...seeds.list, ...(await api<Seed[]>('/api/seeds/bulk', 'POST', { seeds: fresh }))]);
    else {
      seeds.list = sorted([...seeds.list, ...fresh.map((s) => ({ ...s, id: crypto.randomUUID() }))]);
      writeLocal(seeds.list);
    }
  }
  return { added: fresh.length, alreadyThere: input.length - fresh.length };
}

// A guest who signs in keeps their seeds: they move into the account, then leave this browser.
onSignedIn(async () => {
  const local = readLocal();
  if (local.length === 0) return;
  try {
    const server = await api<Seed[]>('/api/seeds');
    const there = new Set(server.map(seedKey));
    const fresh = local.filter((s) => !there.has(seedKey(s))).map(({ id: _id, ...rest }) => rest);
    if (fresh.length) await api('/api/seeds/bulk', 'POST', { seeds: fresh });
    writeLocal([]);
    if (seeds.loaded) await loadSeeds();
  } catch {
    // Keep them in this browser and try again at the next sign-in.
  }
});
