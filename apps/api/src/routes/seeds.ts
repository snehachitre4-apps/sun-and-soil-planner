import { checkSeed, SEED_LIMITS, type Seed, type SeedInput } from '@sun-and-soil/domain';
import { and, asc, count, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { currentUser, type AnyDb, type Auth } from '../auth.js';
import { userSeeds } from '../db/schema.js';

type Row = typeof userSeeds.$inferSelect;
const toSeed = (r: Row): Seed => ({
  id: r.id,
  cropId: r.cropId,
  cropName: r.cropName,
  variety: r.variety,
  status: r.status as Seed['status'],
  favourite: r.favourite,
  packets: r.packets,
  packetYear: r.packetYear,
  notes: r.notes,
});

const idParam = { type: 'object', required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } } as const;

/**
 * My seeds for the signed-in user: list, add, change, delete, and add many at once (CSV import).
 * Every seed goes through checkSeed, and a user can only ever touch their own rows.
 */
export function seedRoutes(app: FastifyInstance, auth: Auth | null, db: AnyDb | null): void {
  const thisYear = () => new Date().getFullYear();

  async function user(request: FastifyRequest, reply: FastifyReply) {
    if (!auth || !db) {
      reply.code(503).send({ error: 'Sign-in is not set up on this server.' });
      return null;
    }
    const u = await currentUser(auth, request);
    if (!u) reply.code(401).send({ error: 'Sign in to keep your seeds in your account.' });
    return u;
  }

  async function roomFor(userId: string, adding: number) {
    const [{ n }] = (await db!.select({ n: count() }).from(userSeeds).where(eq(userSeeds.userId, userId))) as [{ n: number }];
    return n + adding <= SEED_LIMITS.perUser;
  }

  app.get('/api/seeds', async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const rows = await db!.select().from(userSeeds).where(eq(userSeeds.userId, u.id)).orderBy(asc(userSeeds.cropName), asc(userSeeds.variety));
    return rows.map(toSeed);
  });

  app.post('/api/seeds', async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const c = checkSeed(request.body, thisYear());
    if (!c.ok) return reply.code(400).send({ error: c.errors.join(' ') });
    if (!(await roomFor(u.id, 1))) return reply.code(400).send({ error: `You can keep up to ${SEED_LIMITS.perUser} seeds.` });
    const [row] = await db!.insert(userSeeds).values({ ...c.seed, userId: u.id }).returning();
    return reply.code(201).send(toSeed(row!));
  });

  app.put('/api/seeds/:id', { schema: { params: idParam } }, async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const c = checkSeed(request.body, thisYear());
    if (!c.ok) return reply.code(400).send({ error: c.errors.join(' ') });
    const { id } = request.params as { id: string };
    const [row] = await db!.update(userSeeds).set(c.seed).where(and(eq(userSeeds.id, id), eq(userSeeds.userId, u.id))).returning();
    if (!row) return reply.code(404).send({ error: 'Seed not found.' });
    return toSeed(row);
  });

  app.delete('/api/seeds/:id', { schema: { params: idParam } }, async (request, reply) => {
    const u = await user(request, reply);
    if (!u) return;
    const { id } = request.params as { id: string };
    const gone = await db!.delete(userSeeds).where(and(eq(userSeeds.id, id), eq(userSeeds.userId, u.id))).returning({ id: userSeeds.id });
    if (gone.length === 0) return reply.code(404).send({ error: 'Seed not found.' });
    return reply.code(204).send();
  });

  /** Adds many seeds (a CSV import, or a guest's list at sign-in). All valid, or nothing is added. */
  app.post(
    '/api/seeds/bulk',
    { bodyLimit: 512 * 1024, schema: { body: { type: 'object', required: ['seeds'], additionalProperties: false, properties: { seeds: { type: 'array', maxItems: SEED_LIMITS.perUser } } } } },
    async (request, reply) => {
      const u = await user(request, reply);
      if (!u) return;
      const checked = (request.body as { seeds: unknown[] }).seeds.map((s) => checkSeed(s, thisYear()));
      const bad = checked.findIndex((c) => !c.ok);
      if (bad >= 0) {
        const c = checked[bad] as { ok: false; errors: string[] };
        return reply.code(400).send({ error: `Seed ${bad + 1}: ${c.errors.join(' ')}` });
      }
      const seeds = checked.map((c) => (c as { ok: true; seed: SeedInput }).seed);
      if (seeds.length === 0) return [];
      if (!(await roomFor(u.id, seeds.length))) return reply.code(400).send({ error: `You can keep up to ${SEED_LIMITS.perUser} seeds.` });
      const rows = await db!.insert(userSeeds).values(seeds.map((s) => ({ ...s, userId: u.id }))).returning();
      return reply.code(201).send(rows.map(toSeed));
    },
  );
}
