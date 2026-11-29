import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, webcrypto } from 'node:crypto';
import { analyseClimate, analyseCornHeat, climateReading, climateCsv, climateReceipt, cornHeatCsv, readingLabel, validateSnapshot } from '../app/labs/heat-and-rain/climate-model.mjs';
import { loadClimateSnapshot } from '../app/labs/heat-and-rain/snapshot-loader.mjs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('app/labs/heat-and-rain/snapshot-manifest.json', root), 'utf8'));
const descriptor = manifest.stations[1];
const bytes = await readFile(new URL(`public${descriptor.url}`, root));
const actual = JSON.parse(bytes);
const raw = (n, m = '', q = '', s = 'W') => [n, m, q, s];
const copy = () => structuredClone(actual);

test('NOAA scale, genuine zero, trace and qualification have distinct meanings', () => {
  assert.equal(climateReading(raw(322), 'tmax').value, 32.2);
  assert.equal(climateReading(raw(125), 'prcp').value, 12.5);
  assert.equal(climateReading(raw(0), 'prcp').value, 0);
  assert.equal(climateReading(raw(0, 'T'), 'prcp').state, 'trace');
  assert.equal(climateReading(raw(0, 'T'), 'prcp').value, null);
  for (const [tuple, state] of [[raw(-9999), 'missing'], [null, 'missing'], [raw(0, 'P'), 'missing-presumed-zero'],
    [raw(10, '', 'X'), 'quality-withheld'], [raw(0, 'H'), 'precipitation-noted'], [raw(0, 'I'), 'precipitation-not-reported'],
    [raw(-1), 'unqualified'], [raw(0, 'Z'), 'unqualified'], [raw(0, '', '', ''), 'unqualified'], [raw(10, 'T'), 'unqualified']]) {
    const r = climateReading(tuple, 'prcp'); assert.equal(r.state, state); assert.equal(r.value, null);
  }
  assert.equal(climateReading(raw(340, 'H'), 'tmax').value, 34);
  assert.equal(climateReading(raw(340, 'T'), 'tmax').state, 'unqualified');
  assert.throws(() => climateReading(['0', '', '', 'W'], 'prcp'));
});

test('partial GHCN precipitation periods preserve raw readings without counting as completed days', () => {
  for (const flag of ['A', 'C', 'E']) {
    for (const amount of [0, 125]) {
      const reading = climateReading(raw(amount, flag), 'prcp');
      assert.equal(reading.state, 'partial-period');
      assert.equal(reading.value, null);
      assert.equal(reading.raw, amount);
      assert.equal(reading.measurementFlag, flag);
      assert.match(readingLabel(reading, 'prcp'), /partial precipitation period/);
    }
    assert.equal(climateReading(raw(125, flag, 'X'), 'prcp').state, 'quality-withheld');
  }
  for (const flag of ['B', 'D', 'F', 'G']) assert.equal(climateReading(raw(125, flag), 'prcp').value, 12.5);
  const s = copy();
  s.records = s.records.map(row => ({ ...row, prcp: null }));
  s.records[0].prcp = raw(125, 'A');
  s.records[1].prcp = raw(40, 'D');
  const analysis = analyseClimate(s, { year: 2020, month: 1, wetMm: 1 });
  assert.equal(analysis.valid.prcp, 1);
  assert.equal(analysis.wetDays, 1);
  assert.equal(analysis.rainMm, 4);
  assert.equal(analysis.partialPrecipitationDays, 1);
  assert.match(climateCsv(analysis), /,partial-period,125,A,,W,/);
  assert.equal(climateReceipt(analysis, descriptor).support.partialPrecipitationDays, 1);
});

test('all shipped station calendars, source identity and hashes are checked', async () => {
  assert.equal(manifest.scope, 'provider-context');
  for (const item of manifest.stations) {
    const data = await readFile(new URL(`public${item.url}`, root));
    assert.equal(data.length, item.bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), item.sha256);
    const snapshot = validateSnapshot(JSON.parse(data), item);
    assert.equal(snapshot.records.length, 2192);
    for (let year = 2020; year <= 2025; year++) {
      const result = analyseClimate(snapshot, { year });
      assert.equal(result.expected, year % 4 === 0 ? 366 : 365);
      assert.equal(result.monthly.reduce((n, month) => n + month.expected, 0), result.expected);
      assert.equal(result.monthly.reduce((n, month) => n + month.traceDays, 0), result.traceDays);
    }
  }
});

test('calendar validation rejects a wrong station, duplicate date, sparse field or different source receipt', () => {
  let s = copy(); s.station.id = manifest.stations[0].id; assert.throws(() => validateSnapshot(s, descriptor));
  s = copy(); s.records[1].date = s.records[0].date; assert.throws(() => validateSnapshot(s, descriptor));
  s = copy(); s.records.pop(); assert.throws(() => validateSnapshot(s, descriptor));
  s = copy(); delete s.records[0].prcp; assert.throws(() => validateSnapshot(s, descriptor));
  s = copy(); s.source.sha256 = '0'.repeat(64); assert.throws(() => validateSnapshot(s, descriptor));
});

test('February leap-day support, thresholds, zero and trace sums use independent support', () => {
  const s = copy();
  s.records = s.records.map(row => ({ date: row.date, tmax: null, tmin: null, prcp: null }));
  Object.assign(s.records.find(row => row.date === '2024-02-28'), { tmax: raw(350), tmin: raw(0), prcp: raw(10) });
  Object.assign(s.records.find(row => row.date === '2024-02-29'), { tmax: raw(349), tmin: raw(1), prcp: raw(0, 'T') });
  Object.assign(s.records.find(row => row.date === '2024-02-27'), { tmax: raw(999, '', 'X'), tmin: raw(-9999), prcp: raw(0) });
  const a = analyseClimate(s, { year: 2024, month: 2, heatC: 35, wetMm: 1 });
  assert.equal(a.expected, 29); assert.deepEqual(a.valid, { tmax: 2, tmin: 2, prcp: 2 });
  assert.equal(a.hotDays, 1); assert.equal(a.frostDays, 1); assert.equal(a.wetDays, 1);
  assert.equal(a.rainMm, 1); assert.equal(a.traceDays, 1);
  assert.equal(a.excluded.prcp, 27);
  assert.equal(analyseClimate(s, { year: 2023, month: 2 }).expected, 28);
  assert.equal(analyseClimate(s, { year: 2024, month: 1 }).rainMm, null);
});

test('physically inconsistent daily temperatures are excluded together', () => {
  const s = copy(); Object.assign(s.records[0], { tmax: raw(10), tmin: raw(20) });
  const a = analyseClimate(s, { year: 2020, month: 1 });
  assert.equal(a.days[0].tmax.state, 'inconsistent-temperatures');
  assert.equal(a.days[0].tmin.value, null);
});

test('modified corn heat includes the leap day, caps both extremes and keeps gaps distinct from zero', () => {
  const values = {
    '2024-02-28': [raw(350), raw(80)],
    '2024-02-29': [raw(95), raw(40)],
    '2024-03-01': [raw(266, '', 'X'), raw(177)],
    '2024-03-02': [raw(155), raw(160)],
    '2024-03-03': [raw(201), raw(200)],
    '2024-03-05': [raw(411), raw(311)],
  };
  const s = copy();
  s.records = s.records.map(({ date }) => {
    const [tmax, tmin] = values[date] ?? [null, null];
    return { date, tmax, tmin, prcp: null };
  });
  const result = analyseCornHeat(s, { year: 2024, from: '2024-02-28', to: '2024-03-05' });
  assert.equal(result.expected, 7);
  assert.equal(result.paired, 4);
  assert.equal(result.degreeDaysC, 40.05);
  assert.deepEqual(result.days.map(day => day.degreeDaysC), [10, 0, null, null, 10.05, null, 20]);
  assert.deepEqual(result.monthly, [
    { month: '2024-02', expected: 2, paired: 2, degreeDaysC: 10 },
    { month: '2024-03', expected: 5, paired: 2, degreeDaysC: 30.05 },
  ]);
  const noData = analyseCornHeat(s, { year: 2024, from: '2024-03-04', to: '2024-03-04' });
  assert.equal(noData.degreeDaysC, null);
  assert.equal(noData.monthly[0].degreeDaysC, null);

  const csv = cornHeatCsv(result, descriptor);
  const [header, ...rows] = csv.trimEnd().split('\r\n').map(row => row.split(','));
  const column = name => header.indexOf(name);
  assert.deepEqual(rows.map(row => row[column('corn_degree_days_F')]), ['18', '0', '', '', '18.09', '', '36']);
  assert.equal(rows[2][column('tmax_qflag')], 'X');
  assert.equal(rows[2][column('tmax_state')], 'quality-withheld');
  assert.equal(rows[2][column('source_sha256')], descriptor.source.sha256);
  assert.equal(rows[2][column('snapshot_sha256')], descriptor.sha256);
  assert.equal(rows[2][column('method_url')], 'https://mesonet.k-state.edu/agriculture/degreedays/');
  assert.throws(() => cornHeatCsv(result, manifest.stations[0]), /match the current station/);
});

test('corn heat requires an actual ordered window in the station year and the full daily calendar', () => {
  for (const [year, from, to] of [[2023, '2023-02-29', '2023-03-01'], [2024, '2023-12-31', '2024-01-01'],
    [2024, '2024-04-31', '2024-06-01'], [2024, '2024-06-02', '2024-06-01']]) {
    assert.throws(() => analyseCornHeat(actual, { year, from, to }), /valid start and end date/);
  }
  const s = copy();
  s.records = s.records.filter(row => row.date !== '2024-02-29');
  assert.throws(() => analyseCornHeat(s, { year: 2024, from: '2024-02-28', to: '2024-03-01' }), /calendar is incomplete/);
});

test('invalid selections cannot silently become different calendar windows', () => {
  for (const options of [{ year: 2019 }, { year: 2026 }, { month: 13 }, { month: -1 }, { heatC: NaN }, { wetMm: 0 }, { wetMm: 501 }]) {
    assert.throws(() => analyseClimate(actual, options));
  }
});

test('CSV and JSON receipts preserve qualification, units, source identity and exact settings', () => {
  const s = copy(); s.records[0].prcp = raw(0, 'T'); s.records[1].tmin = raw(0);
  const a = analyseClimate(s, { year: 2020, month: 1, heatC: 35, wetMm: 2.54 });
  const csv = climateCsv(a, 'imperial');
  assert.match(csv, /tmax_F/); assert.match(csv, /prcp_in/); assert.match(csv, /trace,0,T,,W/);
  assert.match(csv, /PRCP is liquid-equivalent precipitation/);
  assert.match(csv, new RegExp(descriptor.source.sha256));
  assert.equal(csv.split('\r\n').length, 33);
  assert.equal(readingLabel(climateReading(raw(254), 'prcp'), 'prcp', 'imperial'), '1.00 in');
  assert.equal(readingLabel(climateReading(raw(0), 'tmin'), 'tmin', 'imperial'), '32.0 °F');
  assert.equal(readingLabel(climateReading(raw(0, 'T'), 'prcp'), 'prcp'), 'Trace (unquantified)');
  const receipt = climateReceipt(a, descriptor, 'imperial');
  assert.equal(receipt.selection.wetMm, 2.54); assert.equal(receipt.snapshot.sha256, descriptor.sha256);
  assert.match(receipt.method, /can include melted snow/);
  assert.ok(receipt.limitations.some(s => /occurrence of frost/.test(s)));
  assert.equal(receipt.scope, 'provider-context'); assert.throws(() => climateReceipt(a, manifest.stations[0]));
  const uiContext = { inspectedDate: '2020-01-17', view: 'rain', cornWindow: { from: '2020-04-01', to: '2020-10-31' } };
  const replayReceipt = climateReceipt(a, descriptor, 'imperial', uiContext);
  assert.deepEqual(replayReceipt.uiContext, uiContext);
  assert.deepEqual(replayReceipt.metrics, receipt.metrics, 'display replay does not change the source-derived analysis');
  assert.deepEqual(replayReceipt.source, receipt.source);
  uiContext.cornWindow.from = '2020-05-01';
  assert.equal(replayReceipt.uiContext.cornWindow.from, '2020-04-01', 'receipt captures its own immutable selection values');
  for (const context of [
    { ...uiContext, inspectedDate: '2020-02-01' },
    { ...uiContext, inspectedDate: '2020-01-32' },
    { ...uiContext, view: 'snow' },
    { ...uiContext, cornWindow: { from: '2021-04-01', to: '2021-10-31' } },
    { ...uiContext, cornWindow: { from: '2020-10-31', to: '2020-04-01' } },
  ]) assert.throws(() => climateReceipt(a, descriptor, 'imperial', context), /context must match/);
});

const loaderOptions = fetchImpl => ({ fetchImpl, cryptoImpl: webcrypto });
test('loader verifies exact source snapshot bytes before returning data', async () => {
  const result = await loadClimateSnapshot(descriptor, loaderOptions(async () => new Response(bytes)));
  assert.equal(result.station.id, descriptor.id);
});

test('loader rejects non-2xx, truncated, overlong and hash-tampered replies', async () => {
  const tampered = Buffer.from(bytes); tampered[100] ^= 1;
  for (const response of [new Response('oops', { status: 503 }), new Response(bytes.subarray(0, 100)),
    new Response(Buffer.concat([bytes, Buffer.from('extra')])), new Response(tampered),
    new Response(bytes, { headers: { 'content-length': '2000000' } })]) {
    await assert.rejects(loadClimateSnapshot(descriptor, loaderOptions(async () => response)));
  }
});

test('loader times out stalled headers and body even when a transport ignores AbortSignal', async () => {
  const fast = fetchImpl => ({ ...loaderOptions(fetchImpl), timeoutMs: 50 });
  await assert.rejects(loadClimateSnapshot(descriptor, fast(() => new Promise(() => {}))), /timed out/);
  let cancelled = false;
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([123])); }, cancel() { cancelled = true; } });
  await assert.rejects(loadClimateSnapshot(descriptor, fast(async () => new Response(stream))), /timed out/);
  assert.equal(cancelled, true);
});

test('aborting a superseded station prevents a successful completion', async () => {
  const controller = new AbortController();
  const read = loadClimateSnapshot(descriptor, { ...loaderOptions(() => new Promise(() => {})), signal: controller.signal });
  controller.abort(); await assert.rejects(read, { name: 'AbortError' });
});
