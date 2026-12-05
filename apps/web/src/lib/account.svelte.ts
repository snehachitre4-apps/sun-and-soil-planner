import { cleanGardenSetup } from '@sun-and-soil/domain';
import { loadSetup, onSetupSaved, replaceSetup, setupSavedAt, type SavedSetup } from '#lib/setup.ts';

/**
 * Optional sign-in. Guests keep their garden in this browser only; once signed in, the garden is
 * also saved to their account, so it shows up on any device. The newer copy wins at sign-in.
 */
export const account = $state<{
  user: { email: string; name: string } | null;
  /** True once we know whether someone is signed in. */
  checked: boolean;
  sync: 'idle' | 'saving' | 'saved' | 'failed';
  /** Goes up when the account's garden replaced an empty one in this browser, so pages read it again. */
  version: number;
}>({ user: null, checked: false, sync: 'idle', version: 0 });

async function call(path: string, body?: object): Promise<Response> {
  return fetch(`/api/auth/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin'
  });
}

/** Better Auth answers errors as { message }; turn them into plain words for the form. */
async function problem(res: Response): Promise<string> {
  if (res.status === 503) return 'Sign-in is not set up on this server yet.';
  if (res.status === 429) return 'Too many tries. Wait a minute and try again.';
  try {
    const { message } = (await res.json()) as { message?: string };
    if (message) return message.endsWith('.') ? message : `${message}.`;
  } catch {
    // fall through
  }
  return 'Something went wrong. Try again.';
}

export async function checkSession(): Promise<void> {
  try {
    const res = await call('get-session');
    const data = res.ok ? ((await res.json()) as { user?: { email: string; name: string } } | null) : null;
    account.user = data?.user ? { email: data.user.email, name: data.user.name } : null;
  } catch {
    account.user = null;
  }
  account.checked = true;
  if (account.user) {
    await syncGarden();
    for (const fn of signedInHooks) await fn();
  }
}

const signedInHooks = new Set<() => Promise<void>>();
/** Runs after each sign-in check that finds a user, for example to move a guest's seeds into the account. */
export function onSignedIn(fn: () => Promise<void>): void {
  signedInHooks.add(fn);
}

export async function signUp(email: string, password: string, name: string): Promise<string | null> {
  const res = await call('sign-up/email', { email, password, name: name.trim() || email.split('@')[0] });
  if (!res.ok) return problem(res);
  await checkSession();
  return null;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const res = await call('sign-in/email', { email, password });
  if (!res.ok) return problem(res);
  await checkSession();
  return null;
}

/** Signs out. The garden stays in this browser, like a guest's. */
export async function signOut(): Promise<void> {
  await call('sign-out', {});
  account.user = null;
  account.sync = 'idle';
}

const hasAnything = (s: SavedSetup) => Boolean(s.zip || s.bed || s.plantings?.length || (s.beds?.length ?? 0) > 1);

async function push(setup: SavedSetup): Promise<void> {
  account.sync = 'saving';
  try {
    const res = await fetch('/api/gardens/mine', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ setup }),
      credentials: 'same-origin'
    });
    account.sync = res.ok ? 'saved' : 'failed';
  } catch {
    account.sync = 'failed';
  }
}

/** At sign-in: keep whichever copy (this browser or the account) was changed last. */
async function syncGarden(): Promise<void> {
  const local = loadSetup();
  const res = await fetch('/api/gardens/mine', { credentials: 'same-origin' });
  if (res.status === 404) {
    if (hasAnything(local)) await push(local);
    return;
  }
  if (!res.ok) {
    account.sync = 'failed';
    return;
  }
  const server = (await res.json()) as { setup: unknown; updatedAt: string };
  const localAt = setupSavedAt();
  if (!hasAnything(local) || !localAt || server.updatedAt > localAt) {
    const changed = JSON.stringify(cleanGardenSetup(server.setup)) !== JSON.stringify(local);
    replaceSetup(cleanGardenSetup(server.setup), server.updatedAt);
    account.sync = 'saved';
    // The page on screen read the older copy from this browser; show the account's copy instead.
    if (changed && hasAnything(local)) location.reload();
    else if (changed) account.version++;
  } else {
    await push(local);
  }
}

// Every change on this device goes to the account too, a moment after the last tap.
let timer: ReturnType<typeof setTimeout> | undefined;
onSetupSaved((setup) => {
  if (!account.user) return;
  clearTimeout(timer);
  account.sync = 'saving';
  timer = setTimeout(() => push(setup), 800);
});

/** True when this server can email password-reset links (SMTP is set up). */
export async function passwordResetAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/api/account/features');
    return res.ok && Boolean(((await res.json()) as { passwordReset?: boolean }).passwordReset);
  } catch {
    return false;
  }
}

/** Emails a reset link. The answer is the same whether or not the email has an account. */
export async function requestPasswordReset(email: string): Promise<string | null> {
  const res = await call('request-password-reset', { email, redirectTo: '/reset-password' });
  return res.ok ? null : problem(res);
}

/** Sets a new password with the token from the emailed link. Signs out every other device. */
export async function resetPassword(token: string, newPassword: string): Promise<string | null> {
  const res = await call('reset-password', { token, newPassword });
  if (res.ok) return null;
  if (res.status === 400) return 'This reset link has expired or was already used. Ask for a new one.';
  return problem(res);
}
