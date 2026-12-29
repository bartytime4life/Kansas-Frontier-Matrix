import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import ts from 'typescript';

const cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) return { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) };
  const modules = {}, exports = {}; cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("(\.[^"]+)"\)/g)) { const file = new URL(name, new URL(path, 'file:///')).pathname.slice(1); modules[name] = await load(/\.json$/.test(file) ? file : `${file}.ts`); }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name));
  return exports;
}
const model = await load('app/counties/arrival-model.ts'), { BEATS } = model;
const data = JSON.parse(await readFile('app/county-arrival.generated.json', 'utf8')), facts = Object.entries(data.facts);
const map = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8'));

test('columns keep the order and the proportions of their figures, and a missing figure has no column', () => {
  for (const [fips, fact] of facts) {
    if (fact.kind !== 'rank') continue;
    const { values } = data.figures[fact.figure], { heights, floor, perUnit } = model.columnHeights(values, data.counties.indexOf(fips), fact.end);
    values.forEach((value, i) => value === null ? assert.equal(heights[i], null) : assert.ok(Math.abs(heights[i] - (value - floor) * perUnit) < 1e-6));
    assert.ok(floor === 0 || floor < Math.min(...values.filter(value => value !== null)), `${fact.name} starts above its lowest figure`);
    assert.ok(heights[data.counties.indexOf(fips)] >= 0 && heights.every(height => height === null || height >= 0));
  }
});

test('a neighbour is written in the same scale and unit as the county itself', () => {
  for (const [fips, fact] of facts) if (fact.figure) {
    const { values } = data.figures[fact.figure]; assert.equal(model.shownLike(fact.show, values[data.counties.indexOf(fips)]), fact.show, fact.name);
    if (/million/.test(fact.show)) for (const value of values) if (value !== null) assert.ok(parseFloat(model.shownLike(fact.show, value)) < 1000, fact.name);
  }
  assert.equal(model.shownLike('9.4 million', 8_988_000), '9.0 million'); assert.equal(model.shownLike('12.3%', 8), '8.0%'); assert.equal(model.shownLike('395,000', 295_000), '295,000');
});

test('the counties rise in turn, this one last, and all are down before it lifts', () => {
  for (const share of [0, 0.5, 1]) { assert.equal(model.grown(BEATS.wave - 0.01, share, false), 0); assert.equal(model.grown(BEATS.own + 0.6, share, false), 1); assert.equal(model.grown(BEATS.lift, share, false), 0); }
  assert.equal(model.grown(BEATS.own, 0, true), 0); assert.equal(model.grown(BEATS.ownDone, 0, true), 1); assert.equal(model.grown(BEATS.lift, 0, true), 0);
  let last = 0; for (let at = 0; at <= BEATS.end + 1; at += 0.05) { const now = model.liftTime(at); assert.ok(now >= last); last = now; }
});

test('a river shows every measured year once, and ends on the two years its fact compares', () => {
  const rivers = facts.filter(([, fact]) => fact.kind === 'river'); assert.ok(rivers.length > 4);
  for (const [, fact] of rivers) {
    const real = fact.flows.filter(flow => flow !== null), high = Math.max(...real), low = Math.min(...real), dry = low === 0;
    const held = model.riverMoment(3.2, fact), end = model.riverMoment(BEATS.fall, fact), years = new Set();
    assert.equal(end.note, dry ? 'no water all year' : 'the fullest year'); assert.equal(end.share, dry ? 0 : 1);
    assert.equal(held.note, dry ? 'the fullest year' : 'the leanest year'); assert.ok(Math.abs(held.share - (dry ? 1 : low / high)) < 1e-9);
    if (!dry) assert.equal(Math.round(end.share / held.share), fact.value, fact.name);
    for (let at = 0.8; at < 2.9; at += 0.004) { const moment = model.riverMoment(at, fact); years.add(moment.year); assert.ok(moment.share >= 0 && moment.share <= 1); if (fact.flows[moment.year - fact.from] === null) { assert.equal(moment.known, false); assert.equal(moment.note, 'not measured'); assert.equal(moment.share, 0, `${fact.name} ${moment.year} draws no water`); } }
    assert.equal(years.size, fact.flows.length, fact.name);
  }
});

test('a first census counts up to exactly its number, and a redrawn county shows each of its changes', () => {
  assert.equal(model.counting(0), 0); assert.equal(model.counting(BEATS.held), 1);
  for (const [, fact] of facts) {
    if (fact.kind === 'first') { assert.ok(fact.value > 0 && fact.value <= 1000); assert.equal(Math.round(fact.value * model.counting(BEATS.fall)), fact.value); }
    if (fact.changes) { assert.equal(fact.changes.length - 1, fact.value); assert.equal(model.redrawnBy(model.eraYear(BEATS.fall, fact), fact.changes), `${fact.value} ${fact.value === 1 ? 'change' : 'changes'}`); assert.equal(model.redrawnBy(model.eraYear(0, fact), fact.changes), ''); }
  }
});

test('the script that runs before the first paint stands on its own', () => {
  const run = (hash, seen, reduced, saving) => {
    const node = { dataset: {}, style: { set: {}, setProperty(name, value) { this.set[name] = value; } } };
    new Function('document', 'location', 'navigator', 'matchMedia', 'sessionStorage', model.FIRST_VISIT('20091'))({ getElementById: () => node }, { hash }, { connection: { saveData: saving } }, () => ({ matches: reduced }), { getItem: key => seen[key] ?? null });
    return node;
  };
  assert.equal(run('', {}, false, false).dataset.first, 'true');
  assert.equal(run('#county-farms', {}, false, false).dataset.first, undefined);
  assert.equal(run('', { 'kfm-arrived': ' 20091' }, false, false).dataset.first, undefined);
  assert.equal(run('', {}, true, false).dataset.first, undefined); assert.equal(run('', {}, false, true).dataset.first, undefined);
  const flown = run('', { 'kfm-from-opening': '20091', 'kfm-from-opening-picture': 'data:image/jpeg;base64,AA' }, false, false);
  assert.equal(flown.dataset.opening, 'true'); assert.equal(flown.style.set['--start'], 'url(data:image/jpeg;base64,AA)');
  assert.equal(run('', { 'kfm-from-opening': '20173', 'kfm-from-opening-picture': 'data:image/jpeg;base64,AA' }, false, false).dataset.opening, undefined);
});

test('the opening ends where the county page starts: one picture handed over, one record of town lights', async () => {
  const [arrive, county] = await Promise.all(['app/arrive/scene.ts', 'app/counties/arrival-scene.ts'].map(path => readFile(path, 'utf8')));
  assert.ok(county.includes('CHOSEN_VIEW'));
  for (const shared of ['kansasLight(', 'cityLights(', 'townGlow(', 'turns: true']) assert.ok(county.includes(shared), shared);
  // The model keeps the whole state in sight. Its last picture is what the county page starts from and flies down out of.
  assert.match(arrive, /FLY = OPENING_STRETCH \/ LAND_STRETCH/); assert.match(arrive, /const picture = \(\) =>/); assert.match(await readFile('app/arrive/model.tsx', 'utf8'), /OPENING_PICTURE, scene\.current\?\.picture\(\)/);
  const land = await readFile('app/arrive/prairie.ts', 'utf8'), towns = await readFile('app/city-lights.ts', 'utf8');
  for (const source of [land, towns]) assert.match(source, /spreadLights\(/, 'one light for every 100 people, from the same count');
});

test('every county has its two finished pictures, light enough for a phone', async () => {
  for (const { slug } of map.counties) for (const shape of ['wide', 'tall']) { const { size } = await stat(`public/county-arrival/${slug}-${shape}.webp`); assert.ok(size > 8_000 && size < (shape === 'wide' ? 190_000 : 120_000), `${slug}-${shape} ${size}`); }
});
