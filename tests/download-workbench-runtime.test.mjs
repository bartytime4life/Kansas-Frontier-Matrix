import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { componentHarness, settle } from './component-harness.mjs';
const compile = async path => ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const modelUrl = url(await compile('app/public-map-catalog.ts'));
const activity = await import(url(await compile('app/download-activity.ts')));
const bounded = url(await compile('app/bounded-json.ts'));
const client = await import(url((await compile('app/public-map-client.ts')).replace('"./public-map-catalog"', JSON.stringify(modelUrl)).replace('"./bounded-json"', JSON.stringify(bounded))));
const seed = JSON.parse(await readFile('tests/fixtures/public-map-catalog.json', 'utf8'));
const asset = seed.records.flatMap(r => r.assets).find(a => a.id === 'kgs-m118-pdf');
const job = patch => ({ id: '1'.repeat(32), assetId: asset.id, title: 'Geology map', state: 'downloading', bytes: 20, expectedBytes: 100, maxBytes: 500,
  sha256: null, destination: '/data/candidate', reason: null, mapReady: false, createdAt: '2026-10-08T12:00:00Z', updatedAt: '2026-10-08T12:00:01Z', ...patch });
const status = patch => ({ schema: 'kfm-public-map-download-control/v1', sessionToken: 'p'.repeat(43), jobs: [], active: null, limitBytes: 500_000_000_000, refresh: { state: 'idle' }, ...patch });

test('activity keeps provider identity and native progress; caps never become percentage totals', () => {
  const maps = status({ active: '1'.repeat(32), jobs: [job({ expectedBytes: null, bytes: 300, maxBytes: 500 })] });
  const ee = { active: null, jobs: [{ id: '1'.repeat(32), state: 'cancelled', createdAt: '2026-10-08T13:00:00Z', bytes: 100,
    selection: { dataset: 'ee-cdl', year: 2023, maxBytes: 1e9 }, completed: 2, total: 10 }] };
  const rows = activity.normalizeDownloadActivity(ee, maps);
  assert.equal(rows[0].kind, 'public-map'); assert.notEqual(rows[0].key, rows[1].key);
  assert.deepEqual(rows[0].progress, { unit: 'unknown', value: null, total: null });
  assert.deepEqual(rows[1].progress, { unit: 'files', value: 2, total: 10 });
  assert.equal(rows[1].bytes, 100, 'stopped captured bytes remain visible');
});

test('terminal observation ignores history and refreshes once for newly finished or between-poll jobs', () => {
  let observed = activity.observeDownloadTransitions(null, [job({ state: 'downloaded' })]);
  assert.equal(observed.terminal.length, 0);
  observed = activity.observeDownloadTransitions(observed.next, [job({ state: 'downloaded' }), job({ id: '2'.repeat(32), state: 'downloading' })]);
  assert.equal(observed.terminal.length, 0);
  observed = activity.observeDownloadTransitions(observed.next, [job({ state: 'downloaded' }), job({ id: '2'.repeat(32), state: 'cancelled' })]);
  assert.equal(observed.terminal.length, 1);
  observed = activity.observeDownloadTransitions(observed.next, [job({ id: '2'.repeat(32), state: 'interrupted' }), job({ id: '3'.repeat(32), state: 'failed' })]);
  assert.deepEqual(observed.terminal.map(j => j.id), ['3'.repeat(32)]);
});

test('default browser polling preserves the native Window timer receiver across repeat, hide, resume and disposal', async () => {
  const timers = new Map(), listeners = new Map(); let nextTimer = 0, rounds = 0, cleared = 0;
  const nativeWindow = {
    setTimeout(callback, delay) {
      assert.equal(this, nativeWindow, 'native setTimeout requires its Window receiver');
      timers.set(++nextTimer, { callback, delay }); return nextTimer;
    },
    clearTimeout(id) {
      assert.equal(this, nativeWindow, 'native clearTimeout requires its Window receiver');
      cleared++; timers.delete(id);
    },
  };
  const document = { visibilityState: 'visible', addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) };
  const h = await componentHarness('app/download-polling.ts', {}, {
    window: nativeWindow, document, setTimeout: nativeWindow.setTimeout, clearTimeout: nativeWindow.clearTimeout,
  });
  const control = h.exports.startDownloadPolling(async () => ++rounds < 2); // Exercise the production default environment.
  await settle(); assert.equal(rounds, 1); assert.equal(timers.size, 1);
  let [id, task] = [...timers][0]; assert.equal(task.delay, 2500); timers.delete(id); task.callback(); await settle();
  assert.equal(rounds, 2); assert.equal(timers.size, 1); assert.equal([...timers][0][1].delay, 15000);
  document.visibilityState = 'hidden'; listeners.get('visibilitychange')(); assert.equal(timers.size, 0);
  document.visibilityState = 'visible'; listeners.get('visibilitychange')(); await settle(); assert.equal(rounds, 3); assert.equal(timers.size, 1);
  control.refresh(); await settle(); assert.equal(rounds, 4); assert.equal(timers.size, 1);
  control.dispose(); assert.equal(timers.size, 0); assert.equal(listeners.size, 0); assert.ok(cleared >= 3); h.dispose();
});

test('a queued count is valid only alongside a running job', () => {
  assert.ok(client.parsePublicMapStatus(status({ active: '1'.repeat(32), queued: 3, jobs: [job()] })));
  assert.ok(client.parsePublicMapStatus(status()), 'operators without a queue omit the count');
  for (const queued of [2, -1, 1.5, 301]) assert.equal(client.parsePublicMapStatus(status({ queued, ...(queued === 2 ? {} : { active: '1'.repeat(32), jobs: [job()] }) })), null);
});

test('public jobs from publisher sources are labelled with their collection', () => {
  const rows = activity.normalizeDownloadActivity(null, status({ jobs: [job(), job({ id: '2'.repeat(32), assetId: 'publisher-noaa-storm-events-2024-details', state: 'downloaded', bytes: 100, expectedBytes: null, sha256: 'b'.repeat(64) })] }));
  assert.deepEqual(rows.map(row => row.label).sort(), ['Maps & geology', 'Satellite, climate & storms']);
});
