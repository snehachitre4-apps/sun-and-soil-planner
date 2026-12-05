import Fastify, { type FastifyInstance } from 'fastify';
import { notLoadedClimateStore, type ClimateStore } from './climate-store.js';
import { authRoutes, type AnyDb, type Auth } from './auth.js';
import type { DbConnection } from './db/client.js';
import { loadReferenceData, type ReferenceData } from './reference-data.js';
import { bedCheckRoutes } from './routes/bed-check.js';
import { climateRoutes } from './routes/climate.js';
import { gardenRoutes } from './routes/gardens.js';
import { seedRoutes } from './routes/seeds.js';
import { careLogRoutes } from './routes/care-log.js';
import { pushRoutes, type PushOptions } from './routes/push.js';
import { referenceRoutes } from './routes/reference.js';

export interface HealthResponse {
  status: 'ok';
  service: 'sun-and-soil-api';
  /** "not-configured" when DATABASE_URL is not set. */
  database: 'ok' | 'down' | 'not-configured';
  time: string;
}

/**
 * Builds the Fastify app without starting it, so tests can call routes
 * with app.inject() and no open port.
 */
export function buildApp(
  options: {
    logger?: boolean;
    climate?: ClimateStore;
    data?: ReferenceData;
    db?: DbConnection;
    /** Sign-in, when the database and BETTER_AUTH_SECRET are set. Tests pass one built on PGlite. */
    auth?: Auth;
    /** The database gardens, seeds and the care log are saved in; defaults to db.db. */
    gardenDb?: AnyDb;
    /** True when "Forgot password?" emails can be sent. */
    passwordReset?: boolean;
    /** Phone reminders, when VAPID keys and CRON_SECRET are set. */
    push?: PushOptions;
  } = {},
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
  authRoutes(app, options.auth ?? null, { passwordReset: options.passwordReset ?? false });
  const userDb = options.gardenDb ?? (options.db?.db as AnyDb | undefined) ?? null;
  gardenRoutes(app, options.auth ?? null, userDb);
  seedRoutes(app, options.auth ?? null, userDb);
  careLogRoutes(app, options.auth ?? null, userDb);
  pushRoutes(app, options.auth ?? null, userDb, data, options.push ?? null);

  app.get(
    '/api/health',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            required: ['status', 'service', 'database', 'time'],
            properties: {
              status: { type: 'string', const: 'ok' },
              service: { type: 'string' },
              database: { type: 'string', enum: ['ok', 'down', 'not-configured'] },
              time: { type: 'string', format: 'date-time' }
            }
          }
        }
      }
    },
    async (): Promise<HealthResponse> => ({
      status: 'ok',
      service: 'sun-and-soil-api',
      database: options.db ? ((await options.db.ping()) ? 'ok' : 'down') : 'not-configured',
      time: new Date().toISOString()
    })
  );

  return app;
}
