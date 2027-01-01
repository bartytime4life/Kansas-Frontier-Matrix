// Builds app/farm-season/wells.generated.json: for each county, the one well that opens the Farm season planner.
// Input: data/kansas-groundwater-levels-v1/, and data/kansas-state-well-levels-v1/ for the same wells after winter 2015,
// both checked against their checksums. No network.
// Run after the dataset changes: node scripts/prepare-farm-wells.mjs
//
// Every number is a released winter depth, rounded to a tenth of a foot. Nothing is averaged between wells. A county's
// long-measured wells are the ones read in at least LONG winters, from START or before to END or later. Where some of them
// were still read in NOW or later, only those count, so a visitor sees today's water when there is a reading. The well shown is
// the one in the middle when they are put in order by how far their water moved, so it is neither the best nor the worst.
// A county without one shows the well read in the most winters, if there were at least SOME. Otherwise it has no entry.
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { GROUNDWATER_SOURCE, readGroundwaterInputs, readStateWells } from './prepare-kansas-groundwater.mjs';

export const LONG = 25, START = 1975, END = 2005, SOME = 10, NOW = 2022;
const round1 = value => Math.round(value * 10) / 10;

export function buildFarmWells({ levels, wells, report }, state) {
  const [first, federalLast] = report.full_coverage_winters, last = state.report.winters[1], series = new Map();
  for (const row of [...levels.filter(row => Number(row.winter) <= federalLast), ...state.levels]) {
    const winter = Number(row.winter); if (winter < first) continue;
    if (!series.has(row.site_id)) series.set(row.site_id, new Map());
    series.get(row.site_id).set(winter, Number(row.depth_ft));
  }
  const counties = {};
  for (const { site_id: site, county_fips: fips } of wells) {
    const own = series.get(site); if (!fips || !own) continue;
    const winters = [...own.keys()].sort((a, b) => a - b), from = winters[0], to = winters.at(-1);
    (counties[fips] ??= []).push({ site, own, many: winters.length, to, moved: own.get(to) - own.get(from), long: winters.length >= LONG && from <= START && to >= END });
  }
  const order = (a, b) => a.site.localeCompare(b.site);
  return { source: { release: GROUNDWATER_SOURCE.release, years: [first, last], federalLast, long: LONG }, counties: Object.fromEntries(Object.entries(counties).sort(([a], [b]) => a.localeCompare(b)).flatMap(([fips, all]) => {
    const every = all.filter(well => well.long), still = every.filter(well => well.to >= NOW), long = (still.length ? still : every).sort((a, b) => a.moved - b.moved || order(a, b));
    const well = long[Math.floor((long.length - 1) / 2)] ?? all.filter(item => item.many >= SOME).sort((a, b) => b.many - a.many || order(a, b))[0];
    return well ? [[fips, { site: well.site, of: long.length, depth: Array.from({ length: last - first + 1 }, (_, i) => well.own.has(first + i) ? round1(well.own.get(first + i)) : null) }]] : [];
  })) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const table = buildFarmWells(await readGroundwaterInputs(), await readStateWells());
  await writeFile('app/farm-season/wells.generated.json', `${JSON.stringify(table)}\n`);
  console.log(`wrote app/farm-season/wells.generated.json: ${Object.keys(table.counties).length} counties`);
}
