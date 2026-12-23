// Builds app/kansas-places.generated.json, the table behind the Towns section of the county pages, and the public
// download copies in public/data/kansas-places/v1/. Also builds app/kansas-place-search.generated.json, the towns the
// map's search box can find.
// Input: data/kansas-places-v1/, a copy of Kansas Frontier Matrix's places release (monorepo
// data/processed/settlements-infrastructure/kansas-places/v1, built by
// pipelines/domains/settlements-infrastructure/kansas_places.py). Its checksums are checked first.
// No network. Run after the dataset changes: node scripts/prepare-kansas-places.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const PLACES_DIR = 'data/kansas-places-v1';
export const PLACES_FILES = ['places.csv', 'place_population.csv', 'places.lpf.geojson', 'validation_report.json'];
export const PLACES_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-places:v1',
  dataset: 'Kansas places v1',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-places/v1',
  monorepoCommit: '815103a589ff10931f8538ac58cbbde1f3d327d1',
  counts: {
    title: 'Kansas Statistical Abstract table 2pop33, population of incorporated cities and census designated places',
    publisher: 'Institute for Policy & Social Research, University of Kansas',
    url: 'https://ksdata.ku.edu/ksdata/ksah/population/',
  },
  places: { title: '2020 Census Gazetteer, places', publisher: 'U.S. Census Bureau', url: 'https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html' },
  historical: { title: 'Geographic Names Information System (GNIS)', publisher: 'U.S. Geological Survey', url: 'https://www.usgs.gov/tools/geographic-names-information-system-gnis' },
};
export const DOWNLOAD_DIR = 'public/data/kansas-places/v1';
export const DOWNLOAD_URL = '/data/kansas-places/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readPlacesInputs(dir = PLACES_DIR) {
  const sums = (await readFile(resolve(dir, 'sha256sums.txt'), 'utf8')).trim().split('\n').map(line => line.split(/\s+/));
  const raw = {};
  for (const [digest, name] of sums) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_PLACES_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of PLACES_FILES) if (!(name in raw)) throw new Error(`KANSAS_PLACES_INPUT_MISSING ${name}`);
  raw['sha256sums.txt'] = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  return { places: parseCsv(raw['places.csv']), population: parseCsv(raw['place_population.csv']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildPlacesDownloads({ raw }) {
  return new Map([...PLACES_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

const KIND_ORDER = { city: 0, CDP: 1, 'historical town': 2, 'military post': 3 };

export function buildKansasPlaces(inputs) {
  const { places, population } = inputs;
  const counts = new Map();
  for (const row of population) {
    const list = counts.get(row.place_id) ?? [];
    list.push([Number(row.year), Number(row.population)]);
    counts.set(row.place_id, list);
  }
  const counties = {};
  let unplaced = 0;
  for (const place of places) {
    if (!place.county_fips) { unplaced++; continue; }
    const series = (counts.get(place.place_id) ?? []).sort((a, b) => a[0] - b[0]);
    const peak = series.reduce((most, entry) => (most === null || entry[1] > most[1] ? entry : most), null);
    (counties[place.county_fips] ??= []).push({
      name: place.name, kind: place.kind, status: place.status,
      first: place.first_counted ? Number(place.first_counted) : null, last: place.last_counted ? Number(place.last_counted) : null,
      latest: series.at(-1) ?? null, peak,
    });
  }
  for (const list of Object.values(counties)) list.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (b.latest?.[1] ?? -1) - (a.latest?.[1] ?? -1) || a.name.localeCompare(b.name));
  if (Object.keys(counties).length !== 105) throw new Error(`KANSAS_PLACES_COUNTY_COUNT ${Object.keys(counties).length}`);
  const downloads = buildPlacesDownloads(inputs);
  const fileInfo = name => ({ href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: { ...PLACES_SOURCE, checksums: Object.fromEntries(PLACES_FILES.map(name => [name, `sha256:${sha256(inputs.raw[name])}`])) },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: PLACES_FILES.slice(0, 3).map(fileInfo) },
    total: places.length, unplaced,
    counties: Object.fromEntries(Object.entries(counties).sort(([a], [b]) => a.localeCompare(b))),
  };
}

/** One short row per place with a location: name, kind, county, longitude, latitude and newest census count. */
export function buildPlaceSearch({ places, population }) {
  const newest = new Map();
  for (const row of population) {
    const held = newest.get(row.place_id);
    if (!held || Number(row.year) > held[0]) newest.set(row.place_id, [Number(row.year), Number(row.population)]);
  }
  return places.filter(place => place.latitude && place.longitude)
    .map(place => [place.name, place.kind, place.county, Number(Number(place.longitude).toFixed(4)), Number(Number(place.latitude).toFixed(4)), newest.get(place.place_id)?.[1] ?? 0])
    .sort((a, b) => a[0].localeCompare(b[0], 'en-US') || b[5] - a[5] || a[2].localeCompare(b[2], 'en-US'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readPlacesInputs();
  const table = buildKansasPlaces(inputs);
  await writeFile('app/kansas-places.generated.json', `${JSON.stringify(table)}\n`);
  await writeFile('app/kansas-place-search.generated.json', `${JSON.stringify(buildPlaceSearch(inputs))}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildPlacesDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-places.generated.json: ${table.total} places, ${table.unplaced} without a county`);
}
