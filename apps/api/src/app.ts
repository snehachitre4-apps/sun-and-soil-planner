import Fastify, { type FastifyInstance } from 'fastify';
import { notLoadedClimateStore, type ClimateStore } from './climate-store.js';
import { loadReferenceData, type ReferenceData } from './reference-data.js';
import { bedCheckRoutes } from './routes/bed-check.js';
import { climateRoutes } from './routes/climate.js';
import { referenceRoutes } from './routes/reference.js';

export interface HealthResponse {
  status: 'ok';
  service: 'sun-and-soil-api';
  time: string;
}

/**
 * Builds the Fastify app without starting it, so tests can call routes
 * with app.inject() and no open port.
 */
export function buildApp(
  options: { logger?: boolean; climate?: ClimateStore; data?: ReferenceData } = {},
): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
    // Reject unknown fields instead of silently dropping them, so typos in a request are caught.
    ajv: { customOptions: { removeAdditional: false } },
  });
  const data = options.data ?? loadReferenceData();

  // Rule errors from the domain package (RangeError) are the caller's fault: answer 400 with the message.
  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof RangeError) return reply.code(400).send({ error: error.message });
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) app.log.error(error);
    return reply.code(status).send({ error: status >= 500 ? 'Something went wrong.' : (error as Error).message });
  });

  referenceRoutes(app, data);
  bedCheckRoutes(app, data);
  climateRoutes(app, options.climate ?? notLoadedClimateStore);

  app.get(
    '/api/health',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            required: ['status', 'service', 'time'],
            properties: {
              status: { type: 'string', const: 'ok' },
              service: { type: 'string' },
              time: { type: 'string', format: 'date-time' }
            }
          }
        }
      }
    },
    async (): Promise<HealthResponse> => ({
      status: 'ok',
      service: 'sun-and-soil-api',
      time: new Date().toISOString()
    })
  );

  return app;
}
