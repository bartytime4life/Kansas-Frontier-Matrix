import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import ts from 'typescript';
import * as lab from '../app/field-lab/lab-state.mjs';
import { currentSourceBindings, validateInvestigationState } from '../app/labs/investigation-state.mjs';
import { buildFieldLab, buildLoom } from '../scripts/prepare-field-lab.mjs';
import { printList } from '../scripts/prepare-field-lab-list.mjs';
import { EVERY_DATASET } from '../app/field-lab/every-dataset.mjs';
import { apart, ENOUGH, THINGS } from '../app/field-lab/loom-things.mjs';
import { RECORD_FAMILIES } from '../app/labs/record-catalog.mjs';
import { buildTools, plainGauge, readCsv } from '../scripts/field-lab-tools.mjs';

const load = async path => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText)(exports, name => assert.fail(name)); return exports; };
const model = await load('app/field-lab/rain-model.ts'), file = JSON.parse(await readFile('app/field-lab/rain.generated.json', 'utf8'));
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

// A second, separate calculation: ordinary least squares on [1, year, year squared], solved by elimination, then ranks and sums from scratch.
function second(values) {
  const rows = values.map((_, i) => [1, (i - 40) / 10, ((i - 40) / 10) ** 2]), m = [0, 1, 2].map(a => [...[0, 1, 2].map(b => rows.reduce((s, r) => s + r[a] * r[b], 0)), rows.reduce((s, r, i) => s + r[a] * values[i], 0)]);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = 0; j < 4; j++) m[k][j] -= f * m[i][j]; }
  const c = m.map((r, i) => r[3] / r[i]); return values.map((v, i) => v - rows[i].reduce((s, x, k) => s + x * c[k], 0));
}
const correlation = (a, b) => { const n = a.length, s = (x, y) => x.reduce((t, v, i) => t + v * y[i], 0), one = a.map(() => 1); return (n * s(a, b) - s(a, one) * s(b, one)) / Math.sqrt((n * s(a, a) - s(a, one) ** 2) * (n * s(b, b) - s(b, one) ** 2)); };
const rainFor = ([from, to]) => file.yields.wheat.map((_, year) => file.rain.slice(year * 12 + from, year * 12 + to + 1).reduce((a, b) => a + b, 0));

test('the file holds 76 harvests and the eighteen months behind each one', () => {
  assert.equal(file.last - file.first + 1, 76); assert.equal(file.rainFrom, `${file.first - 1}-07`); assert.equal(file.rain.length, 75 * 12 + 18);
  for (const list of [file.rain, file.yields.wheat, file.yields.corn]) assert.ok(list.every(Number.isFinite)); for (const crop of model.CROPS) assert.equal(file.yields[crop].length, 76);
});
test('every window matches a second calculation, for both crops', () => {
  assert.equal(model.ALL_WINDOWS.length, 171);
  for (const crop of model.CROPS) { const harvest = second(file.yields[crop]); for (const window of model.ALL_WINDOWS) near(model.study(file, crop, window).match, correlation(second(rainFor(window)), harvest), 1e-9); }
});
test('the published findings hold', () => {
  const match = (crop, window) => model.study(file, crop, window).match, best = crop => model.ALL_WINDOWS.reduce((a, b) => match(crop, b) > match(crop, a) ? b : a);
  near(match('wheat', model.CALENDAR_YEAR), 0.22, 0.005); near(match('wheat', [2, 10]), 0.57, 0.005); near(match('wheat', [3, 9]), 0.66, 0.005); assert.deepEqual([...best('wheat')], [3, 9]); assert.ok(best('corn')[0] >= 11, 'corn answers to summer rain');
  near(model.study(file, 'wheat', [2, 10]).gap, 7, 0.6);
});
test('trying more windows raises the line luck can reach', () => {
  const one = model.luckLine(model.shuffles(file, 'wheat', [model.CALENDAR_YEAR], 2000)), all = model.luckLine(model.shuffles(file, 'wheat', model.ALL_WINDOWS, 2000)); near(one, 0.225, 0.02); near(all, 0.37, 0.02);
});
test('the words name the months and the year they fall in', () => {
  assert.equal(model.windowWords([2, 10]), 'the September before to May'); assert.equal(model.windowWords([6, 17]), 'January to December'); assert.equal(model.windowWords([0, 3]), 'July to October of the year before'); assert.equal(model.windowWords([12, 12]), 'July');
});
test('a driller who writes "no odor" is still sure of the ground', async () => {
  const source = await readFile('app/field-lab/drill-model.ts', 'utf8'), exports = {}; new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText)(exports, () => ({}));
  assert.deepEqual(exports.namedGrounds('silty clay, brown, dry, soft, no odor'), ['clay']); assert.deepEqual(exports.namedGrounds('sand, no petroleum odor'), ['sand']); assert.deepEqual(exports.namedGrounds('no sand'), []); assert.deepEqual(exports.namedGrounds('possible shale'), []);
});

// ---- The files, the facts, the downloads and the links ----
const cache = new Map();
async function deep(path) {
  if (cache.has(path)) return cache.get(path); const exports = {}, modules = {}; cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("(\.[^"]+)"\)/g)) { const at = new URL(name, new URL(path, 'file:///')).pathname.slice(1); modules[name] = at.endsWith('.mjs') ? await import(`../${at}`) : at.endsWith('.json') ? { __esModule: true, default: JSON.parse(await readFile(at, 'utf8')) } : await deep(`${at}.ts`); }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name)); return exports;
}
const drill = await deep('app/field-lab/drill-model.ts'), facts = await deep('app/field-lab/lab-facts.ts'), json = async path => JSON.parse(await readFile(path, 'utf8'));
const tiles = await json('app/field-lab/tiles.generated.json'), wells = async id => JSON.parse(gunzipSync(await readFile(`public${(await json('public/data/subsurface/manifest.json')).tiles.find(tile => tile.id === id).url}`)));
const rows = text => text.trim().split('\r\n').map(line => [...line.matchAll(/"((?:[^"]|"")*)"|([^,"]+)|(?<=,)(?=,)/g)].map(found => found[1]?.replaceAll('""', '"') ?? found[2] ?? ''));

test('the packed files are exactly what the published sources give', async () => {
  const built = await buildFieldLab(), sources = await json('app/field-lab/sources.generated.json'), print = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  assert.deepEqual(built.rain, file); assert.deepEqual({ ...built.tiles, spots: tiles.spots, logs: built.logs }, tiles); assert.ok(Buffer.from(built.spots).equals(await readFile(`public${tiles.spots}`)));
  assert.deepEqual([tiles.logs.logs, tiles.logs.half, tiles.logs.ninetieth], [245750, 65, 202]); assert.deepEqual([sources.drill, sources.rain], [print(tiles), print(file)]);
});
test('the drill shows every layer of the log it names, in feet and in the driller\'s words', async () => {
  const at = [-100.9413, 38.453], tile = tiles.tiles.find(([, west, south, east, north]) => at[0] >= west && at[0] < east && at[1] >= south && at[1] < north), records = await wells(tile[0]), { log } = drill.nearestLog(records, at), source = records.find(record => record.id === log.id);
  assert.equal(log.id, 'wwc5-1054143449'); assert.equal(log.depth, 175); assert.equal(log.written, 13); assert.equal(log.gps, true);
  assert.deepEqual(log.layers.filter(layer => layer.words !== null).map(layer => [layer.top, layer.bottom, layer.words]), source.intervals.map(item => [item.top, item.bottom, item.description.trim().replace(/\s+/g, ' ')]).sort((a, b) => a[0] - b[0]));
  assert.match(drill.finding(log), /175 feet and wrote down 13 layers\. About half of it was clay\. The first rock was sandstone, 78 feet down\./);
  const table = rows(facts.drillTable(log, tiles.edition)); assert.equal(table.length, 14); assert.deepEqual(table.slice(1).map(row => [Number(row[6]), Number(row[7]), row[8]]), log.layers.filter(layer => layer.words !== null).map(layer => [layer.top, layer.bottom, layer.words]));
});
test('every fact fits in under 20 words and says no more than the test found', async () => {
  for (const crop of model.CROPS) for (const window of model.ALL_WINDOWS) for (const luck of [0.2, 0.37]) {
    const found = model.study(file, crop, window), { sentence } = facts.rainFact(found, crop, window, luck, 5, file); assert.ok(facts.words(sentence) < 20, sentence);
    if (model.result(found, crop, window, luck).clear) assert.match(sentence, new RegExp(` ${Math.round(Math.abs(found.gap))} ${found.gap > 0 ? 'more' : 'fewer'} bushel`)); else assert.match(sentence, /loose link|no clear link/);
  }
  for (const [id] of tiles.tiles.filter((_, i) => i % 40 === 0)) for (const record of (await wells(id)).filter(item => item.kind === 'well' && item.intervals.length)) { const log = drill.readLog(record); if (log) { const { sentence } = facts.drillFact(log, 'Near White City'); assert.ok(facts.words(sentence) < 20, sentence); } }
});
test('"Take the data" holds every harvest used, with the figures from the source', () => {
  const window = [2, 10], found = model.study(file, 'wheat', window), table = rows(facts.rainTable(file, 'wheat', window, found)), head = table[0], column = name => table.slice(1).map(row => row[head.indexOf(name)]);
  assert.equal(table.length, 77); assert.deepEqual(column('yield_bushels_per_acre').map(Number), file.yields.wheat); assert.equal(column('rain_from')[0], '1949-09'); assert.equal(column('rain_to')[0], '1950-05');
  rainFor(window).forEach((inches, i) => near(Number(column('rain_inches')[i]), inches, 0.0051)); assert.equal(column('third').filter(item => item === 'driest').length, 25);
  near(correlation(second(column('rain_inches').map(Number)), second(column('yield_bushels_per_acre').map(Number))), found.match, 0.001);
});
test('links and notebook entries reopen the same test, and refuse anything else', () => {
  for (const state of [{ tool: 'drill', at: '-100.9413,38.453' }, { tool: 'drill', at: '-100.9413,38.453', deep: true }, { tool: 'drill', at: '-100.9413,38.453', deep: 'named' }, { tool: 'rain', crop: 'corn', from: 11, to: 13 }, { tool: 'microscope', depth: 1540, deal: 2 }, { tool: 'seismograph', size: 3.5 }, { tool: 'river', gauge: '07139000' }, { tool: 'storms' }]) { assert.deepEqual(lab.readLab(lab.labSearch(state)), { tool: state.tool, state }); assert.deepEqual(validateInvestigationState('field-lab', state), state); assert.equal(Object.keys(currentSourceBindings('field-lab', state)).length, 1); }
  assert.deepEqual(lab.readLab(''), { tool: null, state: null }); assert.equal(lab.readLab('?tool=<b>').tool, null); assert.equal(lab.readLab('?tool=rain&months=9-2').state, null); assert.equal(lab.readLab('?tool=drill&at=1e9,2').state, null);
  for (const bad of [null, { tool: 'rain' }, { tool: 'rain', crop: 'oats', from: 1, to: 2 }, { tool: 'drill', at: '1,2', extra: 1 }, { tool: 'drill', at: '1,2', deep: 'salt' }, { tool: 'microscope', depth: 5, deal: 1 }, { tool: 'seismograph', size: 9 }, { tool: 'river', gauge: '../x' }, { tool: 'storms', year: 1 }]) assert.throws(() => validateInvestigationState('field-lab', bad));
});
test('nothing shoots up from the ground, and 3D loads only with the drill', async () => {
  for (const name of ['drill-scene.ts', 'drill-column.ts', 'rain-paint.ts', 'microscope-paint.ts', 'seismograph-paint.ts', 'river-paint.ts', 'storms-paint.ts']) assert.doesNotMatch(await readFile(`app/field-lab/${name}`, 'utf8'), /beam/i);
  for (const name of ['page.tsx', 'field-lab.tsx', 'front.tsx', 'drill.tsx', 'rain.tsx', 'microscope.tsx', 'seismograph.tsx', 'river.tsx', 'storms.tsx', 'stage.ts']) assert.doesNotMatch(await readFile(`app/field-lab/${name}`, 'utf8'), /^import (?!type)[^;]*from "(?:three|\.\/drill-scene)"/m, name);
  for (const name of lab.LAB_TOOLS.flatMap(tool => [tool, `${tool}-small`])) { const { size } = await stat(`public/field-lab/${name}.webp`); assert.ok(size > 4000 && size < 90_000, `${name} ${size}`); }
});
test('the flat drill can carry on from any depth, and a deeper hole says what its distance is measured from', async () => {
  let looked = 0;
  for (const [id] of tiles.tiles.filter((_, i) => i % 60 === 0)) for (const record of (await wells(id)).filter(item => item.kind === 'well' && item.intervals.length).slice(0, 8)) {
    const log = drill.readLog(record); if (!log) continue; const run = drill.planRun(log); looked++;
    for (const share of [0, 0.13, 0.5, 0.9, 1]) near(drill.feetAfter(run, drill.secondsTo(run, log.depth * share)), log.depth * share, 1e-6);
    assert.match(drill.sureness(log, 3, true), /from the hole you drilled before it/); assert.match(drill.sureness(log, 3, false), /from where you touched/);
  }
  assert.ok(looked > 20);
});

// ---- The Microscope, the Seismograph, the River Gauge and the Storm Counter ----
// Each number is worked out again here from the published file, not from the packed one the page uses.
const loaded = [];
for (const name of ['microscope-model', 'seismograph-model', 'river-model', 'storms-model', 'luck', 'tool-facts']) loaded.push(await deep(`app/field-lab/${name}.ts`));
const [scope, quakes, rivers, storms, luck, toolFacts] = loaded;
const packed = Object.fromEntries(await Promise.all(['microscope', 'seismograph', 'river', 'storms'].map(async id => [id, await json(`app/field-lab/${id}.generated.json`)]))), csv = async path => readCsv(await readFile(path, 'utf8'));
const mid = values => { const s = [...values].sort((a, b) => a - b); return (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2; };

test('the other four packed files are exactly what the published sources give', async () => {
  const { years, ...built } = await buildTools(), sources = await json('app/field-lab/sources.generated.json'), print = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  assert.deepEqual(JSON.parse(await readFile(`public${packed.river.flows}`, 'utf8')), years); built.river.flows = packed.river.flows; assert.deepEqual(built, packed); for (const id of Object.keys(packed)) assert.equal(sources[id], print(packed[id]), id);
});
test('the microscope deals the counted grains, no more and no fewer, and always settles on the recorded share', async () => {
  const core = await json('app/labs/pollen-core/pollen-core.json'); assert.equal(packed.microscope.levels.length, 100);
  for (const { depthCm, counts, denominator } of core.samples) for (const turn of [1, 7]) {
    const level = scope.levelAt(packed.microscope, depthCm), order = scope.deal(level, turn), along = scope.sharesAlong(order); assert.equal(order.length, denominator); assert.deepEqual([0, 1, 2, 3].map(kind => order.filter(value => value === kind).length), [counts.grass, counts.trees, counts.artemisia, counts.otherHerbs]); near(along.at(-1), counts.grass / denominator * 100, 1e-4);
  }
  assert.deepEqual([Math.min(...core.samples.map(item => item.denominator)), Math.max(...core.samples.map(item => item.denominator))], [26, 500]); assert.deepEqual(scope.deal(scope.levelAt(packed.microscope, 1540), 3), scope.deal(scope.levelAt(packed.microscope, 1540), 3));
});
test('how many grains to trust is close to what the exact arithmetic of drawing without replacement gives', () => {
  const level = scope.levelAt(packed.microscope, 1540), { grains, runs } = scope.countAgain(level), end = 25; assert.equal(runs.length, 200); assert.equal(grains, 222);
  assert.ok(runs.filter(run => run.slice(grains - 1).every(share => Math.abs(share - end) <= scope.CLOSE)).length >= 190);
  // One look at n grains strays by p(1-p)/n, less what has already been drawn. Staying close from then on takes more grains than one look does.
  const spread = n => 1.96 * Math.sqrt(0.25 * 0.75 / n * (500 - n) / 499) * 100, once = Array.from({ length: 499 }, (_, i) => i + 1).find(n => spread(n) <= 5); assert.ok(grains > once && grains < once * 1.6, `${once} ${grains}`);
  const [low, high] = scope.mudRange(level); assert.deepEqual([low, high], [21, 29]);
});
test('the seismograph holds every earthquake of 2.5 or more, and the counts run 983, 300, 75, 13', async () => {
  const all = (await csv('public/data/kansas-county-earthquakes/v1/county_earthquakes.csv')).map(row => Number(row.magnitude)); for (const [size, count] of [[2.5, 983], [3, 300], [3.5, 75], [4, 13]]) { assert.equal(all.filter(value => value >= size).length, count); assert.equal(quakes.reaching(packed.seismograph, size), count); }
  const top = quakes.biggest(packed.seismograph); assert.deepEqual([top[0], top[1], packed.seismograph.counties[top[2]]], ['2014-11-12', 4.9, 'Sumner']); assert.equal(quakes.rarity(75, 983), 'about 1 in 13'); assert.equal(quakes.rarity(13, 983), 'about 1 in 76');
});
test('the sieve keeps exactly the earthquakes that reached the size, and settles the same way each time', async () => {
  const sieve = await deep('app/field-lab/seismograph-stones.ts'), sizes = packed.seismograph.quakes.map(quake => quake[1]), run = () => { const stones = sieve.makeStones(sizes, 330, 420); sieve.settle(stones, 120); const full = sieve.pileHeight(stones); sieve.loosen(stones, 3.5, 9); sieve.settle(stones, 420); return { stones, full }; }, { stones, full } = run();
  assert.equal(stones.out.filter(value => value === 0).length, 75); for (let i = 0; i < sizes.length; i++) { assert.equal(stones.out[i] === 0, sizes[i] >= 3.5); if (!stones.out[i]) assert.ok(stones.x[i] > 0 && stones.x[i] < 330 && stones.y[i] < 421, `stone ${i} left the sieve`); }
  assert.ok(sieve.pileHeight(stones) < full * 0.25); assert.deepEqual(run().stones.y, stones.y);
});
test('at most one year runs off the top of any river board, because only one number is written there', async () => {
  const all = JSON.parse(await readFile(`public${packed.river.flows}`, 'utf8')); assert.equal(Object.keys(all).length, 152);
  for (const [id, flow] of Object.entries(all)) { const { top, most } = rivers.readRiver(flow), over = flow.filter(row => row[1] > top); assert.ok(over.length <= 1 && over.every(row => row[0] === most[0]), `${id}: ${JSON.stringify(over)}`); }
});
test('the river compares the middle years the file gives, and never draws a missing year as dry', async () => {
  const rows = (await csv('public/data/kansas-river-flow/v1/gauge_annual_flow.csv')).filter(row => row.site_no === '07139000').map(row => [Number(row.water_year), Number(row.mean_cfs)]), found = rivers.readRiver(packed.river.first.years);
  near(found.then.usual, mid(rows.filter(([year]) => year < 1970).map(row => row[1])), 1e-9); near(found.now.usual, mid(rows.filter(([year]) => year >= 1990).map(row => row[1])), 1e-9); assert.equal(rivers.cfs(found.then.usual), '104'); assert.equal(rivers.cfs(found.now.usual), '0.3'); assert.deepEqual([rivers.poolTime(found.then.usual), rivers.poolTime(found.now.usual)], ['14 minutes', '3 days']);
  const parts = rivers.runs(packed.river.first.years); assert.deepEqual(parts.map(part => [part[0][0], part.at(-1)[0]]), [[1923, 1969], [1987, 2025]]);
  assert.equal(packed.river.gauges.length, 152); assert.deepEqual(plainGauge('MARAIS DES CYGNES R NR KS-MO ST LINE, KS'), { river: 'Marais des Cygnes River', where: 'near Kansas-Missouri state line' }); assert.deepEqual(plainGauge('ARKANSAS R AT GARDEN CITY, KS'), { river: 'Arkansas River', where: 'at Garden City' });
});
test('luck deals the years in runs of five, and the climb matches a second calculation', async () => {
  const years = [2001, 2002, 2003, 2004, 2005, 2006], values = [5, 1, 1, 9, 7, 7], rank = [3, 1.5, 1.5, 6, 4.5, 4.5]; assert.deepEqual(luck.ranks(values), rank.map(value => value - 1)); near(luck.climb(years, values), correlation([1, 2, 3, 4, 5, 6], rank), 1e-12);
  const flow = packed.river.first.years, wrong = rivers.wrongRivers(flow), found = rivers.readRiver(flow), line = rivers.reachFor(wrong); assert.equal(wrong.length, 2000); assert.ok(Math.abs(found.steady) > line, 'luck rarely changes a river this steadily'); assert.ok(rivers.reachFor(wrong, 5) > line, 'more rivers give luck more chances');
  // Runs keep luck strong: dealt one year at a time, the same river would look surer than it should.
  const single = Array.from({ length: 1000 }, (_, i) => Math.abs(correlation(flow.map(row => row[0]), luck.shuffle(luck.ranks(flow.map(row => row[1])), luck.dice(i))))); assert.ok(line > luck.luckReach(single));
});
test('the storm counter says 213 to 824 for the weakest and 163 to 90 for the rest, straight from the tracks', async () => {
  const name = (await readdir('public/labs-data')).find(item => item.startsWith('tornado-tracks-')), { data } = await json(`public/labs-data/${name}`), count = (from, ratings) => data.records.filter(row => row.year >= from && row.year < from + 10 && ratings.includes(row.rating)).length, strong = ['F/EF2', 'F/EF3', 'F/EF4', 'F/EF5'], all = storms.decades(packed.storms), decade = from => all.find(item => item.from === from);
  assert.deepEqual([count(1950, ['F/EF0']), count(2000, ['F/EF0'])], [213, 824]); assert.deepEqual([decade(1950).ratings[0], decade(2000).ratings[0]], [213, 824]); assert.deepEqual([count(1950, strong), count(2000, strong)], [163, 90]); assert.deepEqual([storms.countIn(decade(1950), 2), storms.countIn(decade(2000), 2)], [163, 90]);
  assert.equal(all.reduce((sum, item) => sum + storms.countIn(item, 0), 0), data.records.length); assert.equal(decade(2020).whole, false); assert.equal(storms.stormWords(packed.storms, 2).title, 'Now the record says fewer');
  for (const file of ['storms.tsx', 'storms-paint.ts', 'storms-model.ts', 'tool-facts.ts', 'storms.generated.json']) assert.doesNotMatch(await readFile(`app/field-lab/${file}`, 'utf8'), /death|killed|injur|fatal/i, file);
});
test('the four tools\' facts fit in under 20 words, and "Take the data" holds every row used', async () => {
  const short = fact => assert.ok(facts.words(fact.sentence) < 20, fact.sentence), flows = await json(`public${packed.river.flows}`);
  for (const level of packed.microscope.levels) short(toolFacts.microscopeFact(level, { grains: 10, runs: [] })); for (const size of quakes.SIZES) short(toolFacts.quakeFact(packed.seismograph, size, quakes.reaching(packed.seismograph, size))); for (const least of storms.LEVELS) short(toolFacts.stormFact(packed.storms, least)); for (const gauge of packed.river.gauges) short(toolFacts.riverFact(gauge, rivers.readRiver(flows[gauge.id]), true, 0.4));
  const level = scope.levelAt(packed.microscope, 1540); assert.equal(rows(toolFacts.microscopeTable(packed.microscope, level, scope.deal(level, 1))).length, 501); const shaken = rows(toolFacts.quakeTable(packed.seismograph, 3.5)); assert.equal(shaken.length, 984); assert.equal(shaken.filter(row => row[3] === 'yes').length, 75);
  const gauge = packed.river.gauges.find(item => item.id === '07139000'), flow = rows(toolFacts.riverTable(packed.river, gauge, packed.river.first.years, rivers.readRiver(packed.river.first.years))); assert.equal(flow.length, 87); assert.equal(flow.some(row => row[2] === '1975'), false); const counted = rows(toolFacts.stormTable(packed.storms, 2)); assert.equal(counted.length, 77); assert.equal(counted.slice(1).reduce((sum, row) => sum + Number(row[8]), 0), 714);
});

// ---- The Loom ----
const loom = await deep('app/field-lab/loom-model.ts'), loomFacts = await deep('app/field-lab/loom-facts.ts'), loomFile = await json('app/field-lab/loom.generated.json'), bench = Object.fromEntries(await Promise.all(loomFile.places.map(async ([id]) => [id, await json(`public${loomFile.folder}/${id}.json`)])));

const everyPair = function* () { for (const [id, place] of Object.entries(bench)) for (const [i, a] of THINGS.entries()) for (const b of THINGS.slice(i + 1)) if (apart(a, b)) { const woven = loom.weave(place, a.id, b.id); if (woven) yield { id, place, a, b, woven }; } };

test('the Loom holds what the published files give, for Kansas and all 105 counties', async () => {
  const { files, index } = await buildLoom(); assert.deepEqual(loomFile, index); assert.equal(files.length, 106); for (const [id, text] of files) assert.equal(await readFile(`public${index.folder}/${id}.json`, 'utf8'), text); assert.equal((await readdir(`public${index.folder}`)).length, 106);
  for (const place of Object.values(bench)) for (const { values } of Object.values(place.things)) { assert.ok(values.filter(value => value !== null).length >= ENOUGH); assert.ok(values.every(value => value === null || Number.isFinite(value))); }
});
test('every value on the Loom matches its source, read a second way', async () => {
  // Each check walks what is on the Loom and looks the source up again; nothing here comes from the script that packed it.
  const look = async (path, key, value) => new Map((await csv(`public/data/${path}`)).map(row => [key(row), value(row) === '' ? null : Number(value(row))])), seen = new Set();
  const check = (thing, skip, wanted, by) => { let count = 0; for (const [id, place] of Object.entries(bench)) { const record = place.things[thing]; if (!record || skip(id)) continue; record.values.forEach((value, i) => { const real = wanted(id, record.from + i); if (value === null) assert.ok(real === null || real === undefined || Number.isNaN(real), `${thing} ${id} ${record.from + i} is missing here but not in the source`); else { near(value, real, by); count++; } }); } assert.ok(count > 0, thing); seen.add(thing); };
  const state = id => id === '20', county = id => id !== '20', never = () => false, key = row => `${row.fips ?? row.county_fips} ${row.year}`;
  for (const [thing, field, sign, by] of [['rain-year', 'precip_in', 1, 0.051], ['heat-summer', 'temp_summer_mean_f', 1, 0.051], ['drought', 'pdsi_mean', -1, 0.0051]]) { const source = await look('kansas-county-climate/v1/county_climate_annual.csv', key, row => row[field]); check(thing, state, (id, year) => { const value = source.get(`${id} ${year}`); return value === null || value === undefined ? null : sign * value; }, by); }
  const area = new Map((await csv('public/data/kansas-county-farms/v1/county_farms.csv')).map(row => [row.fips, row.district])), weather = new Map((await csv('public/data/kansas-weather-twin/v1/kansas_monthly_weather.csv')).map(row => [`${row.area} ${row.year}-${row.month}`, row])), month = (id, year, number, field) => { const row = weather.get(`${id === '20' ? 'Kansas' : area.get(id)} ${year}-${number}`); return row && row[field] !== '' ? Number(row[field]) : NaN; };
  const add = (...list) => list.reduce((a, b) => a + b, 0), rain = (id, y, list) => add(...list.map(([back, m]) => month(id, y - back, m, 'precipitation_in'))), warm = (id, y, list) => add(...list.map(([back, m]) => month(id, y - back, m, 'mean_temperature_f'))) / list.length;
  check('rain-winter', never, (id, y) => rain(id, y, [[1, 10], [1, 11], [1, 12], [0, 1], [0, 2], [0, 3], [0, 4]]), 0.051); check('rain-summer', never, (id, y) => rain(id, y, [[0, 6], [0, 7], [0, 8]]), 0.051); check('warm-winter', never, (id, y) => warm(id, y, [[1, 12], [0, 1], [0, 2]]), 0.051);
  check('m-rain', never, (id, m) => month(id, 2020 + Math.floor(m / 12), m % 12 + 1, 'precipitation_in'), 0.0051); check('m-warmth', never, (id, m) => month(id, 2020 + Math.floor(m / 12), m % 12 + 1, 'mean_temperature_f'), 0.051);
  const crops = await csv('public/data/kansas-county-crops/v1/county_crop_years.csv'); for (const [thing, names] of [['wheat', ['wheat', 'winter_wheat']], ['corn', ['corn']], ['sorghum', ['sorghum']], ['soybeans', ['soybeans']]]) { const source = new Map(crops.filter(row => names.includes(row.crop) && row.yield_bu_per_acre !== '').map(row => [`${row.county_fips} ${row.year}`, Number(row.yield_bu_per_acre)])); check(thing, state, (id, y) => source.get(`${id} ${y}`), 0.051); }
  const statewide = new Map((await csv('public/data/kansas-statewide-crops/v1/kansas_crops_since_1866.csv')).map(row => [`${row.crop.replace('winter_', '')} ${row.year}`, row.yield_bushels_per_acre])); for (const crop of ['wheat', 'corn', 'sorghum', 'soybeans']) check(crop, county, (_, y) => Number(statewide.get(`${crop} ${y}`) || NaN), 0.051);
  const cattle = await look('kansas-county-cattle/v1/county_cattle_years.csv', key, row => row.all_cattle_head); check('cattle', never, (id, y) => cattle.get(`${id} ${y}`), 0.5); const homes = await look('kansas-county-housing-permits/v1/county_permit_years.csv', key, row => row.units_total); check('homes', never, (id, y) => homes.get(`${id} ${y}`), 0.5);
  const flow = await look('kansas-river-flow/v1/gauge_annual_flow.csv', row => `${row.site_no} ${row.water_year}`, row => row.mean_cfs); check('river', never, (id, y) => flow.get(`${/gauge (\d+)$/.exec(bench[id].things.river.at)[1]} ${y}`), 0.051);
  const wells = new Map((await csv('public/data/kansas-groundwater-levels/v1/wells.csv')).map(row => [`well ${row.name || row.site_id} ${row.county_fips}`, row.site_id])), depth = await look('kansas-groundwater-levels/v1/winter_levels.csv', row => `${row.site_id} ${row.winter}`, row => row.depth_ft); check('well', never, (id, y) => { const value = depth.get(`${wells.get(`${bench[id].things.well.at} ${id}`)} ${y}`); return value === undefined || value === null ? null : -value; }, 0.051);
  const growth = (source, id, y) => { const now = source.get(`${id} ${y}`), was = source.get(`${id} ${y - 1}`); return now === undefined || now === null || !was ? NaN : (now - was) / was * 100; };
  for (const [thing, path, field, keep] of [['growth', 'kansas-county-population-estimates/v1/county_population_years.csv', 'population', () => true], ['older', 'kansas-county-age/v1/county_age_summary_years.csv', 'age_65_plus', () => true], ['income', 'kansas-county-income/v2/county_income_years.csv', 'median_household_income', () => true], ['jobs', 'kansas-county-jobs/v1/county_sector_years.csv', 'employees', row => row.naics === 'total']]) { const source = new Map((await csv(`public/data/${path}`)).filter(row => keep(row) && row[field] !== '').map(row => [`${row.county_fips} ${row.year}`, Number(row[field])])); check(thing, state, (id, y) => growth(source, id, y), 0.0051); }
  const extension = (await readdir('public/labs-data-extension')).find(name => name.startsWith('energy-shift')), energy = (await json(`public/labs-data-extension/${extension}`)).data.records; for (const [thing, code] of [['home-energy', 'SEDS.TERCB.KS.A'], ['oil', 'SEDS.PAPRB.KS.A']]) { const source = new Map(energy.filter(row => row.seriesId === code).map(row => [`20 ${row.year}`, row.value === null ? null : Number(row.value)])); check(thing, never, (id, y) => growth(source, id, y), 0.0051); }
  const tracks = (await json(`public/labs-data/${(await readdir('public/labs-data')).find(name => name.startsWith('tornado-tracks'))}`)).data.records; check('tornadoes', never, (_, y) => tracks.filter(row => row.year === y).length, 0);
  // The daily records, averaged again by month. A month with fewer than 20 good days stays empty.
  const daily = async (folder, start) => json(`public/science-data/${folder}/${(await readdir(`public/science-data/${folder}`)).find(name => name.startsWith(start))}`), monthly = (list, m) => { const good = list.filter(([date, value]) => value !== null && value !== '' && (Number(date.slice(0, 4)) - 2020) * 12 + Number(date.slice(5, 7)) - 1 === m).map(([, value]) => Number(value)); return good.length < 20 ? NaN : add(...good) / good.length; };
  const air = await daily('daily-air-quality', 'kansas-'); check('m-air', never, (id, m) => monthly(air.dates.map((date, i) => [date, air.counties.find(item => item.id === id).values[i]?.[0] ?? null]), m), 0.051);
  const sun = { 20057: await daily('sunlight', 'dodge-city'), 20177: await daily('sunlight', 'topeka'), 20173: await daily('sunlight', 'wichita') }; check('m-sun', never, (id, m) => monthly(sun[id].records.map(row => [row.date, row.allSky === null || row.allSky < 0 ? null : row.allSky]), m), 0.0051);
  const soil = { 20109: await daily('soil-profile', '03067'), 20161: await daily('soil-profile', '53974') }; for (const [thing, field, by] of [['m-wet', 'moisture', 0.00051], ['m-soil', 'temperature', 0.051]]) check(thing, never, (id, m) => monthly(soil[id].records.map(row => { const value = row[field][soil[id].depthsCm.indexOf(10)]; return [row.date, value === null || value === undefined || value === '' || Number(value) <= -99 ? null : Number(value)]; }), m), by);
  assert.deepEqual([...seen].sort(), THINGS.map(thing => thing.id).sort());
});
// Spearman's match worked out from scratch: the slow curve by orthogonal polynomials instead of elimination, places by counting, then the plain correlation.
function secondMatch(threads, clock) {
  const left = field => {
    if (clock === 'month') return threads.map(one => { const same = threads.filter(other => other.at % 12 === one.at % 12); return one[field] - same.reduce((sum, other) => sum + other[field], 0) / same.length; });
    let rest = threads.map(thread => thread[field]); const base = []; for (const power of [0, 1, 2]) { let shape = threads.map(thread => ((thread.at - 1960) / 40) ** power); for (const old of base) { const by = shape.reduce((sum, value, i) => sum + value * old[i], 0); shape = shape.map((value, i) => value - by * old[i]); } const size = Math.hypot(...shape); shape = shape.map(value => value / size); base.push(shape); const by = rest.reduce((sum, value, i) => sum + value * shape[i], 0); rest = rest.map((value, i) => value - by * shape[i]); } return rest;
  }, places = list => list.map(one => list.filter(other => other < one - 1e-9).length + list.filter(other => Math.abs(other - one) <= 1e-9).length / 2);
  return correlation(places(left('a')), places(left('b')));
}
test('every pair in every place gives the match a second calculation gives', () => {
  let pairs = 0; for (const { a, woven } of everyPair()) { near(woven.match, secondMatch(woven.threads, a.clock), 1e-6); assert.ok(woven.threads.length >= ENOUGH); pairs++; } assert.ok(pairs > 5000, String(pairs));
});
test('the index knows which pairs can be woven, and things that share a record never can', () => {
  for (const [id, , pairs] of loomFile.places) for (const [i, a] of THINGS.entries()) for (const b of THINGS.slice(i + 1)) { const can = loom.whyNot(pairs, a, b) === ''; assert.equal(can, apart(a, b) && loom.weave(bench[id], a.id, b.id) !== null, `${id} ${a.id} ${b.id}`); assert.equal(can, loom.whyNot(pairs, b, a) === ''); }
  const by = id => THINGS.find(thing => thing.id === id); for (const [a, b] of [['rain-year', 'rain-summer'], ['drought', 'rain-winter'], ['drought', 'heat-summer'], ['growth', 'older'], ['wheat', 'm-rain']]) assert.equal(apart(by(a), by(b)), false, `${a} ${b}`);
});
test('the first test on the Loom reads the same every time, and more tests raise the line luck can reach', () => {
  const place = bench[loomFile.first.id], a = loom.thingOf('heat-summer'), b = loom.thingOf('corn'), woven = loom.weave(place, a.id, b.id), wrong = loom.wrongWeaves(woven, 'year'), reach = loom.reachFor(wrong, 1), found = loom.findingOf(woven, a, b, reach);
  near(woven.match, -0.68, 0.005); near(reach, 0.25, 0.03); assert.equal(found.answer, 'opposite'); assert.equal(found.words, 'Of the 22 years with the most summer heat for their time, corn was above its own trend in only 3.'); assert.ok(loom.reachFor(wrong, 20) > reach + 0.05); assert.equal(wrong.filter(value => value >= 0.68).length, 0);
});
test('luck is not fooled: with one record turned back to front, about 1 test in 20 passes', () => {
  // Turning the years around keeps every slow swing and breaks any real link, so whatever still passes is luck.
  let hits = 0, tests = 0, turn = 0; for (const { a, woven } of everyPair()) { if (turn++ % 13) continue; const last = woven.threads.length - 1, turned = { ...woven, threads: woven.threads.map((thread, i) => ({ ...thread, bLeft: woven.threads[last - i].bLeft, bPlace: woven.threads[last - i].bPlace })) }; tests++; if (Math.abs(correlation(turned.threads.map(thread => thread.aPlace), turned.threads.map(thread => thread.bPlace))) > loom.reachFor(loom.wrongWeaves(turned, a.clock, 300))) hits++; }
  assert.ok(tests > 400); assert.ok(hits / tests < 0.09, `${hits} of ${tests}`);
});
test('the Loom’s facts fit in under 20 words, say only what was found, and its table holds every row', () => {
  for (const { place, a, b, woven } of everyPair()) for (const clear of [true, false]) { const found = { ...loom.findingOf(woven, a, b, clear ? 0 : 1) }, { sentence, source } = loomFacts.loomFact(place, a, b, woven, found, 0.2, 1); assert.ok(sentence.split(/\s+/).length < 20, sentence); assert.ok(source.includes(a.source)); if (!clear) assert.match(sentence, /no clear link/); }
  const place = bench['20075'], a = loom.thingOf('well'), b = loom.thingOf('wheat'), woven = loom.weave(place, 'well', 'wheat'), lines = rows(loomFacts.loomTable(place, a, b, woven, '/x.json')); assert.equal(lines.length, woven.threads.length + 1); lines.slice(1).forEach((line, i) => { assert.equal(line[0], String(woven.threads[i].at)); assert.equal(Number(line[2]), 0 - woven.threads[i].a); assert.equal(Number(line[3]), woven.threads[i].b); });
});
test('the towns’ first digits are counted straight from the census file', async () => {
  const all = (await csv('public/data/kansas-places/v1/place_population.csv')).filter(row => Number(row.population) > 0); assert.equal(all.length, 7312); loomFile.towns.digits.forEach((count, i) => assert.equal(count, all.filter(row => row.population.startsWith(String(i + 1))).length)); loomFile.towns.latest.forEach((count, i) => assert.equal(count, all.filter(row => row.year === '2020' && row.population.startsWith(String(i + 1))).length));
  const { sentence } = loomFacts.townsFact(loomFile.towns); assert.match(sentence, /30 in 100 start with 1 and 4 with 9/); assert.ok(sentence.split(/\s+/).length < 20); assert.equal(rows(loomFacts.townsTable(loomFile.towns)).length, 10);
});
test('the Loom’s links open the same test and refuse anything else', () => {
  for (const state of [{ tool: 'loom', place: '20139', a: 'heat-summer', b: 'corn' }, { tool: 'loom', place: '20', a: 'm-rain', b: 'm-warmth' }, { tool: 'loom', spool: 'towns' }]) { assert.deepEqual(lab.readLab(lab.labSearch(state)), { tool: 'loom', state }); assert.deepEqual(validateInvestigationState('field-lab', state), state); assert.deepEqual(Object.keys(currentSourceBindings('field-lab', state)), ['field-lab-loom']); }
  for (const search of ['?tool=loom', '?tool=loom&place=20139', '?tool=loom&place=9&with=corn.wheat', '?tool=loom&place=20139&with=corn.corn', '?tool=loom&spool=crime']) assert.deepEqual(lab.readLab(search), { tool: 'loom', state: null }); for (const thing of THINGS) assert.match(thing.id, /^[a-z-]{3,16}$/);
});
test('every dataset, atlas record and lab page is in the list, and what the brief leaves out stays out', async () => {
  const covered = EVERY_DATASET.flatMap(([, list]) => list.flatMap(row => row.covers.split(' ').filter(Boolean))), wanted = [];
  for (const folder of await readdir('public/data')) wanted.push(`data:${folder}`); for (const folder of await readdir('public/science-data')) wanted.push(`science:${folder}`); for (const family of RECORD_FAMILIES) for (const story of family.members) wanted.push(`record:${story.id}`);
  for (const entry of await readdir('app/labs', { withFileTypes: true })) if (entry.isDirectory() && (await readdir(`app/labs/${entry.name}`)).some(name => /^page\.(tsx|jsx)$/.test(name))) wanted.push(`lab:/labs/${entry.name}`);
  assert.deepEqual([...covered].sort(), wanted.sort()); for (const [, list] of EVERY_DATASET) for (const row of list) { assert.ok(row.note.endsWith('.'), row.name); assert.ok(row.page.startsWith('/')); }
  assert.equal(await readFile('docs/field-lab-datasets.md', 'utf8'), printList()); assert.doesNotMatch(JSON.stringify([THINGS, Object.values(bench).map(place => Object.keys(place.things))]), /crime|prison|jail|poverty|insur|death|injur|damage|treat(y|ies)|burial|sacred/i);
});

// ---- After the answer ----
test('the stones that are left each get a place of their own inside the sieve', async () => {
  const sieve = await deep('app/field-lab/seismograph-stones.ts'), sizes = packed.seismograph.quakes.map(quake => quake[1]);
  for (const [least, wide, high, under] of [[4, 330, 130, 36], [4, 980, 440, 36], [3.5, 330, 220, 0], [4.5, 330, 120, 36]]) {
    const stones = sieve.makeStones(sizes, wide, high); sizes.forEach((size, i) => { if (size < least) stones.out[i] = 2; }); const { seats } = sieve.spread(stones, wide, high, under), all = [...seats.values()];
    assert.equal(seats.size, quakes.reaching(packed.seismograph, least)); for (const [x, y, r] of all) assert.ok(x - r >= 0 && x + r <= wide && y - r >= 0 && y + r + under <= high + 1, `${least}: ${x} ${y} ${r}`);
    all.forEach(([x, y, r], i) => all.slice(i + 1).forEach(([a, b, c]) => assert.ok(Math.hypot(x - a, y - b) >= r + c, 'two stones overlap')));
  }
});
test('the luck pile fills its picture on a phone and on a wide screen, and never runs over the top', async () => {
  const { heapShape } = luck, wrong = rivers.wrongRivers(packed.river.first.years);
  for (const [wide, high] of [[350, 200], [350, 160], [1090, 480], [1290, 390]]) { const { bins, across, tall } = heapShape(wrong, wide, high), most = new Array(bins).fill(0); for (const value of wrong) most[Math.min(bins - 1, Math.floor(value * bins))]++; assert.ok(Math.abs(Math.ceil(Math.max(...most) / across) * wide / bins / across - tall) < 1e-9, `${wide}x${high}: ${bins} ${across} ${tall}`); assert.ok(tall <= high * 0.76 && tall > high * 0.4, `${wide}x${high}: ${tall}`); }
});
test('every next step opens a tool with records behind it', async () => {
  const steps = await deep('app/field-lab/next-step.ts'), loomModel = await deep('app/field-lab/loom-model.ts'), bench = await json('app/field-lab/loom.generated.json'), map = await json('app/arrive/kansas.generated.json'), index = id => bench.places.find(item => item[0] === id);
  const opens = goal => { if ('county' in goal) return assert.ok(steps.middleOf(map, goal.county), goal.county); assert.deepEqual(lab.readLab(lab.labSearch(goal)).state, goal); if (goal.tool === 'loom') assert.ok(loomModel.hasBoth(index(goal.place)[2], goal.a, goal.b), JSON.stringify(goal)); if (goal.tool === 'river') assert.ok(packed.river.gauges.some(item => item.id === goal.gauge)); };
  for (const [a, b] of [['warm-winter', 'wheat'], ['heat-summer', 'corn'], ['rain-year', 'tornadoes']]) opens({ tool: 'loom', place: '20', a, b });
  const real = globalThis.fetch; globalThis.fetch = async path => new Response(await readFile(`public${path}`));
  try { let rain = 0; for (const gauge of packed.river.gauges) { const { to } = await steps.afterRiver(gauge); opens(to); if ('tool' in to) rain++; } assert.ok(rain > 20, `${rain} rivers lead to their own rain`); } finally { globalThis.fetch = real; }
  for (const [id, name, pairs] of bench.places) { const place = await json(`public${bench.folder}/${id}.json`); for (const a of Object.keys(place.things)) for (const b of Object.keys(place.things)) if (a < b && loomModel.hasBoth(pairs, a, b)) opens(steps.afterWeave(loomModel.thingOf(a), loomModel.thingOf(b), name, place.things.river).to); }
  const { gauge, miles } = await steps.nearestRiver(map, -100.87, 37.96); assert.equal(gauge.id, '07139000'); assert.ok(miles < 3, `${miles}`);
});
