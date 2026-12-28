import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { DOWNLOAD_DIR, buildCountyDownloads, buildCountyHistory, readHistoryInputs } from '../scripts/prepare-county-history.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const table = JSON.parse(await readFile('app/county-history.generated.json', 'utf8'));
const facts = JSON.parse(await readFile('app/county-facts.generated.json', 'utf8'));
const history = await compile('app/county-history.ts', { './county-history.generated.json': { __esModule: true, default: table } });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': { __esModule: true, default: facts } });
const answers = await compile('app/county-history-answers.ts', { './county-history': history });
const newspapers = await compile('app/county-newspapers.ts');

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);

test('the history table is exactly what the generator makes from the checksummed dataset copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildCountyHistory(await readHistoryInputs()))), 'run node scripts/prepare-county-history.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-history:v2');
  assert.equal(table.source.boundaries.license, 'CC0 1.0');
  for (const digest of Object.values(table.source.checksums)) assert.match(digest, /^sha256:[a-f0-9]{64}$/);
});

test('every county page has a history: a founding date, a current boundary and 17 censuses', () => {
  assert.deepEqual(table.counties.map(county => county.fips).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  for (const county of table.counties) {
    assert.match(county.created, /^18[5-9]\d-\d{2}-\d{2}$/, county.fips);
    assert.deepEqual(county.population.map(([year]) => year), Array.from({ length: 17 }, (_, i) => 1860 + 10 * i), county.fips);
    assert.ok(county.population.slice(-5).every(([, people]) => Number.isInteger(people) && people > 0), `${county.fips} has every count since 1980`);
    assert.equal(county.versions.at(-1).end, '2000-12-31', county.fips);
    for (const [i, version] of county.versions.entries()) {
      assert.match(version.path, /^M[\d. L]+Z/, `${county.fips} v${i + 1} has a drawing`);
      assert.ok(version.start <= version.end, `${county.fips} v${i + 1}`);
      if (i) assert.ok(county.versions[i - 1].end < version.start, `${county.fips} versions are in order`);
    }
  }
});

test('Sedgwick County reads as the census and the atlas record it', async () => {
  const sedgwick = history.countyHistory('20173');
  assert.equal(sedgwick.created, '1867-02-26'); assert.equal(sedgwick.versions.length, 2);
  assert.deepEqual(sedgwick.population.find(([year]) => year === 1870), [1870, 1095]);
  assert.deepEqual(sedgwick.population.at(-1), [2020, 523824]);
  assert.equal(history.historyDate('1867-02-26'), 'February 26, 1867');
  assert.equal(history.readableChange('SEDGWICK created from BUTLER and MARION.'), 'Sedgwick created from Butler and Marion.');
  assert.equal(history.readableChange('RENO gained from McPHERSON, lost to NCA (6).'), 'Reno gained from McPherson, lost to non-county area (6).');

  const h = await componentHarness('app/counties/county-history.tsx', {
    '../county-history': history, '../county-pages': pages, '../county-history-answers': answers, '../county-newspapers': newspapers, './counties.module.css': { default: {} }, './county-charts': { CountyChart: 'county-chart' },
  });
  const words = text(h.render(h.exports.CountyHistorySection, { fips: '20173', name: 'Sedgwick County' }));
  assert.match(words, /Sedgwick County was created on February 26, 1867\./);
  assert.match(words, /moved 1 time after that; the current boundary dates from March 7, 1872\./);
  assert.doesNotMatch(words, /The atlas also records/);

  // Norton was renamed Billings and back again without its lines moving; Cloud was renamed from Shirley.
  const render = (fips, name) => text(h.render(h.exports.CountyHistorySection, { fips, name }));
  const norton = render('20137', 'Norton County');
  assert.match(norton, /Norton County was created on February 26, 1867\. Its boundary has not moved since\. The atlas also records 2 changes, such as a new name, that left the boundary where it was\./);
  assert.match(norton, /Norton renamed Billings\. The boundary did not move\./);
  assert.deepEqual(history.boundarySummary(history.countyHistory('20029')), { moves: 0, currentSince: '1860-02-27', otherChanges: 1 });
  assert.deepEqual(history.boundarySummary(history.countyHistory('20173')), { moves: 1, currentSince: '1872-03-07', otherChanges: 0 });
  assert.match(words, /first counted Sedgwick County in 1870, at 1,095 people\. It counted 523,824 in 2020\./);
  assert.match(words, /free for any lawful use/); assert.match(words, /The Newberry Library/); assert.doesNotMatch(words, /CC BY-NC|non-commercial/);
  assert.match(words, /census counted each county as it existed that year/);
  assert.equal(h.render(h.exports.CountyHistorySection, { fips: '99999', name: 'Nowhere' }), null);
});

test('the county page shows the history section', async () => {
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyHistorySection fips=\{county\.fips\} name=\{county\.name\} \/>/);
});

test('the public download files are exactly what the generator makes, and their checksums hold', async () => {
  const expected = buildCountyDownloads(await readHistoryInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-county-history.mjs');
  for (const [name, text] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), text, name);
  const sums = (await readFile(`${DOWNLOAD_DIR}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split('  '));
  assert.equal(sums.length, expected.size - 1, 'every file but the checksum list itself');
  for (const [digest, name] of sums) assert.equal(createHash('sha256').update(await readFile(`${DOWNLOAD_DIR}/${name}`)).digest('hex'), digest, name);
  const catalog = JSON.parse(expected.get('catalog.json'));
  assert.equal(catalog['dct:identifier'], 'release:settlements-infrastructure:kansas-county-history:v2');
  assert.equal(catalog['dcat:distribution'].length, 3);
  for (const item of catalog['dcat:distribution']) {
    const name = item['dcat:downloadURL']['@id'].split('/').at(-1);
    assert.equal(item['spdx:checksum']['spdx:checksumValue'], sums.find(([, file]) => file === name)[0], name);
  }
  const sedgwick = expected.get('20173-population.csv').trim().split('\n');
  assert.equal(sedgwick.length, 18); assert.equal(sedgwick.at(-1), '20173,Sedgwick,2020,523824,ksah_2pop12');
  const shapes = JSON.parse(expected.get('20173-boundaries.geojson'));
  assert.match(shapes.license, /commercial or non-commercial/); assert.match(shapes.attribution, /Newberry Library/);
  assert.deepEqual(shapes.features.map(feature => feature.properties.version_id), ['kss_sedgwick_v1', 'kss_sedgwick_v2']);
  for (const county of table.counties) for (const file of Object.values(county.downloads)) {
    const bytes = await readFile(`public${file.href}`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, file.href); assert.equal(bytes.length, file.bytes, file.href);
  }
});

test('version 1 stays online as it was released, and version 2 moves no line and changes no number', async () => {
  const folder = 'public/data/county-history/v1', list = await readFile(`${folder}/sha256sums.txt`, 'utf8');
  assert.equal(createHash('sha256').update(list).digest('hex'), 'a386cc4c1c2423c73bc765a77eae93406bfecb4314fa8d84335e98be42e7e5d6');
  for (const line of list.trim().split('\n')) { const [digest, name] = line.split('  '); assert.equal(createHash('sha256').update(await readFile(`${folder}/${name}`)).digest('hex'), digest, name); }
  for (const name of ['county_population.csv', 'county_versions.csv']) assert.equal(await readFile(`${folder}/${name}`, 'utf8'), await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), name);
  const [first, second] = await Promise.all([folder, DOWNLOAD_DIR].map(async dir => JSON.parse(await readFile(`${dir}/county_boundaries.geojson`, 'utf8'))));
  assert.deepEqual(first.features, second.features);
});

test('each county page offers its files with checksums and a citation', async () => {
  const h = await componentHarness('app/counties/county-history.tsx', {
    '../county-history': history, '../county-pages': pages, '../county-history-answers': answers, '../county-newspapers': newspapers, './counties.module.css': { default: {} }, './county-charts': { CountyChart: 'county-chart' },
  });
  const tree = h.render(h.exports.CountyHistorySection, { fips: '20173', name: 'Sedgwick County' });
  const words = text(tree), hrefs = [];
  const walk = node => { if (!node || typeof node !== 'object') return; if (Array.isArray(node)) return node.forEach(walk); if (node.props?.href) hrefs.push(node.props.href); walk(node.props?.children); };
  walk(tree);
  assert.ok(hrefs.includes('/data/county-history/v2/20173-population.csv')); assert.ok(hrefs.includes('/data/county-history/v2/20173-boundaries.geojson'));
  assert.ok(hrefs.includes('/data/county-history/v2/catalog.json')); assert.ok(hrefs.includes('/data/county-history/v2/sha256sums.txt'));
  assert.match(words, /Cite as: Kansas Frontier Matrix\. “Sedgwick County, Kansas:/);
  assert.match(words, /You may use all of it, paid work included\. Please credit the Newberry Library/);
  assert.equal(history.fileSize(628), '628 bytes'); assert.equal(history.fileSize(10471), '10 KB'); assert.equal(history.fileSize(2637863), '2.6 MB');
});

test('fixed questions get released answers with their evidence, and everything else abstains', async () => {
  const name = 'Sedgwick County';
  const formed = answers.answerCountyQuestion('20173', name, 'formed');
  assert.equal(formed.outcome, 'ANSWER'); assert.equal(formed.code, 'RELEASED_RECORD');
  assert.match(formed.answer, /^Sedgwick County was created on February 26, 1867\. The atlas records: “Sedgwick created from Butler and Marion\.”/);
  assert.equal(formed.evidence.release, 'release:settlements-infrastructure:kansas-county-history:v2');
  assert.equal(formed.evidence.file, '/data/county-history/v2/20173-boundaries.geojson');
  assert.equal(formed.evidence.sha256, `sha256:${createHash('sha256').update(await readFile('public/data/county-history/v2/20173-boundaries.geojson')).digest('hex')}`);
  assert.match(answers.answerCountyQuestion('20173', name, 'boundary').answer, /current boundary dates from March 7, 1872, after 1 move/);
  assert.match(answers.answerCountyQuestion('20137', 'Norton County', 'boundary').answer, /has not moved since the county was created on February 26, 1867/);
  assert.match(answers.answerCountyQuestion('20173', name, 'peak').answer, /in 2020: 523,824/);
  const pop = answers.answerCountyQuestion('20173', name, 'population', 1870);
  assert.equal(pop.outcome, 'ANSWER'); assert.match(pop.answer, /1870 census counted 1,095 people/);
  assert.equal(pop.evidence.file, '/data/county-history/v2/20173-population.csv');
  for (const [args, code] of [
    [['20173', name, 'population', 1865], 'NOT_A_CENSUS_YEAR'], [['20173', name, 'population', 1860], 'NOT_COUNTED'],
    [['20173', name, 'population'], 'YEAR_REQUIRED'], [['20173', name, 'population', 2030], 'NOT_A_CENSUS_YEAR'],
    [['20999', 'Nowhere', 'formed'], 'COUNTY_OUT_OF_SCOPE'], [['20173', name, 'mayor'], 'QUESTION_OUT_OF_SCOPE'],
  ]) {
    const result = answers.answerCountyQuestion(...args);
    assert.equal(result.outcome, 'ABSTAIN', code); assert.equal(result.code, code); assert.equal(result.evidence, null); assert.ok(result.answer.length > 10);
  }
  for (const county of pages.COUNTY_PAGES) for (const question of ['formed', 'boundary', 'peak']) {
    assert.equal(answers.answerCountyQuestion(county.fips, county.name, question).outcome, 'ANSWER', `${county.name} ${question}`);
  }
});

test('the answer API checks its inputs and returns the same finite answers', async () => {
  const route = await compile('app/api/county-history/answer/route.ts', { '../../../county-pages': pages, '../../../county-history-answers': answers });
  const get = async query => { const response = route.GET(new Request(`https://example.test/api/county-history/answer?${query}`)); return [response.status, await response.json()]; };
  let [status, body] = await get('fips=20173&q=population&year=1900');
  assert.equal(status, 200); assert.equal(body.outcome, 'ANSWER'); assert.match(body.answer, /1900 census counted 44,037 people in Sedgwick County/);
  [status, body] = await get('fips=20173&q=population&year=1905');
  assert.equal(status, 200); assert.equal(body.outcome, 'ABSTAIN'); assert.equal(body.code, 'NOT_A_CENSUS_YEAR');
  for (const bad of ['fips=abc&q=formed', 'fips=20173&q=FORMED', 'fips=20173&q=formed&year=19x0', 'q=formed', 'fips=30173&q=formed']) {
    [status, body] = await get(bad);
    assert.equal(status, 400, bad); assert.deepEqual(body, { outcome: 'ERROR', code: 'INPUT_INVALID', question: null, answer: null, evidence: null });
  }
});

test('newspaper links go to the libraries by county and decade and copy nothing', async () => {
  const links = newspapers.newspaperLinks('Sedgwick County', '1867-02-26');
  assert.equal(links.county, 'Sedgwick');
  assert.deepEqual(links.decades.map(decade => decade.label), ['1860s', '1870s', '1880s', '1890s', '1900s', '1910s', '1920s', '1930s', '1940s', '1950s', '1960s']);
  const first = new URL(links.decades[0].href), last = new URL(links.decades.at(-1).href);
  assert.equal(first.origin + first.pathname, 'https://www.loc.gov/collections/chronicling-america/');
  assert.equal(first.searchParams.get('dl'), 'page');
  assert.equal(first.searchParams.get('fa'), 'location_state:kansas|location_county:sedgwick');
  assert.equal(first.searchParams.get('dates'), '1867/1869', 'the first decade starts when the county was created');
  assert.equal(last.searchParams.get('dates'), '1960/1963', 'Chronicling America ends in 1963');
  assert.equal(new URL(links.titles).searchParams.get('dl'), 'title');
  assert.equal(newspapers.chroniclingCounty('McPherson County'), 'mcpherson');
  assert.equal(newspapers.newspaperLinks('Douglas County', '1855-08-25').decades[0].href.includes('dates=1855%2F1859'), true);

  for (const county of table.counties) {
    const name = pages.COUNTY_PAGES.find(page => page.fips === county.fips).name;
    const { decades } = newspapers.newspaperLinks(name, county.created);
    assert.ok(decades.length >= 8 && decades.every(decade => /^https:\/\/www\.loc\.gov\//.test(decade.href)), name);
    assert.match(newspapers.chroniclingCounty(name), /^[a-z]+$/, name);
  }

  const h = await componentHarness('app/counties/county-history.tsx', {
    '../county-history': history, '../county-pages': pages, '../county-history-answers': answers, '../county-newspapers': newspapers, './counties.module.css': { default: {} }, './county-charts': { CountyChart: 'county-chart' },
  });
  const words = text(h.render(h.exports.CountyHistorySection, { fips: '20173', name: 'Sedgwick County' }));
  assert.match(words, /Newspapers/);
  assert.match(words, /choose Sedgwick in the County list/);
  assert.match(words, /KFM does not copy or store any newspaper pages\./);
});
