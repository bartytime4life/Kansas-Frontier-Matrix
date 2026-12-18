import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildKansasCountyStorms, buildStormDownloads, readStormInputs } from '../scripts/prepare-kansas-county-storms.mjs';
import { parseCsv } from '../scripts/prepare-county-history.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const table = JSON.parse(await readFile('app/kansas-county-storms.generated.json', 'utf8'));
const facts = JSON.parse(await readFile('app/county-facts.generated.json', 'utf8'));
const historyTable = JSON.parse(await readFile('app/county-history.generated.json', 'utf8'));
const storms = await compile('app/kansas-county-storms.ts', { './kansas-county-storms.generated.json': { __esModule: true, default: table } });
const history = await compile('app/county-history.ts', { './county-history.generated.json': { __esModule: true, default: historyTable } });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': { __esModule: true, default: facts } });

const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const links = node => { const found = []; const walk = n => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk); if (n.props?.href) found.push(n.props); walk(n.props?.children); }; walk(node); return found; };

test('the storm table is exactly what the generator makes from the checksummed release copy', async () => {
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasCountyStorms(await readStormInputs()))), 'run node scripts/prepare-kansas-county-storms.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:hazards:kansas-county-storms:v1');
  assert.deepEqual(table.source.years, [1950, 2025]);
  assert.deepEqual(table.totals, { events: 92345, declarations: 98 });
  assert.match(table.source.monorepoCommit, /^[a-f0-9]{40}$/);
  for (const digest of Object.values(table.source.checksums)) assert.match(digest, /^sha256:[a-f0-9]{64}$/);
});

test('every county page has storm history that adds up', async () => {
  const summary = parseCsv(await readFile('data/kansas-county-storms-v1/county_storm_summary.csv', 'utf8'));
  assert.deepEqual(Object.keys(table.counties).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  for (const row of summary) {
    const county = table.counties[row.fips];
    const byDecade = county.decades.reduce((sum, decade) => sum + Object.values(decade.counts).reduce((a, b) => a + b, 0), 0);
    assert.equal(byDecade, county.events, `${row.fips} decades add up`);
    assert.equal(county.declarations.length, Number(row.fema_declarations), `${row.fips} declarations`);
    assert.ok(county.notable.length <= 5);
    for (let i = 1; i < county.declarations.length; i += 1) assert.ok(county.declarations[i - 1].date >= county.declarations[i].date, `${row.fips} newest first`);
  }
  assert.equal(Object.values(table.counties).reduce((sum, county) => sum + county.events, 0), table.totals.events);
});

test('helpers word damage, casualties and titles plainly', () => {
  assert.equal(storms.damage(250_000_000), '$250 million');
  assert.equal(storms.damage(1_314_259_110), '$1.3 billion');
  assert.equal(storms.damage(1_500_000), '$1.5 million');
  assert.equal(storms.damage(45_000), '$45,000');
  assert.equal(storms.casualties(16, 450), '16 deaths, 450 injuries');
  assert.equal(storms.casualties(0, 1), '1 injury');
  assert.equal(storms.casualties(0, 0), '');
  assert.equal(storms.sentenceCase('COVID-19 PANDEMIC'), 'COVID-19 pandemic');
  assert.equal(storms.stormEventHref(10026039), 'https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=10026039');
  assert.equal(storms.declarationHref({ number: 4774 }), 'https://www.fema.gov/disaster/4774');
});

test('Shawnee County shows the 1966 Topeka tornado, the decade table and its declarations', async () => {
  const h = await componentHarness('app/counties/county-storms.tsx', {
    '../kansas-county-storms': storms, '../county-history': history, '../county-pages': pages, './counties.module.css': { default: {} }, './county-charts': { CountyChart: 'county-chart' },
  });
  const tree = h.render(h.exports.CountyStormsSection, { fips: '20177', name: 'Shawnee County' });
  const words = text(tree);
  assert.match(words, /NOAA recorded 1,607 severe-weather events in Shawnee County from 1950 to 2025/);
  assert.match(words, /strongest rated tornado was F5 on June 8, 1966 ↗/);
  assert.match(words, /June 8, 1966: Tornado \(F5\) ↗ 16 deaths, 450 injuries; \$250 million property damage/);
  assert.match(words, /1950s6812–––0/);
  assert.match(words, /Shawnee County was named in 17 federal declarations/);
  assert.match(words, /history, not a forecast/);
  const topeka = links(tree).find(link => link.href === 'https://www.ncei.noaa.gov/stormevents/eventdetails.jsp?id=10026039');
  assert.ok(topeka); assert.equal(topeka.target, '_blank'); assert.equal(topeka.rel, 'noopener noreferrer');
  assert.ok(links(tree).some(link => link.href === 'https://www.fema.gov/disaster/4774'));
  const crops = Object.entries(table.counties).find(([, county]) => county.notable.some(event => event.damageCrops && !event.damageProperty && !event.deaths && !event.injuries));
  assert.ok(crops, 'a county has a crop-loss-only notable event');
  assert.match(text(h.render(h.exports.CountyStormsSection, { fips: crops[0], name: 'Crop County' })), /\$[\d.,]+ (thousand|million|billion)? ?crop damage|\$[\d,]+ crop damage/);
  const calm = Object.keys(table.counties).find(fips => table.counties[fips].deaths === 0 && table.counties[fips].injuries === 0);
  assert.match(text(h.render(h.exports.CountyStormsSection, { fips: calm, name: 'Test County' })), /None of them recorded a death or injury\./);
  assert.equal(h.render(h.exports.CountyStormsSection, { fips: '99999', name: 'Nowhere' }), null);
});

test('the county page shows storm history after the water, river flow, groundwater and climate sections', async () => {
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyWaterSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyRiversSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyGroundwaterSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyClimateSection fips=\{county\.fips\} name=\{county\.name\} \/>\s*<CountyStormsSection fips=\{county\.fips\} name=\{county\.name\} \/>/);
});

test('the public download files are the release files unchanged, and their checksums hold', async () => {
  const expected = buildStormDownloads(await readStormInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...expected.keys()].sort(), 'run node scripts/prepare-kansas-county-storms.mjs');
  for (const [name, body] of expected) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  const sums = (await readFile(`${DOWNLOAD_DIR}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split(/\s+/));
  assert.equal(sums.length, 5);
  for (const [digest, name] of sums) assert.equal(createHash('sha256').update(await readFile(`${DOWNLOAD_DIR}/${name}`)).digest('hex'), digest, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});
