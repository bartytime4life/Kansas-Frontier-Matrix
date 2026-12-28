// Builds app/kansas-county-crops.generated.json, the table behind the Crops section of the county pages, the Wheat and
// Corn layers of /kansas-through-time, the crop measures on /counties and the chat's county comparisons, and the public
// download copies in public/data/kansas-county-crops/v1/.
// Input: data/kansas-county-crops-v1/, a copy of Kansas Frontier Matrix's county crops release (monorepo
// data/processed/agriculture/kansas-county-crops/v1, built by pipelines/domains/agriculture/kansas_county_crops.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-county-crops.mjs
//
// Every number here is a released NASS figure or arithmetic on released figures. A year NASS did not publish for a
// county stays null: it is a gap, not a zero.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const CROPS_DIR = 'data/kansas-county-crops-v1';
export const CROPS_FILES = ['county_crop_years.csv', 'validation_report.json'];
export const CROPS_SOURCE = {
  release: 'release:agriculture:kansas-county-crops:v1',
  dataset: 'Kansas county crops v1',
  monorepoPath: 'data/processed/agriculture/kansas-county-crops/v1',
  monorepoCommit: '1238168dbe6eb356eb388d6cf6c826338f805874',
  nass: {
    title: 'USDA NASS Quick Stats, county survey estimates (bulk crops file of 2026-12-18)',
    publisher: 'USDA National Agricultural Statistics Service',
    url: 'https://www.nass.usda.gov/datasets',
  },
};
/** Crops in a fixed order: it is also the order of their chart colors. */
export const CROP_ORDER = ['winter_wheat', 'corn', 'sorghum', 'soybeans'];
export const CROP_LABELS = { winter_wheat: 'Winter wheat', corn: 'Corn for grain', sorghum: 'Grain sorghum', soybeans: 'Soybeans' };
/** Decades compared on the county pages: each crop's first ten years against the last ten. */
export const SPAN = 10;
const TABLE_YEARS = 10;
export const DOWNLOAD_DIR = 'public/data/kansas-county-crops/v1';
export const DOWNLOAD_URL = '/data/kansas-county-crops/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const num = text => text === '' ? null : Number(text);
const round1 = value => Math.round(value * 10) / 10;

export async function readCropInputs(dir = CROPS_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_CROPS_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of CROPS_FILES) if (!(name in raw)) throw new Error(`KANSAS_CROPS_INPUT_MISSING ${name}`);
  return { rows: parseCsv(raw['county_crop_years.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildCropDownloads({ raw }) {
  return new Map([...CROPS_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

/** Production over harvested acres for the years in [from, to] where a county has both; null under five such years. */
function spanYield(series, first, from, to) {
  let bushels = 0, acres = 0, years = 0;
  for (let year = from; year <= to; year += 1) {
    const i = year - first, a = series.harvested[i], p = series.production[i];
    if (a && p !== null) { bushels += p; acres += a; years += 1; }
  }
  return years >= 5 ? { from, to, years, yield: round1(bushels / acres) } : null;
}

export function buildKansasCrops(inputs) {
  const { rows, report, raw } = inputs;
  const last = Math.max(...rows.map(row => Number(row.year)));
  const firsts = Object.fromEntries(CROP_ORDER.map(crop => [crop, report.crops[crop].years[0]]));
  const counties = {};
  for (const row of rows) {
    const crop = row.crop, first = firsts[crop], length = last - first + 1, i = Number(row.year) - first;
    const county = counties[row.county_fips] ??= {};
    const series = county[crop] ??= { harvested: Array(length).fill(null), production: Array(length).fill(null), yield: Array(length).fill(null), irrigated: Array(length).fill(null) };
    series.harvested[i] = num(row.harvested_acres);
    series.production[i] = num(row.production_bu);
    series.yield[i] = num(row.yield_bu_per_acre);
    series.irrigated[i] = num(row.irrigated_harvested_acres);
  }
  const out = {};
  for (const fips of Object.keys(counties).sort()) {
    const crops = {};
    for (const crop of CROP_ORDER) {
      const series = counties[fips][crop];
      if (!series) continue;
      const first = firsts[crop];
      const published = series.harvested.map((value, i) => value === null ? null : first + i).filter(year => year !== null);
      const irrigatedYears = series.irrigated.map((value, i) => value === null || series.harvested[i] === null ? null : first + i).filter(year => year !== null);
      const lastIrrigated = irrigatedYears.at(-1);
      crops[crop] = {
        harvested: series.harvested, production: series.production, yield: series.yield, irrigated: series.irrigated,
        years: published.length, lastYear: published.at(-1) ?? null,
        early: spanYield(series, first, first, first + SPAN - 1),
        late: spanYield(series, first, last - SPAN + 1, last),
        lastIrrigated: lastIrrigated === undefined ? null : {
          year: lastIrrigated, acres: series.irrigated[lastIrrigated - first],
          share: Math.round((series.irrigated[lastIrrigated - first] / series.harvested[lastIrrigated - first]) * 100),
        },
      };
    }
    // The latest year any crop was published, and each crop's harvested acres that year, largest first.
    const latest = Math.max(...Object.values(crops).map(item => item.lastYear ?? 0));
    const ranking = CROP_ORDER.filter(crop => crops[crop]?.harvested[latest - firsts[crop]] != null)
      .map(crop => ({ crop, acres: crops[crop].harvested[latest - firsts[crop]] })).sort((a, b) => b.acres - a.acres);
    out[fips] = { crops, latest, ranking, table: Array.from({ length: TABLE_YEARS }, (_, k) => last - k) };
  }
  const downloads = buildCropDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...CROPS_SOURCE, last, firsts, span: SPAN,
      checksums: Object.fromEntries(CROPS_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    labels: CROP_LABELS, order: CROP_ORDER,
    totals: { rows: report.rows, counties: report.counties, combinedLeftOut: report.combined_county_rows_left_out },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: [fileInfo('county_crop_years.csv')] },
    counties: out,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readCropInputs();
  const table = buildKansasCrops(inputs);
  await writeFile('app/kansas-county-crops.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildCropDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-crops.generated.json: ${Object.keys(table.counties).length} counties`);
}
