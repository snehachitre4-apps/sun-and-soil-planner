import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createAuth, type AnyDb } from '../src/auth.js';
import * as schema from '../src/db/schema.js';

// Real migrations on in-memory Postgres (PGlite), real Better Auth: sign up, sign in, save a garden.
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

const origin = { origin: 'http://localhost:5173' };
const cookieFrom = (res: { headers: Record<string, unknown> }) => {
  const set = res.headers['set-cookie'];
  return (Array.isArray(set) ? set : [String(set)]).map((c) => String(c).split(';')[0]).join('; ');
};
async function signUp(email: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    headers: origin,
    payload: { email, password: 'long-enough-pw', name: email.split('@')[0] },
  });
  expect(res.statusCode, res.body).toBe(200);
  return cookieFrom(res);
}

const garden = {
  zip: '66502',
  bed: { lengthIn: 96, widthIn: 48, orientation: 'east-west' },
  plantings: [{ cropId: 'tomato', quantity: 2, trellised: false }],
};

describe('sign-in and saved gardens', () => {
  let ana = '';

  it('signs up with email and password, and never stores the password itself', async () => {
    ana = await signUp('ana@example.com');
    expect(ana).toContain('better-auth.session_token=');
    const [account] = await db.select().from(schema.accounts);
    expect(account!.providerId).toBe('credential');
    expect(account!.password).not.toContain('long-enough-pw');
  });

  it('rejects a short password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers: origin,
      payload: { email: 'short@example.com', password: 'short', name: 'Short' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('asks guests to sign in', async () => {
    expect((await app.inject({ url: '/api/gardens/mine' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PUT', url: '/api/gardens/mine', payload: { setup: garden } })).statusCode).toBe(401);
  });

  it('saves and reads back a garden, dropping anything invalid', async () => {
    expect((await app.inject({ url: '/api/gardens/mine', headers: { cookie: ana } })).statusCode).toBe(404);
    const put = await app.inject({
      method: 'PUT',
      url: '/api/gardens/mine',
      headers: { cookie: ana },
      payload: { setup: { ...garden, zip: 'nope', extra: 1 } },
    });
    expect(put.statusCode).toBe(200);
    const got = await app.inject({ url: '/api/gardens/mine', headers: { cookie: ana } });
    expect(got.json().setup).toMatchObject({ bed: garden.bed, plantings: garden.plantings, activeBedId: 'bed-1' });
    expect(got.json().setup.zip).toBeUndefined();

    await app.inject({ method: 'PUT', url: '/api/gardens/mine', headers: { cookie: ana }, payload: { setup: garden } });
    expect((await app.inject({ url: '/api/gardens/mine', headers: { cookie: ana } })).json().setup).toMatchObject(garden);
    expect(await db.select().from(schema.gardens)).toHaveLength(1);
  });

  it('keeps each user to their own garden', async () => {
    const ben = await signUp('ben@example.com');
    expect((await app.inject({ url: '/api/gardens/mine', headers: { cookie: ben } })).statusCode).toBe(404);
  });

  it('signs in again with the same password', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: origin,
      payload: { email: 'ana@example.com', password: 'long-enough-pw' },
    });
    expect(res.statusCode).toBe(200);
    const again = cookieFrom(res);
    expect((await app.inject({ url: '/api/gardens/mine', headers: { cookie: again } })).json().setup).toMatchObject(garden);
  });

  it('rejects a body that is not a garden', async () => {
    const res = await app.inject({ method: 'PUT', url: '/api/gardens/mine', headers: { cookie: ana }, payload: { setup: garden, admin: true } });
    expect(res.statusCode).toBe(400);
  });
});

describe('without sign-in set up', () => {
  it('answers 503 so guests still get everything else', async () => {
    const plain = buildApp();
    expect((await plain.inject({ url: '/api/gardens/mine' })).statusCode).toBe(503);
    expect((await plain.inject({ method: 'POST', url: '/api/auth/sign-in/email', payload: {} })).statusCode).toBe(503);
    await plain.close();
  });
});
