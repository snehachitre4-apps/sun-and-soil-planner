import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createAuth, type AnyDb } from '../src/auth.js';
import * as schema from '../src/db/schema.js';
import { securityHeaders, serveWeb } from '../src/web.js';

const client = new PGlite();
const db = drizzle(client, { schema }) as unknown as AnyDb;
const auth = createAuth(db, { secret: 'test-secret-that-is-at-least-32-characters-long', baseURL: 'https://garden.example' });
const app = buildApp({ auth, gardenDb: db });
securityHeaders(app, true);

// A stand-in for the built web app (adapter-static): one page and one hashed app file.
const web = mkdtempSync(join(tmpdir(), 'web-build-'));
writeFileSync(join(web, 'index.html'), '<h1>page</h1>');
mkdirSync(join(web, '_app', 'immutable'), { recursive: true });
writeFileSync(join(web, '_app', 'immutable', 'app.js'), 'export {};');
writeFileSync(join(tmpdir(), 'secret.txt'), 'not for the web');

beforeAll(async () => {
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  expect(await serveWeb(app, web)).toBe(true);
});
afterAll(async () => {
  await app.close();
  await client.close();
});

describe('production server', () => {
  it('serves web pages and the API from one origin', async () => {
    const page = await app.inject({ url: '/' });
    expect(page.body).toBe('<h1>page</h1>');
    expect(page.headers['content-type']).toMatch(/text\/html/);
    expect((await app.inject({ url: '/api/health' })).json().status).toBe('ok');
  });

  it('answers every page address with index.html, and app files as themselves', async () => {
    const page = await app.inject({ url: '/plan?zip=66502' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toBe('<h1>page</h1>');
    expect(page.headers['cache-control']).toBe('no-cache');
    const file = await app.inject({ url: '/_app/immutable/app.js' });
    expect(file.body).toBe('export {};');
    expect(file.headers['cache-control']).toMatch(/immutable/);
  });

  it('never serves files from outside the build folder', async () => {
    for (const url of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt']) {
      expect((await app.inject({ url })).body).toBe('<h1>page</h1>');
    }
  });

  it('sends visits to its own address on to the static site', async () => {
    const other = buildApp();
    await serveWeb(other, web, 'https://garden.example');
    const res = await other.inject({ url: '/plan?x=1', headers: { host: 'api.example' } });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('https://garden.example/plan?x=1');
    expect((await other.inject({ url: '/plan', headers: { host: 'garden.example' } })).statusCode).toBe(200);
    await other.close();
  });

  it('answers an unknown API address with JSON, not a page', async () => {
    const res = await app.inject({ url: '/api/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'Not found.' });
  });

  it('starts without a web build', async () => {
    expect(await serveWeb(buildApp(), join(web, 'missing'))).toBe(false);
  });

  it('sends safe browser headers on pages and the API', async () => {
    for (const url of ['/', '/api/health']) {
      const h = (await app.inject({ url })).headers;
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['x-frame-options']).toBe('DENY');
      expect(h['strict-transport-security']).toMatch(/max-age=31536000/);
    }
  });

  it('slows down password guessing from one address', async () => {
    const tryIt = () =>
      app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        headers: { origin: 'https://garden.example', 'x-forwarded-for': '203.0.113.9' },
        payload: { email: 'nobody@example.com', password: 'wrong-password' },
      });
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await tryIt()).statusCode);
    expect(codes.slice(0, 5).every((c) => c === 401)).toBe(true);
    expect(codes[5]).toBe(429);
  });
});
