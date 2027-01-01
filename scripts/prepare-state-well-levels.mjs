// Builds data/kansas-state-well-levels-v1/ and its public copy: winters 2016 on, for wells of the federal release, from
// the Kansas Geological Survey's WIZARD database.
//   node scripts/prepare-state-well-levels.mjs LEVELS.csv RETRIEVED_DATE LAST_WINTER
// LEVELS.csv holds WIZARD's water levels download (https://geohydro.kgs.ku.edu/geohydro/wizard/) for all 105 counties,
// cut to usgs_id, date, depth_ft, status, agency. Owners, comments and tag numbers are left behind. No network.
//
// The rule is "the same wells only", so a change of source or of wells never looks like a change in the water:
//   1. A winter is December to March, named by the year it ends. Only readings with no status mark count (a mark means
//      pumping, dry, blocked...). A well read more than once keeps the median. Both as in the federal release.
//   2. A well is joined when the two records share at least one winter and half of the shared winters agree within AGREE feet.
//   3. Its level in BASE (the last winters the federal record covers the state) is the median of its winters there: the
//      federal reading, or the state's where the federal one is missing. Later winters are measured against that level.
//   4. Every winter after the federal record comes from the state.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';
import { STATE_DIR, readGroundwaterInputs } from './prepare-kansas-groundwater.mjs';

export const STATE_DOWNLOAD_DIR = 'public/data/kansas-state-well-levels/v1';
export const STATE_FILES = ['state_wells.csv', 'state_winter_levels.csv', 'validation_report.json'];
export const AGREE = 1, BASE = [2011, 2015];
const sha256 = text => createHash('sha256').update(text).digest('hex'), two = value => String(Math.round(value * 100) / 100);
const median = values => { const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1; return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; };
/** December counts toward the next year; April to November is not winter. */
export const winterOf = date => { const [month, , year] = date.split('/').map(Number); return month === 12 ? year + 1 : month <= 3 ? year : null; };

export function buildStateWells(rows, federal, { retrieved, last }) {
  const raw = new Map();
  for (const { usgs_id: id, date, depth_ft: depth, status } of rows) {
    const winter = winterOf(date); if (winter === null || winter > last || status !== '' || depth === '') continue;
    if (!raw.has(id)) raw.set(id, new Map());
    const own = raw.get(id); if (!own.has(winter)) own.set(winter, []); own.get(winter).push(Number(depth));
  }
  const held = new Map();
  for (const { site_id: site, winter, depth_ft: depth } of federal.levels) { if (!held.has(site)) held.set(site, new Map()); held.get(site).set(Number(winter), Number(depth)); }
  const wells = [], levels = [], perWinter = {}, left = { noSharedWinter: 0, disagree: 0 }; let shared = 0, close = 0;
  for (const { site_id: site } of [...federal.wells].sort((a, b) => a.site_id < b.site_id ? -1 : 1)) {
    const own = raw.get(site.slice(site.indexOf('-') + 1)), fed = held.get(site); if (!own) continue;
    const state = new Map([...own].map(([winter, values]) => [winter, Number(two(median(values)))]));
    const gaps = [...fed].filter(([winter]) => winter <= BASE[1] && state.has(winter)).map(([winter, depth]) => Math.abs(state.get(winter) - depth));
    shared += gaps.length; close += gaps.filter(gap => gap <= AGREE + 1e-9).length;
    if (![...state.keys()].some(winter => winter > BASE[1])) continue;
    if (!gaps.length) { left.noSharedWinter++; continue; }
    if (median(gaps) > AGREE) { left.disagree++; continue; }
    const base = []; for (let winter = BASE[0]; winter <= BASE[1]; winter++) { const depth = fed.get(winter) ?? state.get(winter); if (depth !== undefined) base.push(depth); }
    const later = [...state].filter(([winter]) => winter > BASE[1]).sort(([a], [b]) => a - b);
    wells.push([site, gaps.length, two(median(gaps)), base.length, base.length ? two(median(base)) : '', later.length, later.at(-1)[0]]);
    for (const [winter, depth] of later) { levels.push([site, winter, two(depth), own.get(winter).length]); perWinter[winter] = (perWinter[winter] ?? 0) + 1; }
  }
  const csv = (head, body) => `${head}\n${body.map(row => row.join(',')).join('\n')}\n`;
  const files = new Map([
    ['state_wells.csv', csv('site_id,shared_winters,median_difference_ft,base_winters,base_depth_ft_2011_2015,winters_after_2015,last_winter', wells)],
    ['state_winter_levels.csv', csv('site_id,winter,depth_ft,readings', levels)],
    ['validation_report.json', `${JSON.stringify({
      dataset_id: 'kansas-state-well-levels', version: 'v1', retrieved, source: 'https://geohydro.kgs.ku.edu/geohydro/wizard/', terms: 'https://www.kgs.ku.edu/General/copyright.html',
      credit: 'The source of this material is the Kansas Geological Survey website at http://www.kgs.ku.edu/. All Rights Reserved.',
      winters: [BASE[1] + 1, last], base_winters: BASE, agree_within_ft: AGREE, wells: wells.length, wells_with_base: wells.filter(row => row[4] !== '').length, well_winters: levels.length, wells_per_winter: perWinter,
      compared: { well_winters_in_both_records: shared, within_agree_ft: close }, wells_left_out: { no_shared_winter: left.noSharedWinter, records_disagree: left.disagree },
      notes: ['Depth to water is in feet below land surface. A larger number means the water is further down.', 'Only wells that are also in Kansas groundwater levels v1 are here, under the same site_id.',
        'The names of well owners, and remarks about wells, were left out.'],
    }, null, 2)}\n`],
  ]);
  files.set('sha256sums.txt', STATE_FILES.map(name => `${sha256(files.get(name))}  ${name}\n`).join(''));
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , path, retrieved, last] = process.argv; if (!path || !/^\d{4}-\d\d-\d\d$/.test(retrieved) || !/^\d{4}$/.test(last)) throw new Error('usage: prepare-state-well-levels.mjs LEVELS.csv RETRIEVED_DATE LAST_WINTER');
  const files = buildStateWells(parseCsv(await readFile(path, 'utf8')), await readGroundwaterInputs(), { retrieved, last: Number(last) });
  for (const dir of [STATE_DIR, STATE_DOWNLOAD_DIR]) { await mkdir(dir, { recursive: true }); for (const [name, text] of files) await writeFile(`${dir}/${name}`, text); }
  console.log(files.get('validation_report.json'));
}
