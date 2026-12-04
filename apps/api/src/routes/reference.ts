import type { FastifyInstance } from 'fastify';
import type { ReferenceData } from '../reference-data.js';

/** Read-only reference data. Sent with a cache header, since it only changes with a deploy. */
export function referenceRoutes(app: FastifyInstance, data: ReferenceData): void {
  app.get('/api/crops', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=3600');
    return data.crops;
  });

  app.get('/api/companions', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=3600');
    return data.companions;
  });

  app.get('/api/companion-plants', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=3600');
    return data.companionPlants;
  });

  app.get('/api/planting-times', async (_req, reply) => {
    reply.header('cache-control', 'public, max-age=3600');
    return data.plantingTimes;
  });
}
