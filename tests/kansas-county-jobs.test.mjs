import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness } from './component-harness.mjs';
import { DOWNLOAD_DIR, buildJobsDownloads, buildKansasJobs, readJobsInputs } from '../scripts/prepare-kansas-county-jobs.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const table = JSON.parse(await readFile('app/kansas-county-jobs.generated.json', 'utf8'));
const jobs = await compile('app/kansas-county-jobs.ts', { './kansas-county-jobs.generated.json': { __esModule: true, default: table } });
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
const section = async () => componentHarness('app/counties/county-jobs.tsx', {
  '../kansas-county-jobs': jobs, '../kansas-county-cattle': cattle, '../county-history': history, './counties.module.css': css, './county-charts': { CountyChart: 'county-chart' },
});

test('the jobs table is exactly what the generator makes from the checksummed release copy', async () => {
  const inputs = await readJobsInputs();
  assert.deepEqual(table, JSON.parse(JSON.stringify(buildKansasJobs(inputs))), 'run node scripts/prepare-kansas-county-jobs.mjs after the dataset changes');
  assert.equal(table.source.release, 'release:settlements-infrastructure:kansas-county-jobs:v1');
  assert.deepEqual(table.source.years, [1998, 2023]);
  assert.equal(Object.keys(table.counties).length, 105);
  assert.equal(Object.keys(table.sectors).length, 21);
  for (const [i, sum] of table.kansas.emp.entries()) {
    const published = Object.values(table.counties).filter(county => county.emp[i] !== null);
    assert.equal(published.length, table.kansas.counties[i]);
    assert.equal(published.reduce((total, county) => total + county.emp[i], 0), sum, 'the Kansas line sums only published county totals');
  }
});

test('the public downloads are the released files, byte for byte, with the release checksums', async () => {
  const downloads = buildJobsDownloads(await readJobsInputs());
  assert.deepEqual((await readdir(DOWNLOAD_DIR)).sort(), [...downloads.keys()].sort());
  for (const [name, body] of downloads) assert.equal(await readFile(`${DOWNLOAD_DIR}/${name}`, 'utf8'), body, name);
  for (const file of table.downloads.dataset) assert.equal(createHash('sha256').update(await readFile(`public${file.href}`)).digest('hex'), file.sha256, file.href);
});

test('withheld totals stay withheld, with the range the Census Bureau gave, never a guess', () => {
  const clark = jobs.countyJobs('20025');
  assert.equal(jobs.jobsIn(clark, 2007), null);
  assert.equal(clark.ranges['2007'], '250-499');
  assert.equal(jobs.jobsIn(clark, 2008), 758);
  assert.equal(jobs.jobsIn(clark, 1997), null);
  assert.equal(jobs.payPerJob(null, 400), null);
  assert.equal(jobs.payPerJob(1000, 0), null);
  assert.equal(jobs.payPerJob(730154, 15181), 48097);
  const sorted = jobs.sectorsByJobs({ 11: { est: 3, emp: null, payroll: null, range: '0-19' }, 31: { est: 5, emp: 40, payroll: 1 }, 62: { est: 9, emp: 90, payroll: 2 } });
  assert.deepEqual(sorted.map(item => item.naics), ['62', '31', '11'], 'withheld sectors go last');
});

test('a county’s jobs section shows the total, the line, and every published sector with a bar', async () => {
  const h = await section();
  const tree = h.render(h.exports.CountyJobsSection, { fips: '20055', name: 'Finney County' });
  const words = text(tree);
  assert.match(words, /In March 2023, businesses in Finney County had 15,181 paid employees at 1,044 establishments/);
  assert.match(words, /The largest employer by sector was manufacturing, with 3,740\./);
  assert.match(words, /no self-employed, no government, and almost no farm work/);
  const tiles = all(tree, node => node.type === 'li').map(text);
  assert.equal(tiles.length, 4);
  assert.match(tiles[0], /15,181.*11th of 105 counties/);
  assert.match(tiles[3], /\$48,097/);
  const chart = all(tree, node => node.type === 'county-chart')[0];
  assert.equal(chart.props.format, 'people');
  assert.equal(chart.props.rows.length, 26);
  assert.equal(all(tree, node => node.type === 'tr').length, 1 + Object.keys(jobs.countyJobs('20055').last).length);
  const clark = h.render(h.exports.CountyJobsSection, { fips: '20025', name: 'Clark County' });
  const clarkChart = all(clark, node => node.type === 'county-chart')[0];
  assert.match(clarkChart.props.label, /the line breaks in 2007, 2009, 2010, 2011, 2012, 2013, 2014/);
  assert.equal(clarkChart.props.rows.find(row => row.x === '2007').values[0], null);
  assert.equal(clarkChart.props.rows.find(row => row.x === '2007').note, 'withheld (250-499)');
  assert.equal(h.render(h.exports.CountyJobsSection, { fips: '99999', name: 'Nowhere' }), null);
});
