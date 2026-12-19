// Builds app/kansas-county-population.generated.json, the table behind the Population year by year section of the
// county pages and the Growth since 1980 layer of /kansas-through-time, and the public download copies in
// public/data/kansas-county-population-estimates/v1/.
// Input: data/kansas-county-population-estimates-v1/, a copy of Kansas Frontier Matrix's county population estimates
// release (monorepo data/processed/settlements-infrastructure/kansas-county-population-estimates/v1, built by
// pipelines/domains/settlements-infrastructure/kansas_county_population_estimates.py). Its checksums are checked first.
// No network. Run after the dataset changes: node scripts/prepare-kansas-county-population.mjs
//
// Every number here is a published Census Bureau count or estimate, or a difference, ratio or rank of them.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const POPULATION_DIR = 'data/kansas-county-population-estimates-v1';
export const POPULATION_FILES = ['county_components_years.csv', 'county_population_years.csv', 'kansas_population_years.csv', 'validation_report.json'];
export const POPULATION_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-population-estimates:v1',
  dataset: 'Kansas county population estimates v1',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-population-estimates/v1',
  monorepoCommit: 'fae1f77f70fa48f105b61f082c31f60a08f780e0',
  popest: {
    title: 'Population Estimates Program, county totals and components of change',
    publisher: 'U.S. Census Bureau',
    url: 'https://www.census.gov/programs-surveys/popest.html',
  },
};
export const COMPONENTS = ['births', 'deaths', 'net_international_migration', 'net_domestic_migration', 'residual', 'population_change'];
export const DOWNLOAD_DIR = 'public/data/kansas-county-population-estimates/v1';
export const DOWNLOAD_URL = '/data/kansas-county-population-estimates/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readPopulationInputs(dir = POPULATION_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_POPULATION_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of POPULATION_FILES) if (!(name in raw)) throw new Error(`KANSAS_POPULATION_INPUT_MISSING ${name}`);
  return {
    rows: parseCsv(raw['county_population_years.csv']), state: parseCsv(raw['kansas_population_years.csv']),
    components: parseCsv(raw['county_components_years.csv']), report: JSON.parse(raw['validation_report.json']), raw,
  };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildPopulationDownloads({ raw }) {
  return new Map([...POPULATION_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasPopulation(inputs) {
  const { rows, state, components, report, raw } = inputs;
  const [first, last] = report.years;
  const [componentFirst, componentLast] = report.component_years;
  const counties = {};
  for (const row of rows) (counties[row.county_fips] ??= { people: [] }).people[Number(row.year) - first] = Number(row.population);
  for (const row of components) {
    const county = counties[row.county_fips];
    county.components ??= Object.fromEntries(COMPONENTS.map(key => [key, []]));
    for (const key of COMPONENTS) county.components[key][Number(row.year) - componentFirst] = Number(row[key]);
  }
  const lastIndex = last - first;
  const order = Object.keys(counties).sort((a, b) => counties[b].people[lastIndex] - counties[a].people[lastIndex] || a.localeCompare(b));
  order.forEach((fips, i) => { counties[fips].rank = i + 1; });
  const basis = Object.fromEntries(state.map(row => [row.year, row.basis]));
  const downloads = buildPopulationDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...POPULATION_SOURCE, years: [first, last], componentYears: [componentFirst, componentLast],
      checksums: Object.fromEntries(POPULATION_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    basis: { [first]: basis[first], [first + 1]: basis[first + 1], [last]: basis[last] },
    counted: Object.keys(counties).length,
    kansas: state.map(row => Number(row.population)),
    downloads: {
      checksums: `${DOWNLOAD_URL}/sha256sums.txt`,
      dataset: ['county_population_years.csv', 'county_components_years.csv', 'kansas_population_years.csv'].map(fileInfo),
    },
    counties: Object.fromEntries(Object.keys(counties).sort().map(fips => [fips, counties[fips]])),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readPopulationInputs();
  const table = buildKansasPopulation(inputs);
  await writeFile('app/kansas-county-population.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildPopulationDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-population.generated.json: ${Object.keys(table.counties).length} counties`);
}
