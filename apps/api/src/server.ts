import { buildApp } from './app.js';

// Load the repo-root .env when it exists. Real environment variables win.
try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  // No .env file: use the defaults below.
}

const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.API_PORT ?? 3001);

const app = buildApp({ logger: true });

try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
