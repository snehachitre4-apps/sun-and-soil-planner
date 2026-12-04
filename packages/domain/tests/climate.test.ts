import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  distanceMi,
  isZip,
  lookupByPoint,
  lookupByZip,
  monthDayLabel,
  nearest,
  parseGazetteerRow,
  parseNoaaDate,
  parseNormalsRow,
  parseZipZoneRow,
  parseZone,
  stationPlaceName,
  type ClimateTables,
  type FreezeStation,
  type ZipLocation,
} from '../src/index.ts';

const samples = JSON.parse(readFileSync(new URL('./fixtures/climate-samples.json', import.meta.url), 'utf8'));
const stations: FreezeStation[] = samples.noaaNormals.rows.map(parseNormalsRow).filter(Boolean);
const byId = (id: string) => stations.find((s) => s.stationId === id)!;

describe('USDA zones', () => {
  it('turns a half-zone into its °F range', () => {
    expect(parseZone('6b')).toEqual({ label: '6b', number: 6, half: 'b', lowF: -5, highF: 0 });
    expect(parseZone('1a')).toMatchObject({ lowF: -60, highF: -55 });
    expect(parseZone(' 13B ')).toMatchObject({ label: '13b', lowF: 65, highF: 70 });
  });

  it('rejects labels that are not zones', () => {
    for (const bad of ['', '6', '6c', '0a', '14a', 'b6']) expect(parseZone(bad)).toBeNull();
  });

  it('reads the real PRISM rows (golden)', () => {
    const rows = samples.prismZipZones.rows.map(parseZipZoneRow);
    expect(rows.map((r: { zip: string; zone: { label: string } }) => [r.zip, r.zone.label])).toEqual([
      ['00501', '7b'], ['01001', '6b'], ['01002', '6a'],
    ]);
  });

  it('rejects a row whose range disagrees with its zone', () => {
    expect(parseZipZoneRow({ zipcode: '66502', zone: '6b', trange: '-10 to -5' })).toBeNull();
    expect(parseZipZoneRow({ zipcode: '6650', zone: '6b', trange: '-5 to 0' })).toBeNull();
  });
});

describe('NOAA freeze normals (golden rows from NCEI)', () => {
  it('reads Manhattan, KS: last spring freeze Apr 16, first fall freeze Oct 19', () => {
    expect(byId('USC00144972')).toEqual({
      stationId: 'USC00144972', name: 'MANHATTAN', state: 'KS', lat: 39.1972, lon: -96.5814,
      elevationFt: 1060, lastSpring32F: '04-16', firstFall32F: '10-19', frostFree: false,
    });
  });

  it('reads the other stations', () => {
    expect([byId('USW00013996'), byId('USW00003947'), byId('USW00026451')].map((s) => [s.name, s.lastSpring32F, s.firstFall32F])).toEqual([
      ['TOPEKA MUNI AP', '04-12', '10-23'],
      ['KANSAS CITY INTL AP', '04-13', '10-24'],
      ['ANCHORAGE INTL AP', '05-05', '10-01'],
    ]);
  });

  it('marks Honolulu and Miami frost-free (no 32 °F dates, 365-day season)', () => {
    for (const id of ['USW00022521', 'USW00012839']) {
      expect(byId(id)).toMatchObject({ frostFree: true, lastSpring32F: null, firstFall32F: null });
    }
  });

  it('parses NOAA date text and rejects missing or impossible dates', () => {
    expect(parseNoaaDate('   04/16')).toBe('04-16');
    expect(parseNoaaDate(' -9999.0')).toBeNull();
    expect(parseNoaaDate('02/30')).toBeNull();
    expect(parseNoaaDate(undefined)).toBeNull();
  });

  it('drops a station with a missing date that is not frost-free', () => {
    const row = { ...samples.noaaNormals.rows[0], 'ANN-TMIN-PRBFST-T32FP50': ' -9999.0' };
    expect(parseNormalsRow(row)).toBeNull();
  });
});

describe('distance', () => {
  it('one degree of latitude is about 69.1 miles', () => {
    expect(distanceMi({ lat: 39, lon: -96 }, { lat: 40, lon: -96 })).toBeCloseTo(69.09, 1);
  });

  it('agrees with a WGS84 geodesic (GeographicLib) within 0.5%', () => {
    // Topeka to Kansas City Intl: 50.51 mi. Manhattan KS to Seattle-Tacoma: 1407.92 mi.
    const topeka = byId('USW00013996');
    expect(Math.abs(distanceMi(topeka, byId('USW00003947')) / 50.51 - 1)).toBeLessThan(0.005);
    expect(Math.abs(distanceMi(byId('USC00144972'), byId('USW00024233')) / 1407.92 - 1)).toBeLessThan(0.005);
  });

  it('nearest returns null for an empty list', () => {
    expect(nearest({ lat: 0, lon: 0 }, [])).toBeNull();
  });
});

// Test ZIP centres and zones: rounded points near each town and the plan's default zone,
// not copied from the Census or PRISM files (those are loaded and checked in checkpoint 8).
const testLocations: ZipLocation[] = [
  { zip: '66502', lat: 39.2, lon: -96.6 },
  { zip: '66061', lat: 38.88, lon: -94.82 },
  { zip: '96813', lat: 21.31, lon: -157.85 },
];
const tables: ClimateTables = {
  zones: new Map([['66502', parseZone('6b')!], ['66061', parseZone('6b')!]]),
  locations: new Map(testLocations.map((l) => [l.zip, l])),
  stations,
};

describe('lookups', () => {
  it('ZIP 66502 finds Manhattan, KS about 1 mile away', () => {
    const r = lookupByZip('66502', tables)!;
    expect(r.zone?.label).toBe('6b');
    expect(r.station.stationId).toBe('USC00144972');
    expect(r.stationDistanceMi).toBeLessThan(2);
  });

  it('ZIP 66061 (Olathe) picks Kansas City Intl over Topeka', () => {
    const r = lookupByZip('66061', tables)!;
    expect(r.station.name).toBe('KANSAS CITY INTL AP');
    expect(r.stationDistanceMi).toBeGreaterThan(25);
    expect(r.stationDistanceMi).toBeLessThan(35);
  });

  it('a ZIP with no zone row still returns the station', () => {
    const r = lookupByZip('96813', tables)!;
    expect(r.zone).toBeNull();
    expect(r.station.frostFree).toBe(true);
  });

  it('unknown or malformed ZIPs return null', () => {
    expect(lookupByZip('12345', tables)).toBeNull();
    expect(lookupByZip('6650', tables)).toBeNull();
    expect(isZip('66502')).toBe(true);
  });

  it('use my location snaps to the nearest ZIP centre', () => {
    expect(lookupByPoint({ lat: 39.18, lon: -96.57 }, tables)?.zip).toBe('66502');
    expect(lookupByPoint({ lat: 120, lon: 0 }, tables)).toBeNull();
  });

  it('reads a Census gazetteer row with padded header names', () => {
    expect(parseGazetteerRow({ GEOID: '66502', ALAND: '1', INTPTLAT: '39.2', 'INTPTLONG                 ': ' -96.6 ' })).toEqual(
      { zip: '66502', lat: 39.2, lon: -96.6 },
    );
    expect(parseGazetteerRow({ GEOID: 'ABCDE', INTPTLAT: '1', INTPTLONG: '1' })).toBeNull();
  });
});

describe('words for the screen', () => {
  it('turns NOAA month-day into a date a person reads', () => {
    expect(monthDayLabel('04-16')).toBe('April 16');
    expect(monthDayLabel('10-01')).toBe('October 1');
    expect(monthDayLabel(null)).toBeNull();
    expect(monthDayLabel('13-01')).toBeNull();
    expect(monthDayLabel('4/16')).toBeNull();
  });

  it('writes station names the way people say them, keeping compass letters', () => {
    expect(stationPlaceName({ name: 'MANHATTAN', state: 'KS' })).toBe('Manhattan, KS');
    expect(stationPlaceName({ name: 'FT COLLINS 2 NW', state: 'CO' })).toBe('Ft Collins 2 NW, CO');
    expect(stationPlaceName({ name: 'TOPEKA MUNI AP', state: 'KS' })).toBe('Topeka Muni Airport, KS');
    expect(stationPlaceName({ name: 'HONOLULU', state: '' })).toBe('Honolulu');
  });
});
