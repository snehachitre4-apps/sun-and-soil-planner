import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './db/schema.js';
import { resetPasswordEmail, type SendEmail } from './mail.js';

/** Any Drizzle Postgres database with our schema: node-postgres in the app, PGlite in tests. */
export type AnyDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface AuthOptions {
  /** At least 32 random characters (BETTER_AUTH_SECRET). Signs the session cookie. */
  secret: string;
  /** The address people open the app at (BETTER_AUTH_URL), for example http://localhost:5173. */
  baseURL: string;
  /** Limit sign-in attempts (on unless turned off). */
  rateLimit?: boolean;
  /** Sends email; turns on "Forgot password?". */
  sendEmail?: SendEmail | null;
}

/**
 * Optional sign-in with email and password (Better Auth). Passwords are hashed by Better Auth;
 * the session lives in an HTTP-only cookie. Guests never need any of this.
 */
export function createAuth(db: AnyDb, options: AuthOptions) {
  return betterAuth({
    secret: options.secret,
    baseURL: options.baseURL,
    basePath: '/api/auth',
    trustedOrigins: [options.baseURL],
    database: drizzleAdapter(db, { provider: 'pg', usePlural: true, schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // Forgot password: a one-hour link by email. A reset signs the account out everywhere.
      ...(options.sendEmail
        ? {
            resetPasswordTokenExpiresIn: 60 * 60,
            revokeSessionsOnPasswordReset: true,
            sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) => {
              await options.sendEmail!(resetPasswordEmail(user.email, url));
            },
          }
        : {}),
    },
    // Slow down password guessing: 5 tries a minute per address on sign-in and sign-up, 100 for the rest.
    // The address comes from X-Forwarded-For, which Render sets; local requests without it are not limited.
    rateLimit: {
      enabled: options.rateLimit ?? true,
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 5 },
        // Each request sends an email, so keep it low.
        '/request-password-reset': { window: 60, max: 3 },
        '/reset-password': { window: 60, max: 5 },
      },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** The signed-in user for this request, or null for a guest. */
export async function currentUser(auth: Auth, request: FastifyRequest): Promise<{ id: string; email: string } | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  return session ? { id: session.user.id, email: session.user.email } : null;
}

/**
 * Hands every /api/auth/* request to Better Auth, following its Fastify guide:
 * turn the Fastify request into a web Request, then copy the Response back.
 * Without sign-in configured (no database or no secret), these routes answer 503.
 */
export function authRoutes(app: FastifyInstance, auth: Auth | null, features: { passwordReset: boolean } = { passwordReset: false }): void {
  // What the sign-in screen can offer on this server.
  app.get('/api/account/features', async () => ({ signIn: auth !== null, passwordReset: auth !== null && features.passwordReset }));

  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    async handler(request, reply) {
      if (!auth) return reply.code(503).send({ error: 'Sign-in is not set up on this server.' });
      const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`);
      const req = new Request(url, {
        method: request.method,
        headers: fromNodeHeaders(request.headers),
        ...(request.body ? { body: JSON.stringify(request.body) } : {}),
      });
      const response = await auth.handler(req);
      reply.status(response.status);
      // Set-Cookie can appear more than once, so copy it with getSetCookie.
      response.headers.forEach((value, key) => {
        if (key !== 'set-cookie') reply.header(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) reply.header('set-cookie', cookies);
      return reply.send(response.body ? await response.text() : null);
    },
  });
}
