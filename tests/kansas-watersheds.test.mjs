import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildKansasWatersheds, buildWatershedDownloads, readWatershedInputs } from '../scripts/prepare-kansas-watersheds.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const table = JSON.parse(await readFile('app/kansas-watersheds.generated.json', 'utf8'));
const facts = JSON.parse(await readFile('app/county-facts.generated.json', 'utf8'));
const historyTable = JSON.parse(await readFile('app/county-history.generated.json', 'utf8'));
const water = await compile('app/kansas-watersheds.ts', { './kansas-watersheds.generated.json': { __esModule: true, default: table } });
const history = await compile('app/county-history.ts', { './county-history.generated.json': { __esModule: true, default: historyTable } });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': { __esModule: true, default: facts } });

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const links = node => { const found = []; const walk = n => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk); if (n.props?.href) found.push(n.props); walk(n.props?.children); }; walk(node); return found; };

test('the watersheds table is exactly what the generator makes from the checksummed release copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasWatersheds(await readWatershedInputs()))), 'run node scripts/prepare-kansas-watersheds.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:hydrology:kansas-watersheds:v1');
  assert.deepEqual(table.totals, { watersheds: 2057, gauges: 367, reporting: 184 });
  for (const digest of Object.values(table.source.checksums)) assert.match(digest, /^sha256:[a-f0-9]{64}$/);
});

test('every county page has watersheds, and every gauge record is well formed', () => {
  assert.deepEqual(Object.keys(table.counties).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  for (const [fips, county] of Object.entries(table.counties)) {
    assert.ok(county.watersheds.length > 0, `${fips} has watersheds`);
    for (const shed of county.watersheds) assert.match(shed.huc12, /^1[01]\d{10}$/);
    for (const gauge of county.gauges) {
      assert.match(gauge.site, /^\d{8,15}$/); assert.match(gauge.begin, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(gauge.begin <= gauge.end, gauge.site);
    }
  }
});

test('NWIS station names read as words', () => {
  assert.equal(water.readableStation('KANSAS R AT TOPEKA, KS'), 'Kansas River at Topeka');
  assert.equal(water.readableStation('WALNUT C BLW CHEYENNE BTMS DV NR GREAT BEND, KS'), 'Walnut Creek below Cheyenne Bottoms Diversion near Great Bend');
  assert.equal(water.readableStation('WB WALNUT R NR EL DORADO, KS'), 'West Branch Walnut River near El Dorado');
  assert.equal(water.usgsStationHref('06889000'), 'https://waterdata.usgs.gov/monitoring-location/06889000/');
});

test('Shawnee County lists its gauges with records and links, and says what the section is not', async () => {
  const h = await componentHarness('app/counties/county-water.tsx', {
    '../kansas-watersheds': water, '../county-history': history, '../county-pages': pages, './counties.module.css': { default: {} },
  });
  const tree = h.render(h.exports.CountyWaterSection, { fips: '20177', name: 'Shawnee County' });
  const words = text(tree);
  assert.match(words, /USGS has measured daily stream flow at 12 gauges in Shawnee County/);
  assert.match(words, /Kansas River at Topeka ↗.*Reporting.*1917–today.*56,720/);
  assert.match(words, /no flood stage or safety information/);
  const topeka = links(tree).find(link => link.href === 'https://waterdata.usgs.gov/monitoring-location/06889000/');
  assert.ok(topeka); assert.equal(topeka.target, '_blank'); assert.equal(topeka.rel, 'noopener noreferrer');
  const none = Object.keys(table.counties).find(fips => table.counties[fips].gauges.length === 0);
  assert.match(text(h.render(h.exports.CountyWaterSection, { fips: none, name: 'Test County' })), /No USGS stream gauge with a daily discharge record stands in Test County\./);
  assert.equal(h.render(h.exports.CountyWaterSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('the county page shows the water section after the towns, income, health insurance, jobs and new homes sections', async () => {
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyTownsSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyIncomeSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyInsuranceSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyJobsSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyHousingSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyWaterSection fips=\{county\.fips\} name=\{county\.name\} \/>/);
});

test('the public download files are the release files unchanged, and their checksums hold', async () => {
  const expected = buildWatershedDownloads(await readWatershedInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-kansas-watersheds.mjs');
  for (const [name, body] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  const sums = (await readFile(`${DOWNLOAD_DIR}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split(/\s+/));
  assert.equal(sums.length, 4);
  for (const [digest, name] of sums) assert.equal(createHash('sha256').update(await readFile(`${DOWNLOAD_DIR}/${name}`)).digest('hex'), digest, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});
