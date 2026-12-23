// Builds app/kansas-county-age.generated.json, the table behind the Ages section of the county pages and the Age 65
// and older layer of /kansas-through-time, and the public download copies in public/data/kansas-county-age/v1/.
// Input: data/kansas-county-age-v1/, a copy of Kansas Frontier Matrix's county age profiles release (monorepo
// data/processed/settlements-infrastructure/kansas-county-age/v1, built by
// pipelines/domains/settlements-infrastructure/kansas_county_age.py). Its checksums are checked first.
// No network. Run after the dataset changes: node scripts/prepare-kansas-county-age.mjs
//
// Every number here is a published Census Bureau estimate, or a sum, share or rank of them. Median age is carried as
// published (2010 on) and never computed.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const AGE_DIR = 'data/kansas-county-age-v1';
export const AGE_FILES = ['county_age_sex_years.csv', 'county_age_summary_years.csv', 'kansas_age_sex_years.csv', 'validation_report.json'];
export const AGE_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-age:v1',
  dataset: 'Kansas county age profiles v1',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-age/v1',
  monorepoCommit: '0f61547f50fb1458c462bb534d0737ee26546a05',
  popest: {
    title: 'Population Estimates Program, county population by age and sex',
    publisher: 'U.S. Census Bureau',
    url: 'https://www.census.gov/programs-surveys/popest.html',
  },
};
export const DOWNLOAD_DIR = 'public/data/kansas-county-age/v1';
export const DOWNLOAD_URL = '/data/kansas-county-age/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
/** Percent to one decimal place. */
export const share = (part, whole) => Math.round((part / whole) * 1000) / 10;

export async function readAgeInputs(dir = AGE_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_AGE_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of AGE_FILES) if (!(name in raw)) throw new Error(`KANSAS_AGE_INPUT_MISSING ${name}`);
  return {
    groups: parseCsv(raw['county_age_sex_years.csv']), state: parseCsv(raw['kansas_age_sex_years.csv']),
    summary: parseCsv(raw['county_age_summary_years.csv']), report: JSON.parse(raw['validation_report.json']), raw,
  };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildAgeDownloads({ raw }) {
  return new Map([...AGE_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasAge(inputs) {
  const { groups, state, summary, report, raw } = inputs;
  const [first, last] = report.years;
  const ages = report.age_groups;
  const pyramidYears = [first, last];
  const pyramid = rows => Object.fromEntries(pyramidYears.map(year => [year, ages.map(age => {
    const row = rows.find(item => Number(item.year) === year && item.age_group === age);
    return [Number(row.male), Number(row.female)];
  })]));
  const byCounty = new Map();
  for (const row of groups) {
    if (!pyramidYears.includes(Number(row.year))) continue;
    if (!byCounty.has(row.county_fips)) byCounty.set(row.county_fips, []);
    byCounty.get(row.county_fips).push(row);
  }
  const counties = {};
  for (const row of summary) {
    const county = counties[row.county_fips] ??= { older: [], young: [], olderMore: [], median: [], oldest: [] };
    const i = Number(row.year) - first, population = Number(row.population);
    county.older[i] = share(Number(row.age_65_plus), population);
    county.young[i] = share(Number(row.under_20), population);
    county.olderMore[i] = Number(row.age_65_plus) > Number(row.under_20);
    county.oldest[i] = Number(row.age_85_plus);
    county.median[i] = row.median_age === '' ? null : Number(row.median_age);
  }
  for (const [fips, rows] of byCounty) counties[fips].pyramid = pyramid(rows);
  const lastIndex = last - first;
  // Equal published medians share a rank (1 + the counties with a higher median) and say how many share it.
  const medians = Object.values(counties).map(county => county.median[lastIndex]);
  for (const county of Object.values(counties)) {
    const value = county.median[lastIndex];
    county.oldestRank = 1 + medians.filter(other => other > value).length;
    county.oldestTies = medians.filter(other => other === value).length;
  }
  const statewide = year => {
    const rows = state.filter(row => Number(row.year) === year).map(row => Number(row.male) + Number(row.female));
    const total = rows.reduce((sum, value) => sum + value, 0);
    return { older: share(rows.slice(13).reduce((sum, value) => sum + value, 0), total), young: share(rows.slice(0, 4).reduce((sum, value) => sum + value, 0), total), oldest: rows[17] };
  };
  const years = Array.from({ length: last - first + 1 }, (_, k) => first + k);
  const kansasYears = years.map(statewide);
  const downloads = buildAgeDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...AGE_SOURCE, years: [first, last], medianYears: report.median_age_years,
      checksums: Object.fromEntries(AGE_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    ages,
    counted: Object.keys(counties).length,
    kansas: {
      older: kansasYears.map(item => item.older), young: kansasYears.map(item => item.young), oldest: kansasYears.map(item => item.oldest),
      pyramid: pyramid(state),
    },
    downloads: {
      checksums: `${DOWNLOAD_URL}/sha256sums.txt`,
      dataset: ['county_age_summary_years.csv', 'county_age_sex_years.csv', 'kansas_age_sex_years.csv'].map(fileInfo),
    },
    counties: Object.fromEntries(Object.keys(counties).sort().map(fips => [fips, counties[fips]])),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readAgeInputs();
  const table = buildKansasAge(inputs);
  await writeFile('app/kansas-county-age.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildAgeDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-age.generated.json: ${Object.keys(table.counties).length} counties`);
}
