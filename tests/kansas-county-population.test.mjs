import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildKansasPopulation, buildPopulationDownloads, readPopulationInputs } from '../scripts/prepare-kansas-county-population.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-population.generated.json', 'utf8'));
const population = await compile('app/kansas-county-population.ts', { './kansas-county-population.generated.json': { __esModule: true, default: table } });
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
const section = async () => componentHarness('app/counties/county-population.tsx', {
  '../kansas-county-population': population, '../kansas-county-cattle': cattle, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the population table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readPopulationInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasPopulation(inputs))), 'run node scripts/prepare-kansas-county-population.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-population-estimates:v1');
  assert.deepEqual(table.source.years, [1980, 2025]);
  assert.equal(table.basis['1980'], 'census April 1');
  assert.equal(Object.keys(table.counties).length, 105);
  const years = table.kansas.length;
  for (let i = 0; i < years; i++) assert.equal(Object.values(table.counties).reduce((sum, county) => sum + county.people[i], 0), table.kansas[i], `counties add up to Kansas in ${1980 + i}`);
});

test('the public downloads are the released files, byte for byte, with the release checksums', async () => {
  const downloads = buildPopulationDownloads(await readPopulationInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...downloads.keys()].sort());
  for (const [name, body] of downloads) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  const sums = Object.fromEntries((await readFile(`${DOWNLOAD_DIR}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split(/\s+/).reverse()));
  for (const name of ['county_population_years.csv', 'county_components_years.csv']) assert.equal(createHash('sha256').update(downloads.get(name)).digest('hex'), sums[name]);
});

test('values come straight from the census and the estimates', () => {
  const jewell = population.countyPopulation('20089');
  assert.equal(population.populationIn(jewell, 1980), 5241);
  assert.equal(population.populationIn(jewell, 2025), 2830);
  assert.equal(population.populationIn(jewell, 1979), null);
  assert.equal(population.populationIn(jewell, 2026), null);
  assert.equal(population.changeSinceFirst(jewell.people, 45), -46);
  assert.equal(population.countyPopulation('20091').rank, 1);
  assert.equal(population.signed(-41), '−41');
  assert.equal(population.signed(12), '+12');
  assert.equal(population.people(1), '1 person');
});

test('a county’s population section gives the census, the estimate and why it changed', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyPopulationSection, { fips: '20089', name: 'Jewell County' });
  const words = text(tree);
  assert.match(words, /Jewell County had 5,241 people at the 1980 census and an estimated 2,830 people on July 1, 2025, 46\.0% fewer, the 82nd largest of the 105 counties\./);
  assert.match(words, /From 2021 to 2025 it recorded 147 births and 214 deaths, more deaths than births\./);
  assert.match(words, /Only 1980 is a count/);
  const tiles = all(tree, node => node.type === 'li').map(text);
  assert.equal(tiles.length, 4);
  assert.match(tiles[1], /−46\.0%−2,411 people/);
  assert.match(tiles[2], /−67/);
  assert.match(tiles[3], /−31\+10 from abroad, −41 with the rest of the U\.S\./);
  const chart = all(tree, node => node.type === 'county-chart');
  assert.equal(chart.length, 1);
  assert.equal(chart[0].props.format, 'people');
  assert.equal(chart[0].props.rows.length, 46);
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 6, 'one row per component');
  const finney = text(h.render(h.exports.CountyPopulationSection, { fips: '20055', name: 'Finney County' }));
  assert.match(finney, /Its highest figure in these years was 40,508 in 2000\./);
  assert.doesNotMatch(finney, /more deaths than births/);
  assert.equal(h.render(h.exports.CountyPopulationSection, { fips: '99999', name: 'Nowhere' }), null);
});
