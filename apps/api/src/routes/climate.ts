import type { FastifyInstance } from 'fastify';
import type { ClimateStore } from '../climate-store.js';

interface ClimateQuery {
  zip?: string;
  lat?: number;
  lon?: number;
}

/** GET /api/climate?zip=66502 or ?lat=39.2&lon=-96.6 → zone, nearest freeze station and its frost dates. */
export function climateRoutes(app: FastifyInstance, store: ClimateStore): void {
  app.get<{ Querystring: ClimateQuery }>(
    '/api/climate',
    {
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            zip: { type: 'string', pattern: '^[0-9]{5}$' },
            lat: { type: 'number', minimum: -90, maximum: 90 },
            lon: { type: 'number', minimum: -180, maximum: 180 },
          },
          oneOf: [{ required: ['zip'] }, { required: ['lat', 'lon'] }],
        },
      },
    },
    async (req, reply) => {
      if (!store.ready) await store.refresh?.();
      if (!store.ready) return reply.code(503).send({ error: 'Climate data is not loaded yet.' });
      const { zip, lat, lon } = req.query;
      const result = zip ? await store.byZip(zip) : await store.byPoint({ lat: lat!, lon: lon! });
      if (!result) return reply.code(404).send({ error: zip ? `No data for ZIP ${zip}.` : 'No ZIP found near that location.' });
      return result;
    },
  );
}
