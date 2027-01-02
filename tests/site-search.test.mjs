import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { QUESTIONS } from './search-questions.mjs';

const require = createRequire(import.meta.url), cache = new Map();
/** Compiles an app module with its real imports, including the generated tables. */
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) { const table = { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) }; cache.set(path, table); return table; }
  if (path.endsWith('.mjs')) { const loaded = await import(new URL(`../${path}`, import.meta.url)); cache.set(path, loaded); return loaded; }
  const source = await readFile(`${path}.ts`, 'utf8'), modules = {}, exports = {};
  cache.set(path, exports);
  for (const [, type, name] of source.matchAll(/^import (type )?[^;]*?from "((?:\.\/|(?:\.\.\/)+)[^"]+)"/gm)) if (!type) modules[name] = await load(new URL(name, `file:///${path}`).pathname.slice(1));
  new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => modules[name] ?? require(name));
  return exports;
}
const { siteSearch, readSearch, apart, RECORDS_PAGE } = await load('app/site-search');
const { SEARCH_TOPICS } = await load('app/search-topics');
const { KANSAS_STORIES } = await load('app/kansas-stories');
const { ROLES } = await load('app/arrive/roles');
const { figures } = await load('app/arrive/figures');
const { SITE_PAGES } = await load('app/site-pages');
const { COUNTY_PAGES } = await load('app/county-pages');
const first = term => siteSearch(term).answer;

test('a place answers with its people, and a name shared by a county and a town goes to the larger', () => {
  assert.equal(first('Sedgwick').title, 'Sedgwick County'); assert.match(first('Sedgwick').lead, /^[\d,]+ people$/);
  assert.equal(first('Wichita').title, 'Wichita'); assert.equal(first('Wichita').links[0].href, '/counties/sedgwick');
  assert.equal(first('wichita county').title, 'Wichita County');
  assert.ok(siteSearch('Wichita').places.some(place => place.title === 'Wichita County'), 'the other one is still offered');
  assert.equal(first('how many people live in Hays').title, 'Hays');
  assert.equal(first('Saint John').title, 'St. John');
  // These may mean the town or the thing. Search shows the town and is not sure of it, so the chat does not say it.
  for (const [typed, title] of [['Buffalo population', 'Buffalo'], ['history of Plains', 'Plains'], ['tell me about Liberal', 'Liberal']]) { const { answer, sure } = siteSearch(typed); assert.deepEqual([answer?.title, sure], [title, false], typed); }
  for (const typed of ['How many bison are in Kansas?', 'price of gas', 'green energy']) assert.equal(first(typed), null, typed);
});

test('a subject and a place answer with the figure the map shows, in the year asked for', () => {
  const { wheat } = figures().tables, sumner = COUNTY_PAGES.find(county => county.slug === 'sumner').fips;
  const now = first('wheat Sumner'), then = first('Sumner county wheat 1991');
  assert.equal(now.lead, `${(wheat.by[sumner].at(-1) / 1e6).toFixed(1)} million bushels`); assert.match(now.unit, new RegExp(`, ${wheat.years.at(-1)}$`));
  assert.equal(then.lead, `${(wheat.by[sumner][wheat.years.indexOf(1991)] / 1e6).toFixed(1)} million bushels`); assert.match(then.links[1].href, /year=1991/);
  assert.match(now.source, /Agricultural Statistics/);
  assert.equal(now.links[0].href, '/counties/sumner#county-crops');
});

test('a missing figure is never zero, and says which years there are', () => {
  const early = first('wheat Sumner 1850'); assert.equal(early.lead, 'No figure'); assert.match(early.text, /run from \d{4} to \d{4}/);
  const { cattle } = figures().tables, at = cattle.years.length - 1, gap = COUNTY_PAGES.find(county => cattle.by[county.fips][at] === null);
  if (gap) assert.equal(first(`cattle ${gap.name}`).lead, 'No figure');
});

test('pages are found by name and come first when they are what was asked for', () => {
  for (const page of SITE_PAGES.filter(page => page.href !== '/knowledge' && page.title.split(' ').length > 1)) {
    const { answer, pages } = siteSearch(page.title), at = [...(answer?.links ?? []), ...pages].map(link => link.href);
    assert.ok(at.includes(page.href), `${page.title} leads to its page`);
  }
  assert.equal(first('compare').links[0].href, '/compare');
  assert.equal(first('field lab').links[0].href, '/field-lab');
  assert.equal(first('crime Wichita').links[0].href, '/latest#crime-index');
});

test('two places lead to Compare, with both already chosen', () => {
  assert.equal(first('Garden City vs Dodge City').links[0].href, '/compare?what=places&county=20055&with=20057');
});

test('live subjects lead to the live map and claim no figure', () => {
  for (const term of ['drought', 'weather Hays', 'smoke', 'rivers']) { const answer = first(term); assert.equal(answer.lead, null, term); assert.match(answer.links[0].href, /^\/kansas\?topic=/, term); }
  assert.match(first('rivers 2019').links[0].href, /show=flow&year=2019/);
});

test('a river, a storm and a declaration come first by name', () => {
  assert.match(first('Arkansas River').title, /^Arkansas River/); assert.match(first('Kansas River').title, /^Kansas River/);
  assert.equal(first('tornado 1991').title, 'Tornado (F5), April 26, 1991');
  assert.match(first('DR-4504').title, /DR-4504/);
});

test('a misspelled place is put right, and nonsense finds nothing', () => {
  assert.equal(siteSearch('Sedgewick').meant, 'Sedgwick'); assert.equal(siteSearch('Sedgewick wheat').meant, 'Sedgwick wheat');
  assert.equal(siteSearch('Pittsberg').meant, 'Pittsburg');
  assert.equal(siteSearch('wheat Sumner').meant, null);
  // An ordinary word that looks like a town keeps its own results, and a page's own name is never corrected.
  for (const typed of ['wheat production', 'Paper towns of Kansas']) { const found = siteSearch(typed); assert.deepEqual([found.meant, found.nothing], [null, false], typed); assert.ok(found.answer); }
  assert.equal(siteSearch('wheat production').answer.title, siteSearch('wheat').answer.title);
  const none = siteSearch('zzzz'); assert.deepEqual([none.answer, none.meant, none.recordCount], [null, null, 0]);
  for (const empty of ['', '  ', '!!', '\u0000']) assert.equal(siteSearch(empty).answer, null);
  assert.deepEqual([apart('abc', 'abc'), apart('abc', 'abd'), apart('abc', 'abcdef')], [0, 1, 3]);
});

test('the same sentence for 105 counties is behind the count, and every record can be reached', () => {
  const wheat = siteSearch('wheat'); assert.equal(wheat.records.length, 0); assert.ok(wheat.recordCount >= 105);
  const seen = new Set(); for (let page = 0; page * RECORDS_PAGE < wheat.recordCount; page++) for (const row of siteSearch('wheat', page).records) seen.add(row.id);
  assert.equal(seen.size, wheat.recordCount);
});

test('words that only ask are not taken for places or subjects', () => {
  assert.deepEqual(readSearch('which county has the most cattle').left, []); assert.equal(readSearch('which county has the most cattle').subject.name, 'cattle');
  assert.equal(first('which county has the most cattle').links[0].href, '/kansas?topic=farms&show=cattle');
});

test('every link an answer gives leads somewhere', async () => {
  const pages = new Set(SITE_PAGES.map(page => page.href)), slugs = new Set(COUNTY_PAGES.map(county => county.slug)), ids = new Set(), sets = await load('app/dataset-search');
  for (const file of await readdir('app/counties')) if (file.endsWith('.tsx')) for (const [, id] of (await readFile(`app/counties/${file}`, 'utf8')).matchAll(/ id="([a-z-]+)"/g)) ids.add(id);
  const terms = ['Sedgwick', 'Hays', 'wheat', 'corn', 'soybeans', 'crops', 'cattle', 'farms', 'population', 'jobs', 'homes', 'ages', 'income', 'insurance', 'rain', 'climate', 'groundwater', 'flow', 'earthquakes', 'tornado', 'drought', 'smoke', 'weather', 'water', 'borders', 'census', 'Kansas'];
  for (const term of [...terms, ...terms.map(term => `${term} Ellis County`)]) {
    const { answer, data, places } = siteSearch(term); assert.ok(answer, term);
    assert.doesNotMatch(JSON.stringify(answer), /undefined|NaN|null null/, term);
    for (const { href } of [...answer.links, ...data, ...places]) {
      const { pathname, hash, searchParams } = new URL(href, 'https://example.test'), county = pathname.match(/^\/counties\/(.+)$/);
      assert.ok(county ? slugs.has(county[1]) : pages.has(pathname), `${term}: ${href}`);
      if (pathname === '/datasets') assert.ok(sets.APPROVED_DATASETS.some(set => set.section === `county-${searchParams.get('set')}`), `${term}: ${href}`);
      if (hash) assert.ok(ids.has(hash.slice(1)), `${term}: ${href}`);
    }
  }
  await access('app/kansas/page.tsx');
});

test('60 plain questions from all eight kinds of work each lead to their best answer first', () => {
  assert.equal(QUESTIONS.length, 60); assert.equal(new Set(QUESTIONS.map(([, typed]) => typed)).size, 60);
  assert.deepEqual([...new Set(QUESTIONS.map(([role]) => role))].sort(), ROLES.map(role => role.id).sort());
  for (const [, typed, title, href] of QUESTIONS) { const { answer } = siteSearch(typed); assert.deepEqual([answer?.title, answer?.links[0].href], [title, href], typed); }
});

test('where the site has nothing it says so and leads on', () => {
  for (const topic of SEARCH_TOPICS.filter(topic => topic.elsewhere)) {
    assert.match(topic.title, /^We don’t |left out on purpose$/, topic.title); assert.ok(topic.links.length, topic.title);
  }
  const tax = first('property tax in Johnson County'); assert.equal(tax.kind, 'elsewhere'); assert.match(tax.text, /county appraiser.*county treasurer/); assert.match(tax.links[0].href, /^https:/);
  // Nothing about a protected place may lead to a map of it.
  for (const typed of ['archaeological sites near Salina', 'indian burial sites', 'arrowheads in Rice County', 'human remains']) assert.doesNotMatch(JSON.stringify(first(typed).links), /ctx=|c=-/, typed);
});

test('every everyday word finds its topic, and every link of a topic leads somewhere', async () => {
  const pages = new Set(SITE_PAGES.map(page => page.href)), slugs = new Set(COUNTY_PAGES.map(county => county.slug)), latest = await readFile('app/latest/saved.generated.json', 'utf8');
  const layers = (await Promise.all((await readdir('app')).filter(name => /^(live-context|external-context-sources|kansas-(reference|discovery)-layers|wind-turbines)\.ts$/.test(name)).map(name => readFile(`app/${name}`, 'utf8')))).join('');
  const said = SEARCH_TOPICS.flatMap(topic => topic.says); assert.equal(new Set(said).size, said.length, 'no word leads to two topics');
  const spot = { name: 'Hays', county: 'Ellis County', slug: 'ellis', at: [-99.3, 38.9] };
  for (const topic of SEARCH_TOPICS) {
    for (const words of topic.says) assert.equal(siteSearch(words).answer?.title, topic.as ? 'Weather in Kansas' : topic.title, words);
    assert.ok(topic.links.length <= 3, topic.title);
    for (const { href, label } of [...topic.links, ...(topic.near ? [topic.near(spot)] : [])]) {
      assert.ok(label, href); if (href.startsWith('https://')) { assert.ok(URL.canParse(href), href); continue; }
      const { pathname, hash, searchParams } = new URL(href, 'https://example.test'), slug = pathname.match(/^\/counties\/(.+)$/)?.[1];
      assert.ok(slug ? slugs.has(slug) : pathname === '/' ? searchParams.has('ctx') : pages.has(pathname), href);
      for (const id of searchParams.get('ctx')?.split(',') ?? []) assert.ok(layers.includes(`"${id}"`), `${href}: a layer called ${id}`);
      if (hash.startsWith('#story-')) assert.ok(KANSAS_STORIES.some(story => `#story-${story.id}` === hash), href);
      else if (pathname === '/latest') assert.ok(latest.includes(`"id":"${hash.slice(1)}"`) || latest.includes(`"id": "${hash.slice(1)}"`), href);
    }
  }
});

test('a town’s own name is never taken for a topic, and a misspelled subject is put right', () => {
  for (const [typed, title] of [['Hays', 'Hays'], ['Hill City', 'Hill City'], ['Fort Scott', 'Fort Scott'], ['Medicine Lodge', 'Medicine Lodge'], ['school creek', 'School Creek-Republican River watershed'], ['coal valley', 'Coal Valley']]) assert.equal(first(typed).title, title, typed);
  const wheet = siteSearch('wheet Sumner'); assert.deepEqual([wheet.said, wheet.term, wheet.answer.title], ['wheet Sumner', 'wheat sumner', 'Wheat in Sumner County']);
  assert.equal(siteSearch('wheat Sumner').term, siteSearch('wheat Sumner').said);
});
