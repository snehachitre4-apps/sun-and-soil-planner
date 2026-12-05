import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createAuth, type AnyDb } from '../src/auth.js';
import * as schema from '../src/db/schema.js';

const client = new PGlite();
const db = drizzle(client, { schema }) as unknown as AnyDb;
const auth = createAuth(db, { secret: 'test-secret-that-is-at-least-32-characters-long', baseURL: 'http://localhost:5173' });
const app = buildApp({ auth, gardenDb: db });

beforeAll(async () => {
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
});
afterAll(async () => {
  await app.close();
  await client.close();
});

async function signUp(email: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    headers: { origin: 'http://localhost:5173' },
    payload: { email, password: 'long-enough-pw', name: 'x' },
  });
  const set = res.headers['set-cookie'];
  return (Array.isArray(set) ? set : [String(set)]).map((c) => c.split(';')[0]).join('; ');
}

const tomato = { cropId: 'tomato', cropName: 'Tomato', variety: 'Sungold', status: 'have', favourite: true, packets: 2, packetYear: 2025, notes: '' };

describe('my seeds', () => {
  let ana = '';
  let ben = '';
  let id = '';

  beforeAll(async () => {
    ana = await signUp('ana@example.com');
    ben = await signUp('ben@example.com');
  });

  it('asks guests to sign in', async () => {
    expect((await app.inject({ url: '/api/seeds' })).statusCode).toBe(401);
  });

  it('adds, lists, changes and deletes a seed', async () => {
    const add = await app.inject({ method: 'POST', url: '/api/seeds', headers: { cookie: ana }, payload: tomato });
    expect(add.statusCode).toBe(201);
    id = add.json().id;
    expect((await app.inject({ url: '/api/seeds', headers: { cookie: ana } })).json()).toEqual([{ id, ...tomato }]);

    const put = await app.inject({ method: 'PUT', url: `/api/seeds/${id}`, headers: { cookie: ana }, payload: { ...tomato, packets: 0, status: 'want' } });
    expect(put.json()).toMatchObject({ id, packets: 0, status: 'want' });
  });

  it('rejects a bad seed with a plain reason', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/seeds', headers: { cookie: ana }, payload: { ...tomato, packetYear: 1700 } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Packet year/);
  });

  it('never lets one user see or change another user\'s seeds', async () => {
    expect((await app.inject({ url: '/api/seeds', headers: { cookie: ben } })).json()).toEqual([]);
    expect((await app.inject({ method: 'PUT', url: `/api/seeds/${id}`, headers: { cookie: ben }, payload: tomato })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/seeds/${id}`, headers: { cookie: ben } })).statusCode).toBe(404);
  });

  it('adds many at once, or none if one is bad', async () => {
    const bad = await app.inject({
      method: 'POST',
      url: '/api/seeds/bulk',
      headers: { cookie: ben },
      payload: { seeds: [tomato, { cropName: '' }] },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toMatch(/^Seed 2:/);
    expect((await app.inject({ url: '/api/seeds', headers: { cookie: ben } })).json()).toEqual([]);

    const ok = await app.inject({
      method: 'POST',
      url: '/api/seeds/bulk',
      headers: { cookie: ben },
      payload: { seeds: [tomato, { cropName: 'Kale', status: 'want' }] },
    });
    expect(ok.statusCode).toBe(201);
    expect((await app.inject({ url: '/api/seeds', headers: { cookie: ben } })).json().map((s: { cropName: string }) => s.cropName)).toEqual(['Kale', 'Tomato']);
  });

  it('deletes a seed', async () => {
    expect((await app.inject({ method: 'DELETE', url: `/api/seeds/${id}`, headers: { cookie: ana } })).statusCode).toBe(204);
    expect((await app.inject({ url: '/api/seeds', headers: { cookie: ana } })).json()).toEqual([]);
  });

  it('rejects an id that is not a uuid', async () => {
    expect((await app.inject({ method: 'DELETE', url: '/api/seeds/abc', headers: { cookie: ana } })).statusCode).toBe(400);
  });
});
