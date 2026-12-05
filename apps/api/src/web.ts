import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Serves the built web app (apps/web/build, a plain folder from adapter-static) so `npm start` runs
 * everything in one process. Live, the same folder is a free Render static site that forwards /api
 * here (render.yaml), so pages open at once even while this server is still waking up.
 * Any address that is not a file gets index.html, and the browser draws the page.
 * Returns false when the web app has not been built, so the API still starts on its own.
 */
export async function serveWeb(app: FastifyInstance, buildDir: string, siteUrl?: string): Promise<boolean> {
  // Live, pages belong on the static site. A visit to this server's own address is sent there,
  // so an old link still works and sign-in always happens on the address the cookie belongs to.
  const site = siteUrl?.startsWith('https://') ? new URL(siteUrl) : null;
  const root = normalize(buildDir);
  const index = join(root, 'index.html');
  if (!existsSync(index)) return false;

  app.route({
    method: ['GET', 'HEAD'],
    url: '/*',
    async handler(request, reply) {
      let path = '/';
      try {
        path = decodeURIComponent(request.url.split('?')[0] ?? '/');
      } catch {
        // A broken %-escape is not a file; it gets the page like any other address.
      }
      // An unknown /api address is a mistake, not a page: answer like the rest of the API.
      if (path.startsWith('/api/')) return reply.code(404).send({ error: 'Not found.' });
      if (site && request.host !== site.host) return reply.redirect(new URL(request.url, site).href, 302);
      const file = normalize(join(root, path));
      const inside = file.startsWith(root + sep);
      const isFile = inside && (await stat(file).catch(() => null))?.isFile();
      const chosen = isFile ? file : index;
      // Hashed app files never change; the page and the service worker must always be fresh.
      reply.header('cache-control', path.startsWith('/_app/immutable/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      reply.type(TYPES[extname(chosen)] ?? 'application/octet-stream');
      return reply.send(await readFile(chosen));
    },
  });
  return true;
}

/**
 * Safe browser headers on every response, pages and API alike. The page's Content-Security-Policy
 * comes from SvelteKit (vite.config.ts), which knows its own inline scripts.
 */
export function securityHeaders(app: FastifyInstance, https: boolean): void {
  app.addHook('onRequest', async (_request, reply) => {
    const res = reply.raw;
    // Marks answers from this app. The service worker only caches these, never a host's own
    // "waking up" page, which can arrive with status 200 while the free server starts.
    res.setHeader('X-Sun-And-Soil', '1');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // Location is used for "Use my location"; nothing else needs device access.
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  });
}
