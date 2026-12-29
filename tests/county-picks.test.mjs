// The facts on a county's first screen: one written rule for all 105 counties (app/county-picks.ts, docs/county-arrival.md).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

const native = createRequire(import.meta.url), cache = new Map();
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) return { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) };
  const modules = {}, exports = {};
  cache.set(path, exports);
  const code = ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023, esModuleInterop: true } }).outputText;
  for (const [, name] of code.matchAll(/require\("([^"]+)"\)/g)) {
    if (!name.startsWith('.')) { modules[name] = native(name); continue; }
    const file = new URL(name, new URL(path, 'file:///')).pathname.slice(1);
    modules[name] = await load(/\.(json|mjs|ts)$/.test(file) ? file : `${file}.ts`);
  }
  new Function('exports', 'require', code)(exports, name => modules[name] ?? assert.fail(name));
  return exports;
}
const { countyPicks, since, against } = await load('app/county-picks.ts'), { COUNTY_PAGES } = await load('app/county-pages.ts');
const { sparkPath } = await load('app/counties/spark-path.ts');
const { COUNTY_TOPICS, topicSections, topicHolds } = await load('app/counties/county-topics.ts'), { countyClimate } = await load('app/kansas-county-climate.ts');
const { facts } = JSON.parse(await readFile('app/county-arrival.generated.json', 'utf8')), headline = fips => facts[fips].figure ?? facts[fips].kind;
const TOPICS = ['weather', 'water', 'farms', 'people', 'ground', 'history'];

test('all 105 counties get five or six facts, in the order of the topics, each leading to a section the county has', () => {
  assert.equal(COUNTY_PAGES.length, 105);
  for (const { fips, name } of COUNTY_PAGES) {
    const picks = countyPicks(fips, headline(fips));
    assert.ok(picks.length === 5 || picks.length === 6, `${name}: ${picks.length}`);
    assert.equal(new Set(picks.map(pick => pick.id)).size, picks.length, `${name} repeats a record`);
    const order = picks.map(pick => TOPICS.indexOf(pick.topic)); assert.deepEqual(order, order.toSorted((a, b) => a - b), name);
    for (const pick of picks) {
      assert.ok(topicSections(pick.topic, fips).some(([id]) => id === pick.section), `${name}: ${pick.section}`);
      assert.ok(pick.line.filter(value => value !== null).length > 1, `${name}: ${pick.id} has a change over time to draw`);
      assert.ok(pick.at.length === pick.line.length && pick.at.every((year, i) => !i || year > pick.at[i - 1]) && pick.show && pick.unit && pick.change, `${name}: ${pick.id}`);
      assert.doesNotMatch([pick.show, pick.unit, pick.change, pick.place].join(' '), /NaN|undefined|null|Infinity/, `${name}: ${pick.id}`);
    }
  }
});

test('nothing hard about a county is ever picked to set it apart', async () => {
  const ids = new Set(COUNTY_PAGES.flatMap(({ fips }) => countyPicks(fips).map(pick => pick.id)));
  for (const id of ids) assert.doesNotMatch(id, /pov|income|insur|crime|death|storm|damage|drought|disaster/);
  assert.doesNotMatch((await readFile('app/county-picks.ts', 'utf8')).split('\n').filter(line => line.startsWith('import')).join('\n'), /poverty|income|insurance|crime|storms|drought/, 'their tables are not even read');
});

test('the first screen does not tell its large sentence again', () => {
  const none = COUNTY_PAGES.filter(({ fips }) => headline(fips) === 'people').map(({ fips }) => countyPicks(fips, 'people'));
  assert.ok(none.length); for (const picks of none) assert.ok(!picks.some(pick => pick.id === 'people' || pick.id === 'peak'));
  for (const { fips, name } of COUNTY_PAGES) { const ids = countyPicks(fips, headline(fips)).map(pick => pick.id); assert.ok(!(ids.includes('people') && ids.includes('peak')), `${name} counts its people twice`); }
});

test('the record shown is the one where the county stands farthest from the middle', () => {
  // Weather worked out here a second time, straight from the climate records.
  const mean = row => row.slice(-30).reduce((sum, value) => sum + value, 0) / 30;
  const far = key => { const all = COUNTY_PAGES.map(({ fips }) => mean(countyClimate(fips)[key])); return all.map(value => { const above = all.filter(other => other > value).length, same = all.filter(other => other === value).length; return Math.abs(1 - 2 * (above + (same - 1) / 2) / 104); }); };
  const rain = far('precip'), warmth = far('temp');
  COUNTY_PAGES.forEach(({ fips, name }, i) => assert.equal(countyPicks(fips).find(pick => pick.topic === 'weather').id, warmth[i] > rain[i] + 1e-9 ? 'warmth' : 'rain', name));
});

test('a change over time is said in plain words, and a start from nothing is not a percentage', () => {
  assert.equal(since(88, 100, '1980'), 'Down 12% since 1980'); assert.equal(since(300, 100, '1980'), '3 times its 1980 figure'); assert.equal(since(101, 100, '1980'), 'About the same as in 1980'); assert.equal(since(5, 0, '1980'), 'None in 1980');
  assert.equal(against(82, 100, '1926–1935'), '18% below the 1926–1935 average'); assert.equal(against(330, 100, '1926–1935'), '3.3 times the 1926–1935 average');
});

test('the six topics hold every section of the page once, and leave out those a county has no data for', async () => {
  const listed = Object.values(COUNTY_TOPICS).flat().map(([id]) => id); assert.deepEqual(Object.keys(COUNTY_TOPICS), TOPICS); assert.equal(new Set(listed).size, listed.length); assert.equal(listed.length, 21);
  assert.equal(topicHolds('farms', '20191'), 'Farms, crops and cattle');
  const page = await readFile('app/counties/county-page.tsx', 'utf8'), found = [...page.matchAll(/<CountyTopic id="(\w+)"/g)].map(([, id]) => id); assert.deepEqual(found, TOPICS);
  for (const { fips } of COUNTY_PAGES) for (const topic of TOPICS) assert.ok(topicSections(topic, fips).length, `${fips} ${topic}`);
});

test('a small line keeps its years in proportion, and breaks where years are missing', () => {
  assert.equal(sparkPath([0, 5, 10, 10], [1960, 1970, 1980, 1981]), 'M0.0 22.0L47.6 12.0L95.2 2.0L100.0 2.0', 'a census step takes ten times the room of a year');
  assert.equal(sparkPath([0, 10, 0, 10], [1900, 1901, 1913, 1914]).match(/M/g).length, 2, 'twelve missing years are not drawn over');
  assert.equal(sparkPath([1, null, 1], [1, 2, 3]), 'M0.0 12.0M100.0 12.0');
  const people = countyPicks('20191').find(pick => pick.id === 'people'); assert.equal(people.at[0], 1860); assert.ok(sparkPath(people.line, people.at).split('L').length > 40);
});

test('an old answer about alerts never says that there is none', async () => {
  const code = await readFile('app/counties/county-now.tsx', 'utf8');
  assert.ok(code.indexOf('alerts.failed ? "Weather alerts aren’t available') < code.indexOf('"No weather alert names this county."'));
});
