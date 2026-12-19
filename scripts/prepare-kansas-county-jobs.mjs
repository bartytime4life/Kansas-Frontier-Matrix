// Builds app/kansas-county-jobs.generated.json, the table behind the Jobs section of the county pages and the Jobs
// layer of /kansas-through-time, and the public download copies in public/data/kansas-county-jobs/v1/.
// Input: data/kansas-county-jobs-v1/, a copy of Kansas Frontier Matrix's county jobs by industry release (monorepo
// data/processed/settlements-infrastructure/kansas-county-jobs/v1, built by
// pipelines/domains/settlements-infrastructure/kansas_county_jobs.py). Its checksums are checked first.
// No network. Run after the dataset changes: node scripts/prepare-kansas-county-jobs.mjs
//
// Every number here is a published County Business Patterns figure, or a sum, ratio or rank of them. Withheld figures
// stay null, with the Census Bureau's range; sectors the Census Bureau did not publish are absent, never zero.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const JOBS_DIR = 'data/kansas-county-jobs-v1';
export const JOBS_FILES = ['county_sector_years.csv', 'sectors.csv', 'validation_report.json'];
export const JOBS_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-jobs:v1',
  dataset: 'Kansas county jobs by industry v1',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-jobs/v1',
  monorepoCommit: 'f9957f6310d929e088bcb44da084dc2cc7bba3dc',
  cbp: {
    title: 'County Business Patterns',
    publisher: 'U.S. Census Bureau',
    url: 'https://www.census.gov/programs-surveys/cbp.html',
  },
};
export const DOWNLOAD_DIR = 'public/data/kansas-county-jobs/v1';
export const DOWNLOAD_URL = '/data/kansas-county-jobs/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const number = value => value === '' ? null : Number(value);

export async function readJobsInputs(dir = JOBS_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_JOBS_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of JOBS_FILES) if (!(name in raw)) throw new Error(`KANSAS_JOBS_INPUT_MISSING ${name}`);
  return { rows: parseCsv(raw['county_sector_years.csv']), sectors: parseCsv(raw['sectors.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildJobsDownloads({ raw }) {
  return new Map([...JOBS_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

const cell = row => ({ est: Number(row.establishments), emp: number(row.employees), payroll: number(row.annual_payroll_thousands), ...(row.employees_withheld_range ? { range: row.employees_withheld_range } : {}) });

export function buildKansasJobs(inputs) {
  const { rows, sectors, report, raw } = inputs;
  const [first, last] = report.years;
  const length = last - first + 1;
  const counties = {};
  for (const row of rows) {
    const county = counties[row.county_fips] ??= { emp: Array(length).fill(null), est: Array(length).fill(null), payroll: Array(length).fill(null), ranges: {}, first: {}, last: {} };
    const i = Number(row.year) - first;
    if (row.naics === 'total') {
      county.emp[i] = number(row.employees); county.est[i] = Number(row.establishments); county.payroll[i] = number(row.annual_payroll_thousands);
      if (row.employees_withheld_range) county.ranges[row.year] = row.employees_withheld_range;
    } else if (Number(row.year) === first) county.first[row.naics] = cell(row);
    else if (Number(row.year) === last) county.last[row.naics] = cell(row);
  }
  const lastIndex = length - 1;
  const order = Object.keys(counties).sort((a, b) => (counties[b].emp[lastIndex] ?? -1) - (counties[a].emp[lastIndex] ?? -1) || a.localeCompare(b));
  order.forEach((fips, i) => { counties[fips].rank = i + 1; });
  const kansas = Array.from({ length }, (_, i) => {
    const published = Object.values(counties).filter(county => county.emp[i] !== null);
    return { emp: published.reduce((sum, county) => sum + county.emp[i], 0), counties: published.length };
  });
  const downloads = buildJobsDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...JOBS_SOURCE, years: [first, last], withheldRangeYears: report.withheld_range_years, allSectorsThrough: report.all_sectors_through,
      checksums: Object.fromEntries(JOBS_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    sectors: Object.fromEntries(sectors.map(row => [row.naics, row.sector])),
    counted: Object.keys(counties).length,
    kansas: { emp: kansas.map(item => item.emp), counties: kansas.map(item => item.counties) },
    downloads: {
      checksums: `${DOWNLOAD_URL}/sha256sums.txt`,
      dataset: ['county_sector_years.csv', 'sectors.csv'].map(fileInfo),
    },
    counties: Object.fromEntries(Object.keys(counties).sort().map(fips => [fips, counties[fips]])),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readJobsInputs();
  const table = buildKansasJobs(inputs);
  await writeFile('app/kansas-county-jobs.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildJobsDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-jobs.generated.json: ${Object.keys(table.counties).length} counties`);
}
