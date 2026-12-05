import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { coverageDescriptors, loadCoverageSource } from '../app/labs/county-coverage/coverage-loader.mjs';
import { buildCountyCoverage, COVERAGE_SOURCES, coverageCsv } from '../app/labs/county-coverage/coverage-model.mjs';
import { KANSAS_COUNTIES } from '../app/labs/county-model.mjs';

const manifest = JSON.parse(await readFile('app/labs/county-drought/snapshot-manifest.json', 'utf8'));
const descriptors = coverageDescriptors(manifest);
const calls = [];
const fetchImpl = async path => {
  calls.push(path);
  assert.ok(Object.values(descriptors).some(descriptor => descriptor.path === path));
  return new Response(await readFile('public' + path));
};
const inputs = Object.fromEntries(await Promise.all(COVERAGE_SOURCES.map(async source => [source.id,
  await loadCoverageSource(source.id, manifest, { fetchImpl })])));

test('four bounded existing public loaders verify the real files before coverage is counted', () => {
  assert.equal(calls.length, 4);
  assert.equal(new Set(calls).size, 4);
  assert.ok(calls.every(path => !path.startsWith('/api/')));
  const model = buildCountyCoverage(inputs, descriptors, manifest);
  assert.equal(model.scope, 'captured-public-files');
  assert.equal(model.checkedSources, 4);
  assert.deepEqual(model.rows.map(({ fips, name }) => ({ fips, name })), KANSAS_COUNTIES);
  assert.deepEqual(model.sources.map(source => [source.id, source.records, source.countiesPresent, source.countiesAbsent]), [
    ['census-mosaic', 630, 105, 0], ['county-conditions', 315, 105, 0],
    ['county-drought', 32865, 105, 0], ['air-and-health', 333, 17, 88],
  ]);
  for (const row of model.rows) {
    assert.equal(row.cells['census-mosaic'].records, 6);
    assert.equal(row.cells['county-conditions'].records, 3);
    assert.equal(row.cells['county-drought'].records, 313);
  }
  const acs = model.sources.find(source => source.id === 'county-conditions');
  assert.equal(acs.periodLabel, '2010–2014, 2015–2019, 2020–2024');
  assert.equal(acs.capturedAt, '2026-11-17T00:48:16+00:00');
  assert.equal(model.rows[0].cells['county-drought'].firstPeriod, '2020-01-07');
  assert.equal(model.rows[0].cells['county-drought'].lastPeriod, '2025-12-30');
  assert.equal(model.sources.at(-1).countiesPartial, 9);
});

test('not checked, active reads, failed checks and verified absence never collapse to zero', () => {
  const model = buildCountyCoverage({ 'county-conditions': { state: 'loading' },
    'county-drought': { state: 'unavailable' }, 'air-and-health': inputs['air-and-health'] }, descriptors, manifest);
  const county = model.rows.find(row => row.fips === '20001');
  assert.deepEqual(['census-mosaic', 'county-conditions', 'county-drought', 'air-and-health'].map(id => county.cells[id].state),
    ['not-checked', 'checking', 'unavailable', 'empty']);
  assert.deepEqual(Object.values(county.cells).map(cell => cell.records), [null, null, null, 0]);
  assert.equal(model.checkedSources, 1);
  assert.equal(county.cells['air-and-health'].periodsExamined, 26);
  const csv = coverageCsv(model);
  assert.equal(csv.length, 421);
  const absent = csv.find(row => row[0] === '20001' && row[2] === 'air-and-health');
  const failed = csv.find(row => row[0] === '20001' && row[2] === 'county-drought');
  assert.equal(absent[5], 0);
  assert.equal(failed[5], '');
  assert.equal(absent[15], descriptors['air-and-health'].sha256);
  assert.deepEqual(coverageCsv(model), csv, 'export is deterministic and contains no generated timestamp');
});

test('duplicate or misidentified county rows invalidate only their own source', () => {
  for (const mutate of [
    rows => rows.push({ ...rows[0] }),
    rows => { rows[0].fips = '99999'; },
    rows => { rows[0].name = 'Wrong County'; },
    rows => { rows[0].period = '2024'; },
  ]) {
    const altered = structuredClone(inputs['county-conditions']);
    mutate(altered.value.data.records);
    const model = buildCountyCoverage({ ...inputs, 'county-conditions': altered }, descriptors, manifest);
    assert.equal(model.checkedSources, 3);
    assert.equal(model.sources[1].state, 'unavailable');
    assert.equal(model.sources[1].records, null);
    assert.ok(model.rows.every(row => row.cells['county-conditions'].records === null));
    assert.equal(model.rows[0].cells['census-mosaic'].records, 6);
    assert.equal(model.rows[0].cells['county-drought'].records, 313);
  }
});

test('drought nulls represent missing assessments while zero drought shares remain records', () => {
  const altered = structuredClone(inputs['county-drought']);
  const customManifest = structuredClone(manifest);
  const first = altered.value.counties[0];
  assert.ok(first.values.some(values => values?.[0] === 100), 'the actual file contains reported no-drought weeks');
  first.values[0] = null;
  customManifest.snapshot.records--;
  const customDescriptors = { ...descriptors, 'county-drought': { ...descriptors['county-drought'], records: customManifest.snapshot.records } };
  const model = buildCountyCoverage({ ...inputs, 'county-drought': altered }, customDescriptors, customManifest);
  const cell = model.rows[0].cells['county-drought'];
  assert.equal(cell.state, 'present');
  assert.equal(cell.records, 312);
  assert.equal(cell.missingPeriods, 1);
  assert.equal(cell.firstPeriod, '2020-01-14');
  assert.equal(model.rows[1].cells['county-drought'].records, 313);
});

test('integrity failures, missing public files and unregistered sources cannot produce counts', async () => {
  const raw = await readFile('public' + descriptors['census-mosaic'].path);
  const altered = Buffer.from(raw);
  altered[altered.length - 1] ^= 1;
  await assert.rejects(loadCoverageSource('census-mosaic', manifest, { fetchImpl: async () => new Response(altered) }), /integrity/i);
  await assert.rejects(loadCoverageSource('county-drought', manifest, { fetchImpl: async () => new Response('', { status: 404 }) }), /could not be read/i);
  let externalRequests = 0;
  await assert.rejects(loadCoverageSource('crime-index', manifest, { fetchImpl: async () => { externalRequests++; } }), /outside/);
  assert.equal(externalRequests, 0);
});
