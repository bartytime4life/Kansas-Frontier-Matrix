import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildKansasCountyEarthquakes, buildQuakeDownloads, readQuakeInputs } from '../scripts/prepare-kansas-county-earthquakes.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const table = JSON.parse(await readFile('app/kansas-county-earthquakes.generated.json', 'utf8'));
const facts = JSON.parse(await readFile('app/county-facts.generated.json', 'utf8'));
const historyTable = JSON.parse(await readFile('app/county-history.generated.json', 'utf8'));
const quakes = await compile('app/kansas-county-earthquakes.ts', { './kansas-county-earthquakes.generated.json': { __esModule: true, default: table } });
const history = await compile('app/county-history.ts', { './county-history.generated.json': { __esModule: true, default: historyTable } });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': { __esModule: true, default: facts } });

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const links = node => node == null || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(links)
  : [...(node.props?.href ? [node.props] : []), ...links(node.props?.children)];

test('the earthquake table is exactly what the generator makes from the checksummed release copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasCountyEarthquakes(await readQuakeInputs()))), 'run node scripts/prepare-kansas-county-earthquakes.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:hazards:kansas-county-earthquakes:v1');
  assert.deepEqual(table.source.years, [1973, 2025]);
  assert.match(table.source.monorepoCommit, /^[a-f0-9]{40}$/);
  assert.deepEqual(table.totals, { earthquakes: 4602, counties: 42 });
});

test('every county page has an earthquake entry, and the counts add up', () => {
  assert.deepEqual(Object.keys(table.counties).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  const counties = Object.values(table.counties);
  assert.equal(counties.reduce((sum, county) => sum + county.earthquakes, 0), table.totals.earthquakes);
  assert.equal(counties.filter(county => county.earthquakes > 0).length, table.totals.counties);
  for (const county of counties) {
    assert.equal(county.before2014 + county.since2014, county.earthquakes);
    assert.equal(county.years.reduce((sum, [, count]) => sum + count, 0), county.earthquakes);
    assert.ok(county.m4 <= county.m3 && county.m3 <= county.m25 && county.m25 <= county.earthquakes);
    for (let i = 1; i < county.strongest.length; i++) assert.ok(county.strongest[i - 1].magnitude >= county.strongest[i].magnitude);
  }
});

test('event links go only to USGS event pages', () => {
  assert.equal(quakes.quakeHref('usc000swru'), 'https://earthquake.usgs.gov/earthquakes/eventpage/usc000swru');
  assert.equal(quakes.quakeHref('../evil'), undefined);
  assert.equal(quakes.quakeHref('javascript:alert(1)'), undefined);
  assert.equal(quakes.magnitude(4), 'M4.0');
});

test('Sumner County shows its largest earthquake, and a quiet county says so', async () => {
  const h = await componentHarness('app/counties/county-earthquakes.tsx', {
    '../kansas-county-earthquakes': quakes, '../county-history': history, '../county-pages': pages, './counties.module.css': { default: {} }, './county-charts': { CountyChart: 'county-chart' },
  });
  const sumner = h.render(h.exports.CountyEarthquakesSection, { fips: '20191', name: 'Sumner County' });
  const words = text(sumner);
  assert.match(words, /The U\.S\. Geological Survey located 1,316 earthquakes centered in Sumner County from 1973 to 2025, 1,314 since 2014\./);
  assert.match(words, /48 were magnitude 3 or larger/);
  assert.match(words, /The largest was M4\.9 on .*2014, 4 km ENE of Milan, Kansas ↗/);
  for (const link of links(sumner).filter(link => link.href.includes('eventpage'))) {
    assert.match(link.href, /^https:\/\/earthquake\.usgs\.gov\/earthquakes\/eventpage\/[A-Za-z0-9._:-]+$/);
    assert.equal(link.rel, 'noopener noreferrer');
  }
  const shawnee = text(h.render(h.exports.CountyEarthquakesSection, { fips: '20177', name: 'Shawnee County' }));
  assert.match(shawnee, /lists no earthquake centered in Shawnee County from 1973 to 2025/);
  assert.equal(h.render(h.exports.CountyEarthquakesSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('the county page shows earthquakes after farms', async () => {
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyFarmsSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyCropsSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyCattleSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyEarthquakesSection fips=\{county\.fips\} name=\{county\.name\} \/>/);
});

test('the public download files are the release files unchanged, and their checksums hold', async () => {
  const expected = buildQuakeDownloads(await readQuakeInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-kansas-county-earthquakes.mjs');
  for (const [name, body] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});
