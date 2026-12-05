import { buildApp } from './app.js';
import { createAuth, type AnyDb, type Auth } from './auth.js';
import { notLoadedClimateStore, postgresClimateStore, retryingClimateStore, type ClimateStore } from './climate-store.js';
import { connect } from './db/client.js';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { securityHeaders, serveWeb } from './web.js';
import { smtpMailer } from './mail.js';
import webpush from 'web-push';
import type { PushOptions } from './routes/push.js';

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
  // Data loaded after the server started is picked up on the next lookup (checked at most once a minute).
  climate = retryingClimateStore(() => postgresClimateStore(db.db));
  await climate.refresh!();
  if (!climate.ready) console.warn('Climate tables are empty. Run: npm run db:migrate && npm run db:load-climate');
}

// Sign-in needs the database and a secret of at least 32 characters. Without them the app still works for guests.
const secret = process.env.BETTER_AUTH_SECRET ?? '';
let auth: Auth | undefined;
// "Forgot password?" needs SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM). See docs/DEPLOY.md.
const sendEmail = smtpMailer(process.env);
if (db && secret.length >= 32) {
  auth = createAuth(db.db as unknown as AnyDb, { secret, baseURL: publicUrl, sendEmail });
  if (!sendEmail) console.warn('Forgot password is off: set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM.');
} else if (db) {
  console.warn('Sign-in is off: set BETTER_AUTH_SECRET (32+ characters) in .env. See README.');
}

// Phone reminders need VAPID keys (make them with: npx web-push generate-vapid-keys) and CRON_SECRET
// for the daily trigger. Without them the app works and the reminder switch says it is not set up.
let push: PushOptions | undefined;
const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET } = process.env;
if (auth && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && CRON_SECRET && CRON_SECRET.length >= 16) {
  webpush.setVapidDetails(publicUrl.startsWith('https://') ? publicUrl : 'mailto:reminders@example.invalid', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  push = {
    publicKey: VAPID_PUBLIC_KEY,
    cronSecret: CRON_SECRET,
    send: async (target, payload) => {
      await webpush.sendNotification(target, JSON.stringify(payload), { TTL: 24 * 60 * 60 });
    },
  };
} else if (auth) {
  console.warn('Phone reminders are off: set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and CRON_SECRET. See docs/DEPLOY.md.');
}

const app = buildApp({ logger: true, db, climate, auth, push, passwordReset: Boolean(auth && sendEmail) });
securityHeaders(app, publicUrl.startsWith('https://'));

// `npm start` serves the built web app from here too (see web.ts). In development Vite serves it.
const webBuild = process.env.WEB_BUILD_DIR ?? fileURLToPath(new URL('../../web/build', import.meta.url));
if (await serveWeb(app, webBuild, publicUrl)) console.log(`Serving the web app from ${webBuild}`);
app.addHook('onClose', async () => {
  await db?.close();
});

try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
