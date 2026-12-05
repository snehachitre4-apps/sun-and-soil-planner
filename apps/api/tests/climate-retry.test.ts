import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { memoryClimateStore, notLoadedClimateStore, retryingClimateStore } from '../src/climate-store.js';

const station = { stationId: 'X', name: 'MANHATTAN', state: 'KS', elevationFt: 1000, lat: 39.2, lon: -96.6, lastSpring32F: '04-15', firstFall32F: '10-18', frostFree: false };
const loaded = memoryClimateStore({
  zones: new Map([['66502', { zone: '6b', tempRangeF: { min: -5, max: 0 } }]]) as never,
  locations: new Map([['66502', { lat: 39.2, lon: -96.6 }]]) as never,
  stations: [station] as never,
});

describe('climate data loaded after the server started', () => {
  it('is picked up on a later lookup, checking at most once a minute', async () => {
    let clock = 0;
    let tablesFilled = false;
    let loads = 0;
    const store = retryingClimateStore(async () => (loads++, tablesFilled ? loaded : notLoadedClimateStore), 60_000, () => clock);
    const app = buildApp({ climate: store });

    expect((await app.inject({ url: '/api/climate?zip=66502' })).statusCode).toBe(503);
    tablesFilled = true;
    clock = 30_000;
    expect((await app.inject({ url: '/api/climate?zip=66502' })).statusCode).toBe(503); // too soon to look again
    clock = 61_000;
    const res = await app.inject({ url: '/api/climate?zip=66502' });
    expect(res.statusCode).toBe(200);
    expect(res.json().station.name).toBe('MANHATTAN');
    expect(loads).toBe(2);
  });
});
