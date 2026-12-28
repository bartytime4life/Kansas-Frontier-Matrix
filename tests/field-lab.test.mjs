import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import ts from 'typescript';
import * as lab from '../app/field-lab/lab-state.mjs';
import { currentSourceBindings, validateInvestigationState } from '../app/labs/investigation-state.mjs';
import { buildFieldLab } from '../scripts/prepare-field-lab.mjs';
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
  for (const [, name] of code.matchAll(/require\("(\.[^"]+)"\)/g)) modules[name] = await deep(`${new URL(name, new URL(path, 'file:///')).pathname.slice(1)}.ts`);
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
  for (const state of [{ tool: 'drill', at: '-100.9413,38.453' }, { tool: 'rain', crop: 'corn', from: 11, to: 13 }, { tool: 'microscope', depth: 1540, deal: 2 }, { tool: 'seismograph', size: 3.5 }, { tool: 'river', gauge: '07139000' }, { tool: 'storms' }]) { assert.deepEqual(lab.readLab(lab.labSearch(state)), { tool: state.tool, state }); assert.deepEqual(validateInvestigationState('field-lab', state), state); assert.equal(Object.keys(currentSourceBindings('field-lab', state)).length, 1); }
  assert.deepEqual(lab.readLab(''), { tool: null, state: null }); assert.equal(lab.readLab('?tool=<b>').tool, null); assert.equal(lab.readLab('?tool=rain&months=9-2').state, null); assert.equal(lab.readLab('?tool=drill&at=1e9,2').state, null);
  for (const bad of [null, { tool: 'rain' }, { tool: 'rain', crop: 'oats', from: 1, to: 2 }, { tool: 'drill', at: '1,2', extra: 1 }, { tool: 'microscope', depth: 5, deal: 1 }, { tool: 'seismograph', size: 9 }, { tool: 'river', gauge: '../x' }, { tool: 'storms', year: 1 }]) assert.throws(() => validateInvestigationState('field-lab', bad));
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
