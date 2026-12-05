import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createAuth, type AnyDb } from '../src/auth.js';
import * as schema from '../src/db/schema.js';
import type { PushTarget } from '../src/routes/push.js';

const client = new PGlite();
const db = drizzle(client, { schema }) as unknown as AnyDb;
const auth = createAuth(db, { secret: 'test-secret-that-is-at-least-32-characters-long', baseURL: 'http://localhost:5173' });

const sent: { endpoint: string; title: string; body: string }[] = [];
const goneEndpoints = new Set<string>();
const app = buildApp({
  auth,
  gardenDb: db,
  push: {
    publicKey: 'BPublicKey',
    cronSecret: 'cron-secret-long-enough',
    send: async (target, payload) => {
      if (goneEndpoints.has(target.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 });
      sent.push({ endpoint: target.endpoint, title: payload.title, body: payload.body });
    },
  },
});

beforeAll(async () => {
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
});
afterAll(async () => {
  await app.close();
  await client.close();
});

async function signUp(email: string): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/auth/sign-up/email', headers: { origin: 'http://localhost:5173' }, payload: { email, password: 'long-enough-pw', name: 'x' } });
  const set = res.headers['set-cookie'];
  return (Array.isArray(set) ? set : [String(set)]).map((c) => c.split(';')[0]).join('; ');
}

const station = { stationId: 'X', name: 'MANHATTAN', state: 'KS', elevationFt: 1000, lat: 39.2, lon: -96.6, lastSpring32F: '04-15', firstFall32F: '10-18', frostFree: false };
const garden = {
  zip: '66502',
  climate: { zip: '66502', zone: null, location: { lat: 39.2, lon: -96.6 }, station, stationDistanceMi: 3 },
  bed: { lengthIn: 96, widthIn: 48, orientation: 'east-west' },
  plantings: [{ cropId: 'tomato', quantity: 2, trellised: false }],
};
const phone = (n: number): PushTarget => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: 'p', auth: 'a' } });
const cron = (today: string, secret = 'cron-secret-long-enough') =>
  app.inject({ method: 'POST', url: '/api/push/send-due', headers: { authorization: `Bearer ${secret}` }, payload: { today } });

describe('phone reminders', () => {
  let ana = '';
  let tomatoStartDay = '';

  beforeAll(async () => {
    ana = await signUp('ana@example.com');
    expect((await app.inject({ method: 'PUT', url: '/api/gardens/mine', headers: { cookie: ana }, payload: { setup: garden } })).statusCode).toBe(200);
    const { buildCountdown } = await import('@sun-and-soil/domain');
    const { loadReferenceData } = await import('../src/reference-data.js');
    const data = loadReferenceData();
    tomatoStartDay = buildCountdown('2027-04-15', [data.cropById.get('tomato')!], data.plantingTimes).tasks.find((t) => t.kind === 'start-indoors')!.from;
  });

  it('gives the public key, and asks guests to sign in before subscribing', async () => {
    expect((await app.inject({ url: '/api/push/key' })).json()).toEqual({ publicKey: 'BPublicKey' });
    expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', payload: phone(1) })).statusCode).toBe(401);
  });

  it('turns reminders on for a browser and sends a test', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', headers: { cookie: ana }, payload: phone(1) })).statusCode).toBe(201);
    // Subscribing the same browser again is fine.
    expect((await app.inject({ method: 'POST', url: '/api/push/subscribe', headers: { cookie: ana }, payload: phone(1) })).statusCode).toBe(201);
    expect((await app.inject({ method: 'POST', url: '/api/push/test', headers: { cookie: ana } })).json()).toEqual({ sent: 1 });
    expect(sent.at(-1)!.title).toBe('Reminders are on');
  });

  it('refuses the daily trigger without the secret', async () => {
    expect((await cron(tomatoStartDay, 'wrong-secret-of-same-len')).statusCode).toBe(401);
  });

  it('sends the job that starts today, once', async () => {
    sent.length = 0;
    expect((await cron(tomatoStartDay)).json()).toMatchObject({ sent: 1 });
    expect(sent).toEqual([{ endpoint: 'https://push.example/1', title: 'Start tomato seeds indoors', body: 'Its window opens today. Open your plan for details.' }]);
    expect((await cron(tomatoStartDay)).json()).toMatchObject({ checked: 0, sent: 0 });
  });

  it('sends nothing on a day with no job', async () => {
    sent.length = 0;
    expect((await cron('2027-07-30')).json()).toMatchObject({ sent: 0 });
  });

  it('forgets a browser the push service says is gone', async () => {
    await app.inject({ method: 'POST', url: '/api/push/subscribe', headers: { cookie: ana }, payload: phone(2) });
    goneEndpoints.add('https://push.example/2');
    expect((await app.inject({ method: 'POST', url: '/api/push/test', headers: { cookie: ana } })).json()).toEqual({ sent: 1 });
    expect((await db.select().from(schema.pushSubscriptions)).map((s) => s.endpoint)).toEqual(['https://push.example/1']);
  });

  it('turns reminders off', async () => {
    await app.inject({ method: 'POST', url: '/api/push/unsubscribe', headers: { cookie: ana }, payload: { endpoint: phone(1).endpoint } });
    expect(await db.select().from(schema.pushSubscriptions)).toEqual([]);
  });
});
