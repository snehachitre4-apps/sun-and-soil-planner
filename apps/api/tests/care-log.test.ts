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

const pick = { date: '2026-06-10', kind: 'harvested', cropId: 'tomato', cropName: 'Tomato', amount: 2.25, unit: 'lb', note: 'first ripe ones' };

describe('care log', () => {
  let ana = '';
  let ben = '';
  let id = '';

  beforeAll(async () => {
    ana = await signUp('ana@example.com');
    ben = await signUp('ben@example.com');
  });

  it('asks guests to sign in', async () => {
    expect((await app.inject({ url: '/api/care-log' })).statusCode).toBe(401);
  });

  it('adds, lists and changes an entry, keeping the amount exact', async () => {
    const add = await app.inject({ method: 'POST', url: '/api/care-log', headers: { cookie: ana }, payload: pick });
    expect(add.statusCode).toBe(201);
    id = add.json().id;
    expect((await app.inject({ url: '/api/care-log', headers: { cookie: ana } })).json()).toEqual([{ id, ...pick }]);
    const put = await app.inject({ method: 'PUT', url: `/api/care-log/${id}`, headers: { cookie: ana }, payload: { ...pick, amount: 12, unit: 'oz' } });
    expect(put.json()).toMatchObject({ id, amount: 12, unit: 'oz' });
  });

  it('lists newest first', async () => {
    await app.inject({ method: 'POST', url: '/api/care-log', headers: { cookie: ana }, payload: { date: '2026-04-01', kind: 'sowed', cropName: 'Carrots' } });
    await app.inject({ method: 'POST', url: '/api/care-log', headers: { cookie: ana }, payload: { date: '2026-07-01', kind: 'watered', cropName: '' } });
    const days = (await app.inject({ url: '/api/care-log', headers: { cookie: ana } })).json().map((e: { date: string }) => e.date);
    expect(days).toEqual(['2026-07-01', '2026-06-10', '2026-04-01']);
  });

  it('rejects a bad entry with a plain reason', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/care-log', headers: { cookie: ana }, payload: { ...pick, date: '2999-01-01' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/future/);
  });

  it("never lets one user see or change another user's log", async () => {
    expect((await app.inject({ url: '/api/care-log', headers: { cookie: ben } })).json()).toEqual([]);
    expect((await app.inject({ method: 'PUT', url: `/api/care-log/${id}`, headers: { cookie: ben }, payload: pick })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/care-log/${id}`, headers: { cookie: ben } })).statusCode).toBe(404);
  });

  it('adds many at once, or none if one is bad', async () => {
    const bad = await app.inject({ method: 'POST', url: '/api/care-log/bulk', headers: { cookie: ben }, payload: { entries: [pick, { kind: 'dug' }] } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toMatch(/^Entry 2:/);
    const ok = await app.inject({ method: 'POST', url: '/api/care-log/bulk', headers: { cookie: ben }, payload: { entries: [pick, { ...pick, kind: 'thinned', amount: null }] } });
    expect(ok.statusCode).toBe(201);
    expect((await app.inject({ url: '/api/care-log', headers: { cookie: ben } })).json()).toHaveLength(2);
  });

  it('deletes an entry', async () => {
    expect((await app.inject({ method: 'DELETE', url: `/api/care-log/${id}`, headers: { cookie: ana } })).statusCode).toBe(204);
    expect((await app.inject({ url: '/api/care-log', headers: { cookie: ana } })).json()).toHaveLength(2);
  });
});
