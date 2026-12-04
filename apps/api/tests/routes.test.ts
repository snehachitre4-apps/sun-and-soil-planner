import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { parseNormalsRow, parseZone, type FreezeStation } from '@sun-and-soil/domain';
import { buildApp } from '../src/app.js';
import { memoryClimateStore } from '../src/climate-store.js';

// Real NOAA rows from the domain fixtures, plus two rounded test ZIP centres.
const samples = JSON.parse(
  readFileSync(new URL('../../../packages/domain/tests/fixtures/climate-samples.json', import.meta.url), 'utf8'),
);
const stations = samples.noaaNormals.rows.map(parseNormalsRow).filter(Boolean) as FreezeStation[];
const climate = memoryClimateStore({
  zones: new Map([['66502', parseZone('6b')!]]),
  locations: new Map([
    ['66502', { zip: '66502', lat: 39.2, lon: -96.6 }],
    ['66061', { zip: '66061', lat: 38.88, lon: -94.82 }],
  ]),
  stations,
});

const app = buildApp({ climate });
afterAll(() => app.close());

const bed = { lengthIn: 96, widthIn: 48, headingDeg: 90 }; // 4 x 8 ft, long side east-west
const check = (payload: object) => app.inject({ method: 'POST', url: '/api/beds/check', payload });

describe('reference data', () => {
  it('GET /api/crops lists every cited crop with its sources', async () => {
    const res = await app.inject({ url: '/api/crops' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('max-age');
    const body = res.json();
    expect(body.crops).toHaveLength(43);
    expect(body.sources.mf315).toBeDefined();
  });

  it('GET /api/companions lists the 26 pairs', async () => {
    const res = await app.inject({ url: '/api/companions' });
    expect(res.json().pairs).toHaveLength(26);
  });

  it('GET /api/companion-plants lists cited herbs and flowers', async () => {
    const res = await app.inject({ url: '/api/companion-plants' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.plants.map((p: { id: string }) => p.id)).toContain('marigold');
    expect(body.sources.umn.url).toMatch(/^https:/);
  });

  it('GET /api/planting-times lists cited timings from the last frost', async () => {
    const res = await app.inject({ url: '/api/planting-times' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.times.find((t: { crop: string }) => t.crop === 'tomato').plantOut.weeksFromLastFrost).toEqual({ min: 1, max: 2 });
    expect(body.hardenOff.daysBefore).toEqual({ min: 7, max: 10 });
  });
});

describe('POST /api/beds/check', () => {
  it('returns capacity, layout, neighbours and tips for a 4 x 8 bed', async () => {
    const res = await check({
      bed,
      plantings: [
        { cropId: 'tomato', quantity: 4 },
        { cropId: 'beans-bush', quantity: 6 },
        { cropId: 'beans-pole', quantity: 4 },
      ],
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.capacity.status).toBeDefined();
    expect(body.layout.orientation).toBe('east-west');
    expect(body.layout.bands[0]).toEqual({ height: 'tall', cropIds: ['tomato', 'beans-pole'] });
    expect(body.neighbours.avoid.map((p: { a: string; b: string }) => `${p.a}+${p.b}`)).toContain('beans-bush+tomato');
    expect(body.tips).toContainEqual(expect.objectContaining({ kind: 'needs-support', cropId: 'beans-pole' }));
    expect(body.sun).toBeNull();
  });

  it('matches the hand-worked capacity: 4 tomatoes use 78.1% of a 4 x 8 bed', async () => {
    const body = (await check({ bed, plantings: [{ cropId: 'tomato', quantity: 4 }] })).json();
    expect(body.capacity.percentTypical).toBe(78.1);
    expect(body.capacity.status).toBe('ok');
  });

  it('adds season sun hours when a location is given, and shade lowers them', async () => {
    const location = { lat: 39.2, lon: -96.6 };
    const open = (await check({ bed, location, year: 2026, plantings: [] })).json();
    const shaded = (
      await check({
        bed, location, year: 2026, plantings: [],
        shades: [{ label: 'House', azimuthFromDeg: 225, azimuthToDeg: 315, heightFt: 30, distanceFt: 10 }],
      })
    ).json();
    expect(open.sun.days).toHaveLength(6);
    expect(open.sun.sunClass).toBe('full-sun');
    expect(shaded.sun.fewestSunHours).toBeLessThan(open.sun.fewestSunHours);
  });

  it.each([
    ['an unknown crop', { bed, plantings: [{ cropId: 'kale-dino', quantity: 1 }] }, /Unknown crop: kale-dino/],
    ['a bed too small', { bed: { ...bed, widthIn: 6 }, plantings: [] }, /widthIn/],
    ['a fractional quantity', { bed, plantings: [{ cropId: 'tomato', quantity: 1.5 }] }, /integer/],
    ['an extra field', { bed, plantings: [], colour: 'green' }, /additional/],
    ['a bad shade span', { bed, plantings: [], shades: [{ label: 'Tree', azimuthFromDeg: 400, azimuthToDeg: 10, heightFt: 5, distanceFt: 5 }] }, /azimuthFromDeg/],
  ])('answers 400 for %s', async (_name, payload, message) => {
    const res = await check(payload);
    expect(res.statusCode).toBe(400);
    expect(res.json().error ?? res.json().message).toMatch(message);
  });
});

describe('GET /api/climate', () => {
  it('ZIP 66502 → zone 6b and Manhattan, KS frost dates', async () => {
    const res = await app.inject({ url: '/api/climate?zip=66502' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.zone.label).toBe('6b');
    expect(body.station).toMatchObject({ name: 'MANHATTAN', lastSpring32F: '04-16', firstFall32F: '10-19' });
    expect(body.stationDistanceMi).toBeLessThan(2);
  });

  it('a location snaps to the nearest ZIP', async () => {
    const res = await app.inject({ url: '/api/climate?lat=38.9&lon=-94.8' });
    expect(res.json().zip).toBe('66061');
  });

  it('answers 404 for a ZIP with no data and 400 for a malformed one', async () => {
    expect((await app.inject({ url: '/api/climate?zip=10001' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/climate?zip=6650' })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/climate?lat=39' })).statusCode).toBe(400);
  });

  it('answers 503 until climate data is loaded', async () => {
    const bare = buildApp();
    const res = await bare.inject({ url: '/api/climate?zip=66502' });
    expect(res.statusCode).toBe(503);
    await bare.close();
  });
});
