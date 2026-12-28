import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';
import { buildKansasCountyMap } from '../scripts/prepare-kansas-county-map.mjs';
import { readHistoryInputs } from '../scripts/prepare-county-history.mjs';
import { MEASURES, figure } from '../server/kansas-county-measures.mjs';

const compile = async (path, modules = {}) => { const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const mapTable = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8'));
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': await json('app/county-facts.generated.json') });
const history = await compile('app/county-history.ts', { './county-history.generated.json': await json('app/county-history.generated.json') });
const storms = await compile('app/kansas-county-storms.ts', { './kansas-county-storms.generated.json': await json('app/kansas-county-storms.generated.json') });
const quakes = await compile('app/kansas-county-earthquakes.ts', { './kansas-county-earthquakes.generated.json': await json('app/kansas-county-earthquakes.generated.json') });
const farms = await compile('app/kansas-county-farms.ts', { './kansas-county-farms.generated.json': await json('app/kansas-county-farms.generated.json') });
const places = await compile('app/kansas-places.ts', { './kansas-places.generated.json': await json('app/kansas-places.generated.json') });
const water = await compile('app/kansas-watersheds.ts', { './kansas-watersheds.generated.json': await json('app/kansas-watersheds.generated.json') });
const climate = await compile('app/kansas-county-climate.ts', { './kansas-county-climate.generated.json': await json('app/kansas-county-climate.generated.json') });
const crops = await compile('app/kansas-county-crops.ts', { './kansas-county-crops.generated.json': await json('app/kansas-county-crops.generated.json') });
const cattle = await compile('app/kansas-county-cattle.ts', { './kansas-county-cattle.generated.json': await json('app/kansas-county-cattle.generated.json') });
const income = await compile('app/kansas-county-income.ts', { './kansas-county-income.generated.json': await json('app/kansas-county-income.generated.json') });
const population = await compile('app/kansas-county-population.ts', { './kansas-county-population.generated.json': await json('app/kansas-county-population.generated.json') });
const age = await compile('app/kansas-county-age.ts', { './kansas-county-age.generated.json': await json('app/kansas-county-age.generated.json') });
const jobs = await compile('app/kansas-county-jobs.ts', { './kansas-county-jobs.generated.json': await json('app/kansas-county-jobs.generated.json') });
const housing = await compile('app/kansas-county-housing.ts', { './kansas-county-housing.generated.json': await json('app/kansas-county-housing.generated.json') });
const insurance = await compile('app/kansas-county-insurance.ts', { './kansas-county-insurance.generated.json': await json('app/kansas-county-insurance.generated.json') });
const groundwater = await compile('app/kansas-groundwater.ts', { './kansas-groundwater.generated.json': await json('app/kansas-groundwater.generated.json') });
const rivers = await compile('app/kansas-river-flow.ts', { './kansas-river-flow.generated.json': await json('app/kansas-river-flow.generated.json') });
const mapView = await compile('app/kansas-county-map-view.ts');
const map = await compile('app/kansas-county-map.ts', { './kansas-county-map.generated.json': { __esModule: true, default: mapTable } });
const atlas = await compile('app/county-atlas.ts', {
  './county-pages': pages, './county-history': history, './kansas-county-storms': storms, './kansas-county-earthquakes': quakes, './kansas-county-farms': farms, './kansas-county-climate': climate,
  './kansas-county-crops': crops, './kansas-county-cattle': cattle, './kansas-county-population': population,
});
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

test('the statewide drawing is exactly what the generator makes from the checksummed county history release', async () => {
  assert.deepEqual(mapTable, JSON.parse(JSON.stringify(buildKansasCountyMap(await readHistoryInputs()))), 'run node scripts/prepare-kansas-county-map.mjs after the dataset changes');
  assert.equal(mapTable.counties.length, 105);
  assert.deepEqual(mapTable.counties.map(county => county.fips).sort(), pages.COUNTY_PAGES.map(county => county.fips).sort());
  assert.equal(mapTable.eras.length, 326, 'every dated boundary version, including counties since dissolved');
  for (const county of mapTable.counties) {
    assert.match(county.path, /^M\d+ \d+(L\d+ \d+)+Z/, county.name);
    assert.ok(county.label[0] > 0 && county.label[0] < mapTable.width && county.label[1] > 0 && county.label[1] < mapTable.height, county.name);
  }
  assert.ok(!/\d+\.\d+\.\d+\.\d+/.test(JSON.stringify(mapTable)), 'no dotted number runs');
});

test('the boundary player shows today’s 105 counties at the end of the atlas and fewer early on', () => {
  assert.equal(map.erasInYear(map.KANSAS_MAP.eras, 2000).length, 105);
  assert.equal(map.erasInYear(map.KANSAS_MAP.eras, 2000).filter(era => era.fips).length, 105);
  const early = map.erasInYear(map.KANSAS_MAP.eras, 1855);
  assert.ok(early.length > 20 && early.length < 60, `${early.length} counties in 1855`);
  assert.ok(map.erasInYear(map.KANSAS_MAP.eras, 1870).some(era => !era.fips), 'a county later dissolved is drawn in 1870');
});

test('the atlas’s non-county areas never count as counties, and the territorial frame reaches the Rockies', () => {
  const kind = id => mapTable.eras.find(era => era.id === id);
  assert.equal(kind('kss_nca1_v1').kind, 'noncounty'); assert.equal(kind('kss_nca1_v1').name, 'Non-county area 1');
  assert.equal(kind('kst_arapahoe_v1').kind, 'territory'); assert.equal(kind('kst_arapahoe_v1').name, 'Arapahoe');
  assert.equal(mapTable.eras.find(era => era.name === 'Howard').kind, 'extinct');
  assert.equal(mapTable.eras.find(era => era.name === 'Disputed area').kind, 'noncounty');
  const in1855 = map.erasInYear(map.KANSAS_MAP.eras, 1855);
  assert.ok(in1855.some(era => era.kind === 'noncounty'));
  assert.ok(in1855.filter(mapView.isCounty).every(era => !/^Non-county/.test(era.name)));
  const [x0] = mapView.eraViewBox(mapTable.width, mapTable.height, map.erasInYear(map.KANSAS_MAP.eras, 1859)).split(' ').map(Number);
  assert.ok(x0 < -500, 'the 1859 frame includes the territorial counties west of today’s border');
  assert.equal(mapView.eraViewBox(mapTable.width, mapTable.height, map.erasInYear(map.KANSAS_MAP.eras, 1900)), `0 0 ${mapTable.width} ${mapTable.height}`);
});

test('every map measure has a value or an explicit gap for all 105 counties', () => {
  const { counties, metrics } = atlas.countyAtlas();
  assert.equal(counties.length, 105);
  assert.ok(counties.every(county => county.href.startsWith('/counties/')));
  for (const metric of metrics) {
    assert.equal(Object.keys(metric.values).length, 105, metric.id);
    // Only the harvest has gaps: the USDA publishes no figure for a county with few farms or few reports.
    const gaps = Object.values(metric.values).filter(value => value === null).length;
    assert.equal(gaps, { wheat: 34, corn: 53, sorghum: 81, soybeans: 57 }[metric.id] ?? 0, metric.id);
    assert.ok(metric.source.length > 10, metric.id);
    assert.ok(['high', 'low'].includes(metric.rank.order) && metric.rank.heading, metric.id);
  }
  const value = (id, fips) => metrics.find(metric => metric.id === id).values[fips];
  assert.equal(value('created', '20173'), 1867, 'Sedgwick County was created in 1867');
  assert.equal(value('fromPeak', '20173'), 0, 'Sedgwick County peaked in 2020');
  assert.equal(value('fromPeak', '20071'), -38.5, 'Greeley County: 1,284 in 2020 against 2,087 in 1960');
  assert.equal(value('earthquakes', '20191'), 1316);
  assert.ok(Object.values(metrics.find(metric => metric.id === 'fromPeak').values).every(item => item === null || item <= 0), 'no county is above its own peak');
  assert.equal(value('growth', '20149'), 6.9, 'Pottawatomie County grew the fastest from July 1, 2020 to July 1, 2025');
  assert.equal(value('growth', '20183'), 0, 'Smith County had 3,566 people on both days');
  assert.equal(value('wheat', '20191'), 12358000, 'Sumner County’s winter wheat in 2025');
  assert.equal(value('land', '20015'), 1430, 'Butler County, in square miles');
  assert.equal(value('cattle', '20081'), 395000, 'Haskell County on January 1, 2026');
});

test('the measures stand in three rows, and their ids stay what the chat and shared links use', () => {
  const { metrics } = atlas.countyAtlas(), rows = Map.groupBy(metrics, metric => metric.group);
  assert.deepEqual([...rows.keys()], [...atlas.ATLAS_GROUPS], 'each row is in one piece and in this order');
  assert.deepEqual([...rows.values()].map(row => row.map(metric => metric.id).join(' ')), [
    'population growth fromPeak peakYear created age income', 'land farmShare wheat corn sorghum soybeans cattle', 'rain temperature warming tornadoes hail earthquakes',
  ]);
  assert.equal(new Set(metrics.map(metric => metric.label)).size, metrics.length);
});

test('a map and the chat’s answer that links to it show the same figure for every county', () => {
  const { counties, metrics } = atlas.countyAtlas(), linked = Object.values(MEASURES).filter(measure => measure.by);
  for (const measure of linked) {
    const metric = metrics.find(({ id }) => id === measure.by);
    assert.ok(metric, measure.by);
    for (const { fips, name } of counties) {
      const said = figure(measure, fips, measure.last ?? null, measure.since ? atlas.GROWTH_FROM : undefined);
      // The chat gives the founding date, and the map its year.
      assert.equal(metric.values[fips], measure.by === 'created' ? new Date(-said * 86400000).getUTCFullYear() : said, `${measure.by}, ${name}`);
    }
  }
  const only = metrics.map(({ id }) => id).filter(id => !linked.some(measure => measure.by === id));
  assert.deepEqual(only, ['fromPeak', 'peakYear', 'farmShare'], 'the chat does not compare counties by these');
});

test('map classes, shading and labels', async () => {
  const h = await componentHarness('app/counties/county-atlas-map.tsx', { './counties.module.css': css, '../kansas-county-map-view': mapView });
  const { quantileBreaks, shade, atlasValue, places, SEQUENTIAL, LOSS, AT_PEAK, CHANGE } = h.exports;
  const breaks = quantileBreaks(Array.from({ length: 60 }, (_, i) => i));
  assert.deepEqual([...breaks], [10, 20, 30, 40, 50]);
  const sequential = { scale: 'sequential' }, diverging = { scale: 'diverging' };
  assert.equal(shade(sequential, breaks, 0), SEQUENTIAL[0]);
  assert.equal(shade(sequential, breaks, 59), SEQUENTIAL.at(-1));
  assert.equal(shade(sequential, breaks, null), 'transparent');
  assert.equal(shade(diverging, [], 0), AT_PEAK);
  assert.equal(shade(diverging, [], -5), LOSS[0]);
  assert.equal(shade(diverging, [], -90), LOSS.at(-1));
  assert.deepEqual([...quantileBreaks([5, 5, 5, 5, 9])], [9], 'repeated values make fewer classes, never an empty one');
  const zeros = quantileBreaks([0, 0, 0, 0, 0, 0, 0, 1, 3, 7, 40, 2723]);
  assert.ok(zeros[0] > 0, 'no class boundary at the minimum');
  assert.equal(shade(sequential, zeros, 0), SEQUENTIAL[0], 'zero takes the darkest step');
  assert.equal(atlasValue(636906, 'count'), '636,906');
  assert.equal(atlasValue(-42.06, 'signedPercent'), '-42.1%');
  assert.equal(atlasValue(0, 'signedPercent'), 'At its peak in 2020');
  assert.equal(atlasValue(60689, 'dollars'), '$60,689');
  assert.equal(atlasValue(null, 'count'), 'No figure');
  assert.deepEqual([6.9, 0, -8.6].map(value => atlasValue(value, 'change')), ['+6.9%', '0.0%', '−8.6%']);
  assert.equal(atlasValue(1430, 'squareMiles'), '1,430 sq mi');
  assert.equal(atlasValue(58.2, 'degrees'), '58.2 °F');
  const change = value => CHANGE.find(step => step.color === shade({ scale: 'change' }, [], value)).text;
  assert.deepEqual([6.9, 2, 0.1, 0, -0.1, -2, -2.1, -4, -8.6].map(change), ['Grew 4% or more', 'Grew 2 to 4%', 'Same, or grew up to 2%', 'Same, or grew up to 2%', 'Lost up to 2%', 'Lost up to 2%', 'Lost 2 to 4%', 'Lost 2 to 4%', 'Lost more than 4%']);
  assert.deepEqual([...places([['a', 9], ['b', 7], ['c', 7], ['d', 1]].map(([fips, value]) => ({ fips, value }))).values()], [1, 2, 2, 4], 'counties with the same figure share a place');
});

test('the /counties map links every county, switches measure and plays the boundaries', async () => {
  const h = await componentHarness('app/counties/county-atlas-map.tsx', { './counties.module.css': css, '../kansas-county-map-view': mapView });
  const { counties, metrics } = atlas.countyAtlas();
  const props = { counties, metrics, map: { width: mapTable.width, height: mapTable.height, counties: mapTable.counties }, eras: mapTable.eras, through: '2000-12-31' };
  let tree = h.render(h.exports.CountyAtlasMap, props);
  const links = all(tree, node => node.type === 'a' && typeof node.props.href === 'string' && node.props['aria-label']);
  const press = label => { findNode(tree, node => node.type === 'button' && 'aria-pressed' in node.props && text(node) === label).props.onClick(); tree = h.render(h.exports.CountyAtlasMap, props); };
  assert.equal(links.length, 105);
  assert.ok(links.some(link => link.props.href === '/counties/sedgwick' && /^Sedgwick County: /.test(link.props['aria-label'])));
  assert.match(text(tree), /All 105 counties, ranked: most people first/);
  findNode(tree, node => node.type === 'button' && 'aria-pressed' in node.props && text(node) === 'Earthquakes').props.onClick();
  tree = h.render(h.exports.CountyAtlasMap, props);
  assert.match(text(tree), /USGS earthquakes centered in the county/);
  assert.match(text(findNode(tree, node => node.type === 'ol')), /^Harper2,723Sumner1,316/, 'Harper and Sumner counties have the most located earthquakes');
  findNode(tree, node => node.type === 'button' && 'aria-pressed' in node.props && text(node) === 'Since its census peak').props.onClick();
  tree = h.render(h.exports.CountyAtlasMap, props);
  assert.match(text(tree), /Farthest below their peak/);
  assert.ok(!/At its peak in 2020/.test(text(findNode(tree, node => node.type === 'ol'))), 'the side list shows the deepest losses, not the many counties at their peak');
  press('Winter wheat');
  assert.match(text(findNode(tree, node => node.type === 'ol')), /^Sumner12,358,000Reno8,957,000/);
  assert.match(text(tree), /No figure published: 34 counties/, 'the map says that the unshaded counties are gaps');
  assert.equal(all(tree, node => node.type === 'a' && /: No figure$/.test(node.props['aria-label'] ?? '')).length, 34);
  const lines = all(findNode(tree, node => node.type === 'tbody'), node => node.type === 'tr').map(line => all(line, node => node.type === 'td').map(text));
  assert.deepEqual([lines.length, lines[0], lines[71].slice(0, 1), lines[71][2]], [105, ['1', 'Sumner County', '12,358,000'], ['–'], 'No figure']);
  press('Year created');
  assert.match(text(tree), /\d+ more counties have the same figure as /, 'the eight counties beside the map are not the only ones created in 1855');
  assert.ok(all(findNode(tree, node => node.type === 'tbody'), node => node.type === 'tr').slice(0, 30).every(line => text(all(line, node => node.type === 'td')[0]) === '1'), 'they all share first place in the table');
  findNode(tree, node => node.type === 'button' && text(node) === 'Boundaries through time').props.onClick();
  tree = h.render(h.exports.CountyAtlasMap, props);
  const player = findNode(tree, node => typeof node.type === 'function' && node.type.name === 'BoundaryPlayer');
  assert.ok(player, 'the boundary player replaces the measure map');
  const played = player.type(player.props);
  assert.match(text(played), /counties at the end of 1855, .*plus \d+ areas in no county/);
  assert.match(findNode(played, node => node.type === 'svg').props.viewBox, /^-\d+ /, 'the 1855 frame widens west');
});

test('a link brings its own measure and opens the whole ranking', async () => {
  const { counties, metrics } = atlas.countyAtlas();
  const props = { counties, metrics, map: { width: mapTable.width, height: mapTable.height, counties: mapTable.counties }, eras: mapTable.eras, through: '2000-12-31' };
  const visit = async search => {
    const h = await componentHarness('app/counties/county-atlas-map.tsx', { './counties.module.css': css, '../kansas-county-map-view': mapView }, { URLSearchParams, location: { search } });
    h.render(h.exports.CountyAtlasMap, props); h.commit();
    const tree = h.render(h.exports.CountyAtlasMap, props);
    return [text(findNode(tree, node => node.type === 'button' && node.props['aria-pressed'] === true && node.props.children !== 'Compare counties')), findNode(tree, node => node.type === 'details').props.open];
  };
  for (const metric of metrics) assert.deepEqual(await visit(`?by=${metric.id}`), [metric.label, true], metric.id);
  assert.deepEqual(await visit(''), ['Population', false]);
  assert.deepEqual(await visit('?by=crime'), ['Population', false], 'a measure the map does not have changes nothing');
});

test('chart helpers: rounded axis steps and baseline-anchored bars', async () => {
  const h = await componentHarness('app/counties/county-charts.tsx', { './counties.module.css': css });
  const { niceTicks, roundedTop, formatValue } = h.exports;
  assert.deepEqual([...niceTicks(523824)], [0, 200000, 400000, 600000]);
  assert.deepEqual([...niceTicks(7)], [0, 2, 4, 6, 8]);
  assert.deepEqual([...niceTicks(0)], [0, 1]);
  assert.equal(roundedTop(0, 10, 20, 30, 4), 'M0 40V14Q0 10 4 10H16Q20 10 20 14V40Z');
  assert.equal(formatValue(null, 'count'), 'Not recorded');
  assert.equal(formatValue(87.54, 'percent'), '87.5%');
  const chart = h.render(h.exports.CountyChart, { kind: 'stacked', label: 'Test', series: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }], rows: [{ x: '1950s', values: [2, 3] }, { x: '1960s', values: [1, null] }] });
  const svg = findNode(chart, node => node.type === 'svg');
  assert.equal(svg.props.tabIndex, 0, 'the chart is reachable by keyboard');
  assert.equal(svg.props.role, 'img');
  assert.match(text(findNode(chart, node => node.type === 'title')), /arrow keys/);
  assert.match(text(findNode(chart, node => node.type === 'figcaption')), /AB/, 'two series get a legend');
});

test('the county page leads with a locator map, headline figures and section links', async () => {
  const highlights = await componentHarness('app/counties/county-highlights.tsx', {
    '../county-history': history, '../county-pages': pages, '../kansas-county-storms': storms, '../kansas-county-earthquakes': quakes,
    '../kansas-county-farms': farms, '../kansas-places': places, '../kansas-watersheds': water, '../kansas-river-flow': rivers, '../kansas-groundwater': groundwater, '../kansas-county-crops': crops, '../kansas-county-cattle': cattle, '../kansas-county-income': income, '../kansas-county-population': population, '../kansas-county-age': age, '../kansas-county-jobs': jobs, '../kansas-county-housing': housing, '../kansas-county-insurance': insurance, '../kansas-county-climate': climate, './counties.module.css': css,
  });
  const tiles = highlights.exports.countyHighlightTiles('20191');
  assert.deepEqual([...tiles.map(tile => tile.label)], ['Created', 'Census peak', 'Warmest year', 'Storm records', 'Earthquakes', 'Farms, 2022', 'Stream gauges']);
  assert.equal(tiles.find(tile => tile.label === 'Earthquakes').value, '1,316');
  assert.equal(tiles.find(tile => tile.label === 'Earthquakes').href, '#county-earthquakes');
  for (const county of pages.COUNTY_PAGES) {
    const links = highlights.exports.countyJumpLinks(county.fips);
    assert.equal(links[0][0], 'county-glance');
    assert.ok(links.some(([id]) => id === 'county-history'), county.name);
    assert.equal(links.some(([id]) => id === 'county-groundwater'), Boolean(groundwater.countyGroundwater(county.fips)), county.name);
    assert.equal(links.some(([id]) => id === 'county-crops'), Boolean(crops.countyCrops(county.fips)), county.name);
    assert.ok(links.some(([id]) => id === 'county-income'), county.name);
    assert.equal(links[links.findIndex(([id]) => id === 'county-income') + 1][0], 'county-insurance', county.name);
    assert.equal(links[links.findIndex(([id]) => id === 'county-insurance') + 1][0], 'county-jobs', county.name);
    assert.equal(links[links.findIndex(([id]) => id === 'county-jobs') + 1][0], 'county-housing', county.name);
    assert.equal(links[links.findIndex(([id]) => id === 'county-history') + 1][0], 'county-population', county.name);
    assert.equal(links[links.findIndex(([id]) => id === 'county-population') + 1][0], 'county-age', county.name);
    assert.equal(links.some(([id]) => id === 'county-cattle'), Boolean(cattle.countyCattle(county.fips)?.latest), county.name);
    assert.equal(links.some(([id]) => id === 'county-rivers'), rivers.countyFlowGauges(county.fips).length > 0, county.name);
  }
  const locator = await componentHarness('app/counties/county-locator.tsx', { 'next/link': { default: 'a' }, '../county-pages': pages, '../kansas-county-map': map, './counties.module.css': css });
  const svg = locator.render(locator.exports.CountyLocator, { fips: '20173', name: 'Sedgwick County' });
  assert.equal(svg.props['aria-label'], 'Map of Kansas with Sedgwick County highlighted');
  const others = all(svg, node => node.type === 'a');
  assert.equal(others.length, 104, 'every other county links to its page');
  assert.ok(others.some(link => link.props.href === '/counties/butler'));
  assert.equal(locator.render(locator.exports.CountyLocator, { fips: '99999', name: 'Nowhere' }), null);
  const page = await readFile('app/counties/county-page.tsx', 'utf8');
  assert.match(page, /<CountyLocator fips=\{county\.fips\} name=\{county\.name\} \/>/);
  assert.match(page, /<nav className=\{styles\.jump\} aria-label="On this page">/);
  assert.match(page, /className=\{`\$\{explore\.article\} \$\{styles\.countyArticle\}`\}/, 'the sticky bar offset applies to the headings it links to');
  assert.match(await readFile('app/counties/counties.module.css', 'utf8'), /\.countyArticle h2\[id\] \{ scroll-margin-top/);
  for (const id of ['county-glance', 'county-bridges', 'county-map']) assert.match(page, new RegExp(`id="${id}"`));
  const index = await readFile('app/counties/page.tsx', 'utf8');
  assert.match(index, /<CountyAtlasMap counties=\{counties\} metrics=\{metrics\}/);
});
