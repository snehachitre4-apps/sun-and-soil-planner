import { sql } from 'drizzle-orm';
import { boolean, char, check, date, doublePrecision, index, integer, jsonb, numeric, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { GardenSetup } from '@sun-and-soil/domain';

/*
 * Climate reference tables, filled from official files by the loader (checkpoint 8b),
 * then the sign-in tables (Better Auth) and each user's gardens (checkpoint 13a).
 */

/** USDA 2023 Plant Hardiness Zone per ZIP code (PRISM, Oregon State University). */
export const zipZones = pgTable(
  'zip_zones',
  {
    zip: char('zip', { length: 5 }).primaryKey(),
    zone: text('zone').notNull(),
    tempLowF: smallint('temp_low_f').notNull(),
    tempHighF: smallint('temp_high_f').notNull(),
  },
  (t) => [
    check('zip_zones_zip_digits', sql`${t.zip} ~ '^[0-9]{5}$'`),
    check('zip_zones_zone_label', sql`${t.zone} ~ '^(1[0-3]|[1-9])[ab]$'`),
    check('zip_zones_range_5f', sql`${t.tempHighF} - ${t.tempLowF} = 5`),
  ],
);

/** Centre point of each ZIP code area (US Census ZCTA gazetteer), for "use my location". */
export const zipLocations = pgTable(
  'zip_locations',
  {
    zip: char('zip', { length: 5 }).primaryKey(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
  },
  (t) => [
    check('zip_locations_zip_digits', sql`${t.zip} ~ '^[0-9]{5}$'`),
    check('zip_locations_lat', sql`${t.latitude} between -90 and 90`),
    check('zip_locations_lon', sql`${t.longitude} between -180 and 180`),
    index('zip_locations_lat_idx').on(t.latitude),
  ],
);

/** NOAA 1991-2020 normals: 50% dates of the last spring and first fall 32 °F night per station. */
export const freezeStations = pgTable(
  'freeze_stations',
  {
    stationId: text('station_id').primaryKey(),
    name: text('name').notNull(),
    state: char('state', { length: 2 }).notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    elevationFt: integer('elevation_ft').notNull(),
    lastSpring32F: char('last_spring_32f', { length: 5 }),
    firstFall32F: char('first_fall_32f', { length: 5 }),
    frostFree: boolean('frost_free').notNull().default(false),
  },
  (t) => [
    check('freeze_stations_lat', sql`${t.latitude} between -90 and 90`),
    check('freeze_stations_lon', sql`${t.longitude} between -180 and 180`),
    check('freeze_stations_dates_format', sql`${t.lastSpring32F} ~ '^[0-1][0-9]-[0-3][0-9]$' and ${t.firstFall32F} ~ '^[0-1][0-9]-[0-3][0-9]$'`),
    // A station either has both dates or is frost-free with neither.
    check(
      'freeze_stations_dates_or_frost_free',
      sql`(${t.frostFree} and ${t.lastSpring32F} is null and ${t.firstFall32F} is null)
        or (not ${t.frostFree} and ${t.lastSpring32F} is not null and ${t.firstFall32F} is not null)`,
    ),
    index('freeze_stations_lat_idx').on(t.latitude),
  ],
);

// ---------- sign-in (Better Auth core schema, plural table names) ----------

const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updated = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: created(),
  updatedAt: updated(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: created(),
    updatedAt: updated(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);

/** One row per way to sign in. Email and password use providerId "credential"; the password is a hash. */
export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('accounts_user_id_idx').on(t.userId)],
);

export const verifications = pgTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: created(),
  updatedAt: updated(),
});

// ---------- gardens ----------

/**
 * A user's garden: the same answers a guest keeps in the browser, checked by cleanGardenSetup
 * before it is stored. Kept as one JSON document because it is always read and written whole.
 */
export const gardens = pgTable(
  'gardens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull().default('My garden'),
    setup: jsonb('setup').$type<GardenSetup>().notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index('gardens_user_id_idx').on(t.userId), check('gardens_name_length', sql`char_length(${t.name}) between 1 and 60`)],
);

// ---------- my seeds ----------

/** Seed packets a user has, and ones they want. Checked by the domain rule checkSeed before every write. */
export const userSeeds = pgTable(
  'user_seeds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** A crop id from our guides, or null when the name matches none. */
    cropId: text('crop_id'),
    cropName: text('crop_name').notNull(),
    variety: text('variety').notNull().default(''),
    status: text('status').notNull().default('have'),
    favourite: boolean('favourite').notNull().default(false),
    packets: smallint('packets'),
    packetYear: smallint('packet_year'),
    notes: text('notes').notNull().default(''),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('user_seeds_user_id_idx').on(t.userId),
    check('user_seeds_status', sql`${t.status} in ('have', 'want')`),
    check('user_seeds_packets', sql`${t.packets} is null or ${t.packets} between 0 and 99`),
    check('user_seeds_crop_name', sql`char_length(${t.cropName}) between 1 and 60`),
  ],
);

/** The care log: what a signed-in user did in the garden and when. Checked by checkCareEntry in packages/domain. */
export const careLog = pgTable(
  'care_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The day it happened, in the gardener's own calendar. */
    day: date('day', { mode: 'string' }).notNull(),
    kind: text('kind').notNull(),
    cropId: text('crop_id'),
    /** "" for the whole garden. */
    cropName: text('crop_name').notNull().default(''),
    /** Harvests only; numeric keeps 2.25 lb exact. */
    amount: numeric('amount', { precision: 8, scale: 2, mode: 'number' }),
    unit: text('unit'),
    note: text('note').notNull().default(''),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('care_log_user_day_idx').on(t.userId, t.day),
    check(
      'care_log_kind',
      sql`${t.kind} in ('started-indoors', 'sowed', 'hardened-off', 'planted', 'thinned', 'watered', 'fertilized', 'weeded', 'pest', 'harvested', 'note')`,
    ),
    check('care_log_unit', sql`${t.unit} is null or ${t.unit} in ('lb', 'oz', 'count')`),
    check('care_log_amount', sql`(${t.amount} is null) = (${t.unit} is null)`),
    check('care_log_crop_name', sql`char_length(${t.cropName}) <= 60`),
  ],
);

/** Phones and browsers that turned on reminders. One row per browser; removed when the person turns them off. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The browser's push service address; unique per browser. */
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    /** The last day a reminder went out, so a second run on the same day sends nothing. */
    lastSentOn: date('last_sent_on', { mode: 'string' }),
    createdAt: created(),
  },
  (t) => [index('push_subscriptions_user_id_idx').on(t.userId)],
);
