import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const cache = new Map();
/** Compiles an app module with its real imports, including the generated tables. */
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) { const table = { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) }; cache.set(path, table); return table; }
  const source = await readFile(`${path}.ts`, 'utf8'), modules = {}, exports = {};
  for (const [, name] of source.matchAll(/from "((?:\.\/|(?:\.\.\/)+)[^"]+)"/g)) modules[name] = await load(new URL(name, `file:///${path}`).pathname.slice(1));
  new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => modules[name]);
  cache.set(path, exports);
  return exports;
}
const { APPROVED_DATASETS } = await load('app/dataset-search');
const { DATASET_GROUPS } = await load('app/dataset-downloads');
const datasets = DATASET_GROUPS.flatMap(group => group.datasets), files = datasets.flatMap(dataset => dataset.files);
const table = async (dataset, name) => {
  const [head, ...rows] = (await readFile(`public${datasets.find(row => row.id === dataset).files.find(file => file.name === name).href}`, 'utf8')).trim().split(/\r?\n/);
  const at = head.split(',');
  return rows.map(row => { const cells = row.split(','); return Object.fromEntries(at.map((key, i) => [key, cells[i]])); });
};

test('every released dataset and every one of its files is on the page once', () => {
  assert.deepEqual(datasets.map(row => row.release).sort(), APPROVED_DATASETS.map(row => row.source.release).sort());
  assert.deepEqual(files.map(file => file.href).sort(), APPROVED_DATASETS.flatMap(row => row.files.map(file => file.href)).sort());
  assert.equal(new Set(datasets.map(row => row.id)).size, datasets.length);
  for (const row of datasets) assert.ok(row.years && row.terms.text && row.sources.length, row.id);
});

test('each file is served with the size and checksum the page shows', async () => {
  for (const file of files) {
    const bytes = await readFile(`public${file.href}`);
    assert.equal(bytes.length, file.bytes, file.href);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, file.href);
  }
  for (const row of datasets) {
    const sums = (await Promise.all(row.checksums.map(href => readFile(`public${href}`, 'utf8')))).join('\n');
    for (const file of row.files) assert.ok(sums.includes(file.sha256), file.href);
  }
});

test('every dataset may be used in paid work, and the boundary files credit the library', () => {
  for (const row of datasets) assert.doesNotMatch(row.terms.text, /BY-NC|non-commercial/i, row.id);
  assert.match(datasets.find(row => row.id === 'history').terms.text, /paid work included.*credit the Newberry Library/);
  assert.deepEqual(files.filter(file => file.about.includes("Credit: Newberry Library")).map(file => file.name).sort(), ["county_boundaries.geojson", "county_versions.csv"]);
});

test('the notes about gaps and coverage match the files', async () => {
  const years = (rows, key = 'year') => rows.map(row => Number(row[key]));
  const income = new Set(years(await table('income', 'kansas_income_years.csv')));
  assert.deepEqual(Array.from({ length: 32 }, (_, i) => 1993 + i).filter(year => !income.has(year)), [1994, 1996]);
  const permits = new Set((await table('housing', 'county_permit_years.csv')).map(row => row.county_fips));
  assert.ok(!permits.has('20049') && !permits.has('20179') && permits.size === 103, 'Elk and Sheridan have no permit rows');
  assert.equal(Math.min(...years((await table('age', 'county_age_summary_years.csv')).filter(row => row.median_age))), 2010);
  const crops = await table('crops', 'county_crop_years.csv');
  for (const [crop, first] of [['corn', 1958], ['sorghum', 1940], ['soybeans', 1940]]) assert.equal(Math.min(...years(crops.filter(row => row.crop === crop))), first, crop);
  assert.equal(Math.max(...years((await table('cattle', 'county_cattle_years.csv')).filter(row => row.on_feed_head))), 2013);
  assert.equal((await table('earthquakes', 'county_earthquakes.csv')).map(row => row.date_utc).sort()[0].slice(0, 4), '1981');
  const flow = years(await table('rivers', 'gauge_annual_flow.csv'), 'water_year');
  assert.deepEqual([Math.min(...flow), Math.max(...flow)], [1896, 2026]);
});

const { checkDownload } = await load('app/datasets/check-download');
const references = datasets.flatMap(({ id, release, files }) => files.map(({ name, bytes, sha256 }) => ({ id, release, name, bytes, sha256 })));

test('renamed downloads match their actual release and same-size edits fail', async () => {
  for (const file of files) {
    const bytes = await readFile(`public${file.href}`);
    const result = await checkDownload(new File([bytes], 'renamed'), references);
    assert.ok(result.matches.some(row => row.name === file.name && row.sha256 === file.sha256 && row.release === datasets.find(d => d.files.includes(file)).release));
    bytes[0] ^= 1;
    assert.deepEqual((await checkDownload(new File([bytes], file.name), references)).matches, []);
  }
});

test('rejects unexpected sizes before reading and separates read errors from mismatches', async () => {
  let reads = 0;
  const probe = { size: 0, async arrayBuffer() { reads++; throw new Error('read failed'); } };
  assert.match((await checkDownload(probe, references)).message, /size/);
  assert.equal(reads, 0);
  probe.size = references[0].bytes;
  assert.match((await checkDownload(probe, references)).message, /Unable/);
  assert.equal(reads, 1);
});
