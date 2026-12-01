import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { catalogCsv, catalogLink, catalogSettings, catalogWindow, compareCatalog, PERIODS } from '../app/labs/earthquakes/catalog-model.mjs';

const snapshot = PUBLIC_LAB_SNAPSHOTS['shaking-ground'];
const { data: { records, sourceSnapshot } } = JSON.parse(readFileSync(new URL(`../public${snapshot.path}`, import.meta.url)));
const window = catalogWindow(sourceSnapshot.url);

test('earthquake rates use an inclusive threshold and four full UTC calendar years', () => {
  const [first, second] = compareCatalog(records, [PERIODS[1], PERIODS[3]], 2.5, window);
  assert.deepEqual(first.years.map(year => year.count), [378, 706, 294, 215]);
  assert.deepEqual(second.years.map(year => year.count), [47, 29, 15, 67]);
  assert.equal(first.perYear, 398.25);
  assert.equal(second.perYear, 39.5);
  assert.equal(first.selected.length, 1593);
  assert.equal(second.selected.length, 158);
  assert.deepEqual(first.depthBands.map(band => band.count), [1, 575, 988, 27, 2]);
  assert.deepEqual(second.depthBands.map(band => band.count), [0, 11, 130, 17, 0]);
  assert.equal(first.depthBands[2].share, 988 / 1593);
  assert.equal(second.depthBands[2].share, 130 / 158);
  assert.ok(first.selected.some(row => row.magnitude === 2.5));
  for (const { curve, selected, medianDepth } of [first, second]) {
    assert.equal(medianDepth, 5);
    assert.ok(selected.every(row => row.magnitude >= 2.5));
    assert.ok(curve.every((point, index) => index === 0 || point.perYear <= curve[index - 1].perYear));
    assert.equal(curve.find(point => point.mag === 4.5).perYear, .25);
    assert.equal(curve.at(-1).perYear, 0);
  }
  const rows = catalogCsv([first, second]);
  assert.equal(rows.length, 1752);
  assert.equal(new Set(rows.slice(1).map(row => row[1])).size, 1751);
  assert.ok(rows.slice(1).every(row => row[5] && row.at(-1).startsWith('https://earthquake.usgs.gov/earthquakes/eventpage/')));
});

test('partial source coverage is not a rate and a zero depth remains a value', () => {
  const early = PERIODS[0];
  const [uncovered] = compareCatalog(records, [early], 1, { start: '2010-01-02', end: '2014-01-01' });
  const [partial] = compareCatalog(records, [early], 1, { start: '2010-01-01', end: '2013-12-31' });
  assert.equal(uncovered, null);
  assert.equal(partial, null);
  const zero = { id: 'a', magnitude: 2, year: 2012, longitude: -98, latitude: 38, depth: 0 };
  const noDepth = { ...zero, id: 'b', depth: null };
  const [result] = compareCatalog([zero, noDepth], [early], 2, window);
  assert.deepEqual(result.years.map(year => year.count), [0, 0, 2, 0]);
  assert.equal(result.medianDepth, 0);
  assert.equal(result.depthCount, 1);
  const [empty] = compareCatalog([zero, noDepth], [early], 5, window);
  assert.equal(empty.perYear, 0);
  assert.equal(empty.medianDepth, null);
});

test('depth bands assign each reported value once and exclude missing values from shares', () => {
  const early = PERIODS[0];
  const event = { magnitude: 2, year: 2012, longitude: -98, latitude: 38 };
  const inputs = [-0.1, 0, 0.1, 4.99, 5, 9.99, 10, 14.99, 15, null].map(depth => ({ ...event, depth }));
  const [result] = compareCatalog(inputs, [early], 2, window);
  assert.equal(result.selected.length, 10);
  assert.equal(result.depthCount, 9);
  assert.deepEqual(result.depthBands.map(band => band.count), [2, 2, 2, 2, 1]);
  assert.deepEqual(result.depthBands.map(band => band.share), [2 / 9, 2 / 9, 2 / 9, 2 / 9, 1 / 9]);
  const [noReportedDepth] = compareCatalog([{ ...event, depth: null }], [early], 2, window);
  assert.equal(noReportedDepth.selected.length, 1);
  assert.ok(noReportedDepth.depthBands.every(band => band.count === 0 && band.share === null));
});

test('shared comparisons fall back to distinct valid periods and bounded thresholds', () => {
  assert.deepEqual(catalogSettings(), { first: '2014', second: '2022', mag: 2.5, layer: 'both', event: '' });
  assert.deepEqual(catalogSettings({ first: '2022', second: '2022', mag: '-1' }), { first: '2022', second: '2018', mag: 2.5, layer: 'both', event: '' });
  assert.deepEqual(catalogSettings({ first: '2018', second: '2010', mag: '3.333' }), { first: '2018', second: '2010', mag: 3.3, layer: 'both', event: '' });
  assert.equal(catalogWindow('unknown'), null);
  assert.deepEqual(window, { start: '2010-01-01', end: '2026-11-16' });
});

test('event links round-trip bounded selections and remove unrelated or malformed parameters', () => {
  const settings = catalogSettings({ first: '2018', second: '2010', mag: '3.333', layer: '1', event: 'us7000la9a' });
  const url = new URL(catalogLink('https://kansasfrontiermatrix.com/labs/earthquakes?irrelevant=old&event=stale#old', settings));
  assert.deepEqual(catalogSettings(Object.fromEntries(url.searchParams)), settings);
  assert.equal(url.searchParams.has('irrelevant'), false); assert.equal(url.hash, '#catalog-map');
  for (const event of ['<script>', 'a'.repeat(121), ['us7000la9a'], null]) assert.equal(catalogSettings({ event }).event, '');
  assert.equal(catalogSettings({ layer: '__proto__' }).layer, 'both');
  const cleared = new URL(catalogLink(url.href, { ...settings, layer: 'both', event: '' }));
  assert.equal(cleared.hash, ''); assert.equal(cleared.searchParams.has('event'), false); assert.equal(cleared.searchParams.has('layer'), false);
});
