import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, findNode } from './component-harness.mjs';

const colors = await import('../app/chart-colors.mjs');
const compile = async (path, given = {}) => { const modules = { '../chart-colors.mjs': colors, ...given }; const exports = {}; new Function('exports', 'require', ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(exports, name => { if (name in modules) return modules[name]; throw new Error(`Unexpected import: ${name}`); }); return exports; };
const json = async path => ({ __esModule: true, default: JSON.parse(await readFile(path, 'utf8')) });
const pages = await compile('app/county-pages.ts', { './county-facts.generated.json': await json('app/county-facts.generated.json') });
const history = await compile('app/county-history.ts', { './county-history.generated.json': await json('app/county-history.generated.json') });
const storms = await compile('app/kansas-county-storms.ts', { './kansas-county-storms.generated.json': await json('app/kansas-county-storms.generated.json') });
const quakes = await compile('app/kansas-county-earthquakes.ts', { './kansas-county-earthquakes.generated.json': await json('app/kansas-county-earthquakes.generated.json') });
const climate = await compile('app/kansas-county-climate.ts', { './kansas-county-climate.generated.json': await json('app/kansas-county-climate.generated.json') });
const scales = await compile('app/climate-scales.ts');
const rivers = await compile('app/kansas-river-flow.ts', { './kansas-river-flow.generated.json': await json('app/kansas-river-flow.generated.json') });
const crops = await compile('app/kansas-county-crops.ts', { './kansas-county-crops.generated.json': await json('app/kansas-county-crops.generated.json') });
const cattle = await compile('app/kansas-county-cattle.ts', { './kansas-county-cattle.generated.json': await json('app/kansas-county-cattle.generated.json') });
const income = await compile('app/kansas-county-income.ts', { './kansas-county-income.generated.json': await json('app/kansas-county-income.generated.json') });
const population = await compile('app/kansas-county-population.ts', { './kansas-county-population.generated.json': await json('app/kansas-county-population.generated.json') });
const age = await compile('app/kansas-county-age.ts', { './kansas-county-age.generated.json': await json('app/kansas-county-age.generated.json') });
const jobs = await compile('app/kansas-county-jobs.ts', { './kansas-county-jobs.generated.json': await json('app/kansas-county-jobs.generated.json') });
const housing = await compile('app/kansas-county-housing.ts', { './kansas-county-housing.generated.json': await json('app/kansas-county-housing.generated.json') });
const insurance = await compile('app/kansas-county-insurance.ts', { './kansas-county-insurance.generated.json': await json('app/kansas-county-insurance.generated.json') });
const groundwater = await compile('app/kansas-groundwater.ts', { './kansas-groundwater.generated.json': await json('app/kansas-groundwater.generated.json') });
const map = await compile('app/kansas-county-map.ts', { './kansas-county-map.generated.json': await json('app/kansas-county-map.generated.json') });
const time = await compile('app/kansas-through-time.ts', {
  './county-pages': pages, './county-history': history, './kansas-county-storms': storms, './kansas-county-earthquakes': quakes, './kansas-county-map': map, './kansas-county-climate': climate, './kansas-river-flow': rivers, './kansas-groundwater': groundwater, './kansas-county-crops': crops, './kansas-county-cattle': cattle, './kansas-county-income': income, './kansas-county-population': population, './kansas-county-age': age, './kansas-county-jobs': jobs, './kansas-county-housing': housing, './kansas-county-insurance': insurance,
});
const data = JSON.parse(JSON.stringify(time.kansasThroughTime()));
const css = { default: {} };
const mapView = await compile('app/kansas-county-map-view.ts');
const stories = await compile('app/kansas-stories.ts');
const stand = await compile('app/kansas-through-time/time-stand.ts');
const stage = await componentHarness('app/kansas-through-time/time-stage.tsx', { './time-stage.module.css': css, './time-stand': stand, 'next/link': { default: 'a' } });
const later = await compile('app/kansas-through-time/later.ts');
const explorerParts = (extra = {}) => ({ './later': later, './stories': { KansasStories: 'kansas-stories' }, './time-stage': stage.exports, './through-time.module.css': css, '../kansas-county-map-view': mapView, '../climate-scales': scales, ...extra });
const explorer = await componentHarness('app/kansas-through-time/time-explorer.tsx', explorerParts());
/** The explorer with the pieces it hands to its first screen (the measure buttons and the flat map) laid out as children. */
const draw = (harness, props) => {
  const tree = harness.render(harness.exports.TimeExplorer, props), first = findNode(tree, node => node.type === stage.exports.TimeStage);
  return { type: 'page', props: { first: first.props, children: [first.props.measures, first.props.children, tree] } };
};
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);

test('every series lines up with its own time axis and adds up to the released totals', () => {
  assert.deepEqual(data.censusYears, [1860, 1870, 1880, 1890, 1900, 1910, 1920, 1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020]);
  assert.deepEqual(data.stormDecades, [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020]);
  assert.deepEqual(data.quakeYears, [1973, 2025]);
  assert.equal(data.counties.length, 105);
  for (const { fips } of data.counties) {
    assert.equal(data.people[fips].length, 17); assert.equal(data.density[fips].length, 17);
    assert.equal(data.storms[fips].length, 8); assert.equal(data.quakes[fips].length, 53);
  }
  assert.equal(data.totals.people.at(-1), 2937880, 'Kansas counted 2,937,880 people in 2020');
  assert.equal(data.totals.quakes.reduce((a, b) => a + b, 0), 4602, 'every located earthquake once');
  const stormSum = data.counties.reduce((sum, { fips }) => sum + storms.countyStorms(fips).decades.reduce((all, row) => all + Object.values(row.counts).reduce((a, b) => a + b, 0), 0), 0);
  assert.equal(data.totals.storms.reduce((a, b) => a + b, 0), stormSum);
});

test('density divides each census count by the area of the boundary in force on census day', () => {
  const sedgwick = data.density['20173'], people = data.people['20173'];
  assert.equal(people[0], null); assert.equal(sedgwick[0], null, 'no count, no density');
  const area2020 = history.countyHistory('20173').versions.at(-1).areaSqMi;
  assert.equal(sedgwick.at(-1), Math.round((people.at(-1) / area2020) * 10) / 10);
  assert.ok(sedgwick.at(-1) > 500);
});

test('a year between censuses shows the census before it, and layers say when they have nothing', () => {
  const { valueAt } = explorer.exports;
  assert.deepEqual({ ...valueAt(data, 'people', '20173', 1875) }, { value: data.people['20173'][1], period: '1870 census' });
  assert.equal(valueAt(data, 'people', '20173', 1858), null);
  assert.equal(valueAt(data, 'storms', '20177', 1949), null);
  assert.equal(valueAt(data, 'storms', '20177', 1966).period, '1960s');
  assert.equal(valueAt(data, 'quakes', '20191', 1972), null);
  assert.equal(valueAt(data, 'quakes', '20191', 2015).value, data.quakes['20191'][2015 - 1973]);
});

test('the map draws the lines in force that year, then today’s after the atlas ends', () => {
  const { linesFor, classOf } = explorer.exports;
  const tableMap = time.THROUGH_TIME_MAP;
  assert.equal(linesFor(tableMap, 2010).length, 105);
  assert.equal(linesFor(tableMap, 2000).length, 105);
  assert.ok(linesFor(tableMap, 1860).length < 60);
  assert.deepEqual([...explorer.exports.legendLabels('quakes', [1, 3, 10, 30, 100])], ['0', '1 – 2', '3 – 9', '10 – 29', '30 – 99', '100 or more']);
  assert.equal(explorer.exports.legendLabels('density', [2, 6, 18, 50, 150])[0], 'Under 2');
  assert.equal(classOf([10, 20], 5), 0); assert.equal(classOf([10, 20], 10), 1); assert.equal(classOf([10, 20], 99), 2);
});

test('the explorer renders a linked map, legend and statewide strip, and switching measure moves into its range', () => {
  const props = { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES };
  let tree = draw(explorer, props);
  assert.match(text(tree), /2012 · mean of the 105 counties/, 'it opens on the warmest year');
  assert.ok(findNode(tree, node => node.type === 'svg' && /^Kansas counties at the end of 2012/.test(node.props['aria-label'])));
  tree.props.first.onYear(1890);
  tree = draw(explorer, props);
  findNode(tree, node => node.type === 'button' && /^Earthquakes/.test(text(node))).props.onClick();
  tree = draw(explorer, props);
  assert.match(text(tree), /2015 · [\d,]+ earthquakes that year across 105 counties/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'quakes', year: 2015, onPick: () => {} });
  assert.match(text(strip), /Earthquakes statewide, by year/);
});

test('climate layers are per-year departures from each county’s own 1901–2000 average, on diverging scales', () => {
  const { valueAt, LAYERS, shadeOf, format } = explorer.exports;
  assert.deepEqual(data.climateYears, [1895, 2025]);
  assert.deepEqual(data.climateBaseline, [1901, 2000]);
  for (const { fips } of data.counties) for (const layer of ['temp', 'rain', 'drought']) assert.equal(data[layer][fips].length, 131);
  const allen = climate.countyClimate('20001');
  const base = allen.temp.slice(1901 - 1895, 2000 - 1895 + 1).reduce((a, b) => a + b, 0) / 100;
  assert.equal(valueAt(data, 'temp', '20001', 1934).value, Math.round((allen.temp[1934 - 1895] - base) * 10) / 10);
  assert.equal(valueAt(data, 'drought', '20001', 1894), null);
  assert.equal(valueAt(data, 'rain', '20001', 2025).period, '2025');
  const temp = LAYERS.find(layer => layer.id === 'temp');
  assert.equal(shadeOf(temp, 0), scales.TEMP_RAMP[3], 'no departure is the neutral midpoint');
  assert.equal(shadeOf(temp, 2.5), scales.TEMP_RAMP[6]); assert.equal(shadeOf(temp, -2.5), scales.TEMP_RAMP[0]);
  assert.equal(format('temp', -1.2), '−1.2 °F'); assert.equal(format('rain', 87), '87%');
  assert.equal(shadeOf(LAYERS.find(layer => layer.id === 'drought'), -3), scales.PDSI_RAMP[1], '−3 is severe drought on the map too');
  assert.equal(data.means.drought.length, 131);
  assert.ok(Math.min(...data.means.drought) === data.means.drought[1956 - 1895], '1956 is the driest year on the mean drought index');
});

test('a climate layer reports the mean of the counties, and stands above and below its own usual line', () => {
  const props = { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES };
  let tree = draw(explorer, props);
  findNode(tree, node => node.type === 'button' && /^Temperature/.test(text(node))).props.onClick();
  tree = draw(explorer, props);
  assert.match(text(tree), /\d{4} · mean of the 105 counties: [+−][\d.]+ °F against each county’s 1901–2000 average/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'temp', year: 1934, onPick: () => {} });
  const inner = typeof strip.type === 'function' ? explorer.render(strip.type, strip.props) : strip;
  assert.match(text(inner), /Mean of the counties against their 1901–2000 averages/);
});

test('the rivers layer shows each county’s gauges against their own medians, and leaves counties without one gray', () => {
  const { valueAt, LAYERS, shadeOf, format, NO_COUNT, isDiverging } = explorer.exports;
  assert.deepEqual(data.flowYears, [1896, 2025]);
  assert.deepEqual(data.flowNormals, [1991, 2020]);
  assert.equal(Object.keys(data.rivers).length, data.counties.filter(county => rivers.countyFlowShares(county.fips)).length);
  assert.deepEqual(data.rivers['20055'], rivers.countyFlowShares('20055'));
  assert.equal(valueAt(data, 'rivers', '20055', 2025).period, 'water year 2025');
  assert.equal(valueAt(data, 'rivers', '20055', 1895), null);
  const empty = data.counties.find(county => !data.rivers[county.fips]);
  assert.ok(empty, 'some counties have no gauge with a median');
  assert.equal(valueAt(data, 'rivers', empty.fips, 1951).value, null);
  const layer = LAYERS.find(item => item.id === 'rivers');
  assert.equal(shadeOf(layer, null), NO_COUNT);
  assert.equal(shadeOf(layer, 100), scales.FLOW_RAMP[3]);
  assert.equal(format('rivers', 250), '250%'); assert.equal(format('rivers', null), 'No gauge record');
  assert.ok(isDiverging('rivers'));
  assert.equal(data.riverMedians.length, 130);
  assert.ok(data.riverMedians[1951 - 1896] > 200, 'the 1951 flood year ran far above the median');
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Rivers/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /water year \d{4} · median of the \d+ counties with a gauge: \d+% of each gauge’s 1991–2020 median flow/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'rivers', year: 1951, onPick: () => {} });
  const inner = typeof strip.type === 'function' ? explorer.render(strip.type, strip.props) : strip;
  assert.doesNotMatch(text(inner), /ratio scale/, 'river bars use an ordinary scale');
});

test('the groundwater layer shows each county’s wells against their 1960s levels, and leaves counties without one gray', () => {
  const { valueAt, LAYERS, shadeOf, format, NO_COUNT, isDiverging } = explorer.exports;
  assert.deepEqual(data.groundwaterYears, [1961, 2025], 'the slider ends with the last whole year'); assert.equal(data.groundwaterFederalLast, 2015);
  assert.deepEqual(data.groundwaterReference, [1961, 1970]);
  assert.equal(Object.keys(data.groundwater).length, data.counties.filter(county => groundwater.countyGroundwater(county.fips)?.change).length);
  assert.deepEqual(data.groundwater['20187'], groundwater.countyGroundwater('20187').change.slice(0, -1));
  assert.equal(valueAt(data, 'groundwater', '20187', 2015).period, 'winter 2015');
  assert.equal(valueAt(data, 'groundwater', '20187', 1960), null);
  assert.equal(valueAt(data, 'groundwater', '20187', 2026), null, 'no winter past the slider');
  const empty = data.counties.find(county => !data.groundwater[county.fips]);
  assert.equal(valueAt(data, 'groundwater', empty.fips, 2015).value, null);
  const layer = LAYERS.find(item => item.id === 'groundwater');
  assert.equal(shadeOf(layer, null), NO_COUNT);
  assert.equal(shadeOf(layer, -80), scales.GROUNDWATER_RAMP[0]);
  assert.equal(shadeOf(layer, 0), '#383838');
  assert.equal(format('groundwater', -154.2), 'fell 154 ft'); assert.equal(format('groundwater', 2), 'rose 2 ft'); assert.equal(format('groundwater', 0.4), 'within 1 ft');
  assert.equal(format('groundwater', null), 'No reference well');
  assert.ok(isDiverging('groundwater'));
  assert.equal(data.groundwaterMedians.length, 65);
  for (let i = 55; i < 65; i += 1) assert.ok(Math.abs(data.groundwaterMedians[i] - data.groundwaterMedians[i - 1]) < 5, 'fewer counties after 2015 do not look like a fall');
  assert.ok(data.groundwaterMedians.at(-1) < data.groundwaterMedians[0], 'the median county’s water table is lower in 2025 than in 1961');
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Groundwater/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /winter \d{4} · median of the \d+ counties with a reference well: (fell|rose) \d+ ft from each well’s 1961–1970 level|within 1 ft/);
  assert.match(text(tree), /No reference well/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'groundwater', year: 2015, onPick: () => {} });
  const inner = typeof strip.type === 'function' ? explorer.render(strip.type, strip.props) : strip;
  assert.match(text(inner), /water-table change from each well’s 1961–1970 winter level/);
});

test('the wheat and corn layers show NASS harvested acres, and leave unpublished counties unshaded', () => {
  const { valueAt, LAYERS, shadeOf, format, NO_COUNT, isDiverging } = explorer.exports;
  assert.deepEqual(data.cropYears, [1926, 2025]);
  assert.equal(valueAt(data, 'wheat', '20191', 1997).value, crops.cropValue(crops.countyCrops('20191').crops.winter_wheat, 'winter_wheat', 'harvested', 1997));
  assert.equal(valueAt(data, 'wheat', '20191', 1925), null);
  assert.equal(valueAt(data, 'corn', '20081', 1957), null, 'no corn layer before 1958');
  assert.equal(valueAt(data, 'corn', '20081', 1975).value, 100510);
  for (const county of data.counties) assert.equal(valueAt(data, 'wheat', county.fips, 2024).value, null, 'NASS has no 2024 county wheat');
  assert.equal(data.totals.wheat[2024 - 1926], 0);
  const layer = LAYERS.find(item => item.id === 'wheat');
  assert.equal(shadeOf(layer, null), NO_COUNT);
  assert.equal(shadeOf(layer, 300000), colors.RAMP.wheat.at(-1), 'wheat is gold');
  assert.equal(format('wheat', null), 'Not published'); assert.equal(format('corn', 12000), '12,000');
  assert.ok(!isDiverging('wheat'), 'acres stand as columns in the 3D view');
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Wheat/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /acres of winter wheat harvested across \d+ counties/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'corn', year: 2000, onPick: () => {} });
  assert.match(text(strip), /counties NASS published separately/);
  const titles = [];
  const walk = node => { if (!node || typeof node !== 'object') return; if (Array.isArray(node)) return node.forEach(walk); if (node.type === 'title') titles.push(text(node)); walk(node.props?.children); };
  walk(strip);
  assert.ok(titles.every(title => Number(title.slice(0, 4)) >= 1958), 'no corn bars before the corn record starts');
});

test('every county stands at a height that follows its own figure, and one without a figure lies flat', async () => {
  const { stand: standing, RULES, mostOf, statewide, NOTHING } = stand, { LAYERS, valueAt } = explorer.exports;
  assert.equal(Object.keys(RULES).sort().join(), LAYERS.map(layer => layer.id).sort().join());
  for (const { id } of LAYERS) {
    const most = mostOf(data, id), values = Object.values(data[id]).flat().filter(value => value !== null).sort((a, b) => a - b);
    assert.ok(most >= values.at(-1), id);
    let before = -Infinity;
    for (const value of values) { const { z } = standing(id, value, most); assert.ok(z >= before && z >= 3.5 && z < 190, `${id}: ${value}`); before = z; }
    assert.deepEqual({ ...standing(id, null, most) }, { z: 3, tone: NOTHING, glow: 0 }, 'no figure is never a low column');
    for (const item of statewide(data, id)) assert.ok(item.at >= data.first && item.at + item.span - 1 <= data.last && Number.isFinite(item.value), id);
  }
  // Above the usual line means above normal, and one line is what the page says it is.
  assert.equal(standing('temp', 0, 1).z, RULES.temp.usual); assert.equal(standing('rain', 100, 1).z, RULES.rain.usual); assert.equal(standing('rivers', 100, 1).z, RULES.rivers.usual);
  assert.equal(standing('temp', 2, 1).z - standing('temp', 1, 1).z, RULES.temp.rung); assert.ok(Math.abs(standing('rain', 140, 1).z - standing('rain', 120, 1).z - RULES.rain.rung) < 1e-9);
  assert.ok(Math.abs(standing('rivers', 150, 1).z - standing('rivers', 100, 1).z - RULES.rivers.rung) < 1e-9);
  const tall = people => standing('people', people, 600000).z - 4;
  assert.ok(Math.abs(tall(400000) - 2 * tall(200000)) < 1e-9, 'twice the people stand twice as tall');
  assert.equal(RULES.storms.higher, undefined, 'storms are never played as sound'); assert.equal(RULES.quakes.higher, undefined);
  const outlines = await componentHarness('app/kansas-through-time/skyline-3d.tsx', {});
  assert.deepEqual(JSON.parse(JSON.stringify(outlines.exports.pathRings('M1 2L3 4L5 6ZM7 8L9 10L11 12Z'))), [[[1, 2], [3, 4], [5, 6]], [[7, 8], [9, 10], [11, 12]]]);
  assert.equal(valueAt(data, 'temp', '20001', 1894), null);
});

test('the page opens on the newest year once 2026 is in the record, and says how it ranks', () => {
  const { openingYear, rankWords } = stage.exports, [first, last] = data.climateYears;
  // The same ranking from the released figures, before any rounding.
  const whole = Array.from({ length: last - first + 1 }, (_, i) => data.counties.reduce((sum, { fips }) => sum + climate.countyClimate(fips).temp[i], 0)), newest = whole.at(-1);
  const warmer = whole.filter(value => value > newest).length, colder = whole.filter(value => value < newest).length;
  const said = rankWords(data).match(/^(\d{4}) was the (?:(\d+)(?:st|nd|rd|th) )?(warmest|coldest) of (\d+) years, averaged over the 105 counties\.$/);
  assert.deepEqual([Number(said[1]), Number(said[2] ?? 1), said[3], Number(said[4])], [last, Math.min(warmer, colder) + 1, warmer <= colder ? 'warmest' : 'coldest', whole.length]);
  // 2000 was warmer than 1987 by less than the chart's rounding, so the chart's means put them the wrong way round.
  assert.ok(data.heat[2000 - first] > data.heat[1987 - first] && data.means.temp[2000 - first] < data.means.temp[1987 - first]);
  const next = value => ({ ...data, last: 2026, climateYears: [first, 2026], heat: [...data.heat, value] });
  assert.equal(openingYear({ ...data, climateYears: [first, 2025] }), 2012); assert.equal(openingYear(next(0)), 2026);
  assert.match(rankWords(next(9e9)), /^2026 was the warmest of 132 years/); assert.match(rankWords(next(-9e9)), /^2026 was the coldest of 132 years/);
  assert.match(rankWords(next(Math.max(...data.heat))), /^2026 tied for the warmest of/);
  assert.equal(stage.exports.lineFor({ data: next(-9e9), layerId: 'temp', year: 2026, county: null, reading: null, tell: () => '', label: 'Temperature', from: 1895 }), 'You found it. The coldest year came exactly 14 years after the warmest.');
});

test('a measure ends at its own last year when another table has moved on', () => {
  const ahead = { ...data, last: data.stormLast + 1 }, { valueAt, LAYERS } = explorer.exports, fips = '20155';
  assert.ok(valueAt(ahead, 'storms', fips, data.stormLast).value > 0); assert.equal(LAYERS.find(layer => layer.id === 'storms').to(ahead), data.stormLast);
  for (const layer of LAYERS) if (!['people', 'density'].includes(layer.id)) assert.equal(valueAt(ahead, layer.id, fips, Math.max(ahead.last, layer.to(ahead) + 1)), null, layer.id);
});

test('the first screen says one true thing about the year', () => {
  const { lineFor, extremes } = stage.exports, tell = () => '19,882 people counted';
  const { warmest, coldest } = extremes(data), means = data.means.temp;
  assert.equal(means[warmest - 1895], Math.max(...means)); assert.equal(means[coldest - 1895], Math.min(...means));
  assert.deepEqual([coldest, warmest], [1912, 2012]);
  const line = more => lineFor({ data, layerId: 'temp', year: 1950, county: null, reading: null, tell, label: 'Temperature', from: 1895, ...more });
  assert.match(line({ year: coldest }), /exactly 100 years before the warmest/);
  assert.equal(line({}), stand.RULES.temp.says);
  assert.match(line({ year: 1870 }), /^No temperature records yet/);
  assert.equal(line({ county: 'Riley County', reading: { value: 19882, period: '1930 census' } }), 'Riley County: 19,882 people counted, 1930 census');
  assert.equal(line({ county: 'Riley County', reading: { value: null, period: '1950' } }), 'Riley County has no figure here.');
  const { tellValue, LAYERS } = explorer.exports, say = (id, value) => tellValue(LAYERS.find(layer => layer.id === id), value);
  assert.equal(say('temp', -2.5), '2.5 °F colder than its average'); assert.equal(say('groundwater', -30), 'well water fell 30 feet from the 1960s');
});

test('the page opens with a lighter set of tables, and a measure still on its way never shows as missing figures', async () => {
  const { now, later: rest } = later.splitFigures(data);
  assert.deepEqual(JSON.parse(JSON.stringify({ ...now, ...rest })), data, 'the two parts make the whole again');
  assert.ok(JSON.stringify(now).length < JSON.stringify(data).length * 0.55);
  for (const story of stories.KANSAS_STORIES) assert.equal(later.comesLater(story.layer), false, `${story.id} opens without waiting`);
  const answers = [], h = await componentHarness('app/kansas-through-time/time-explorer.tsx', explorerParts(), {
    document: { readyState: 'complete' }, location: { search: '' }, URLSearchParams, addEventListener() {}, removeEventListener() {},
    fetch: async href => { assert.equal(href, '/kansas-through-time/figures'); return answers.shift(); },
  });
  const show = () => draw(h, { data: now, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES }), settle = () => new Promise(done => setTimeout(done, 5));
  answers.push({ ok: false, status: 503 });
  let tree = show(); tree.props.first.onLayer('wheat'); tree = show();
  assert.equal(tree.props.first.layerId, 'temp', 'the picture stays put'); assert.equal(tree.props.first.notice, 'Getting the wheat figures…');
  h.commit(); await settle(); tree = show();
  assert.equal(tree.props.first.notice, 'Could not load the wheat figures. Choose it again to retry.');
  answers.push({ ok: true, json: async () => rest });
  tree.props.first.onLayer('wheat'); await settle(); tree = show(); h.commit(); tree = show();
  assert.equal(tree.props.first.layerId, 'wheat'); assert.equal(tree.props.first.notice, null);
  assert.equal(tree.props.first.read('20191', 2012).value, data.wheat['20191'][2012 - data.cropYears[0]]);
});

test('sound stays silent for a county with no figures, and a linked county never undoes a later choice', async () => {
  const notes = [], silent = await componentHarness('app/kansas-through-time/time-stage.tsx', { './time-stage.module.css': css, './time-stand': stand, 'next/link': { default: 'a' }, './time-sound': { startTimeSound: () => ({ play: share => notes.push(share), stop() {} }) } }, {
    AudioContext: class { resume() {} }, document: { readyState: 'loading' }, addEventListener() {}, removeEventListener() {}, cancelAnimationFrame() {},
  });
  assert.equal(data.groundwater['20003'], undefined);
  const props = picked => ({ data, map: time.THROUGH_TIME_MAP, year: 2015, layerId: 'groundwater', view: 'map', title: 'Groundwater', notice: null, picked, stories: [], story: null, lines: [],
    read: (fips, year) => explorer.exports.valueAt(data, 'groundwater', fips, year), write: String, tell: String });
  const show = picked => { const tree = silent.render(silent.exports.TimeStage, props(picked)); silent.commit(); return tree; };
  findNode(show('20003'), node => node.props?.['aria-label'] === 'Sound').props.onClick(); await new Promise(done => setTimeout(done, 20));
  assert.match(text(show('20003')), /Anderson County has no figures here, so there is nothing to play/); assert.equal(notes.length, 0);
  assert.match(text(show('20187')), /You are hearing Stanton County/); assert.equal(notes.length, 1);

  const h = await componentHarness('app/kansas-through-time/time-explorer.tsx', explorerParts(), {
    document: { readyState: 'complete' }, location: { search: '?county=riley' }, URLSearchParams, addEventListener() {}, removeEventListener() {},
    fetch: async () => ({ ok: true, json: async () => rest }),
  });
  const { now, later: rest } = later.splitFigures(data), draws = () => { const tree = draw(h, { data: now, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES }); h.commit(); return tree; };
  draws(); let tree = draws(); assert.equal(tree.props.first.picked, '20161');
  tree.props.first.onPick(null); await new Promise(done => setTimeout(done, 5)); draws(); tree = draws();
  assert.equal(tree.props.first.picked, null, 'the figures arriving do not bring Riley back');
});

test('sound places a figure inside its own record and never leaves the scale', async () => {
  const { pitchFor } = await compile('app/kansas-through-time/time-sound.ts');
  assert.ok(pitchFor(0) < pitchFor(0.5) && pitchFor(0.5) < pitchFor(1)); assert.equal(pitchFor(1), pitchFor(4)); assert.ok(Math.abs(pitchFor(1) / pitchFor(0) - 8) < 1e-9);
});

test('the page is public, linked and honest about what it shows', async () => {
  const page = await readFile('app/kansas-through-time/page.tsx', 'utf8');
  assert.match(page, /Nothing is interpolated or simulated here\. The one modelled input is the climate/);
  assert.match(page, /Newberry Library/); assert.doesNotMatch(page, /CC BY-NC/);
  assert.match(await readFile('app/crawler-discovery.ts', 'utf8'), /"\/kansas-through-time"/);
  assert.match(await readFile('app/site-pages.ts', 'utf8'), /page\("\/kansas-through-time"/);
});

test('the cattle layer shows NASS January 1 cattle, stops at the slider’s last year and leaves unpublished counties unshaded', () => {
  const { valueAt, LAYERS, shadeOf, format, NO_COUNT, isDiverging } = explorer.exports;
  assert.deepEqual(data.cattleYears, [1975, 2026]);
  assert.deepEqual({ ...valueAt(data, 'cattle', '20081', 1975) }, { value: 116000, period: 'January 1, 1975' });
  assert.equal(valueAt(data, 'cattle', '20081', 1974), null, 'no cattle layer before 1975');
  assert.equal(data.totals.cattle[0], 6400000, 'every county was published in 1975, so they add up to the state');
  const layer = LAYERS.find(item => item.id === 'cattle');
  assert.equal(layer.to(data), data.last, 'the slider ends where the map ends');
  assert.equal(shadeOf(layer, null), NO_COUNT);
  assert.equal(shadeOf(layer, 395000), colors.RAMP.plain.at(-1));
  assert.equal(format('cattle', null), 'Not published');
  assert.ok(!isDiverging('cattle'), 'head counts stand as columns in the 3D view');
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Cattle/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /cattle and calves on hand January 1 across \d+ counties/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'cattle', year: 2000, onPick: () => {} });
  assert.match(text(strip), /counties NASS published separately/);
});

test('the poverty layer shows Census estimates, leaves 1994 and 1996 unshaded and says they are estimates', () => {
  const { valueAt, LAYERS, shadeOf, format, legendLabels, NO_COUNT, isDiverging, RAMP } = explorer.exports;
  assert.deepEqual(data.povertyYears, [1993, 2025]);
  assert.deepEqual({ ...valueAt(data, 'poverty', '20161', 2025) }, { value: 17.1, period: '2025' });
  assert.deepEqual({ ...valueAt(data, 'poverty', '20161', 1994) }, { value: null, period: '1994' }, 'no county estimates in 1994');
  assert.equal(valueAt(data, 'poverty', '20161', 1992), null);
  assert.equal(valueAt(data, 'poverty', '20161', 2026), null);
  const layer = LAYERS.find(item => item.id === 'poverty');
  assert.equal(layer.to(data), 2025);
  assert.equal(shadeOf(layer, null), NO_COUNT);
  assert.equal(shadeOf(layer, 6), RAMP[0]);
  assert.equal(shadeOf(layer, 18.1), RAMP.at(-1));
  assert.equal(format('poverty', 10.9), '10.9%');
  assert.equal(format('poverty', null), 'No estimate');
  assert.deepEqual([...legendLabels('poverty', layer.edges)], ['Under 8.0%', '8.0% – 10.0%', '10.0% – 12.0%', '12.0% – 14.0%', '14.0% – 17.0%', '17.0% or more']);
  assert.ok(!isDiverging('poverty'));
  assert.match(layer.note, /model estimates/);
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Poverty/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.doesNotMatch(text(tree), /of people in poverty \(estimate\) across/, 'percents are never added up across counties');
  assert.equal(tree.props.first.write(18.1), '18.1%', 'the names on the land keep the percent sign');
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'poverty', year: 2000, onPick: () => {} });
  assert.match(text(strip), /no county estimates in 1994 or 1996/);
  assert.match(text(strip), /2024: 10\.9% of Kansans in poverty/);
});

test('the age layer shades the share 65 and older from the Census age estimates, never adding percents', () => {
  const { valueAt, LAYERS, shadeOf, format, legendLabels } = explorer.exports;
  assert.deepEqual(data.olderYears, [1990, 2025]);
  assert.deepEqual({ ...valueAt(data, 'older', '20089', 2025) }, { value: 32.2, period: 'July 1, 2025 estimate' });
  assert.equal(valueAt(data, 'older', '20089', 1989), null);
  assert.equal(data.kansasOlder[0], 13.8);
  assert.equal(data.kansasOlder.at(-1), 18.9);
  const layer = LAYERS.find(item => item.id === 'older');
  assert.equal(shadeOf(layer, 32.2), shadeOf(layer, 40), 'the oldest counties share the top class');
  assert.equal(format('older', 18.9), '18.9%');
  assert.equal(format('older', null), 'No estimate');
  assert.equal(legendLabels('older', layer.edges)[0], 'Under 12.0%');
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Age 65 and older/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /Kansas as a whole: \d+\.\d% of people 65 or older \(estimate\); \d+ of 105 counties have more people 65 and older than under 20/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'older', year: 2000, onPick: () => {} });
  assert.match(text(strip), /July 1, 2025: 18\.9% of Kansans 65 or older/);
});

test('the growth layer compares each county with its own 1980 census on a diverging scale, labelled as estimates', () => {
  const { valueAt, LAYERS, shadeOf, format, isDiverging } = explorer.exports;
  assert.deepEqual(data.growthYears, [1980, 2025]);
  assert.deepEqual({ ...valueAt(data, 'growth', '20089', 1980) }, { value: 0, period: '1980 census' });
  assert.deepEqual({ ...valueAt(data, 'growth', '20089', 2025) }, { value: -46, period: 'July 1, 2025 estimate' });
  assert.equal(valueAt(data, 'growth', '20089', 1979), null);
  assert.equal(data.kansasGrowth[0], 0);
  assert.equal(data.kansasGrowth.at(-1), 25.9);
  const layer = LAYERS.find(item => item.id === 'growth');
  assert.ok(isDiverging('growth'), 'losses and gains share one neutral middle; no 3D columns');
  assert.equal(shadeOf(layer, -46), layer.ramp[0]);
  assert.equal(shadeOf(layer, 0), layer.ramp[3]);
  assert.equal(shadeOf(layer, 135.7), layer.ramp.at(-1));
  assert.equal(format('growth', -46), '−46.0%');
  assert.equal(format('growth', 25.9), '+25.9%');
  assert.match(layer.note, /Estimates, not counts/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'growth', year: 2000, onPick: () => {} });
  assert.equal(strip.props.layer, 'growth', 'growth draws the diverging strip');
  assert.match(text(explorer.render(strip.type, strip.props)), /against its 1980 census count/);
});

test('the jobs layer shades County Business Patterns employees and leaves withheld counties unshaded', () => {
  const { valueAt, LAYERS, format } = explorer.exports;
  assert.deepEqual(data.jobsYears, [1998, 2023]);
  assert.deepEqual({ ...valueAt(data, 'jobs', '20055', 2023) }, { value: 15181, period: 'March 2023' });
  assert.deepEqual({ ...valueAt(data, 'jobs', '20025', 2007) }, { value: null, period: 'March 2007' });
  assert.equal(valueAt(data, 'jobs', '20055', 1997), null);
  assert.equal(format('jobs', null), 'Withheld');
  assert.equal(data.kansasJobsCounties[9], 103);
  assert.ok(LAYERS.find(item => item.id === 'jobs').note.includes('withheld'));
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Jobs/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /paid private employees in mid-March in the \d+ counties with a published total\. Jobs without a fixed county are excluded/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'jobs', year: 2000, onPick: () => {} });
  assert.match(text(strip), /March 2023: 1,194,585 paid private employees in the 105 counties with a published total/);
  assert.match(text(strip), /March 2007: [\d,]+ paid private employees in the 103 counties with a published total/);
  assert.match(text(findNode(strip, node => node.type === 'figcaption')), /Jobs without a fixed county are excluded even when all 105 counties report/);
});

test('the new homes layer shades permitted units and leaves counties with no permit place unshaded', () => {
  const { valueAt, LAYERS, format } = explorer.exports;
  assert.deepEqual(data.homesYears, [1990, 2025]);
  assert.deepEqual({ ...valueAt(data, 'homes', '20091', 1999) }, { value: 7377, period: '1999' });
  assert.deepEqual({ ...valueAt(data, 'homes', '20049', 2025) }, { value: null, period: '2025' });
  assert.equal(valueAt(data, 'homes', '20091', 1989), null);
  assert.equal(format('homes', null), 'No permit data');
  assert.ok(LAYERS.find(item => item.id === 'homes').note.includes('not the same as no building'));
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^New homes/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /new homes permitted in the \d+ counties with a reporting permit place/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'homes', year: 2000, onPick: () => {} });
  assert.match(text(strip), /1999: 15,688 new homes permitted in the 101 counties with a reporting permit place/);
  assert.match(text(strip), /only places that issue permits are counted/);
});

test('the uninsured layer shades the estimated share of people under 65 without health insurance', () => {
  const { valueAt, LAYERS, format } = explorer.exports;
  assert.deepEqual(data.uninsuredYears, [2008, 2024]);
  assert.deepEqual({ ...valueAt(data, 'uninsured', '20091', 2024) }, { value: 6.3, period: '2024' });
  assert.equal(valueAt(data, 'uninsured', '20091', 2007), null);
  assert.equal(format('uninsured', 10.1), '10.1%');
  assert.equal(format('uninsured', null), 'No estimate');
  assert.ok(LAYERS.find(item => item.id === 'uninsured').note.includes('not counts'));
  let tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  findNode(tree, node => node.type === 'button' && /^Uninsured/.test(text(node))).props.onClick();
  tree = draw(explorer, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  assert.match(text(tree), /Kansas as a whole: [\d.]+% of people under 65 uninsured \(estimate\); 105 counties with an estimate/);
  const strip = explorer.render(explorer.exports.TotalsStrip, { data, layer: 'uninsured', year: 2010, onPick: () => {} });
  assert.match(text(strip), /2010: 15\.8% of Kansans under 65 uninsured \(estimate\)/);
});

test('each story opens its own year, outlines its counties and quotes the released figure', async () => {
  const { storyFigure, linesFor, LAYERS } = explorer.exports;
  assert.equal(stories.KANSAS_STORIES.length, 12);
  const mapYears = stories.KANSAS_STORIES.map(story => story.year);
  assert.deepEqual(mapYears, [...mapYears].sort((a, b) => a - b), 'stories run in time order');
  for (const story of stories.KANSAS_STORIES) {
    const layer = LAYERS.find(item => item.id === story.layer);
    assert.ok(story.year >= data.first && story.year <= layer.to(data), story.id);
    const drawn = new Set(linesFor(time.THROUGH_TIME_MAP, story.year).map(line => line.fips));
    for (const fips of story.counties) assert.ok(drawn.has(fips), `${story.id}: ${fips} was drawn as a county in ${story.year}`);
    if (story.image) assert.ok((await stat(`public${story.image.src}`)).size > 10_000, story.image.src);
    assert.ok(story.sources.length > 0 && story.sources.every(source => /^https:\/\/www\.(nps|kansashistory|weather|archives)\.gov\//.test(source.href)), `${story.id} cites a public agency`);
    if (story.year < layer.from) assert.equal(storyFigure(data, story), null);
    else assert.ok(storyFigure(data, story) || story.mapNote, `${story.id} has a figure, or says why not`);
  }
  const byId = id => stories.KANSAS_STORIES.find(story => story.id === id);
  assert.match(storyFigure(data, byId('lawrence')), /^Douglas County had [\d,]+ people in the 1860 census\.$/);
  assert.equal(storyFigure(data, byId('medicine-lodge')), null, 'no count is shown as no count');
  assert.match(storyFigure(data, byId('flood-1951')), /^At Shawnee County’s stream gauges, water year 1951 ran at \d+% of the usual flow/);
  assert.match(storyFigure(data, byId('dust-bowl')), /^Morton County averaged .+ in 1935 \(NOAA estimate\)\.$/);
});

test('showing a story moves the map, and moving the slider drops the outline', async () => {
  const h = await componentHarness('app/kansas-through-time/time-explorer.tsx', explorerParts({ './through-time.module.css': { default: { storyCounty: 'storyCounty' } } }));
  const show = () => draw(h, { data, map: time.THROUGH_TIME_MAP, stories: stories.KANSAS_STORIES });
  const outlined = tree => findNode(tree, node => node.props?.className === 'storyCounty');
  let tree = show();
  assert.ok(!outlined(tree));
  findNode(tree, node => node.type === 'kansas-stories').props.onShow(stories.KANSAS_STORIES.find(story => story.id === 'dust-bowl'));
  tree = show();
  assert.ok(outlined(tree)); assert.match(text(tree), /Outlined in gold: Black Sunday in the Dust Bowl/);
  assert.equal(tree.props.first.year, 1935); assert.equal(tree.props.first.story.id, 'dust-bowl');
  tree.props.first.onYear(1936);
  tree = show();
  assert.ok(!outlined(tree));
  assert.equal(findNode(tree, node => node.type === 'kansas-stories').props.activeId, null);
});
