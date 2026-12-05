import { dueReminder, type Reminder } from '@sun-and-soil/domain';
import { and, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { currentUser, type AnyDb, type Auth } from '../auth.js';
import { gardens, pushSubscriptions } from '../db/schema.js';
import type { ReferenceData } from '../reference-data.js';

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Sends one notification. Rejects with { statusCode } from the push service; 404 or 410 means the browser is gone. */
export type PushSender = (target: PushTarget, payload: Reminder & { url: string }) => Promise<void>;

export interface PushOptions {
  /** VAPID public key, given to the browser when it subscribes. */
  publicKey: string;
  send: PushSender;
  /** Shared secret for the daily trigger (CRON_SECRET). */
  cronSecret: string;
}

const subscribeBody = {
  type: 'object',
  required: ['endpoint', 'keys'],
  additionalProperties: false,
  properties: {
    endpoint: { type: 'string', pattern: '^https://', maxLength: 1000 },
    keys: {
      type: 'object',
      required: ['p256dh', 'auth'],
      additionalProperties: false,
      properties: { p256dh: { type: 'string', minLength: 1, maxLength: 200 }, auth: { type: 'string', minLength: 1, maxLength: 100 } },
    },
  },
} as const;
const endpointBody = {
  type: 'object',
  required: ['endpoint'],
  additionalProperties: false,
  properties: { endpoint: { type: 'string', maxLength: 1000 } },
} as const;

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
const gone = (error: unknown) => [404, 410].includes((error as { statusCode?: number }).statusCode ?? 0);

/**
 * Opt-in phone reminders. A signed-in person turns them on per browser; once a day the trigger calls
 * /api/push/send-due, which sends each garden the planting jobs whose window opens that day.
 */
export function pushRoutes(app: FastifyInstance, auth: Auth | null, db: AnyDb | null, data: ReferenceData, push: PushOptions | null): void {
  async function user(request: FastifyRequest, reply: FastifyReply) {
    if (!auth || !db || !push) {
      reply.code(503).send({ error: 'Reminders are not set up on this server.' });
      return null;
    }
    const u = await currentUser(auth, request);
    if (!u) reply.code(401).send({ error: 'Sign in to get reminders.' });
    return u;
  }

  app.get('/api/push/key', async (_request, reply) => {
    if (!push || !auth || !db) return reply.code(503).send({ error: 'Reminders are not set up on this server.' });
    return { publicKey: push.publicKey };
  });

  app.post('/api/push/subscribe', { schema: { body: subscribeBody } }, async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const { endpoint, keys } = request.body as PushTarget;
    // One browser belongs to whoever signed in on it last.
    await db!
      .insert(pushSubscriptions)
      .values({ userId: u.id, endpoint, p256dh: keys.p256dh, auth: keys.auth })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: u.id, p256dh: keys.p256dh, auth: keys.auth } });
    return reply.code(201).send({ on: true });
  });

  app.post('/api/push/unsubscribe', { schema: { body: endpointBody } }, async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const { endpoint } = request.body as { endpoint: string };
    await db!.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, u.id)));
    return { on: false };
  });

  /** Sends "Reminders are on" to this person's browsers, so they can see one arrive. */
  app.post('/api/push/test', async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const subs = await db!.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, u.id));
    let sent = 0;
    for (const s of subs) {
      try {
        await push!.send(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          { title: 'Reminders are on', body: "We'll tell you on the day a planting job starts.", tag: 'sun-and-soil-test', url: '/plan' },
        );
        sent++;
      } catch (error) {
        if (gone(error)) await db!.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      }
    }
    return { sent };
  });

  /** The daily trigger. today: YYYY-MM-DD, defaults to the server's date (UTC). */
  app.post(
    '/api/push/send-due',
    { schema: { body: { type: ['object', 'null'], additionalProperties: false, properties: { today: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } } } } },
    async (request, reply) => {
      if (!push || !db) return reply.code(503).send({ error: 'Reminders are not set up on this server.' });
      const given = (request.headers.authorization ?? '').replace(/^Bearer /, '');
      if (!sameSecret(given, push.cronSecret)) return reply.code(401).send({ error: 'Not allowed.' });
      const today = (request.body as { today?: string } | null)?.today ?? new Date().toISOString().slice(0, 10);

      const subs = await db
        .select()
        .from(pushSubscriptions)
        .where(or(isNull(pushSubscriptions.lastSentOn), ne(pushSubscriptions.lastSentOn, today)));
      const userIds = [...new Set(subs.map((s) => s.userId))];
      const rows = userIds.length
        ? await db.select().from(gardens).where(inArray(gardens.userId, userIds)).orderBy(desc(gardens.updatedAt))
        : [];
      const gardenOf = new Map<string, (typeof rows)[number]>();
      for (const g of rows) if (!gardenOf.has(g.userId)) gardenOf.set(g.userId, g);

      let sent = 0;
      let removed = 0;
      for (const s of subs) {
        const garden = gardenOf.get(s.userId);
        const reminder = garden ? dueReminder(garden.setup, data.crops.crops, data.plantingTimes, today) : null;
        if (!reminder) continue;
        try {
          await push.send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, { ...reminder, url: '/plan' });
          await db.update(pushSubscriptions).set({ lastSentOn: today }).where(eq(pushSubscriptions.id, s.id));
          sent++;
        } catch (error) {
          if (gone(error)) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
            removed++;
          } else request.log.warn({ err: error }, 'push failed');
        }
      }
      return { today, checked: subs.length, sent, removed };
    },
  );
}
