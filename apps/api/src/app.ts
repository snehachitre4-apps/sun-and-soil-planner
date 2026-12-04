import Fastify, { type FastifyInstance } from 'fastify';

export interface HealthResponse {
  status: 'ok';
  service: 'sun-and-soil-api';
  time: string;
}

/**
 * Builds the Fastify app without starting it, so tests can call routes
 * with app.inject() and no open port.
 */
export function buildApp(options: { logger?: boolean } = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });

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
