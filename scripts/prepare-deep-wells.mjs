// Builds app/arrive/deep-wells.generated.json for the model's "Wells and mines": how many holes were drilled for oil and
// gas in each county, by year, and how many pits, quarries and outlines of old coal mines the state has on its maps there.
// It counts the Drill's own files in public/data/field-lab/deep, so the two always agree. A hole without a date is counted
// apart. The county is the one whose lines hold the place. No name of a mine, a lease or a company is in those files.
// No network. Run after those files change: node scripts/prepare-deep-wells.mjs
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const FIRST = 1900, folder = 'public/data/field-lab/deep', read = async name => { const raw = await readFile(`${folder}/${name}`); return JSON.parse(name.endsWith('.gz') ? gunzipSync(raw) : raw); };
const { edition } = await read('index.json'), last = Number(edition.slice(0, 4)) - 1, span = last - FIRST + 1;
const newest = new Map();
for (const { properties: { fips, end_date }, geometry } of JSON.parse(await readFile('public/data/county-history/v2/county_boundaries.geojson', 'utf8')).features) {
  if (!fips || newest.get(fips)?.end >= end_date) continue;
  const rings = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).flat(), all = rings.flat();
  newest.set(fips, { fips, end: end_date, rings, box: [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))] });
}
const today = Math.max(...[...newest.values()].map(({ end }) => Date.parse(end))), counties = [...newest.values()].filter(({ end }) => Date.parse(end) === today).sort((a, b) => a.fips < b.fips ? -1 : 1);
if (counties.length !== 105) throw new Error(`COUNTIES ${counties.length}`);
const inside = (rings, x, y) => { let odd = false; for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd; } return odd; };
let before = counties[0];
const countyAt = (x, y) => { const holds = ({ box, rings }) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3] && inside(rings, x, y); if (!holds(before)) { const found = counties.find(holds); if (!found) return null; before = found; } return before.fips; };

const by = Object.fromEntries(counties.map(({ fips }) => [fips, { holes: Array(span).fill(0), undated: 0, dug: 0, coal: 0 }])), left = { earlier: 0, thisYear: 0, outside: 0, holes: 0 };
for (const name of await readdir(`${folder}/holes`)) for (const [, lon, lat, year] of (await read(`holes/${name}`)).rows) {
  left.holes++; const fips = countyAt(lon / 1e4, lat / 1e4); if (!fips) { left.outside++; continue; }
  if (!year) by[fips].undated++; else if (year > last) left.thisYear++; else { if (year < FIRST) left.earlier++; by[fips].holes[Math.max(0, year - FIRST)]++; }
}
const mines = await read('mines.json.gz');
// A place marked as water is a pond in an old pit, not a pit of its own.
for (const [lon, lat, , under] of mines.marks) { const fips = countyAt(lon / 100, lat / 100); if (fips && under !== 3) by[fips].dug++; }
for (const [lon, lat] of mines.outlines) { const fips = countyAt(lon / 100, lat / 100); if (fips) by[fips].coal++; }
await writeFile('app/arrive/deep-wells.generated.json', `${JSON.stringify({ source: { title: 'Kansas Geological Survey oil and gas wells, quarries and mines; Kansas Department of Health and Environment coal mine outlines', copied: edition, ...left }, years: [FIRST, last], counties: by })}\n`);
console.log(left, Object.values(by).reduce((sum, row) => [sum[0] + row.holes.reduce((a, b) => a + b), sum[1] + row.undated, sum[2] + row.dug, sum[3] + row.coal], [0, 0, 0, 0]));
