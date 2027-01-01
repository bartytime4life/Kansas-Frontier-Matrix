// A yearly table moves on in one step. This fails when something that names a year was left behind: a table made from
// another, a period typed into a page, or the time slider. What to run: docs/adding-a-year.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import ts from 'typescript';

const json = async path => JSON.parse(await readFile(path, 'utf8'));
const table = name => json(`app/kansas-${name}.generated.json`);
const names = ['county-climate', 'county-storms', 'county-earthquakes', 'county-population', 'county-age', 'county-income', 'county-jobs', 'county-housing', 'county-insurance', 'county-cattle', 'river-flow', 'groundwater'];
const years = Object.fromEntries(await Promise.all(names.map(async name => [name, (await table(name)).source.years])));
const crops = await json('app/labs/harvest-since-1866/crops.json'), ledger = (await import('../app/labs/harvest-history/harvest-model.mjs')).HARVEST_YEARS;
const oil = await json('app/labs/black-gold/oil-gas.json'), fires = (await json('app/labs/flint-hills-fires/flint-hills-fires.json')).years.map(row => row.year), rain = await json('app/field-lab/rain.generated.json');
const { PERIODS } = await import('../app/labs/tornado-season/season-model.mjs');
const source = async path => (await readFile(path, 'utf8')).replace(/^\s*(?:\/\/|\/?\*).*$/gm, '').replace(/(\s)\/\/ .*$/gm, '$1');
const constant = async (path, name) => { const exports = {}; new Function('exports', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exports); return exports[name]; };
const span = (first, last) => `${first}–${last}`;

test('tables made from a released table carry the same last year', async () => {
  const people = years['county-population'][1];
  assert.equal(years['county-age'][1], people, 'the age groups and the head counts are for the same July');
  for (const county of Object.values((await json('app/county-facts.generated.json')).counties)) assert.equal(county.population.year, people, `${county.name}: run scripts/prepare-county-pages.mjs`);
  assert.equal((await json('server/kansas-county-facts.generated.json')).estimate, `${people}-07-01`, 'the chat: run scripts/prepare-chat-county-facts.mjs');
  assert.equal((await json('app/county-arrival.generated.json')).figures.people.year, people, 'the county openings: run scripts/prepare-county-facts.mjs');
  assert.equal((await json('app/field-lab/storms.generated.json')).last, PERIODS.find(period => period.id === 'all').to, 'the storm counter and the tornado season');
  assert.equal(await constant('app/light-table-years.ts', 'LAST_YEAR'), years['county-earthquakes'][1], 'the Light Table plays to the last whole year of earthquakes');
});

test('the crop pages agree on the last harvest', async () => {
  const last = crops.years[1], csv = (await readFile('public/data/kansas-statewide-crops/v1/kansas_crops_since_1866.csv', 'utf8')).trim().split('\n').at(-1);
  assert.equal(Number(csv.split(',')[0]), last, 'the download ends with the page');
  assert.ok(last >= (await table('county-crops')).source.last, 'the counties are never ahead of the state');
  assert.ok(last >= ledger.at(-1) && last >= rain.last, 'nor are the harvest ledger and the Rain Window');
});

test('no page has a period typed into it that its own table has left behind', async () => {
  // Every period that is typed by hand and ends with a table's last year, and where that year comes from.
  const typed = {
    'app/labs/record-catalog.mjs': [span(...crops.years), span(...oil.years), span(fires[0], fires.at(-1))],
    'app/science/labs-front.tsx': [span(1950, PERIODS.find(period => period.id === 'all').to)],
    'app/labs/tornado-season/TornadoSeason.jsx': [span(1950, PERIODS.find(period => period.id === 'all').to)],
    'app/labs/tornado-season/season-model.mjs': PERIODS.map(period => span(period.from, period.to)),
    'app/field-lab/rain.tsx': [span(rain.first, rain.last)],
    'app/labs/harvest-history/page.jsx': [span(ledger[0], ledger.at(-1))],
    'app/labs/harvest-history/harvest-history.jsx': [span(ledger[0], ledger.at(-1))],
  };
  const starts = new Set([...Object.values(years), crops.years, [1926], [1910], [1950], [rain.first], oil.years, [fires[0]], [1855], [1955]].map(([first]) => first));
  const files = (await Promise.all(['app', 'server'].map(async folder => (await readdir(folder, { recursive: true })).map(name => `${folder}/${name}`)))).flat().filter(name => /\.(?:tsx?|mjs|jsx)$/.test(name));
  const found = new Set(), stray = [];
  for (const file of files) for (const [, first, last] of (await source(file)).matchAll(/\b(1[89]\d\d|20\d\d)(?:–|&ndash;| to | through )(20[2-9]\d)\b(?!-)/g)) {
    if (!typed[file]) { if (starts.has(Number(first)) && Number(last) >= 2024 && !ELSEWHERE.has(file)) stray.push(`${file}: ${first} to ${last}`); continue; }
    assert.ok(typed[file].includes(span(first, last)), `${file} says ${first} to ${last}, but the figures run ${typed[file].join(', ')}`); found.add(file);
  }
  assert.deepEqual(stray, [], 'take the years from the table, or list the file here with the table it follows');
  assert.deepEqual(Object.keys(typed).filter(file => !found.has(file)), [], 'listed, but no longer typed');
});
/** Other people's catalogs, which start in the same year as one of ours by chance. */
const ELSEWHERE = new Set(['app/earth-engine-context.ts', 'app/earth-engine-data.ts', 'app/living-welcome/stories/registry.mjs', 'app/research/pathways.ts', 'app/labs/starter-investigations.mjs']);

test('a new edition is compared with the old one, figure by figure', async () => {
  const { compareYears } = await import('../scripts/compare-years.mjs');
  const row = (county_fips, year, acres) => ({ county_fips, year, acres });
  const old = [row('20001', '2024', '10.0'), row('20001', '2025', '12'), row('20003', '2025', '')];
  const { added, changes, gone, late } = compareYears(old, [row('20001', '2024', '10'), row('20001', '2025', '13'), row('20005', '2025', '4'), row('20001', '2026', '9')]);
  assert.deepEqual(added, [2026]); assert.deepEqual(changes, [{ key: '20001 2025', year: 2025, field: 'acres', from: '12', to: '13' }], '10.0 and 10 are the same figure');
  assert.deepEqual(gone, ['20003 2025']); assert.deepEqual(late, ['20005 2025']);
  assert.throws(() => compareYears(old, [row('1', '2024', '1'), row('1', '2024', '2')]), /REPEATED_ROW/);
});
