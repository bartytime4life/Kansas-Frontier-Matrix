import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import ts from 'typescript';
import { chooseOpening, OPENING_PATH, opensHere } from '../server/opening-view.mjs';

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
const model = await load('app/arrive-model.ts');
const map = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8'));
const towns = JSON.parse(await readFile('app/kansas-place-search.generated.json', 'utf8'));
const at = iso => Date.parse(iso);

test('the light follows the real sun over Kansas', () => {
  // Published sunrise and sunset for Great Bend, December 27 2026: about 7:57 AM and 5:22 PM Central.
  assert.ok(Math.abs(model.sunFrom(at('2026-12-27T13:57:00Z')).altitude) < 1.5);
  assert.ok(Math.abs(model.sunFrom(at('2026-12-27T23:22:00Z')).altitude) < 1.5);
  const noon = model.sunFrom(at('2026-06-21T18:33:00Z'));
  assert.ok(noon.altitude > 74 && noon.altitude < 76, String(noon.altitude));
  assert.deepEqual(['2026-12-27T06:00Z', '2026-12-27T13:50Z', '2026-12-27T15:00Z', '2026-12-27T18:30Z', '2026-12-27T22:40Z', '2026-12-27T23:30Z'].map(iso => model.sceneAt(at(iso))), [...model.SCENES]);
  // The sky is kept below the land's own light at every hour, so white words can be read on it.
  for (let altitude = -90; altitude <= 90; altitude++) for (const part of ['top', 'middle', 'horizon', 'below']) assert.ok(model.skyAt(altitude)[part].every(value => value >= 0 && value < 0.34), `${part} ${altitude}`);
  for (let altitude = -90; altitude <= 90; altitude++) for (const part of ['top', 'middle', 'horizon', 'below', 'sun']) assert.ok(model.paletteAt(altitude)[part].every(value => value >= 0 && value <= 1));
});

test('town lights come on in the east before the west, and stay off by day', () => {
  const dusk = at('2026-12-27T23:15:00Z'), east = model.lightsOn(model.sunFrom(dusk, -94.63, 39.1).altitude), west = model.lightsOn(model.sunFrom(dusk, -101.7, 39.35).altitude);
  assert.ok(east > west, `${east} ${west}`);
  assert.equal(model.lightsOn(20), 0); assert.equal(model.lightsOn(-20), 1);
  assert.equal(model.starsOut(0), 0); assert.equal(model.starsOut(-20), 1);
});

test('every county is on the map and can be found by its own name', () => {
  assert.equal(map.counties.length, 105);
  for (const county of map.counties) assert.equal(model.findPlaces(county.name, map.counties, towns)[0].fips, county.fips, county.name);
  const first = words => model.findPlaces(words, map.counties, towns)[0];
  assert.deepEqual(first('garden city'), { fips: '20055', county: 'Finney County', town: 'Garden City' });
  assert.equal(first('wichita').county, 'Wichita County'); assert.equal(model.findPlaces('wichita', map.counties, towns)[1].town, 'Wichita');
  assert.deepEqual(first('saint marys'), first('St. Marys'));
  assert.deepEqual(model.findPlaces('zzz', map.counties, towns), []); assert.deepEqual(model.findPlaces('  ', map.counties, towns), []);
  // Places drawn from longitude and latitude land inside the county drawing.
  const [x, y] = model.drawn(map, -100.87, 37.97), finney = map.counties.find(county => county.fips === '20055').label;
  assert.ok(Math.hypot(x - finney[0], y - finney[1]) < 40);
});

const metar = (station, lon, lat, tempC, name = `${station} Rgnl, KS, US`) => ({ station, name, lon, lat, tempC, observedAt: '2026-12-27T18:00:00Z' });
test('only measured readings are shown', () => {
  const records = [metar('KAAA', -98.4, 38.5, 0, 'Great Bend Muni, KS, US'), metar('KBBB', -98.9, 38.8, 5), metar('KCCC', -101, 39, null), metar('KDDD', -95, 38, -10), metar('KEEE', -90, 38, 20)];
  assert.deepEqual(model.spreadReadings(records, 9).map(item => [item.station, item.place, item.degrees]), [['KAAA', 'Great Bend', 32], ['KDDD', 'KDDD', 14]], 'no crowded, empty or out-of-state station');
  assert.equal(model.readingNear(records, -98.5, 38.5).station, 'KAAA'); assert.equal(model.readingNear(records, -101, 39), null, 'nothing near is said as nothing');
  const now = at('2026-12-27T18:00:00Z'), gauge = (value, observedAt, unit = 'ft^3/s', lon = -98) => ({ geometry: { coordinates: [lon, 38] }, properties: { value, observedAt, unit, monitoringLocationId: 'USGS-1' } });
  assert.deepEqual(model.gaugesNow([gauge(40, '2026-12-27T17:00:00Z'), gauge(40, '2026-12-20T17:00:00Z'), gauge(null, '2026-12-27T17:00:00Z'), gauge(4, '2026-12-27T17:00:00Z', 'ft'), gauge(4, '2026-12-27T17:00:00Z', 'ft^3/s', -80), { geometry: null, properties: null }], now).map(item => item.flow), [40]);
  assert.ok(model.gaugeLight(1000) > model.gaugeLight(10));
});

test('what a visitor chose is read back safely', () => {
  assert.deepEqual(model.parseRemembered('{"map":true,"county":"20055"}'), { map: true, county: '20055' });
  for (const raw of [null, '', 'no', '[]', '{"map":"yes","county":"<b>"}', 'null']) assert.deepEqual(model.parseRemembered(raw), {});
});

test('names on the land belong to real towns, and the county page is told who comes from here', async () => {
  const page = await readFile('app/arrive/model.tsx', 'utf8'), known = JSON.parse(page.match(/const KNOWN = (\[[^\]]+\])/)[1]);
  for (const name of known) assert.ok(towns.some(town => town[0] === name && town[5] > 4000), name);
  assert.equal(model.FROM_OPENING, 'kfm-from-opening'); assert.match(page, /sessionStorage\.setItem\(FROM_OPENING, picked\)/);
  const scene = await readFile('app/arrive/scene.ts', 'utf8'); assert.doesNotMatch(scene, /treat|tribe|reservation/i);
});

test('the bare address is the model, and every address that asks the older map for something still gets that map', () => {
  const direct = { 'sec-fetch-dest': 'document', 'sec-fetch-site': 'none' }, ask = (url, headers = direct, method = 'GET') => opensHere({ url, headers, method });
  assert.equal(ask('/'), true); assert.equal(ask('/', { ...direct, 'sec-fetch-site': 'cross-site' }), true);
  assert.equal(ask('/', { ...direct, 'sec-fetch-site': 'same-origin' }), true); assert.equal(ask('/', {}), true, 'crawlers and old browsers too'); assert.equal(ask('/', {}, 'HEAD'), true);
  for (const url of ['/?', '/?l=relief&c=-98,38', '/?topic=all', '/?map=expert', '/?mapui=open&maptab=places', '/journey', '//']) assert.equal(ask(url), false, url);
  assert.equal(ask('/', { ...direct, rsc: '1' }), false); assert.equal(ask('/', direct, 'POST'), false);
  const request = { url: '/', headers: direct, method: 'GET' }, sent = [];
  const response = { appendHeader: (...pair) => sent.push(pair), writeHead: (...args) => sent.push(args) };
  chooseOpening(request, response); assert.equal(request.url, OPENING_PATH);
  response.writeHead(200, { vary: 'Accept' }); assert.deepEqual(sent, [[200, { vary: 'Accept, RSC' }]]);
});

test('a finished picture for every light, each small enough to come first', async () => {
  for (const scene of model.SCENES) for (const shape of ['wide', 'tall']) { const { size } = await stat(`public/arrive/${scene}-${shape}.webp`); assert.ok(size > 1000 && size < 60_000, `${scene}-${shape} ${size}`); const first = (await stat(`public/arrive/${scene}-${shape}.avif`)).size; assert.ok(first > 1000 && first <= (shape === 'wide' ? 24_000 : 12_500), `${scene}-${shape} ${first}`); }
  const page = await readFile('app/arrive/model.tsx', 'utf8'), static3d = /^import (?!type)[^;]*from "(?:three|\.\/scene)"/m;
  assert.doesNotMatch(page, static3d, '3D code is loaded after the first picture');
});

test('the finished picture and the 3D land fill the same box, so nothing jumps', async () => {
  const { COUNTY_STRETCH, FRAMES, OPENING_STRETCH, seenFrom } = await load('app/arrive/frame.ts'), ground = await load('app/light-table-ground.ts'), edge = JSON.parse(await readFile('app/arrive/edge.generated.json', 'utf8'));
  assert.equal(COUNTY_STRETCH, ground.LAND_STRETCH, 'the county pages\' own height');
  assert.ok(OPENING_STRETCH < COUNTY_STRETCH); assert.ok(edge.length > 200);
  const xs = edge.map(point => point[0]), ys = edge.map(point => point[1]);
  assert.ok(Math.min(...xs) >= -1 && Math.max(...xs) <= map.width + 1 && Math.min(...ys) >= -1 && Math.max(...ys) <= map.height + 1, 'the edge is the state drawn on the same map');
  // The box on the page has the shape the camera sees. Heights at the edge move it a little, so this flat land comes close.
  for (const { at, thick, ratio } of Object.values(FRAMES)) { const flat = seenFrom(at, edge.flatMap(([x, y]) => [[x - map.width / 2, map.height / 2 - y, 0], [x - map.width / 2, map.height / 2 - y, -thick]])).ratio; assert.ok(Math.abs(flat / ratio - 1) < 0.12, `${flat} ${ratio}`); }
  // A picture's own pixels have the shape of the box and its margins.
  const { MARGIN } = await load('app/arrive/frame.ts');
  for (const scene of model.SCENES) for (const shape of ['wide', 'tall']) {
    const file = await readFile(`public/arrive/${scene}-${shape}.webp`); assert.equal(file.toString('latin1', 12, 16), 'VP8X'); assert.ok(file[20] & 0x10, 'clear around the land');
    const width = file.readUIntLE(24, 3) + 1, height = file.readUIntLE(27, 3) + 1, wanted = FRAMES[shape].ratio * (1 + MARGIN.x * 2) / (1 + MARGIN.y * 2);
    assert.ok(Math.abs(width / height / wanted - 1) < 0.01, `${scene}-${shape} ${width}x${height}`);
  }
});

test('white words can be read on the opening sky at every hour', () => {
  const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  const against = color => 1.05 / (0.2126 * linear(color[0]) + 0.7152 * linear(color[1]) + 0.0722 * linear(color[2]) + 0.05);
  for (const morning of [true, false]) for (let altitude = -90; altitude <= 90; altitude++) {
    const sky = model.openingSky(altitude, morning);
    for (const part of ['top', 'middle', 'horizon', 'floor', 'sun', 'sky']) assert.ok(sky[part].every(value => value >= 0 && value <= 1), `${part} ${altitude}`);
    assert.ok(against(sky.top) >= 4.5, `top ${altitude} ${against(sky.top)}`); assert.ok(against(sky.middle) >= 4.5, `middle ${altitude} ${morning} ${against(sky.middle)}`);
  }
  // One light gives way to the next without a step.
  for (const morning of [true, false]) for (let altitude = -30; altitude < 60; altitude += 0.25) { const a = model.openingSky(altitude, morning), b = model.openingSky(altitude + 0.25, morning); for (const part of ['top', 'middle', 'horizon']) a[part].forEach((value, i) => assert.ok(Math.abs(value - b[part][i]) < 0.05, `${part} ${altitude}`)); }
});

test('light, rivers, towns, then names, over in about four seconds', async () => {
  const scene = await readFile('app/arrive/scene.ts', 'utf8'), beats = new Function(`return ${scene.match(/BEATS = (\{.*?\}) as const/)[1]}`)();
  assert.ok(beats.light[0] === 0 && beats.light[0] < beats.rivers[0] && beats.rivers[0] < beats.towns[0] && beats.towns[0] < beats.names && beats.names < beats.end && beats.end <= 4);
  assert.match(scene, /if \(!reduced\) riversFrom = /, 'with less motion the rivers appear at once');
});
