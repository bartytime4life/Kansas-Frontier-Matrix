import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildFarmDownloads, buildKansasCountyFarms, readFarmInputs } from '../scripts/prepare-kansas-county-farms.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const table = JSON.parse(await readFile('app/kansas-county-farms.generated.json', 'utf8'));
const facts = JSON.parse(await readFile('app/county-facts.generated.json', 'utf8'));
const historyTable = JSON.parse(await readFile('app/county-history.generated.json', 'utf8'));
const farms = await compile('app/kansas-county-farms.ts', { './kansas-county-farms.generated.json': { __esModule: true, default: table } });
const history = await compile('app/county-history.ts', { './county-history.generated.json': { __esModule: true, default: historyTable } });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': { __esModule: true, default: facts } });

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);

test('the farms table is exactly what the generator makes from the checksummed release copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasCountyFarms(await readFarmInputs()))), 'run node scripts/prepare-kansas-county-farms.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:agriculture:kansas-county-farms:v1');
  assert.equal(table.source.censusYear, 2022);
  assert.match(table.source.monorepoCommit, /^[a-f0-9]{40}$/);
  assert.equal(table.state.farms_2022, 55734);
});

test('every county page has farm figures that add up to the state', () => {
  assert.deepEqual(Object.keys(table.counties).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  const counties = Object.values(table.counties);
  assert.equal(counties.reduce((sum, county) => sum + county.farms, 0), table.state.farms_2022);
  assert.equal(counties.reduce((sum, county) => sum + county.harvested, 0), table.state.harvested_acres_2022);
  for (const county of counties) assert.deepEqual(county.percentInFarms.map(([year]) => year), [2002, 2007, 2012, 2017, 2022]);
});

test('sales read as dollars', () => {
  assert.equal(farms.salesFromThousands(44879), '$44.9 million');
  assert.equal(farms.salesFromThousands(1495983), '$1.5 billion');
  assert.equal(farms.salesFromThousands(800), '$800,000');
});

test('Shawnee County shows its farms, and a withheld county says so', async () => {
  const h = await componentHarness('app/counties/county-farms.tsx', {
    '../kansas-county-farms': farms, '../county-history': history, '../county-pages': pages, './counties.module.css': { default: {} }, './county-charts': { CountyChart: 'county-chart' },
  });
  const words = text(h.render(h.exports.CountyFarmsSection, { fips: '20177', name: 'Shawnee County' }));
  assert.match(words, /The 2022 Census of Agriculture counted 791 farms in Shawnee County, with 163,838 acres of land in farms and 91,628 acres of cropland harvested/);
  assert.match(words, /Farms sold \$44\.9 million in crops and \$6\.9 million in livestock/);
  assert.match(words, /East Central crop-reporting district/);
  assert.match(words, /61\.6% in 2002 to 47\.1% in 2022/);
  const lane = Object.entries(table.counties).find(([, county]) => county.cropSalesK === null)[0];
  assert.match(text(h.render(h.exports.CountyFarmsSection, { fips: lane, name: 'Lane County' })), /NASS withheld the county’s sales figures/);
  assert.equal(h.render(h.exports.CountyFarmsSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('the county page shows farms, crops and cattle under Farms', async () => {
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyTopic id="farms"[^>]*>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyFarmsSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyCropsSection fips=\{county\.fips\} name=\{county\.name\} \/>(?:(?!<\/CountyTopic>)[\s\S])*?<CountyCattleSection fips=\{county\.fips\} name=\{county\.name\} \/>/);
});

test('the public download files are the release files unchanged, and their checksums hold', async () => {
  const expected = buildFarmDownloads(await readFarmInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-kansas-county-farms.mjs');
  for (const [name, body] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});
