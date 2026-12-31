import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { dotShape } from '../app/labs/dot-columns-model.mjs';
import { catalogYears } from '../app/labs/earthquakes/catalog-model.mjs';
import { dateAfterKey, dateMarks, dateUnder } from '../app/labs/rows-over-time-model.mjs';
import { nearestDot, yearStarts } from '../app/labs/dots-over-time-model.mjs';
import { DROUGHT, droughtStack } from '../app/labs/drought-words.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';

test('the tallest column of dots fits its space, and the dots are as large as that allows', () => {
  for (const [most, wide, high] of [[706, 20, 190], [706, 56, 270], [1, 60, 300], [0, 20, 100], [2136, 24, 190]]) {
    const { across, size } = dotShape(most, wide, high);
    assert.ok(size > 0 && across * size <= wide + 1e-6);
    assert.ok(Math.ceil(most / across) * size <= high + 1e-6, `${most} in ${wide} by ${high}`);
    if (size < 15) for (const other of [across - 1, across + 1]) if (other > 0) assert.ok(Math.min(wide / other, high / Math.ceil(most / other)) <= size + 1e-9);
  }
});

test('the earthquake picture counts every full year from the real catalog and leaves the unfinished one out', async () => {
  const { data } = JSON.parse(await readFile('public' + PUBLIC_LAB_SNAPSHOTS['shaking-ground'].path));
  const years = catalogYears(data.records, 2.5, { start: '2010-01-01', end: '2026-11-16' });
  assert.deepEqual(years.map(item => [item.year, item.rows.length]), [[2010, 2], [2011, 0], [2012, 0], [2013, 11], [2014, 378], [2015, 706], [2016, 294], [2017, 215], [2018, 152], [2019, 88], [2020, 57], [2021, 87], [2022, 47], [2023, 29], [2024, 15], [2025, 67]]);
  for (const { rows, strong, middle } of years) assert.equal(rows.filter(row => row.magnitude >= 3).length, strong + middle);
  assert.deepEqual(catalogYears(data.records, 2.5, null), []);
});

test('no bar in these labs is drawn on a hidden scale', async () => {
  for (const file of ['earthquakes/EarthquakeLab.jsx', 'tornado-season/TornadoSeason.jsx', 'daily-air-quality/daily-air-quality.jsx', 'dot-columns.jsx', 'dots-over-time.jsx', 'rows-over-time.jsx', 'soil-profile/soil-profile.jsx', 'sunlight-and-sky/sunlight-and-sky.jsx', 'terrain/TerrainScience.jsx', 'water-chemistry/WaterChemistry.jsx', 'drought-replay/DroughtReplay.jsx']) assert.doesNotMatch(await readFile(`app/labs/${file}`, 'utf8'), /Math\.(log|sqrt|cbrt)/, file);
});

test('a picture over time marks its dates, follows a touch and the arrow keys, and never leaves its records', () => {
  const day = (month, date) => `2025-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`, year = Array.from({ length: 12 }, (_, m) => Array.from({ length: 28 }, (_, d) => day(m + 1, d + 1))).flat();
  assert.deepEqual(dateMarks(year, 800).map(mark => mark.text), ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  assert.ok(dateMarks(year, 300).length <= 6, 'a narrow picture names fewer months');
  assert.deepEqual(dateMarks(['2020-12-29', '2021-01-05', '2022-01-04'], 800), [{ i: 0, text: '2020' }, { i: 1, text: '2021' }, { i: 2, text: '2022' }]);
  assert.deepEqual([dateUnder(-5, 100, 10), dateUnder(55, 100, 10), dateUnder(100, 100, 10)], [0, 5, 9]);
  assert.deepEqual(['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter'].map(key => dateAfterKey(key, 0, 24)), [1, 0, 0, 23, null]); assert.equal(dateAfterKey('ArrowRight', 23, 24), 23);
});

test('drought levels stack to the share of land in drought, without counting any land twice', () => {
  const bars = droughtStack([100, 80, 30, 0]); assert.deepEqual(bars.map(([from, to]) => [from, to]), [[80, 100], [30, 80], [0, 30], [0, 0]]);
  assert.equal(new Set(DROUGHT.map(level => level.color)).size, 4);
});

test('a picture of samples finds the dot under a touch and names each calendar year', () => {
  assert.equal(nearestDot([[10, 10], [50, 90], [60, 20]], 52, 80), 1); assert.equal(nearestDot([[10, 10], [50, 90]], 0, 0), 0);
  assert.deepEqual(yearStarts('2019-01-01', '2022-12-31').map(year => year.from), ['2019-01-01', '2020-01-01', '2021-01-01', '2022-01-01']);
});
