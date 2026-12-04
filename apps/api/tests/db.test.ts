import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freezeStations, zipLocations, zipZones } from '../src/db/schema.js';

// PGlite is Postgres compiled to WebAssembly: the real migrations run in memory, no Docker needed.
const client = new PGlite();
const db = drizzle(client);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
});
afterAll(() => client.close());

const manhattan = {
  stationId: 'USC00144972', name: 'MANHATTAN', state: 'KS', latitude: 39.1972, longitude: -96.5814,
  elevationFt: 1060, lastSpring32F: '04-16', firstFall32F: '10-19', frostFree: false,
};

describe('climate tables (first migration)', () => {
  it('stores and reads back a station, a ZIP zone and a ZIP centre', async () => {
    await db.insert(freezeStations).values(manhattan);
    await db.insert(zipZones).values({ zip: '66502', zone: '6b', tempLowF: -5, tempHighF: 0 });
    await db.insert(zipLocations).values({ zip: '66502', latitude: 39.2, longitude: -96.6 });

    expect(await db.select().from(freezeStations)).toEqual([manhattan]);
    expect((await db.select().from(zipZones))[0]?.zone).toBe('6b');
  });

  it('accepts a frost-free station with no dates', async () => {
    await db.insert(freezeStations).values({
      stationId: 'USW00022521', name: 'HONOLULU INTL AP', state: 'HI', latitude: 21.3239, longitude: -157.9294,
      elevationFt: 7, lastSpring32F: null, firstFall32F: null, frostFree: true,
    });
  });

  it.each([
    ['a zone that does not exist', () => db.insert(zipZones).values({ zip: '00001', zone: '14a', tempLowF: 70, tempHighF: 75 })],
    ['a zone range that is not 5 °F', () => db.insert(zipZones).values({ zip: '00002', zone: '6b', tempLowF: -10, tempHighF: 0 })],
    ['a ZIP with letters', () => db.insert(zipLocations).values({ zip: '6650A', latitude: 39, longitude: -96 })],
    ['a latitude past the pole', () => db.insert(zipLocations).values({ zip: '00003', latitude: 91, longitude: 0 })],
    ['a station missing one date', () => db.insert(freezeStations).values({ ...manhattan, stationId: 'X1', firstFall32F: null })],
    ['a badly written date', () => db.insert(freezeStations).values({ ...manhattan, stationId: 'X2', lastSpring32F: '4/16' })],
  ])('rejects %s', async (_name, insert) => {
    await expect(insert()).rejects.toThrow();
  });
});
