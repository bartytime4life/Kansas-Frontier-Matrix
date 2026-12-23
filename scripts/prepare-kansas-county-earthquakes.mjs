// Builds app/kansas-county-earthquakes.generated.json, the table behind the Earthquakes section of the county pages,
// and the public download copies in public/data/kansas-county-earthquakes/v1/.
// Input: data/kansas-county-earthquakes-v1/, a copy of Kansas Frontier Matrix's county earthquake catalog release
// (monorepo data/processed/hazards/kansas-county-earthquakes/v1, built by
// pipelines/domains/hazards/kansas_county_earthquakes.py). Its checksums are checked first. No network.
// Run after the dataset changes: node scripts/prepare-kansas-county-earthquakes.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const QUAKES_DIR = 'data/kansas-county-earthquakes-v1';
export const QUAKES_FILES = ['county_earthquake_summary.csv', 'county_earthquakes.csv', 'county_earthquakes_by_year.csv', 'validation_report.json'];
export const QUAKES_SOURCE = {
  release: 'release:hazards:kansas-county-earthquakes:v1',
  dataset: 'Kansas county earthquake catalog v1',
  monorepoPath: 'data/processed/hazards/kansas-county-earthquakes/v1',
  monorepoCommit: '7a1367753a2c3aac4d051d986cf6e22481397a42',
  catalog: { title: 'ANSS Comprehensive Earthquake Catalog (ComCat)', publisher: 'U.S. Geological Survey', url: 'https://earthquake.usgs.gov/earthquakes/search/' },
};
export const STRONGEST_PER_COUNTY = 5;
export const DOWNLOAD_DIR = 'public/data/kansas-county-earthquakes/v1';
export const DOWNLOAD_URL = '/data/kansas-county-earthquakes/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export async function readQuakeInputs(dir = QUAKES_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_QUAKES_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of QUAKES_FILES) if (!(name in raw)) throw new Error(`KANSAS_QUAKES_INPUT_MISSING ${name}`);
  return {
    summary: parseCsv(raw['county_earthquake_summary.csv']), events: parseCsv(raw['county_earthquakes.csv']),
    years: parseCsv(raw['county_earthquakes_by_year.csv']), report: JSON.parse(raw['validation_report.json']), raw,
  };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildQuakeDownloads({ raw }) {
  return new Map([...QUAKES_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

const quake = event => {
  if (!EVENT_ID.test(event.event_id)) throw new Error(`KANSAS_QUAKES_EVENT_ID ${event.event_id}`);
  return { id: event.event_id, date: event.date_utc, magnitude: Number(event.magnitude), magnitudeType: event.magnitude_type, place: event.place };
};

export function buildKansasCountyEarthquakes(inputs) {
  const { summary, events, years, report } = inputs;
  const byCounty = new Map(summary.map(row => [row.fips, []]));
  for (const event of events) {
    if (!byCounty.has(event.fips)) throw new Error(`KANSAS_QUAKES_COUNTY ${event.fips}`);
    if (event.magnitude !== '') byCounty.get(event.fips).push(event);
  }
  const yearsBy = new Map(summary.map(row => [row.fips, []]));
  for (const row of years) yearsBy.get(row.fips).push([Number(row.year), Number(row.earthquakes)]);
  const counties = Object.fromEntries(summary.map(row => {
    // Strongest first; ties go to the earlier event, as in the release's own "largest".
    const strongest = byCounty.get(row.fips).slice()
      .sort((a, b) => Number(b.magnitude) - Number(a.magnitude) || a.time_utc.localeCompare(b.time_utc))
      .slice(0, STRONGEST_PER_COUNTY).map(quake);
    if (strongest.length && strongest[0].id !== row.largest_event_id) throw new Error(`KANSAS_QUAKES_LARGEST ${row.fips}`);
    return [row.fips, {
      earthquakes: Number(row.earthquakes), m25: Number(row.m2_5_plus), m3: Number(row.m3_plus), m4: Number(row.m4_plus),
      before2014: Number(row.earthquakes_before_2014), since2014: Number(row.earthquakes_2014_on),
      firstYear: row.first_year ? Number(row.first_year) : null, lastYear: row.last_year ? Number(row.last_year) : null,
      strongest, years: yearsBy.get(row.fips),
    }];
  }).sort(([a], [b]) => a.localeCompare(b)));
  if (Object.keys(counties).length !== 105) throw new Error(`KANSAS_QUAKES_COUNTY_COUNT ${Object.keys(counties).length}`);
  const downloads = buildQuakeDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: { ...QUAKES_SOURCE, years: report.years, checksums: Object.fromEntries(QUAKES_FILES.map(name => [name, `sha256:${sha256(inputs.raw[name])}`])) },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: ['county_earthquake_summary.csv', 'county_earthquakes.csv', 'county_earthquakes_by_year.csv'].map(fileInfo) },
    totals: { earthquakes: report.earthquakes_in_kansas, counties: report.counties_with_earthquakes },
    counties,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readQuakeInputs();
  const table = buildKansasCountyEarthquakes(inputs);
  await writeFile('app/kansas-county-earthquakes.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildQuakeDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-earthquakes.generated.json: ${Object.keys(table.counties).length} counties`);
}
