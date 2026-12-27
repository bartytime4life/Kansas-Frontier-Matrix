import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import ts from 'typescript';
import { parseCsv } from '../scripts/prepare-county-history.mjs';
import { buildLightTable } from '../scripts/prepare-light-table.mjs';

const cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) return { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) };
  const modules = {}, exports = {};
  cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("(\.[^"]+)"\)/g)) {
    const file = new URL(name, new URL(path, 'file:///')).pathname.slice(1);
    modules[name] = await load(/\.json$/.test(file) ? file : `${file}.ts`);
  }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name));
  return exports;
}
const model = await load('app/light-table-model.ts'), json = async path => JSON.parse(await readFile(path, 'utf8'));
const records = await json('app/light-table/records.generated.json'), map = await json('app/arrive/kansas.generated.json');
const surface = await json(`public${records.surface}`), below = await json(`public${records.below}`);
const csv = async path => parseCsv(await readFile(path, 'utf8')), near = (a, b, by) => assert.ok(Math.abs(a - Number(b)) <= by, `${a} ${b}`);

test('every light is a released record, with its own place and value', async () => {
  const towns = new Map((await csv('public/data/kansas-places/v1/places.csv')).map(row => [row.gnis_id, row])), counts = (await csv('public/data/kansas-places/v1/place_population.csv')).filter(row => row.year === '2020');
  const people = new Map(counts.map(row => [row.place_id, Number(row.population)]));
  assert.equal(surface.towns.length + surface.uncounted, counts.length);
  for (const [lon, lat, count, name, gnis] of surface.towns) { const row = towns.get(gnis); assert.equal(row.name, name); assert.equal(people.get(row.place_id), count, name); near(lon, row.longitude, 6e-5); near(lat, row.latitude, 6e-5); }

  const wells = new Map((await csv('data/kansas-groundwater-levels-v1/wells.csv')).map(row => [row.site_id, row])), winter = (await csv('data/kansas-groundwater-levels-v1/winter_levels.csv')).filter(row => row.winter === '2015');
  assert.equal(below.winter, 2015); assert.equal(below.wells.length, winter.length); assert.equal(winter.length, 1436);
  const depth = new Map(winter.map(row => [row.site_id, row.depth_ft]));
  for (const [lon, lat, feet, site] of below.wells) { near(feet, depth.get(site), 0.051); near(lon, wells.get(site).longitude, 6e-5); near(lat, wells.get(site).latitude, 6e-5); }

  const quakes = new Map((await csv('data/kansas-county-earthquakes-v1/county_earthquakes.csv')).map(row => [row.event_id, row]));
  assert.equal(below.quakes.length, quakes.size); assert.equal(quakes.size, 4602);
  for (const [lon, lat, km, magnitude, date, id] of below.quakes) { const row = quakes.get(id); near(km, row.depth_km, 0.0051); assert.equal(magnitude, Number(row.magnitude)); assert.equal(date, row.date_utc); near(lon, row.longitude, 6e-5); near(lat, row.latitude, 6e-5); }
  assert.equal(below.quakes.filter(row => row[2] === 5).length, 614);
});

test('the packed files are what the script makes, and are named by their contents', async () => {
  const built = await buildLightTable();
  assert.deepEqual(surface, JSON.parse(JSON.stringify(built.surface))); assert.deepEqual(below, JSON.parse(JSON.stringify(built.below)));
  for (const href of [records.surface, records.below]) assert.equal(createHash('sha256').update(await readFile(`public${href}`)).digest('hex').slice(0, 16), /-([0-9a-f]{16})\.json$/.exec(href)[1]);
  assert.deepEqual([records.towns, records.wells, records.quakes], [surface.towns.length, below.wells.length, below.quakes.length]);
  assert.deepEqual(records.years, below.years);
});

test('each layer is drawn at the scale the page states', async () => {
  const km = model.kmPerUnit(map);
  // The land: 62 units from the lowest to the highest ground.
  const ground = await json((await json('app/journey/ground.generated.json')).href.replace(/^/, 'public')), bytes = Buffer.from(ground.feet, 'base64'), feet = Array.from({ length: bytes.length / 2 }, (_, i) => bytes.readUInt16LE(i * 2));
  const span = feet.reduce((a, b) => Math.max(a, b)) - feet.reduce((a, b) => Math.min(a, b));
  assert.match(await readFile('app/kansas-model-3d.ts', 'utf8'), /RELIEF = 62;/);
  near((62 * km) / (span * 0.0003048), model.STRETCH.land, 1);
  near((model.threadLength(map, 100) * km) / (100 * 0.0003048), model.STRETCH.water, 1e-6); near((model.quakeDepth(map, 5) * km) / 5, model.STRETCH.deep, 1e-6);
  assert.equal(model.threadLength(map, -0.35), 0, 'water above the ground has no thread');
  assert.match(model.layerWords('water', records), /15 times more than the land/); assert.match(model.layerWords('deep', records), /6 times deeper/); assert.match(model.layerWords('land', records), /40 times/);
});

test('the layers come apart from the top down, stay in order and close completely', () => {
  for (const id of model.LAYER_IDS) { assert.equal(model.heightOf(id, 0), 0); assert.equal(model.lifted(id, 1), 1); }
  for (let open = 0.05; open <= 1; open += 0.05) for (let i = 1; i < 4; i++) assert.ok(model.heightOf(model.LAYER_IDS[i - 1], open) >= model.heightOf(model.LAYER_IDS[i], open));
  assert.ok(model.lifted('people', 0.1) > 0 && model.lifted('deep', 0.1) === 0);
  // Fully open, no thread or common earthquake depth reaches the next layer or the table.
  const longest = Math.max(...below.wells.map(row => model.threadLength(map, row[2])));
  assert.ok(model.heightOf('water', 1) - longest > model.heightOf('deep', 1));
  assert.ok(below.quakes.filter(row => model.quakeDepth(map, row[2]) > model.heightOf('deep', 1) + 34).length <= 2);
});

test('the plumb line reports the nearest records with distances, and says when there are none', () => {
  const at = (lon, lat, chosen) => model.findings({ surface, below, feet: 2843, lon, lat, chosen });
  for (const [lon, lat] of [[-100.87, 37.97], [-97.5, 37.2], [-95.2, 39.8]]) {
    const all = at(lon, lat); assert.deepEqual(all.map(item => item.layer), [...model.LAYER_IDS]);
    for (const [layer, rows] of [['people', surface.towns], ['water', below.wells], ['deep', below.quakes]]) {
      const item = all.find(row => row.layer === layer), least = Math.min(...rows.map(row => model.milesBetween(lon, lat, row[0], row[1])));
      if (item.index === null) assert.ok(least > model.MILES); else near(model.milesBetween(lon, lat, rows[item.index][0], rows[item.index][1]), least, 1e-9);
    }
  }
  const garden = at(-100.87, 37.97); assert.equal(garden[0].big, 'Garden City'); assert.equal(garden[1].big, '2,840 feet');
  assert.equal(garden[3].big, 'Dark here'); assert.match(garden[3].small, /No earthquake recorded within 25 miles, 1973 to 2025/);
  const assigned = below.quakes.findIndex(row => row[2] === 5), quake = below.quakes[assigned], touched = at(quake[0], quake[1], { layer: 'deep', index: assigned })[3];
  assert.equal(touched.index, assigned); assert.match(touched.note, /assigned, not measured/); assert.equal(touched.link.href, `https://earthquake.usgs.gov/earthquakes/eventpage/${quake[5]}`);
  const wet = below.wells.findIndex(row => row[2] < 0); assert.equal(at(below.wells[wet][0], below.wells[wet][1], { layer: 'water', index: wet })[2].big, 'Water at the surface');
  near(model.milesBetween(-97.3375, 37.6872, -94.6275, 39.1141), 177, 3);
});

test('the first picture is light, and the 3D code, wells and earthquakes come after it', async () => {
  for (const shape of ['wide', 'tall']) { const { size } = await stat(`public/light-table/closed-${shape}.webp`); assert.ok(size > 4000 && size < 60_000, `${shape} ${size}`); }
  assert.doesNotMatch(await readFile('app/light-table/light-table.tsx', 'utf8'), /^import (?!type)[^;]*from "(?:three|\.\/scene)"/m);
});
