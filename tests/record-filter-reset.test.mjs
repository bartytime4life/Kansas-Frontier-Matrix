import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentHarness, findNode } from './component-harness.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import * as model from '../app/living-welcome/stories/record-model.mjs';
import * as science from '../app/living-welcome/stories/science-model.mjs';
import * as kit from '../app/living-welcome/stories/story-kit.mjs';

const bundle = JSON.parse(await readFile('public' + PUBLIC_LAB_SNAPSHOTS['census-mosaic'].path));
const source = model.recordModel(bundle);
async function instrument(t) {
  const h = await componentHarness('app/living-welcome/stories/record-lab.jsx', {
    'next/link': { default: 'a' }, '../../labs/then-now/crossing.json': { default: {} }, './record-lab.css': {},
    './record-model.mjs': model, './science-model.mjs': science, './story-kit.mjs': kit,
  }, {}, '\nexports.RecordInstrument = RecordInstrument;');
  t.after(() => h.dispose());
  return h;
}
const clear = tree => findNode(tree, node => node.props?.className === 'record-clear');

test('clearing source filters preserves the actual measurement, relationships, cohorts and export selection', async t => {
  const h = await instrument(t);
  const analysis = { metric: source.metrics.at(-1).key, view: 'relationships', xMetric: source.metrics[0].key,
    yMetric: source.metrics.at(-1).key, showFit: false, rankDirection: 'asc', summaryGroup: source.categoryField,
    compareMode: 'category', compareA: source.categories[1], compareB: source.categories[0], sort: source.valueField, direction: 'desc' };
  const controls = { ...analysis, query: 'no matching county', category: source.categories[0], from: '2020', to: '2021', minValue: '0', maxValue: '100' };
  let next, time;
  const tree = h.render(h.exports.RecordInstrument, { bundle, controls, time: 2021, onControls: value => { next = value; }, onTime: value => { time = value; } });
  clear(tree).props.onClick();
  for (const [key, value] of Object.entries(analysis)) assert.equal(next[key], value, `${key} is an analysis choice, not a source filter`);
  for (const key of ['query', 'category', 'from', 'to', 'minValue', 'maxValue']) assert.equal(next[key], '');
  assert.equal(time, source.last);
  const csv = h.exports.toCSV(bundle, { controls: next, time });
  const rows = model.filterRecords(source, { controls: next, time });
  assert.equal(rows.length, 105, 'one current estimate per county rather than mixing repeated years');
  assert.deepEqual(csv.rows.slice(1).map(row => row[csv.rows[0].indexOf('id')]), rows.map(row => row.id));
});

for (const [label, controls, time] of [['numeric zero', { category: '', maxValue: 0 }, source.last], ['playback only', { category: '' }, 2021]]) {
  test(`a ${label} selection exposes a usable clear-filter action`, async t => {
    const h = await instrument(t);
    let next, nextTime;
    const tree = h.render(h.exports.RecordInstrument, { bundle, controls, time, onControls: value => { next = value; }, onTime: value => { nextTime = value; } });
    assert.ok(clear(tree), 'the active selection has a visible clear action');
    clear(tree).props.onClick();
    assert.equal(next.maxValue, '');
    assert.equal(nextTime, source.last);
  });
}
