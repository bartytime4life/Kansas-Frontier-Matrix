import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildHousingDownloads, buildKansasHousing, readHousingInputs } from '../scripts/prepare-kansas-county-housing.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-housing.generated.json', 'utf8'));
const housing = await compile('app/kansas-county-housing.ts', { './kansas-county-housing.generated.json': { __esModule: true, default: table } });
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
const section = async () => componentHarness('app/counties/county-housing.tsx', {
  '../kansas-county-housing': housing, '../kansas-county-cattle': cattle, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the housing table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readHousingInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasHousing(inputs))), 'run node scripts/prepare-kansas-county-housing.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-housing-permits:v1');
  assert.deepEqual(table.source.years, [1990, 2025]);
  assert.deepEqual(table.source.neverReporting, ['20049', '20179']);
  assert.equal(table.counted, 103);
  for (const [i, sum] of table.kansas.units.entries()) {
    const reporting = Object.values(table.counties).filter(county => county.units[i] !== null);
    assert.equal(reporting.length, table.kansas.counties[i]);
    assert.equal(reporting.reduce((total, county) => total + county.units[i], 0), sum, 'the Kansas line sums only reporting counties');
  }
  for (const county of Object.values(table.counties)) county.units.forEach((units, i) => {
    if (units !== null) assert.equal(county.single[i] + county.small[i] + county.apartments[i], units);
  });
});

test('the public downloads are the released files, byte for byte, with the release checksums', async () => {
  const downloads = buildHousingDownloads(await readHousingInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...downloads.keys()].sort());
  for (const [name, body] of downloads) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});

test('a year with no reporting permit place stays empty, and equal totals share a rank', () => {
  const gove = housing.countyHousing('20063');
  assert.equal(housing.unitsIn(gove, 1990), null);
  assert.equal(housing.unitsIn(gove, 1989), null);
  assert.equal(housing.countyHousing('20049'), undefined, 'Elk never reported');
  const johnson = housing.countyHousing('20091');
  assert.equal(housing.unitsIn(johnson, 1999), 7377);
  assert.deepEqual(housing.busiestYear(johnson), { year: 1999, units: 7377 });
  assert.deepEqual([housing.countyHousing('20105').rank, housing.countyHousing('20135').rank], [81, 81]);
  assert.equal(housing.countyHousing('20105').ties, 2);
});

test('a county’s new homes section shows the totals, a stacked chart with gaps, and the limits', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyHousingSection, { fips: '20091', name: 'Johnson County' });
  const words = text(tree);
  assert.match(words, /From 1990 to 2025, permit offices in Johnson County authorized 131,217 homes, 34\.4% of all the homes permitted in Kansas/);
  assert.match(words, /The busiest year was 1999, with 7,377 homes\. In 2025 there were 3,237 homes, 1,145 of them in buildings of five or more\./);
  assert.match(words, /Only places that issue building permits report/);
  const tiles = all(tree, node => node.type === 'li').map(text);
  assert.equal(tiles.length, 4);
  assert.match(tiles[0], /3,237.*3,234 reported, rest estimated/);
  assert.match(tiles[1], /131,217.*the most of 103 counties/);
  const chart = all(tree, node => node.type === 'county-chart')[0];
  assert.equal(chart.props.kind, 'stacked');
  assert.equal(chart.props.rows.length, 36);
  const gove = all(h.render(h.exports.CountyHousingSection, { fips: '20063', name: 'Gove County' }), node => node.type === 'county-chart')[0];
  assert.deepEqual(Array.from(gove.props.rows[0].values), [null, null, null]);
  assert.equal(gove.props.rows[0].note, 'no permit data');
  assert.match(gove.props.label, /no bar in 1990, 1991/);
  assert.match(text(h.render(h.exports.CountyHousingSection, { fips: '20063', name: 'Gove County' })), /No permit place reported in 1990 and 1991\./);
  assert.match(text(h.render(h.exports.CountyHousingSection, { fips: '20105', name: 'Lincoln County' })), /81st \(tied\) of 103 counties/);
  const elk = text(h.render(h.exports.CountyHousingSection, { fips: '20049', name: 'Elk County' }));
  assert.match(elk, /No place in Elk County reported building permits to the Census Bureau from 1990 to 2025/);
  assert.match(elk, /That does not mean none were built\./);
});
