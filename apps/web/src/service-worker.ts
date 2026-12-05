/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';

/**
 * Makes the app open fast and work offline once it has been visited:
 * - app files (scripts, styles, fonts, icons) come from the cache;
 * - pages try the network for 4 seconds, then use the saved copy (a sleeping free server can take a minute);
 * - the cited reference data (/api/crops and friends) is saved so the plan still works offline;
 * - personal data (garden, seeds, log, sign-in) is never cached.
 */
const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `sun-and-soil-${version}`;
// Paths come relative to the base path; this app is served from "/".
const APP_FILES = [...immutable, ...assets].map(({ path }) => (path.startsWith('/') ? path : `/${path}`));
// Every page is the same index.html (adapter-static fallback); the browser draws the rest.
const PAGES = ['/'];
const REFERENCE = ['/api/crops', '/api/companions', '/api/companion-plants', '/api/planting-times'];

/** True for answers from our own server (see securityHeaders in apps/api/src/web.ts), not a host's holding page. */
const ours = (res: Response) => res.ok && res.headers.get('x-sun-and-soil') === '1';

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(APP_FILES);
      // Pages and reference data are a bonus: a failure here must not stop the install.
      await Promise.allSettled(
        [...PAGES, ...REFERENCE].map(async (url) => {
          const res = await fetch(url);
          if (ours(res)) await cache.put(url, res);
        })
      );
      await sw.skipWaiting();
    })()
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await sw.clients.claim();
    })()
  );
});

async function networkFirst(request: Request, timeoutMs: number, fallbackUrl?: string): Promise<Response> {
  const cache = await caches.open(CACHE);
  const saved = async () => (await cache.match(request)) ?? (fallbackUrl ? await cache.match(fallbackUrl) : undefined);
  const network = fetch(request).then(async (res) => {
    if (ours(res)) {
      cache.put(request, res.clone());
      return res;
    }
    // The server is asleep and the host sent its own page: show our saved copy instead, when there is one.
    return (await saved()) ?? res;
  });
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
  } catch {
    // Offline: fall through to the saved copy.
  }
  return (await saved()) ?? network;
}

sw.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;

  if (APP_FILES.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then((hit) => hit ?? fetch(request)));
  } else if (REFERENCE.includes(url.pathname)) {
    event.respondWith(networkFirst(request, 8000));
  } else if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, 4000, '/'));
  }
  // Everything else (personal data, sign-in, climate lookups) goes straight to the network.
});

// ---------- phone reminders ----------

sw.addEventListener('push', (event) => {
  const data = (() => {
    try {
      return event.data?.json() as { title?: string; body?: string; tag?: string; url?: string };
    } catch {
      return null;
    }
  })();
  event.waitUntil(
    sw.registration.showNotification(data?.title ?? 'Sun & Soil', {
      body: data?.body ?? 'A planting job starts today.',
      tag: data?.tag,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: data?.url ?? '/plan' }
    })
  );
});

// Tapping a reminder opens the plan, reusing an open tab when there is one.
sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data as { url?: string })?.url ?? '/plan', sw.location.origin).href;
  event.waitUntil(
    (async () => {
      for (const client of await sw.clients.matchAll({ type: 'window' })) {
        if ('focus' in client) {
          await (client as WindowClient).navigate(url);
          return (client as WindowClient).focus();
        }
      }
      return sw.clients.openWindow(url);
    })()
  );
});
