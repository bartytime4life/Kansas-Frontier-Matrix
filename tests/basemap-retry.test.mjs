import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const load = path => {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports });
  return exports;
};
const { createBasemapTileRetry } = load('app/basemap-retry.ts');
const { createBasemapHealth } = load('app/basemap-health.ts');
const plain = value => JSON.parse(JSON.stringify(value));

function harness(failed) {
  let now = 0, id = 0, paused = false;
  const timers = new Map(), refreshed = [];
  const retry = createBasemapTileRetry({
    failedTiles: () => failed, refresh: tiles => refreshed.push({ at: now, tiles: plain(tiles) }), paused: () => paused,
    schedule: (fn, delay) => { timers.set(++id, { fn, at: now + delay }); return id; }, cancel: key => timers.delete(key),
  });
  return { retry, timers, refreshed, setFailed: next => { failed = next; }, setPaused: value => { paused = value; },
    advance(time) { now = time; for (const [key, timer] of [...timers]) if (timer.at <= time && timers.delete(key)) timer.fn(); } };
}
const a = { z: 9, x: 119, y: 196 }, b = { z: 9, x: 120, y: 196 };

test('only the failed tiles are requested, twice at most, with a growing wait', () => {
  const h = harness([a]);
  h.retry.settled(); h.retry.settled(); assert.equal(h.timers.size, 1);
  h.advance(5_999); assert.equal(h.refreshed.length, 0);
  h.advance(6_000); assert.deepEqual(h.refreshed, [{ at: 6_000, tiles: [a] }]);
  h.retry.settled(); h.advance(17_999); assert.equal(h.refreshed.length, 1);
  h.advance(18_000); assert.equal(h.refreshed.length, 2);
  h.retry.settled(); assert.equal(h.timers.size, 0, 'a lasting outage stops the requests');
});
test('a tile that recovers before the wait ends is not requested again', () => {
  const h = harness([a]);
  h.retry.settled(); h.setFailed([]); h.advance(6_000);
  assert.equal(h.refreshed.length, 0); assert.equal(h.timers.size, 0);
});
test('leaving the view renews the allowance and a new gap is tried beside an exhausted one', () => {
  const h = harness([a]);
  h.retry.settled(); h.advance(6_000); h.retry.settled(); h.advance(18_000);
  h.setFailed([a, b]); h.retry.settled(); h.advance(24_000);
  assert.deepEqual(h.refreshed.at(-1).tiles, [b]);
  h.setFailed([]); h.retry.settled(); h.setFailed([a]); h.retry.settled(); h.advance(30_000);
  assert.deepEqual(h.refreshed.at(-1).tiles, [a]);
});
test('a hidden page waits without spending an attempt, and disposal cancels', () => {
  const h = harness([a]);
  h.setPaused(true); h.retry.settled(); h.advance(6_000); h.advance(12_000); assert.equal(h.refreshed.length, 0);
  h.setPaused(false); h.advance(18_000); assert.equal(h.refreshed.length, 1);
  h.retry.settled(); h.retry.stop(); assert.equal(h.timers.size, 0); h.retry.settled(); assert.equal(h.timers.size, 0);
});
test('health lists only tile failures of the exact source instance', () => {
  const health = createBasemapHealth(), current = {}, old = {};
  const spec = { type: 'raster-dem', tiles: ['https://example.invalid/{z}/{x}/{y}.png'], tileSize: 256 };
  const fail = (sourceInstance, tile) => health.error({ sourceId: 'relief', sourceInstance, sourceSpec: spec, event: { source: spec, ...(tile ? { coord: { canonical: tile } } : {}) } });
  fail(current, a); fail(old, b); fail(current, null);
  assert.deepEqual(plain(health.failedTiles('relief', current)), [a]);
  assert.deepEqual(plain(health.failedTiles('other', current)), []);
});
