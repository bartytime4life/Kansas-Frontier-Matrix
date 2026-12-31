// docs/chart-style.md: one color for one thing, and no bent bars.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentHarness, findNode } from './component-harness.mjs';
import { DASHES, FIRST, RAMP, SECOND, THING } from '../app/chart-colors.mjs';
import { CROP_COLORS } from '../app/labs/crop-colors.mjs';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const light = hex => { const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(part => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

test('every thing has a color of its own, and the two side-by-side colors borrow none', () => {
  const all = [...Object.values(THING), FIRST, SECOND];
  assert.equal(new Set(all).size, all.length);
  for (const color of all) assert.ok((light(color) + 0.05) / (light('#101923') + 0.05) >= 3, `${color} is too faint on the page`);
  assert.equal(new Set(DASHES).size, DASHES.length);
});

test('the guide names the colors the site uses', async () => {
  const guide = await read('docs/chart-style.md');
  for (const [thing, color] of Object.entries(THING)) assert.ok(guide.includes(color), `${thing} ${color}`);
});

test('wheat is gold and corn is green wherever a color is asked for', () => {
  assert.equal(CROP_COLORS.wheat ?? CROP_COLORS.winter_wheat, THING.wheat);
  assert.equal(CROP_COLORS.corn, THING.corn);
});

test('map shades run from dark to light, so they read without color', () => {
  for (const [name, ramp] of Object.entries(RAMP)) ramp.slice(1).forEach((color, i) => assert.ok(light(color) > light(ramp[i]), `${name} step ${i + 1}`));
});

test('no bar or column is drawn on a square-root or doubling scale', async () => {
  const stand = await read('app/kansas-through-time/time-stand.ts');
  for (const line of stand.split('\n').filter(line => line.includes('rise:'))) assert.doesNotMatch(line.match(/rise: .*?(?=, share:)/)?.[0] ?? '', /sqrt|log/);
  for (const path of ['app/journey-model.ts', 'app/counties/county-charts.tsx', 'app/kansas-through-time/time-explorer.tsx']) assert.doesNotMatch(await read(path), /Math\.(sqrt|log2?|log1p)\(/, path);
});

test('the Journey and Through Time agree on population change and describe the colors they show', async () => {
  const scales = (await componentHarness('app/climate-scales.ts', {})).exports;
  const { frameAt } = (await componentHarness('app/journey-model.ts', { './climate-scales': scales })).exports;
  const { LAYERS, shadeOf } = (await componentHarness('app/kansas-through-time/time-explorer.tsx', {
    '../climate-scales': scales, '../kansas-county-map-view': {}, './later': {}, './stories': {}, './time-stage': {}, './through-time.module.css': {},
  })).exports;
  const layer = LAYERS.find(item => item.id === 'growth');
  const counties = [-46, -20, -10, 0, 10, 35, 100].map((value, i) => ({ fips: String(i), growth: [value], drought: [4] }));
  const data = { counties, growthYears: [1980, 1980] };
  const change = frameAt(data, 'split', 0), drought = frameAt(data, 'dust', 0);
  for (const county of counties) assert.equal(change.colors[county.fips], shadeOf(layer, county.growth[0]));
  assert.match(layer.note, /slate.*gray.*rose/i);
  assert.match(drought.unit, /blue is wet/i);
  assert.equal(drought.colors['0'], scales.PDSI_RAMP.at(-1));
});

test('county line labels leave trailing gaps open and never point to zero for an absent series', async () => {
  const h = await componentHarness('app/counties/county-charts.tsx', { './counties.module.css': { default: { endName: 'endName', baseline: 'baseline' } } });
  const tree = h.render(h.exports.CountyChart, {
    label: 'Trailing gaps', kind: 'line', series: ['A', 'B', 'C'].map(key => ({ key, label: key })),
    rows: [{ x: '1998', values: [1, null, 2] }, { x: '1999', values: [null, null, 1] }, { x: '2000', values: [null, null, 0] }],
  });
  const right = findNode(tree, node => node.type === 'line' && node.props.className === 'baseline').props.x2;
  const label = name => findNode(tree, node => node.props?.className === 'endName' && findNode(node, child => child.type === 'text' && child.props.children === name));
  const leader = findNode(label('A'), node => node.type === 'path');
  assert.ok(Number(leader.props.d.match(/^M([\d.]+)/)[1]) >= right);
  assert.match(findNode(label('A'), node => node.type === 'title').props.children, /1998/);
  assert.equal(label('B'), undefined);
  assert.ok(label('C'), 'a recorded zero is a real endpoint');
});
