// Builds app/kansas-county-income.generated.json, the table behind the Income and poverty section of the county pages
// and the Poverty layer of /kansas-through-time, and the public download copies in public/data/kansas-county-income/v2/.
// Input: data/kansas-county-income-v2/, a copy of Kansas Frontier Matrix's county income release (monorepo
// data/processed/settlements-infrastructure/kansas-county-income/v2, built by
// pipelines/domains/settlements-infrastructure/kansas_county_income.py). Its checksums are checked first. No network.
// Version 2 adds 2025 and changes nothing else. Version 1's files in public/data/kansas-county-income/v1 stay as they were.
// Run after the dataset changes: node scripts/prepare-kansas-county-income.mjs
//
// Every number here is a released Census SAIPE estimate, or a rank or ratio of released estimates. Years SAIPE made no
// county estimates (1994, 1996) stay null: they are gaps, not zeros, and nothing is filled in between.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const INCOME_DIR = 'data/kansas-county-income-v2';
export const INCOME_FILES = ['county_income_years.csv', 'kansas_income_years.csv', 'validation_report.json'];
export const INCOME_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-income:v2',
  dataset: 'Kansas county income and poverty v2',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-income/v2',
  monorepoCommit: '2404546ef4adf68a55befc4a14082fba6d3504ae',
  saipe: {
    title: 'Small Area Income and Poverty Estimates (SAIPE), state and county files',
    publisher: 'U.S. Census Bureau',
    url: 'https://www.census.gov/programs-surveys/saipe.html',
  },
};
/** Each measure: the column holding the estimate; its 90% interval is the same name with _lo and _hi. */
const MEASURES = { income: 'median_household_income', poverty: 'poverty_all_ages_pct', child: 'poverty_under_18_pct' };
export const DOWNLOAD_DIR = 'public/data/kansas-county-income/v2';
export const DOWNLOAD_URL = '/data/kansas-county-income/v2';
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readIncomeInputs(dir = INCOME_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_INCOME_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of INCOME_FILES) if (!(name in raw)) throw new Error(`KANSAS_INCOME_INPUT_MISSING ${name}`);
  return {
    rows: parseCsv(raw['county_income_years.csv']), state: parseCsv(raw['kansas_income_years.csv']),
    report: JSON.parse(raw['validation_report.json']), raw,
  };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildIncomeDownloads({ raw }) {
  return new Map([...INCOME_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

/** Arrays over first … last, null in years with no estimate: { income: [...], incomeLo, incomeHi, poverty, ... }. */
function seriesOf(rows, first, length) {
  const out = {};
  for (const key of Object.keys(MEASURES)) for (const suffix of ['', 'Lo', 'Hi']) out[key + suffix] = Array(length).fill(null);
  for (const row of rows) {
    const i = Number(row.year) - first;
    for (const [key, column] of Object.entries(MEASURES)) {
      out[key][i] = Number(row[column]); out[`${key}Lo`][i] = Number(row[`${column}_lo`]); out[`${key}Hi`][i] = Number(row[`${column}_hi`]);
    }
  }
  return out;
}

export function buildKansasIncome(inputs) {
  const { rows, state, report, raw } = inputs;
  const years = report.years;
  const first = years[0], last = years.at(-1), length = last - first + 1;
  const byCounty = new Map();
  for (const row of rows) (byCounty.get(row.county_fips) ?? byCounty.set(row.county_fips, []).get(row.county_fips)).push(row);
  const kansas = seriesOf(state, first, length);
  const counties = Object.fromEntries([...byCounty.keys()].sort().map(fips => [fips, seriesOf(byCounty.get(fips), first, length)]));
  // Latest-year ranks of the 105 counties: income 1 = highest, poverty 1 = highest rate. Ties share the better rank.
  const i = length - 1;
  const rankBy = key => {
    const values = Object.values(counties).map(county => county[key][i]);
    return fips => 1 + values.filter(value => value > counties[fips][key][i]).length;
  };
  const incomeRank = rankBy('income'), povertyRank = rankBy('poverty');
  for (const fips of Object.keys(counties)) counties[fips].rank = { income: incomeRank(fips), poverty: povertyRank(fips) };
  const downloads = buildIncomeDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...INCOME_SOURCE, years: [first, last], published: years, missing: report.missing_years,
      checksums: Object.fromEntries(INCOME_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    counted: Object.keys(counties).length,
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: [fileInfo('county_income_years.csv'), fileInfo('kansas_income_years.csv')] },
    kansas, counties,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readIncomeInputs();
  const table = buildKansasIncome(inputs);
  await writeFile('app/kansas-county-income.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildIncomeDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-income.generated.json: ${Object.keys(table.counties).length} counties`);
}
