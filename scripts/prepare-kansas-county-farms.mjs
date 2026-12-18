// Builds app/kansas-county-farms.generated.json, the table behind the Farms section of the county pages, and the
// public download copies in public/data/kansas-county-farms/v1/.
// Input: data/kansas-county-farms-v1/, a copy of Kansas Frontier Matrix's county farm profile release (monorepo
// data/processed/agriculture/kansas-county-farms/v1, built by pipelines/domains/agriculture/kansas_county_farms.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-county-farms.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const FARMS_DIR = 'data/kansas-county-farms-v1';
export const FARMS_FILES = ['county_farms.csv', 'validation_report.json'];
export const FARMS_SOURCE = {
  release: 'release:agriculture:kansas-county-farms:v1',
  dataset: 'Kansas county farm profile v1',
  monorepoPath: 'data/processed/agriculture/kansas-county-farms/v1',
  monorepoCommit: '26a5c4d161a59d7644e731aa5dc1ab4431596e34',
  census: { title: 'Census of Agriculture', publisher: 'USDA National Agricultural Statistics Service', url: 'https://www.nass.usda.gov/AgCensus/' },
  tables: { title: 'Kansas Statistical Abstract, agriculture tables', publisher: 'Institute for Policy & Social Research, University of Kansas', url: 'https://ksdata.ku.edu/ksdata/ksah/ag/' },
};
export const DOWNLOAD_DIR = 'public/data/kansas-county-farms/v1';
export const DOWNLOAD_URL = '/data/kansas-county-farms/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const num = value => value === '' ? null : Number(value);

export async function readFarmInputs(dir = FARMS_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_FARMS_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of FARMS_FILES) if (!(name in raw)) throw new Error(`KANSAS_FARMS_INPUT_MISSING ${name}`);
  return { rows: parseCsv(raw['county_farms.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildFarmDownloads({ raw }) {
  return new Map([...FARMS_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasCountyFarms(inputs) {
  const { rows, report } = inputs;
  const years = report.percent_in_farms_years;
  const counties = Object.fromEntries(rows.map(row => [row.fips, {
    district: row.district, farms: num(row.farms_2022), landInFarms: num(row.land_in_farms_acres_2022),
    harvested: num(row.harvested_acres_2022), cropSalesK: num(row.crop_sales_thousand_usd_2022),
    livestockSalesK: num(row.livestock_sales_thousand_usd_2022), landArea: num(row.land_area_acres),
    percentInFarms: years.map(year => [year, Number(row[`percent_in_farms_${year}`])]),
  }]));
  if (Object.keys(counties).length !== 105) throw new Error(`KANSAS_FARMS_COUNTY_COUNT ${Object.keys(counties).length}`);
  const downloads = buildFarmDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: { ...FARMS_SOURCE, censusYear: report.census_year, checksums: Object.fromEntries(FARMS_FILES.map(name => [name, `sha256:${sha256(inputs.raw[name])}`])) },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: [fileInfo('county_farms.csv')] },
    state: { ...report.state_totals_2022, percentInFarms: report.kansas_percent_in_farms },
    counties: Object.fromEntries(Object.entries(counties).sort(([a], [b]) => a.localeCompare(b))),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readFarmInputs();
  const table = buildKansasCountyFarms(inputs);
  await writeFile('app/kansas-county-farms.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildFarmDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-farms.generated.json: ${Object.keys(table.counties).length} counties`);
}
