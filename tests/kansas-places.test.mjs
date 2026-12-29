import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildKansasPlaces, buildPlaceSearch, buildPlacesDownloads, readPlacesInputs } from '../scripts/prepare-kansas-places.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const table = JSON.parse(await readFile('app/kansas-places.generated.json', 'utf8'));
const facts = JSON.parse(await readFile('app/county-facts.generated.json', 'utf8'));
const historyTable = JSON.parse(await readFile('app/county-history.generated.json', 'utf8'));
const places = await compile('app/kansas-places.ts', { './kansas-places.generated.json': { __esModule: true, default: table } });
const history = await compile('app/county-history.ts', { './county-history.generated.json': { __esModule: true, default: historyTable } });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': { __esModule: true, default: facts } });

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);

test('the places table is exactly what the generator makes from the checksummed release copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasPlaces(await readPlacesInputs()))), 'run node scripts/prepare-kansas-places.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-places:v1');
  assert.equal(table.total, 802); assert.equal(table.unplaced, 5);
  for (const digest of Object.values(table.source.checksums)) assert.match(digest, /^sha256:[a-f0-9]{64}$/);
});

test('every county page has places, and each counted place has counts that fit its span', () => {
  assert.deepEqual(Object.keys(table.counties).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  let listed = 0;
  for (const [fips, list] of Object.entries(table.counties)) {
    listed += list.length;
    for (const place of list) {
      assert.ok(['city', 'CDP', 'historical town', 'military post'].includes(place.kind), `${fips} ${place.name}`);
      if (place.first === null) { assert.equal(place.latest, null); continue; }
      assert.equal(place.latest[0], place.last, `${place.name} last count`);
      assert.ok(place.peak[1] >= place.latest[1] && place.peak[0] >= place.first && place.peak[0] <= place.last, `${place.name} peak`);
      assert.equal(place.status === 'current', place.last === 2020, `${place.name} status`);
    }
  }
  assert.equal(listed, table.total - table.unplaced);
});

test('Riley County lists its towns with census spans, and the page names what the counts are not', async () => {
  const riley = places.countyPlaces('20161');
  assert.equal(riley[0].name, 'Manhattan'); assert.deepEqual(riley[0].latest, [2020, 54100]);
  assert.equal(places.countedSpan(riley.find(place => place.name === 'Keats')), '2020');
  assert.equal(places.countedSpan(riley.find(place => place.name === 'Randolph')), '1910–2020');
  assert.deepEqual(places.countyPlaces('99999'), []);

  const h = await componentHarness('app/counties/county-towns.tsx', {
    '../kansas-places': places, '../county-history': history, '../county-pages': pages, './counties.module.css': { default: {} },
  });
  const words = text(h.render(h.exports.CountyTownsSection, { fips: '20161', name: 'Riley County' }));
  assert.match(words, /The census counted 5 cities and 3 census-designated places in Riley County in 2020\./);
  assert.match(words, /Randolph.*City.*1910–2020.*159 \(2020\).*455 \(1910\)/);
  assert.match(words, /It is not a founding date/);
  assert.match(words, /All 802 places in one file/);
  assert.equal(h.render(h.exports.CountyTownsSection, { fips: '99999', name: 'Nowhere' }), null);

  const sedgwick = places.splitPlaces(places.countyPlaces('20173'));
  const withHistory = Object.keys(table.counties).find(fips => places.splitPlaces(places.countyPlaces(fips)).historical.length > 0);
  assert.ok(withHistory, 'some county has historical towns or posts');
  const old = text(h.render(h.exports.CountyTownsSection, { fips: withHistory, name: 'Test County' }));
  assert.match(old, /Historical towns and military posts/); assert.match(old, /without dates/);
  assert.ok(sedgwick.counted.length > 20);
});

test('the county page shows the towns, jobs, new homes, income and health insurance under People', async () => {
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyTopic id="people"[^>]*>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyPopulationSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyAgeSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyTownsSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyJobsSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyHousingSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyIncomeSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyInsuranceSection fips=\{county\.fips\} name=\{county\.name\} \/>/);
});

test('the public download files are the release files unchanged, and their checksums hold', async () => {
  const expected = buildPlacesDownloads(await readPlacesInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-kansas-places.mjs');
  for (const [name, body] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  const sums = (await readFile(`${DOWNLOAD_DIR}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split(/\s+/));
  assert.equal(sums.length, 4);
  for (const [digest, name] of sums) assert.equal(createHash('sha256').update(await readFile(`${DOWNLOAD_DIR}/${name}`)).digest('hex'), digest, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
  const lpf = JSON.parse(expected.get('places.lpf.geojson'));
  assert.ok(lpf.features.every(feature => feature.properties.fclasses?.length > 0), 'Linked Places features carry fclasses');
});

test('the map search list is what the generator makes, and every town is in or beside Kansas', async () => {
  const rows = JSON.parse(await readFile('app/kansas-place-search.generated.json', 'utf8'));
  assert.deepEqual(rows, buildPlaceSearch(await readPlacesInputs()), 'run node scripts/prepare-kansas-places.mjs after the dataset changes');
  assert.equal(rows.length, 797);
  for (const [name, , , longitude, latitude] of rows) assert.ok(name && longitude > -102.2 && longitude < -94.5 && latitude > 36.9 && latitude < 40.1, name);
});
