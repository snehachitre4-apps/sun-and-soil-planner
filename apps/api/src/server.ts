import { buildApp } from './app.js';
import { notLoadedClimateStore, postgresClimateStore, type ClimateStore } from './climate-store.js';
import { connect } from './db/client.js';

// Load the repo-root .env when it exists. Real environment variables win.
try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  // No .env file: use the defaults below.
}

const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.API_PORT ?? 3001);

// The database is optional until saved gardens arrive: without DATABASE_URL the API still serves
// crops and bed checks, and /api/health reports the database as "not-configured".
const db = process.env.DATABASE_URL ? connect(process.env.DATABASE_URL) : undefined;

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

const app = buildApp({ logger: true, db, climate });
app.addHook('onClose', async () => {
  await db?.close();
});

try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
