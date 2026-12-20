// Builds app/kansas-county-housing.generated.json, the table behind the New homes section of the county pages and the
// New homes layer of /kansas-through-time, and the public download copies in public/data/kansas-county-housing-permits/v1/.
// Input: data/kansas-county-housing-permits-v1/, a copy of Kansas Frontier Matrix's county building permits release
// (monorepo data/processed/settlements-infrastructure/kansas-county-housing-permits/v1, built by
// pipelines/domains/settlements-infrastructure/kansas_county_housing_permits.py). Its checksums are checked first.
// No network. Run after the dataset changes: node scripts/prepare-kansas-county-housing.mjs
//
// Every number here is a published Building Permits Survey figure, or a sum, share or rank of them. A county-year
// with no reporting permit place stays null ("no permit data"), never zero.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const HOUSING_DIR = 'data/kansas-county-housing-permits-v1';
export const HOUSING_FILES = ['county_permit_years.csv', 'validation_report.json'];
export const HOUSING_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-housing-permits:v1',
  dataset: 'Kansas county building permits v1',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-housing-permits/v1',
  monorepoCommit: '23bb9b75e92ac0de9f78406c1c8983ad11f85813',
  bps: {
    title: 'Building Permits Survey',
    publisher: 'U.S. Census Bureau',
    url: 'https://www.census.gov/construction/bps/',
  },
};
export const DOWNLOAD_DIR = 'public/data/kansas-county-housing-permits/v1';
export const DOWNLOAD_URL = '/data/kansas-county-housing-permits/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readHousingInputs(dir = HOUSING_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_HOUSING_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of HOUSING_FILES) if (!(name in raw)) throw new Error(`KANSAS_HOUSING_INPUT_MISSING ${name}`);
  return { rows: parseCsv(raw['county_permit_years.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildHousingDownloads({ raw }) {
  return new Map([...HOUSING_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasHousing(inputs) {
  const { rows, report, raw } = inputs;
  const [first, last] = report.years;
  const length = last - first + 1;
  const counties = {};
  for (const row of rows) {
    const county = counties[row.county_fips] ??= { units: Array(length).fill(null), single: Array(length).fill(null), small: Array(length).fill(null), apartments: Array(length).fill(null), value: Array(length).fill(null), reported: Array(length).fill(null) };
    const i = Number(row.year) - first;
    county.units[i] = Number(row.units_total);
    county.single[i] = Number(row.units_1);
    county.small[i] = Number(row.units_2) + Number(row.units_3_4);
    county.apartments[i] = Number(row.units_5_plus);
    county.value[i] = Number(row.value_dollars);
    county.reported[i] = Number(row.reported_units_total);
  }
  for (const county of Object.values(counties)) county.total = county.units.reduce((sum, value) => sum + (value ?? 0), 0);
  // Ranks by all units 1990-last; equal totals share a rank (1 + the counties with more).
  const totals = Object.values(counties).map(county => county.total);
  for (const county of Object.values(counties)) {
    county.rank = 1 + totals.filter(other => other > county.total).length;
    county.ties = totals.filter(other => other === county.total).length;
  }
  const kansas = Array.from({ length }, (_, i) => {
    const reporting = Object.values(counties).filter(county => county.units[i] !== null);
    return {
      units: reporting.reduce((sum, county) => sum + county.units[i], 0),
      apartments: reporting.reduce((sum, county) => sum + county.apartments[i], 0),
      counties: reporting.length,
    };
  });
  const downloads = buildHousingDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...HOUSING_SOURCE, years: [first, last], imputedPercent: report.imputed_share_of_units_percent, neverReporting: report.counties_never_reporting,
      checksums: Object.fromEntries(HOUSING_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    counted: Object.keys(counties).length,
    kansas: { units: kansas.map(item => item.units), apartments: kansas.map(item => item.apartments), counties: kansas.map(item => item.counties) },
    downloads: {
      checksums: `${DOWNLOAD_URL}/sha256sums.txt`,
      dataset: ['county_permit_years.csv'].map(fileInfo),
    },
    counties: Object.fromEntries(Object.keys(counties).sort().map(fips => [fips, counties[fips]])),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readHousingInputs();
  const table = buildKansasHousing(inputs);
  await writeFile('app/kansas-county-housing.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildHousingDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-housing.generated.json: ${Object.keys(table.counties).length} counties`);
}
