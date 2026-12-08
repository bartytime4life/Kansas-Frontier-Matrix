import test from "node:test";
import assert from "node:assert/strict";
import { loadRecordModule, addRecordViewport } from "./gbif-record-test-loader.mjs";
const f = await loadRecordModule("app/fauna-context.ts");
function fakeMap() {
  const layers = [{ id: "background", type: "background" }, { id: "labels", type: "symbol" }], sources = {}, events = new Map();
  return addRecordViewport({ layers, sources, events, getStyle: () => ({ layers: [...layers], sources }), isStyleLoaded: () => true,
    getSource: id => sources[id], addSource: (id, spec) => { sources[id] = spec; }, removeSource: id => { assert.ok(!layers.some(layer => layer.source === id)); delete sources[id]; },
    getLayer: id => layers.find(layer => layer.id === id), removeLayer: id => { layers.splice(layers.findIndex(layer => layer.id === id), 1); },
    addLayer: (spec, before) => { const index = layers.findIndex(layer => layer.id === before); layers.splice(index < 0 ? layers.length : index, 0, spec); },
    moveLayer(id, before) { const layer = this.getLayer(id); this.removeLayer(id); this.addLayer(layer, before); },
    setPaintProperty(id, key, value) { this.getLayer(id).paint[key] = value; }, setLayoutProperty(id, key, value) { const layer = this.getLayer(id); layer.layout = { ...layer.layout, [key]: value }; },
    on(key, fn) { if (!events.has(key)) events.set(key, new Set()); events.get(key).add(fn); }, off(key, fn) { events.get(key)?.delete(fn); }, emit(key, event) { for (const fn of [...events.get(key) ?? []]) fn(event); },
  });
}

test("animal records use the existing fauna-only coarse annual raster and preserve source attribution", () => {
  const map = fakeMap(), id = f.faunaSourceId(2025);
  f.syncFaunaContext(map, 2025, 0);
  const source = map.getSource(id);
  assert.match(source.tiles[0], /kind=fauna&date=2025-01-01/); assert.doesNotMatch(source.tiles[0], /flora|latitude|longitude|taxonKey/);
  assert.equal(source.maxzoom, 6); assert.equal(source.tileSize, 512); assert.deepEqual(source.bounds, [-102.1, 36.9, -94.5, 40.1]); assert.match(source.attribution, /Animalia/);
  assert.equal(map.getLayer(id).paint["raster-opacity"], 0); assert.equal(map.getLayer(id).paint["raster-fade-duration"], 0);
  for (const year of [1994, 2026, 2025.5, NaN, "2025"]) assert.throws(() => f.faunaTileUrl(year));
  assert.equal(f.FAUNA_DEFAULT_YEAR, 2025); assert.equal(f.FAUNA_YEARS.length, 31);
  assert.match(f.faunaKey(2025).note, /not.*animal-count/); assert.match(f.faunaKey(2025).note, /collecting effort/);
});

test("vegetation stays below animal evidence and labels and KDWP boundaries stay readable", () => {
  const map = fakeMap(), id = f.faunaSourceId(2025);
  f.syncFaunaContext(map, 2025);
  map.addLayer({ id: "external-kdwp-wildlife-areas-fill", type: "fill" });
  map.addLayer({ id: "external-kdwp-wildlife-areas-line", type: "line" });
  map.addLayer({ id: "tool-nlcd-land-cover-raster", type: "raster" });
  map.addLayer({ id: "tool-usda-cdl-raster", type: "raster" });
  f.syncFaunaContext(map, 2025);
  const index = value => map.layers.findIndex(layer => layer.id === value);
  for (const cover of ["tool-nlcd-land-cover-raster", "tool-usda-cdl-raster"]) assert.ok(index(cover) < index(id));
  for (const overlay of ["labels", "external-kdwp-wildlife-areas-fill", "external-kdwp-wildlife-areas-line"]) assert.ok(index(overlay) > index(id));
  const order = map.layers.map(layer => layer.id); f.syncFaunaContext(map, 2025); assert.deepEqual(map.layers.map(layer => layer.id), order);
});

test("metadata-only completion and another source cannot claim a ready animal image", t => {
  const map = fakeMap(), states = [], id = f.faunaSourceId(2025), stop = f.watchFaunaContext(map, 2025, 0, () => 0.6, state => states.push(state)); t.after(stop);
  map.settle(id); assert.equal(states.at(-1), "waiting");
  map.emit("sourcedata", { sourceId: "other", tile: { state: "loaded" }, isSourceLoaded: true }); assert.equal(states.at(-1), "waiting");
  const tile = map.request(id); map.request(id); map.success(id, tile, false); assert.equal(states.at(-1), "loading");
  map.settle(id); assert.equal(states.at(-1), "settled");
});

test("disposing a dated owner removes its imagery and listeners but never a replacement year or Flora", () => {
  const map = fakeMap(), states = [], oldId = f.faunaSourceId(2025), stop = f.watchFaunaContext(map, 2025, 0, () => 0.7, state => states.push(state));
  const oldData = [...map.events.get("sourcedata")], oldError = [...map.events.get("error")];
  map.addSource("tool-flora-records-2021-0", { type: "raster" });
  f.syncFaunaContext(map, 2024, 0.5, 1); const replacement = f.faunaSourceId(2024, 1);
  stop(); assert.equal(map.getSource(oldId), undefined); assert.ok(map.getSource(replacement)); assert.ok(map.getSource("tool-flora-records-2021-0"));
  const before = [...states]; for (const fn of oldData) fn({ sourceId: oldId, tile: { state: "loaded" }, isSourceLoaded: true }); for (const fn of oldError) fn({ sourceId: oldId }); assert.deepEqual(states, before);
  for (const listeners of map.events.values()) assert.equal(listeners.size, 0);
  f.syncFaunaContext(map, null); assert.equal(map.getSource(replacement), undefined); assert.ok(map.getSource("tool-flora-records-2021-0"));
});

test("failed imagery remains hidden across late success and style replacement until explicit retry", t => {
  const map = fakeMap(), states = [], id = f.faunaSourceId(2025), stop = f.watchFaunaContext(map, 2025, 0, () => 0.65, state => states.push(state)); t.after(stop);
  map.emit("error", { sourceId: id }); assert.equal(states.at(-1), "failed"); assert.equal(map.getLayer(id).layout.visibility, "none");
  map.emit("sourcedata", { sourceId: id, tile: { state: "loaded" }, isSourceLoaded: true }); assert.equal(states.at(-1), "failed");
  map.removeLayer(id); map.removeSource(id); map.emit("styledata", {}); assert.equal(map.getLayer(id).layout.visibility, "none"); assert.equal(states.at(-1), "failed");
  stop(); const retryStates = [], retry = f.watchFaunaContext(map, 2025, 1, () => 0.65, state => retryStates.push(state)); t.after(retry);
  assert.equal(retryStates.at(-1), "waiting"); assert.equal(map.getLayer(f.faunaSourceId(2025, 1)).layout?.visibility, undefined);
});

test("a partial-success stall expires, hides the source and does not retry in the background", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const map = fakeMap(), states = [], id = f.faunaSourceId(2025), stop = f.watchFaunaContext(map, 2025, 0, () => 0.75, state => states.push(state)); t.after(stop);
  const tile = map.request(id); map.request(id); map.success(id, tile, false);
  t.mock.timers.tick(19_999); assert.equal(states.at(-1), "loading");
  t.mock.timers.tick(1); assert.equal(states.at(-1), "failed"); assert.equal(map.getLayer(id).layout.visibility, "none");
  const count = states.length; t.mock.timers.tick(60_000); assert.equal(states.length, count);
});

test("native context loss makes cleanup harmless and style restoration requires fresh imagery", t => {
  const map = fakeMap(), readStyle = map.getStyle, states = [], id = f.faunaSourceId(2025); let ready = false;
  map.getStyle = () => ready ? readStyle() : undefined; map.isStyleLoaded = () => ready;
  assert.doesNotThrow(() => f.syncFaunaContext(map, null));
  const stop = f.watchFaunaContext(map, 2025, 0, () => 0.7, state => states.push(state)); t.after(stop);
  assert.equal(map.getSource(id), undefined); ready = true; map.emit("styledata", {}); assert.ok(map.getSource(id));
  map.success(id, map.request(id)); assert.equal(states.at(-1), "settled");
  map.removeLayer(id); map.removeSource(id); map.emit("styledata", {}); assert.equal(states.at(-1), "waiting");
  map.settle(id); assert.equal(states.at(-1), "waiting"); ready = false; assert.doesNotThrow(stop);
});

const flora = await loadRecordModule("app/flora-context.ts");
for (const [name, watch, sourceId, reading] of [
  ["Fauna", f.watchFaunaContext, f.faunaSourceId, f.faunaReading],
  ["Flora", flora.watchFloraContext, flora.floraSourceId, flora.floraReading],
]) {
  test(`${name}: outside coverage, year replacement, delayed first request, return and cached completion`, t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const map = fakeMap(), states = [];
    map.viewport([-125, 44, -120, 49]);
    let stop = watch(map, 2025, 0, () => 0.75, state => states.push(state));
    t.after(() => stop());
    assert.equal(states.at(-1), "outside");
    map.settle(sourceId(2025)); t.mock.timers.tick(60_000);
    assert.equal(states.at(-1), "outside");
    assert.notEqual(map.getLayer(sourceId(2025)).layout?.visibility, "none");
    stop(); stop = watch(map, 2018, 0, () => 0.75, state => states.push(state));
    const id = sourceId(2018);
    assert.equal(map.getSource(sourceId(2025)), undefined);
    t.mock.timers.tick(60_000); assert.equal(states.at(-1), "outside");
    map.viewport([-100, 37, -96, 39]); assert.equal(states.at(-1), "waiting");
    t.mock.timers.tick(60_000); assert.equal(states.at(-1), "waiting");
    const tile = map.request(id);
    t.mock.timers.tick(19_999); assert.equal(states.at(-1), "loading");
    map.success(id, tile); assert.equal(states.at(-1), "settled");
    map.viewport([-125, 44, -120, 49]); assert.equal(states.at(-1), "outside");
    t.mock.timers.tick(60_000);
    map.viewport([-100, 37, -96, 39]); assert.equal(states.at(-1), "settled");
    assert.notEqual(map.getLayer(id).layout?.visibility, "none");
    assert.match(reading(2018, "outside"), /outside the Kansas source envelope/);
    assert.doesNotMatch(reading(2018, "outside"), /could not be loaded/);
  });

  test(`${name}: navigation cancels a previous deadline; mobile resize can reenter and request anew`, t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const map = fakeMap(), states = [], id = sourceId(2025);
    const stop = watch(map, 2025, 0, () => 0.5, state => states.push(state)); t.after(stop);
    const old = map.request(id);
    t.mock.timers.tick(19_999);
    map.viewport([-125, 44, -120, 49], "resize");
    map.abort(id, old); t.mock.timers.tick(60_000);
    assert.equal(states.at(-1), "outside");
    map.viewport([-100, 37, -96, 39], "resize");
    assert.equal(states.at(-1), "waiting");
    // Old tile completion and errors after an abort are not current proof.
    map.success(id, old); map.emit("error", { sourceId: id, tile: old });
    assert.equal(states.at(-1), "waiting");
    const fresh = map.request(id); t.mock.timers.tick(19_999);
    assert.equal(states.at(-1), "loading");
    map.success(id, fresh); assert.equal(states.at(-1), "settled");
  });

  test(`${name}: replacing a style invalidates tile proof and old deadlines; real outage still hides imagery`, t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const map = fakeMap(), states = [], id = sourceId(2025);
    const stop = watch(map, 2025, 0, () => 0.75, state => states.push(state)); t.after(stop);
    const old = map.request(id); t.mock.timers.tick(19_999);
    map.removeLayer(id); map.removeSource(id); map.emit("styledata", {});
    assert.equal(states.at(-1), "waiting");
    t.mock.timers.tick(60_000);
    map.success(id, old); map.emit("error", { sourceId: id, tile: old });
    assert.equal(states.at(-1), "waiting");
    const current = map.request(id);
    map.emit("error", { sourceId: id, tile: current });
    assert.equal(states.at(-1), "failed");
    assert.equal(map.getLayer(id).layout.visibility, "none");
    map.success(id, current);
    assert.equal(states.at(-1), "failed");
  });

  test(`${name}: actual in-coverage request times out; unrelated and metadata events cannot fabricate success`, t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const map = fakeMap(), states = [], id = sourceId(2025);
    const stop = watch(map, 2025, 0, () => 0.75, state => states.push(state)); t.after(stop);
    map.settle(id); t.mock.timers.tick(60_000); assert.equal(states.at(-1), "waiting");
    map.request(id); map.emit("error", { sourceId: "external-kdwp-wildlife-areas" });
    t.mock.timers.tick(19_999); assert.equal(states.at(-1), "loading");
    t.mock.timers.tick(1); assert.equal(states.at(-1), "failed");
    assert.equal(map.getLayer(id).layout.visibility, "none");
  });

  test(`${name}: statewide overlap and wrapped longitude do not become false outside status`, t => {
    const map = fakeMap(), states = [], id = sourceId(2025);
    map.viewport([258, 37, 264, 40]);
    const stop = watch(map, 2025, 0, () => 0.75, state => states.push(state)); t.after(stop);
    assert.equal(states.at(-1), "waiting");
    map.success(id, map.request(id)); assert.equal(states.at(-1), "settled");
    map.viewport([170, 37, -170, 40]); assert.equal(states.at(-1), "outside");
    map.viewport([-180, 20, 180, 60]); assert.equal(states.at(-1), "settled");
  });
}
