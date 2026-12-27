// Builds app/arrive/kansas.generated.json, the small file behind the opening view: today's county outlines from
// app/kansas-county-map.generated.json, each with its page address, and the numbers that turn longitude and latitude
// into that drawing's coordinates. The drawing is a straight scale in each direction.
// No network. Run after the county drawing changes: node scripts/prepare-arrive.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { HISTORY_SOURCE, readHistoryInputs } from './prepare-county-history.mjs';
import { projector } from './prepare-kansas-county-map.mjs';

const map = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8'));
const facts = new Map(JSON.parse(await readFile('app/county-facts.generated.json', 'utf8')).counties.map(county => [county.fips, county]));
const { versions, boundaries } = await readHistoryInputs(), shapes = new Map(boundaries.features.map(feature => [feature.properties.version_id, feature.geometry]));
const current = versions.filter(row => row.end_date === HISTORY_SOURCE.boundaries.through && row.fips);
if (current.length !== 105 || map.counties.length !== 105) throw new Error('ARRIVE_COUNTY_COUNT');
const { project } = projector(current.map(row => shapes.get(row.version_id)));
const [x0, y0] = project([-100, 40]), [x1, y1] = project([-99, 39]), round = value => Math.round(value * 1e4) / 1e4;
const counties = map.counties.map(({ fips, name, path, label }) => {
  const slug = facts.get(fips)?.slug;
  if (!slug || facts.get(fips).name !== name) throw new Error(`ARRIVE_COUNTY ${fips}`);
  return { fips, name, slug, path, label };
});
await writeFile('app/arrive/kansas.generated.json', `${JSON.stringify({ width: map.width, height: map.height, at: { lon: -100, lat: 40, x: round(x0), y: round(y0), perLon: round(x1 - x0), perLat: round(y1 - y0) }, counties })}\n`);
console.info(`Opening view: ${counties.length} counties`);
