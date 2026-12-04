/**
 * npm run db:load-climate
 *
 * Downloads the official climate files once into data/raw/ (git ignores it), checks every row
 * with the domain rules, and replaces the three climate tables in one transaction.
 * Run it again only when a new edition comes out (about once a decade) or with --refresh to
 * download the files again.
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGunzip } from 'node:zlib';
import { unzipSync } from 'fflate';
import type { FreezeStation, ZipLocation, ZipZone } from '@sun-and-soil/domain';
import { connect } from '../src/db/client.js';
import { readTar } from '../src/climate-load/tar.js';
import {
  locationsFromGazetteer,
  stationFromNormalsCsv,
  tableCounts,
  tooFewRows,
  writeClimate,
  zonesFromCsv,
} from '../src/climate-load/rows.js';

const root = new URL('../../../', import.meta.url);
const rawDir = fileURLToPath(new URL('data/raw/', root));

/** Every file, where it comes from, and who to credit. */
const SOURCES = {
  zones: [
    // USDA 2023 Plant Hardiness Zone Map, ZIP listings by PRISM Group, Oregon State University.
    'https://prism.oregonstate.edu/phzm/data/2023/phzm_us_zipcode_2023.csv',
    'https://prism.oregonstate.edu/phzm/data/2023/phzm_ak_zipcode_2023.csv',
    'https://prism.oregonstate.edu/phzm/data/2023/phzm_hi_zipcode_2023.csv',
    'https://prism.oregonstate.edu/phzm/data/2023/phzm_pr_zipcode_2023.csv',
  ],
  // US Census Bureau gazetteer: the centre point of every ZIP Code Tabulation Area.
  locations: 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_zcta_national.zip',
  // NOAA NCEI U.S. Climate Normals 1991-2020, every station in one archive (AWS Open Data mirror).
  stations:
    'https://noaa-normals-pds.s3.amazonaws.com/normals-annualseasonal/1991-2020/archive/us-climate-normals_1991-2020_v1.0.1_annualseasonal_multivariate_by-station_c20230404.tar.gz',
};

const refresh = process.argv.includes('--refresh');

try {
  process.loadEnvFile(fileURLToPath(new URL('.env', root)));
} catch {
  // No .env: use the environment as it is.
}

/** Downloads a file into data/raw/ unless it is already there. Returns its local path. */
async function download(url: string): Promise<string> {
  const path = rawDir + url.split('/').pop()!;
  if (!refresh && existsSync(path) && statSync(path).size > 0) {
    console.log(`  using saved ${path}`);
    return path;
  }
  console.log(`  downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(
      `Download failed (${res.status} ${res.statusText}): ${url}\n` +
        `If the address has moved, download the file in a browser and save it as ${path}`,
    );
  }
  await pipeline(Readable.fromWeb(res.body as NodeReadableStream), createWriteStream(path));
  return path;
}

async function loadZones(): Promise<ZipZone[]> {
  console.log('Hardiness zones (USDA 2023, PRISM/Oregon State):');
  const zones: ZipZone[] = [];
  for (const url of SOURCES.zones) {
    const parsed = zonesFromCsv(readFileSync(await download(url), 'utf8'));
    console.log(`  ${parsed.rows.length} ZIP codes, ${parsed.rejected} rows refused`);
    zones.push(...parsed.rows);
  }
  return zones;
}

async function loadLocations(): Promise<ZipLocation[]> {
  console.log('ZIP centre points (US Census gazetteer):');
  const files = unzipSync(readFileSync(await download(SOURCES.locations)));
  const name = Object.keys(files).find((n) => n.endsWith('.txt'));
  if (!name) throw new Error('The Census zip file holds no .txt table.');
  const parsed = locationsFromGazetteer(new TextDecoder().decode(files[name]));
  console.log(`  ${parsed.rows.length} ZIP centres, ${parsed.rejected} rows refused`);
  return parsed.rows;
}

async function loadStations(): Promise<FreezeStation[]> {
  console.log('Frost dates (NOAA 1991-2020 normals):');
  const archive = createReadStream(await download(SOURCES.stations)).pipe(createGunzip());
  const stations: FreezeStation[] = [];
  let files = 0;
  for await (const entry of readTar(archive)) {
    if (!entry.name.endsWith('.csv')) continue;
    files++;
    const station = stationFromNormalsCsv(entry.data.toString('utf8'));
    if (station) stations.push(station);
  }
  console.log(`  ${stations.length} stations with frost dates, out of ${files} station files`);
  return stations;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env, then run npm run db:up.');
  mkdirSync(rawDir, { recursive: true });

  const rows = { zones: await loadZones(), locations: await loadLocations(), stations: await loadStations() };
  const problems = tooFewRows(rows);
  if (problems.length) {
    throw new Error(`Stopped before changing the database. Too few rows:\n  ${problems.join('\n  ')}`);
  }

  const conn = connect(url);
  try {
    console.log('Writing to the database (one transaction)...');
    await writeClimate(conn.db, rows);
    const counts = await tableCounts(conn.db);
    console.log(`Done: ${counts.zones} zones, ${counts.locations} ZIP centres, ${counts.stations} stations.`);
  } finally {
    await conn.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nClimate load failed: ${message}`);
  if (/relation .* does not exist/.test(message)) console.error('Create the tables first: npm run db:migrate');
  if (/ECONNREFUSED/.test(message)) console.error('Is the database running? npm run db:up');
  process.exit(1);
});
