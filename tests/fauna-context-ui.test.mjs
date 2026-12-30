import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { componentHarness, findNode } from "./component-harness.mjs";
import {loadRecordModule, addRecordViewport} from "./gbif-record-test-loader.mjs";

const timers = new Map(); let timerId = 0;
async function load(file) {
  const exports = {};
  const source = ts.transpileModule(await readFile(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "setTimeout", "clearTimeout", source)(exports, fn => { timers.set(++timerId, fn); return timerId; }, id => timers.delete(id));
  return exports;
}
const fauna = await loadRecordModule("app/fauna-context.ts", { setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id) }), maps = await load("app/category-maps.ts"), topics = await load("app/layer-workspaces.ts");
const page = await readFile("app/page.tsx", "utf8");
const ast = ts.createSourceFile("page.tsx", page, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function findAst(predicate) { let result; function walk(node) { if (predicate(node)) result = node; ts.forEachChild(node, walk); } walk(ast); assert.ok(result); return result; }
const callback = name => findAst(node => ts.isVariableDeclaration(node) && node.name.getText(ast) === name).initializer.getText(ast);
const effect = text => findAst(node => ts.isCallExpression(node) && node.expression.getText(ast) === "useEffect" && node.arguments[0]?.getText(ast).includes(text)).arguments[0].getText(ast);
function evaluate(source, scope) { const javascript = ts.transpileModule(`const result=${source};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText; return new Function(...Object.keys(scope), `${javascript}\nreturn result;`)(...Object.values(scope)); }
function evaluateJsx(source, scope) {
  const javascript = ts.transpileModule(`const result=${source};`, { fileName: "fragment.tsx", compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const jsx = (type, props) => ({ type, props });
  return new Function("exports", "require", ...Object.keys(scope), `${javascript}\nreturn result;`)({}, name => { assert.equal(name, "react/jsx-runtime"); return { jsx, jsxs: jsx, Fragment: "fragment" }; }, ...Object.values(scope));
}
const text = node => typeof node === "string" || typeof node === "number" ? String(node) : node && typeof node === "object" ? [node.props?.children].flat(Infinity).map(text).join("") : "";

function recordingMap() {
  const layers = [{ id: "background", type: "background" }, { id: "external-kdwp-wildlife-areas-line", type: "line" }, { id: "labels", type: "symbol" }], sources = {}, events = new Map();
  return addRecordViewport({ layers, sources, events, getStyle: () => ({ layers: [...layers], sources }), isStyleLoaded: () => true,
    getSource: id => sources[id], addSource(id, value) { sources[id] = value; }, removeSource(id) { delete sources[id]; },
    getLayer: id => layers.find(layer => layer.id === id), removeLayer(id) { const index = layers.findIndex(layer => layer.id === id); if (index >= 0) layers.splice(index, 1); },
    addLayer(layer, before) { const index = layers.findIndex(item => item.id === before); layers.splice(index < 0 ? layers.length : index, 0, layer); },
    moveLayer(id, before) { const layer = this.getLayer(id); this.removeLayer(id); this.addLayer(layer, before); },
    setPaintProperty(id, name, value) { this.getLayer(id).paint[name] = value; }, setLayoutProperty(id, name, value) { this.getLayer(id).layout = { ...this.getLayer(id).layout, [name]: value }; },
    on(name, fn) { if (!events.has(name)) events.set(name, new Set()); events.get(name).add(fn); }, off(name, fn) { events.get(name)?.delete(fn); }, emit(name, event) { for (const fn of [...events.get(name) ?? []]) fn(event); },
  });
}

test("actual category open defaults distinguish animal records, Flora cover and explicit combined topics", () => {
  const source = callback("openCategoryMap"), values = {}, calls = [], scope = {};
  for (const name of new Set([...source.matchAll(/\b([A-Za-z]\w*Ref)\b/g)].map(match => match[1]))) scope[name] = { current: null };
  for (const name of new Set([...source.matchAll(/\b(set[A-Z]\w*|showLandCover|showCrops|markExplorerNavigation|clearSelectionState|toggleDaylightVisibility|activateMapRepresentation|changeTerrainDepth|applyCategoryLight|chooseTerrainProvider|applyNoaaRadarFrame|announce)\(/g)].map(match => match[1]))) scope[name] = value => { values[name] = typeof value === "function" ? value(values[name] ?? 0) : value; calls.push([name, values[name]]); };
  let cleanups = 0;
  Object.assign(scope, { combineCategoryMaps: maps.combineCategoryMaps, LAYER_REGISTRY: [], OFFICIAL_CONTEXT_SOURCES: [{ id: "kdwp-wildlife-areas" }, { id: "nws-alerts" }], FAUNA_DEFAULT_YEAR: fauna.FAUNA_DEFAULT_YEAR, FLORA_DEFAULT_YEAR: 2021, categorySceneLabel: maps.categorySceneLabel, motionDuration: () => 0, wholeKansasZoom: () => 6.4, runWelcomeTopic() {} });
  scope.officialVisibilityRef.current = {};
  scope.setOfficialContextVisible = (id, on) => { scope.officialVisibilityRef.current[id] = on; };
  scope.faunaContextCleanupRef.current = () => { cleanups++; };
  const open = evaluate(source, scope);
  open("fauna");
  assert.equal(values.setFaunaOn, true); assert.equal(values.setFaunaYear, 2025); assert.equal(values.setFaunaOpacity, 0.75);
  assert.equal(values.showLandCover, false); assert.equal(scope.officialVisibilityRef.current["kdwp-wildlife-areas"], true); assert.equal(cleanups, 1);
  const firstRevision = values.setFaunaRevision;
  scope.faunaContextCleanupRef.current = () => { cleanups++; };
  open("flora"); assert.equal(values.setFaunaOn, false); assert.equal(values.showLandCover, true); assert.equal(scope.officialVisibilityRef.current["kdwp-wildlife-areas"], false); assert.equal(cleanups, 2);
  open("fauna", ["fauna", "flora"]); assert.equal(values.setFaunaOn, true); assert.equal(values.showLandCover, true, "mixed topics explicitly retain vegetation");
  open("fauna"); assert.ok(values.setFaunaRevision > firstRevision, "reopening the same map starts a fresh source generation");
});

test("actual Fauna reset reopens its default setup while Flora reset retains its existing camera-only behavior", () => {
  const calls = [], scope = { activeCategoryMap: maps.CATEGORY_MAPS.fauna, officialWorkspace: "fauna", welcomeTopics: ["fauna"], openCategoryMap: (...args) => calls.push(args), categoryMode: "2d", applyCategoryLight() {}, mapRef: { current: { flyTo() { calls.push("camera"); } } }, motionDuration: () => 0, announce() {} };
  evaluate(callback("resetCategoryView"), scope)(); assert.deepEqual(calls[0], ["fauna", ["fauna"]]);
  evaluate(callback("resetCategoryView"), { ...scope, activeCategoryMap: maps.CATEGORY_MAPS.flora })(); assert.equal(calls.at(-1), "camera");
});

test("actual animal effect/handlers clear old imagery immediately, preserve opacity, reject stale events and clean up on leaving", () => {
  const map = recordingMap(), states = [], scope = { ...fauna, mapRef: { current: map }, styleReady: true, faunaOn: true, faunaYear: 2025, faunaRevision: 0, faunaOpacity: 0.75, faunaOpacityRef: { current: 0.75 }, faunaContextCleanupRef: { current: null }, setFaunaState: state => states.push(state) };
  scope.setFaunaYear = year => { scope.faunaYear = year; }; scope.setFaunaOpacity = opacity => { scope.faunaOpacity = opacity; };
  scope.setFaunaRevision = update => { scope.faunaRevision = update(scope.faunaRevision); }; scope.setFaunaOn = on => { scope.faunaOn = on; };
  const start = () => evaluate(effect("const cleanup = watchFaunaContext"), scope)();
  let stop = start(), id = fauna.faunaSourceId(2025); const stale = [...map.events.get("sourcedata")][0];
  assert.ok(map.getSource(id));
  evaluate(callback("changeFaunaOpacity"), scope)(0.4); evaluate(effect("id = faunaSourceId"), scope)(); assert.equal(map.getLayer(id).paint["raster-opacity"], 0.4);
  map.viewport([-125, 44, -120, 49], "resize"); assert.equal(states.at(-1), "outside");
  evaluate(callback("changeFaunaYear"), scope)(2024); assert.equal(map.getSource(id), undefined, "old image is removed before the new year renders"); stop(); stop = start(); id = fauna.faunaSourceId(2024);
  stale({ sourceId: fauna.faunaSourceId(2025), tile: { state: "loaded" }, isSourceLoaded: true }); assert.equal(states.at(-1), "outside");
  assert.equal(timers.size, 0); map.viewport([-100, 37, -96, 39], "resize"); assert.equal(states.at(-1), "waiting");
  map.emit("error", { sourceId: id }); assert.equal(states.at(-1), "failed"); assert.equal(map.getLayer(id).layout.visibility, "none");
  evaluate(callback("retryFauna"), scope)(); assert.equal(map.getSource(id), undefined); stop(); stop = start(); id = fauna.faunaSourceId(2024, 1);
  assert.equal(map.getLayer(id).paint["raster-opacity"], 0.4); map.success(id, map.request(id)); assert.equal(states.at(-1), "settled");
  evaluate(callback("showFauna"), scope)(false); assert.equal(map.getSource(id), undefined); stop(); stop = start(); stop();
  assert.equal(Object.keys(map.sources).length, 0); for (const handlers of map.events.values()) assert.equal(handlers.size, 0); assert.equal(timers.size, 0);
});

test("Fauna dock controls animal year/opacity/retry and discoverable KDWP state independently of optional vegetation", async t => {
  const h = await componentHarness("app/category-map-dock.tsx", {}); t.after(() => h.dispose()); const calls = [];
  const props = { look: maps.CATEGORY_MAPS.fauna, mode: "2d", depth: 1, azimuth: 315, onMode() {}, onDepth() {}, onAzimuth() {}, onReset() {}, onLayers() {}, onClose() {},
    fauna: { on: true, year: 2025, years: fauna.FAUNA_YEARS, opacity: 0.75, failed: true, reading: fauna.faunaReading(2025, "failed") },
    onFauna: on => calls.push(["animals", on]), onFaunaYear: year => calls.push(["year", year]), onFaunaOpacity: opacity => calls.push(["opacity", opacity]), onFaunaRetry: () => calls.push(["retry"]),
    wildlifeAreas: { on: true, state: "partial", reading: "2 KDWP management-area features in the loaded response · partial coverage.", source: { title: "KDWP public wildlife areas", sourceUrl: "https://ksoutdoors.gov/Hunting/Where-to-Hunt-in-Kansas", freshness: "Provider-maintained public layer", legend: "Provider legend: green management-area fill", boundary: "Provider boundary limitation retained." }, retrievedAt: "2026-12-07T18:00:00.000Z", upstreamUpdatedAt: null, limitation: "1 feature withheld for invalid geometry, identifier or Kansas scope." }, onWildlifeAreas: on => calls.push(["areas", on]), onWildlifeAreasRetry: () => calls.push(["areas-retry"]),
    landCover: { on: false, reading: "NLCD 2021" }, onLandCover: on => calls.push(["cover", on]),
  };
  const tree = h.render(h.exports.CategoryMapDock, props), button = label => findNode(tree, node => node.type === "button" && node.props.children === label);
  button("Hide animal records").props.onClick(); findNode(tree, node => node.type === "select" && node.props.value === 2025).props.onChange({ target: { value: "2020" } });
  findNode(tree, node => node.type === "input" && node.props.type === "range" && node.props.value === 0.75).props.onChange({ target: { value: "0.4" } }); button("Retry animal records").props.onClick();
  button("Hide KDWP wildlife areas").props.onClick(); button("Retry KDWP areas").props.onClick(); button("Add vegetation context (NLCD 2021)").props.onClick();
  assert.deepEqual(calls, [["animals", false], ["year", 2020], ["opacity", 0.4], ["retry"], ["areas", false], ["areas-retry"], ["cover", true]]);
  assert.match(text(tree), /Uneven collecting effort/); assert.match(text(tree), /year of the reports is not the year of the areas/); assert.match(text(tree), /not actual animal habitat or presence/); assert.match(text(tree), /neighboring US states/);
  assert.ok(findNode(tree, node => node.type === "a" && node.props.href.includes("taxon_key=1&year=2025&country=US")));
  assert.match(text(tree), /Provider legend: green management-area fill/); assert.match(text(tree), /Provider boundary limitation retained/); assert.match(text(tree), /KDWP response retrieved 2026-12-07T18:00:00.000Z/);
  assert.match(text(tree), /1 feature withheld for invalid geometry, identifier or Kansas scope/);
  assert.match(text(tree), /Source freshness note: Provider-maintained public layer/);
  assert.match(text(tree), /Boundary update time unknown/);
  assert.doesNotMatch(text(tree), /current management areas|Source update 2026-12-07T18:00:00.000Z/);
  assert.ok(findNode(tree, node => node.props?.["data-state"] === "partial"));
  const updatedTree = h.render(h.exports.CategoryMapDock, { ...props, wildlifeAreas: { ...props.wildlifeAreas, upstreamUpdatedAt: "2024-06-01T12:00:00.000Z" } });
  assert.match(text(updatedTree), /Source update 2024-06-01T12:00:00.000Z/); assert.doesNotMatch(text(updatedTree), /Boundary update time unknown/);
  assert.match(text(updatedTree), /A source update is not a boundary survey date/); assert.match(text(updatedTree), /KDWP response retrieved 2026-12-07T18:00:00.000Z/);
  assert.ok(findNode(updatedTree, node => node.type === "time" && node.props.dateTime === "2024-06-01T12:00:00.000Z"));
  const floraTree = h.render(h.exports.CategoryMapDock, { ...props, look: maps.CATEGORY_MAPS.flora }); assert.doesNotMatch(text(floraTree), /Animal record year|Hide KDWP wildlife areas/);
  assert.match(page, /faunaOn && faunaState !== "failed" \? \[faunaKey\(faunaYear\)\]/, "animal key is separately wired and hidden on failure");
});

test("selected catalog counts the animal layer independently and KDWP counts read loaded features with partial metadata", () => {
  assert.deepEqual(topics.specialtyLayerTopics("fauna-records"), ["fauna", "ecology"]);
  assert.ok(topics.SPECIALTY_LAYER_CATALOG.some(entry => entry.id === "fauna-records"));
  const declaration = findAst(node => ts.isVariableDeclaration(node) && node.name.getText(ast) === "catalogEntries");
  const source = declaration.initializer.elements.find(node => ts.isObjectLiteralExpression(node) && node.getText(ast).includes('id: "fauna-records"')).getText(ast);
  const entry = evaluate(`(${source})`, { specialtyLayerTopics: topics.specialtyLayerTopics, faunaOn: true });
  assert.equal(entry.selected, true); assert.equal(topics.selectedCatalogCount([entry, { id: "kdwp-wildlife-areas", selected: true }]), 2);
  assert.equal(topics.layerEntryMatches(entry, "selected", "fauna", "animal"), true);
  assert.match(page, /hidden=\{!shownCatalogIds.has\("fauna-records"\)\}/);
  assert.match(page, /source: OFFICIAL_CONTEXT_BY_ID\["kdwp-wildlife-areas"\]/);
  assert.match(page, /officialPayloads\["kdwp-wildlife-areas"\]!\.data.features.length/);
  assert.match(page, /officialPayloads\["kdwp-wildlife-areas"\]!\.truncated/);
});

test("actual KDWP dock props preserve partial response metadata and count only loaded geometry", () => {
  const expression = findAst(node => ts.isJsxAttribute(node) && node.name.getText(ast) === "wildlifeAreas").initializer.expression.getText(ast);
  const id = "kdwp-wildlife-areas", source = { title: "Provider area title" };
  const payload = { data: { features: [{ id: 1 }, { id: 2 }] }, featureCount: 999, retrievedAt: "2026-12-07T18:00:00.000Z", upstreamUpdatedAt: null, truncated: false, limitation: "1 feature withheld for invalid geometry, identifier or Kansas scope." };
  const scope = { activeCategoryMap: maps.CATEGORY_MAPS.fauna, OFFICIAL_CONTEXT_BY_ID: { [id]: source }, officialPayloads: { [id]: payload }, officialVisibility: { [id]: true }, effectiveOfficialVisibility: { [id]: true }, officialStates: { [id]: "partial" } };
  const partial = evaluate(expression, scope);
  assert.equal(partial.source, source); assert.equal(partial.state, "partial"); assert.equal(partial.limitation, payload.limitation); assert.equal(partial.retrievedAt, payload.retrievedAt);
  assert.equal(partial.upstreamUpdatedAt, null);
  assert.match(partial.reading, /^2 KDWP management-area features in the loaded response · partial coverage; missing areas cannot be ruled out/);
  assert.doesNotMatch(partial.reading, /999|truncated|population|updated|[Cc]urrent/);
  payload.upstreamUpdatedAt = "2024-06-01T12:00:00.000Z";
  const updated = evaluate(expression, scope); assert.equal(updated.upstreamUpdatedAt, payload.upstreamUpdatedAt); assert.equal(updated.retrievedAt, payload.retrievedAt);
  scope.officialStates[id] = "ready"; payload.truncated = true;
  assert.match(evaluate(expression, scope).reading, /· truncated response; missing areas cannot be ruled out/);
  assert.doesNotMatch(evaluate(expression, scope).reading, /partial coverage/);
  scope.officialStates[id] = "empty"; payload.truncated = false; payload.data.features = [];
  assert.match(evaluate(expression, scope).reading, /^0 KDWP management-area features in the loaded response/);
  assert.doesNotMatch(evaluate(expression, scope).reading, /no wildlife|absence|complete coverage/i);
  scope.effectiveOfficialVisibility[id] = false; assert.equal(evaluate(expression, scope).state, "held"); assert.match(evaluate(expression, scope).reading, /Return to Present/);
  scope.officialVisibility[id] = false; assert.match(evaluate(expression, scope).reading, /hidden/);
  scope.activeCategoryMap = maps.CATEGORY_MAPS.flora; assert.equal(evaluate(expression, scope), undefined);
});

test("actual Fauna topic bar exposes animal tools and the independent source year in every tile state", () => {
  const source = findAst(node => ts.isJsxElement(node) && node.openingElement.attributes.properties.some(attribute => ts.isJsxAttribute(attribute) && attribute.name.getText(ast) === "className" && attribute.initializer?.text === "map-topic-bar")).getText(ast);
  const calls = [], scope = { welcomeTopics: ["fauna"], topicDefinition: topics.topicDefinition, toggleExplorerGuide() {}, setOfficialWorkspace() {}, setLayerCatalogView() {}, setStarterPanelOpen() {}, openAtlasPanel() {}, selectedMapLayerCount: 2, terrainCellsEnabled: false, faunaOn: true, faunaYear: 2025, faunaState: "settled", revealCategoryTool: (...args) => calls.push(args) };
  let tree = evaluateJsx(source, scope);
  const button = findNode(tree, node => node.type === "button" && node.props.children === "Wildlife tools"); assert.equal(button.props.type, "button"); button.props.onClick(); assert.deepEqual(calls, [["fauna", "animals"]]);
  const reading = result => findNode(result, node => node.props?.className === "map-topic-fauna-reading");
  assert.equal(reading(tree).props.role, "status"); assert.match(text(reading(tree)), /GBIF record year 2025 · tiles settled/);
  scope.faunaYear = 2018; scope.faunaState = "loading"; tree = evaluateJsx(source, scope); assert.match(text(reading(tree)), /GBIF record year 2018 · loading tiles/); assert.equal(reading(tree).props["data-state"], "loading");
  scope.faunaState = "outside"; tree = evaluateJsx(source, scope); assert.match(text(reading(tree)), /outside Kansas coverage/);
  scope.faunaState = "waiting"; tree = evaluateJsx(source, scope); assert.match(text(reading(tree)), /awaiting tiles/);
  scope.faunaState = "failed"; tree = evaluateJsx(source, scope); assert.match(text(reading(tree)), /2018 · unavailable · hidden/); assert.equal(reading(tree).props["data-state"], "failed");
  scope.faunaOn = false; tree = evaluateJsx(source, scope); assert.match(text(reading(tree)), /2018 · layer off/); assert.equal(reading(tree).props["data-state"], "off");
  scope.welcomeTopics = ["flora"]; tree = evaluateJsx(source, scope); assert.equal(reading(tree), undefined); assert.equal(findNode(tree, node => node.props?.className === "map-topic-fauna-tools"), undefined);
});
