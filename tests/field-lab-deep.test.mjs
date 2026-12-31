// The Drill below the water wells: the packed holes, rock names, water levels and mines, and what the page says about them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import ts from 'typescript';
import * as lab from '../app/field-lab/lab-state.mjs';
import { validateInvestigationState } from '../app/labs/investigation-state.mjs';

const cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path); const exports = {}, modules = {}; cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("(\.[^"]+)"\)/g)) { const at = new URL(name, new URL(path, 'file:///')).pathname.slice(1); modules[name] = at.endsWith('.mjs') ? await import(`../${at}`) : at.endsWith('.json') ? { default: JSON.parse(await readFile(at, 'utf8')) } : await load(`${at}.ts`); }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name)); return exports;
}
const ROOT = 'public/data/field-lab/deep', print = bytes => createHash('sha256').update(bytes).digest('hex'), json = async path => JSON.parse(await readFile(path, 'utf8')), packed = async (path, mark) => { const bytes = await readFile(path); if (mark) assert.equal(print(bytes).slice(0, 12), mark, path); return JSON.parse(gunzipSync(bytes)); };
const drill = await load('app/field-lab/drill-model.ts'), deep = await load('app/field-lab/deep-model.ts'), data = await load('app/field-lab/deep-data.ts'), mines = await load('app/field-lab/mine-model.ts'), rocks = await load('app/field-lab/rock-names.ts'), facts = await load('app/field-lab/lab-facts.ts');
const about = await json('app/field-lab/deep.generated.json'), index = await json(`${ROOT}/index.json`), mineFile = await packed(`${ROOT}/mines.json.gz`, index.mines);
const squares = new Map(); for (const [west, south, , mark] of index.squares) squares.set(data.squareName(west, south), data.readSquare(await packed(`${ROOT}/holes/${data.squareName(west, south)}.json.gz`, mark), index.names)); const every = [...squares.values()].flat();
const { milesBetween } = await load('app/light-table-model.ts');

test('every packed file is the one its index names, and every hole is counted once', async () => {
  assert.equal(print(await readFile(`${ROOT}/index.json`)), about.indexSha256); assert.equal((await readdir(`${ROOT}/holes`)).length, index.squares.length); assert.equal((await readdir(`${ROOT}/water`)).length, index.water.length);
  const { count } = about.sources[0], left = Object.entries(count).filter(([name]) => !['records', 'kept'].includes(name)).reduce((sum, [, value]) => sum + value, 0);
  assert.equal(every.length, count.kept); assert.equal(count.kept + left, count.records); assert.equal(new Set(every.map(hole => hole.id)).size, every.length); assert.equal(index.squares.reduce((sum, square) => sum + square[2], 0), every.length);
});
test('no hole is a plan, and every named rock is in order and inside its hole', () => {
  let named = 0, tops = 0;
  for (const hole of every) {
    assert.ok(hole.depth > 0 && hole.depth <= 11300 && hole.lon > -102.2 && hole.lon < -94.5 && hole.lat > 36.9 && hole.lat < 40.1 && hole.kind, hole.id); assert.doesNotMatch(hole.code, /^(LOC|INTENT)/); named += hole.tops.length > 0; tops += hole.tops.length;
    let before = -1; for (const [key, top, base] of hole.tops) { assert.ok(top >= before && top < hole.depth && (base === 0 || base > top), hole.id); assert.ok(rocks.ROCKS[key] || key.startsWith('coal:'), key); before = top; }
  }
  assert.equal(named, about.sources[1].count['holes with a name']); assert.equal(tops, about.sources[1].count['names kept']);
});
test('the packed files hold no names of people, leases or companies, and no exact mine', async () => {
  assert.deepEqual(Object.keys(mineFile), ['dug', 'marks', 'outlines']); assert.ok(mineFile.dug.every(words => /^[a-z ,()]+$/.test(words))); assert.ok(mineFile.marks.every(row => row.length === 5 && row.every(Number.isInteger))); assert.ok(mineFile.outlines.every(([lon, lat, acres, ...rings]) => [lon, lat, acres, ...rings.flat()].every(Number.isInteger)));
  assert.equal(mineFile.outlines.length, about.sources[3].count.outlines); assert.equal(mineFile.marks.length, about.sources[3].count['pits and mines'] - about.sources[3].count['no place in Kansas']);
  const codes = new Set(every.map(hole => hole.code)); for (const code of codes) assert.match(code, /^(OIL|GAS|O&G|D&A|EOR|SWD|INJ|CBM|OTHER|SERVICE)/);
});
test('the nearest deeper hole is the nearest of all of them, also across the edge of a square', () => {
  for (const spot of [[-100.9413, 38.453], [-97.5, 38], [-95.0001, 37.4999], [-99.65, 38.8]]) {
    const found = deep.nearestDeep(every, spot, 200), miles = every.filter(hole => hole.depth > 200).reduce((least, hole) => Math.min(least, milesBetween(...spot, hole.lon, hole.lat)), Infinity);
    assert.ok(Math.abs(found.miles - miles) < 1e-6); assert.equal(found.log.depth, found.hole.depth); assert.equal(found.log.layers[0].top, 0); assert.equal(found.log.layers.at(-1).bottom, found.hole.depth);
  }
  const named = deep.nearestDeep(every, [-100.9413, 38.453], 175, 3); assert.ok(named.hole.tops.length >= 3);
});
test('a deep hole says what nobody wrote down, and never invents where a layer ends', () => {
  const hole = { id: '1', lon: -98, lat: 38, year: 1960, depth: 4000, kind: 'dry', plugged: true, code: 'D&A', link: '', tops: [['salt', 700, 980], ['lansing', 3000, 0], ['arbuckle', 3600, 0]] }, log = deep.deepLog(hole);
  assert.deepEqual(log.layers.map(layer => [layer.words, layer.top, layer.bottom, Boolean(layer.open)]), [[deep.UNWRITTEN, 0, 700, false], ['Hutchinson Salt', 700, 980, false], [deep.UNWRITTEN, 980, 3000, false], ['Lansing', 3000, 3600, true], ['Arbuckle', 3600, 4000, true]]);
  assert.equal(deep.layerFeet(log.layers[3]), 'starts at 3,000 feet'); assert.equal(deep.deepFinding({ hole, log }, 100), 'This hole went through 280 feet of salt, starting 700 feet down. It goes down 4,000 feet, 40 times as deep as the water well.');
  const bare = deep.deepLog({ ...hole, tops: [] }); assert.equal(bare.layers.length, 1); assert.equal(bare.written, 0); assert.equal(deep.deepFinding({ hole, log: bare }, 100), 'This hole goes down 4,000 feet, 40 times as deep as the water well.');
  const table = facts.deepTable({ hole, log, miles: 1 }, log, { deep: 'a', shallow: 'b' }); assert.match(table, /where the next name starts/); assert.match(table, /not recorded/);
  for (const words of [...Object.values(rocks.ROCKS).map(rock => rock.plain), rocks.COAL_PLAIN]) assert.ok(words.length < 90 && words.endsWith('.'), words);
});
test('water is said before the common rock, and coal, salt and gypsum before water', async () => {
  const layer = (top, bottom, words) => ({ top, bottom, words, ground: drill.namedGrounds(words)[0] ?? 'unclear', second: null, color: [0, 0, 0], secondColor: [0, 0, 0], hard: 1 }), log = layers => ({ id: 'x', lon: 0, lat: 0, year: 2000, gps: true, link: '', depth: layers.at(-1).bottom, layers, written: layers.length });
  assert.match(drill.finding(log([layer(0, 60, 'clay'), layer(60, 100, 'shale')]), 22), /^Water stood 22 feet down\. The driller went down 100 feet/); assert.match(drill.finding(log([layer(0, 60, 'clay'), layer(60, 61, 'coal'), layer(61, 100, 'shale')]), 22), /^The driller hit coal 60 feet down\. Water stood 22 feet down\./);
  assert.doesNotMatch(drill.finding(log([layer(0, 60, 'clay'), layer(60, 100, 'shale')])), /[Ww]ater/);
  const manifest = await json('public/data/subsurface/manifest.json'); let levels = 0;
  for (const [tile, many, mark] of index.water) { const held = await packed(`${ROOT}/water/${tile}.json.gz`, mark); assert.equal(Object.keys(held).length, many); levels += many; assert.ok(Object.values(held).every(feet => feet > 0)); assert.ok(manifest.tiles.some(item => item.id === tile)); }
  assert.equal(levels, about.sources[2].count['logs with a level']);
});
test('the three mines keep the depths in print, and warn where the mine is old', () => {
  const { salt, coal, lead } = mines.BUILT; assert.deepEqual([salt.room, coal.room, lead.room], [[635, 645], [282.3, 285], [303, 428]]);
  for (const mine of [salt, coal, lead]) { assert.ok(mine.log.layers.at(-1).hollow); assert.equal(mine.log.depth, mine.room[1]); assert.match(mine.link, /^https:\/\/www\.kgs\.ku\.edu\/Publications\//); assert.equal(drill.specialOf(mine.log.layers.at(-1)), null); assert.match(facts.mineTable(mine), /not recorded/); }
  assert.deepEqual([salt.old, coal.old, lead.old], [false, true, true]); assert.match(mines.STAY_OUT, /dangerous\. Stay out/);
});
test('a mine near a spot is a hollow, an outline or a mark, and only what is on record', () => {
  assert.equal(mines.nearestMine(mineFile, [-97.92, 38.05]).mine.id, 'salt'); const pit = mines.nearestMine(mineFile, [-94.75, 37.38]); assert.equal(pit.kind, 'outline'); assert.equal(mines.mineDepth(pit), 'Depth not recorded'); assert.ok(mines.needsWarning(pit)); assert.ok(pit.rings.length && pit.rings.every(ring => ring.length > 2));
  const mark = mines.nearestMine(mineFile, [-99.65, 38.8]); assert.equal(mark.kind, 'mark'); assert.equal(mines.mineHead(mark), 'There is an old sand and gravel pit near here.'); assert.equal(mines.nearestMine({ dug: [], marks: [], outlines: [] }, [-100, 38.5]), null);
  assert.deepEqual([0.4, 1.2, 3.6].map(mines.roughMiles), ['less than a mile', 'about 1 mile', 'about 4 miles']); for (const near of [pit, mark]) { assert.doesNotMatch(facts.landTable(near, 'Near X', '2026'), /-?\d{2}\.\d{2}/); assert.match(facts.landFact(near, 'Near X').sure, /not recorded.*stay out/); }
});
test('links to a deep hole, a mine near a place and a mine to drill into all reopen, and old links still do', () => {
  for (const state of [{ tool: 'drill', at: '-99.65,38.8' }, { tool: 'drill', at: '-99.65,38.8', deep: true }, { tool: 'drill', at: '-99.65,38.8', land: true }, { tool: 'drill', mine: 'coal' }]) { assert.deepEqual(lab.readLab(lab.labSearch(state)), { tool: 'drill', state }); assert.deepEqual(validateInvestigationState('field-lab', state), state); }
  for (const bad of [{ tool: 'drill', mine: 'gold' }, { tool: 'drill', at: '1,2', deep: 1 }, { tool: 'drill', at: '-99.65,38.8', deep: true, land: true }]) assert.throws(() => lab.validateLabState(bad)); assert.equal(lab.readLab('?tool=drill&at=-99.65,38.8').state.at, '-99.65,38.8');
});
test('deep files load only once somebody keeps drilling, and stay small', async () => {
  const drillPage = await readFile('app/field-lab/drill.tsx', 'utf8'), page = await readFile('app/field-lab/page.tsx', 'utf8'); assert.doesNotMatch(page, /field-lab\/deep/); assert.doesNotMatch(drillPage, /preload/);
  assert.ok((await stat(`${ROOT}/index.json`)).size < 20_000); for (const [west, south] of index.squares) assert.ok((await stat(`${ROOT}/holes/${data.squareName(west, south)}.json.gz`)).size < 300_000);
});
