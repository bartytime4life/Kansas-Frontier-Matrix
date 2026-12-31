import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { dotShape } from '../app/labs/dot-columns-model.mjs';
import { catalogYears } from '../app/labs/earthquakes/catalog-model.mjs';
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
  for (const file of ['earthquakes/EarthquakeLab.jsx', 'tornado-season/TornadoSeason.jsx', 'daily-air-quality/daily-air-quality.jsx', 'dot-columns.jsx']) assert.doesNotMatch(await readFile(`app/labs/${file}`, 'utf8'), /Math\.(log|sqrt|cbrt)/, file);
});
