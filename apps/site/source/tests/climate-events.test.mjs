import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { analyseClimate, validateSnapshot } from '../app/labs/heat-and-rain/climate-model.mjs';
import { analyseClimateEvents, climateEventCsv, climateEventReceipt } from '../app/labs/heat-and-rain/climate-events.mjs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('app/labs/heat-and-rain/snapshot-manifest.json', root)));
const descriptor = manifest.stations[1];
const snapshot = JSON.parse(await readFile(new URL(`public${descriptor.url}`, root)));
const raw = (amount, flag = '', quality = '') => [amount, flag, quality, 'W'];
function fixture(readings = {}, selection = {}) {
  const sample = structuredClone(snapshot);
  sample.records = sample.records.map(row => ({ date: row.date, tmax: null, tmin: null, prcp: null, ...readings[row.date] }));
  return analyseClimate(sample, { year: 2025, month: 1, ...selection });
}

test('ranked heat runs stop at missing dates and retain both neighboring boundary states', () => {
  const analysis = fixture({
    '2025-01-02': { tmax: raw(322) }, '2025-01-03': { tmax: raw(380) }, '2025-01-04': { tmax: raw(340) },
    '2025-01-06': { tmax: raw(360) }, '2025-01-07': { tmax: raw(350) }, '2025-01-08': { tmax: raw(300) },
  });
  const result = analyseClimateEvents(analysis);
  assert.deepEqual(result.support, { expectedDays: 31, validDays: 6, unavailableDays: 25, matchingDays: 5 });
  assert.deepEqual(result.events, [
    { from: '2025-01-02', to: '2025-01-04', days: 3, peakC: 38, totalMm: null, startBoundary: 'unavailable-day', endBoundary: 'unavailable-day' },
    { from: '2025-01-06', to: '2025-01-07', days: 2, peakC: 36, totalMm: null, startBoundary: 'unavailable-day', endBoundary: 'nonmatching-day' },
  ]);
  assert.equal(analyseClimateEvents(analysis, { minimumDays: 4 }).events.length, 0);
  assert.equal(analyseClimateEvents(analysis, { minimumDays: 4 }).support.matchingDays, 5);
});

test('equal-length events use earliest start and selection edges remain unknown continuation', () => {
  const result = analyseClimateEvents(fixture({
    '2025-01-01': { tmax: raw(400) }, '2025-01-02': { tmax: raw(400) },
    '2025-01-30': { tmax: raw(500) }, '2025-01-31': { tmax: raw(500) },
  }));
  assert.equal(result.events[0].from, '2025-01-01');
  assert.equal(result.events[0].startBoundary, 'selection-edge');
  assert.equal(result.events[1].endBoundary, 'selection-edge');
});

test('leap days are consecutive and month windows never borrow days outside the selection', () => {
  const readings = Object.fromEntries(['2024-02-28', '2024-02-29', '2024-03-01'].map(date => [date, { tmax: raw(350) }]));
  assert.equal(analyseClimateEvents(fixture(readings, { year: 2024, month: 0 })).events[0].days, 3);
  const february = analyseClimateEvents(fixture(readings, { year: 2024, month: 2 }));
  assert.equal(february.support.expectedDays, 29);
  assert.equal(february.events[0].days, 2);
  assert.equal(february.events[0].endBoundary, 'selection-edge');
});

test('freezing is inclusive at zero and inconsistent or quality-withheld temperatures break runs', () => {
  const result = analyseClimateEvents(fixture({
    '2025-01-01': { tmin: raw(0), tmax: raw(20) }, '2025-01-02': { tmin: raw(-50), tmax: raw(20) },
    '2025-01-03': { tmin: raw(-60, '', 'X') },
    '2025-01-04': { tmin: raw(-80), tmax: raw(-90) },
    '2025-01-05': { tmin: raw(-100) },
  }), { kind: 'frost', minimumDays: 1 });
  assert.equal(result.support.validDays, 3);
  assert.equal(result.events[0].peakC, -5);
  assert.equal(result.events[0].days, 2);
  assert.equal(result.events[1].days, 1);
});

test('wet events exclude trace, partial periods and presumed zero without filling gaps', () => {
  const analysis = fixture({
    '2025-01-01': { prcp: raw(10) }, '2025-01-02': { prcp: raw(0, 'T') },
    '2025-01-03': { prcp: raw(20) }, '2025-01-04': { prcp: raw(30, 'A') },
    '2025-01-05': { prcp: raw(0) }, '2025-01-06': { prcp: raw(10, 'D') },
    '2025-01-07': { prcp: raw(20) }, '2025-01-08': { prcp: raw(0, 'P') },
  });
  const result = analyseClimateEvents(analysis, { kind: 'wet' });
  assert.equal(result.support.validDays, 5);
  assert.equal(result.support.matchingDays, 4);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].totalMm, 3);
  assert.equal(result.events[0].from, '2025-01-06');
  assert.equal(result.events[0].endBoundary, 'unavailable-day');
});

test('no matching event and no eligible observations retain different support', () => {
  const missing = analyseClimateEvents(fixture());
  const observed = analyseClimateEvents(fixture({ '2025-01-02': { tmax: raw(200) } }));
  assert.deepEqual(missing.events, []);
  assert.deepEqual(observed.events, []);
  assert.equal(missing.support.validDays, 0);
  assert.equal(observed.support.validDays, 1);
});

test('invalid settings and malformed calendars fail instead of producing continuous runs', () => {
  const analysis = fixture();
  for (const kind of ['rain', 'toString', null]) assert.throws(() => analyseClimateEvents(analysis, { kind }));
  for (const minimumDays of [0, -1, 367, 1.5, '2', Infinity]) assert.throws(() => analyseClimateEvents(analysis, { minimumDays }));
  for (const edit of [days => days.pop(), days => days.reverse(), days => { days[1].date = days[0].date; }]) {
    const altered = structuredClone(analysis);
    edit(altered.days);
    assert.throws(() => analyseClimateEvents(altered), /calendar/);
  }
});

test('every shipped station/year agrees with independent day counts and never mutates observations', async () => {
  for (const item of manifest.stations) {
    const bytes = await readFile(new URL(`public${item.url}`, root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
    const actual = validateSnapshot(JSON.parse(bytes), item);
    const before = JSON.stringify(actual);
    for (let year = 2020; year <= 2025; year++) {
      const analysis = analyseClimate(actual, { year });
      for (const [kind, count, element] of [['heat', 'hotDays', 'tmax'], ['frost', 'frostDays', 'tmin'], ['wet', 'wetDays', 'prcp']]) {
        const result = analyseClimateEvents(analysis, { kind, minimumDays: 1 });
        assert.equal(result.support.matchingDays, analysis[count]);
        assert.equal(result.support.validDays, analysis.valid[element]);
        assert.equal(result.events.reduce((sum, event) => sum + event.days, 0), analysis[count]);
        for (const event of result.events) {
          const days = analysis.days.filter(day => day.date >= event.from && day.date <= event.to);
          assert.equal(days.length, event.days);
          assert.ok(days.every(day => day[element].state === 'reported'));
        }
        assert.equal(climateEventReceipt(result, item).snapshot.sha256, item.sha256);
      }
    }
    assert.equal(JSON.stringify(actual), before);
  }
});

test('JSON and CSV retain selection, counts, boundaries and exact source/snapshot provenance', () => {
  const result = analyseClimateEvents(fixture({ '2025-01-01': { prcp: raw(125) }, '2025-01-02': { prcp: raw(15) } }), { kind: 'wet' });
  const receipt = climateEventReceipt(result, descriptor);
  assert.equal(receipt.scope, 'provider-context');
  assert.deepEqual(receipt.events, result.events);
  assert.equal(receipt.selection.wetMm, 1);
  assert.equal(receipt.source.sha256, descriptor.source.sha256);
  assert.match(receipt.limitations.join(' '), /not formal heatwave/);
  const [columns, row] = climateEventCsv(result, descriptor).trim().split('\r\n').map(line => JSON.parse(`[${line}]`));
  const values = Object.fromEntries(columns.map((column, index) => [column, row[index]]));
  assert.equal(values.confirmed_days, '2');
  assert.equal(values.quantified_precipitation_mm, '14');
  assert.equal(values.start_boundary, 'selection-edge');
  assert.equal(values.snapshot_sha256, descriptor.sha256);
});

test('zero-event CSV emits a support-only row and mismatched evidence is refused', () => {
  const result = analyseClimateEvents(fixture());
  const [columns, row] = climateEventCsv(result, descriptor).trim().split('\r\n').map(line => JSON.parse(`[${line}]`));
  const values = Object.fromEntries(columns.map((column, index) => [column, row[index]]));
  assert.equal(values.valid_days, '0');
  assert.equal(values.event_from, '');
  for (const patch of [{ id: 'other' }, { source: { ...descriptor.source, sha256: '0'.repeat(64) } }, { url: '/different.json' }, { bytes: 0 }, { sha256: 'invalid' }]) {
    assert.throws(() => climateEventReceipt(result, { ...descriptor, ...patch }), /evidence/);
    assert.throws(() => climateEventCsv(result, { ...descriptor, ...patch }), /evidence/);
  }
});
