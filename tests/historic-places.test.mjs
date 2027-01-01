import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { drawnIn, historicPlaces, leftOut } from '../scripts/prepare-historic-places.mjs';

const data = JSON.parse(await readFile('app/explore/historic-places/places.generated.json', 'utf8')), map = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8'));

test('nothing listed as a site, or only by a site number, is in the dots or the lists', () => {
  assert.ok(data.places.length > 1200 && data.leftOut > 30);
  for (const place of data.places) assert.equal(leftOut({ resourceType: place.kind, name: place.name }), false, place.name);
  assert.ok(data.places.every(place => !('lat' in place) && !('lon' in place)));
  assert.equal(leftOut({ resourceType: 'site', name: 'Any' }), true); assert.equal(leftOut({ resourceType: 'object', name: 'Site No. AB00-001' }), true);
});

test('each dot is drawn in the county its record names; a place with a wrong point keeps its line and loses its dot', () => {
  const paths = new Map(map.counties.map(({ fips, path }) => [fips, path]));
  for (const place of data.places) assert.ok(place.at.every(at => drawnIn(paths.get(place.county), at)), place.name);
  assert.equal(data.places.filter(place => !place.at.length).length, data.astray); assert.ok(data.astray > 0 && data.astray < 30);
});

test('two points of one listing are one place with two dots, and a short list is refused', () => {
  const feature = (refnum, name, resourceType, at) => ({ geometry: { type: 'Point', coordinates: at }, properties: { refnum, name, resourceType, county: 'Allen', city: 'Iola', certified: '1971-01', landmark: false, recordUrl: null } });
  const many = Array.from({ length: 1001 }, (_, i) => feature(`R${i}`, `House ${i}`, 'building', [886, 358])), feed = { feed: 'nps-nrhp-places', retrievedAt: '2027-01-01T00:00:00Z', data: { features: [...many, feature('R0', 'House 0', 'building', [887, 358]), feature('R1', 'House 1', 'building', [5, 5]), feature('FAR', 'Far House', 'building', [5, 5]), feature('S1', 'A site', 'site', [1, 1])] } };
  const made = historicPlaces(feed, map.counties, at => at);
  assert.equal(made.places.length, 1002); assert.equal(made.leftOut, 1); assert.deepEqual(made.places.find(place => place.name === 'House 0').at, [[886, 358], [887, 358]]); assert.equal(made.astray, 1);
  assert.throws(() => historicPlaces({ ...feed, data: { features: [] } }, map.counties, at => at));
});
