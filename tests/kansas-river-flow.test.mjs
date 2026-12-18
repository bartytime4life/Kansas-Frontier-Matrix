import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';
import { CHART_LAST_YEAR, DOWNLOAD_DIR, buildFlowDownloads, buildKansasRiverFlow, readFlowInputs } from '../scripts/prepare-kansas-river-flow.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-river-flow.generated.json', 'utf8'));
const rivers = await compile('app/kansas-river-flow.ts', { './kansas-river-flow.generated.json': { __esModule: true, default: table } });
const scales = await compile('app/climate-scales.ts');
const water = await compile('app/kansas-watersheds.ts', { './kansas-watersheds.generated.json': await json('app/kansas-watersheds.generated.json') });
const history = await compile('app/county-history.ts', { './county-history.generated.json': await json('app/county-history.generated.json') });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': await json('app/county-facts.generated.json') });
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

test('the river flow table is exactly what the generator makes from the checksummed release copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasRiverFlow(await readFlowInputs()))), 'run node scripts/prepare-kansas-river-flow.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:hydrology:kansas-river-flow:v1');
  assert.deepEqual(table.source.years, [1896, CHART_LAST_YEAR]);
  assert.deepEqual(table.source.releaseYears, [1896, 2026]);
  assert.equal(table.totals.gauges, 352); assert.equal(table.totals.gaugeYears, 12164); assert.equal(table.totals.withMedian, 121);
  assert.equal(Object.keys(table.counties).length, 92);
  for (const gauge of Object.values(table.gauges)) assert.equal(gauge.flow.length, CHART_LAST_YEAR - 1896 + 1);
});

test('gaps stay gaps, and a county’s rivers lead with the longest record', () => {
  const ottawa = rivers.countyFlowGauges('20143');
  assert.equal(ottawa[0].site, '06876900'); assert.equal(ottawa[0].years, 113);
  const niles = ottawa[0];
  const gaps = niles.flow.filter(value => value === null).length;
  assert.equal(niles.flow.length - gaps, 113, 'no year is filled in');
  const shares = rivers.flowShares(niles);
  assert.equal(shares.filter(value => value === null).length, gaps);
  const desoto = rivers.flowGauge('06892350');
  assert.deepEqual(rivers.flowExtremes(desoto).high.year, 1993);
  assert.deepEqual(rivers.flowExtremes(desoto).low.year, 1956);
  const garden = rivers.flowGauge('07139000');
  assert.equal(Math.round(rivers.periodMean(garden, 1896, 1960).mean), 208);
  assert.equal(Math.round(rivers.periodMean(garden, 1996, 2025).mean), 56);
  assert.equal(rivers.countyFlowShares('99999'), null);
  const finney = rivers.countyFlowShares('20055');
  assert.equal(finney.length, 130);
  assert.equal(finney[2025 - 1896], rivers.flowShares(garden)[2025 - 1896], 'one gauge with a median: its share is the county’s');
  assert.equal(scales.FLOW_RAMP[scales.divergingClass(scales.FLOW_EDGES, 100)], '#383838');
  assert.equal(rivers.cfsShort(1325.8), '1,326 cfs'); assert.equal(rivers.cfsShort(2.04), '2 cfs');
});

test('Finney County’s river section compares eras, charts every year and leaves out what it cannot compare', async () => {
  const h = await componentHarness('app/counties/county-rivers.tsx', {
    '../kansas-river-flow': rivers, '../kansas-watersheds': water, '../climate-scales': scales, '../county-history': history, '../county-pages': pages,
    './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' }, './flow-stripes': { FlowStripes: 'flow-stripes' },
  });
  const tree = h.render(h.exports.CountyRiversSection, { fips: '20055', name: 'Finney County' });
  const words = text(tree);
  assert.match(words, /The longest record is the Arkansas River at Garden City: 86 complete years since \d{4}\./);
  assert.match(words, /In water years 1996–2025 it carried 56 cubic feet per second on average, 73% less than in the years up to 1960 \(208 cfs\)/);
  assert.match(words, /a long decline is not only weather/);
  assert.match(words, /Water year 2026 is in the download but not drawn/);
  const chart = findNode(tree, node => node.type === 'county-chart');
  assert.equal(chart.props.rows.length, 130);
  assert.equal(chart.props.format, 'cfs');
  const stripes = findNode(tree, node => node.type === 'flow-stripes');
  assert.equal(stripes.props.rows.length, 1, 'Farmers Ditch has no 1991–2020 median, so no stripes');
  assert.match(words, /1 more gauge has no stripes/);
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 2);
  assert.equal(h.render(h.exports.CountyRiversSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('river stripes read each gauge and year from the keyboard, and draw nothing for a missing year', async () => {
  const h = await componentHarness('app/counties/flow-stripes.tsx', { './counties.module.css': css });
  const props = { label: 'Test', first: 1900, rows: [{ label: 'Upper', colors: ['#111111', null, '#333333'], notes: ['a', 'b', 'c'] }, { label: 'Lower', colors: ['#444444', '#555555', '#666666'], notes: ['d', 'e', 'f'] }] };
  let tree = h.render(h.exports.FlowStripes, props);
  assert.equal(all(tree, node => node.type === 'rect' && node.props.fill).length, 5, 'the missing year has no stripe');
  const svg = findNode(tree, node => node.type === 'svg');
  svg.props.onKeyDown({ key: 'End', preventDefault() {} });
  tree = h.render(h.exports.FlowStripes, props);
  assert.match(text(tree), /1902 Upper c/);
  findNode(tree, node => node.type === 'svg').props.onKeyDown({ key: 'ArrowDown', preventDefault() {} });
  tree = h.render(h.exports.FlowStripes, props);
  assert.match(text(tree), /1902 Lower f/);
});

test('the public download files are the release files unchanged, and their checksums hold', async () => {
  const expected = buildFlowDownloads(await readFlowInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-kansas-river-flow.mjs');
  for (const [name, body] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});
