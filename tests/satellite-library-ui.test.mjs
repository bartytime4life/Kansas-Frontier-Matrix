import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { componentHarness, findNode, settle } from "./component-harness.mjs";

async function compile(file, imports = {}) {
  const javascript = ts.transpileModule(await readFile(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const compiled = { exports: {} };
  new Function("require", "module", "exports", javascript)(name => { if (!(name in imports)) throw new Error(`Unexpected import ${name}`); return imports[name]; }, compiled, compiled.exports);
  return compiled.exports;
}
const catalog = JSON.parse(await readFile(new URL("../app/satellite-library-catalog.json", import.meta.url), "utf8"));
const model = await compile("../app/satellite-library.ts", { "./satellite-library-catalog.json": { default: catalog } });
const selection = await compile("../app/satellites/satellite-selection.ts", { "../satellite-library": model });
const image = await compile("../app/satellites/satellite-image-state.ts");
const bounded = await compile("../app/bounded-json.ts");
const TRUE = "VIIRS_NOAA20_CorrectedReflectance_TrueColor", OTHER = "VIIRS_NOAA21_CorrectedReflectance_TrueColor";
const DATES = ["2024-03-01T00:00:00.000Z", "2024-03-02T00:00:00.000Z", "2024-03-03T00:00:00.000Z"];
const CHECKED = "2026-12-07T18:00:00.000Z";
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const text = node => typeof node === "string" || typeof node === "number" ? String(node) : node && typeof node === "object" ? [node.props?.children].flat(Infinity).map(text).join("") : "";
const selectNode = (tree, id) => findNode(tree, node => node.type === "select" && node.props.id === id);
const button = (tree, label) => findNode(tree, node => node.type === "button" && text(node) === label);
const available = (layerId, times = DATES, checkedAt = CHECKED) => ({ layerId, times, latestTime: times.at(-1), checkedAt, note: "Provider coverage may be incomplete.", evidenceRole: "EXTERNAL_CONTEXT_ONLY" });

function fakeClock() {
  let now = 0, sequence = 0;
  const timers = new Map();
  return { timers,
    setTimeout(fn, delay) { const id = ++sequence; timers.set(id, { fn, at: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, value]) => value.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; timers.delete(next[0]); next[1].fn();
      }
      now = target;
    },
  };
}

async function setup(t, { url = "https://kfm.test/satellites", delayedRuntime = false } = {}) {
  const clock = fakeClock(), maps = [], requests = [], runtimes = [], listeners = new Map(), observers = [];
  const location = new URL(url);
  const window = { location, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    history: { state: null, replaceState(_state, _unused, value) { window.location = new URL(value, window.location); } },
    addEventListener(name, fn) { listeners.set(name, fn); }, removeEventListener(name) { listeners.delete(name); }, matchMedia() { return { matches: true }; },
  };
  class StubMap {
    constructor(options) {
      this.options = options; this.events = new Map(); this.sources = new Map(Object.entries(options.style.sources)); this.layers = new Map(options.style.layers.map(layer => [layer.id, layer])); this.removed = false; this.removedSources = []; maps.push(this);
    }
    check() { assert.equal(this.removed, false, "no MapLibre mutation after removal"); }
    on(name, fn) { this.check(); const handlers = this.events.get(name) ?? new Set(); handlers.add(fn); this.events.set(name, handlers); }
    off(name, fn) { this.check(); this.events.get(name)?.delete(fn); }
    emit(name, value = {}) { for (const fn of [...this.events.get(name) ?? []]) fn(value); }
    addControl() { this.check(); }
    addSource(id, value) { this.check(); if (this.throwOnAddSource) throw new Error("Source could not be added"); this.sources.set(id, value); }
    getSource(id) { this.check(); return this.sources.get(id); }
    removeSource(id) { this.check(); this.sources.delete(id); this.removedSources.push(id); }
    addLayer(value) { this.check(); this.layers.set(value.id, value); }
    getLayer(id) { this.check(); return this.layers.get(id); }
    removeLayer(id) { this.check(); this.layers.delete(id); }
    setPaintProperty(id, name, value) { this.check(); this.layers.get(id).paint[name] = value; }
    fitBounds() { this.check(); }
    resize() { this.check(); }
    remove() { this.check(); this.removed = true; this.events.clear(); }
    raster() { return [...this.sources.keys()].find(id => id.startsWith("satellite-library-image-")); }
  }
  const runtime = { Map: StubMap, NavigationControl: class {}, ScaleControl: class {}, setWorkerUrl() {}, setWorkerCount() {} };
  const h = await componentHarness("app/satellites/satellite-library.tsx", {
    "next/link": { default: "a" }, "../maplibre-seam": { loadMapLibre: () => { const pending = deferred(); runtimes.push(pending); if (!delayedRuntime) pending.resolve(runtime); return pending.promise; } },
    "../kansas-orientation": { ORIENTATION_SOURCE_ID: "orientation-kansas", orientationSource: () => ({ type: "geojson", data: { type: "FeatureCollection", features: [] } }) },
    "../bounded-json": bounded, "../satellite-library": model, "./satellite-selection": selection, "./satellite-image-state": image,
    "./satellite-library.module.css": { default: new Proxy({}, { get: (_, key) => String(key) }) },
  }, { window, URLSearchParams, queueMicrotask,
    fetch(url, options) { const pending = deferred(); requests.push({ ...pending, url, signal: options.signal }); return pending.promise; },
    ResizeObserver: class { constructor(fn) { this.callback = fn; this.disconnected = false; observers.push(this); } observe() {} disconnect() { this.disconnected = true; } },
  });
  let disposed = false;
  const dispose = () => { if (!disposed) { disposed = true; h.dispose(); } };
  t.after(dispose);
  function draw() {
    const tree = h.render(h.exports.default);
    const container = findNode(tree, node => node.type === "div" && node.props.ref);
    if (container) container.props.ref.current ??= { clientWidth: 900, clientHeight: 500 };
    h.commit(); return tree;
  }
  async function flush() { let tree; for (let i = 0; i < 4; i++) { tree = draw(); await settle(); } return tree; }
  async function respond(index, body) { requests[index].resolve(new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } })); return flush(); }
  await flush();
  return { h, maps, requests, runtimes, runtime, clock, observers, window, draw, flush, respond, dispose,
    async ready(body = available(TRUE)) { maps[0].emit("load"); await flush(); return respond(0, body); },
  };
}

test("actual layer/date handlers retain an advertised historical date and explain an unavailable destination date", async t => {
  const ui = await setup(t); let tree = await ui.ready();
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[0] } }); tree = await ui.flush();
  const oldSource = ui.maps[0].raster();
  selectNode(tree, "satellite-layer").props.onChange({ target: { value: OTHER } });
  assert.equal(ui.maps[0].raster(), undefined, "selection clears the previous raster immediately");
  tree = await ui.flush(); assert.equal(ui.maps[0].raster(), undefined, "destination waits for its own provider date list");
  tree = await ui.respond(1, available(OTHER));
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
  assert.equal(ui.window.location.searchParams.get("time"), DATES[0]);
  assert.notEqual(ui.maps[0].raster(), oldSource);
  selectNode(tree, "satellite-layer").props.onChange({ target: { value: TRUE } }); await ui.flush();
  tree = await ui.respond(2, available(TRUE, DATES.slice(1)));
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[2]);
  assert.match(text(tree), /previous layer’s date is not advertised/); assert.doesNotMatch(text(tree), /shared URL date/);
});

test("refresh clears imagery, retains the disabled selected date while pending and displays the provider check time", async t => {
  const ui = await setup(t); let tree = await ui.ready();
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[0] } }); tree = await ui.flush();
  button(tree, "Refresh dates").props.onClick(); assert.equal(ui.maps[0].raster(), undefined);
  tree = await ui.flush();
  assert.equal(button(tree, "Checking dates…").props.disabled, true);
  assert.equal(button(tree, "Checking dates…").props["aria-busy"], true);
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]); assert.equal(selectNode(tree, "satellite-date").props.disabled, true);
  assert.match(ui.requests[1].url, /refresh=1/); assert.match(text(tree), /Provider catalog checked 2026-12-07 18:00:00 UTC/);
  tree = await ui.respond(1, available(TRUE, DATES, CHECKED));
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]); assert.equal(button(tree, "Refresh dates").props.disabled, false);
  assert.match(text(tree), /18:00:00 UTC/, "a throttled response retains the actual check time");
  button(tree, "Refresh dates").props.onClick(); await ui.flush();
  tree = await ui.respond(2, available(TRUE, DATES.slice(1), "2026-12-07T18:02:00.000Z"));
  assert.match(text(tree), /selected date is no longer advertised after this catalog check/);
  assert.match(text(tree), /Provider catalog checked 2026-12-07 18:02:00 UTC/);
});

test("unknown shared layers cannot transfer their time to the default product", async t => {
  const ui = await setup(t, { url: `https://kfm.test/satellites?layer=unknown&time=${encodeURIComponent(DATES[0])}` });
  const tree = await ui.ready();
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[2]);
  assert.equal(selectNode(tree, "satellite-layer").props.value, TRUE);
});

test("superseded availability reads abort and cannot render their stale layer or change the URL", async t => {
  const ui = await setup(t); ui.maps[0].emit("load"); let tree = await ui.flush();
  selectNode(tree, "satellite-layer").props.onChange({ target: { value: OTHER } }); tree = await ui.flush();
  assert.equal(ui.requests[0].signal.aborted, true);
  await ui.respond(0, available(TRUE));
  assert.equal(ui.maps[0].raster(), undefined); assert.equal(ui.window.location.searchParams.get("layer"), OTHER);
  tree = await ui.respond(1, available(OTHER));
  assert.equal(selectNode(tree, "satellite-layer").props.value, OTHER);
  ui.dispose(); assert.equal(ui.requests[1].signal.aborted, true); assert.equal(ui.clock.timers.size, 0);
});

test("unique raster identities reject obsolete and generic endpoint errors while partial coverage remains sticky", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0], oldSource = map.raster();
  const oldData = [...map.events.get("sourcedata")], oldErrors = [...map.events.get("error")];
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[0] } }); tree = await ui.flush();
  const currentSource = map.raster(); assert.notEqual(currentSource, oldSource);
  for (const fn of oldData) fn({ sourceId: oldSource, tile: { state: "loaded" } });
  for (const fn of oldErrors) fn({ sourceId: oldSource, error: { message: "Old tile failed" } });
  map.emit("error", { sourceId: oldSource, error: { message: "/api/satellite-library/tile failed" } });
  map.emit("error", { error: { message: "/api/satellite-library/tile failed" } });
  tree = await ui.flush(); assert.match(text(tree), /Loading the selected period/); assert.doesNotMatch(text(tree), /Coverage incomplete or unavailable/);
  map.emit("sourcedata", { sourceId: currentSource, tile: { state: "loaded" } }); tree = await ui.flush();
  assert.match(text(tree), /Source image loaded/); assert.equal(ui.clock.timers.size, 0, "a genuine successful tile cancels the image deadline");
  map.emit("error", { sourceId: currentSource, error: { message: "Current tile failed" } });
  map.emit("sourcedata", { sourceId: currentSource, tile: { state: "loaded" } }); tree = await ui.flush();
  assert.match(text(tree), /Coverage incomplete or unavailable/);
});

test("stalled imagery ends at a deadline, releases requests/listeners, and retries the same date with a new source", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0], original = map.raster();
  ui.clock.advance(30000); tree = await ui.flush();
  assert.match(text(tree), /Coverage incomplete or unavailable/); assert.equal(map.raster(), undefined);
  assert.ok(map.removedSources.includes(original)); assert.equal(map.events.get("sourcedata").size, 0);
  button(tree, "Retry imagery").props.onClick(); tree = await ui.flush();
  assert.notEqual(map.raster(), original); assert.equal(selectNode(tree, "satellite-date").props.value, DATES[2]);
  assert.equal(ui.requests.length, 1, "an imagery retry keeps the verified catalog selection");
  ui.dispose(); assert.equal(ui.clock.timers.size, 0); assert.ok(ui.observers.every(observer => observer.disconnected));
});

test("a queued raster-construction failure cannot overwrite a new selection before its effect commits", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
  map.throwOnAddSource = true;
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[0] } });
  tree = ui.draw(); // The effect queues an error after addSource throws.
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[1] } });
  map.throwOnAddSource = false;
  tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[1]);
  assert.match(text(tree), /Loading the selected period/); assert.doesNotMatch(text(tree), /Coverage incomplete or unavailable/);
  map.emit("sourcedata", { sourceId: map.raster(), tile: { state: "loaded" } }); tree = await ui.flush();
  assert.match(text(tree), /Source image loaded/);
});

test("map initialization deadline allows restart without losing layer, selected date or opacity", async t => {
  const ui = await setup(t); let tree = await ui.respond(0, available(TRUE));
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[0] } });
  findNode(tree, node => node.type === "input" && node.props.id === "satellite-opacity").props.onChange({ target: { value: "55" } });
  tree = await ui.flush(); ui.clock.advance(20000); tree = await ui.flush();
  assert.match(text(tree), /map took too long to start/); assert.equal(ui.maps[0].removed, true);
  assert.equal(findNode(tree, node => node.props?.role === "status" && node.props?.className === "mapStatus").props["data-state"], "warning");
  button(tree, "Restart map").props.onClick(); await ui.flush();
  assert.equal(ui.maps.length, 2); ui.maps[1].emit("load"); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]); assert.equal(selectNode(tree, "satellite-layer").props.value, TRUE);
  assert.equal(findNode(tree, node => node.type === "input" && node.props.id === "satellite-opacity").props.value, 55);
  assert.equal(ui.maps[1].layers.get(`${ui.maps[1].raster()}-raster`).paint["raster-opacity"], 0.55);
  assert.equal(ui.requests.length, 1);
});

test("dispose and timeout during pending renderer acquisition ignore late runtime resolution", async t => {
  const disposed = await setup(t, { delayedRuntime: true });
  disposed.dispose(); disposed.runtimes[0].resolve(disposed.runtime); await settle();
  assert.equal(disposed.maps.length, 0); assert.equal(disposed.clock.timers.size, 0); assert.equal(disposed.requests[0].signal.aborted, true);
  const timed = await setup(t, { delayedRuntime: true }); await timed.respond(0, available(TRUE));
  timed.clock.advance(20000); const tree = await timed.flush(); assert.ok(button(tree, "Restart map"));
  timed.runtimes[0].resolve(timed.runtime); await settle(); assert.equal(timed.maps.length, 0);
});

test("catalog deadline rejects a late response and offers explicit retry", async t => {
  const ui = await setup(t); ui.maps[0].emit("load"); await ui.flush();
  ui.clock.advance(20000); let tree = await ui.flush();
  assert.equal(ui.requests[0].signal.aborted, true); assert.match(text(tree), /provider date check timed out/);
  await ui.respond(0, available(TRUE)); assert.equal(ui.maps[0].raster(), undefined);
  button(tree, "Check dates again").props.onClick(); tree = await ui.flush();
  assert.equal(ui.requests.length, 2); tree = await ui.respond(1, available(TRUE));
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[2]);
});
