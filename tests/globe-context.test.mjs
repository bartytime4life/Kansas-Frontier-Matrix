import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";

const source = await readFile(new URL("../app/globe-context.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const globe = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

test("globe releases regional navigation limits and repeated transitions restore them without drift", () => {
  let bounds = [[-104.8, 34.8], [-92, 42.2]], minZoom = 4;
  const mutations = [];
  const map = {
    jumpTo() {},
    getMaxBounds() { return bounds && { getWest: () => bounds[0][0], getSouth: () => bounds[0][1], getEast: () => bounds[1][0], getNorth: () => bounds[1][1] }; },
    getMinZoom: () => minZoom,
    setMaxBounds(value) { mutations.push("bounds"); bounds = value; },
    setMinZoom(value) { mutations.push("zoom"); minZoom = value; },
  };
  for (let i = 0; i < 3; i++) {
    globe.applyProjectionNavigationLimits(map, "globe");
    assert.equal(bounds, null); assert.equal(minZoom, 0);
    const count = mutations.length;
    globe.applyProjectionNavigationLimits(map, "globe");
    assert.equal(mutations.length, count);
    globe.applyProjectionNavigationLimits(map, "mercator");
    assert.deepEqual(bounds, [[-104.8, 34.8], [-92, 42.2]]); assert.equal(minZoom, 4);
  }
  const count = mutations.length;
  globe.applyProjectionNavigationLimits(map, "mercator");
  assert.equal(mutations.length, count);
});

test("camera navigation leases survive projection synchronization and restore after the last owner",()=>{
  let bounds={custom:true},minZoom=4,projection="mercator";const original=bounds,changes=[];
  const map={jumpTo(){},getMaxBounds:()=>bounds,getMinZoom:()=>minZoom,getProjection:()=>({type:projection}),setMaxBounds:value=>{bounds=value;changes.push("bounds");},setMinZoom:value=>{minZoom=value;changes.push("zoom");}};
  const first=globe.leaseProjectionNavigation(map),second=globe.leaseProjectionNavigation(map);
  assert.equal(bounds,null);assert.equal(minZoom,0);const count=changes.length;
  globe.applyProjectionNavigationLimits(map,"mercator");assert.equal(changes.length,count,"routine projection synchronization respects camera ownership");
  first();first();assert.equal(bounds,null);assert.equal(minZoom,0,"one owner remains after repeated cleanup of the other");
  second();assert.equal(bounds,original);assert.equal(minZoom,4);const restored=changes.length;second();assert.equal(changes.length,restored);
  const leaving=globe.leaseProjectionNavigation(map);projection="globe";globe.applyProjectionNavigationLimits(map,"globe");leaving();assert.equal(bounds,null);assert.equal(minZoom,0,"globe selection wins over the old regional limits");
  const returning=globe.leaseProjectionNavigation(map);projection="mercator";globe.applyProjectionNavigationLimits(map,"mercator");returning();assert.deepEqual(bounds,globe.REGIONAL_NAVIGATION_BOUNDS);assert.equal(minZoom,4);
});

test("camera readings use observed renderer values and fail closed when they cannot be read", () => {
  const map = {
    getCenter: () => ({ lng: 261.62, lat: 38.48 }), getZoom: () => .6,
    getBearing: () => 18.2, getPitch: () => 0, getProjection: () => ({ type: "globe" }),
    isStyleLoaded: () => true, areTilesLoaded: () => false,
  };
  const reading = globe.readGlobeCamera(map, new Date("2026-09-24T23:00:00Z"));
  assert.ok(Math.abs(reading.longitude - -98.38) < .000001);
  assert.equal(reading.latitude, 38.48); assert.equal(reading.zoom, .6);
  assert.equal(reading.projection, "globe"); assert.equal(reading.tilesLoaded, false);
  assert.equal(reading.sampledAt, "2026-09-24T23:00:00.000Z");
  assert.equal("altitude" in reading, false);
  assert.equal(globe.readGlobeCamera({ ...map, getZoom: () => NaN }), null);
  assert.equal(globe.readGlobeCamera({ ...map, getCenter: () => ({ lng: 0, lat: 91 }) }), null);
  assert.equal(globe.readGlobeCamera({ ...map, getProjection() { throw new Error("style missing"); } }), null);
  assert.equal(globe.readGlobeCamera({ ...map, getProjection: () => undefined }).projection, "mercator");
  assert.equal(globe.readGlobeCamera({ ...map, getProjection: () => ({ type: "unknown" }) }).projection, "unknown");
});

test("globe viewpoints remain distinct while Earth Engine opens installed map layers", async () => {
  assert.ok(globe.GLOBE_VIEWPOINTS.earth.zoom < globe.GLOBE_VIEWPOINTS.continent.zoom);
  assert.ok(globe.GLOBE_VIEWPOINTS.continent.zoom < globe.GLOBE_VIEWPOINTS.kansas.zoom);
  for (const preset of Object.values(globe.GLOBE_VIEWPOINTS)) {
    assert.equal(preset.pitch, 0); assert.equal(preset.bearing, 0);
  }
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile('page.tsx', page, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  let choose, onClick;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'chooseMapMenuRepresentation') choose = node.initializer.getText(ast);
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(ast) === 'button'
      && node.children.some(child => ts.isJsxElement(child) && child.openingElement.tagName.getText(ast) === 'b' && child.children.some(text => ts.isJsxText(text) && text.text === 'Globe'))) {
      onClick = node.openingElement.attributes.properties.find(attr => attr.name?.getText(ast) === 'onClick').initializer.expression.getText(ast);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast); assert.ok(choose); assert.ok(onClick);
  const javascript = text => ts.transpileModule(text, {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  for (const mapUtilityView of ['compare', 'scene']) {
    const calls = [];
    const chooseMapMenuRepresentation = new Function('mapUtilityView', 'setUndergroundOpen', 'setMapUtilityOpen', 'activateMapRepresentation', javascript(`return ${choose};`))(
      mapUtilityView, value => calls.push(['underground', value]), value => calls.push(['utility', value]), value => calls.push(['mode', value]));
    new Function('chooseMapMenuRepresentation', javascript(`return ${onClick};`))(chooseMapMenuRepresentation)();
    assert.deepEqual(calls, [['underground', false], ...(mapUtilityView === 'compare' ? [['utility', false]] : []), ['mode', 'globe']]);
  }
  assert.match(page, /const openEarthEngineLayers = useCallback/);
  assert.match(page, /setPendingCatalogTarget\("earth-engine-context-controls"\)/);
  assert.doesNotMatch(page, /<EarthEngineGlobe/);
  assert.match(page, /restoringGlobe \? 0 : 4/);
});

test("globe cue sizing is continuous and returns to full size at close view", () => {
  assert.equal(globe.globeOverviewSizeScale(0), 0);
  assert.ok(globe.globeOverviewSizeScale(2) < globe.globeOverviewSizeScale(4));
  assert.ok(globe.globeOverviewSizeScale(4) < globe.globeOverviewSizeScale(5.45));
  assert.ok(globe.globeOverviewSizeScale(5.45) < globe.globeOverviewSizeScale(10));
  assert.equal(globe.globeOverviewSizeScale(10), 1);
  assert.equal(globe.globeOverviewSizeScale(18), 1);
  const paint = globe.globeOverviewPaintSize(["interpolate", ["linear"], ["zoom"], 4, 20, 10, 34]);
  assert.deepEqual(paint.slice(0, 9), ["interpolate", ["linear"], ["zoom"], 0, 0, 2, 1.6, 4, 4.4]);
  assert.deepEqual(paint.slice(-2), [10, 34]);
  const style = {
    version: 8,
    sources: { sample: { type: "geojson", data: { type: "FeatureCollection", features: [] } } },
    layers: [{ id: "sample", type: "circle", source: "sample", paint: {
      "circle-radius": globe.globeOverviewPaintSize(["interpolate", ["linear"], ["zoom"], 4, ["+", 7, ["get", "magnitude"]], 10, ["+", 12, ["get", "magnitude"]]]),
      "circle-stroke-width": globe.globeOverviewPaintSize(["case", ["get", "selected"], 3.4, 1.4]),
    } }],
  };
  assert.deepEqual(validateStyleMin(style).map((error) => error.message), []);
  assert.equal(globe.onVisibleGlobeHemisphere({ lng: -98, lat: 39 }, [-97, 39]), true);
  assert.equal(globe.onVisibleGlobeHemisphere({ lng: 82, lat: 39 }, [-97, 39]), false);
});

test("whole-Earth perspective fit follows latitude, aspect and vertical FOV", () => {
  for (const [w, h] of [[390, 844], [844, 390], [1920, 1080], [1024, 1024]]) {
    for (const lat of [0, 37, 39, 41, -39]) for (const fov of [36, 42, 50]) {
      const z = globe.earthFrameZoom(w, h, lat, fov);
      const r = 512 * 2 ** z / (2 * Math.PI * Math.cos(lat * Math.PI / 180));
      const f = h / (2 * Math.tan(fov * Math.PI / 360));
      const projected = f * Math.tan(Math.asin(r / (r + f)));
      assert.ok(Math.abs(projected - Math.min(w, h) * 0.4) < 1e-7);
    }
  }
  assert.equal(globe.earthFrameZoom(0, 844, 39, 42), globe.GLOBE_VIEWPOINTS.earth.zoom);
  assert.equal(globe.earthFrameZoom(320, 640, NaN, 42), globe.GLOBE_VIEWPOINTS.earth.zoom);
  assert.equal(globe.earthFrameZoom(100, 100, 39, 42), 0);
});

test("scale travel is reversible and bounded across camera distances", () => {
  assert.ok(globe.scaleTravelMs(18, 1) > globe.scaleTravelMs(6, 1));
  assert.equal(globe.scaleTravelMs(17, 1), globe.scaleTravelMs(1, 17));
  assert.equal(globe.scaleTravelMs(30, 0), 6000);
  assert.equal(globe.scaleTravelMs(NaN, 0), 420);
  for (let i = 1; i <= 100; i++) {
    const x = i / 100;
    assert.ok(globe.scaleTravelEase(x) >= globe.scaleTravelEase(x - 0.01));
    assert.ok(Math.abs(globe.scaleTravelEase(x) + globe.scaleTravelEase(1 - x) - 1) < 1e-12);
  }
});

test("only a finished projection approach can change representation", () => {
  const region = { center: [-98.3, 38.5], zoom: 16, bearing: 23, pitch: 65 };
  for (const returning of [false, true]) for (const end of ["stop", "remove", "finish"]) {
    const listeners = new Map();
    let options, commits = 0;
    const map = {
      getZoom: () => returning ? 1 : 16, getPitch: () => returning ? 0 : 65,
      once: (name, fn) => listeners.set(name, fn),
      off: (name, fn) => { if (listeners.get(name) === fn) listeners.delete(name); },
      easeTo: (next) => { options = next; },
    };
    assert.equal(globe.approachProjectionChange(map, returning, region, () => commits++), true);
    assert.deepEqual(options.center, region.center);
    assert.equal(options.zoom, returning ? 16 : 9);
    assert.equal(options.pitch, 0);
    assert.equal(options.essential, false);
    options.easing(end === "finish" ? 1 : 0.8);
    const event = end === "remove" ? "remove" : "moveend";
    const callback = listeners.get(event);
    listeners.delete(event);
    callback();
    assert.equal(commits, end === "finish" ? 1 : 0);
    assert.equal(listeners.size, 0);
  }
});
