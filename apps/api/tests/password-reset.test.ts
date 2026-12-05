import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createAuth, type AnyDb } from '../src/auth.js';
import * as schema from '../src/db/schema.js';
import type { Email } from '../src/mail.js';

const origin = 'http://localhost:5173';
const client = new PGlite();
const db = drizzle(client, { schema }) as unknown as AnyDb;
const outbox: Email[] = [];
const auth = createAuth(db, {
  secret: 'test-secret-that-is-at-least-32-characters-long',
  baseURL: origin,
  rateLimit: false,
  sendEmail: async (e) => void outbox.push(e),
});
const app = buildApp({ auth, gardenDb: db, passwordReset: true });

beforeAll(async () => {
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
});
afterAll(async () => {
  await app.close();
  await client.close();
});

const post = (url: string, payload: object) => app.inject({ method: 'POST', url, headers: { origin }, payload });
const signIn = (password: string) => post('/api/auth/sign-in/email', { email: 'ana@example.com', password });

describe('forgot password', () => {
  it('tells the sign-in screen it can offer a reset', async () => {
    expect((await app.inject({ url: '/api/account/features' })).json()).toEqual({ signIn: true, passwordReset: true });
    expect((await buildApp({ auth }).inject({ url: '/api/account/features' })).json()).toEqual({ signIn: true, passwordReset: false });
  });

  it('emails a link, and the link sets a new password', async () => {
    await post('/api/auth/sign-up/email', { email: 'ana@example.com', password: 'old-password-1', name: 'Ana' });
    const res = await post('/api/auth/request-password-reset', { email: 'ana@example.com', redirectTo: '/reset-password' });
    expect(res.statusCode).toBe(200);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe('ana@example.com');
    const link = outbox[0]!.text.match(/https?:\/\/\S+/)![0];

    // Opening the link sends the browser to our /reset-password page with the token.
    const open = await app.inject({ url: link.replace(origin, '') });
    expect(open.statusCode).toBe(302);
    const token = new URL(open.headers.location as string, origin).searchParams.get('token')!;
    expect(token).toBeTruthy();

    expect((await post('/api/auth/reset-password', { token, newPassword: 'new-password-2' })).statusCode).toBe(200);
    expect((await signIn('old-password-1')).statusCode).toBe(401);
    expect((await signIn('new-password-2')).statusCode).toBe(200);
    // A link works once.
    expect((await post('/api/auth/reset-password', { token, newPassword: 'another-pass-3' })).statusCode).toBe(400);
  });

  it('answers the same for an unknown email and sends nothing', async () => {
    outbox.length = 0;
    const res = await post('/api/auth/request-password-reset', { email: 'nobody@example.com', redirectTo: '/reset-password' });
    expect(res.statusCode).toBe(200);
    expect(outbox).toHaveLength(0);
  });
});
