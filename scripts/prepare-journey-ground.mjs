// Builds public/data/terrain/kansas-journey-ground-<hash>.json, the ground under /journey: USGS 3DEP elevation read
// from this site's own tile route (/api/3dep-dem-tile, zoom 8) and resampled onto the statewide county drawing's
// coordinates, so the ground and the county lines share one frame. Also writes app/journey/ground.generated.json with
// the file's name and each county's mean elevation.
// Network: 24 tiles from one origin. Run: node scripts/prepare-journey-ground.mjs [origin]
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HISTORY_SOURCE, readHistoryInputs } from './prepare-county-history.mjs';
import { projector } from './prepare-kansas-county-map.mjs';

const ZOOM = 8, TILE = 256, STEP = 3.125, FEET = 3.280839895;
export const GROUND_DIR = 'public/data/terrain';

/** The tile route writes 8-bit RGBA with filter 0 on every row; anything else is refused rather than misread. */
export function terrariumPixels(png) {
  const data = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') data.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(data)), stride = 1 + TILE * 4;
  if (raw.length !== stride * TILE) throw new Error('JOURNEY_GROUND_TILE_SIZE');
  const meters = new Float64Array(TILE * TILE);
  for (let row = 0; row < TILE; row++) {
    if (raw[row * stride] !== 0) throw new Error('JOURNEY_GROUND_TILE_FILTER');
    for (let column = 0; column < TILE; column++) {
      const p = row * stride + 1 + column * 4;
      meters[row * TILE + column] = raw[p] * 256 + raw[p + 1] + raw[p + 2] / 256 - 32768;
    }
  }
  return meters;
}

export const inRings = (x, y, rings) => {
  let inside = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
export const pathRings = path => path.split('M').filter(Boolean).map(part => part.replace(/Z$/, '').split('L').map(pair => pair.trim().split(/\s+/).map(Number)));

async function build(origin) {
  const map = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8'));
  const { versions, boundaries } = await readHistoryInputs(), shapes = new Map(boundaries.features.map(feature => [feature.properties.version_id, feature.geometry]));
  const current = versions.filter(row => row.end_date === HISTORY_SOURCE.boundaries.through && row.fips);
  if (current.length !== map.counties.length) throw new Error(`JOURNEY_GROUND_COUNTY_COUNT ${current.length}`);
  const { project } = projector(current.map(row => shapes.get(row.version_id)));
  // The projection is a straight scale in each direction, so two points give its inverse.
  const [x0, y0] = project([-102, 37]), [x1, y1] = project([-95, 40]);
  const lon = x => -102 + ((x - x0) / (x1 - x0)) * 7, lat = y => 37 + ((y - y0) / (y1 - y0)) * 3;
  const tiles = new Map(), n = 2 ** ZOOM;
  const tile = async (tx, ty) => {
    const key = `${tx}/${ty}`;
    if (!tiles.has(key)) {
      const response = await fetch(`${origin}/api/3dep-dem-tile?v=2&z=${ZOOM}&x=${tx}&y=${ty}`);
      if (!response.ok) throw new Error(`JOURNEY_GROUND_TILE ${key} ${response.status}`);
      tiles.set(key, terrariumPixels(Buffer.from(await response.arrayBuffer())));
    }
    return tiles.get(key);
  };
  const width = Math.round(map.width / STEP) + 1, height = Math.round(map.height / STEP) + 1;
  const feet = new Uint16Array(width * height);
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
    const phi = (lat(row * STEP) * Math.PI) / 180;
    const px = ((lon(column * STEP) + 180) / 360) * n * TILE, py = ((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * n * TILE;
    // Mean of the 5 × 5 pixels around the point (about 2.4 km), close to the grid's own spacing.
    let sum = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const gx = Math.floor(px) + dx, gy = Math.floor(py) + dy, cells = await tile(Math.floor(gx / TILE), Math.floor(gy / TILE));
      sum += cells[(gy % TILE) * TILE + (gx % TILE)];
    }
    feet[row * width + column] = Math.round((sum / 25) * FEET);
  }
  const counties = {};
  for (const county of map.counties) {
    const rings = pathRings(county.path);
    let sum = 0, count = 0;
    for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) if (inRings(column * STEP, row * STEP, rings)) { sum += feet[row * width + column]; count++; }
    if (count < 10) throw new Error(`JOURNEY_GROUND_COUNTY ${county.fips}`);
    counties[county.fips] = Math.round(sum / count / 10) * 10;
  }
  return { grid: { format: 'kfm-journey-ground-v1', source: 'USGS 3D Elevation Program', unit: 'feet', step: STEP, width, height, feet: Buffer.from(feet.buffer).toString('base64') }, counties, tiles: tiles.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { grid, counties, tiles } = await build(process.argv[2] ?? 'https://kansasfrontiermatrix.com');
  const text = JSON.stringify(grid), hash = createHash('sha256').update(text).digest('hex').slice(0, 16), name = `kansas-journey-ground-${hash}.json`;
  await mkdir(GROUND_DIR, { recursive: true });
  for (const old of await readdir(GROUND_DIR)) if (/^kansas-journey-ground-[a-f0-9]{16}\.json$/.test(old)) await rm(`${GROUND_DIR}/${old}`);
  await writeFile(`${GROUND_DIR}/${name}`, text);
  await writeFile('app/journey/ground.generated.json', `${JSON.stringify({ href: `/data/terrain/${name}`, source: 'USGS 3D Elevation Program', zoom: ZOOM, counties })}\n`);
  console.info(`Journey ground: ${tiles} tiles, ${grid.width} × ${grid.height}, ${name}`);
}
