// Builds app/kansas-watersheds.generated.json, the table behind the Watersheds and stream gauges section of the
// county pages, and the public download copies in public/data/kansas-watersheds/v1/.
// Input: data/kansas-watersheds-v1/, a copy of Kansas Frontier Matrix's watersheds release (monorepo
// data/processed/hydrology/kansas-watersheds/v1, built by pipelines/domains/hydrology/kansas_watersheds.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-watersheds.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const WATERSHEDS_DIR = 'data/kansas-watersheds-v1';
export const WATERSHEDS_FILES = ['watersheds.csv', 'gauges.csv', 'watersheds.geojson', 'validation_report.json'];
export const WATERSHEDS_SOURCE = {
  release: 'release:hydrology:kansas-watersheds:v1',
  dataset: 'Kansas watersheds v1',
  monorepoPath: 'data/processed/hydrology/kansas-watersheds/v1',
  monorepoCommit: '75d229852db72849f941f57888153f6d99c95476',
  watersheds: { title: 'Watershed Boundary Dataset (WBD)', publisher: 'U.S. Geological Survey and USDA Natural Resources Conservation Service', url: 'https://www.usgs.gov/national-hydrography/watershed-boundary-dataset' },
  gauges: { title: 'National Water Information System (NWIS)', publisher: 'U.S. Geological Survey', url: 'https://waterdata.usgs.gov/' },
};
export const DOWNLOAD_DIR = 'public/data/kansas-watersheds/v1';
export const DOWNLOAD_URL = '/data/kansas-watersheds/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readWatershedInputs(dir = WATERSHEDS_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_WATERSHEDS_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of WATERSHEDS_FILES) if (!(name in raw)) throw new Error(`KANSAS_WATERSHEDS_INPUT_MISSING ${name}`);
  return { watersheds: parseCsv(raw['watersheds.csv']), gauges: parseCsv(raw['gauges.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildWatershedDownloads({ raw }) {
  return new Map([...WATERSHEDS_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasWatersheds(inputs) {
  const { watersheds, gauges, report } = inputs;
  const counties = {};
  const entry = fips => (counties[fips] ??= { gauges: [], watersheds: [] });
  for (const gauge of gauges) {
    if (!gauge.county_fips) continue;
    entry(gauge.county_fips).gauges.push({
      site: gauge.site_no, name: gauge.name, huc12: gauge.huc12,
      drainageSqMi: gauge.drainage_area_sqmi === '' ? null : Number(gauge.drainage_area_sqmi),
      begin: gauge.discharge_begin, end: gauge.discharge_end, reporting: gauge.reporting === 'yes',
    });
  }
  for (const shed of watersheds) {
    if (!shed.county_fips) continue;
    entry(shed.county_fips).watersheds.push({ huc12: shed.huc12, name: shed.name, areaSqKm: Number(shed.area_sqkm), gauges: Number(shed.gauges) });
  }
  for (const county of Object.values(counties)) {
    county.gauges.sort((a, b) => Number(b.reporting) - Number(a.reporting) || a.begin.localeCompare(b.begin) || a.site.localeCompare(b.site));
    county.watersheds.sort((a, b) => a.huc12.localeCompare(b.huc12));
  }
  if (Object.keys(counties).length !== 105) throw new Error(`KANSAS_WATERSHEDS_COUNTY_COUNT ${Object.keys(counties).length}`);
  const downloads = buildWatershedDownloads(inputs);
  const fileInfo = name => ({ href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: { ...WATERSHEDS_SOURCE, nwisRetrieved: report.nwis_retrieved, checksums: Object.fromEntries(WATERSHEDS_FILES.map(name => [name, `sha256:${sha256(inputs.raw[name])}`])) },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: WATERSHEDS_FILES.slice(0, 3).map(fileInfo) },
    totals: { watersheds: watersheds.length, gauges: gauges.length, reporting: gauges.filter(gauge => gauge.reporting === 'yes').length },
    counties: Object.fromEntries(Object.entries(counties).sort(([a], [b]) => a.localeCompare(b))),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readWatershedInputs();
  const table = buildKansasWatersheds(inputs);
  await writeFile('app/kansas-watersheds.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildWatershedDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-watersheds.generated.json: ${table.totals.watersheds} watersheds, ${table.totals.gauges} gauges`);
}
