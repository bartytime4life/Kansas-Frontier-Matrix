import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildAgeDownloads, buildKansasAge, readAgeInputs } from '../scripts/prepare-kansas-county-age.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-age.generated.json', 'utf8'));
const age = await compile('app/kansas-county-age.ts', { './kansas-county-age.generated.json': { __esModule: true, default: table } });
const cattle = await compile('app/kansas-county-cattle.ts', { './kansas-county-cattle.generated.json': await json('app/kansas-county-cattle.generated.json') });
const history = await compile('app/county-history.ts', { './county-history.generated.json': await json('app/county-history.generated.json') });
const css = { default: {} };
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const all = (node, predicate, found = []) => {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) { node.forEach(child => all(child, predicate, found)); return found; }
  if (predicate(node)) found.push(node);
  all(node.props?.children, predicate, found);
  return found;
};
const section = async () => componentHarness('app/counties/county-age.tsx', {
  '../kansas-county-age': age, '../kansas-county-cattle': cattle, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the age table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readAgeInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasAge(inputs))), 'run node scripts/prepare-kansas-county-age.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-age:v1');
  assert.deepEqual(table.source.years, [1990, 2025]);
  assert.deepEqual(table.source.medianYears, [2010, 2025]);
  assert.equal(table.ages.length, 18);
  assert.equal(Object.keys(table.counties).length, 105);
  for (const year of ['1990', '2025']) {
    const sum = Object.values(table.counties).reduce((total, county) => total + county.pyramid[year].flat().reduce((a, b) => a + b, 0), 0);
    assert.equal(sum, table.kansas.pyramid[year].flat().reduce((a, b) => a + b, 0), `counties add up to Kansas in ${year}`);
  }
});

test('the public downloads are the released files, byte for byte, with the release checksums', async () => {
  const downloads = buildAgeDownloads(await readAgeInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...downloads.keys()].sort());
  for (const [name, body] of downloads) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});

test('median age is the published figure from 2010 and never made up before it', () => {
  const jewell = age.countyAge('20089');
  assert.equal(age.ageIn(jewell.median, 2025), 50.5);
  assert.equal(age.ageIn(jewell.median, 2009), null);
  assert.equal(age.ageIn(jewell.median, 1989), null);
  assert.equal(age.ageIn(jewell.older, 2025), 32.2);
  assert.equal(age.countyAge('20049').oldestRank, 1, 'Elk has the highest median age');
  assert.deepEqual([age.countyAge('20141').oldestRank, age.countyAge('20183').oldestRank], [4, 4], 'Osborne and Smith publish the same median, so they share a rank');
  assert.equal(age.countyAge('20141').oldestTies, 2);
  const cheyenne = age.countyAge('20023');
  assert.equal(cheyenne.older[6], cheyenne.young[6], 'both shares round to the same tenth in 1996');
  assert.equal(cheyenne.olderMore[6], true, 'but the counts say 65 and older is larger');
  const shares = age.pyramidShares([[1, 1], [2, 0]]);
  assert.deepEqual(shares, [[25, 25], [50, 0]]);
});

test('a county’s age section shows shares, a pyramid with both years and the full table', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyAgeSection, { fips: '20089', name: 'Jewell County' });
  const words = text(tree);
  assert.match(words, /32\.2% of Jewell County’s people were 65 or older \(Kansas: 18\.9%\)/);
  assert.match(words, /It now has more people 65 and older than under 20\./);
  assert.match(words, /median age, as the Census Bureau publishes it, is 50\.5, the 2nd highest of the 105 counties/);
  assert.match(words, /for earlier years none is shown/);
  const tiles = all(tree, node => node.type === 'li').map(text);
  assert.equal(tiles.length, 4);
  const pyramid = all(tree, node => node.type === h.exports.AgePyramid)[0];
  assert.ok(pyramid, 'pyramid present');
  const svg = h.render(h.exports.AgePyramid, pyramid.props);
  assert.equal(all(svg, node => node.type === 'rect').length, 36, 'one bar for each sex in each age group');
  assert.equal(all(svg, node => node.type === 'path').length, 2, 'the 1990 outline on both sides');
  assert.match(text(svg), /Men.*Women.*men, 2025: .*1990: /);
  const chart = all(tree, node => node.type === 'county-chart')[0];
  assert.equal(chart.props.format, 'percent');
  assert.equal(chart.props.rows.length, 36);
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + 18);
  const riley = text(h.render(h.exports.CountyAgeSection, { fips: '20161', name: 'Riley County' }));
  assert.doesNotMatch(riley, /more people 65 and older than under 20/);
  assert.match(riley, /is 25\.6, the lowest of the 105 counties/);
  assert.match(riley, /youngest of 105/);
  const osborne = text(h.render(h.exports.CountyAgeSection, { fips: '20141', name: 'Osborne County' }));
  assert.match(osborne, /is 48\.6, the 4th highest, tied with one other county, of the 105 counties/);
  assert.match(osborne, /4th oldest \(tied\) of 105/);
  assert.equal(h.render(h.exports.CountyAgeSection, { fips: '99999', name: 'Nowhere' }), null);
});
