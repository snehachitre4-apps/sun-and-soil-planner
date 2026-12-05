import { addDays, CARE_LIMITS, checkCareEntry, type CareEntry, type CareEntryInput } from '@sun-and-soil/domain';
import { and, count, desc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { currentUser, type AnyDb, type Auth } from '../auth.js';
import { careLog } from '../db/schema.js';

type Row = typeof careLog.$inferSelect;
const toEntry = (r: Row): CareEntry => ({
  id: r.id,
  date: r.day,
  kind: r.kind as CareEntry['kind'],
  cropId: r.cropId,
  cropName: r.cropName,
  amount: r.amount === null ? null : Number(r.amount),
  unit: r.unit as CareEntry['unit'],
  note: r.note,
});
const toRow = (e: CareEntryInput) => ({ day: e.date, kind: e.kind, cropId: e.cropId, cropName: e.cropName, amount: e.amount, unit: e.unit, note: e.note });

const idParam = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } } as const;

/**
 * The signed-in user's care log: list, add, change, delete, and add many (a guest's log at sign-in).
 * The server doesn't know the gardener's time zone, so "today" here is one day ahead of UTC.
 */
export function careLogRoutes(app: FastifyInstance, auth: Auth | null, db: AnyDb | null): void {
  const today = () => addDays(new Date().toISOString().slice(0, 10), 1);

  async function user(request: FastifyRequest, reply: FastifyReply) {
    if (!auth || !db) {
      reply.code(503).send({ error: 'Sign-in is not set up on this server.' });
      return null;
    }
    const u = await currentUser(auth, request);
    if (!u) reply.code(401).send({ error: 'Sign in to keep your care log in your account.' });
    return u;
  }

  async function roomFor(userId: string, adding: number) {
    const [{ n }] = (await db!.select({ n: count() }).from(careLog).where(eq(careLog.userId, userId))) as [{ n: number }];
    return n + adding <= CARE_LIMITS.perUser;
  }
  const full = `You can keep up to ${CARE_LIMITS.perUser} log entries.`;

  app.get('/api/care-log', async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const rows = await db!.select().from(careLog).where(eq(careLog.userId, u.id)).orderBy(desc(careLog.day), desc(careLog.createdAt));
    return rows.map(toEntry);
  });

  app.post('/api/care-log', async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const c = checkCareEntry(request.body, today());
    if (!c.ok) return reply.code(400).send({ error: c.errors.join(' ') });
    if (!(await roomFor(u.id, 1))) return reply.code(400).send({ error: full });
    const [row] = await db!.insert(careLog).values({ ...toRow(c.entry), userId: u.id }).returning();
    return reply.code(201).send(toEntry(row!));
  });

  app.put('/api/care-log/:id', { schema: { params: idParam } }, async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const c = checkCareEntry(request.body, today());
    if (!c.ok) return reply.code(400).send({ error: c.errors.join(' ') });
    const { id } = request.params as { id: string };
    const [row] = await db!.update(careLog).set(toRow(c.entry)).where(and(eq(careLog.id, id), eq(careLog.userId, u.id))).returning();
    if (!row) return reply.code(404).send({ error: 'Entry not found.' });
    return toEntry(row);
  });

  app.delete('/api/care-log/:id', { schema: { params: idParam } }, async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const { id } = request.params as { id: string };
    const gone = await db!.delete(careLog).where(and(eq(careLog.id, id), eq(careLog.userId, u.id))).returning({ id: careLog.id });
    if (gone.length === 0) return reply.code(404).send({ error: 'Entry not found.' });
    return reply.code(204).send();
  });

  /** Adds many entries at once (a guest's log at sign-in). All valid, or nothing is added. */
  app.post(
    '/api/care-log/bulk',
    {
      bodyLimit: 2 * 1024 * 1024,
      schema: { body: { type: 'object', required: ['entries'], additionalProperties: false, properties: { entries: { type: 'array', maxItems: CARE_LIMITS.perUser } } } },
    },
    async (request, reply) => {
      const u = await user(request, reply);
      if (!u) return;
      const checked = (request.body as { entries: unknown[] }).entries.map((e) => checkCareEntry(e, today()));
      const bad = checked.findIndex((c) => !c.ok);
      if (bad >= 0) return reply.code(400).send({ error: `Entry ${bad + 1}: ${(checked[bad] as { errors: string[] }).errors.join(' ')}` });
      const entries = checked.map((c) => (c as { ok: true; entry: CareEntryInput }).entry);
      if (entries.length === 0) return [];
      if (!(await roomFor(u.id, entries.length))) return reply.code(400).send({ error: full });
      const rows = await db!.insert(careLog).values(entries.map((e) => ({ ...toRow(e), userId: u.id }))).returning();
      return reply.code(201).send(rows.map(toEntry));
    },
  );
}
