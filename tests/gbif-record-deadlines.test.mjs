import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const exports = {};
new Function('exports', ts.transpileModule(await readFile('app/gbif-record-raster.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText)(exports);
const { watchGbifRecordRaster } = exports;
const west = [-101, 37, -99, 39], east = [-95.5, 37, -94.6, 39];
function harness(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let bounds = west, source = {}, settled = true, hidden = false;
  const listeners = new Map(), states = [];
  const id = 'test-record-source';
  const emit = (name, e = {}) => { for (const fn of [...listeners.get(name) ?? []]) fn(e); };
  const map = {
    getSource: () => source, getLayer: () => source, getStyle: () => ({}), isStyleLoaded: () => true,
    isSourceLoaded: () => settled,
    getBounds: () => ({ getWest: () => bounds[0], getSouth: () => bounds[1], getEast: () => bounds[2], getNorth: () => bounds[3] }),
    setLayoutProperty: (_id, _key, value) => { hidden = value === 'none'; },
    on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    off(name, fn) { listeners.get(name)?.delete(fn); }
  };
  const stop = watchGbifRecordRaster(map, id, () => {}, () => {}, state => states.push(state));
  t.after(stop);
  return { state: () => states.at(-1), hidden: () => hidden, stop,
    move(next) { bounds = next; emit('move'); },
    request(x = 14) { const tile = { state: 'loading', tileID: { canonical: { z: 6, x, y: 24 } } }; settled = false; emit('sourcedataloading', { sourceId: id, tile }); return tile; },
    complete(tile, all = true) { settled = all; tile.state = 'loaded'; emit('sourcedata', { sourceId: id, tile }); },
    error(tile) { emit('error', { sourceId: id, tile }); },
    replace() { source = {}; settled = true; emit('styledata'); },
    tick(ms) { t.mock.timers.tick(ms); }
  };
}
test('in-coverage pan does not let an irrelevant pending tile expire the new viewport', t => {
  const h = harness(t); const old = h.request(); h.tick(19_999);
  h.move(east); assert.equal(h.state(), 'waiting');
  h.tick(60_000); assert.equal(h.state(), 'waiting');
  h.error(old); assert.equal(h.state(), 'waiting'); assert.equal(h.hidden(), false);
  const fresh = h.request(15); h.tick(19_999); assert.equal(h.state(), 'loading');
  h.complete(fresh); assert.equal(h.state(), 'settled');
});
test('late new request receives its own deadline after earlier request completes', t => {
  const h = harness(t); const first = h.request(); h.tick(19_000);
  h.request(); h.complete(first, false); h.tick(1_000);
  assert.equal(h.state(), 'loading'); h.tick(18_999); assert.equal(h.state(), 'loading');
  h.tick(1); assert.equal(h.state(), 'failed'); assert.equal(h.hidden(), true);
});
test('new requests cannot extend the deadline of a genuinely stalled applicable tile', t => {
  const h = harness(t); h.request(); h.tick(19_999); h.request(); h.tick(1);
  assert.equal(h.state(), 'failed'); assert.equal(h.hidden(), true);
});
test('leaving coverage and returning gives retained pending tile a fresh applicable interval', t => {
  const h = harness(t); h.request(); h.tick(19_999); h.move([-125, 44, -120, 49]);
  h.tick(60_000); assert.equal(h.state(), 'outside'); h.move(west); h.tick(19_999);
  assert.equal(h.state(), 'loading'); h.tick(1); assert.equal(h.state(), 'failed');
});
test('style replacement clears deadlines; old tile error and completion do not settle new source', t => {
  const h = harness(t); const old = h.request(); h.tick(19_999); h.replace();
  h.error(old); h.complete(old); h.tick(60_000); assert.equal(h.state(), 'waiting');
  h.complete(h.request()); assert.equal(h.state(), 'settled');
});
test('applicable tile error remains a real failure and late success cannot clear it', t => {
  const h = harness(t); const tile = h.request(); h.error(tile);
  assert.equal(h.state(), 'failed'); assert.equal(h.hidden(), true);
  h.complete(tile); assert.equal(h.state(), 'failed');
});
test('late error from a tile no longer applicable cannot hide the selected year', t => {
  const h = harness(t); const old = h.request(); h.move(east); h.error(old);
  assert.equal(h.state(), 'waiting'); assert.equal(h.hidden(), false);
  h.complete(h.request(15)); assert.equal(h.state(), 'settled');
});
test('exact envelope contact is outside; positive overlap starts only an applicable tile deadline', t => {
  const h = harness(t); h.move([-103, 37, -102.1, 39]);
  assert.equal(h.state(), 'outside'); h.tick(60_000); assert.equal(h.hidden(), false);
  h.move([-103, 37, -102.09, 39]); assert.equal(h.state(), 'waiting');
  h.request(14); h.tick(60_000); assert.equal(h.state(), 'waiting');
  h.complete(h.request(13));
  assert.equal(h.state(), 'settled'); assert.equal(h.hidden(), false);
});
