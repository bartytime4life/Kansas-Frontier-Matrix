import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { busiestDate, displayRating, mapCoverage, PERIODS, seasonCsv, seasonSettings, summarizeSeason, summarizeYears } from '../app/labs/tornado-season/season-model.mjs';

const snapshot = PUBLIC_LAB_SNAPSHOTS['tornado-tracks'];
const { data: { records } } = JSON.parse(readFileSync(new URL(`../public${snapshot.path}`, import.meta.url)));

test('monthly shares count tracks and distinct reported dates with separate denominators', () => {
  const recent = summarizeSeason(records, PERIODS[0]);
  assert.equal(recent.tracks, 1306);
  assert.equal(recent.days, 329);
  assert.equal(recent.aprilJuneTracks, 1052);
  assert.equal(recent.aprilJuneDays, 220);
  assert.deepEqual(busiestDate(recent.months), { date: '2008-05-23', tracks: 68 });
  const all = summarizeSeason(records, PERIODS[2]);
  assert.equal(all.tracks, 4582);
  assert.equal(all.days, 1489);
  assert.equal(all.months.length, 12);
  assert.equal(new Set(all.months.flatMap(month => month.rows.map(row => row.id))).size, all.tracks);
});

test('the map limits location display independently of the count and free export', () => {
  const historical = summarizeSeason(records, PERIODS[1]);
  const cohort = historical.months.flatMap(month => month.rows);
  assert.equal(cohort.length, 3130);
  const coverage = mapCoverage(cohort);
  assert.equal(coverage.starts.length, 3127);
  assert.equal(coverage.paths.length, 1584);
  const outside = cohort.find(row => row.longitude === -90.68);
  assert.ok(outside);
  assert.ok(!coverage.starts.includes(outside));
  const [header, exportRow] = seasonCsv([outside]);
  assert.equal(exportRow[header.indexOf('start_longitude')], -90.68);
  assert.equal(exportRow[header.indexOf('end_latitude')], undefined);
  assert.equal(exportRow[header.indexOf('end_longitude')], undefined);
  assert.equal(displayRating({ date: '2007-01-31', magnitude: 2 }), 'F2');
  assert.equal(displayRating({ date: '2007-02-01', magnitude: 2 }), 'EF2');
  assert.equal(displayRating({ date: '2025-09-14', magnitude: null }), 'Unknown');
});

test('annual counts preserve both monthly totals and count each archive year once', () => {
  const recent = summarizeSeason(records, PERIODS[0]);
  const may = summarizeYears([recent.months[4]], PERIODS[0]);
  assert.equal(may.years.length, 18);
  assert.equal(may.years.reduce((sum, entry) => sum + entry.tracks, 0), 627);
  assert.equal(may.years.reduce((sum, entry) => sum + entry.days, 0), 100);
  assert.equal(may.tracks.median, 28);
  assert.equal(may.days.median, 5);
  assert.deepEqual(may.years.find(entry => entry.year === 2019), { year: 2019, tracks: 54, days: 11 });
  const fullYears = summarizeYears(recent.months, PERIODS[0]);
  assert.equal(fullYears.tracks.median, 63.5);
  assert.equal(fullYears.days.median, 17);
});

test('a zero-record year contributes to the median and has no busiest date', () => {
  const december = summarizeSeason(records, PERIODS[0]).months[11];
  const annual = summarizeYears([december], PERIODS[0]);
  assert.equal(annual.years.filter(entry => entry.tracks === 0).length, 16);
  assert.deepEqual(annual.years.at(-1), { year: 2025, tracks: 0, days: 0 });
  assert.deepEqual(annual.tracks, { median: 0, min: 0, max: 8 });
  assert.deepEqual(annual.days, { median: 0, min: 0, max: 1 });
  assert.equal(busiestDate([december], 2025), null);
  assert.deepEqual(busiestDate([december], 2014), { date: '2014-12-14', tracks: 1 });
});

test('shared period, month and year settings are bounded and an empty selection has no busiest day', () => {
  assert.deepEqual(seasonSettings({ period: 'all', month: '12', year: '2007', layer: 'lines' }), { period: 'all', month: 12, year: 2007, layer: 'lines' });
  assert.deepEqual(seasonSettings({ period: 'historical', month: '5', year: '2019' }), { period: 'historical', month: 5, year: 0, layer: 'starts' });
  assert.deepEqual(seasonSettings({ period: 'forecast', month: '13', year: ['2025', '2024'], layer: 'unsupported' }), { period: 'recent', month: 0, year: 0, layer: 'starts' });
  assert.equal(busiestDate(summarizeSeason([], PERIODS[0]).months), null);
});
