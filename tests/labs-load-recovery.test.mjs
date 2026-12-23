import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import * as storyReader from '../app/living-welcome/stories/story-bundle.mjs';
import { loadPublicLabSnapshot } from '../app/labs/snapshot-loader.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { componentHarness, settle } from './component-harness.mjs';

const id = 'climate-stripes';
const raw = await readFile('public' + PUBLIC_LAB_SNAPSHOTS[id].path);
const flush = async () => { await settle(); await settle(); };
function outcome(promise) {
  const result = { state: 'pending' };
  promise.then(value => Object.assign(result, { state: 'resolved', value }), error => Object.assign(result, { state: 'rejected', error }));
  return result;
}

test('a stalled public snapshot header reaches a finite failure even when fetch ignores abort', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal, finish;
  const result = outcome(loadPublicLabSnapshot(id, { fetcher: (_url, options) => {
    signal = options.signal;
    return new Promise(resolve => { finish = resolve; });
  } }));
  t.mock.timers.tick(15_000); await flush();
  assert.equal(signal.aborted, true);
  assert.equal(result.state, 'rejected');
  assert.match(result.error.message, /timed out/i);
  finish(new Response(raw)); await flush();
  assert.equal(result.state, 'rejected', 'late headers cannot change the settled failure');
});

test('headers and a stalled chunked body share one budget and cancel the reader', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let headers, cancelled = 0;
  const body = new ReadableStream({ start(controller) { controller.enqueue(raw.subarray(0, 32)); }, cancel() { cancelled++; } });
  const result = outcome(loadPublicLabSnapshot(id, { fetcher: () => new Promise(resolve => { headers = resolve; }) }));
  t.mock.timers.tick(14_999);
  headers(new Response(body)); await flush();
  assert.equal(result.state, 'pending');
  t.mock.timers.tick(1); await flush();
  assert.equal(result.state, 'rejected');
  assert.match(result.error.message, /timed out/i);
  assert.equal(cancelled, 1);
});

test('the same budget includes integrity verification and cannot accept a late digest', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finishDigest;
  const result = outcome(loadPublicLabSnapshot(id, { fetcher: async () => new Response(raw), digest: {
    digest: () => new Promise(resolve => { finishDigest = resolve; }),
  } }));
  await flush();
  assert.equal(typeof finishDigest, 'function');
  t.mock.timers.tick(15_000); await flush();
  assert.equal(result.state, 'rejected');
  finishDigest(await webcrypto.subtle.digest('SHA-256', raw)); await flush();
  assert.equal(result.state, 'rejected');
});

test('unmount cancellation, held IDs, HTTP failure and exact-byte checks remain distinct', async () => {
  const controller = new AbortController(); controller.abort();
  let reads = 0;
  await assert.rejects(loadPublicLabSnapshot(id, { signal: controller.signal, fetcher: () => { reads++; } }), { name: 'AbortError' });
  assert.equal(reads, 0);
  assert.equal((await loadPublicLabSnapshot('iron-horse', { fetcher: () => { reads++; } })).state, 'waiting');
  assert.equal(reads, 0, 'a held ID cannot fetch private data through the public loader');
  assert.equal((await loadPublicLabSnapshot(id, { fetcher: async () => new Response('', { status: 503 }) })).state, 'offline');
  await assert.rejects(loadPublicLabSnapshot(id, { fetcher: async () => new Response(Buffer.concat([raw, Buffer.from(' ')])) }), /size mismatch/);
  const tampered = Buffer.from(raw); tampered[100] ^= 1;
  await assert.rejects(loadPublicLabSnapshot(id, { fetcher: async () => new Response(tampered), digest: webcrypto.subtle }), /integrity mismatch/);
  assert.equal((await loadPublicLabSnapshot(id, { fetcher: async () => new Response(raw), digest: webcrypto.subtle })).state, 'ready');
});

const rail = () => ({ format: 'kfm-story-bundle-v1', story: 'iron-horse', version: 1, observed: { from: 1861, to: 1861 },
  sources: [{ name: 'Synthetic rail', url: 'https://example.org/rail', license: 'Synthetic only', citation: 'Synthetic fixture' }],
  data: { years: [1861], states: ['Kansas'], names: ['Example'], gauges: [56.5], grid: { origin: [-103, 36], unit: .001 },
    lines: [[0, 0, 0, 0, 1, [1000, 2000, 1, 1]]], milesByYear: [{ year: 1861, kansasTotal: 1 }], counts: { segments: 1 }, limits: ['Synthetic only'] } });

async function hook(t, fetcher) {
  const h = await componentHarness('app/living-welcome/stories/useStoryBundle.js', {
    './story-bundle.mjs': storyReader,
    '../../labs/snapshot-loader.mjs': { loadPublicLabSnapshot },
    '../../labs/public-snapshots.mjs': { PUBLIC_LAB_SNAPSHOTS },
  }, { fetch: fetcher, TextEncoder, DOMException }, '\nexport function Pair({ first = true, second = true }) { return [useStoryBundle(first ? "iron-horse" : null), useStoryBundle(second ? "iron-horse" : null)]; }');
  t.after(() => h.dispose());
  return { draw(story = 'iron-horse') { const result = h.render(h.exports.useStoryBundle, story); h.commit(); return result; },
    pair(props) { const result = h.render(h.exports.Pair, props); h.commit(); return result; }, h };
}

test('an unavailable mounted Lab retries in place, leaves loading, and rechecks waiting replies', async t => {
  let reads = 0;
  const view = await hook(t, async () => ++reads === 1 ? new Response('', { status: 503 }) : reads === 2
    ? new Response(JSON.stringify({ rows: [] })) : new Response(JSON.stringify(rail())));
  assert.equal(view.draw().state, 'loading'); await flush();
  let result = view.draw(); assert.equal(result.state, 'offline');
  result.retry(); assert.equal(view.draw().state, 'loading'); await flush();
  result = view.draw(); assert.equal(result.state, 'waiting');
  result.retry(); assert.equal(view.draw().state, 'loading'); await flush();
  result = view.draw(); assert.equal(result.state, 'ready'); assert.deepEqual(JSON.parse(JSON.stringify(result.bundle)), rail());
  assert.equal(reads, 3);
  result.retry(); view.draw(); await flush(); assert.equal(reads, 3, 'Retry cannot refresh an already verified ready bundle');
});

test('a relay timeout settles offline and a late abandoned success cannot poison a retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = [];
  const view = await hook(t, (_url, options) => new Promise(resolve => { pending.push({ resolve, signal: options.signal }); }));
  view.draw(); t.mock.timers.tick(15_000); await flush();
  let result = view.draw(); assert.equal(result.state, 'offline'); assert.equal(pending[0].signal.aborted, true);
  result.retry(); assert.equal(view.draw().state, 'loading');
  pending[1].resolve(new Response(JSON.stringify({ rows: [] }))); await flush();
  assert.equal(view.draw().state, 'waiting');
  pending[0].resolve(new Response(JSON.stringify(rail()))); await flush();
  assert.equal(view.draw().state, 'waiting', 'an aborted old success never enters the shared cache');
});

test('shared consumers keep their request until the last unmount; remount ignores its late reply', async t => {
  const pending = [];
  const fetcher = (_url, options) => new Promise(resolve => { pending.push({ resolve, signal: options.signal }); });
  const a = await hook(t, fetcher);
  a.pair({}); assert.equal(pending.length, 1);
  a.pair({ first: false }); assert.equal(pending[0].signal.aborted, false);
  a.pair({ first: false, second: false });
  assert.equal(pending[0].signal.aborted, true);
  a.pair({ second: false }); assert.equal(pending.length, 2);
  pending[1].resolve(new Response(JSON.stringify({ rows: [] }))); await flush();
  assert.equal(a.pair({ second: false })[0].state, 'waiting');
  pending[0].resolve(new Response(JSON.stringify(rail()))); await flush();
  assert.equal(a.pair({ second: false })[0].state, 'waiting');
});
