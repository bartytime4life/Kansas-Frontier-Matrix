// Builds app/kansas-river-flow.generated.json, the table behind the river flow charts of the county pages and the
// Rivers layer of /kansas-through-time, and the public download copies in public/data/kansas-river-flow/v1/.
// Input: data/kansas-river-flow-v1/, a copy of Kansas Frontier Matrix's river flow release (monorepo
// data/processed/hydrology/kansas-river-flow/v1, built by pipelines/domains/hydrology/kansas_river_flow.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-river-flow.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const FLOW_DIR = 'data/kansas-river-flow-v1';
export const FLOW_FILES = ['gauge_annual_flow.csv', 'gauges.csv', 'validation_report.json'];
export const FLOW_SOURCE = {
  release: 'release:hydrology:kansas-river-flow:v1',
  dataset: 'Kansas river flow v1',
  monorepoPath: 'data/processed/hydrology/kansas-river-flow/v1',
  monorepoCommit: '0063eed8aa94dd2744c801109ad636bb7750f831',
  usgs: {
    title: 'USGS National Water Information System, annual statistics of daily mean discharge',
    publisher: 'U.S. Geological Survey',
    url: 'https://api.waterdata.usgs.gov/statistics/v0/docs',
  },
};
/**
 * The charts stop at the last water year most gauges have completed. Water year 2026 is in the release and the
 * downloads, but USGS had approved it for only a quarter of the gauges, so drawing it would make 2026 look dry or
 * empty for reasons that have nothing to do with the rivers.
 */
export const CHART_LAST_YEAR = 2025;
export const DOWNLOAD_DIR = 'public/data/kansas-river-flow/v1';
export const DOWNLOAD_URL = '/data/kansas-river-flow/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');

export async function readFlowInputs(dir = FLOW_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_FLOW_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of FLOW_FILES) if (!(name in raw)) throw new Error(`KANSAS_FLOW_INPUT_MISSING ${name}`);
  return { flows: parseCsv(raw['gauge_annual_flow.csv']), gauges: parseCsv(raw['gauges.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildFlowDownloads({ raw }) {
  return new Map([...FLOW_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasRiverFlow(inputs) {
  const { flows, gauges, report, raw } = inputs;
  const first = report.water_years[0], last = Math.min(CHART_LAST_YEAR, report.water_years[1]);
  const length = last - first + 1;
  const sites = {}, counties = {};
  for (const row of gauges) {
    sites[row.site_no] = {
      name: row.name, fips: row.county_fips, drainageSqMi: row.drainage_area_sqmi === '' ? null : Number(row.drainage_area_sqmi),
      median: row.median_cfs_1991_2020 === '' ? null : Number(row.median_cfs_1991_2020),
      years: Number(row.complete_years), flow: Array(length).fill(null),
    };
    if (row.county_fips) (counties[row.county_fips] ??= []).push(row.site_no);
  }
  let charted = 0;
  for (const row of flows) {
    const site = sites[row.site_no];
    if (!site) throw new Error(`KANSAS_FLOW_UNKNOWN_GAUGE ${row.site_no}`);
    const index = Number(row.water_year) - first;
    if (index < 0) throw new Error(`KANSAS_FLOW_YEAR ${row.site_no} ${row.water_year}`);
    if (index >= length) continue;
    site.flow[index] = Number(row.mean_cfs);
    charted += 1;
  }
  for (const [site, gauge] of Object.entries(sites)) {
    const counted = gauge.flow.filter(value => value !== null).length + flows.filter(row => row.site_no === site && Number(row.water_year) > last).length;
    if (counted !== gauge.years) throw new Error(`KANSAS_FLOW_YEAR_COUNT ${site} ${counted} ${gauge.years}`);
  }
  // Longest record first, so a county's lead chart is its longest-measured river.
  for (const list of Object.values(counties)) list.sort((a, b) => sites[b].years - sites[a].years || a.localeCompare(b));
  const downloads = buildFlowDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...FLOW_SOURCE, years: [first, last], releaseYears: report.water_years, normals: report.normals_period, normalMinYears: report.normal_min_years,
      checksums: Object.fromEntries(FLOW_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
    },
    totals: { gauges: gauges.length, gaugeYears: flows.length, chartedGaugeYears: charted, withMedian: gauges.filter(row => row.median_cfs_1991_2020 !== '').length },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: [fileInfo('gauge_annual_flow.csv'), fileInfo('gauges.csv')] },
    gauges: Object.fromEntries(Object.entries(sites).sort(([a], [b]) => a.localeCompare(b))),
    counties: Object.fromEntries(Object.entries(counties).sort(([a], [b]) => a.localeCompare(b))),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readFlowInputs();
  const table = buildKansasRiverFlow(inputs);
  await writeFile('app/kansas-river-flow.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildFlowDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-river-flow.generated.json: ${Object.keys(table.gauges).length} gauges, ${Object.keys(table.counties).length} counties`);
}
