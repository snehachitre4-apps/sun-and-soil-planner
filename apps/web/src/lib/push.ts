/**
 * Phone reminders in the browser: off until the person turns them on, and one tap turns them off.
 * Signed-in only, because the server needs the saved garden to know what is due.
 */

export type ReminderState =
  | 'unsupported' // this browser can't receive web push
  | 'install-first' // iPhone or iPad: works only once the app is added to the Home Screen
  | 'blocked' // the person said no to notifications in the browser
  | 'not-set-up' // the server has no reminder keys
  | 'off'
  | 'on';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function reminderState(): Promise<ReminderState> {
  if (isIos() && !isInstalled()) return 'install-first';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const key = await fetch('/api/push/key').catch(() => null);
  if (!key?.ok) return 'not-set-up';
  const sub = await (await registration())?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

/** The VAPID key arrives as URL-safe base64; the browser wants bytes. */
function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function post(path: string, body?: unknown): Promise<void> {
  const res = await fetch(path, {
    method: 'POST',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin'
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Something went wrong. Try again.');
}

/** Asks the browser for permission, subscribes, and sends a test reminder. Returns the new state. */
export async function turnOnReminders(): Promise<ReminderState> {
  if ((await Notification.requestPermission()) !== 'granted') return 'blocked';
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = (await (await fetch('/api/push/key')).json()) as { publicKey: string };
  let sub: PushSubscription;
  try {
    sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  } catch {
    throw new Error("This browser couldn't set up reminders. Check that notifications are allowed for this site, then try again.");
  }
  await post('/api/push/subscribe', sub.toJSON());
  await post('/api/push/test');
  return 'on';
}

export async function turnOffReminders(): Promise<ReminderState> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) {
    await post('/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  return 'off';
}
