import { buildApp } from './app.js';
import { createAuth, type AnyDb, type Auth } from './auth.js';
import { notLoadedClimateStore, postgresClimateStore, type ClimateStore } from './climate-store.js';
import { connect } from './db/client.js';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { securityHeaders, serveWeb } from './web.js';

// Load the repo-root .env when it exists. Real environment variables win.
try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  // No .env file: use the defaults below.
}

// Render (and most hosts) give a PORT and expect the server on every network interface.
const host = process.env.API_HOST ?? (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3001);
const publicUrl = process.env.BETTER_AUTH_URL ?? 'http://localhost:5173';

// The database is optional until saved gardens arrive: without DATABASE_URL the API still serves
// crops and bed checks, and /api/health reports the database as "not-configured".
const db = process.env.DATABASE_URL ? connect(process.env.DATABASE_URL) : undefined;

// On free hosting there is no separate release step, so the server brings the database up to date
// itself when MIGRATE_ON_START=true. Migrations only ever add; running them again changes nothing.
if (db && process.env.MIGRATE_ON_START === 'true') {
  await migrate(db.db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  console.log('Database is up to date.');
}

// Climate lookups read the tables filled by `npm run db:load-climate`. Until then (or without a
// database) /api/climate answers 503 and everything else still works.
let climate: ClimateStore = notLoadedClimateStore;
if (db) {
  try {
    climate = await postgresClimateStore(db.db);
  } catch (error) {
    console.warn(`Climate data unavailable: ${(error as Error).message}`);
  }
  if (!climate.ready) console.warn('Climate tables are empty. Run: npm run db:migrate && npm run db:load-climate');
}

// Sign-in needs the database and a secret of at least 32 characters. Without them the app still works for guests.
const secret = process.env.BETTER_AUTH_SECRET ?? '';
let auth: Auth | undefined;
if (db && secret.length >= 32) {
  auth = createAuth(db.db as unknown as AnyDb, { secret, baseURL: publicUrl });
} else if (db) {
  console.warn('Sign-in is off: set BETTER_AUTH_SECRET (32+ characters) in .env. See README.');
}

const app = buildApp({ logger: true, db, climate, auth });
securityHeaders(app, publicUrl.startsWith('https://'));

// In production the built web app is served from here too (see web.ts). In development Vite serves it.
const webBuild = process.env.WEB_BUILD_DIR ?? fileURLToPath(new URL('../../web/build', import.meta.url));
process.env.ORIGIN ??= publicUrl;
if (await serveWeb(app, webBuild)) console.log(`Serving the web app from ${webBuild}`);
app.addHook('onClose', async () => {
  await db?.close();
});

try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
