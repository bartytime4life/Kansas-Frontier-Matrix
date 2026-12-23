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
const view = await compile("../app/satellites/satellite-view.ts", { "../satellite-library": model });
const playback = await compile("../app/satellites/satellite-playback.ts", { "../satellite-library": model });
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

async function setup(t, { url = "https://kfm.test/satellites", delayedRuntime = false, clipboard } = {}) {
  const clock = fakeClock(), maps = [], requests = [], runtimes = [], listeners = new Map(), observers = [];
  const location = new URL(url);
  const documentEvents = new Map();
  const document = { visibilityState: "visible", addEventListener(name, fn) { documentEvents.set(name, fn); }, removeEventListener(name) { documentEvents.delete(name); } };
  const window = { location, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    history: { state: null, replaceState(_state, _unused, value) { window.location = new URL(value, window.location); } },
    addEventListener(name, fn) { listeners.set(name, fn); }, removeEventListener(name) { listeners.delete(name); }, matchMedia() { return { matches: true }; },
  };
  class StubMap {
    constructor(options) {
      this.options = options; this.events = new Map(); this.sources = new Map(Object.entries(options.style.sources)); this.layers = new Map(options.style.layers.map(layer => [layer.id, layer])); this.removed = false; this.removedSources = []; this.addedSources = [];
      this.camera = { lng: options.center[0], lat: options.center[1], zoom: options.zoom, bearing: options.bearing ?? 0, pitch: options.pitch ?? 0 }; maps.push(this);
    }
    check() { assert.equal(this.removed, false, "no MapLibre mutation after removal"); }
    on(name, fn) { this.check(); const handlers = this.events.get(name) ?? new Set(); handlers.add(fn); this.events.set(name, handlers); }
    off(name, fn) { this.check(); this.events.get(name)?.delete(fn); }
    emit(name, value = {}) { for (const fn of [...this.events.get(name) ?? []]) fn(value); }
    addControl() { this.check(); }
    addSource(id, value) { this.check(); if (this.throwOnAddSource) throw new Error("Source could not be added"); this.sources.set(id, value); this.addedSources.push(id); }
    getSource(id) { this.check(); return this.sources.get(id); }
    removeSource(id) { this.check(); this.sources.delete(id); this.removedSources.push(id); }
    addLayer(value) { this.check(); this.layers.set(value.id, value); }
    getLayer(id) { this.check(); return this.layers.get(id); }
    removeLayer(id) { this.check(); this.layers.delete(id); }
    setPaintProperty(id, name, value) { this.check(); this.layers.get(id).paint[name] = value; }
    getCenter() { this.check(); return { lng: this.camera.lng, lat: this.camera.lat }; }
    getZoom() { this.check(); return this.camera.zoom; }
    getBearing() { this.check(); return this.camera.bearing; }
    getPitch() { this.check(); return this.camera.pitch; }
    jumpTo(options) { this.check(); if (options.center) { this.camera.lng = options.center[0]; this.camera.lat = options.center[1]; } for (const key of ["zoom", "bearing", "pitch"]) if (options[key] !== undefined) this.camera[key] = options[key]; this.emit("moveend"); }
    fitBounds() { this.check(); this.jumpTo({ center: [-98.3, 38.5], zoom: 5.6, bearing: 0, pitch: 0 }); }
    resize() { this.check(); }
    remove() { this.check(); this.removed = true; this.events.clear(); }
    raster() { return [...this.sources.keys()].find(id => id.startsWith("satellite-library-image-")); }
  }
  const runtime = { Map: StubMap, NavigationControl: class {}, ScaleControl: class {}, setWorkerUrl() {}, setWorkerCount() {} };
  const h = await componentHarness("app/satellites/satellite-library.tsx", {
    "next/link": { default: "a" }, "../maplibre-seam": { loadMapLibre: () => { const pending = deferred(); runtimes.push(pending); if (!delayedRuntime) pending.resolve(runtime); return pending.promise; } },
    "../kansas-orientation": { ORIENTATION_SOURCE_ID: "orientation-kansas", orientationSource: () => ({ type: "geojson", data: { type: "FeatureCollection", features: [] } }) },
    "../bounded-json": bounded, "../satellite-library": model, "./satellite-selection": selection, "./satellite-image-state": image, "./satellite-view": view, "./satellite-playback": playback,
    "./satellite-library.module.css": { default: new Proxy({}, { get: (_, key) => String(key) }) },
  }, { window, document, URLSearchParams, queueMicrotask, navigator: { clipboard },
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
  return { h, maps, requests, runtimes, runtime, clock, observers, window, documentEvents, draw, flush, respond, dispose,
    async visibility(state) { document.visibilityState = state; documentEvents.get("visibilitychange")?.(); return flush(); },
    async popstate(url) { window.location = new URL(url, window.location); listeners.get("popstate")(); return flush(); },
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

test("initial and popstate view restore camera and opacity without re-reading the same verified selection", async t => {
  const params = new URLSearchParams({ layer: TRUE, time: DATES[0], view: "-99.123456,38.25,7.5,20,30", opacity: "55" });
  const ui = await setup(t, { url: `https://kfm.test/satellites?${params}` }); let tree = await ui.ready(); const map = ui.maps[0];
  assert.equal(map.options.bounds, undefined, "a supplied camera overrides the initial Kansas-fit bounds");
  assert.deepEqual(Array.from(map.options.center), [-99.123456, 38.25]); assert.equal(map.options.zoom, 7.5); assert.equal(map.options.bearing, 20); assert.equal(map.options.pitch, 30);
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
  assert.equal(findNode(tree, node => node.props?.id === "satellite-opacity").props.value, 55);
  const sourceId = map.raster();
  params.set("view", "-96.75,39.1,8.25,-15,40"); params.set("opacity", "70");
  tree = await ui.popstate(`/satellites?${params}`);
  assert.deepEqual(map.camera, { lng: -96.75, lat: 39.1, zoom: 8.25, bearing: -15, pitch: 40 });
  assert.equal(ui.requests.length, 1); assert.equal(map.raster(), sourceId);
  assert.equal(findNode(tree, node => node.props?.id === "satellite-opacity").props.value, 70);
  assert.equal(map.layers.get(`${sourceId}-raster`).paint["raster-opacity"], 0.7);
  params.set("time", DATES[1]); tree = await ui.popstate(`/satellites?${params}`);
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[1]); assert.equal(ui.requests.length, 1, "an already advertised date needs no duplicate catalog read");
});

test("view-only history while availability is pending preserves the single provider request and newer camera", async t => {
  const params = new URLSearchParams({ layer: TRUE, time: DATES[0], view: "-99,38,7,0,0", opacity: "50" });
  const ui = await setup(t, { url: `https://kfm.test/satellites?${params}` });
  params.set("view", "-96,39,9,10,20"); params.set("opacity", "65"); await ui.popstate(`/satellites?${params}`);
  assert.equal(ui.requests.length, 1); assert.equal(ui.requests[0].signal.aborted, false);
  const tree = await ui.ready();
  assert.equal(ui.window.location.searchParams.get("view"), "-96,39,9,10,20"); assert.equal(ui.window.location.searchParams.get("opacity"), "65");
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
});

test("moveend during a destination date check persists the current selection and cannot be overwritten by its response", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
  selectNode(tree, "satellite-layer").props.onChange({ target: { value: OTHER } }); tree = await ui.flush();
  map.jumpTo({ center: [-97.45, 38.9], zoom: 8.5, bearing: 12, pitch: 25 });
  findNode(tree, node => node.props?.id === "satellite-opacity").props.onChange({ target: { value: "65" } }); await ui.flush();
  assert.equal(ui.window.location.searchParams.get("layer"), OTHER); assert.equal(ui.window.location.searchParams.has("time"), false);
  await ui.respond(1, available(OTHER));
  assert.equal(ui.window.location.searchParams.get("layer"), OTHER); assert.equal(ui.window.location.searchParams.get("time"), DATES[2]);
  assert.equal(ui.window.location.searchParams.get("view"), "-97.45,38.9,8.5,12,25"); assert.equal(ui.window.location.searchParams.get("opacity"), "65");
  assert.equal(ui.requests.length, 2);
});

test("camera, opacity and user-click copying share only the verified view without provider or raster reloads", async t => {
  const copied = [];
  const ui = await setup(t, { url: "https://kfm.test/satellites?unrelated=private#fragment", clipboard: { writeText: async value => { copied.push(value); } } });
  let tree = await ui.ready(); const map = ui.maps[0], sourceId = map.raster(); assert.equal(copied.length, 0);
  map.jumpTo({ center: [-99.1234567, 38.7654321], zoom: 7.123456, bearing: 22.123, pitch: 33.456 }); tree = await ui.flush();
  findNode(tree, node => node.props?.id === "satellite-opacity").props.onChange({ target: { value: "60" } }); tree = await ui.flush();
  await button(tree, "Copy view link").props.onClick(); tree = await ui.flush();
  assert.match(text(tree), /View link copied/); assert.equal(copied.length, 1);
  const url = new URL(copied[0]);
  assert.deepEqual([...url.searchParams.keys()].sort(), ["layer", "opacity", "time", "view"]);
  assert.equal(url.hash, ""); assert.equal(url.username, ""); assert.equal(url.password, "");
  assert.equal(url.searchParams.get("layer"), TRUE); assert.equal(url.searchParams.get("time"), DATES[2]);
  assert.equal(url.searchParams.get("view"), "-99.123457,38.765432,7.1235,22.12,33.46"); assert.equal(url.searchParams.get("opacity"), "60");
  assert.equal(ui.requests.length, 1); assert.equal(map.raster(), sourceId);
  map.jumpTo({ center: [-98, 38] }); tree = await ui.flush(); assert.doesNotMatch(text(tree), /View link copied/);
});

test("clipboard rejection and unavailable API expose a selectable canonical fallback only after a click", async t => {
  for (const clipboard of [undefined, { writeText: async () => { throw new Error("Clipboard denied"); } }]) {
    const ui = await setup(t, { clipboard }); let tree = await ui.ready();
    assert.equal(findNode(tree, node => node.type === "input" && node.props.type === "url"), undefined);
    await button(tree, "Copy view link").props.onClick(); tree = await ui.flush();
    const field = findNode(tree, node => node.type === "input" && node.props.type === "url");
    assert.equal(field.props.readOnly, true); assert.equal(new URL(field.props.value).searchParams.get("time"), DATES[2]);
    let selections = 0; field.props.onFocus({ currentTarget: { select() { selections++; } } }); assert.equal(selections, 1);
    assert.match(text(tree), /Select and copy the link below/);
    findNode(tree, node => node.props?.id === "satellite-opacity").props.onChange({ target: { value: "50" } }); tree = await ui.flush();
    assert.equal(findNode(tree, node => node.type === "input" && node.props.type === "url"), undefined);
  }
});

test("stale clipboard promises cannot publish success or fallback after camera/selection change or disposal", async t => {
  const writes = [];
  const ui = await setup(t, { clipboard: { writeText() { const pending = deferred(); writes.push(pending); return pending.promise; } } }); let tree = await ui.ready();
  const first = button(tree, "Copy view link").props.onClick(); tree = await ui.flush(); assert.equal(button(tree, "Copy view link").props.disabled, true);
  ui.maps[0].jumpTo({ center: [-96, 39] }); writes[0].resolve(); await first; tree = await ui.flush();
  assert.doesNotMatch(text(tree), /View link copied|Select and copy the link below/);
  const second = button(tree, "Copy view link").props.onClick();
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[0] } }); writes[1].reject(new Error("Late clipboard denial")); await second; tree = await ui.flush();
  assert.doesNotMatch(text(tree), /View link copied|Select and copy the link below/);
  const third = button(tree, "Copy view link").props.onClick(); ui.dispose(); writes[2].resolve(); await third;
  assert.equal(ui.clock.timers.size, 0);
});

test("copy stays disabled during provider checks and stale rendered handlers cannot write a pending selection", async t => {
  let writes = 0;
  const ui = await setup(t, { clipboard: { writeText: async () => { writes++; } } });
  let tree = ui.draw(); assert.equal(button(tree, "Copy view link").props.disabled, true);
  tree = await ui.ready(); const staleCopy = button(tree, "Copy view link").props.onClick;
  button(tree, "Refresh dates").props.onClick(); await staleCopy(); tree = await ui.flush();
  assert.equal(writes, 0); assert.equal(button(tree, "Copy view link").props.disabled, true);
});

test("map restart retains captured view and rejects old moveend handlers without duplicate provider reads", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const oldMap = ui.maps[0];
  oldMap.jumpTo({ center: [-96.7, 38.8], zoom: 8.2, bearing: 15, pitch: 35 });
  findNode(tree, node => node.props?.id === "satellite-opacity").props.onChange({ target: { value: "55" } }); tree = await ui.flush();
  const oldMove = [...oldMap.events.get("moveend")];
  oldMap.emit("webglcontextlost"); tree = await ui.flush(); button(tree, "Restart map").props.onClick(); await ui.flush();
  const map = ui.maps[1]; assert.deepEqual(Array.from(map.options.center), [-96.7, 38.8]); assert.equal(map.options.zoom, 8.2); assert.equal(map.options.pitch, 35);
  const before = ui.window.location.href;
  for (const fn of oldMove) fn(); assert.equal(ui.window.location.href, before);
  map.emit("load"); tree = await ui.flush();
  assert.equal(findNode(tree, node => node.props?.id === "satellite-opacity").props.value, 55);
  assert.equal(ui.window.location.searchParams.get("view"), "-96.7,38.8,8.2,15,35"); assert.equal(ui.requests.length, 1);
});

test("finite playback waits for real tile loading, preserves unequal advertised gaps and stops at its selected end", async t => {
  const gaps = ["2024-03-01T00:00:00.000Z", "2024-03-04T00:00:00.000Z", "2024-03-19T00:00:00.000Z", "2024-04-07T00:00:00.000Z"];
  const ui = await setup(t); let tree = await ui.ready(available(TRUE, gaps)); const map = ui.maps[0];
  assert.equal(selectNode(tree, "satellite-playback-count").props.value, 12);
  assert.equal(selectNode(tree, "satellite-date").props.value, gaps.at(-1), "nothing autoplays on catalog/map load");
  button(tree, "Play history").props.onClick(); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, gaps[0]); assert.match(text(tree), /Frame 1 of 4/);
  const firstSource = map.raster(), firstAdds = map.addedSources.length;
  ui.clock.advance(5000); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, gaps[0]); assert.equal(map.addedSources.length, firstAdds, "waiting never preloads the next frame");
  for (let index = 0; index < gaps.length; index++) {
    const source = map.raster();
    map.emit("sourcedata", { sourceId: source, sourceDataType: "metadata", isSourceLoaded: true });
    ui.clock.advance(2500); tree = await ui.flush();
    assert.equal(selectNode(tree, "satellite-date").props.value, gaps[index], "metadata completion cannot establish imagery");
    map.emit("sourcedata", { sourceId: source, tile: { state: "loaded" }, isSourceLoaded: false });
    ui.clock.advance(2500); tree = await ui.flush();
    assert.equal(selectNode(tree, "satellite-date").props.value, gaps[index], "a successful tile cannot advance while the source is still pending");
    assert.equal(ui.clock.timers.size, 1, "the source deadline remains active while visible tiles are pending");
    map.emit("sourcedata", { sourceId: source, sourceDataType: "idle", isSourceLoaded: true });
    const timerIds = [...ui.clock.timers.keys()];
    map.emit("sourcedata", { sourceId: source, tile: { state: "loaded" }, isSourceLoaded: true });
    assert.deepEqual([...ui.clock.timers.keys()], timerIds, "later tiles do not restart or duplicate the hold");
    ui.clock.advance(1999); tree = await ui.flush();
    assert.equal(selectNode(tree, "satellite-date").props.value, gaps[index]);
    ui.clock.advance(1); tree = await ui.flush();
    assert.equal(selectNode(tree, "satellite-date").props.value, gaps[Math.min(index + 1, gaps.length - 1)]);
    assert.equal([...map.sources.keys()].filter(id => id.startsWith("satellite-library-image-")).length, 1);
  }
  assert.match(text(tree), /History finished at the selected end period/); assert.ok(button(tree, "Play history"));
  assert.equal(ui.clock.timers.size, 0); const finishedAdds = map.addedSources.length;
  ui.clock.advance(60000); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, gaps.at(-1)); assert.equal(map.addedSources.length, finishedAdds); assert.notEqual(map.raster(), firstSource);
  assert.equal(ui.requests.length, 1, "frames reuse the verified provider catalog"); assert.equal(ui.maps.length, 1);
  assert.match(text(tree), /Dates can have unequal gaps; playback timing is not observation cadence/);
});

test("recent-period count makes a bounded plan and unavailable map/date states keep Play disabled", async t => {
  const ui = await setup(t); let tree = ui.draw(); assert.equal(button(tree, "Play history").props.disabled, true);
  const times = Array.from({ length: 15 }, (_, index) => new Date(Date.UTC(2024, 0, index + 1)).toISOString());
  tree = await ui.ready(available(TRUE, times));
  selectNode(tree, "satellite-playback-count").props.onChange({ target: { value: "6" } }); tree = await ui.flush();
  button(tree, "Play history").props.onClick(); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, times[9]); assert.match(text(tree), /Frame 1 of 6/);
  button(tree, "Pause").props.onClick(); tree = await ui.flush();
  selectNode(tree, "satellite-date").props.onChange({ target: { value: times[0] } }); tree = await ui.flush();
  assert.equal(button(tree, "Play history").props.disabled, true, "one earlier period cannot form playback");
  ui.maps[0].emit("webglcontextlost"); tree = await ui.flush(); assert.equal(button(tree, "Play history").props.disabled, true);
});

test("pause cancels the hold immediately and stale session timers or tile callbacks cannot advance a new session", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
  button(tree, "Play history").props.onClick(); tree = await ui.flush(); const oldSource = map.raster();
  const oldData = [...map.events.get("sourcedata")];
  map.emit("sourcedata", { sourceId: oldSource, tile: { state: "loaded" }, isSourceLoaded: true });
  const staleTimer = [...ui.clock.timers.values()][0].fn;
  tree = await ui.flush(); button(tree, "Pause").props.onClick(); tree = await ui.flush(); assert.equal(ui.clock.timers.size, 0);
  selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[2] } }); tree = await ui.flush();
  button(tree, "Play history").props.onClick(); tree = await ui.flush(); const currentSource = map.raster();
  assert.notEqual(currentSource, oldSource);
  staleTimer(); for (const fn of oldData) fn({ sourceId: oldSource, tile: { state: "loaded" }, isSourceLoaded: true }); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]); assert.ok(button(tree, "Pause"));
  assert.equal(ui.clock.timers.size, 1, "only the current image deadline remains until its own tile loads");
  ui.clock.advance(2500); tree = await ui.flush(); assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
});

test("current-source failure and stalled coverage pause playback, retain Retry and never advance from late success", async t => {
  for (const failure of ["error", "deadline", "pending"]) {
    const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
    button(tree, "Play history").props.onClick(); tree = await ui.flush(); const source = map.raster();
    const lateData = [...map.events.get("sourcedata")];
    if (failure === "error") {
      map.emit("sourcedata", { sourceId: source, tile: { state: "loaded" }, isSourceLoaded: true });
      map.emit("error", { sourceId: source, error: { message: "Missing coverage" } });
    } else {
      if (failure === "pending") map.emit("sourcedata", { sourceId: source, tile: { state: "loaded" }, isSourceLoaded: false });
      ui.clock.advance(30000);
    }
    tree = await ui.flush(); assert.match(text(tree), /Playback paused:/); assert.ok(button(tree, "Retry imagery"));
    assert.equal(button(tree, "Play history").props.disabled, true);
    for (const fn of lateData) fn({ sourceId: source, tile: { state: "loaded" }, isSourceLoaded: true }); ui.clock.advance(5000); tree = await ui.flush();
    assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]); assert.match(text(tree), /Coverage incomplete or unavailable/);
    button(tree, "Retry imagery").props.onClick(); tree = await ui.flush(); assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
    assert.equal(ui.requests.length, 1);
  }
});

test("imagery construction failure pauses an active plan and retains the selected frame for explicit retry", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
  map.throwOnAddSource = true;
  button(tree, "Play history").props.onClick(); tree = await ui.flush();
  assert.match(text(tree), /Playback paused because imagery is unavailable/); assert.ok(button(tree, "Retry imagery"));
  assert.equal(button(tree, "Pause"), undefined); assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
  ui.clock.advance(5000); tree = await ui.flush(); assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
  assert.equal(ui.clock.timers.size, 0); assert.equal(ui.requests.length, 1);
});

test("hidden documents pause immediately and becoming visible does not resume playback", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
  button(tree, "Play history").props.onClick(); await ui.flush();
  map.emit("sourcedata", { sourceId: map.raster(), tile: { state: "loaded" }, isSourceLoaded: true });
  tree = await ui.visibility("hidden"); assert.match(text(tree), /Playback paused while this tab is hidden/); assert.equal(ui.clock.timers.size, 0);
  ui.clock.advance(10000); tree = await ui.visibility("visible");
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]); assert.equal(button(tree, "Pause"), undefined);
  map.emit("sourcedata", { sourceId: map.raster(), tile: { state: "loaded" }, isSourceLoaded: true }); ui.clock.advance(3000); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]);
  ui.dispose(); assert.equal(ui.documentEvents.size, 0);
});

test("manual date/layer/refresh/history/count actions pause a finite session and reject its scheduled advance", async t => {
  for (const action of ["date", "layer", "refresh", "history", "count"]) {
    const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
    button(tree, "Play history").props.onClick(); tree = await ui.flush();
    map.emit("sourcedata", { sourceId: map.raster(), tile: { state: "loaded" }, isSourceLoaded: true }); tree = await ui.flush();
    const staleTimer = [...ui.clock.timers.values()][0].fn;
    if (action === "date") selectNode(tree, "satellite-date").props.onChange({ target: { value: DATES[2] } });
    if (action === "layer") selectNode(tree, "satellite-layer").props.onChange({ target: { value: OTHER } });
    if (action === "refresh") button(tree, "Refresh dates").props.onClick();
    if (action === "history") { const url = new URL(ui.window.location); url.searchParams.set("time", DATES[2]); await ui.popstate(url.href); }
    if (action === "count") selectNode(tree, "satellite-playback-count").props.onChange({ target: { value: "24" } });
    tree = await ui.flush(); staleTimer(); ui.clock.advance(5000); tree = await ui.flush();
    assert.equal(button(tree, "Pause"), undefined, action);
    if (action === "layer" || action === "refresh") {
      tree = await ui.respond(1, available(action === "layer" ? OTHER : TRUE));
      assert.equal(button(tree, "Pause"), undefined, "completed provider checks never resume history");
    }
    assert.equal(selectNode(tree, "satellite-date").props.value, action === "date" || action === "history" ? DATES[2] : DATES[0]);
  }
});

test("copy pauses playback and shares only one verified period without autoplay or extra provider reads", async t => {
  const copied = [], ui = await setup(t, { clipboard: { writeText: async value => { copied.push(value); } } }); let tree = await ui.ready(); const map = ui.maps[0];
  button(tree, "Play history").props.onClick(); tree = await ui.flush();
  map.emit("sourcedata", { sourceId: map.raster(), tile: { state: "loaded" }, isSourceLoaded: true }); tree = await ui.flush();
  await button(tree, "Copy view link").props.onClick(); tree = await ui.flush(); assert.equal(button(tree, "Pause"), undefined);
  const url = new URL(copied[0]); assert.equal(url.searchParams.get("time"), DATES[0]);
  assert.deepEqual([...url.searchParams.keys()].sort(), ["layer", "time", "view"]);
  ui.clock.advance(5000); tree = await ui.flush(); assert.equal(selectNode(tree, "satellite-date").props.value, DATES[0]); assert.equal(ui.requests.length, 1);
});

test("playback preserves camera and opacity, pauses for map errors/restart and clears its timer on disposal", async t => {
  const ui = await setup(t); let tree = await ui.ready(); const map = ui.maps[0];
  map.jumpTo({ center: [-96.8, 39.2], zoom: 8.1, bearing: 12, pitch: 35 });
  findNode(tree, node => node.props?.id === "satellite-opacity").props.onChange({ target: { value: "55" } }); tree = await ui.flush();
  const camera = { ...map.camera };
  button(tree, "Play history").props.onClick(); await ui.flush();
  map.emit("sourcedata", { sourceId: map.raster(), tile: { state: "loaded" }, isSourceLoaded: true }); ui.clock.advance(2000); tree = await ui.flush();
  assert.equal(selectNode(tree, "satellite-date").props.value, DATES[1]); assert.deepEqual(map.camera, camera);
  assert.equal(map.layers.get(`${map.raster()}-raster`).paint["raster-opacity"], 0.55);
  assert.equal(ui.window.location.searchParams.get("view"), "-96.8,39.2,8.1,12,35"); assert.equal(ui.window.location.searchParams.get("opacity"), "55");
  map.emit("sourcedata", { sourceId: map.raster(), tile: { state: "loaded" }, isSourceLoaded: true });
  const staleTimer = [...ui.clock.timers.values()][0].fn;
  map.emit("webglcontextlost"); tree = await ui.flush(); assert.match(text(tree), /Playback paused because the map is unavailable/);
  button(tree, "Restart map").props.onClick(); await ui.flush(); staleTimer();
  ui.maps[1].emit("load"); tree = await ui.flush(); assert.equal(selectNode(tree, "satellite-date").props.value, DATES[1]); assert.equal(button(tree, "Pause"), undefined);
  assert.deepEqual(ui.maps[1].camera, camera); assert.equal(ui.requests.length, 1);
  button(tree, "Play history").props.onClick(); await ui.flush();
  ui.maps[1].emit("sourcedata", { sourceId: ui.maps[1].raster(), tile: { state: "loaded" }, isSourceLoaded: true });
  const disposedTimer = [...ui.clock.timers.values()][0].fn;
  ui.dispose(); assert.equal(ui.clock.timers.size, 0); assert.equal(ui.documentEvents.size, 0);
  disposedTimer(); assert.equal(ui.requests.length, 1);
});
