import { compareAddress } from '../app/compare/compare-address.mjs';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { labsAddress } from '../app/science/labs-address.mjs';
import { libraryAddress } from '../app/data-library/library-address.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { TOPIC_COMPARISONS } from '../app/labs/newspaper-pulse/cohort.mjs';
import { STORIES } from '../app/living-welcome/stories/registry.mjs';
import { RECORD_SUPPORTING_TOOLS } from '../app/labs/record-catalog.mjs';
import { atlasScienceDirectory } from '../app/science/atlas-directory.mjs';
import { directoryEntryPath, filterScienceDirectory, nativeScienceDirectory } from '../app/science/science-directory.mjs';

const manifests = {
  climate: 'heat-and-rain',
  drought: 'county-drought',
  soil: 'soil-profile',
  air: 'daily-air-quality',
  sunlight: 'sunlight-and-sky',
};
const native = nativeScienceDirectory(Object.fromEntries(await Promise.all(
  Object.entries(manifests).map(async ([key, lab]) => {
    const content = await readFile(new URL(`../app/labs/${lab}/snapshot-manifest.json`, import.meta.url), 'utf8');
    return [key, JSON.parse(content)];
  }),
)));
const entries = atlasScienceDirectory(native);
const origin = 'https://kansasfrontiermatrix.com';
const tools=Object.values(RECORD_SUPPORTING_TOOLS).flat();

test('hosted science directory opens real lab pages, tools and bundled Atlas stories', async () => {
  for (const entry of entries) {
    const { href }=entry;
    const url = new URL(libraryAddress(labsAddress(compareAddress(href))), origin);
    assert.equal(url.origin, origin);
    const files = await readdir(new URL(`../app${url.pathname}/`, import.meta.url));
    assert.ok(files.some(file => /^page\.[jt]sx?$/.test(file)), `${href} has an application route`);

    const tool=tools.find(t=>t.href===href);
    if(tool){
      assert.equal(entry.id,'atlas-'+tool.id);assert.equal(entry.kind,'Lab');
      assert.equal(directoryEntryPath(entry,2024),tool.href,'fixed supporting view is not overwritten by a generic year');
      const expected={'weather-runs':['/labs/heat-and-rain','events'],'weather-twin':['/labs/weather-twin',null],'corn-gdd':['/labs/heat-and-rain','corn'],'soil-station-pairs':['/labs/soil-profile','pairs'],'harvest-history':['/labs/harvest-history',null],'harvest-since-1866':['/labs/harvest-since-1866',null],'pollen-core':['/labs/pollen-core',null],'treaty-map':['/labs/treaty-lands',null],'county-family-tree':['/county-family-tree',null],'oil-gas-map':['/labs/black-gold',null],'congress-timeline':['/labs/kansas-in-congress',null],'paper-towns':['/labs/paper-towns',null],'post-offices':['/labs/post-offices',null],'where-from-1875':['/labs/where-from-1875',null],'flint-hills-fires':['/labs/flint-hills-fires',null]}[tool.id];
      assert.ok(expected,tool.id);assert.equal(url.pathname,expected[0]);assert.equal(url.searchParams.get('reportStudy'),expected[1]);
    } else if (url.pathname==='/data-library') {
      assert.deepEqual([...url.searchParams.keys()], ['show', 'study']);
      assert.ok((await import('../app/labs/source-studies.mjs')).archiveStudy(url.searchParams.get('study')));
    } else if (url.pathname === '/compare') {
      assert.ok(['places', 'years', 'records'].includes(url.searchParams.get('what')), href);
    } else if (url.search) {
      assert.equal(url.pathname, '/science');
      assert.deepEqual([...url.searchParams.keys()], ['show', 'story']);
      const id = url.searchParams.get('story');
      assert.ok(STORIES.some(story => story.id === id && story.status === 'ready'), `${href} has a ready story`);
      const snapshot = PUBLIC_LAB_SNAPSHOTS[id];
      assert.ok(snapshot?.path, `${href} has a bundled source entry`);
      await readFile(new URL(`../public${snapshot.path}`, import.meta.url));
    }
  }
});

test('every named supporting investigation has a unique discoverable Science entry with the exact applied-view address',()=>{
  assert.deepEqual(tools.map(t=>t.id).sort(),['congress-timeline','corn-gdd','county-family-tree','flint-hills-fires','harvest-history','harvest-since-1866','oil-gas-map','paper-towns','pollen-core','post-offices','soil-station-pairs','treaty-map','weather-runs','weather-twin','where-from-1875']);
  for(const tool of tools){const matches=entries.filter(e=>e.id==='atlas-'+tool.id);assert.equal(matches.length,1);assert.equal(matches[0].href,tool.href);assert.ok(filterScienceDirectory(entries,tool.label,'').includes(matches[0]),tool.label);}
});

test('the directory preserves unique native entries and connects formerly planned stories to published records or provider lookups', () => {
  assert.deepEqual(entries.slice(0, native.length), native);
  assert.equal(new Set(entries.map(entry => entry.id)).size, entries.length);
  assert.equal(new Set(entries.map(entry => entry.href)).size, entries.length);
  const routes = new Set(entries.map(entry => entry.href));
  for (const story of STORIES.filter(story => story.status === 'planned')) {
    assert.ok(routes.has(`/labs/source-records?study=${encodeURIComponent(story.id)}`), story.id);
    assert.ok(entries.some(entry => entry.id === `atlas-${story.id}`), story.id);
  }
  for (const route of ['/labs/county-coverage', '/compare?what=places', '/compare?what=records', '/labs/notebook', '/science/wheat-trade']) {
    assert.ok(entries.some(entry => entry.href === route && entry.kind === 'Workspace'), route);
  }
});

test('flow questions and USGS source searches both find River Flow', () => {
  const flow = filterScienceDirectory(entries, 'River flow', '').map(entry => entry.href);
  assert.ok(flow.includes('/labs/river-flow'));
  assert.ok(flow.includes('/labs?story=river-memory'));
  const usgs = filterScienceDirectory(entries, 'USGS', '').map(entry => entry.href);
  assert.ok(usgs.includes('/labs/river-flow'));
  assert.ok(usgs.includes('/labs/water-chemistry'));
});

test('Newspaper Pulse is searchable under its actual topics and sample OCR words', () => {
  const queries = ['medicine', 'elections', 'school', 'Abilene',
    ...TOPIC_COMPARISONS.flatMap(({ label, terms }) => [label, ...terms])];
  for (const query of queries) {
    assert.ok(filterScienceDirectory(entries, query, 'Frontier & settlement')
      .some(entry => entry.href === '/labs/newspaper-pulse'), query);
  }
  assert.match(entries.find(entry => entry.href === '/labs/newspaper-pulse').question, /1890 and January 1900/);
});

test('search finds the earthquake threshold lab by catalog or epicenters', () => {
  for (const query of ['ComCat', 'epicenters', 'magnitude threshold']) {
    assert.ok(filterScienceDirectory(entries, query, '').some(entry => entry.href === '/labs/earthquakes'), query);
  }
});


test('population accounting questions discover the existing County Observatory', () => {
  for (const query of ['births deaths', 'migration remainder', 'population components']) {
    assert.ok(filterScienceDirectory(entries, query, '').some(entry => entry.href === '/compare?what=places'), query);
  }
});

test('farm planning searches reach the existing scenario workspace without inventing dated observations', () => {
  const farm = entries.find(entry => entry.href === '/farm-season');
  assert.equal(farm.kind, 'Workspace');
  assert.equal(farm.label, 'Farm season planner');
  assert.match(farm.coverage, /User-entered farm scenarios/);
  assert.match(farm.source, /Your assumptions/);
  assert.notEqual(farm.native, true);
  for (const query of ['planting', 'grazing', 'pumping', 'farm season', 'forage', 'irrigation']) {
    assert.ok(filterScienceDirectory(entries, query, '').includes(farm), query);
  }
  assert.equal(directoryEntryPath(farm, 2024), '/farm-season', 'Starting year is not applied to a private scenario calculator');
  assert.equal(directoryEntryPath(farm, null), '/farm-season');
});
