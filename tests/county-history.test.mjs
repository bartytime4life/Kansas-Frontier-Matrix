import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { buildCountyHistory, readHistoryInputs } from '../scripts/prepare-county-history.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const table = JSON.parse(await readFile('app/county-history.generated.json', 'utf8'));
const facts = JSON.parse(await readFile('app/county-facts.generated.json', 'utf8'));
const history = await compile('app/county-history.ts', { './county-history.generated.json': { __esModule: true, default: table } });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': { __esModule: true, default: facts } });

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);

test('the history table is exactly what the generator makes from the checksummed dataset copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildCountyHistory(await readHistoryInputs()))), 'run node scripts/prepare-county-history.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-history:v1');
  assert.equal(table.source.boundaries.license, 'CC BY-NC-SA 2.5');
  for (const digest of Object.values(table.source.checksums)) assert.match(digest, /^sha256:[a-f0-9]{64}$/);
});

test('every county page has a history: a founding date, a current boundary and 17 censuses', () => {
  assert.deepEqual(table.counties.map(county => county.fips).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  for (const county of table.counties) {
    assert.match(county.created, /^18[5-9]\d-\d{2}-\d{2}$/, county.fips);
    assert.deepEqual(county.population.map(([year]) => year), Array.from({ length: 17 }, (_, i) => 1860 + 10 * i), county.fips);
    assert.ok(county.population.slice(-5).every(([, people]) => Number.isInteger(people) && people > 0), `${county.fips} has every count since 1980`);
    assert.equal(county.versions.at(-1).end, '2000-12-31', county.fips);
    for (const [i, version] of county.versions.entries()) {
      assert.match(version.path, /^M[\d. L]+Z/, `${county.fips} v${i + 1} has a drawing`);
      assert.ok(version.start <= version.end, `${county.fips} v${i + 1}`);
      if (i) assert.ok(county.versions[i - 1].end < version.start, `${county.fips} versions are in order`);
    }
  }
});

test('Sedgwick County reads as the census and the atlas record it', async () => {
  const sedgwick = history.countyHistory('20173');
  assert.equal(sedgwick.created, '1867-02-26'); assert.equal(sedgwick.versions.length, 2);
  assert.deepEqual(sedgwick.population.find(([year]) => year === 1870), [1870, 1095]);
  assert.deepEqual(sedgwick.population.at(-1), [2020, 523824]);
  assert.equal(history.historyDate('1867-02-26'), 'February 26, 1867');
  assert.equal(history.readableChange('SEDGWICK created from BUTLER and MARION.'), 'Sedgwick created from Butler and Marion.');
  assert.equal(history.readableChange('RENO gained from McPHERSON, lost to NCA (6).'), 'Reno gained from McPherson, lost to non-county area (6).');

  const h = await componentHarness('app/counties/county-history.tsx', {
    '../county-history': history, '../county-pages': pages, './counties.module.css': { default: {} },
  });
  const words = text(h.render(h.exports.CountyHistorySection, { fips: '20173', name: 'Sedgwick County' }));
  assert.match(words, /Sedgwick County was created on February 26, 1867\./);
  assert.match(words, /moved 1 time after that; the current boundary dates from March 7, 1872\./);
  assert.doesNotMatch(words, /The atlas also records/);

  // Norton was renamed Billings and back again without its lines moving; Cloud was renamed from Shirley.
  const render = (fips, name) => text(h.render(h.exports.CountyHistorySection, { fips, name }));
  const norton = render('20137', 'Norton County');
  assert.match(norton, /Norton County was created on February 26, 1867\. Its boundary has not moved since\. The atlas also records 2 changes, such as a new name, that left the boundary where it was\./);
  assert.match(norton, /Norton renamed Billings\. The boundary did not move\./);
  assert.deepEqual(history.boundarySummary(history.countyHistory('20029')), { moves: 0, currentSince: '1860-02-27', otherChanges: 1 });
  assert.deepEqual(history.boundarySummary(history.countyHistory('20173')), { moves: 1, currentSince: '1872-03-07', otherChanges: 0 });
  assert.match(words, /first counted Sedgwick County in 1870, at 1,095 people\. It counted 523,824 in 2020\./);
  assert.match(words, /CC BY-NC-SA 2\.5/); assert.match(words, /The Newberry Library/);
  assert.match(words, /census counted each county as it existed that year/);
  assert.equal(h.render(h.exports.CountyHistorySection, { fips: '99999', name: 'Nowhere' }), null);
});

test('the county page shows the history section', async () => {
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyHistorySection fips=\{county\.fips\} name=\{county\.name\} \/>/);
});
