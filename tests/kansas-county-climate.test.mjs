import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildClimateDownloads, buildKansasCountyClimate, readClimateInputs } from '../scripts/prepare-kansas-county-climate.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-climate.generated.json', 'utf8'));
const climate = await compile('app/kansas-county-climate.ts', { './kansas-county-climate.generated.json': { __esModule: true, default: table } });
const scales = await compile('app/climate-scales.ts');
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

test('the climate table is exactly what the generator makes from the checksummed release copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasCountyClimate(await readClimateInputs()))), 'run node scripts/prepare-kansas-county-climate.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:atmosphere:kansas-county-climate:v1');
  assert.deepEqual(table.source.years, [1895, 2025]);
  assert.deepEqual(table.source.baseline, [1901, 2000]);
  assert.match(table.source.monorepoCommit, /^[a-f0-9]{40}$/);
});

test('every county page has 131 years and twelve monthly normals of every measure', () => {
  assert.deepEqual(Object.keys(table.counties).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  for (const county of Object.values(table.counties)) {
    for (const key of ['temp', 'summer', 'high', 'precip', 'pdsi', 'pdsiMin']) assert.equal(county[key].length, 131, key);
    for (const key of ['temp', 'high', 'precip', 'pdsi']) assert.equal(county.normals[key].length, 12, key);
  }
});

test('summaries and anomalies come from the county’s own record', () => {
  const allen = climate.countyClimate('20001');
  assert.equal(allen.temp[0], 53.48); assert.equal(allen.precip[0], 41.03);
  const summary = climate.climateSummary(allen);
  assert.ok(summary.warming > 0.5 && summary.warming < 2);
  assert.equal(summary.warmest.value, Math.max(...allen.temp));
  assert.equal(summary.driest.year, 1895 + allen.precip.indexOf(Math.min(...allen.precip)));
  const grant = climate.climateSummary(climate.countyClimate('20067'));
  assert.deepEqual({ ...grant.driest }, { year: 1956, value: 6.31 }, 'the driest county-year in the report');
  assert.deepEqual([...climate.RECENT_PERIOD], [1996, 2025]);
  const anomalies = climate.climateAnomalies(allen);
  assert.equal(anomalies.temp.length, 131);
  assert.ok(Math.abs(anomalies.temp.slice(6, 106).reduce((a, b) => a + b, 0) / 100) < 0.06, '1901–2000 departures average out to about zero');
});

test('the diverging scales put zero at the neutral midpoint', () => {
  assert.equal(scales.TEMP_RAMP.length, scales.TEMP_EDGES.length + 1);
  assert.equal(scales.TEMP_RAMP[scales.divergingClass(scales.TEMP_EDGES, 0)], '#383838');
  assert.equal(scales.PDSI_RAMP[scales.divergingClass(scales.PDSI_EDGES, 0)], '#383838');
  assert.equal(scales.RAIN_RAMP[scales.divergingClass(scales.RAIN_EDGES, 100)], '#383838');
  assert.deepEqual([-4.5, -4, -3.5, -3, -2, -1.9, 1.9, 2, 3, 4].map(scales.pdsiClass), [0, 0, 1, 1, 2, 3, 3, 4, 5, 6], 'dry classes include their edge (−3 is severe), wet classes start at theirs');
  assert.equal(scales.degreesDelta(1.25), '+1.3 °F'); assert.equal(scales.pdsiText(-3.04), '−3.0');
});

test('Grant County’s climate section names its extremes, draws stripes and charts, and says the values are modelled', async () => {
  const h = await componentHarness('app/counties/county-climate.tsx', {
    '../kansas-county-climate': climate, '../climate-scales': scales, '../county-history': history, './counties.module.css': css,
    './county-charts': { CountyChart: 'county-chart' }, './climate-stripes': { ClimateStripes: 'climate-stripes' },
  });
  const tree = h.render(h.exports.CountyClimateSection, { fips: '20067', name: 'Grant County' });
  const words = text(tree);
  assert.match(words, /From 1996 to 2025, Grant County averaged [\d.]+\s°F over the year, [\d.]+ °F warmer than its 1901–2000 average of [\d.]+\s°F/);
  assert.match(words, /Driest year1956/);
  assert.match(words, /modelled estimates, not readings from one thermometer/);
  assert.match(words, /this is the 2026-12-07 edition/);
  const stripes = all(tree, node => node.type === 'climate-stripes');
  assert.equal(stripes.length, 2);
  assert.equal(stripes[0].props.colors.length, 131); assert.equal(stripes[0].props.notes.length, 131);
  assert.equal(all(tree, node => node.type === 'county-chart').length, 3);
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 14, 'header and one row per decade, 1890s to 2020s');
  assert.equal(h.render(h.exports.CountyClimateSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('stripes read each year from the keyboard', async () => {
  const h = await componentHarness('app/counties/climate-stripes.tsx', { './counties.module.css': css });
  const props = { label: 'Test stripes', first: 1895, colors: ['#111111', '#222222', '#333333'], notes: ['a', 'b', 'c'] };
  let tree = h.render(h.exports.ClimateStripes, props);
  assert.equal(all(tree, node => node.type === 'rect').length, 3);
  assert.match(text(tree), /Point at a stripe/);
  findNode(tree, node => node.type === 'svg').props.onKeyDown({ key: 'End', preventDefault() {} });
  tree = h.render(h.exports.ClimateStripes, props);
  assert.match(text(tree), /1897 c/);
});

test('the public download files are the release files unchanged, and their checksums hold', async () => {
  const expected = buildClimateDownloads(await readClimateInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-kansas-county-climate.mjs');
  for (const [name, body] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});
