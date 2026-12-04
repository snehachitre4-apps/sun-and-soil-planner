import { defineConfig } from 'drizzle-kit';

// Load the repo-root .env when it exists, like the server does.
try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // No .env: use the environment as it is.
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  strict: true,
});
