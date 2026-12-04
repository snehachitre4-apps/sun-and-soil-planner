import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseNormalsRow, parseZone, type FreezeStation } from '@sun-and-soil/domain';
import { memoryClimateStore, postgresClimateStore } from '../src/climate-store.js';
import {
  locationsFromGazetteer,
  stationFromNormalsCsv,
  tableCounts,
  tooFewRows,
  writeClimate,
  zonesFromCsv,
  type ClimateRows,
} from '../src/climate-load/rows.js';
import { readTar } from '../src/climate-load/tar.js';

const samples = JSON.parse(
  readFileSync(new URL('../../../packages/domain/tests/fixtures/climate-samples.json', import.meta.url), 'utf8'),
);
const sampleStations = samples.noaaNormals.rows.map(parseNormalsRow).filter(Boolean) as FreezeStation[];

/** Writes a minimal ustar archive, the format of the NOAA file, for the reader to take apart. */
function makeTar(files: Record<string, string>): Buffer {
  const blocks: Buffer[] = [];
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content);
    const header = Buffer.alloc(512);
    header.write(name, 0);
    header.write('0000644\0', 100);
    header.write(data.length.toString(8).padStart(11, '0') + '\0', 124);
    header.write('0', 156);
    header.write('ustar\0' + '00', 257);
    header.fill(' ', 148, 156);
    let sum = 0;
    for (const b of header) sum += b;
    header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

/** Feeds a buffer in small uneven pieces, like a network or gunzip stream does. */
async function* inPieces(buf: Buffer, size = 97): AsyncGenerator<Buffer> {
  for (let i = 0; i < buf.length; i += size) yield buf.subarray(i, i + size);
}

async function collect(buf: Buffer) {
  const out: { name: string; text: string }[] = [];
  for await (const e of readTar(inPieces(buf))) out.push({ name: e.name, text: e.data.toString() });
  return out;
}

describe('readTar', () => {
  it('reads every file whole, even when the stream arrives in small pieces', async () => {
    const long = 'x'.repeat(1300);
    expect(await collect(makeTar({ 'A.csv': 'a,b\n1,2\n', 'B.csv': long, 'empty.csv': '' }))).toEqual([
      { name: 'A.csv', text: 'a,b\n1,2\n' },
      { name: 'B.csv', text: long },
      { name: 'empty.csv', text: '' },
    ]);
  });

  it('refuses a damaged header and a cut-off archive', async () => {
    const tar = makeTar({ 'A.csv': 'hello' });
    const damaged = Buffer.from(tar);
    damaged[0] = 'Z'.charCodeAt(0);
    await expect(collect(damaged)).rejects.toThrow(/checksum/);
    await expect(collect(tar.subarray(0, 600))).rejects.toThrow(/ended/);
  });
});

describe('parsing the official files', () => {
  it('reads PRISM zone rows and counts the ones the rules refuse', () => {
    const csv = 'zipcode,zone,trange,zonetitle\n00501,7b,5 to 10,7b: 5 to 10\n66502,6b,-5 to 0,6b: -5 to 0\n99999,6b,0 to 5,bad\n';
    const parsed = zonesFromCsv(csv);
    expect(parsed.rows.map((r) => [r.zip, r.zone.label])).toEqual([['00501', '7b'], ['66502', '6b']]);
    expect(parsed.rejected).toBe(1);
  });

  it('reads the tab-separated gazetteer, whose last header has trailing spaces', () => {
    const txt =
      'GEOID\tALAND\tAWATER\tALAND_SQMI\tAWATER_SQMI\tINTPTLAT\tINTPTLONG                                                                                                               \n' +
      '66502\t1\t0\t0.1\t0\t39.2\t-96.6                \n';
    expect(locationsFromGazetteer(txt)).toEqual({ rows: [{ zip: '66502', lat: 39.2, lon: -96.6 }], rejected: 0 });
  });

  it('reads the 2026 gazetteer, which separates columns with "|"', () => {
    // First line of 2026_Gaz_zcta_national.txt, copied unchanged.
    const txt =
      'GEOID|GEOIDFQ|ALAND|AWATER|ALAND_SQMI|AWATER_SQMI|INTPTLAT|INTPTLONG\n' +
      '00601|860Z200US00601|166744424|795116|64.38|0.307|18.180621|-66.749931\n';
    expect(locationsFromGazetteer(txt)).toEqual({ rows: [{ zip: '00601', lat: 18.180621, lon: -66.749931 }], rejected: 0 });
  });

  it('reads one NOAA station file and skips stations outside the US', () => {
    const row = samples.noaaNormals.rows[0];
    const keys = Object.keys(row);
    const csv = (r: Record<string, string>) =>
      keys.map((k) => `"${k}"`).join(',') + '\n' + keys.map((k) => `"${r[k]}"`).join(',') + '\n';
    expect(stationFromNormalsCsv(csv(row))?.stationId).toBe('USC00144972');
    expect(stationFromNormalsCsv(csv({ ...row, NAME: 'EGBERT 1 W, ON CA' }))).toBeNull();
  });

  it('stops when a file gave far fewer rows than the real one', () => {
    const rows: ClimateRows = { zones: [], locations: [], stations: sampleStations };
    expect(tooFewRows(rows, { zones: 1, locations: 0, stations: 5 })).toEqual(['zones: 0 rows, expected at least 1']);
  });
});

describe('Postgres climate store', () => {
  const client = new PGlite();
  const db = drizzle(client);
  const rows: ClimateRows = {
    zones: [{ zip: '66502', zone: parseZone('6b')! }],
    locations: [
      { zip: '66502', lat: 39.2, lon: -96.6 },
      { zip: '66061', lat: 38.88, lon: -94.82 },
      { zip: '96815', lat: 21.28, lon: -157.82 },
    ],
    stations: sampleStations,
  };
  const memory = memoryClimateStore({
    zones: new Map(rows.zones.map((z) => [z.zip, z.zone])),
    locations: new Map(rows.locations.map((l) => [l.zip, l])),
    stations: rows.stations,
  });

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  });
  afterAll(() => client.close());

  it('is "not loaded" while the tables are empty', async () => {
    expect((await postgresClimateStore(db)).ready).toBe(false);
  });

  it('loads the tables, and loading twice gives the same rows', async () => {
    await writeClimate(db, rows);
    await writeClimate(db, rows);
    expect(await tableCounts(db)).toEqual({ zones: 1, locations: 3, stations: sampleStations.length });
  });

  it('answers exactly like the in-memory lookup it replaces', async () => {
    const store = await postgresClimateStore(db);
    expect(store.ready).toBe(true);
    for (const zip of ['66502', '66061', '96815', '10001']) {
      expect(await store.byZip(zip)).toEqual(await memory.byZip(zip));
    }
    for (const point of [{ lat: 38.9, lon: -94.8 }, { lat: 39.19, lon: -96.58 }, { lat: 21.3, lon: -157.9 }, { lat: 0, lon: 0 }]) {
      expect(await store.byPoint(point)).toEqual(await memory.byPoint(point));
    }
    expect((await store.byZip('66502'))?.station.name).toBe('MANHATTAN');
  });

  it('keeps the old data when a load fails part way', async () => {
    const bad = { ...rows, stations: [{ ...sampleStations[0]!, lastSpring32F: '4/16' }] };
    await expect(writeClimate(db, bad)).rejects.toThrow();
    expect(await tableCounts(db)).toEqual({ zones: 1, locations: 3, stations: sampleStations.length });
  });
});
