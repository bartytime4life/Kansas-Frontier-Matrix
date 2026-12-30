import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url), cache = new Map();
/** Compiles an app module with its real imports, including the generated tables. */
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) { const table = { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) }; cache.set(path, table); return table; }
  const source = await readFile(`${path}.ts`, 'utf8'), modules = {}, exports = {};
  cache.set(path, exports);
  for (const [, type, name] of source.matchAll(/^import (type )?[^;]*?from "((?:\.\/|(?:\.\.\/)+)[^"]+)"/gm)) if (!type) modules[name] = await load(new URL(name, `file:///${path}`).pathname.slice(1));
  new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => modules[name] ?? require(name));
  return exports;
}
import { datasetsAddress } from '../app/datasets/datasets-address.mjs';
import { LIBRARY_PARTS, libraryAddress, libraryPart } from '../app/data-library/library-address.mjs';
import { friendlyAddress } from '../server/friendly-addresses.mjs';

const { TABLE_VIEWS, tableView } = await load('app/data-tables');
const { cells, countyCsv, NO_VALUE, PAGE_ROWS, shown, tableFile, tablePage } = await load('app/table-rows');
const { DATASET_GROUPS } = await load('app/dataset-downloads');
const { APPROVED_DATASETS } = await load('app/dataset-search');
const { COUNTY_PAGES } = await load('app/county-pages');
const sets = DATASET_GROUPS.flatMap(group => group.datasets), sectors = TABLE_VIEWS.find(view => view.file === 'sectors');
const lines = async view => (await readFile(`public${tableFile(view).href}`, 'utf8')).trim().split(/\r?\n/);
const sumner = COUNTY_PAGES.find(county => county.slug === 'sumner');

test('the page has the six topics, and every released CSV can be seen as a table', async () => {
  assert.deepEqual(DATASET_GROUPS.map(group => group.title), ['Weather', 'Water', 'Farms', 'People', 'Ground', 'History']);
  assert.equal(sets.length, APPROVED_DATASETS.length);
  assert.deepEqual(TABLE_VIEWS.map(view => `${view.set}/${view.file}.csv`).sort(), sets.flatMap(set => set.files.filter(file => file.format === 'CSV').map(file => `${set.id}/${file.name}`)).sort());
  for (const view of TABLE_VIEWS) {
    const [header, ...rows] = await lines(view), head = header.split(',');
    for (const [name, label] of view.columns) { assert.ok(head.includes(name), `${view.file}: ${name}`); assert.doesNotMatch(label, /_|fips|naics/i); }
    if (view.newest) assert.ok(head.includes(view.newest), view.file);
    assert.ok(rows.every(row => cells(row).length === head.length), `${view.file}: every line has every column`);
    assert.equal(tablePage(view, { page: 1, sectors }).total, rows.length, view.file);
  }
  assert.equal(tableView('crops', 'nothing').file, 'county_crop_years'); assert.equal(tableView('water', 'gauges').columns.at(-1)[1], 'Still reporting');
});

test('the figures on the page are the figures in the file, newest first', async () => {
  const view = tableView('crops'), [header, ...rows] = await lines(view), head = header.split(','), at = name => head.indexOf(name);
  const own = rows.map(cells).filter(row => row[at('county_fips')] === sumner.fips), page = tablePage(view, { fips: sumner.fips, page: 1 });
  assert.equal(page.total, own.length); assert.equal(page.rows.length, PAGE_ROWS); assert.ok(!page.columns.some(([name]) => name === 'county'), 'the county is in the heading');
  const newest = own.filter(row => row[at('year')] === '2025' && row[at('crop')] === 'winter_wheat')[0];
  assert.deepEqual(page.rows[0], ['2025', 'Winter wheat', Number(newest[at('harvested_acres')]).toLocaleString('en-US'), Number(newest[at('production_bu')]).toLocaleString('en-US'), newest[at('yield_bu_per_acre')]]);
  const all = tablePage(view, { page: 1 }); assert.equal(all.rows[0][1], '2025');
  const last = tablePage(view, { page: 99999 }); assert.equal(last.page, last.pages); assert.equal(last.rows[0][1], '1926');
});

test('a blank is never shown as zero, and values read as people write them', () => {
  assert.equal(shown('', 'number'), NO_VALUE); assert.equal(shown(undefined, 'dollars'), NO_VALUE); assert.equal(shown('0', 'number'), '0');
  assert.equal(shown('-0.00', 'number'), '0.00'); assert.equal(shown('-32', 'number'), '−32'); assert.equal(shown('1234567.50', 'dollars'), '$1,234,567.50'); assert.equal(shown('16.7', 'percent'), '16.7%');
  assert.equal(shown('2025', 'year'), '2025'); assert.equal(shown('1950', 'decade'), '1950s'); assert.equal(shown('7', 'month'), 'July'); assert.equal(shown('2025-12-06', 'date'), 'Dec 6, 2025');
  assert.equal(shown('winter_wheat', 'name'), 'Winter wheat'); assert.equal(shown('under_65', 'name'), 'Under 65'); assert.equal(shown('11', 'industry', sectors), 'Agriculture, forestry, fishing and hunting'); assert.equal(shown('total', 'industry', sectors), 'All industries');
  assert.equal(shown('LA BETTE (ext)', 'capitals'), 'La Bette (ext)');
  assert.deepEqual(cells('a,"b, c",,"say ""hi"""'), ['a', 'b, c', '', 'say "hi"']);
});

test('one county downloads as the released lines, unchanged, and only where the table has counties', async () => {
  const view = tableView('storms', 'fema_declarations'), [header, ...rows] = await lines(view), column = header.split(',').indexOf('fips');
  assert.equal(countyCsv(view, 'sumner'), [header, ...rows.filter(row => cells(row)[column] === sumner.fips)].join('\n') + '\n');
  assert.equal(countyCsv(tableView('population', 'kansas_population_years'), 'sumner'), null); assert.equal(countyCsv(view, 'nowhere'), null);
  assert.deepEqual(tablePage(tableView('housing'), { fips: '20049', page: 1 }).rows, [], 'Elk has no permit rows');
});

test('older links to a dataset or a subject open it here', () => {
  for (const { section } of APPROVED_DATASETS) {
    const id = section.replace('county-', '');
    assert.ok(sets.some(set => set.id === id)); assert.equal(datasetsAddress(`#dataset-${id}`), `/datasets?set=${id}`); assert.equal(datasetsAddress(`#dataset-${section}`), `/datasets?set=${id}`);
  }
  assert.equal(datasetsAddress('#money'), '/datasets?topic=people'); assert.equal(datasetsAddress('#weather'), '/datasets?topic=weather');
  for (const other of ['', '#data-next', '#toString']) assert.equal(datasetsAddress(other), null);
});

test('Data lab and Source records open in the Data library with everything they carry', () => {
  assert.equal(friendlyAddress('/data-lab?collection=bulk-newspaper-pages&pack=water-land'), '/data-library?show=close&collection=bulk-newspaper-pages&pack=water-land');
  assert.equal(friendlyAddress('/labs/source-records?study=species&kingdom=birds'), '/data-library?show=outside&study=species&kingdom=birds');
  assert.equal(friendlyAddress('/data-library?collection=a'), null); assert.equal(friendlyAddress('/datasets?set=crops'), null);
  for (const { was } of LIBRARY_PARTS.filter(part => part.was)) assert.equal(libraryAddress(`${was}?a=1#b`), `${friendlyAddress(`${was}?a=1`)}#b`);
  assert.equal(libraryAddress('/data-library?collection=a'), '/data-library?collection=a');
  assert.equal(libraryPart(new URLSearchParams('show=nothing')).id, 'collections'); assert.equal(libraryPart(new URLSearchParams('show=close')).id, 'close');
});
