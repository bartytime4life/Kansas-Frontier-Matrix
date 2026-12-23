// Builds app/kansas-county-climate.generated.json, the table behind the Climate section of the county pages, the
// climate measures of /counties and the climate layers of /kansas-through-time, and the public download copies in
// public/data/kansas-county-climate/v1/.
// Input: data/kansas-county-climate-v1/, a copy of Kansas Frontier Matrix's county climate history release (monorepo
// data/processed/atmosphere/kansas-county-climate/v1, built by pipelines/domains/atmosphere/kansas_county_climate.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-county-climate.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const CLIMATE_DIR = 'data/kansas-county-climate-v1';
export const CLIMATE_FILES = ['county_climate_annual.csv', 'county_climate_normals.csv', 'validation_report.json'];
export const CLIMATE_SOURCE = {
  release: 'release:atmosphere:kansas-county-climate:v1',
  dataset: 'Kansas county climate history v1',
  monorepoPath: 'data/processed/atmosphere/kansas-county-climate/v1',
  monorepoCommit: '9c51b5619415e4465e642402d7868d22e9d50170',
  noaa: {
    title: 'NOAA Monthly U.S. Climate Divisional Database (nClimDiv), county files',
    publisher: 'NOAA National Centers for Environmental Information',
    url: 'https://www.ncei.noaa.gov/access/monitoring/climate-at-a-glance/county/time-series',
    doi: 'https://doi.org/10.7289/V5M32STR',
    method: 'https://doi.org/10.1175/JAMC-D-13-0248.1',
  },
};
export const DOWNLOAD_DIR = 'public/data/kansas-county-climate/v1';
export const DOWNLOAD_URL = '/data/kansas-county-climate/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readClimateInputs(dir = CLIMATE_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_CLIMATE_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of CLIMATE_FILES) if (!(name in raw)) throw new Error(`KANSAS_CLIMATE_INPUT_MISSING ${name}`);
  return {
    annual: parseCsv(raw['county_climate_annual.csv']), normals: parseCsv(raw['county_climate_normals.csv']),
    report: JSON.parse(raw['validation_report.json']), raw,
  };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildClimateDownloads({ raw }) {
  return new Map([...CLIMATE_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

const FIELDS = { temp: 'temp_mean_f', summer: 'temp_summer_mean_f', high: 'temp_max_mean_f', precip: 'precip_in', pdsi: 'pdsi_mean', pdsiMin: 'pdsi_min' };
const NORMAL_FIELDS = { temp: 'temp_mean_f', high: 'temp_max_mean_f', precip: 'precip_in', pdsi: 'pdsi_mean' };

export function buildKansasCountyClimate(inputs) {
  const { annual, normals, report, raw } = inputs;
  const [first, last] = report.years;
  const length = last - first + 1;
  const counties = {};
  for (const row of annual) {
    const county = counties[row.fips] ??= { name: row.county, ...Object.fromEntries(Object.keys(FIELDS).map(key => [key, Array(length).fill(null)])), normals: Object.fromEntries(Object.keys(NORMAL_FIELDS).map(key => [key, Array(12).fill(null)])) };
    const index = Number(row.year) - first;
    if (!(index >= 0 && index < length)) throw new Error(`KANSAS_CLIMATE_YEAR ${row.fips} ${row.year}`);
    for (const [key, field] of Object.entries(FIELDS)) county[key][index] = Number(row[field]);
  }
  for (const row of normals) {
    const county = counties[row.fips];
    if (!county) throw new Error(`KANSAS_CLIMATE_NORMALS_COUNTY ${row.fips}`);
    for (const [key, field] of Object.entries(NORMAL_FIELDS)) county.normals[key][Number(row.month) - 1] = Number(row[field]);
  }
  if (Object.keys(counties).length !== 105) throw new Error(`KANSAS_CLIMATE_COUNTY_COUNT ${Object.keys(counties).length}`);
  for (const [fips, county] of Object.entries(counties)) {
    for (const key of Object.keys(FIELDS)) if (county[key].includes(null)) throw new Error(`KANSAS_CLIMATE_GAP ${fips} ${key}`);
    for (const key of Object.keys(NORMAL_FIELDS)) if (county.normals[key].includes(null)) throw new Error(`KANSAS_CLIMATE_NORMALS_GAP ${fips} ${key}`);
  }
  const downloads = buildClimateDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...CLIMATE_SOURCE, edition: report.edition, years: report.years, baseline: report.baseline_period, normalsPeriod: report.normals_period,
      checksums: Object.fromEntries(CLIMATE_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: [fileInfo('county_climate_annual.csv'), fileInfo('county_climate_normals.csv')] },
    extremes: report.extremes,
    counties: Object.fromEntries(Object.entries(counties).sort(([a], [b]) => a.localeCompare(b))),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readClimateInputs();
  const table = buildKansasCountyClimate(inputs);
  await writeFile('app/kansas-county-climate.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildClimateDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-climate.generated.json: ${Object.keys(table.counties).length} counties`);
}
