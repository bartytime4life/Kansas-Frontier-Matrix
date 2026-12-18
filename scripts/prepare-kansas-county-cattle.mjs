// Builds app/kansas-county-cattle.generated.json, the table behind the Cattle section of the county pages and the
// Cattle layer of /kansas-through-time, and the public download copies in public/data/kansas-county-cattle/v1/.
// Input: data/kansas-county-cattle-v1/, a copy of Kansas Frontier Matrix's county cattle release (monorepo
// data/processed/agriculture/kansas-county-cattle/v1, built by pipelines/domains/agriculture/kansas_county_cattle.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-county-cattle.mjs
//
// Every number here is a released NASS figure, or a rank or ratio of released figures. A year NASS did not publish
// for a county stays null: it is a gap, not a zero.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const CATTLE_DIR = 'data/kansas-county-cattle-v1';
export const CATTLE_FILES = ['county_cattle_years.csv', 'validation_report.json'];
export const CATTLE_SOURCE = {
  release: 'release:agriculture:kansas-county-cattle:v1',
  dataset: 'Kansas county cattle v1',
  monorepoPath: 'data/processed/agriculture/kansas-county-cattle/v1',
  monorepoCommit: '65503ede83b7a96bc2202d1dbf5294e9cf8ba0f4',
  nass: {
    title: 'USDA NASS Quick Stats, county survey estimates (bulk animals and products file of 2026-12-18)',
    publisher: 'USDA National Agricultural Statistics Service',
    url: 'https://www.nass.usda.gov/datasets',
  },
};
/** Series in a fixed order: it is also the order of their chart colors. */
export const CATTLE_ORDER = ['all', 'beef', 'milk', 'feed'];
export const CATTLE_LABELS = { all: 'All cattle and calves', beef: 'Beef cows', milk: 'Milk cows', feed: 'Cattle on feed' };
const COLUMNS = { all: 'all_cattle_head', beef: 'beef_cows_head', milk: 'milk_cows_head', feed: 'on_feed_head' };
const TABLE_YEARS = 10;
export const DOWNLOAD_DIR = 'public/data/kansas-county-cattle/v1';
export const DOWNLOAD_URL = '/data/kansas-county-cattle/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const num = text => text === '' ? null : Number(text);

export async function readCattleInputs(dir = CATTLE_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_CATTLE_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of CATTLE_FILES) if (!(name in raw)) throw new Error(`KANSAS_CATTLE_INPUT_MISSING ${name}`);
  return { rows: parseCsv(raw['county_cattle_years.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildCattleDownloads({ raw }) {
  return new Map([...CATTLE_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasCattle(inputs) {
  const { rows, report, raw } = inputs;
  const [first, last] = report.years;
  const length = last - first + 1;
  const series = {};
  for (const row of rows) {
    const county = series[row.county_fips] ??= Object.fromEntries(CATTLE_ORDER.map(key => [key, Array(length).fill(null)]));
    for (const key of CATTLE_ORDER) county[key][Number(row.year) - first] = num(row[COLUMNS[key]]);
  }
  // Each year's rank of every published county by all cattle, 1 = most.
  const ranks = Array.from({ length }, (_, i) => {
    const order = Object.entries(series).filter(([, county]) => county.all[i] !== null)
      .sort(([a, x], [b, y]) => y.all[i] - x.all[i] || a.localeCompare(b));
    return { counties: order.length, rank: new Map(order.map(([fips], k) => [fips, k + 1])) };
  });
  const out = {};
  for (const fips of Object.keys(series).sort()) {
    const county = series[fips];
    const latestIndex = county.all.findLastIndex(value => value !== null);
    const firstIndex = county.all.findIndex(value => value !== null);
    // The year the county held the most cattle (earliest on a tie), and the year it held the most on feed.
    const peakOf = values => values.reduce((best, value, i) => value !== null && (best === null || value > values[best]) ? i : best, null);
    const peak = peakOf(county.all), feedPeak = peakOf(county.feed);
    out[fips] = {
      ...county,
      first: firstIndex < 0 ? null : { year: first + firstIndex, head: county.all[firstIndex] },
      latest: latestIndex < 0 ? null : { year: first + latestIndex, head: county.all[latestIndex], rank: ranks[latestIndex].rank.get(fips), of: ranks[latestIndex].counties },
      peak: peak === null ? null : { year: first + peak, head: county.all[peak] },
      feedPeak: feedPeak === null ? null : { year: first + feedPeak, head: county.feed[feedPeak] },
    };
  }
  const downloads = buildCattleDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...CATTLE_SOURCE, years: [first, last], feedYears: report.series.on_feed_head.years,
      checksums: Object.fromEntries(CATTLE_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    labels: CATTLE_LABELS, order: CATTLE_ORDER, tableYears: TABLE_YEARS,
    totals: { rows: report.rows, counties: report.counties, combinedLeftOut: report.combined_county_rows_left_out },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: [fileInfo('county_cattle_years.csv')] },
    counties: out,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readCattleInputs();
  const table = buildKansasCattle(inputs);
  await writeFile('app/kansas-county-cattle.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildCattleDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-cattle.generated.json: ${Object.keys(table.counties).length} counties`);
}
