import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import ts from 'typescript';
import { parseCsv } from '../scripts/prepare-county-history.mjs';
import { readStateWells } from '../scripts/prepare-kansas-groundwater.mjs';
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
const model = await load('app/light-table-model.ts'), land = await load('app/light-table-ground.ts'), time = await load('app/light-table-years.ts'), json = async path => JSON.parse(await readFile(path, 'utf8'));
const records = await json('app/light-table/records.generated.json'), map = await json('app/arrive/kansas.generated.json');
const surface = await json(`public${records.hrefs.surface}`), below = await json(`public${records.hrefs.below}`);
const people = await json(`public${records.hrefs.people}`), wells = await json(`public${records.hrefs.wells}`), rivers = await json(`public${records.hrefs.rivers}`), ground = await json('app/light-table/ground.generated.json');
const grid = async ({ href, step, width, height }, x = 0, y = 0) => ({ x, y, step, width, height, feet: land.unpackHeights(await readFile(`public${href}`), width, height) });
const csv = async path => parseCsv(await readFile(path, 'utf8')), near = (a, b, by) => assert.ok(Math.abs(a - Number(b)) <= by, `${a} ${b}`);

test('every light is a released record, with its own place and value', async () => {
  const towns = new Map((await csv('public/data/kansas-places/v1/places.csv')).map(row => [row.gnis_id, row])), counts = (await csv('public/data/kansas-places/v1/place_population.csv')).filter(row => row.year === '2020');
  const people = new Map(counts.map(row => [row.place_id, Number(row.population)]));
  assert.equal(surface.towns.length + surface.uncounted, counts.length);
  for (const [lon, lat, count, name, gnis] of surface.towns) { const row = towns.get(gnis); assert.equal(row.name, name); assert.equal(people.get(row.place_id), count, name); near(lon, row.longitude, 6e-5); near(lat, row.latitude, 6e-5); }

  const wells = new Map((await csv('data/kansas-groundwater-levels-v1/wells.csv')).map(row => [row.site_id, row])), winter = (await readStateWells()).levels.filter(row => row.winter === '2026');
  assert.equal(below.winter, 2026); assert.equal(below.wells.length, winter.length); assert.equal(winter.length, 1568);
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
  for (const href of Object.values(records.hrefs)) assert.equal(createHash('sha256').update(await readFile(`public${href}`)).digest('hex').slice(0, 16), /-([0-9a-f]{16})\.json$/.exec(href)[1]);
  assert.deepEqual([records.towns, records.wells, records.quakes], [surface.towns.length, below.wells.length, below.quakes.length]);
  assert.deepEqual(records.years, below.years);
});

test('each layer is drawn at the scale the page states', async () => {
  const km = model.kmPerUnit(map);
  near((land.unitsPerFoot(km) * 1000 * km) / 0.3048, model.STRETCH.land, 1e-6);
  near((model.threadLength(map, 100) * km) / (100 * 0.0003048), model.STRETCH.water, 1e-6); near((model.quakeDepth(map, 5) * km) / 5, model.STRETCH.deep, 1e-6);
  assert.equal(model.threadLength(map, -0.35), 0, 'water above the ground has no thread');
  assert.match(model.layerWords('water', records), /1,330 times deeper than life/); assert.match(model.layerWords('deep', records), /8\.5 times deeper/); assert.match(model.layerWords('land', records), /56 times taller/);
  assert.match(model.layerWords('water', records, true), /600 times deeper/); assert.match(model.layerWords('deep', records, true), /about 6 times deeper/);
});

test('the ground lifts over the visitor and closes completely', () => {
  assert.equal(model.liftOf(0), 0); assert.equal(model.liftOf(1), model.LIFT);
  for (let open = 0.05; open <= 1; open += 0.05) assert.ok(model.liftOf(open) >= model.liftOf(open - 0.05));
  for (const id of model.LAYER_IDS) assert.equal(model.lifted(id, 1), 1);
  assert.ok(model.lifted('people', 0.1) > 0 && model.lifted('deep', 0.1) === 0);
});

test('the ground files hold real heights for the state and all 105 counties', async () => {
  assert.equal(Object.keys(ground.counties).length, 105);
  const small = await grid(ground.small), ids = land.countyIds(small, map), cx = map.counties.findIndex(item => item.name === 'Wallace County') + 1;
  // Mount Sunflower, the state's highest point, stands at 4,039 feet in Wallace County, and the lowest ground is about 679 feet.
  let high = 0, low = Infinity, where = 0; for (let i = 0; i < ids.length; i++) if (ids[i]) { if (small.feet[i] > high) { high = small.feet[i]; where = ids[i]; } low = Math.min(low, small.feet[i]); }
  near(high, 4039, 25); assert.equal(where, cx); near(low, 679, 40);
  for (const county of map.counties) {
    const [hash, x, y, width, height] = ground.counties[county.fips], href = `/data/light-table/ground/${county.fips}-${hash}.bin`;
    assert.equal(createHash('sha256').update(await readFile(`public${href}`)).digest('hex').slice(0, 16), hash);
    const own = await grid({ href, step: ground.countyStep, width, height }, x, y), found = land.countyHeights(own, land.ringsOf(county.path));
    assert.ok(found.low < found.high && (found.high - found.low) / found.lines <= 8.01, county.name);
    // The finer county file and the state file describe the same ground.
    near(land.feetAt(own, ...county.label), land.feetAt(small, ...county.label), 90);
  }
  // The page says the light comes from the southeast: a slope facing that way is bright and its far side is dark.
  const slope = fall => ({ x: 0, y: 0, step: 1, width: 3, height: 3, feet: Uint16Array.from({ length: 9 }, (_, i) => 1000 - fall * (i % 3 + Math.floor(i / 3)) * 100) });
  assert.ok(land.lightAt(slope(1), 1, 1, 0.01) > 0.8); assert.equal(land.lightAt(slope(-1), 1, 1, 0.01), 0);
  assert.throws(() => land.unpackHeights(new Uint8Array(3), 4, 4), /cut short/);
});

test('every year shows only what was counted, measured or recorded then', async () => {
  const census = await csv('public/data/kansas-places/v1/place_population.csv'), at1950 = people.years.indexOf(1950), values = new Set(census.filter(row => row.year === '1950').map(row => Number(row.population)));
  for (const [, , name, counts] of people.places) { assert.equal(counts.length, people.years.length); if (counts[at1950] !== null) assert.ok(values.has(counts[at1950]), name); }
  assert.ok(people.places.some(row => row[3][at1950] === null), 'a town with no figure stays empty');
  const levels = [...(await csv('data/kansas-groundwater-levels-v1/winter_levels.csv')).filter(row => Number(row.winter) <= 2015), ...(await readStateWells()).levels], depths = new Map(levels.map(row => [`${row.site_id} ${row.winter}`, Number(row.depth_ft)])); let seen = 0;
  for (const well of wells.wells) for (let winter = wells.first; winter <= wells.last; winter++) { const depth = time.depthIn(well, wells.first, winter), source = depths.get(`${well[2]} ${winter}`); if (depth === null) assert.equal(source, undefined, `${well[2]} ${winter}`); else { near(depth, source, 0.051); seen++; } }
  assert.equal(seen, levels.filter(row => row.winter >= wells.first && row.winter <= wells.last).length);
  for (const year of [1910, 1937, 1961, 1999, 2014, 2025]) near(time.yearAt(time.secondsAt(year)), year, 1e-9);
  for (let s = 1; s <= time.PLAY_SECONDS; s++) assert.ok(time.yearAt(s) >= time.yearAt(s - 1));
  const years = { towns: people, wells }, say = year => time.yearWords(year, years, below.quakes);
  assert.match(say(1935).words, /towns counted in the 1930 census$/); assert.match(say(2015).words, /^216 earthquakes of magnitude 2\.5 or more in 2015$/); assert.equal(say(2015).note, ''); assert.equal(say(2025).note, '', 'the wells go on to the last year played');
  assert.equal(below.quakes.filter(row => row[4].startsWith('2015-') && row[3] >= 2.5).length, 216);
  near(time.momentOf(['', '', '', '', '2016-07-01']), 2016.5, 0.01);
});

test('the play stops at every story the site tells since 1910, and nothing else slows it', async () => {
  const stories = [...(await readFile('app/kansas-stories.ts', 'utf8')).matchAll(/id: "([\w-]+)", when: "([^"]+)", title/g)].map(([, id, when]) => [id, Number(/\b(1[89]|20)\d\d\b/.exec(when)[0])]).filter(([, year]) => year >= time.FIRST_YEAR);
  assert.deepEqual([...time.STORY_YEARS], stories.map(story => story[1]).sort((a, b) => a - b));
  for (const year of time.STORY_YEARS) { const [from, to] = time.storySpan(year); near(to - from, time.STORY_SECONDS, 1e-9); for (let s = from + 0.01; s < to; s += 0.2) assert.equal(Math.floor(time.yearAt(s)), year); assert.ok(time.secondsAt(year + 0.7) < to && time.secondsAt(year + 0.7) > from, 'a year chosen by hand lands in its story'); }
  for (let plain = 0; plain <= 34; plain += 0.5) near(time.plainAt(time.playedAt(plain)), plain, 1e-9);
  assert.equal(time.yearAt(time.PLAY_SECONDS), time.LAST_YEAR + 0.99); assert.ok(time.PLAY_SECONDS < 60);
});

test('a sent link opens the same view, and a broken one opens the usual page', async () => {
  const { readView, viewAddress, USUAL } = await load('app/light-table-address.ts'), slugs = new Set(map.counties.map(item => item.slug)), view = { open: 0, layer: null, place: null, year: null, angle: USUAL };
  assert.equal(viewAddress(view), ''); assert.equal(readView('', slugs), null);
  for (const change of [{ open: 1, layer: 'water' }, { place: { county: 'riley' }, angle: { yaw: 35, tilt: 12, near: 0.8 } }, { open: 0.6, place: { lon: -100.87, lat: 37.97 } }, { year: 1951 }, { angle: { yaw: -170, tilt: 0, near: 1 } }]) { const sent = { ...view, ...change }; assert.deepEqual(readView(viewAddress(sent), slugs), sent); }
  assert.deepEqual(readView(viewAddress({ ...view, angle: { ...USUAL, yaw: 730 } }), slugs).angle.yaw, 10, 'whole turns are left out');
  for (const broken of ['?year=1850', '?year=', '?county=nowhere', '?at=1', '?at=,', '?layer=gold', '?open=', '?open=x', '?view=1,2', '?utm_source=mail']) assert.equal(readView(broken, slugs), null, broken);
  assert.equal(readView('?open=9', slugs).open, 1); assert.deepEqual(readView('?view=999,-999,0', slugs).angle, { yaw: 180, tilt: -70, near: 0.25 });
});

test('the rivers are the saved USGS lines', async () => {
  for (const line of (await readFile('data/lab-sources/light-table-paths/sha256sums.txt', 'utf8')).trim().split('\n')) { const [hash, name] = line.split(/\s+/); assert.equal(createHash('sha256').update(await readFile(`data/lab-sources/light-table-paths/${name}`)).digest('hex'), hash, name); }
  assert.ok(rivers.rivers.length >= 30); for (const name of ['Arkansas River', 'Kansas River', 'Missouri River']) assert.ok(rivers.rivers.some(item => item.name === name), name);
  for (const { lines } of rivers.rivers) for (const line of lines) for (const [lon, lat] of line) assert.ok(lon > -102.2 && lon < -94.4 && lat > 36.9 && lat < 40.1);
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
  for (const shape of ['wide', 'tall']) { const { size } = await stat(`public/light-table/closed-${shape}.webp`); assert.ok(size > 4000 && size < 80_000, `${shape} ${size}`); }
  assert.doesNotMatch(await readFile('app/light-table/light-table.tsx', 'utf8'), /^import (?!type)[^;]*from "(?:three|\.\/scene)"/m);
});

test('towns are one light for every hundred people, lying inside Kansas', async () => {
  const city = await load('app/city-lights.ts'), homes = surface.towns.map(([lon, lat, count]) => { const [x, y] = model.drawn(map, lon, lat); return { x, y, people: count }; });
  const width = 1001, height = 523, ids = land.countyIds({ x: 0, y: 0, step: 1, width, height }, map), inside = (x, y) => x >= 0 && y >= 0 && x < width - 1 && y < height - 1 && ids[Math.round(y) * width + Math.round(x)] > 0;
  const lights = city.spreadLights(homes, inside), counted = homes.map(() => 0); for (const light of lights) counted[light.town]++;
  homes.forEach(({ people: count }, i) => assert.equal(counted[i], Math.max(1, Math.round(count / 100)), surface.towns[i][3]));
  assert.ok(lights.every(({ order, x, y }) => !order || inside(x, y)), 'no light falls outside the state');
  assert.ok(lights.every(({ town, x, y }) => Math.hypot(x - homes[town].x, y - homes[town].y) <= city.cityReach(homes[town].people + 100) * 1.15), 'no light falls far from its town');
  assert.deepEqual(city.spreadLights(homes.slice(0, 9), inside), lights.filter(light => light.town < 9), 'the same town always gives the same lights');
  // Four times the people cover four times the ground.
  assert.ok(Math.abs(city.cityReach(40_000) / city.cityReach(10_000) - 2) < 1e-9); assert.equal(city.lightsFor(0), 0);
  for (const path of ['app/arrive/scene.ts', 'app/light-table/scene.ts', 'app/light-table/years-3d.ts', 'app/county-rise-3d.ts']) assert.doesNotMatch(await readFile(path, 'utf8'), /beam/i, `${path} draws nothing shooting up from a town`);
});
