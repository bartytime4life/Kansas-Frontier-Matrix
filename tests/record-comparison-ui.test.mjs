import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentHarness, findNode } from './component-harness.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import * as model from '../app/living-welcome/stories/record-model.mjs';
import * as science from '../app/living-welcome/stories/science-model.mjs';
import * as kit from '../app/living-welcome/stories/story-kit.mjs';

async function snapshot(id) {
  const descriptor = PUBLIC_LAB_SNAPSHOTS[id];
  const bytes = await readFile('public' + descriptor.path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), descriptor.sha256);
  return JSON.parse(bytes);
}
const energy = await snapshot('energy-shift');
const census = await snapshot('census-mosaic');
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node)
  : node && typeof node === 'object' ? [node.props?.children].flat(Infinity).map(text).join('') : '';
function nodes(tree, predicate) {
  const found = [];
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    if (predicate(node)) found.push(node);
    [node.props?.children].flat(Infinity).forEach(visit);
  };
  visit(tree); return found;
}
async function component(t) {
  const harness = await componentHarness('app/living-welcome/stories/record-lab.jsx', {
    'next/link': { default: 'a' }, '../../labs/then-now/crossing.json': { default: {} },
    './story-kit.mjs': kit, './record-model.mjs': model, './science-model.mjs': science, './record-lab.css': {},
  }, {}, '\nexports.RecordInstrument = RecordInstrument; exports.Compare = Compare;');
  t.after(() => harness.dispose());
  return harness;
}

function comparisonProps(harness, bundle, controls = {}, time = null, onControls = () => {}) {
  const tree = harness.render(harness.exports.RecordInstrument, { bundle, controls, time, onControls });
  const comparison = findNode(tree, node => node.type === harness.exports.Compare);
  assert.ok(comparison, 'the real record instrument includes its A/B comparison');
  return { tree, props: comparison.props };
}

test('default Energy Shift category cohorts contain their real rows while the main source selection stays unchanged', async t => {
  const harness = await component(t);
  let changed;
  const { tree, props } = comparisonProps(harness, energy, {}, null, value => { changed = value; });
  assert.equal(props.records.length, 65, 'the main instrument still selects only Total consumption');
  assert.ok(props.records.every(row => row.series === 'Total consumption'));
  assert.equal(text(findNode(tree, node => node.props?.className === 'record-selection-count')), '65of 1,690 source records selected');
  const comparison = harness.render(harness.exports.Compare, props);
  const cohorts = nodes(comparison, node => node.props?.className === 'record-cohort');
  assert.equal(cohorts.length, 2);
  assert.deepEqual(cohorts.map(node => text(findNode(node, child => child.type === 'strong'))), ['65matching records', '65matching records']);
  assert.match(text(comparison), /Each cohort uses its own category/);
  assert.match(text(comparison), /main category filter applies to the chart, summaries and record table/);
  const chooseA = findNode(cohorts[0], node => node.type === 'select');
  chooseA.props.onChange({ target: { value: 'Wind consumption' } });
  assert.equal(changed.compareA, 'Wind consumption');
  assert.equal(changed.category, 'Total consumption', 'choosing a cohort never rewrites the main category filter');
});

test('category cohorts retain shared search, year, measurement bounds and playback over the actual energy records', () => {
  const m = model.recordModel(energy);
  const controls = { category: 'Total consumption', compareMode: 'category', compareA: 'Solar consumption', compareB: 'Wind consumption', query: 'consumption', from: '2000', to: '2020', minValue: '1', maxValue: '50000' };
  const rows = model.comparisonRecords(m, { controls, time: 2010 });
  const expected = energy.data.records.filter(row => row.series.includes('consumption') && row.year >= 2000 && row.year <= 2010 && row.value >= 1 && row.value <= 50000);
  assert.deepEqual(rows.map(row => row.id), expected.map(row => row.id));
  assert.ok(rows.some(row => row.series === 'Solar consumption'));
  assert.ok(rows.some(row => row.series === 'Wind consumption'));
  assert.equal(model.filterRecords(m, { controls, time: 2010 }).length, 0, 'the independent main selection is still constrained by its own category and bounds');
  const groups = model.compareGroups(m, rows, controls);
  for (const [index, category] of ['Solar consumption', 'Wind consumption'].entries()) {
    const values = expected.filter(row => row.series === category).map(row => row.value);
    assert.equal(groups[index].count, values.length);
    assert.equal(groups[index].mean, values.reduce((a, b) => a + b, 0) / values.length);
  }
  assert.equal(energy.data.records.length, 1690, 'comparison does not alter public source rows');
});

test('period comparison keeps the main category filter and its existing shared selection', async t => {
  const harness = await component(t);
  const controls = { compareMode: 'period', category: 'Total consumption', from: 2000, to: 2020, compareAFrom: 2000, compareATo: 2004, compareBFrom: 2005, compareBTo: 2010 };
  const m = model.recordModel(energy), selection = model.filterRecords(m, { controls, time: 2010 });
  assert.deepEqual(model.comparisonRecords(m, { controls, time: 2010 }), selection);
  const { props } = comparisonProps(harness, energy, controls, 2010);
  const comparison = harness.render(harness.exports.Compare, props);
  assert.doesNotMatch(text(comparison), /Each cohort uses its own category/);
  assert.deepEqual(model.compareGroups(m, selection, controls).map(group => group.count), [5, 6]);
});

test('county category cohorts retain the selected snapshot year rather than combining repeated estimates', async t => {
  const harness = await component(t);
  const controls = { category: 'Sedgwick County', compareA: 'Sedgwick County', compareB: 'Johnson County' };
  const { props } = comparisonProps(harness, census, controls, 2021);
  assert.equal(props.records.length, 1, 'the main county selection remains one county in one year');
  const rows = model.comparisonRecords(model.recordModel(census), { controls, time: 2021 });
  assert.equal(rows.length, 105); assert.ok(rows.every(row => row.year === 2021));
  const groups = model.compareGroups(model.recordModel(census), rows, controls);
  assert.deepEqual(groups.map(group => group.count), [1, 1]);
  const comparison = harness.render(harness.exports.Compare, props);
  const cohorts = nodes(comparison, node => node.props?.className === 'record-cohort');
  assert.deepEqual(cohorts.map(node => text(findNode(node, child => child.type === 'strong'))), ['1matching records', '1matching records']);
});
