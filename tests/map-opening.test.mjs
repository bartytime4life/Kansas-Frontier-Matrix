import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentHarness } from './component-harness.mjs';

const plain = value => JSON.parse(JSON.stringify(value));
const topics = await componentHarness('app/layer-workspaces.ts', {});
const startup = await componentHarness('app/explorer-startup.ts', { './layer-workspaces': topics.exports });
const groups = [{ range: 'under 2', color: '#111111' }, { range: '2 to 10', color: '#222222' }];
const opening = (await componentHarness('app/map-opening.ts', {
  './population-prisms': { KANSAS_DENSITY_GROUPS: groups },
  './map-start': { STARTING_MAPS: [{ topic: 'weather', name: 'Weather' }, { topic: 'water', name: 'Rivers' }, { topic: 'people', name: 'People' }] },
})).exports;
const observatory = (await componentHarness('app/observatory/opening.ts', {}, { URLSearchParams })).exports;
const drought = (search, saved = null) => startup.exports.opensOnDrought(new URLSearchParams(search), saved);

test('only a plain first visit opens on drought; every saved view and shared link opens as it was left', () => {
  for (const search of ['', 'map=expert', 'map=expert&utm_source=news', 'ref=mail', 'fbclid=x']) assert.equal(drought(search), true, search);
  for (const search of ['topic=water', 'map=expert&l=', 'map=expert&l=&ctx=', 'c=-98,38&z=7', 'f=record', 'drought=2012-08-07', 'base=satellite', 'panel=layers', 'place=Wichita']) assert.equal(drought(search), false, search);
  assert.equal(drought('map=expert', []), false, 'layers saved as none stay none');
  assert.equal(drought('map=expert', ['roads']), false);
});

test('the drought sentence states the shares it was given and never turns a small share into none', () => {
  assert.equal(opening.droughtSentence([40, 9.2, 1, 0, 0], false), '9% of Kansas is in drought.');
  assert.equal(opening.droughtSentence([40, 9.2, 1, 0, 0], true), 'About 9% of Kansas is in drought.');
  assert.equal(opening.droughtSentence([40, 0.4, 0, 0, 0], false), 'Less than 1% of Kansas is in drought.');
  assert.equal(opening.droughtSentence([90, 70, 50, 20, 0], false), '70% of Kansas is in drought, 20% in extreme drought or worse.');
  assert.equal(opening.droughtSentence([12, 0, 0, 0, 0], false), 'No drought in Kansas. 12% is unusually dry.');
  assert.equal(opening.droughtSentence([0, 0, 0, 0, 0], false), 'No part of Kansas is in drought or unusually dry.');
});

test('a starting map says when each thing was seen, and says so when it was not', () => {
  const times = { radar: '2027-01-02T02:05:00Z', alerts: null, gauges: 'not a time' };
  assert.deepEqual(plain(opening.startingMapDates('weather', times)).map(text => text.replace(/\s/g, ' ')), ['Radar Jan 1, 8:05 PM Central', 'Alerts not loaded']);
  assert.deepEqual(plain(opening.startingMapDates('water', times)), ['Gauge readings not loaded']);
  assert.match(opening.startingMapDates('people', {})[0], /2020 Census/);
  assert.equal(opening.startingMapName('water'), 'Rivers'); assert.equal(opening.startingMapName('geology'), null);
});

test('the river key shows the very colors the gauges are drawn in', async () => {
  const drawn = await readFile('app/live-context.ts', 'utf8');
  for (const item of opening.startingMapKeys('water')[0].items) assert.ok(drawn.includes(item.color), `${item.label} ${item.color}`);
  assert.deepEqual(plain(opening.startingMapKeys('people')[0].items.map(item => item.label)), groups.map(group => group.range));
});

test('a bare visit to the Event Observatory opens on Greensburg; an address with choices of its own does not', () => {
  for (const search of ['', '?utm_source=news', '?ref=mail']) assert.equal(observatory.opensOnGreensburg(search), true, search);
  for (const search of ['?start=2024-05-19T22:00&hours=6', '?station=USGS-06889000', '?panel=science', '?replay=radar', '?hours=1']) assert.equal(observatory.opensOnGreensburg(search), false, search);
  assert.ok(observatory.SAVED_DATES.some(saved => saved.start === observatory.GREENSBURG.start), 'it is one of the saved dates already offered');
  assert.equal(observatory.isGreensburg('2007-05-05T01:00:00.000Z'), true); assert.equal(observatory.isGreensburg(undefined), false);
});

test('the Event Observatory says what it is opening, or what went wrong, in plain words', () => {
  const say = patch => observatory.openingCaption({ start: observatory.GREENSBURG.start, following: false, failed: false, mapFailed: false, ...patch });
  assert.match(say({}), /Opening the Greensburg storm, May 4, 2007/);
  assert.match(say({ failed: true }), /Greensburg storm didn’t load/); assert.match(say({ mapFailed: true }), /can’t open here/);
  assert.match(say({ start: '2027-01-02T00:00', following: true }), /today/); assert.match(say({ start: '2012-01-02T00:00' }), /saved date/);
});

test('a missing background is its own one line, and other faults keep their notice', async () => {
  const health = (await componentHarness('app/basemap-health.ts', {})).exports;
  for (const text of [health.BASEMAP_TILE_WARNING, health.BASEMAP_SOURCE_WARNING, health.BASEMAP_MANY_WARNING]) {
    assert.equal(health.isBasemapWarning(text), true); assert.ok(text.length < 90); assert.doesNotMatch(text, /basemap|tile|provider/i);
  }
  assert.equal(health.isBasemapWarning('Retry the selected DEM in Terrain controls.'), false);
});
