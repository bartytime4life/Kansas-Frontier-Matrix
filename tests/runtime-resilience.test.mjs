import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { LngLat } from "maplibre-gl";

const modules = new Map();
const moduleUrl = async (file) => {
  const resolved = path.resolve(file);
  if (modules.has(resolved)) return modules.get(resolved);
  let js = ts.transpileModule(await readFile(resolved, "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const match of [...js.matchAll(/from ["'](\.[^"']+)["']/g)]) {
    js = js.replace(match[0], `from ${JSON.stringify(await moduleUrl(path.resolve(path.dirname(resolved), match[1]) + ".ts"))}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
  modules.set(resolved, url);
  return url;
};

const saved = await import(await moduleUrl("app/saved-workspaces.ts"));
const embedded = await import(await moduleUrl("app/embed-runtime.ts"));
const layerHistory = await import(await moduleUrl("app/explorer-layer-history.ts"));
const perf = await import(await moduleUrl("app/map-performance.ts"));
const registry = await import(await moduleUrl("app/site-registry.ts"));

const workspace = {
  id: "workspace-1", name: "Kansas view", savedAt: "2026-09-15T16:00:00Z",
  view: { center: [-98.38, 38.48], zoom: 5.45, bearing: 0, pitch: 0 },
  visibility: { "water-context": true }, opacity: { "water-context": 0.5 }, layerOrder: ["water-context"], year: 2026,
  basemap: "standard", projection: "mercator",
  report: { title: "Kansas report", scope: "VIEWPORT", detail: "STANDARD", layerIds: ["water-context"], sections: {}, query: "" },
  selection: null,
};

test("corrupt device-local workspaces cannot replace the Explorer with a blank root", () => {
  assert.deepEqual(saved.parseSavedWorkspaceList(JSON.stringify([null]), 24), { records: [], rejected: true });
  assert.deepEqual(saved.parseSavedWorkspaceList("not-json", 24), { records: [], rejected: true });
  assert.deepEqual(saved.parseSavedWorkspaceList("x".repeat(101), 24, 100), { records: [], rejected: true });
  const mixed = saved.parseSavedWorkspaceList(JSON.stringify([workspace, { ...workspace, id: "" }]), 24);
  assert.equal(mixed.records.length, 1);
  assert.equal(mixed.records[0].id, "workspace-1");
  assert.equal(mixed.rejected, true);
});

test("empty stored Places are preserved while missing and valid empty lists allow a first save", () => {
  for (const raw of ["", " ", "\n"] ) {
    assert.deepEqual(saved.parseSavedWorkspaceList(raw, 12), { records: [], rejected: true });
    let stored = raw;
    const storage = { getItem: () => stored, setItem: (_key, value) => { stored = value; } };
    assert.equal(saved.updateSavedWorkspaceList(storage, "places", [], [workspace], 12).status, "unreadable");
    assert.equal(stored, raw);
  }
  for (const raw of [null, "[]"]) {
    let stored = raw;
    const storage = { getItem: () => stored, setItem: (_key, value) => { stored = value; } };
    assert.equal(saved.updateSavedWorkspaceList(storage, "places", [], [workspace], 12).status, "saved");
    assert.deepEqual(JSON.parse(stored), [workspace]);
  }
});

test("saved places exclude latitudes the map cannot restore while preserving valid and wrapped views", () => {
  const invalid = [-91, 91].map((latitude, index) => ({
    ...workspace, id: `invalid-${index}`, view: { ...workspace.view, center: [-98, latitude] },
  }));
  for (const place of invalid) assert.throws(() => LngLat.convert(place.view.center), /latitude/);
  const valid = [workspace, ...[-90, 90].map((latitude, index) => ({
    ...workspace, id: `wrapped-${index}`, projection: "globe", view: { ...workspace.view, center: [index ? 540 : -540, latitude] },
  }))];
  const parsed = saved.parseSavedWorkspaceList(JSON.stringify([...invalid, ...valid]), 24);
  assert.deepEqual(parsed.records, valid);
  assert.equal(parsed.rejected, true);
  for (const place of parsed.records) assert.doesNotThrow(() => LngLat.convert(place.view.center));

  const writes = [];
  const storage = { setItem: (...args) => writes.push(args) };
  assert.equal(saved.writeSavedWorkspaceList(storage, "places", invalid), false);
  assert.equal(writes.length, 0, "invalid coordinates cannot overwrite the saved list");
  assert.equal(saved.writeSavedWorkspaceList(storage, "places", valid), true);
  assert.deepEqual(saved.parseSavedWorkspaceList(writes[0][1], 24), { records: valid, rejected: false });
});

test("saved official source settings round-trip while malformed additions cannot overwrite places", () => {
  const officialContext = { visibility: { 'usgs-streamflow': true }, opacity: { 'usgs-streamflow': .37 } };
  const current = { ...workspace, officialContext }, writes = [];
  const storage = { setItem: (...args) => writes.push(args) };
  assert.equal(saved.writeSavedWorkspaceList(storage, 'places', [workspace, current]), true);
  assert.deepEqual(saved.parseSavedWorkspaceList(writes[0][1], 24), { records: [workspace, current], rejected: false });
  for (const malformed of [null, [], {}, { visibility: {}, opacity: [] },
    { visibility: { source: 'true' }, opacity: {} }, { visibility: {}, opacity: { source: '0.5' } },
    { visibility: {}, opacity: { source: NaN } }, { visibility: {}, opacity: { source: Infinity } },
    { visibility: Object.fromEntries(Array.from({ length: 101 }, (_, i) => ['source-' + i, true])), opacity: {} },
  ]) {
    assert.equal(saved.writeSavedWorkspaceList(storage, 'places', [{ ...workspace, officialContext: malformed }]), false);
    const parsed = saved.parseSavedWorkspaceList(JSON.stringify([workspace, { ...workspace, officialContext: malformed }]), 24);
    assert.deepEqual(parsed, { records: [workspace], rejected: true });
  }
  assert.equal(writes.length, 1);
});

test("embedded panels do not rewrite host-controlled history and history failures stay contained", () => {
  let writes = 0;
  const history = { replaceState: () => { writes++; } };
  assert.equal(embedded.replaceExplorerHistory("/?t=2026", true, history), false);
  assert.equal(writes, 0);
  assert.equal(embedded.replaceExplorerHistory("/?t=2026", false, history), true);
  assert.equal(writes, 1);
  assert.equal(embedded.replaceExplorerHistory("/?t=2026", false, { replaceState: () => { throw new Error("denied"); } }), false);
});

test("sharing a view retains router state and the native entry's navigation ownership", () => {
  const original = { router: 'retained', kfmExplorerEntry: 'government-entry', kfmExplorerView: 'topics=government', kfmExplorerWelcome: false };
  const calls = [];
  const history = { state: original, replaceState(state, title, path) { this.state = state; calls.push({ state, title, path }); } };
  assert.equal(embedded.replaceExplorerHistory('/?topics=government', false, history), true);
  assert.deepEqual(history.state, original, 'sharing cannot remove the identity required by later passive saves and map navigation');
  assert.deepEqual(calls, [{ state: original, title: '', path: '/?topics=government' }]);
  assert.equal(layerHistory.saveExplorerHistoryView(new URLSearchParams('topics=government&z=8'), history, false, { expectedEntry: original.kfmExplorerEntry }), true);
  history.pushState = function(state) { this.state = state; calls.push({ pushed: state }); };
  assert.equal(layerHistory.saveExplorerHistoryView(new URLSearchParams('topics=water'), history, false, { navigation: true, welcome: false, expectedEntry: original.kfmExplorerEntry }), true);
  assert.equal(calls.length, 3, 'the shared entry still accepts a passive update and a new navigation step');
  assert.notEqual(layerHistory.explorerHistoryEntryKey(history.state), original.kfmExplorerEntry);
  assert.equal(history.state.router, 'retained');
});

test("automatic embedded rendering uses the smallest bounded GPU budget", () => {
  const budget = perf.renderBudget("auto", 3, false, false, true);
  assert.equal(budget.pixelRatio, 1);
  assert.equal(budget.imageRequests, 6);
  assert.equal(budget.tileCache, 48);
  assert.equal(budget.workerCount, 1);
  assert.equal(budget.efficient, true);
  assert.equal(perf.renderBudget("detail", 3, false, false, true).pixelRatio, 3);
});

test("map health keeps a rendering failure finite and excludes sensitive exception text", () => {
  const enabled = { isEnabled: () => true };
  let legacySourceChecks = 0;
  const map = {
    isStyleLoaded: () => true,
    getSource: () => ({ loaded: () => { throw new Error("https://private.example/?token=secret"); } }),
    isSourceLoaded: () => { legacySourceChecks++; throw new Error("missing tile manager"); },
    getCanvas: () => ({ width: 400, height: 300, getBoundingClientRect: () => ({ width: 400, height: 300 }) }),
    getProjection: () => ({ type: "mercator" }),
    loaded: () => true,
    areTilesLoaded: () => true,
    dragPan: enabled, scrollZoom: enabled, keyboard: enabled, touchZoomRotate: enabled,
  };
  const health = perf.sampleMapRuntimeHealth(map, ["local-fixture"], true, true);
  assert.equal(health.sourceReadyById["local-fixture"], false);
  assert.deepEqual(health.failedChecks, ["SOURCE_CHECK_FAILED"]);
  assert.equal(health.canvasReady, true);
  assert.equal(health.tilesLoaded, true);
  assert.equal(legacySourceChecks, 0);
  assert.doesNotMatch(JSON.stringify(health), /private\.example|secret/);
});

test("MapLibre event and startup telemetry uses finite classes without reading provider errors", async () => {
  assert.equal(perf.mapRuntimeErrorCode("event", "private-token-source"), "MAP_SOURCE_FAILED");
  assert.equal(perf.mapRuntimeErrorCode("event"), "MAP_RENDER_FAILED");
  assert.equal(perf.mapRuntimeErrorCode("start"), "MAP_START_FAILED");
  assert.equal(perf.mapRuntimeErrorCode("load"), "MAP_LOAD_FAILED");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const eventHandler = page.slice(page.indexOf('map.on("error", (event) => {'));
  assert.ok(eventHandler.startsWith('map.on("error", (event) => {'));
  assert.doesNotMatch(eventHandler.slice(0, 1200), /event\.error|\.message/);
  const startCode = 'const message = mapRuntimeErrorCode("start")';
  const startCodeIndex = page.indexOf(startCode);
  assert.ok(startCodeIndex >= 0, "unexpected startup failures use a finite error code");
  const startCatch = page.lastIndexOf("} catch", startCodeIndex);
  const loadCatch = page.indexOf("}).catch(() => {", startCodeIndex);
  assert.ok(startCatch >= 0 && loadCatch > startCodeIndex);
  const startHandler = page.slice(startCatch, loadCatch);
  assert.match(startHandler, /error instanceof mapLibre\.GPUInitializationError[\s\S]*?showUnsupportedMap\(\)/);
  assert.doesNotMatch(startHandler, /error\.(message|stack|statusMessage)|String\(error\)/);
  assert.match(page, /catch\(\(\) => \{\s*const message = mapRuntimeErrorCode\("load"\)/);
  const snapshot = await readFile(new URL("../app/snapshot-map.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(snapshot, /error\.message|unknown renderer failure/);
  assert.match(snapshot, /MAP_RENDER_FAILED/);
});

test("control-owned and buffered radar source failures never become a fatal map runtime error", async () => {
  // Read each control's actual source IDs so a renamed source cannot silently
  // fall through to "Something went wrong on the map: MAP_SOURCE_FAILED" again.
  const read = (file) => readFile(new URL(`../app/${file}`, import.meta.url), "utf8");
  const [soil, crop, earthEngine] = await Promise.all([
    read("soil-moisture-control.tsx"), read("crop-casma-control.tsx"), read("earth-engine-display.tsx"),
  ]);
  const soilSources = JSON.parse(soil.match(/const SOURCES = (\[[^\]]+\]) as const;/)[1]);
  const cropSource = crop.match(/const SOURCE = "([^"]+)";/)[1];
  const earthEnginePrefix = earthEngine.match(/const sourceId = \(id: string\) => `([^$`]+)\$\{id\}`;/)[1];
  assert.equal(soilSources.length, 2);
  // Decorative scene overlays (2D relief DEM, Kansas glow, value columns) never fail the map runtime.
  for (const sourceId of [...soilSources, cropSource, `${earthEnginePrefix}ee-cdl`, "scene-relief-dem", "scene-kansas-glow", "scene-value-columns"]) {
    assert.equal(perf.controlOwnsMapSourceErrors(sourceId), true, sourceId);
  }
  for (const sourceId of [undefined, "", "openmaptiles", "osm-context", "kfm-terrain-dem", "external-nws-radar", "private-token-source"]) {
    assert.equal(perf.controlOwnsMapSourceErrors(sourceId), false, String(sourceId));
  }

  const context = await import(await moduleUrl("app/live-context.ts"));
  const radar = context.OFFICIAL_CONTEXT_BY_ID["nws-radar"];
  assert.equal(context.officialContextForMapSource(radar.sourceId), radar);
  assert.equal(context.officialContextForMapSource(`${radar.sourceId}-buffer`), radar);
  assert.equal(context.officialContextForMapSource("external-usgs-earthquakes")?.id, "usgs-earthquakes");
  assert.equal(context.officialContextForMapSource("osm-context"), undefined);
  assert.equal(context.officialContextForMapSource(undefined), undefined);

  // The page skips these sources, so each control must report its own late failures.
  const soilError = soil.slice(soil.indexOf("const onError = (event: unknown) => {"), soil.indexOf("const onRender = () => {"));
  assert.doesNotMatch(soilError, /\|\| settled\) return;/);
  assert.match(soilError, /if \(settled\) \{[\s\S]*state: "partial"/);
  assert.match(soil, /setMapState\(\{ state: failed \? "partial" : "rendered", loaded, failed,/);
  // Play stays enabled for a partial frame, so playback must be able to step past it.
  assert.match(soil, /const frameSettled = \(mapState\.state === "rendered" \|\| mapState\.state === "partial"\)/);
  assert.match(soil, /rangeDays\.length < 2 \|\| !frameSettled\) return;/);

  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const eventHandler = page.slice(page.indexOf('map.on("error", (event) => {'));
  const fatal = eventHandler.indexOf("Something went wrong on the map:");
  assert.ok(eventHandler.indexOf("if (controlOwnsMapSourceErrors(sourceId)) return;") > 0);
  assert.ok(eventHandler.indexOf("if (controlOwnsMapSourceErrors(sourceId)) return;") < fatal);
  assert.match(eventHandler.slice(0, fatal), /const affectedOfficialContext = officialContextForMapSource\(sourceId\);/);
});

test("map health treats a local source awaiting style installation as pending", () => {
  const enabled = { isEnabled: () => true };
  const map = {
    isStyleLoaded: () => false,
    getSource: () => { throw new Error("source should not be read before style load"); },
    getCanvas: () => ({ width: 400, height: 300, getBoundingClientRect: () => ({ width: 400, height: 300 }) }),
    getProjection: () => ({ type: "mercator" }),
    loaded: () => false,
    areTilesLoaded: () => false,
    dragPan: enabled, scrollZoom: enabled, keyboard: enabled, touchZoomRotate: enabled,
  };
  const health = perf.sampleMapRuntimeHealth(map, ["local-fixture"], true, true);
  assert.equal(health.sourceReadyById["local-fixture"], false);
  assert.deepEqual(health.failedChecks, []);
});

for (const readyEvent of ["render", "error"]) test(`pending style readiness refreshes on ${readyEvent} without idle and releases subscriptions`, () => {
  const listeners = new Map(), reads = [], events = [];
  let loaded = false, fail = false;
  const map = {
    isStyleLoaded() { if (fail) throw new Error("unavailable style"); return loaded; },
    on(event, callback) { assert.ok(["render", "error"].includes(event)); events.push("on:"+event); if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(callback); },
    off(event, callback) { assert.ok(["render", "error"].includes(event)); events.push("off:"+event); listeners.get(event)?.delete(callback); },
  };
  const frame = () => { for (const callback of [...(listeners.get(readyEvent)??[])]) callback(); };
  const listenerCount = () => [...listeners.values()].reduce((count, callbacks) => count+callbacks.size, 0);
  const readiness = perf.createMapStyleReadyCheck(map, () => reads.push(map.isStyleLoaded()));
  readiness.schedule(); readiness.schedule(); frame();
  assert.equal(events.filter(event => event === "on:render").length, 1, "duplicate scheduling does not duplicate frame work");
  assert.deepEqual(reads, [], "an unloaded style cannot release waiting controls");
  fail = true; frame();
  assert.deepEqual(reads, [], "a failed readiness probe stays pending");
  fail = false; loaded = true; frame(); frame();
  assert.deepEqual(reads, [true], "one ready frame refreshes controls without any idle event");
  assert.equal(listenerCount(), 0, "settled maps retain no readiness listeners");
  loaded = false; readiness.schedule(); frame(); loaded = true; frame();
  assert.deepEqual(reads, [true, true], "a later pending style gets its own readiness refresh");
  loaded = false; readiness.schedule(); readiness.dispose(); loaded = true; frame(); readiness.schedule();
  assert.deepEqual(reads, [true, true], "disposal cancels pending and future refreshes");
  assert.equal(listenerCount(), 0);
});

test("map health accepts an implicit Mercator projection and recognizes globe", () => {
  const enabled = { isEnabled: () => true };
  let explicitProjection;
  const map = {
    isStyleLoaded: () => true,
    getSource: () => ({ loaded: () => true }),
    getCanvas: () => ({ width: 400, height: 300, getBoundingClientRect: () => ({ width: 400, height: 300 }) }),
    getProjection: () => explicitProjection,
    loaded: () => true,
    areTilesLoaded: () => true,
    dragPan: enabled, scrollZoom: enabled, keyboard: enabled, touchZoomRotate: enabled,
  };
  const defaultHealth = perf.sampleMapRuntimeHealth(map, ["local-fixture"], true, true);
  assert.equal(defaultHealth.projection, "mercator");
  assert.deepEqual(defaultHealth.failedChecks, []);
  explicitProjection = { type: "globe" };
  const globeHealth = perf.sampleMapRuntimeHealth(map, ["local-fixture"], true, true);
  assert.equal(globeHealth.projection, "globe");
  assert.deepEqual(globeHealth.failedChecks, []);
});

test("route and global error surfaces keep client failures visible", async () => {
  const [routeError, globalError, page, snapshot] = await Promise.all([
    readFile(new URL("../app/error.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/global-error.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/snapshot-map.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(routeError, /Try again with simpler drawing/);
  assert.match(globalError, /The site could not finish loading/);
  assert.match(routeError, /window\.location\.reload/);
  assert.match(globalError, /window\.location\.reload/);
  assert.doesNotMatch(page, /\.loseContext\(/);
  assert.doesNotMatch(snapshot, /\.loseContext\(/);
  assert.match(page, /Map style synchronization/);
  assert.match(page, /mapMutationErrorRef/);
});

test("embedded shells use parent-relative height and explicit shares stay guarded", async () => {
  const [css, observatory] = await Promise.all([
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/observatory/workspace.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(css, /\.site-root\s*\{[^}]*height:\s*100%/s);
  assert.match(css, /\.explorer-shell\s*\{[^}]*height:\s*calc\(100% - var\(--topbar\)\)/s);
  assert.doesNotMatch(observatory, /window\.history\.replaceState/);
  assert.match(observatory, /replaceExplorerHistory/);
});

test("compact map chrome shares one overlay clearance with degraded and utility surfaces", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  const root = css.match(/:root\s*\{([^}]+)\}/)?.[1] ?? "";
  const banner = css.match(/\.runtime-degraded-banner\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(root, /--map-dock-height:\s*0px/);
  assert.match(root, /--map-overlay-top:\s*calc\(var\(--map-dock-height\) \+ var\(--map-overlay-gap\)\)/);
  assert.match(css, /\.map-chrome-dock\s*\{[^}]*height:\s*44px/s);
  assert.match(banner, /top:\s*var\(--map-overlay-top\)/);
  assert.match(banner, /left:\s*72px/);
  assert.match(banner, /width:\s*min\(460px, calc\(100% - 144px\)\)/);
  assert.match(banner, /pointer-events:\s*none/);
  assert.doesNotMatch(banner, /translateX/);
  assert.match(css, /\.map-source-status\s*\{[^}]*top:\s*var\(--map-overlay-top\)/s);
  assert.match(css, /\.map-tool-rail\s*\{[^}]*top:\s*var\(--map-overlay-top\)/s);
  assert.match(root, /--global-header-height:\s*54px/);
  assert.match(root, /--mobile-header-height:\s*54px/);
  assert.match(root, /--topbar:\s*var\(--global-header-height\)/);
  assert.match(css, /@media \(max-width: 760px\) \{\s*:root \{ --topbar: var\(--mobile-header-height\); \}/);
  assert.doesNotMatch(css, /map-command-bar|map-view-mode-strip|map-control-strip/);
});

test("every official connection has feature-level traceability", () => {
  assert.equal(registry.SITE_REGISTRY_COUNTS.connections, 60);
  assert.deepEqual(registry.SITE_REGISTRY_VALIDATION, { ok: true, errors: [] });
});

test("River Pulse lets an identical in-flight streamflow request finish instead of re-sending it", async () => {
  // On load the polling effect and the view restore both request the statewide
  // network. Aborting the first does not stop the adapter's upstream work, so a
  // re-send got 429 USGS_STREAMFLOW_NETWORK_BUSY and the first result was lost.
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const refresh = page.slice(page.indexOf("const refreshStreamflow = useCallback(async ("), page.indexOf("const refreshNoaaHydrologyNetwork = useCallback("));
  const skip = refresh.indexOf("streamflowRequestPathRef.current === path) {");
  const abort = refresh.indexOf("streamflowRequestRef.current?.abort();");
  assert.ok(skip > 0 && abort > skip, "the duplicate check runs before any abort or state reset");
  assert.ok(refresh.indexOf("const path = archiveDay") < skip);
  assert.ok(refresh.indexOf("streamflowArchiveDayRef.current = archiveDay;") > skip);
  assert.match(refresh, /streamflowRequestPathRef\.current = path;\s*streamflowRequestStationRef\.current = stationId;/);
  // The network path omits the station, so the newest caller's station is applied.
  assert.match(refresh, /setStreamflowSelectedStationId\(streamflowRequestStationRef\.current\);/);
  assert.doesNotMatch(refresh, /setStreamflowSelectedStationId\(stationId\);/);
});

test('Places refuses stale saves, deletions and reorders, then accepts a deliberate retry against the latest list', () => {
  const other = { ...workspace, id: 'other-tab', name: 'Other tab place' };
  let raw = JSON.stringify([workspace, other]); let writes = 0;
  const storage = { getItem: () => raw, setItem: (_key, value) => { raw = value; writes++; } };
  for (const next of [[], [{ ...workspace, name: 'Changed' }], [workspace]]) {
    assert.deepEqual(saved.updateSavedWorkspaceList(storage, 'places', [workspace], next, 12), { status: 'changed', records: [workspace, other] });
    assert.equal(writes, 0); assert.deepEqual(JSON.parse(raw), [workspace, other]);
  }
  assert.deepEqual(saved.updateSavedWorkspaceList(storage, 'places', [workspace, other], [other, workspace], 12), { status: 'saved' });
  assert.equal(writes, 1); assert.deepEqual(JSON.parse(raw), [other, workspace]);
});

test('Places preserves malformed, mixed and over-capacity storage and reports denied reads/writes', () => {
  for (const raw of ['not-json', JSON.stringify([workspace, null]), JSON.stringify(Array(13).fill(workspace))]) {
    let stored = raw;
    const result = saved.updateSavedWorkspaceList({ getItem: () => stored, setItem: (_key, value) => { stored = value; } }, 'places', [workspace], [], 12);
    assert.equal(result.status, 'unreadable'); assert.equal(stored, raw);
  }
  assert.equal(saved.updateSavedWorkspaceList({ getItem() { throw Error('denied'); }, setItem() { assert.fail('must not write'); } }, 'places', [], [workspace], 12).status, 'unavailable');
  assert.equal(saved.updateSavedWorkspaceList({ getItem: () => null, setItem() { throw Error('quota'); } }, 'places', [], [workspace], 12).status, 'unavailable');
});

async function placesStorageEffect(initial) {
  const source = await readFile(process.env.KFM_PLACES_PAGE ?? 'app/page.tsx', 'utf8');
  const ast = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  let effect;
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
      && node.arguments[0]?.getText(ast).includes('const restoreSavedWorkspaces =')) effect = node.arguments[0].getText(ast);
    ts.forEachChild(node, visit);
  }
  visit(ast); assert.ok(effect);
  let raw = initial; const writes = [], listeners = new Map(), timers = new Map();
  const state = { list: [], notice: '', active: workspace.id, removed: workspace, playing: true };
  const storage = { getItem: () => raw, setItem: (...args) => writes.push(args), removeItem: (...args) => writes.push(args) };
  const scope = { parseSavedWorkspaceList: saved.parseSavedWorkspaceList, MAX_PLACE_TRAIL_STOPS: 12, WORKSPACE_STORAGE_KEY: 'places',
    window: { localStorage: storage, setTimeout: fn => { timers.set(1, fn); return 1; }, clearTimeout: id => timers.delete(id), addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) },
    setSavedWorkspaces: value => { state.list = value; }, setPlaceNotice: value => { state.notice = value; },
    setRemovedPlace: value => { state.removed = value; }, setActivePlaceId: fn => { state.active = fn(state.active); },
    setPlaceTourPlaying: value => { state.playing = value; }, placeTourTimerRef: { current: 2 },
  };
  const compiled = ts.transpileModule(`const effect = ${effect};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const cleanup = new Function('scope', `with(scope) { ${compiled} return effect(); }`)(scope);
  timers.get(1)();
  return { state, writes, listeners, cleanup, storage, update: value => { raw = value; }, raw: () => raw };
}

test('actual Places hydration retains rejected bytes and never silently rewrites or deletes stored records', async () => {
  for (const raw of ['broken-json', JSON.stringify([workspace, null]), JSON.stringify(Array(13).fill(workspace))]) {
    const h = await placesStorageEffect(raw);
    assert.equal(h.raw(), raw); assert.deepEqual(h.writes, []); assert.match(h.state.notice, /kept unchanged/);
    h.cleanup(); assert.equal(h.listeners.size, 0);
  }
});

test('actual Places storage listener uses the latest list, clears stale undo/tours and ignores unrelated storage', async () => {
  const h = await placesStorageEffect(JSON.stringify([workspace]));
  const other = { ...workspace, id: 'other', name: 'New tab place' };
  h.update(JSON.stringify([other]));
  h.listeners.get('storage')({ key: 'unrelated', storageArea: h.storage });
  assert.equal(h.state.list[0].id, workspace.id);
  h.listeners.get('storage')({ key: 'places', storageArea: {}, newValue: 'stale' });
  assert.equal(h.state.list[0].id, workspace.id);
  h.listeners.get('storage')({ key: 'places', storageArea: h.storage, newValue: 'stale' });
  assert.equal(h.state.list[0].id, 'other'); assert.equal(h.state.removed, null); assert.equal(h.state.active, null); assert.equal(h.state.playing, false);
  assert.match(h.state.notice, /another tab/); assert.deepEqual(h.writes, []);
  h.update(null); h.listeners.get('storage')({ key: null, storageArea: h.storage });
  assert.equal(h.state.list.length, 0); h.cleanup();
});
