// Builds app/arrive/kansas.generated.json, the small file behind the opening view: today's county outlines from
// app/kansas-county-map.generated.json, each with its page address, and the numbers that turn longitude and latitude
// into that drawing's coordinates. The drawing is a straight scale in each direction.
// Also builds app/arrive/edge.generated.json, the outside edge of the whole state, for the cut side of the block of land.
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

// The whole state filled in on a fine grid, small gaps between counties closed, then walked around once.
const STEP = 0.25, wide = Math.ceil(map.width / STEP) + 3, tall = Math.ceil(map.height / STEP) + 3, state = new Uint8Array(wide * tall);
for (const { path } of counties) {
  const rings = path.split('M').filter(Boolean).map(part => [...part.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(pair => [Number(pair[1]) / STEP + 1, Number(pair[2]) / STEP + 1]));
  for (let row = 0; row < tall; row++) {
    const cuts = []; for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > row !== by > row) cuts.push(((bx - ax) * (row - ay)) / (by - ay) + ax); }
    cuts.sort((a, b) => a - b); for (let c = 0; c + 1 < cuts.length; c += 2) state.fill(1, row * wide + Math.max(0, Math.ceil(cuts[c] - 2)), row * wide + Math.min(wide - 1, Math.floor(cuts[c + 1] + 2)) + 1);
  }
}
const land = (x, y) => x >= 0 && y >= 0 && x < wide && y < tall && state[y * wide + x] === 1, AHEAD = [[1, 0], [0, 1], [-1, 0], [0, -1]];
let x = 0, y = Math.floor(tall / 2), way = 3; while (!land(x, y)) x++;
const from = [x, y], walk = [];
do {
  walk.push([(x - 1.5) * STEP, (y - 1.5) * STEP]);
  const left = [[x, y - 1], [x, y], [x - 1, y], [x - 1, y - 1]][way], right = [[x, y], [x - 1, y], [x - 1, y - 1], [x, y - 1]][way];
  if (land(...left)) way = (way + 3) % 4; else if (!land(...right)) way = (way + 1) % 4;
  x += AHEAD[way][0]; y += AHEAD[way][1];
} while ((x !== from[0] || y !== from[1]) && walk.length < 1e5);
const soft = walk.map((_, i) => { let a = 0, b = 0; for (let j = -5; j <= 5; j++) { const point = walk[(i + j + walk.length) % walk.length]; a += point[0]; b += point[1]; } return [a / 11, b / 11]; });
// Points that a straight line would pass within a tenth of a unit of are left out, but never for longer than 12 units.
const edge = []; let last = 0; edge.push(soft[0]);
for (let i = 2; i < soft.length; i++) { const [ax, ay] = soft[last], [bx, by] = soft[i], far = Math.hypot(bx - ax, by - ay) || 1; if (far > 12 || soft.slice(last + 1, i).some(([px, py]) => Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / far > 0.1)) { last = i - 1; edge.push(soft[last]); } }
await writeFile('app/arrive/edge.generated.json', `${JSON.stringify(edge.map(point => point.map(value => Math.round(value * 100) / 100)))}\n`);
console.info(`Edge of the state: ${edge.length} points`);
console.info(`Opening view: ${counties.length} counties`);
