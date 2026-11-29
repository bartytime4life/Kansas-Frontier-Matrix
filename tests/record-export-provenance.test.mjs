import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentHarness, findNode } from './component-harness.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import * as records from '../app/living-welcome/stories/record-model.mjs';
import * as science from '../app/living-welcome/stories/science-model.mjs';
import * as kit from '../app/living-welcome/stories/story-kit.mjs';

async function snapshot(id) {
  const manifest = PUBLIC_LAB_SNAPSHOTS[id];
  const bytes = await readFile(new URL(`../public${manifest.path}`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256);
  return { manifest, bundle: JSON.parse(bytes) };
}
const captureTimes = bundle => [...new Set((bundle.data.sourceSnapshots || [bundle.data.sourceSnapshot]).filter(Boolean).map(receipt => receipt.retrievedAt).filter(Boolean))].join(' | ');
const cell = (csv, key, index = 1) => csv.rows[index][csv.rows[0].indexOf(key)];

for (const id of ['census-mosaic', 'built-kansas', 'air-and-health']) {
  test(`${id}: CSV keeps actual raw captures distinct from public preparation and binds identical selected rows`, async () => {
    const { manifest, bundle } = await snapshot(id);
    const options = { snapshotSha256: manifest.sha256, time: records.recordModel(bundle).last };
    const csv = records.recordsCSV(bundle, options);
    const expectedRows = records.filterRecords(records.recordModel(bundle), options);
    assert.equal(csv.rows.length - 1, expectedRows.length);
    assert.deepEqual(csv.rows.slice(1).map(row => row[csv.rows[0].indexOf('id')]), expectedRows.map(row => row.id));
    assert.equal(cell(csv, 'snapshot_retrieved_at'), captureTimes(bundle));
    assert.equal(cell(csv, 'snapshot_prepared_at'), bundle.built_at);
    assert.equal(cell(csv, 'snapshot_sha256'), manifest.sha256);
    assert.notEqual(captureTimes(bundle), bundle.built_at, 'real receipts contain distinct captures that must not collapse to preparation time');
    assert.ok(!csv.rows[0].includes('raw_source_receipts'), 'large acquisition receipts stay in the downloadable source snapshot');
  });
}

test('missing raw capture is blank rather than inferred from preparation; invalid public hash keeps legacy export columns', () => {
  const bundle = { story: 'test', built_at: '2026-11-28T12:00:00Z', sources: [], data: { records: [{ value: 0 }], columns: [{ key: 'value', type: 'number' }] } };
  const shipping = records.recordsCSV(bundle, { snapshotSha256: 'a'.repeat(64) });
  assert.equal(cell(shipping, 'snapshot_retrieved_at'), '');
  assert.equal(cell(shipping, 'snapshot_prepared_at'), bundle.built_at);
  const legacy = records.recordsCSV(bundle, { snapshotSha256: 'not-a-digest' });
  assert.deepEqual(legacy.rows, [['value', 'source_urls', 'snapshot_retrieved_at', 'snapshot_sha256'], [0, '', '', '']]);
});

test('actual group-summary button exports correctly named public hash, raw capture times and preparation time', async t => {
  const { manifest, bundle } = await snapshot('census-mosaic');
  const model = records.recordModel(bundle), metric = records.metricOf(model), controls = { summaryGroup: model.categoryField };
  const selected = records.filterRecords(model), downloads = [];
  const h = await componentHarness('app/living-welcome/stories/record-lab.jsx', {
    'next/link': { default: 'a' }, '../../labs/then-now/crossing.json': { default: {} }, './record-lab.css': {},
    './record-model.mjs': records, './science-model.mjs': science,
    './story-kit.mjs': { ...kit, downloadCSV: (filename, rows) => downloads.push({ filename, rows }) },
  }, {}, '\nexports.SciencePanel = SciencePanel;');
  t.after(() => h.dispose());
  const tree = h.render(h.exports.SciencePanel, { bundle, snapshotSha256: manifest.sha256, model, records: selected, controls, metric, time: model.last, change() {}, onSelect() {} });
  const button = findNode(tree, node => node.type === 'button' && node.props.children === 'Download summary CSV ↓');
  assert.equal(button.props.disabled, false);
  button.props.onClick();
  assert.equal(downloads.length, 1);
  assert.equal(cell(downloads[0], 'snapshot_sha256'), manifest.sha256);
  assert.equal(cell(downloads[0], 'snapshot_hash_scope'), 'public_bundle');
  assert.equal(cell(downloads[0], 'snapshot_retrieved_at'), captureTimes(bundle));
  assert.equal(cell(downloads[0], 'snapshot_prepared_at'), bundle.built_at);
  assert.ok(!downloads[0].rows[0].includes('source_sha256'), 'a transformed bundle hash must not be labeled as a raw source hash');
  assert.equal(downloads[0].rows.slice(1).reduce((sum, row) => sum + row[4], 0), selected.length);
});
