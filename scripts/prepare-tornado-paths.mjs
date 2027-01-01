// Packs every recorded Kansas tornado for the model's "Tornadoes": each year's paths in the model's own drawing, and how
// many touched each county. It reads the Storm Prediction Center snapshot the Tornado Season lab already uses
// (public/labs-data/tornado-tracks-*.json). A tornado with no reported end stays a point: no end is made up.
// No network. Run after that file changes: node scripts/prepare-tornado-paths.mjs
import { readdir, readFile, writeFile } from 'node:fs/promises';

const file = (await readdir('public/labs-data')).find(name => /^tornado-tracks-[0-9a-f]+\.json$/.test(name));
const bundle = JSON.parse(await readFile(`public/labs-data/${file}`, 'utf8')), map = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8'));
const drawn = (lon, lat) => [map.at.x + (lon - map.at.lon) * map.at.perLon, map.at.y + (map.at.lat - lat) * map.at.perLat];
const counties = map.counties.map(({ fips, path }) => ({ fips, rings: path.split('M').filter(Boolean).map(ring => ring.replace(/Z/g, '').split('L').map(pair => pair.trim().split(/[ ,]+/).map(Number))) }));
const inside = (ring, x, y) => { let within = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within; } return within; };
const countyAt = (x, y) => counties.find(county => county.rings.some(ring => inside(ring, x, y)))?.fips ?? null;

const [first, last] = [Number(bundle.observed.from), Number(bundle.observed.to)], years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
const paths = Object.fromEntries(years.map(year => [year, []])), touched = Object.fromEntries(map.counties.map(({ fips }) => [fips, years.map(() => 0)]));
let points = 0, outside = 0;
for (const record of bundle.data.records) {
  const ends = record.geometry?.coordinates ?? [[record.longitude, record.latitude]], [x1, y1] = drawn(...ends[0]), [x2, y2] = drawn(...ends.at(-1)), i = record.year - first;
  if (!Number.isFinite(x1) || !Number.isFinite(y1) || !paths[record.year]) throw new Error(`A tornado has no place or year: ${record.id}`);
  if (ends.length === 1) points++;
  // Where it went, a step at a time: about every third of a mile.
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.3)), own = new Set();
  for (let step = 0; step <= steps; step++) { const fips = countyAt(x1 + ((x2 - x1) * step) / steps, y1 + ((y2 - y1) * step) / steps); if (fips) own.add(fips); }
  if (!own.size) outside++;
  for (const fips of own) touched[fips][i]++;
  const round = value => Math.round(value * 10), [, month, day] = record.date.split('-').map(Number);
  // West to east and north to south in tenths of the drawing's units, the rating (-1 when it isn't known), the day, and deaths.
  paths[record.year].push([round(x1), round(y1), round(x2), round(y2), Number.isInteger(record.magnitude) && record.magnitude >= 0 && record.magnitude <= 5 ? record.magnitude : -1, month * 100 + day, record.fatalities ?? 0]);
}
for (const list of Object.values(paths)) list.sort((a, b) => a[5] - b[5] || a[0] - b[0]);
const source = bundle.sources[0];
await writeFile('app/arrive/tornado-paths.generated.json', `${JSON.stringify({ from: file, built: bundle.built_at, source: { name: source.name, href: source.url }, years: [first, last], counties: touched, paths })}\n`);
console.log({ read: bundle.data.records.length, withoutAnEnd: points, touchingNoCounty: outside, years: [first, last] });
