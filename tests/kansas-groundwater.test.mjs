import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';
import { STATE_DOWNLOAD_DIR, buildStateWells, winterOf } from '../scripts/prepare-state-well-levels.mjs';
import { DOWNLOAD_DIR, buildGroundwaterDownloads, buildKansasGroundwater, readGroundwaterInputs, readStateWells } from '../scripts/prepare-kansas-groundwater.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-groundwater.generated.json', 'utf8'));
const wells = await compile('app/kansas-groundwater.ts', { './kansas-groundwater.generated.json': { __esModule: true, default: table } });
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

test('the groundwater table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readGroundwaterInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasGroundwater(inputs, await readStateWells()))), 'run node scripts/prepare-kansas-groundwater.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:hydrology:kansas-groundwater-levels:v1');
  assert.deepEqual(table.source.years, [1961, 2026]); assert.equal(table.source.federalLast, 2015, 'the federal record covers the state to here');
  assert.deepEqual(table.source.reference, [1961, 1970]);
  assert.deepEqual(table.source.lateSpan, [2011, 2015]);
  assert.equal(table.totals.wells, 9577); assert.equal(table.totals.wellWinters, 116898); assert.equal(table.totals.referenceWells, 2705);
  assert.equal(Object.keys(table.counties).length, 99);
  for (const county of Object.values(table.counties)) {
    if (county.change) assert.equal(county.change.length, 2026 - 1961 + 1);
    if (county.lead) assert.equal(county.lead.depth.length, 2026 - 1961 + 1);
    assert.ok(county.table.length <= 12);
  }
  // The downloads are the released files, byte for byte, and match the release's own checksum list.
  const files = (await readdir(DOWNLOAD_DIR)).sort();
  const downloads = buildGroundwaterDownloads(inputs);
  assert.deepEqual(files, [...downloads.keys()].sort());
  for (const name of files) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), downloads.get(name), name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`${DOWNLOAD_DIR}/${file.name}`)).digest('hex'), file.sha256);
});

test('gaps stay gaps, and changes read as falls and rises from each well’s 1960s level', () => {
  const stanton = wells.countyGroundwater('20187');
  assert.equal(stanton.lateChange, -154.2); assert.equal(stanton.lateWells, 7);
  assert.equal(stanton.table[0].site, 'USGS-373031101350901');
  assert.equal(stanton.table[0].change, Math.round((stanton.table[0].ref - stanton.table[0].recent) * 10) / 10);
  assert.deepEqual(stanton.largest, stanton.table[0], 'in Stanton the largest change is the largest fall');
  // Rush County's biggest move is a rise, which the fall-first table puts last: the tile must still find it.
  const rush = wells.countyGroundwater('20165');
  assert.ok(rush.largest.change > 0 && Math.abs(rush.largest.change) > Math.abs(rush.table[0].change));
  for (const county of Object.values(table.counties)) {
    if (!county.lateWells) { assert.equal(county.largest, null); continue; }
    assert.ok(county.table.every(row => Math.abs(row.change) <= Math.abs(county.largest.change)));
  }
  for (let i = 1; i < stanton.table.length; i += 1) assert.ok(stanton.table[i - 1].change <= stanton.table[i].change, 'largest fall first');
  const lead = stanton.lead;
  const measured = lead.depth.filter(value => value !== null).length;
  assert.ok(measured > 0 && measured <= lead.depth.length);
  const empty = Object.entries(table.counties).find(([, county]) => county.referenceWells === 0);
  assert.ok(empty, 'some counties have wells but none measured in 1961–1970');
  assert.equal(empty[1].change, null); assert.equal(empty[1].lateChange, null);
  assert.equal(wells.countyGroundwater('99999'), undefined);
  assert.equal(wells.levelChangeText(-154.2), 'fell 154 ft'); assert.equal(wells.levelChangeText(4.4), 'rose 4 ft'); assert.equal(wells.levelChangeText(-0.6), 'held within 1 ft');
  assert.equal(wells.countyGroundwater('20045').lead.name, '12S 20E 17CCB 01 LAWRENCE AIRPORT WELL', 'padded names are tidied');
});

test('a fall of exactly a class edge belongs to the class its label names', () => {
  const at = value => scales.GROUNDWATER_LABELS[scales.groundwaterClass(value)];
  assert.equal(at(-80), 'Fell 80 ft or more'); assert.equal(at(-79.9), 'Fell 40–80 ft');
  assert.equal(at(-15), 'Fell 15–40 ft'); assert.equal(at(-3), 'Fell 3–15 ft'); assert.equal(at(-2.9), 'Within 3 ft');
  assert.equal(at(0), 'Within 3 ft'); assert.equal(at(3), 'Rose 3–10 ft'); assert.equal(at(10), 'Rose 10 ft or more');
  assert.equal(scales.GROUNDWATER_RAMP[scales.groundwaterClass(0)], '#383838', 'no change is the neutral midpoint');
});

test('Stanton County’s groundwater section shows the fall, every winter and the wells behind it', async () => {
  const h = await componentHarness('app/counties/county-groundwater.tsx', {
    '../kansas-groundwater': wells, '../climate-scales': scales, '../county-history': history, '../county-pages': pages,
    './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' }, './flow-stripes': { FlowStripes: 'flow-stripes' },
  });
  const tree = h.render(h.exports.CountyGroundwaterSection, { fips: '20187', name: 'Stanton County' });
  const words = text(tree);
  assert.match(words, /USGS holds winter water levels for 143 wells in Stanton County, from 1940 to 2015\./);
  assert.match(words, /In the 7 wells measured both in 1961–1970 and in 2011–2015, the water table fell 154 ft \(the median well\)/);
  assert.match(words, /A fall in feet is not a volume of water lost/);
  assert.match(words, /later winters come from the Kansas Geological Survey/);
  assert.match(words, /still measures here\. In the 17 wells it read both then and in winter 2026, the water table was 10 ft lower than in 2011–2015/);
  assert.match(words, /The source of this material is the Kansas Geological Survey website/);
  const stripes = findNode(tree, node => node.type === 'flow-stripes');
  assert.equal(stripes.props.rows.length, 2);
  assert.equal(stripes.props.rows[0].colors.length, 66);
  const gaps = stripes.props.rows[1].colors.filter(color => color === null).length;
  assert.equal(gaps, wells.countyGroundwater('20187').lead.depth.filter(value => value === null).length, 'an unmeasured winter has no color');
  const chart = findNode(tree, node => node.type === 'county-chart');
  assert.equal(chart.props.rows.length, 66); assert.equal(chart.props.format, 'feet');
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 7);
  assert.ok(all(tree, node => node.type === 'a' && /^\/data\/kansas-groundwater-levels\/v1\//.test(node.props.href ?? '')).length >= 3);
  assert.equal(h.render(h.exports.CountyGroundwaterSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('a county with wells but no 1960s reference says so instead of guessing', async () => {
  const h = await componentHarness('app/counties/county-groundwater.tsx', {
    '../kansas-groundwater': wells, '../climate-scales': scales, '../county-history': history, '../county-pages': pages,
    './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' }, './flow-stripes': { FlowStripes: 'flow-stripes' },
  });
  const [fips] = Object.entries(table.counties).find(([, county]) => county.referenceWells === 0);
  const tree = h.render(h.exports.CountyGroundwaterSection, { fips, name: 'Test County' });
  assert.match(text(tree), /None was measured in enough winters of 1961–1970 to compare later years with\./);
  assert.equal(findNode(tree, node => node.type === 'flow-stripes'), undefined);
  assert.equal(findNode(tree, node => node.type === 'county-chart'), undefined);
});

test('after 2015 a county moves only as far as the same wells moved, and three of them must be read', async () => {
  const state = await readStateWells(), county = Object.fromEntries((await readGroundwaterInputs()).wells.map(row => [row.site_id, row.county_fips]));
  const middle = row => { const s = [...row].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const base = new Map(state.wells.filter(row => row.base_depth_ft_2011_2015 !== '').map(row => [row.site_id, Number(row.base_depth_ft_2011_2015)]));
  const moves = state.levels.filter(row => row.winter === '2026' && base.has(row.site_id) && county[row.site_id] === '20187').map(row => base.get(row.site_id) - Number(row.depth_ft));
  const stanton = table.counties['20187'];
  assert.equal(stanton.since.wells.at(-1), moves.length); assert.ok(Math.abs(stanton.since.change.at(-1) - middle(moves)) <= 0.051);
  assert.ok(Math.abs(stanton.change.at(-1) - stanton.lateChange - stanton.since.change.at(-1)) < 1e-9);
  for (const own of Object.values(table.counties)) own.since?.change.forEach((move, i) => assert.equal(move === null, own.since.wells[i] < 3));
  for (const own of Object.values(table.counties)) if (own.change) own.change.slice(55).forEach((value, i) => { if (value !== null) assert.ok(own.lateWells >= 3 && own.since.change[i] !== null); });
  for (const own of Object.values(table.counties)) assert.equal(!own.change || own.change.slice(55).includes(null), own.lateWells < 3, 'the map’s reason for a missing figure is the true one');
  assert.ok(Object.values(table.counties).filter(own => own.change && own.change.at(-1) !== null).length >= 20, 'enough counties to draw the map');
});

test('state readings join only where the two records agree, and bring no names along', async () => {
  const federal = { wells: ['USGS-1', 'USGS-2', 'USGS-3'].map(site_id => ({ site_id })), levels: ['USGS-1', 'USGS-2', 'USGS-3'].flatMap(site_id => ['2014', '2015'].map(winter => ({ site_id, winter, depth_ft: '100' }))) };
  const read = (usgs_id, date, depth_ft, status = '') => ({ usgs_id, date, depth_ft, status, agency: 'KGS' });
  const files = buildStateWells([read('1', '01/05/2015', '100.4'), read('1', '12/30/2015', '103'), read('1', '01/05/2016', '105'), read('1', '02/01/2017', '140', 'P'), read('1', '07/01/2017', '150'), read('1', '12/30/2026', '120'),
    read('2', '01/05/2015', '130'), read('2', '01/05/2016', '131'), read('3', '01/05/2016', '99'), read('4', '01/05/2016', '50')], federal, { retrieved: '2027-01-01', last: 2026 });
  assert.equal(files.get('state_winter_levels.csv'), 'site_id,winter,depth_ft,readings\nUSGS-1,2016,104,2\n', 'two readings in one winter give their middle; pumping, summer and an unfinished winter are left out');
  assert.match(files.get('state_wells.csv'), /\nUSGS-1,1,0\.4,2,100,1,2016\n$/);
  assert.deepEqual(JSON.parse(files.get('validation_report.json')).wells_left_out, { no_shared_winter: 1, records_disagree: 1 });
  assert.equal(winterOf('12/31/2015'), 2016); assert.equal(winterOf('03/31/2016'), 2016); assert.equal(winterOf('04/01/2016'), null);
  const { raw, report } = await readStateWells();
  for (const [name, text] of raw) { assert.equal(await readFile(`${STATE_DOWNLOAD_DIR}/${name}`, 'utf8'), text); if (name.endsWith('.csv')) assert.doesNotMatch(text.split('\n')[0], /owner|name|comment|remark/i); }
  assert.ok(report.compared.within_agree_ft / report.compared.well_winters_in_both_records > 0.99);
});
