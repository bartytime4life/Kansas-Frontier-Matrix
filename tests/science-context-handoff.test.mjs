import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import * as handoff from '../app/science/science-handoff.mjs';
import * as directory from '../app/science/science-directory.mjs';
import { COMPARISON_PLACES } from '../app/science/compare/comparison-places.mjs';
import { componentHarness, findNode } from './component-harness.mjs';

const url = value => new URL(value, 'https://example.test');
const weather = { station: 'USW00003928', year: 2024, month: 2, date: '2024-02-29', units: 'imperial', heat: 35, wet: 20, event: 'wet', eventDays: 3 };

test('the existing area associations carry the selected area across supported science tools', () => {
  for (const area of COMPARISON_PLACES) {
    const selection = { year: 2024, compareYear: 2022, place: area.id };
    for (const [tool, key, expected] of [['weather', 'station', area.climateId], ['drought', 'county', area.countyId], ['air', 'county', area.countyId], ['sunlight', 'primary', area.sunlightId]]) {
      const next = handoff.scienceHandoff('comparison', tool, selection);
      assert.equal(url(next.href).searchParams.get(key), expected);
      assert.equal(next.locationCarried, true);
      assert.match(next.note, /coverage|support/i);
      assert.equal(handoff.safeScienceContext(next.href), next.href);
    }
  }
});

test('daily handoffs preserve the calendar label, month and year without copying measurement thresholds', () => {
  const next = handoff.scienceHandoff('weather', 'air', weather), params = url(next.href).searchParams;
  assert.equal(params.get('county'), '20173'); assert.equal(params.get('year'), '2024');
  assert.equal(params.get('date'), '2024-02-29'); assert.equal(params.get('month'), '2');
  for (const key of ['heat', 'wet', 'units', 'threshold', 'event', 'eventDays']) assert.equal(params.has(key), false, key);
  assert.equal(next.dateCarried, true); assert.match(next.note, /calendar|clock/i);
});

test('weekly handoffs never shift an unsupported daily date to a nearby assessment', () => {
  let next = handoff.scienceHandoff('weather', 'drought', weather);
  assert.equal(url(next.href).searchParams.has('date'), false); assert.equal(next.dateCarried, false);
  assert.match(next.note, /date.*not carried/i);
  next = handoff.scienceHandoff('weather', 'drought', { ...weather, date: '2024-02-27' });
  assert.equal(url(next.href).searchParams.get('date'), '2024-02-27');
  assert.equal(url(next.href).searchParams.has('month'), false);
  next = handoff.scienceHandoff('drought', 'weather', { countyId: '20173', compareId: '20177', fromYear: 2020, toYear: 2025, date: '2021-06-01' });
  assert.equal(url(next.href).searchParams.get('year'), '2021', 'the inspected assessment year owns its date');
  assert.equal(url(next.href).searchParams.get('date'), '2021-06-01');
});

test('unsupported places remain explicit, with no nearest-station or clean-air substitution', () => {
  const soil = handoff.scienceHandoff('weather', 'soil', weather);
  assert.equal(url(soil.href).searchParams.has('station'), false); assert.equal(soil.locationCarried, false);
  assert.match(soil.note, /choose.*station/i);
  const air = handoff.scienceHandoff('drought', 'air', { countyId: '20055', compareId: '20161', fromYear: 2024, toYear: 2024 });
  assert.equal(url(air.href).searchParams.has('county'), false); assert.equal(air.locationCarried, false);
  assert.match(air.note, /not.*cover|no matching/i);
  assert.doesNotMatch(air.note, /primary location is carried/i, 'an unmatched primary must never be reported as carried');
  const sameCounty = handoff.scienceHandoff('air', 'drought', { county: '20091', year: 2024 });
  assert.equal(url(sameCounty.href).searchParams.get('county'), '20091', 'county identity is retained even outside the three report areas');
});

test('a current-tool link preserves the full normalized selection, including consecutive-day event settings', () => {
  const next = handoff.scienceHandoff('weather', 'weather', { ...weather, lat: 39.123456, note: 'private', token: 'secret' });
  const params = url(next.href).searchParams;
  assert.equal(params.get('event'), 'wet'); assert.equal(params.get('eventDays'), '3');
  assert.equal(params.get('units'), 'imperial'); assert.equal(params.get('wet'), '20');
  assert.equal(next.href, handoff.scienceSelectionPath('weather', weather));
  for (const key of ['lat', 'note', 'token']) assert.equal(params.has(key), false);
  for (const query of ['event=invalid', 'eventDays=0', 'eventDays=367', 'eventDays=1.5', 'event=wet&event=heat']) assert.equal(handoff.safeScienceContext('/labs/heat-and-rain?' + query), null);
});

test('the science directory retains a validated public context through filtering and only native links consume it', () => {
  const path = handoff.scienceDirectoryPath('weather', weather);
  const selection = directory.readDirectorySelection(url(path).search, ['Weather']);
  assert.equal(selection.year, '2024'); assert.ok(selection.context);
  const edited = directory.directoryLocation(url(path).search + '&retained=1', '#find-a-lab', { ...selection, query: 'NOAA', topic: 'Weather' });
  const restored = directory.readDirectorySelection(url(edited).search, ['Weather']);
  assert.equal(restored.context, selection.context); assert.equal(url(edited).searchParams.get('retained'), '1');
  const air = directory.directoryEntryPath({ id: 'air', native: true, href: '/labs/daily-air-quality' }, 2024, restored.context);
  assert.equal(url(air).searchParams.get('county'), '20173'); assert.equal(url(air).searchParams.get('date'), '2024-02-29');
  const otherYear = directory.directoryEntryPath({ id: 'air', native: true }, 2025, restored.context);
  assert.equal(url(otherYear).searchParams.get('year'), '2025'); assert.equal(url(otherYear).searchParams.has('date'), false);
  assert.equal(directory.directoryEntryPath({ native: false, href: '/labs/notebook' }, 2024, restored.context), '/labs/notebook');
  const cleared = directory.directoryLocation(url(edited).search, '', { query: '', topic: '', year: '', context: '' });
  assert.equal(url(cleared).searchParams.has('context'), false); assert.equal(url(cleared).searchParams.get('retained'), '1');
});

test('foreign, duplicate, malformed and private context inputs cannot become a science handoff', () => {
  for (const context of ['https://example.org', '//example.org', '/labs/heat-and-rain?lat=39', '/labs/heat-and-rain?station=secret', '/labs/heat-and-rain?year=2024&year=2023']) {
    const selection = directory.readDirectorySelection('?context=' + encodeURIComponent(context), []);
    assert.equal(selection.context, undefined);
  }
  const valid = encodeURIComponent(handoff.scienceSelectionPath('weather', weather));
  assert.equal(directory.readDirectorySelection('?context=' + valid + '&context=' + valid, []).context, undefined);
  const next = handoff.scienceHandoff('weather', 'air', { station: 'secret', year: 2024 });
  assert.equal(next.locationCarried, false); assert.equal(url(next.href).searchParams.has('station'), false);
  assert.throws(() => handoff.scienceHandoff('weather', 'unknown', weather));
});

test('changing the year of the same tool preserves its own controls and clears incompatible dated windows', () => {
  const source = handoff.scienceSelectionPath('weather', { ...weather, cornFrom: '2024-04-01', cornTo: '2024-10-31' });
  const next = handoff.scienceContextHandoff(source, 'weather', 2025), params = url(next.href).searchParams;
  assert.equal(params.get('year'), '2025'); assert.equal(params.get('station'), weather.station);
  for (const key of ['event', 'eventDays', 'units', 'heat', 'wet']) assert.equal(params.get(key), String(weather[key]));
  for (const key of ['date', 'cornFrom', 'cornTo']) assert.equal(params.has(key), false);
  assert.equal(handoff.safeScienceContext(next.href), next.href);
  const report = handoff.scienceContextHandoff('/science/compare?year=2024&compare=2023&place=wichita', 'comparison', 2023);
  assert.equal(url(report.href).searchParams.get('place'), 'wichita');
  assert.notEqual(url(report.href).searchParams.get('year'), url(report.href).searchParams.get('compare'));
  assert.equal(handoff.scienceContextHandoff('/labs/daily-air-quality?county=20173', 'weather').year, 2023, 'an implicit AQI year follows the actual native default');
});

test('the actual destination selection readers consume the handoff without substituting a different covered area', async t => {
  for (const [tool, lab, filename, reader] of [
    ['weather', 'heat-and-rain', 'heat-and-rain', 'climateSelection'],
    ['drought', 'county-drought', 'county-drought', 'droughtSelection'],
    ['air', 'daily-air-quality', 'daily-air-quality', 'airSelection'],
    ['sunlight', 'sunlight-and-sky', 'sunlight-and-sky', 'sunlightSelection'],
    ['soil', 'soil-profile', 'soil-profile', 'soilSelection'],
  ]) {
    const file = `app/labs/${lab}/${filename}.jsx`, imports = {};
    for (const [, name] of (await readFile(file, 'utf8')).matchAll(/^import\s+[^;]+?\s+from\s+['"]([^'"]+)['"];?/gm)) {
      if (name === 'react') continue;
      imports[name] = name.endsWith('.mjs') ? await import(pathToFileURL(resolve(dirname(file), name)).href) : { default: {} };
    }
    const h = await componentHarness(file, imports, { URLSearchParams });
    t.after(() => h.dispose());
    const manifest = JSON.parse(await readFile(`app/labs/${lab}/snapshot-manifest.json`, 'utf8'));
    const next = handoff.scienceHandoff('weather', tool, weather), actual = h.exports[reader](manifest, url(next.href).search);
    assert.equal(actual.year ?? actual.toYear, 2024);
    if (tool === 'weather') { assert.equal(actual.station, weather.station); assert.equal(actual.eventDays, 3); }
    if (tool === 'drought') { assert.equal(actual.countyId, '20173'); assert.equal(actual.date, undefined, 'a Thursday is not turned into a Tuesday'); }
    if (tool === 'air') {
      assert.equal(actual.county, '20173'); assert.equal(actual.date, weather.date); assert.equal(actual.threshold, 101);
      assert.equal(handoff.scienceContextHandoff('/labs/daily-air-quality?county=20173', 'weather').year, h.exports[reader](manifest, '?county=20173').year);
    }
    if (tool === 'sunlight') { assert.equal(actual.primary, 'wichita'); assert.equal(actual.comparison, 'wichita'); assert.equal(actual.date, weather.date); }
    if (tool === 'soil') { assert.ok(manifest.stations.some(station => station.id === actual.station)); assert.equal(next.locationCarried, false); }
  }
});

test('a restored query and Back preserve a committed place; editing or clearing removes it', async t => {
  const window = new EventTarget(), pending = [], changes = [];
  window.location = { search: url(handoff.scienceDirectoryPath('weather', weather)).search, hash: '#find-a-lab' };
  window.location.search += '&q=NOAA&place=soil%3A03067';
  const retainedState = { scrollPosition: 420 };
  window.history = { state: retainedState, replaceState(state, _title, href) {
    assert.equal(state, retainedState); changes.push(href); window.location.search = url(href).search;
  } };
  const styles = new Proxy({}, { get: (_, key) => String(key) });
  const entries = [{ id: 'air', native: true, href: '/labs/daily-air-quality', label: 'Daily Air Quality', topic: 'Air', question: 'air', source: 'EPA', coverage: '12 counties', kind: 'Lab' },
    { id: 'soil', native: true, href: '/labs/soil-profile', label: 'Soil Profile', topic: 'Soil', question: 'soil', source: 'NOAA', coverage: '2 stations', kind: 'Lab',
      places: [{ id: '03067', name: 'Oakley', kind: 'Station' }] }];
  const h = await componentHarness('app/science/science-launcher.jsx', {
    'next/link': { default: 'a' }, './science-handoff.mjs': handoff, './science-directory.mjs': directory, './science.module.css': { default: styles },
  }, { window, URLSearchParams, setTimeout: callback => (pending.push(callback), 0), clearTimeout() {} });
  t.after(() => h.dispose());
  const render = () => h.render(h.exports.default, { entries });
  const flush = () => { while (pending.length) pending.shift()(); };
  let tree = render();
  let searchFocused = false;
  findNode(tree, node => node.type === 'input').props.ref.current = { value: 'NOAA', focus() { searchFocused = true; } };
  h.commit();
  flush(); tree = render();
  assert.equal(findNode(tree, node => node.type === 'input').props.value, 'NOAA');
  assert.equal(findNode(tree, node => node.type?.name === 'SciencePlaceChooser').props.rememberedPlace, 'soil:03067');
  assert.deepEqual(changes, [], 'browser-restored text matching the URL does not rewrite the history entry');
  findNode(tree, node => node.type === 'input').props.onChange({ target: { value: 'EPA' } });
  tree = render();
  assert.equal(findNode(tree, node => node.type === 'input').props.value, 'EPA');
  let link = findNode(tree, node => node.props?.href?.startsWith('/labs/daily-air-quality?'));
  assert.equal(url(link.props.href).searchParams.get('county'), '20173');
  assert.equal(url(link.props.href).searchParams.get('date'), weather.date);
  assert.ok(url(changes.at(-1)).searchParams.has('context'));
  assert.ok(!url(changes.at(-1)).searchParams.has('place'));
  findNode(tree, node => node.type === 'input').props.onChange({ target: { value: '' } }); tree = render();
  assert.match(findNode(tree, node => node.props?.id === 'science-next-soil').props.children, /choose a soil station/i);
  assert.equal(findNode(tree, node => node.props?.href?.startsWith('/labs/soil-profile?')).props['aria-describedby'], 'science-next-soil');
  window.location.search = url(handoff.scienceDirectoryPath('comparison', { year: 2022, compareYear: 2021, place: 'topeka' })).search;
  window.dispatchEvent(new Event('popstate')); flush(); tree = render();
  link = findNode(tree, node => node.props?.href?.startsWith('/labs/daily-air-quality?'));
  assert.equal(url(link.props.href).searchParams.get('county'), '20177');
  const clear = findNode(tree, node => node.type === 'button' && node.props.children === 'Clear filters');
  clear.props.onClick(); tree = render();
  assert.equal(searchFocused, true);
  assert.equal(url(changes.at(-1)).searchParams.has('context'), false);
  assert.ok(findNode(tree, node => node.props?.href === '/labs/daily-air-quality'));
});

test('existing navigation previews the carried place and provides a context-preserving route back to the directory', async t => {
  const styles = new Proxy({}, { get: (_, key) => String(key) });
  const h = await componentHarness('app/science/science-nav.jsx', {
    'next/link': { default: 'a' }, './science-handoff.mjs': handoff, './science-nav.module.css': { default: styles },
  });
  t.after(() => h.dispose());
  const props = { active: 'weather', selection: weather };
  let tree = h.render(h.exports.default, props);
  findNode(tree, node => node.type === 'select').props.onChange({ target: { value: 'air' } });
  tree = h.render(h.exports.default, props);
  const expected = handoff.scienceHandoff('weather', 'air', weather);
  assert.ok(findNode(tree, node => node.props?.href === expected.href));
  assert.ok(findNode(tree, node => node.props?.href === handoff.scienceDirectoryPath('weather', weather)));
  assert.ok(findNode(tree, node => node.props?.role === 'status'));
});
