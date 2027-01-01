// Builds app/kansas-groundwater.generated.json, the table behind the Groundwater section of the county pages and the
// Groundwater layer of /kansas-through-time, and the public download copies in public/data/kansas-groundwater-levels/v1/.
// Input: data/kansas-groundwater-levels-v1/, a copy of Kansas Frontier Matrix's groundwater levels release (monorepo
// data/processed/hydrology/kansas-groundwater-levels/v1, built by pipelines/domains/hydrology/kansas_groundwater_levels.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-groundwater.mjs
//
// Every number here is a released winter depth or arithmetic on released depths. A level change is the well's own
// 1961–1970 reference depth minus that winter's depth, so a negative change means the water table fell. A county's
// change in a winter is the median over its reference wells measured that winter; a winter with none stays null.
//
// The federal record stops covering the state after winter 2015. Later winters are state readings of the same wells, from
// data/kansas-state-well-levels-v1/ (see scripts/prepare-state-well-levels.mjs). A county's later change is its late-span
// change plus the median move, since that span, of its wells measured that winter. So the line moves only when the same
// wells move. It needs at least ENOUGH_WELLS wells at both ends. Otherwise the winter stays null.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const GROUNDWATER_DIR = 'data/kansas-groundwater-levels-v1';
export const STATE_DIR = 'data/kansas-state-well-levels-v1';
export const GROUNDWATER_FILES = ['validation_report.json', 'wells.csv', 'winter_levels.csv'];
export const GROUNDWATER_SOURCE = {
  release: 'release:hydrology:kansas-groundwater-levels:v1',
  dataset: 'Kansas groundwater levels v1',
  monorepoPath: 'data/processed/hydrology/kansas-groundwater-levels/v1',
  monorepoCommit: '2c22132f8ab9f41177c896989bbfa7f299c38d96',
  usgs: {
    title: 'USGS Water Data API, field measurements of depth to water below land surface',
    publisher: 'U.S. Geological Survey',
    url: 'https://api.waterdata.usgs.gov/ogcapi/v0/collections/field-measurements',
  },
};
/** The latest stretch compared with the 1960s: the last five winters with statewide coverage. */
export const LATE_SPAN = 5;
const TABLE_ROWS = 12;
/** A county needs this many wells for a figure after the federal record. */
export const ENOUGH_WELLS = 3;
export const DOWNLOAD_DIR = 'public/data/kansas-groundwater-levels/v1';
export const DOWNLOAD_URL = '/data/kansas-groundwater-levels/v1', STATE_URL = '/data/kansas-state-well-levels/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
/** USGS names pad a local name after the township-range-section code with extra spaces. */
const wellName = well => well.name.trim().replace(/\s+/g, ' ');
const round1 = value => Math.round(value * 10) / 10;
const median = values => {
  const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export async function readGroundwaterInputs(dir = GROUNDWATER_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_GROUNDWATER_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of GROUNDWATER_FILES) if (!(name in raw)) throw new Error(`KANSAS_GROUNDWATER_INPUT_MISSING ${name}`);
  return { levels: parseCsv(raw['winter_levels.csv']), wells: parseCsv(raw['wells.csv']), report: JSON.parse(raw['validation_report.json']), raw };
}

/** The state's readings after the federal record, from scripts/prepare-state-well-levels.mjs, checked against their checksums. */
export async function readStateWells(dir = STATE_DIR) {
  const raw = new Map();
  for (const line of (await readFile(`${dir}/sha256sums.txt`, 'utf8')).trim().split('\n')) {
    const [digest, name] = line.split(/\s+/), text = await readFile(`${dir}/${name}`, 'utf8');
    if (sha256(text) !== digest) throw new Error(`STATE_WELLS_CHECKSUM_MISMATCH ${name}`);
    raw.set(name, text);
  }
  return { wells: parseCsv(raw.get('state_wells.csv')), levels: parseCsv(raw.get('state_winter_levels.csv')), report: JSON.parse(raw.get('validation_report.json')), raw };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildGroundwaterDownloads({ raw }) {
  return new Map([...GROUNDWATER_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

/** `state` is what readStateWells() returns. */
export function buildKansasGroundwater(inputs, state) {
  const { levels, wells, report, raw } = inputs;
  const [first, last] = report.full_coverage_winters;
  const length = last - first + 1, [laterFirst, laterLast] = state.report.winters;
  if (laterFirst !== last + 1) throw new Error(`STATE_WELLS_DO_NOT_FOLLOW ${last} ${laterFirst}`);
  const laterWinters = Array.from({ length: laterLast - last }, (_, i) => laterFirst + i), later = new Map(), base = new Map();
  for (const row of state.wells) if (row.base_depth_ft_2011_2015 !== '') base.set(row.site_id, Number(row.base_depth_ft_2011_2015));
  for (const row of state.levels) { if (!later.has(row.site_id)) later.set(row.site_id, new Map()); later.get(row.site_id).set(Number(row.winter), Number(row.depth_ft)); }
  const depths = new Map();
  for (const row of levels) {
    const winter = Number(row.winter);
    let series = depths.get(row.site_id);
    if (!series) depths.set(row.site_id, series = new Map());
    series.set(winter, Number(row.depth_ft));
  }
  const counties = {};
  for (const well of wells) {
    if (!well.county_fips) continue;
    const county = counties[well.county_fips] ??= { wells: 0, firstWinter: Infinity, lastWinter: -Infinity, reference: [], same: [] };
    county.wells += 1;
    county.firstWinter = Math.min(county.firstWinter, Number(well.first_winter));
    county.lastWinter = Math.max(county.lastWinter, Number(well.last_winter));
    if (well.reference_depth_ft_1961_1970) county.reference.push(well);
    if (base.has(well.site_id)) county.same.push(well.site_id);
  }
  const out = {};
  for (const [fips, county] of Object.entries(counties).sort(([a], [b]) => a.localeCompare(b))) {
    const refs = county.reference.map(well => ({ well, ref: Number(well.reference_depth_ft_1961_1970), series: depths.get(well.site_id) }));
    const change = Array.from({ length }, (_, i) => {
      const values = refs.filter(item => item.series.has(first + i)).map(item => item.ref - item.series.get(first + i));
      return values.length ? round1(median(values)) : null;
    });
    // Each reference well's fall from its 1960s level to the median of its last LATE_SPAN covered winters.
    const late = refs.map(item => {
      const recent = [];
      for (let winter = last - LATE_SPAN + 1; winter <= last; winter += 1) if (item.series.has(winter)) recent.push(item.series.get(winter));
      return recent.length ? { ...item, recent: median(recent), lastWinter: Math.max(...[...item.series.keys()].filter(winter => winter <= last)) } : null;
    }).filter(Boolean);
    const rows = late.map(item => ({
      site: item.well.site_id, name: wellName(item.well), ref: item.ref, recent: round1(item.recent), change: round1(item.ref - item.recent),
      lastWinter: item.lastWinter, wellDepth: item.well.well_depth_ft === '' ? null : Number(item.well.well_depth_ft),
    })).sort((a, b) => a.change - b.change || a.site.localeCompare(b.site));
    // The lead well: the reference well measured in the most covered winters (ties: lowest id).
    const leadItem = refs.map(item => ({ item, count: [...item.series.keys()].filter(winter => winter >= first && winter <= last).length }))
      .sort((a, b) => b.count - a.count || a.item.well.site_id.localeCompare(b.item.well.site_id))[0]?.item;
    const lateChange = late.length ? round1(median(late.map(item => item.ref - item.recent))) : null;
    // How far the same wells moved since the late span, winter by winter, and how many of them were read.
    const moves = laterWinters.map(winter => county.same.filter(site => later.get(site)?.has(winter)).map(site => base.get(site) - later.get(site).get(winter)));
    const since = { wells: moves.map(own => own.length), change: moves.map(own => own.length >= ENOUGH_WELLS ? round1(median(own)) : null) };
    const carried = since.change.map(move => move === null || late.length < ENOUGH_WELLS ? null : round1(lateChange + move));
    out[fips] = {
      wells: county.wells, firstWinter: county.firstWinter, lastWinter: county.lastWinter, referenceWells: refs.length,
      change: refs.length ? [...change, ...carried] : null,
      lateWells: late.length, lateChange,
      since: since.change.some(move => move !== null) ? since : null,
      table: rows.slice(0, TABLE_ROWS),
      // The well that moved furthest from its 1960s level either way, picked from every qualifying well before the
      // table is cut (ties: the fall, then lowest id).
      largest: rows.length ? [...rows].sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.change - b.change || a.site.localeCompare(b.site))[0] : null,
      lead: leadItem ? {
        site: leadItem.well.site_id, name: wellName(leadItem.well), ref: leadItem.ref,
        depth: Array.from({ length }, (_, i) => leadItem.series.get(first + i) ?? null)
          .concat(laterWinters.map(winter => later.get(leadItem.well.site_id)?.get(winter) ?? null)),
      } : null,
    };
  }
  const downloads = buildGroundwaterDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: {
      ...GROUNDWATER_SOURCE, years: [first, laterLast], federalLast: last, enoughWells: ENOUGH_WELLS, releaseWinters: report.winters, reference: report.reference_period, referenceMinWinters: report.reference_min_winters,
      lateSpan: [last - LATE_SPAN + 1, last], fullCoverageMinWells: report.full_coverage_min_wells,
      checksums: Object.fromEntries(GROUNDWATER_FILES.map(name => [name, `sha256:${sha256(raw[name])}`])),
      state: { title: 'Kansas Geological Survey, WIZARD water well levels', publisher: 'Kansas Geological Survey', url: state.report.source, terms: state.report.terms, credit: state.report.credit, retrieved: state.report.retrieved, wells: state.report.wells_per_winter[laterLast] },
    },
    totals: { wells: report.wells, wellWinters: report.well_winters, readings: report.readings_captured, referenceWells: report.wells_with_reference, counties: Object.keys(out).length },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: [fileInfo('winter_levels.csv'), fileInfo('wells.csv')],
      later: ['state_winter_levels.csv', 'state_wells.csv'].map(name => ({ name, href: `${STATE_URL}/${name}`, sha256: sha256(state.raw.get(name)), bytes: Buffer.byteLength(state.raw.get(name)) })), laterChecksums: `${STATE_URL}/sha256sums.txt` },
    counties: out,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readGroundwaterInputs();
  const table = buildKansasGroundwater(inputs, await readStateWells());
  await writeFile('app/kansas-groundwater.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildGroundwaterDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-groundwater.generated.json: ${Object.keys(table.counties).length} counties`);
}
