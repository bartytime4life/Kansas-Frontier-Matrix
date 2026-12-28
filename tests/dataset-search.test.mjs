import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode, settle } from './component-harness.mjs';

const cache = new Map();
/** Compiles an app module with its real imports, including the generated tables. */
async function load(path) {
  if (cache.has(path)) return cache.get(path);
  if (path.endsWith('.json')) { const table = { __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) }; cache.set(path, table); return table; }
  const source = await readFile(`${path}.ts`, 'utf8'), modules = {}, exports = {};
  for (const [, name] of source.matchAll(/from "((?:\.\/|(?:\.\.\/)+)[^"]+)"/g)) modules[name] = await load(new URL(name, `file:///${path}`).pathname.slice(1));
  new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => modules[name]);
  cache.set(path, exports);
  return exports;
}
const datasets = await load('app/dataset-search');
const { GET } = await load('app/api/knowledge-search/route');
const pages = await load('app/county-pages');
const find = (term, offset = 0) => datasets.searchDatasets({ term, offset });
const all = term => { const rows = []; for (let offset = 0, total = 1; offset < total; offset += datasets.DATASET_SEARCH_PAGE) { const page = find(term, offset); total = page.total; rows.push(...page.results); } return rows; };
const everything = all('kansas');

test('the 17 datasets searched are the 17 datasets bundled with the site, each with its release and checksummed files', async () => {
  const bundled = (await readdir('data')).filter(name => /-v\d+$/.test(name));
  assert.equal(datasets.APPROVED_DATASETS.length, 17);
  assert.deepEqual(datasets.APPROVED_DATASETS.map(row => row.source.release.split(':').slice(2).join('-').replace('kansas-county-history', 'county-history')).sort(), bundled.sort());
  const listed = find('');
  assert.equal(listed.total, 17); assert.ok(listed.results.every(row => row.kind === 'dataset'));
  for (const row of listed.results) for (const file of row.files) {
    const folder = file.href.slice(0, file.href.lastIndexOf('/')), name = file.href.split('/').at(-1);
    await access(`public${file.href}`);
    assert.ok((await readFile(`public${folder}/sha256sums.txt`, 'utf8')).split('\n').some(line => line.startsWith(file.sha256.slice(7)) && line.trimEnd().endsWith(name)), file.href);
  }
});

test('every entry is unique, complete and links to a section its county page has', async () => {
  assert.equal(new Set(everything.map(row => row.id)).size, everything.length);
  assert.equal(everything.filter(row => row.kind === 'county').length, 105);
  const slugs = new Set(pages.COUNTY_PAGES.map(county => county.slug)), ids = new Set();
  for (const file of await readdir('app/counties')) if (file.endsWith('.tsx')) for (const [, id] of (await readFile(`app/counties/${file}`, 'utf8')).matchAll(/ id="([a-z-]+)"/g)) ids.add(id);
  for (const row of everything) {
    assert.doesNotMatch(`${row.title} ${row.summary} ${row.place} ${row.years}`, /undefined|NaN|\[object|null null/, row.id);
    assert.ok(row.summary && row.files.length && row.sources.every(source => source.url.startsWith('https://')), row.id);
    const [, slug, section] = row.href.match(/^\/counties(?:\/([a-z-]+))?(?:#([a-z-]+))?$/);
    assert.ok(slug === undefined ? row.kind === 'dataset' : slugs.has(slug), row.href);
    assert.ok(section === undefined || ids.has(section), row.href);
  }
});

test('searches find the obvious answer first', () => {
  assert.deepEqual([find('Sedgwick').results[0].title, find('sedgwick county, kansas').results[0].title], ['Sedgwick County', 'Sedgwick County']);
  assert.match(find('sedgwick').results[0].summary, /^Created February 26, 1867\. The 2020 census counted 523,824 people/);
  assert.equal(find('Dodge City').results[0].title, 'Dodge City');
  const wheat = find('wheat sumner'); assert.equal(wheat.total, 1); assert.equal(wheat.results[0].href, '/counties/sumner#county-crops');
  assert.equal(find('tornado 1991').results[0].title, 'Tornado (F5), April 26, 1991');
  assert.ok(find('arkansas river').results.slice(0, 5).every(row => row.title.startsWith('Arkansas River')));
  assert.equal(find('DR-4504').results[0].place, '105 Kansas counties');
});

test('plurals, accents, case and punctuation do not matter, and words can start a longer word', () => {
  const ids = term => find(term).results.map(row => row.id);
  assert.deepEqual(ids('tornadoes 1991'), ids('TORNADO, 1991'));
  assert.deepEqual(ids('mcphersón quakes'), ids('McPherson quake'));
  assert.ok(ids('greensb').includes(find('Greensburg').results[0].id));
  assert.equal(find('zzzz').total, 0); assert.equal(find('!!').total, 0);
  assert.equal(find('ogallala').total, 1, 'a statewide description is not claimed for each county');
});

test('later pages continue the list without repeats, and the end is empty', () => {
  const rows = all('sedgwick'); assert.ok(rows.length > 40);
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  assert.deepEqual(find('sedgwick', 99_999).results, []);
});

test('the endpoint answers, abstains and refuses with matching codes', async () => {
  const read = async query => { const response = GET(new Request(`https://example.test/api/knowledge-search${query}`)); return [response.status, await response.json()]; };
  const [ok, body] = await read('?term=sedgwick&offset=20'); assert.equal(ok, 200); assert.equal(body.outcome, 'ANSWER'); assert.equal(body.offset, 20); assert.equal(body.results.length, 20);
  const [none, empty] = await read('?term=zzzz'); assert.equal(none, 200); assert.deepEqual(empty, { outcome: 'ABSTAIN', code: 'NO_MATCH', total: 0, offset: 0, results: [] });
  for (const bad of [`?term=${'a'.repeat(81)}`, '?offset=-1', '?offset=1.5', '?term=a&term=b', '?id=x', '?term=%00']) assert.equal((await read(bad))[0], 400, bad);
});

test('the page keeps results while more load, and recovers from a failed read', async () => {
  const requests = [];
  const h = await componentHarness('app/knowledge/knowledge-search.tsx', { '../site-pages': { pagesFor: () => [] }, 'next/link': { default: 'a' }, './knowledge.module.css': { default: {} },
    '../dataset-search-read': { readDatasetSearch: (term, offset) => new Promise((resolve, reject) => requests.push({ term, offset, resolve, reject })) } }, {}, '\nexport { KnowledgeSearch as TestSearch };\n');
  const render = () => { const tree = h.render(h.exports.TestSearch, { initialTerm: 'sedgwick' }); h.commit(); return tree; };
  const count = tree => { let n = 0; const walk = node => { if (Array.isArray(node)) node.forEach(walk); else if (node?.props) { if (node.type === 'article') n++; walk(node.props.children); } }; walk(tree); return n; };
  const button = (tree, label) => findNode(tree, node => node.type === 'button' && node.props.children === label);
  render(); requests[0].reject(new Error('down')); await settle();
  button(render(), 'Retry search').props.onClick(); render();
  requests[1].resolve({ total: 45, results: find('sedgwick').results }); await settle();
  const first = render(); assert.equal(count(first), 20);
  button(first, 'Show more results').props.onClick();
  assert.equal(count(render()), 20, 'the first page stays while the next loads'); assert.equal(requests[2].offset, 20);
  requests[2].resolve({ total: 45, results: find('sedgwick', 20).results }); await settle();
  assert.equal(count(render()), 40);
  h.dispose();
});

test('a storm entry says "no damage listed" only when the record lists none', async () => {
  const { countyStorms } = await load('app/kansas-county-storms');
  const byId = new Map(everything.map(row => [row.id, row]));
  let cropOnly = 0;
  for (const county of pages.COUNTY_PAGES) for (const event of countyStorms(county.fips)?.notable ?? []) {
    const { summary } = byId.get(`storm:${county.fips}:${event.eventId}`);
    assert.equal(summary.includes('no casualties or damage listed'), !(event.deaths || event.injuries || event.damageProperty || event.damageCrops), summary);
    assert.equal(summary.includes('in crop damage'), Boolean(event.damageCrops), summary);
    if (event.damageCrops && !event.deaths && !event.injuries && !event.damageProperty) cropOnly++;
  }
  assert.ok(cropOnly > 0);
});

test('the browser reader accepts real results and refuses altered ones', async () => {
  let reply;
  cache.set('app/browser-json-request', { browserJsonRequest: async () => reply });
  const { readDatasetSearch } = await load('app/dataset-search-read');
  const body = await GET(new Request('https://example.test/api/knowledge-search?term=sedgwick')).json(), signal = new AbortController().signal;
  reply = { response: { ok: true, status: 200 }, body };
  assert.equal((await readDatasetSearch('sedgwick', 0, signal)).results.length, 20);
  for (let offset = 0; offset < everything.length; offset += 20) { reply = { response: { ok: true, status: 200 }, body: { code: 'APPROVED_DATASETS', total: everything.length, offset, results: everything.slice(offset, offset + 20) } }; await readDatasetSearch('kansas', offset, signal); }
  for (const change of [{ href: 'https://elsewhere.example' }, { files: [] }, { sources: [{ title: 'x', publisher: 'y', url: 'javascript:alert(1)' }] }]) {
    reply = { response: { ok: true, status: 200 }, body: { ...body, results: [{ ...body.results[0], ...change }] } };
    await assert.rejects(readDatasetSearch('sedgwick', 0, signal));
  }
  reply = { response: { ok: false, status: 400 }, body: { code: 'INPUT_INVALID' } };
  assert.deepEqual(await readDatasetSearch('x', 0, signal), { invalid: true });
});
