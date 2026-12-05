import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';

type NodeHandler = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;

/**
 * In production one server does everything: Fastify answers /api/* and hands every other GET to the
 * built SvelteKit app (apps/web/build/handler.js from adapter-node). One origin means the sign-in
 * cookie works with no CORS setup, and one free Render service instead of two.
 * Returns false when the web app has not been built, so the API still starts on its own.
 */
export async function serveWeb(app: FastifyInstance, buildDir: string): Promise<boolean> {
  const file = join(buildDir, 'handler.js');
  if (!existsSync(file)) return false;
  const { handler } = (await import(pathToFileURL(file).href)) as { handler: NodeHandler };

  app.route({
    method: ['GET', 'HEAD'],
    url: '/*',
    handler(request, reply) {
      // An unknown /api address is a mistake, not a page: answer like the rest of the API.
      if (request.url.startsWith('/api/')) return reply.code(404).send({ error: 'Not found.' });
      reply.hijack();
      handler(request.raw, reply.raw, () => {
        reply.raw.statusCode = 404;
        reply.raw.end('Not found');
      });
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
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // Location is used for "Use my location"; nothing else needs device access.
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    if (https) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  });
}
