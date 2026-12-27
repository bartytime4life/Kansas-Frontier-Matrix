// Makes data/lab-sources/light-table-paths: the named rivers and historic trails drawn on /light-table, as one small fixed copy.
// Rivers are USGS 3DHP flowlines and trails are National Park Service alignments, both read through the site's own
// published endpoints (/api/hydrology/flowlines and /api/live-context), which name their source and leave out private
// fields. Nothing is drawn by hand: lines are only joined end to end, cut at the state line and thinned by at most 330 m.
// Run to refresh the copy, then run prepare-light-table.mjs:
//   node scripts/fetch-light-table-paths.mjs [address] [folder of saved answers]
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const origin = process.argv[2] ?? 'https://kansasfrontiermatrix.com', saved = process.argv[3], OUT = 'data/lab-sources/light-table-paths';
const map = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8')), at = map.at;
const drawn = ([lon, lat]) => [at.x + (lon - at.lon) * at.perLon, at.y + (at.lat - lat) * at.perLat];
/** A river that only touches the state line, such as the Platte of Missouri, is left out: under 12 units (8 km) here.
 * Rivers of this stream order and up that carry a river's name. Creeks and unnamed channels are left out. */
const MIN_ORDER = 6, isRiver = name => /\bRiver$/.test(name ?? '');

async function read(path, file) {
  if (saved && existsSync(`${saved}/${file}`)) return JSON.parse(await readFile(`${saved}/${file}`, 'utf8'));
  for (let turn = 0; ; turn++) {
    const response = await fetch(`${origin}${path}`);
    if (response.ok) return response.json();
    if (turn === 3) throw new Error(`${response.status} ${path}`);
    await new Promise(done => setTimeout(done, 1500 * (turn + 1)));
  }
}
const rings = map.counties.flatMap(county => county.path.split('M').filter(Boolean).map(part => [...part.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(pair => [Number(pair[1]), Number(pair[2])])));
const boxes = rings.map(ring => [Math.min(...ring.map(p => p[0])), Math.min(...ring.map(p => p[1])), Math.max(...ring.map(p => p[0])), Math.max(...ring.map(p => p[1]))]);
function inside(x, y) {
  return rings.some((ring, r) => {
    const box = boxes[r]; if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return false;
    let odd = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd; }
    return odd;
  });
}
/** The Missouri River is the state line itself, so a point up to 2 units (1.3 km) outside still counts. */
const near = point => { const [x, y] = drawn(point); return [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dy]) => inside(x + dx, y + dy)); };
const cut = line => { const parts = []; let part = []; for (const point of line) { if (near(point)) part.push(point); else { if (part.length > 1) parts.push(part); part = []; } } if (part.length > 1) parts.push(part); return parts; };
/** Douglas-Peucker in drawing units: no dropped point was farther than this from the line that is kept. */
function thin(line, far = 0.5) {
  const flat = line.map(drawn), keep = new Set([0, line.length - 1]), todo = [[0, line.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), [ax, ay] = flat[a], [bx, by] = flat[b], length = Math.hypot(bx - ax, by - ay); let worst = far, index = -1;
    for (let i = a + 1; i < b; i++) { const off = length ? Math.abs((bx - ax) * (flat[i][1] - ay) - (by - ay) * (flat[i][0] - ax)) / length : Math.hypot(flat[i][0] - ax, flat[i][1] - ay); if (off > worst) { worst = off; index = i; } }
    if (index > 0) { keep.add(index); todo.push([a, index], [index, b]); }
  }
  return line.filter((_, i) => keep.has(i)).map(([lon, lat]) => [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4]);
}
/** Joins lines that share an end. */
function join(lines) {
  const key = point => `${point[0].toFixed(4)},${point[1].toFixed(4)}`, left = new Set(lines), starts = new Map(), ends = new Map(), out = [];
  for (const line of lines) { for (const [index, end] of [[starts, line[0]], [ends, line.at(-1)]]) { const list = index.get(key(end)) ?? []; list.push(line); index.set(key(end), list); } }
  for (const line of lines) {
    if (!left.delete(line)) continue;
    let whole = [...line];
    for (let next; (next = starts.get(key(whole.at(-1)))?.find(item => left.has(item)));) { left.delete(next); whole = whole.concat(next.slice(1)); }
    for (let next; (next = ends.get(key(whole[0]))?.find(item => left.has(item)));) { left.delete(next); whole = next.concat(whole.slice(1)); }
    out.push(whole);
  }
  return out;
}

const reaches = new Map(), dates = [], cells = [];
for (let i = 0; i < 16; i++) for (let j = 0; j < 7; j++) cells.push([-102.25 + i * 0.5, 36.75 + j * 0.5]);
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let cell; (cell = cells.shift());) {
    const answer = await read(`/api/hydrology/flowlines?cell=${cell}&detail=regional`, `${cell[0]}_${cell[1]}.json`);
    dates.push(answer.retrievedAt); for (const reach of answer.reaches) reaches.set(reach.id, reach);
  }
}));
const byName = new Map();
for (const reach of [...reaches.values()].sort((a, b) => b.sequence - a.sequence || a.id.localeCompare(b.id))) {
  if (!isRiver(reach.name)) continue;
  const item = byName.get(reach.name) ?? { name: reach.name, order: 0, lines: [] };
  item.order = Math.max(item.order, reach.streamOrder); item.lines.push(reach.coordinates); byName.set(reach.name, item);
}
const length = line => line.slice(1).reduce((sum, point, i) => { const [a, b] = drawn(line[i]), [c, d] = drawn(point); return sum + Math.hypot(c - a, d - b); }, 0);
const rivers = [...byName.values()].filter(item => item.order >= MIN_ORDER).map(item => ({ name: item.name, order: item.order, lines: join(item.lines).flatMap(cut).filter(line => length(line) > 1).map(line => thin(line)) }))
  .filter(item => item.lines.reduce((sum, line) => sum + length(line), 0) > 12).sort((a, b) => b.order - a.order || a.name.localeCompare(b.name));

const feed = await read('/api/live-context?feed=nps-historic-trails', 'trails.json'), trails = new Map();
if (feed.state !== 'ready' || feed.truncated) throw new Error('The trail feed is not complete.');
for (const { properties, geometry } of feed.data.features) {
  const item = trails.get(properties.name) ?? { name: properties.name, official: /designated by Congress$/.test(properties.designation), status: properties.designation, lines: [] };
  for (const line of geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates) item.lines.push(line);
  trails.set(properties.name, item);
}
const routes = [...trails.values()].map(item => ({ ...item, lines: join(item.lines).flatMap(cut).filter(line => length(line) > 1).map(line => thin(line)) })).filter(item => item.lines.length);

await mkdir(OUT, { recursive: true });
const write = async (name, value) => { const text = `${JSON.stringify(value)}\n`; await writeFile(`${OUT}/${name}`, text); console.info(name, text.length); return `${createHash('sha256').update(text).digest('hex')}  ${name}\n`; };
const sums = await write('rivers.json', { source: 'U.S. Geological Survey, 3D Hydrography Program flowlines', href: 'https://www.usgs.gov/3d-hydrography-program', retrieved: dates.sort().at(-1).slice(0, 10), minOrder: MIN_ORDER, rivers })
  + await write('trails.json', { source: 'National Park Service, National Trails Office', href: 'https://www.nps.gov/orgs/1453/index.htm', retrieved: feed.retrievedAt.slice(0, 10), scale: '1:100,000', trails: routes });
await writeFile(`${OUT}/sha256sums.txt`, sums);
console.info(rivers.map(item => `${item.name} ${item.order} ${item.lines.length}`).join('; ')); console.info(routes.map(item => `${item.name} ${item.official} ${item.lines.length}`).join('; '));
