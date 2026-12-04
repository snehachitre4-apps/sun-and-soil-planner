import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  blockingAngleDeg,
  daySunHours,
  isShaded,
  seasonSunHours,
  solarPosition,
  sunClass,
  validateShadeObject,
  type ShadeObject,
} from '../src/index.ts';

interface Fixture { name: string; lat: number; lon: number; utc: string; elevationDeg: number; azimuthDeg: number }
const fixtures: { cases: Fixture[] } = JSON.parse(
  readFileSync(new URL('./fixtures/solar-fixtures.json', import.meta.url), 'utf8'),
);

const MANHATTAN = { lat: 39.1836, lon: -96.5717 };
const angleGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('solarPosition matches NREL SPA golden fixtures', () => {
  it.each(fixtures.cases)('$name', (c) => {
    const p = solarPosition(new Date(c.utc), c.lat, c.lon);
    expect(Math.abs(p.elevationDeg - c.elevationDeg)).toBeLessThan(0.1);
    expect(angleGap(p.azimuthDeg, c.azimuthDeg)).toBeLessThan(0.1);
  });

  it('matches the worked example in the SPA paper (Golden CO, 17 Oct 2003)', () => {
    // Reda and Andreas 2004, NREL/TP-560-34302, Table A5.1: zenith 50.11162, azimuth 194.34024.
    const p = solarPosition(new Date('2003-10-17T19:30:30Z'), 39.742476, -105.1786);
    expect(Math.abs(90 - p.elevationDeg - 50.11162)).toBeLessThan(0.1);
    expect(angleGap(p.azimuthDeg, 194.34024)).toBeLessThan(0.1);
  });
});

describe('daySunHours', () => {
  it('gives about 15 hours of daylight in Manhattan KS at the June solstice', () => {
    const d = daySunHours('2026-06-21', MANHATTAN.lat, MANHATTAN.lon);
    expect(d.daylightHours).toBeGreaterThan(14.6);
    expect(d.daylightHours).toBeLessThan(15.2);
    expect(d.sunHours).toBe(d.daylightHours);
    expect(d.sunClass).toBe('full-sun');
  });

  it('gives about 12 hours at the March equinox', () => {
    const d = daySunHours('2026-03-20', MANHATTAN.lat, MANHATTAN.lon);
    expect(Math.abs(d.daylightHours - 12.1)).toBeLessThan(0.3);
  });

  it('rejects a bad date', () => {
    expect(() => daySunHours('June 21', 0, 0)).toThrow(/YYYY-MM-DD/);
  });
});

const fence = (over: Partial<ShadeObject> = {}): ShadeObject => ({
  label: 'Fence', azimuthFromDeg: 90, azimuthToDeg: 270, heightFt: 6, distanceFt: 6, ...over,
});

describe('shade objects', () => {
  it('turns height and distance into a blocking angle', () => {
    expect(blockingAngleDeg(fence())).toBeCloseTo(45, 6);
    expect(blockingAngleDeg(fence({ distanceFt: 12 }))).toBeCloseTo(26.57, 2);
  });

  it('only blocks sun inside its compass span', () => {
    const shade = [fence({ azimuthFromDeg: 150, azimuthToDeg: 210 })];
    expect(isShaded({ elevationDeg: 30, azimuthDeg: 180 }, shade)).toBe(true);
    expect(isShaded({ elevationDeg: 50, azimuthDeg: 180 }, shade)).toBe(false);
    expect(isShaded({ elevationDeg: 30, azimuthDeg: 100 }, shade)).toBe(false);
  });

  it('handles a span that wraps past north', () => {
    const shade = [fence({ azimuthFromDeg: 350, azimuthToDeg: 10 })];
    expect(isShaded({ elevationDeg: 10, azimuthDeg: 355 }, shade)).toBe(true);
    expect(isShaded({ elevationDeg: 10, azimuthDeg: 5 }, shade)).toBe(true);
    expect(isShaded({ elevationDeg: 10, azimuthDeg: 180 }, shade)).toBe(false);
  });

  it('a tall south wall cuts the December sun but not the June sun', () => {
    const wall = [fence({ label: 'House', azimuthFromDeg: 135, azimuthToDeg: 225, heightFt: 20, distanceFt: 25 })];
    const june = daySunHours('2026-06-21', MANHATTAN.lat, MANHATTAN.lon, wall);
    const dec = daySunHours('2026-12-21', MANHATTAN.lat, MANHATTAN.lon, wall);
    expect(june.sunHours).toBe(june.daylightHours);
    expect(dec.sunHours).toBeLessThan(dec.daylightHours - 3);
  });

  it('a fence on the west side takes the afternoon away', () => {
    const west = [fence({ azimuthFromDeg: 225, azimuthToDeg: 315, heightFt: 30, distanceFt: 10 })];
    const d = daySunHours('2026-06-21', MANHATTAN.lat, MANHATTAN.lon, west);
    expect(d.sunHours).toBeLessThan(d.daylightHours - 3);
    expect(d.sunHours).toBeGreaterThan(8);
  });

  it('validates shade objects', () => {
    expect(validateShadeObject(fence())).toEqual([]);
    expect(validateShadeObject(fence({ label: ' ', azimuthFromDeg: 360, heightFt: 0 }))).toHaveLength(3);
  });
});

describe('sun classes (University of Illinois Extension)', () => {
  it.each([
    [8, 'full-sun'], [6, 'full-sun'], [5.9, 'part-sun'], [4, 'part-sun'], [3, 'part-shade'], [1.5, 'full-shade'],
  ] as const)('%s hours is %s', (hours, expected) => {
    expect(sunClass(hours)).toBe(expected);
  });

  it('season view reports the fewest sun hours from April to September', () => {
    const s = seasonSunHours(2026, MANHATTAN.lat, MANHATTAN.lon);
    expect(s.days.map((d) => d.date)).toEqual([
      '2026-04-21', '2026-05-21', '2026-06-21', '2026-07-21', '2026-08-21', '2026-09-21',
    ]);
    expect(s.fewestSunHours).toBe(Math.min(...s.days.map((d) => d.sunHours)));
    expect(s.sunClass).toBe('full-sun');
  });
});
