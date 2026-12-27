// Builds the ground /light-table is made of: public/data/light-table/ground/*.bin and app/light-table/ground.generated.json.
//   state-<hash>.bin   the whole state, one height about every 330 meters
//   small-<hash>.bin   the same at every second point each way, for phones and for the first moment on any screen
//   <fips>-<hash>.bin  each county's own ground, one height about every 145 meters
// Heights are USGS 3DEP elevations read from this site's own tile route (/api/3dep-dem-tile, zoom 10), in feet, on the
// statewide county drawing's coordinates, so the ground and the county lines share one frame.
// Network: about 300 tiles from one origin. Run: node scripts/prepare-light-table-ground.mjs [origin] [folder of saved tiles]
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { inRings, pathRings, terrariumPixels } from './prepare-journey-ground.mjs';

const ZOOM = 10, TILE = 256, FEET = 3.280839895;
export const OUT = 'public/data/light-table/ground', STATE_WIDTH = 2048, COUNTY_STEP = 0.22;

/** Whole feet, each stored as its difference from the plane through its three neighbors: one byte, or 128 and two more. */
export function packHeights(feet, width) {
  const out = [];
  for (let i = 0; i < feet.length; i++) {
    const left = i % width ? feet[i - 1] : i >= width ? feet[i - width] : 0, up = i >= width ? feet[i - width] : left, corner = i % width && i >= width ? feet[i - width - 1] : up === left ? left : up;
    const by = feet[i] - (i % width && i >= width ? left + up - corner : left);
    if (by > -128 && by < 128) out.push(by & 255); else out.push(128, feet[i] & 255, feet[i] >> 8);
  }
  return Buffer.from(out);
}

export function countyBox(path) {
  const points = pathRings(path).flat(), low = axis => Math.min(...points.map(point => point[axis])), high = axis => Math.max(...points.map(point => point[axis]));
  return { x: low(0) - 1, y: low(1) - 1, width: Math.ceil((high(0) - low(0) + 2) / COUNTY_STEP) + 1, height: Math.ceil((high(1) - low(1) + 2) / COUNTY_STEP) + 1 };
}

async function build(origin, saved) {
  const map = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8')), { at } = map, n = 2 ** ZOOM * TILE;
  const across = x => ((at.lon + (x - at.x) / at.perLon + 180) / 360) * n - 0.5, down = y => ((1 - Math.asinh(Math.tan(((at.lat - (y - at.y) / at.perLat) * Math.PI) / 180)) / Math.PI) / 2) * n - 0.5;
  const tiles = new Map(), wanted = [];
  for (let x = Math.floor(across(-4) / TILE); x <= Math.floor(across(map.width + 4) / TILE); x++) for (let y = Math.floor(down(-4) / TILE); y <= Math.floor(down(map.height + 4) / TILE); y++) wanted.push([x, y]);
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let next = wanted.pop(); next; next = wanted.pop()) {
      const [x, y] = next, file = saved && `${saved}/${x}_${y}.png`;
      let png = file && existsSync(file) ? await readFile(file) : null;
      for (let turn = 0; !png; turn++) {
        const response = await fetch(`${origin}/api/3dep-dem-tile?v=2&z=${ZOOM}&x=${x}&y=${y}`);
        if (response.ok) png = Buffer.from(await response.arrayBuffer()); else if (turn === 3) throw new Error(`LIGHT_TABLE_TILE ${x}/${y} ${response.status}`); else await new Promise(done => setTimeout(done, 1500));
      }
      tiles.set(`${x}/${y}`, Float32Array.from(terrariumPixels(png)));
    }
  }));
  const pixel = (x, y) => tiles.get(`${Math.floor(x / TILE)}/${Math.floor(y / TILE)}`)[(y % TILE) * TILE + (x % TILE)];
  const height = (x, y) => { const px = across(x), py = down(y), i = Math.floor(px), j = Math.floor(py), a = px - i, b = py - j; return ((pixel(i, j) * (1 - a) + pixel(i + 1, j) * a) * (1 - b) + (pixel(i, j + 1) * (1 - a) + pixel(i + 1, j + 1) * a) * b) * FEET; };
  const grid = (x, y, step, width, rows, spread) => Uint16Array.from({ length: width * rows }, (_, i) => {
    const px = x + (i % width) * step, py = y + Math.floor(i / width) * step;
    // A wider step takes the mean of four points around it, so no ridge is caught or missed by chance.
    return Math.round(spread ? (height(px - spread, py - spread) + height(px + spread, py - spread) + height(px - spread, py + spread) + height(px + spread, py + spread)) / 4 : height(px, py));
  });
  const files = {}, out = { source: 'USGS 3D Elevation Program', zoom: ZOOM };
  const keep = (name, bytes) => { const file = `${name}-${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.bin`; files[file] = bytes; return `/data/light-table/ground/${file}`; };
  const step = map.width / (STATE_WIDTH - 1), rows = Math.floor(map.height / step) + 1, state = grid(0, 0, step, STATE_WIDTH, rows, step / 4);
  const half = Uint16Array.from({ length: (STATE_WIDTH / 2) * Math.ceil(rows / 2) }, (_, i) => state[Math.floor(i / (STATE_WIDTH / 2)) * 2 * STATE_WIDTH + (i % (STATE_WIDTH / 2)) * 2]);
  out.state = { href: keep('state', packHeights(state, STATE_WIDTH)), step, width: STATE_WIDTH, height: rows };
  out.small = { href: keep('small', packHeights(half, STATE_WIDTH / 2)), step: step * 2, width: STATE_WIDTH / 2, height: Math.ceil(rows / 2) };
  out.countyStep = COUNTY_STEP; out.counties = {};
  for (const county of map.counties) {
    const box = countyBox(county.path), feet = grid(box.x, box.y, COUNTY_STEP, box.width, box.height, 0), rings = pathRings(county.path), near = new Uint8Array(feet.length), EDGE = 3;
    for (let row = 0; row < box.height; row++) for (let i = 0; i < box.width; i++) if (inRings(box.x + i * COUNTY_STEP, box.y + row * COUNTY_STEP, rings)) for (let y = Math.max(0, row - EDGE); y <= Math.min(box.height - 1, row + EDGE); y++) near.fill(1, y * box.width + Math.max(0, i - EDGE), y * box.width + Math.min(box.width, i + EDGE + 1));
    // Ground well outside the county is never drawn, so it is left level, which packs to almost nothing.
    for (let i = 0; i < feet.length; i++) if (!near[i]) feet[i] = i % box.width ? feet[i - 1] : i ? feet[i - box.width] : feet[i];
    out.counties[county.fips] = [keep(county.fips, packHeights(feet, box.width)).slice(-20, -4), box.x, box.y, box.width, box.height];
  }
  return { files, out };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { files, out } = await build(process.argv[2] ?? 'https://kansasfrontiermatrix.com', process.argv[3]);
  await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
  for (const [name, bytes] of Object.entries(files)) await writeFile(`${OUT}/${name}`, bytes);
  await writeFile('app/light-table/ground.generated.json', `${JSON.stringify(out)}\n`);
  console.info(Object.keys(files).length, 'files', Object.values(files).reduce((sum, bytes) => sum + bytes.length, 0), 'bytes');
}
