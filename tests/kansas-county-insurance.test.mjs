import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildInsuranceDownloads, buildKansasInsurance, readInsuranceInputs } from '../scripts/prepare-kansas-county-insurance.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-insurance.generated.json', 'utf8'));
const insurance = await compile('app/kansas-county-insurance.ts', { './kansas-county-insurance.generated.json': { __esModule: true, default: table } });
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
const section = async () => componentHarness('app/counties/county-insurance.tsx', {
  '../kansas-county-insurance': insurance, '../kansas-county-cattle': cattle, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the insurance table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readInsuranceInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasInsurance(inputs))), 'run node scripts/prepare-kansas-county-insurance.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-health-insurance:v1');
  assert.deepEqual(table.source.years, [2008, 2024]);
  assert.equal(table.counted, 105);
  assert.equal(table.kansas.all.percent.length, 17);
  assert.equal(table.kansas.uninsured[0], 305209);
});

test('the public downloads are the released files, byte for byte, with the release checksums', async () => {
  const downloads = buildInsuranceDownloads(await readInsuranceInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...downloads.keys()].sort());
  for (const [name, body] of downloads) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});

test('ranks put the lowest share uninsured first and equal rates share a rank', () => {
  const johnson = insurance.countyInsurance('20091');
  assert.equal(insurance.uninsuredIn(johnson, 2024), 6.3);
  assert.equal(insurance.uninsuredIn(johnson, 2007), null);
  assert.equal(johnson.rank, 1);
  assert.equal(insurance.countyInsurance('20081').rank, 105, 'Haskell has the highest rate in 2024');
  const rates = Object.values(table.counties).map(county => county.all.percent.at(-1));
  for (const county of Object.values(table.counties)) {
    assert.equal(county.rank, 1 + rates.filter(rate => rate < county.all.percent.at(-1)).length);
    assert.equal(county.ties, rates.filter(rate => rate === county.all.percent.at(-1)).length);
  }
  assert.deepEqual([...insurance.likelyRange(johnson, 2024)].map(value => value.toFixed(1)), ['5.9', '6.7']);
});

test('a county’s health insurance section shows the estimate, its range, the groups and the limits', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyInsuranceSection, { fips: '20091', name: 'Johnson County' });
  const words = text(tree);
  assert.match(words, /In 2024 about [\d,]+ people under 65 in Johnson County had none: 6\.3% \(likely 5\.9% to 6\.7%\), the lowest share of the 105 counties, against 10\.1% statewide\. In 2008 it was 8\.2%\./);
  const tiles = all(tree, node => node.type === 'li').map(text);
  assert.equal(tiles.length, 4);
  assert.match(tiles[3], /−1\.9 points.*8\.2% → 6\.3%/);
  const chart = all(tree, node => node.type === 'county-chart')[0];
  assert.equal(chart.props.kind, 'line');
  assert.equal(chart.props.rows.length, 17);
  assert.equal(Array.from(chart.props.rows.at(-1).values)[3], 10.1);
  assert.match(words, /People 65 and older are not estimated/);
  assert.match(words, /model estimates, not counts/);
  const haskell = text(h.render(h.exports.CountyInsuranceSection, { fips: '20081', name: 'Haskell County' }));
  assert.match(haskell, /the 105th lowest of the 105 counties/);
  assert.equal(h.render(h.exports.CountyInsuranceSection, { fips: '99999', name: 'Nowhere' }), null);
});
