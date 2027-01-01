import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildIncomeDownloads, buildKansasIncome, readIncomeInputs } from '../scripts/prepare-kansas-county-income.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-income.generated.json', 'utf8'));
const income = await compile('app/kansas-county-income.ts', { './kansas-county-income.generated.json': { __esModule: true, default: table } });
const cattle = await compile('app/kansas-county-cattle.ts', { './kansas-county-cattle.generated.json': await json('app/kansas-county-cattle.generated.json') });
const history = await compile('app/county-history.ts', { './county-history.generated.json': await json('app/county-history.generated.json') });
const css = { default: {} };
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const all = (node, predicate, found = []) => {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) { node.forEach(child => all(child, predicate, found)); return found; }
  if (predicate(node)) found.push(node);
  all(node.props?.children, predicate, found);
  return found;
};
const section = async () => componentHarness('app/counties/county-income.tsx', {
  '../kansas-county-income': income, '../kansas-county-cattle': cattle, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the income table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readIncomeInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasIncome(inputs))), 'run node scripts/prepare-kansas-county-income.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-income:v2');
  assert.deepEqual(table.source.missing, [1994, 1996]);
  assert.equal(Object.keys(table.counties).length, 105);
});

test('the public downloads are the released files, byte for byte, with the release checksums', async () => {
  const downloads = buildIncomeDownloads(await readIncomeInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...downloads.keys()].sort());
  for (const [name, body] of downloads) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  const sums = Object.fromEntries((await readFile(`${DOWNLOAD_DIR}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split(/\s+/).reverse()));
  for (const name of ['county_income_years.csv', 'kansas_income_years.csv']) assert.equal(createHash('sha256').update(downloads.get(name)).digest('hex'), sums[name]);
});

test('version 2 adds 2025 to version 1, whose downloads stay as they were released', async () => {
  const folder = 'public/data/kansas-county-income/v1', sums = (await readFile(`${folder}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split(/\s+/));
  assert.equal(sums.length, 3);
  for (const [digest, name] of sums) assert.equal(createHash('sha256').update(await readFile(`${folder}/${name}`)).digest('hex'), digest, name);
  const lines = async version => (await readFile(`public/data/kansas-county-income/${version}/county_income_years.csv`, 'utf8')).trim().split('\n');
  const [first, second] = [await lines('v1'), await lines('v2')];
  assert.deepEqual(second.filter(line => line.split(',')[2] !== '2025'), first);
  assert.equal(second.length - first.length, 105);
});

test('values come straight from the estimates, and years without one stay gaps', () => {
  const johnson = income.countyIncome('20091');
  assert.equal(income.incomeValue(johnson, 'income', 2024), 109357);
  assert.equal(income.incomeValue(johnson, 'income', 2025), 111777);
  assert.equal(income.incomeValue(johnson, 'income', 1993), 50174);
  assert.equal(income.incomeValue(johnson, 'income', 1994), null, 'no county estimates in 1994');
  assert.equal(income.incomeValue(johnson, 'poverty', 1996), null, 'no county estimates in 1996');
  assert.equal(income.incomeValue(johnson, 'income', 1992), null);
  assert.equal(income.incomeValue(income.KANSAS_INCOME, 'income', 2024), 75402);
  assert.equal(income.incomeValue(income.KANSAS_INCOME, 'poverty', 2024), 10.9);
  assert.equal(income.incomeValue(income.KANSAS_INCOME, 'income', 2025), 77697);
  assert.equal(income.incomeValue(income.KANSAS_INCOME, 'poverty', 2025), 10.3);
  assert.deepEqual({ ...johnson.rank }, { income: 1, poverty: 105 });
  assert.equal(income.countyIncome('99999'), undefined);
  assert.equal(income.dollars(75402), '$75,402');
  assert.equal(income.percent(6), '6.0%');
});

test('a county’s income section gives the estimate, its range, and the state beside it, with gaps left open', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyIncomeSection, { fips: '20161', name: 'Riley County' });
  const words = text(tree);
  assert.match(words, /In 2025 the middle household in Riley County had an income of about \$70,493, 91% of the Kansas median of \$77,697 and the 46th highest of the 105 counties\./);
  assert.match(words, /An estimated 17\.1% of its people lived in poverty \(likely 14\.3% to 19\.9%\), against 10\.3% statewide\./);
  assert.match(words, /not adjusted for inflation/);
  assert.match(words, /no county estimates for 1994 and 1996/);
  assert.match(words, /counties with a university read higher/);
  const charts = all(tree, node => node.type === 'county-chart');
  assert.deepEqual([...charts.map(chart => chart.props.format)], ['dollars', 'percent']);
  for (const chart of charts) {
    assert.equal(chart.props.rows.length, 33);
    assert.ok(chart.props.rows[1].values.every(value => value === null), '1994 is a gap');
  }
  assert.deepEqual([...charts[1].props.series.map(item => item.label)], ['Riley County, all ages', 'Riley County, under 18', 'Kansas, all ages']);
  const tiles = all(tree, node => node.type === 'li').map(text);
  assert.equal(tiles.length, 4);
  assert.match(tiles[0], /\$70,493.*46th of 105 counties; Kansas \$77,697/);
  assert.match(tiles[3], /101% → 91%/);
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 10);
  assert.match(text(h.render(h.exports.CountyIncomeSection, { fips: '20091', name: 'Johnson County' })), /the 1st highest of the 105 counties/);
  assert.equal(h.render(h.exports.CountyIncomeSection, { fips: '99999', name: 'Nowhere' }), null);
});
