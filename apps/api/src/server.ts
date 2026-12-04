import { buildApp } from './app.js';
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

const app = buildApp({ logger: true, db });
app.addHook('onClose', async () => {
  await db?.close();
});

try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
