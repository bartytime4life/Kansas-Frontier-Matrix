import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildCattleDownloads, buildKansasCattle, readCattleInputs } from '../scripts/prepare-kansas-county-cattle.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-cattle.generated.json', 'utf8'));
const cattle = await compile('app/kansas-county-cattle.ts', { './kansas-county-cattle.generated.json': { __esModule: true, default: table } });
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
const section = async () => componentHarness('app/counties/county-cattle.tsx', {
  '../kansas-county-cattle': cattle, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the cattle table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readCattleInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasCattle(inputs))), 'run node scripts/prepare-kansas-county-cattle.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:agriculture:kansas-county-cattle:v1');
  assert.deepEqual(table.source.years, [1975, 2026]);
  assert.deepEqual(table.source.feedYears, [1975, 2013]);
  assert.equal(table.totals.rows, 5439);
  assert.equal(Object.keys(table.counties).length, 105);
  const files = (await readdir(DOWNLOAD_DIR)).sort();
  const downloads = buildCattleDownloads(inputs);
  assert.deepEqual(files, [...downloads.keys()].sort());
  for (const name of files) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), downloads.get(name), name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`${DOWNLOAD_DIR}/${file.name}`)).digest('hex'), file.sha256);
});

test('every series sits on one axis from 1975, an unpublished year stays a gap, and ranks follow the herd', () => {
  const haskell = cattle.countyCattle('20081');
  assert.equal(cattle.cattleValue(haskell, 'all', 1975), 116000);
  assert.equal(cattle.cattleValue(haskell, 'feed', 1975), 99000);
  assert.equal(cattle.cattleValue(haskell, 'all', 1974), null);
  assert.equal(cattle.cattleValue(haskell, 'feed', 2014), null, 'cattle on feed by county stops in 2013');
  assert.equal(cattle.cattleValue(haskell, 'milk', 2026), null);
  assert.deepEqual(haskell.latest, { year: 2026, head: 395000, rank: 1, of: 105 });
  assert.deepEqual(haskell.peak, { year: 2023, head: 420000 });
  assert.equal(haskell.all.length, 2026 - 1975 + 1);
  const wyandotte = cattle.countyCattle('20209');
  assert.equal(wyandotte.latest.rank, 105);
  const ranks = Object.values(table.counties).map(county => county.latest.rank).sort((a, b) => a - b);
  assert.deepEqual(ranks, Array.from({ length: 105 }, (_, i) => i + 1), 'one county per rank in 2026');
  assert.equal(cattle.countyCattle('99999'), undefined);
  assert.equal(cattle.head(395000), '395,000 head');
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(cattle.ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd']);
});

test('Haskell County’s cattle section names the herd and its rank, and charts every series in a fixed order with gaps open', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyCattleSection, { fips: '20081', name: 'Haskell County' });
  const words = text(tree);
  assert.match(words, /On January 1, 2026, Haskell County held 395,000 head, the most of any Kansas county\./);
  assert.match(words, /In 1975 it held 116,000 head\./);
  assert.match(words, /Its largest herd on record was 420,000 head in 2023\./);
  assert.match(words, /a gap is not a zero/);
  assert.match(words, /stopped publishing cattle on feed by county after 2013/);
  const chart = all(tree, node => node.type === 'county-chart');
  assert.equal(chart.length, 1);
  assert.equal(chart[0].props.format, 'head');
  assert.equal(chart[0].props.rows.length, 52);
  assert.deepEqual(chart[0].props.series.map(item => item.key), ['all', 'beef', 'milk', 'feed'], 'colors follow the series, not its size');
  assert.equal(chart[0].props.rows.at(-1).values[3], null, 'no 2026 cattle on feed');
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 10);
  const tiles = all(tree, node => node.type === 'li').map(text);
  assert.equal(tiles.length, 4);
  assert.match(tiles[0], /395,000.*1st of 105 counties/);
  assert.match(tiles[1], /up 279,000 head/);
  assert.match(tiles[2], /Most on feed350,000in 2012/);
  const wyandotte = text(h.render(h.exports.CountyCattleSection, { fips: '20209', name: 'Wyandotte County' }));
  assert.match(wyandotte, /the 105th most of the 105 counties NASS published/);
  assert.equal(h.render(h.exports.CountyCattleSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('a line chart labels its last year only when it does not crowd the label before it', async () => {
  const h = await componentHarness('app/counties/county-charts.tsx', { './counties.module.css': css });
  const labels = (count, from) => {
    const tree = h.render(h.exports.CountyChart, {
      label: 'axis test', kind: 'line', dots: false, labelEvery: 5, series: [{ key: 'a', label: 'A' }],
      rows: Array.from({ length: count }, (_, i) => ({ x: String(from + i), values: [i] })),
    });
    return all(tree, node => node.type === 'text').map(text).filter(word => /^\d{4}$/.test(word));
  };
  const cattleAxis = labels(52, 1975);
  assert.ok(cattleAxis.includes('2025') && !cattleAxis.includes('2026'), '2026 sits one year after the 2025 label');
  assert.ok(labels(49, 1975).includes('2023'), 'a last year three past the grid still gets its label');
});
