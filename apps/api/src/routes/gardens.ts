import { cleanGardenSetup } from '@sun-and-soil/domain';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { currentUser, type AnyDb, type Auth } from '../auth.js';
import { gardens } from '../db/schema.js';

/**
 * The signed-in user's garden. One garden per account, holding up to 12 beds (packages/domain beds.ts).
 * GET answers 404 until the first save. PUT replaces it, after the same check the browser uses.
 */
export function gardenRoutes(app: FastifyInstance, auth: Auth | null, db: AnyDb | null): void {
  const signedIn = async (request: Parameters<typeof currentUser>[1]) => (auth ? currentUser(auth, request) : null);

  app.get('/api/gardens/mine', async (request, reply) => {
    if (!auth || !db) return reply.code(503).send({ error: 'Sign-in is not set up on this server.' });
    const user = await signedIn(request);
    if (!user) return reply.code(401).send({ error: 'Sign in to see your saved garden.' });
    const [row] = await db.select().from(gardens).where(eq(gardens.userId, user.id)).orderBy(desc(gardens.updatedAt)).limit(1);
    if (!row) return reply.code(404).send({ error: 'No garden saved yet.' });
    return { id: row.id, name: row.name, setup: cleanGardenSetup(row.setup), updatedAt: row.updatedAt.toISOString() };
  });

  app.put(
    '/api/gardens/mine',
    {
      bodyLimit: 256 * 1024,
      schema: {
        body: {
          type: 'object',
          required: ['setup'],
          additionalProperties: false,
          properties: { setup: { type: 'object' } },
        },
      },
    },
    async (request, reply) => {
      if (!auth || !db) return reply.code(503).send({ error: 'Sign-in is not set up on this server.' });
      const user = await signedIn(request);
      if (!user) return reply.code(401).send({ error: 'Sign in to save your garden.' });
      const setup = cleanGardenSetup((request.body as { setup: unknown }).setup);

      const [existing] = await db.select({ id: gardens.id }).from(gardens).where(eq(gardens.userId, user.id)).limit(1);
      const [row] = existing
        ? await db
            .update(gardens)
            .set({ setup })
            .where(and(eq(gardens.id, existing.id), eq(gardens.userId, user.id)))
            .returning()
        : await db.insert(gardens).values({ userId: user.id, setup }).returning();
      return { id: row!.id, name: row!.name, setup, updatedAt: row!.updatedAt.toISOString() };
    },
  );
}
