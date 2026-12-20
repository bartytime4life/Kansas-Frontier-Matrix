// Builds app/kansas-county-insurance.generated.json, the table behind the Health insurance section of the county pages
// and the Uninsured layer of /kansas-through-time, and the public download copies in
// public/data/kansas-county-health-insurance/v1/.
// Input: data/kansas-county-health-insurance-v1/, a copy of Kansas Frontier Matrix's county health insurance release
// (monorepo data/processed/settlements-infrastructure/kansas-county-health-insurance/v1, built by
// pipelines/domains/settlements-infrastructure/kansas_county_health_insurance.py). Its checksums are checked first.
// No network. Run after the dataset changes: node scripts/prepare-kansas-county-insurance.mjs
//
// Every number here is a published SAHIE estimate or its 90% margin of error, or a rank of them.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const INSURANCE_DIR = 'data/kansas-county-health-insurance-v1';
export const INSURANCE_FILES = ['county_insurance_years.csv', 'validation_report.json'];
export const INSURANCE_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-health-insurance:v1',
  dataset: 'Kansas county health insurance v1',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-health-insurance/v1',
  monorepoCommit: '1b314a1b28157176eedfdd72a2f9f7f1858c9271',
  sahie: {
    title: 'Small Area Health Insurance Estimates',
    publisher: 'U.S. Census Bureau',
    url: 'https://www.census.gov/programs-surveys/sahie.html',
  },
};
export const DOWNLOAD_DIR = 'public/data/kansas-county-health-insurance/v1';
export const DOWNLOAD_URL = '/data/kansas-county-health-insurance/v1';
export const STATE_FIPS = '20000';
// The series kept for the site: [key, age group, income group].
const SERIES = [
  ['all', 'under_65', 'all_incomes'],
  ['children', 'under_19', 'all_incomes'],
  ['lowIncomeAdults', '18_to_64', 'at_or_below_138_pct_poverty'],
];
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readInsuranceInputs(dir = INSURANCE_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_INSURANCE_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of INSURANCE_FILES) if (!(name in raw)) throw new Error(`KANSAS_INSURANCE_INPUT_MISSING ${name}`);
  return { rows: parseCsv(raw['county_insurance_years.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

export function buildInsuranceDownloads({ raw }) {
  return new Map([...INSURANCE_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasInsurance(inputs) {
  const { rows, report, raw } = inputs;
  const [first, last] = report.years;
  const length = last - first + 1;
  const places = {};
  for (const row of rows) {
    const series = SERIES.find(([, age, income]) => row.age_group === age && row.income_group === income);
    if (!series) continue;
    const [key] = series;
    const place = places[row.county_fips] ??= {};
    const values = place[key] ??= { percent: Array(length).fill(null), moe: Array(length).fill(null) };
    const i = Number(row.year) - first;
    values.percent[i] = Number(row.percent_uninsured);
    values.moe[i] = Number(row.percent_uninsured_moe);
    if (key === 'all') (place.uninsured ??= Array(length).fill(null))[i] = Number(row.uninsured);
  }
  const kansas = places[STATE_FIPS];
  delete places[STATE_FIPS];
  // Rank in the last year by the under-65 rate, 1 = lowest share uninsured; equal rates share a rank.
  const lastRates = Object.values(places).map(place => place.all.percent[length - 1]);
  for (const place of Object.values(places)) {
    const own = place.all.percent[length - 1];
    place.rank = 1 + lastRates.filter(other => other < own).length;
    place.ties = lastRates.filter(other => other === own).length;
  }
  const downloads = buildInsuranceDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: { ...INSURANCE_SOURCE, years: [first, last], checksums: Object.fromEntries(INSURANCE_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])) },
    counted: Object.keys(places).length,
    kansas,
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: ['county_insurance_years.csv'].map(fileInfo) },
    counties: Object.fromEntries(Object.keys(places).sort().map(fips => [fips, places[fips]])),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readInsuranceInputs();
  const table = buildKansasInsurance(inputs);
  await writeFile('app/kansas-county-insurance.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildInsuranceDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-insurance.generated.json: ${Object.keys(table.counties).length} counties`);
}
