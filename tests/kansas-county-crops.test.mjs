import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildCropDownloads, buildKansasCrops, readCropInputs } from '../scripts/prepare-kansas-county-crops.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-crops.generated.json', 'utf8'));
const crops = await compile('app/kansas-county-crops.ts', { './kansas-county-crops.generated.json': { __esModule: true, default: table } });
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
const section = async () => componentHarness('app/counties/county-crops.tsx', {
  '../kansas-county-crops': crops, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the crops table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readCropInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasCrops(inputs))), 'run node scripts/prepare-kansas-county-crops.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:agriculture:kansas-county-crops:v1');
  assert.deepEqual(table.source.firsts, { winter_wheat: 1926, corn: 1958, sorghum: 1940, soybeans: 1940 });
  assert.equal(table.source.last, 2025);
  assert.equal(table.totals.rows, 31734);
  assert.equal(Object.keys(table.counties).length, 105);
  const files = (await readdir(DOWNLOAD_DIR)).sort();
  const downloads = buildCropDownloads(inputs);
  assert.deepEqual(files, [...downloads.keys()].sort());
  for (const name of files) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), downloads.get(name), name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`${DOWNLOAD_DIR}/${file.name}`)).digest('hex'), file.sha256);
});

test('each crop sits on its own years, and an unpublished year stays a gap', () => {
  const haskell = crops.countyCrops('20081');
  assert.equal(crops.cropValue(haskell.crops.corn, 'corn', 'harvested', 1975), 100510);
  assert.equal(crops.cropValue(haskell.crops.corn, 'corn', 'irrigated', 1975), 98530);
  assert.equal(crops.cropValue(haskell.crops.corn, 'corn', 'harvested', 1957), null, 'corn starts in 1958');
  assert.equal(crops.cropValue(haskell.crops.winter_wheat, 'winter_wheat', 'harvested', 2024), null);
  assert.deepEqual(haskell.ranking.map(item => item.crop), ['corn', 'winter_wheat']);
  assert.deepEqual(haskell.crops.corn.lastIrrigated, { year: 2018, acres: 68200, share: 85 });
  const acres = crops.countyCropAcres('20081', 'corn');
  assert.equal(acres.length, 2025 - 1926 + 1);
  assert.equal(acres[1975 - 1926], 100510);
  assert.ok(acres.slice(0, 1958 - 1926).every(value => value === null));
  assert.equal(crops.countyCrops('99999'), undefined);
  assert.equal(crops.acres(68800), '68,800 acres'); assert.equal(crops.bushelsPerAcre(51.06), '51.1 bu/acre');
});

test('Haskell County’s crops section names the harvest, compares yields and charts every year with gaps left open', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyCropsSection, { fips: '20081', name: 'Haskell County' });
  const words = text(tree);
  assert.match(words, /In 2025, Haskell County harvested corn for grain \(113,600 acres\) and winter wheat \(68,800 acres\)\./);
  assert.match(words, /In 2018, the last year NASS published it for the county, 85% of the corn for grain harvested here was irrigated\./);
  assert.match(words, /a gap is not a zero/);
  assert.match(words, /no county winter wheat estimates for 2024/);
  const charts = all(tree, node => node.type === 'county-chart');
  assert.equal(charts.length, 2);
  for (const chart of charts) {
    assert.equal(chart.props.rows.length, 100);
    assert.deepEqual(chart.props.series.map(item => item.key), ['winter_wheat', 'corn', 'sorghum', 'soybeans'], 'colors follow the crop, not its rank');
    assert.equal(chart.props.dots, false);
  }
  assert.equal(charts[0].props.rows[2024 - 1926].values[0], null);
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 10);
  assert.equal(all(tree, node => node.type === 'li').length, 3, 'yield tiles only where a crop has both decades: Haskell grew no soybeans in the 1940s');
  assert.equal(h.render(h.exports.CountyCropsSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('line charts leave a gap where a value is missing instead of bridging it', async () => {
  const h = await componentHarness('app/counties/county-charts.tsx', { './counties.module.css': css });
  const tree = h.render(h.exports.CountyChart, {
    label: 'gap test', kind: 'line', dots: false, series: [{ key: 'a', label: 'A' }],
    rows: [{ x: '1', values: [1] }, { x: '2', values: [2] }, { x: '3', values: [null] }, { x: '4', values: [3] }, { x: '5', values: [null] }, { x: '6', values: [4] }, { x: '7', values: [5] }],
  });
  const path = findNode(tree, node => node.type === 'path' && node.props.fill === 'none');
  assert.equal((path.props.d.match(/M/g) ?? []).length, 3, 'three runs: 1–2, 4 alone, 6–7');
  const dots = all(tree, node => node.type === 'circle' && node.props.r !== 5);
  assert.equal(dots.length, 1, 'only the value standing alone gets a dot when dots are off');
});
