import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { flowSettings } from '../app/labs/river-flow/flow-model.mjs';
import { createFlowReport, flowReportCsv } from '../app/labs/river-flow/flow-report.mjs';
import { componentHarness, findNode } from './component-harness.mjs';

const manifest = PUBLIC_LAB_SNAPSHOTS['river-memory'];
const bytes = await readFile('public' + manifest.path);
assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256);
const bundle = JSON.parse(bytes);
const settings = flowSettings({ first: '06887000', second: '06892350', period: '2026', frequency: '90', threshold: '37.5', scale: 'linear' });

test('real USGS receipt independently reproduces partial-year coverage, empirical ranks, ties and threshold counts', () => {
  const before = JSON.stringify(bundle), report = createFlowReport(bundle, settings), r = report.receipt;
  assert.deepEqual(r.selection, { ...settings, from: '2026-01-01', to: '2026-12-20', unit: 'ft3/s' });
  const bySite = [settings.first, settings.second].map(id => new Map(bundle.data.records.filter(row => row.siteCode === id && row.date >= r.selection.from && row.date <= r.selection.to).map(row => [row.date, row])));
  const calendar = Array.from({ length: 354 }, (_, index) => new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10));
  const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const matched = calendar.filter(date => bySite.every(rows => valid(rows.get(date)?.discharge)));
  assert.equal(r.coverage.calendarDays, 354); assert.equal(r.coverage.matchedDays, matched.length); assert.equal(matched.length, 351);
  assert.equal(r.coverage.excludedDays, 3);
  for (const [index, result] of r.results.entries()) {
    const values = matched.map(date => bySite[index].get(date).discharge).sort((a, b) => b - a);
    const rank = Math.ceil(90 * values.length / 100), flow = values[rank - 1];
    const reached = values.filter(value => value >= flow).length, above = values.filter(value => value >= 37.5).length;
    assert.equal(result.frequency.requestedRank, rank); assert.equal(result.frequency.dischargeCfs, flow);
    assert.equal(result.frequency.reachedDays, reached); assert.equal(result.frequency.reachedShare, reached / 351);
    assert.equal(result.threshold.atOrAboveDays, above); assert.equal(result.threshold.atOrAboveShare, above / 351);
    assert.equal(r.coverage.missingDaysByGauge[result.siteCode], calendar.filter(date => !valid(bySite[index].get(date)?.discharge)).length);
  }
  assert.equal(r.publicSnapshot.sha256, manifest.sha256); assert.equal(r.publicSnapshot.bytes, bytes.length);
  assert.deepEqual(r.sourceSnapshot, bundle.data.sourceSnapshot);
  assert.deepEqual(r.sources, bundle.sources); assert.equal(r.publicSnapshot.preparedAt, bundle.built_at);
  assert.match(r.method.frequency, /ceil.*ties/); assert.match(r.method.missing, /Do not interpolate/);
  assert.ok(r.limits.some(text => /not a flood stage/.test(text)));
  assert.equal(JSON.stringify(bundle), before, 'export never mutates public data');
  assert.equal(report.days.length, 354);
});

test('daily CSV keeps calendar rows, missing values and qualifiers plus identical applied settings/results/provenance', () => {
  const report = createFlowReport(bundle, settings), csv = flowReportCsv(report), header = csv[0];
  assert.deepEqual(header.slice(0, 6), ['date', '06887000_daily_mean_cfs', '06887000_USGS_qualifiers', '06892350_daily_mean_cfs', '06892350_USGS_qualifiers', 'included_in_comparison']);
  assert.equal(csv.length, 355);
  const value = (row, key) => row[header.indexOf(key)];
  for (const [index, row] of csv.slice(1).entries()) {
    const day = report.days[index];
    assert.equal(row[0], day.date); assert.equal(row[1], day.readings[0].value ?? ''); assert.equal(row[2], day.readings[0].qualifiers);
    assert.equal(row[3], day.readings[1].value ?? ''); assert.equal(row[4], day.readings[1].qualifiers); assert.equal(row[5], day.included);
    assert.equal(value(row, 'matched_days'), 351); assert.equal(value(row, 'frequency_percent'), 90); assert.equal(value(row, 'threshold_cfs'), 37.5);
    assert.equal(value(row, 'first_frequency_flow_cfs'), report.receipt.results[0].frequency.dischargeCfs);
    assert.equal(value(row, 'second_threshold_days'), report.receipt.results[1].threshold.atOrAboveDays);
    assert.equal(value(row, 'public_snapshot_sha256'), manifest.sha256); assert.equal(value(row, 'raw_source_sha256'), bundle.data.sourceSnapshot.rawSha256);
    assert.equal(value(row, 'raw_source_retrieved_at'), bundle.data.sourceSnapshot.retrievedAt);
  }
  assert.ok(csv.slice(1).some(row => row[1] === '' || row[3] === ''), 'gaps remain blank instead of becoming zero');
  const zero = createFlowReport(bundle, { ...settings, threshold: 0 });
  assert.ok(zero.receipt.results.every(row => row.threshold.atOrAboveDays === 351));
});

test('report rejects missing source metadata, malformed settings and periods outside the snapshot', () => {
  assert.throws(() => createFlowReport(null, settings));
  assert.throws(() => createFlowReport({ ...bundle, data: { ...bundle.data, sourceSnapshot: null } }, settings));
  for (const patch of [{ first: settings.second }, { frequency: 0 }, { threshold: Infinity }, { period: '2099' }]) assert.throws(() => createFlowReport(bundle, { ...settings, ...patch }));
  // Analytic empty-data fixture only: no claim that these altered bytes match the public hash.
  const empty = createFlowReport({ ...bundle, data: { ...bundle.data, records: [] } }, flowSettings());
  assert.equal(empty.receipt.coverage.matchedDays, 0);
  assert.ok(empty.receipt.results.every(row => row.frequency.dischargeCfs === null && row.threshold.atOrAboveShare === null));
  assert.equal(flowReportCsv(empty)[1][6 + 6], '', 'undefined frequency is blank, not zero');
});

async function ui(t, resource = { state: 'ready', bundle }) {
  const downloads = [], csv = []; let fail = false;
  class DownloadURL extends URL {
    static createObjectURL(blob) { if (fail) throw new Error('download blocked'); downloads.push({ blob }); return 'blob:flow-receipt'; }
    static revokeObjectURL() {}
  }
  const h = await componentHarness('app/labs/river-flow/RiverFlow.jsx', {
    'next/link': { default: 'a' }, './FlowChart.jsx': { FlowChart: 'flow-chart' },
    '../../living-welcome/stories/useStoryBundle.js': { useStoryBundle: () => resource },
    '../../living-welcome/stories/story-kit.mjs': { downloadCSV: (filename, rows) => csv.push({ filename, rows }) },
    './flow-model.mjs': await import('../app/labs/river-flow/flow-model.mjs'),
    './flow-report.mjs': { createFlowReport, flowReportCsv }, './river-flow.module.css': { default: new Proxy({}, { get: (_, key) => String(key) }) },
  }, { Blob, URL: DownloadURL, setTimeout: fn => fn(), document: { body: { append() {} }, createElement: () => ({ click() { downloads.at(-1).filename = this.download; }, remove() {} }) } });
  t.after(() => h.dispose());
  return { render: () => h.render(h.exports.default, { initial: settings }), downloads, csv, fail: value => { fail = value; } };
}
const button = (tree, label) => findNode(tree, node => node.type === 'button' && node.props.children === label);

test('real export actions use the applied threshold, preserve source identity and recover after download failure', async t => {
  const view = await ui(t); let tree = view.render();
  findNode(tree, node => node.props?.name === 'threshold').props.onChange({ target: { value: '999999' } });
  tree = view.render(); button(tree, 'Download the details (JSON)').props.onClick();
  const receipt = JSON.parse(await view.downloads[0].blob.text());
  assert.equal(receipt.selection.threshold, 37.5, 'an unapplied draft must not replace the result shown on screen');
  assert.equal(receipt.publicSnapshot.sha256, manifest.sha256); assert.equal(receipt.coverage.matchedDays, 351);
  assert.match(view.downloads[0].filename, /2026-06887000-06892350-receipt.json$/);
  button(tree, 'Download daily CSV').props.onClick();
  assert.equal(view.csv[0].rows.length, 355);
  view.fail(true); button(tree, 'Download the details (JSON)').props.onClick();
  assert.match(findNode(view.render(), node => node.props?.role === 'alert').props.children, /Try again/);
  view.fail(false); button(view.render(), 'Download the details (JSON)').props.onClick();
  assert.equal(findNode(view.render(), node => node.props?.role === 'alert'), undefined);
});

for (const state of ['loading', 'offline', 'waiting']) {
  test(`${state} data cannot produce a receipt or CSV`, async t => {
    const view = await ui(t, { state, bundle: state === 'offline' ? bundle : null });
    const tree = view.render();
    for (const label of ['Download the details (JSON)', 'Download daily CSV']) {
      assert.equal(button(tree, label).props.disabled, true); button(tree, label).props.onClick();
    }
    assert.equal(view.downloads.length, 0); assert.equal(view.csv.length, 0);
  });
}
