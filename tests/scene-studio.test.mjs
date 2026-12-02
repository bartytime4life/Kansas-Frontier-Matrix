import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const toUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const studioSource = await read("app/scene-studio.ts");
const studioUrl = toUrl(transpile(studioSource));
const studio = await import(studioUrl);
const curtainUrl = toUrl(transpile(await read("app/aurora-curtain-layer.ts")));
const curtain = await import(curtainUrl);
const solarUrl = toUrl(`export const solarPositionAt = () => ({ azimuthDegrees: 310, elevationDegrees: -20 });`);
const effectsUrl = toUrl(transpile((await read("app/scene-effects.ts"))
  .replace('"./aurora-curtain-layer"', JSON.stringify(curtainUrl))
  .replace('"./daylight-layer"', JSON.stringify(solarUrl))
  .replace('"./kansas-orientation"', JSON.stringify(toUrl(transpile(await read("app/kansas-orientation.ts")))))
  .replace('"./terrain-relief-style"', JSON.stringify(toUrl(transpile(await read("app/terrain-relief-style.ts")))))));
const effects = await import(effectsUrl);

test("recipes coordinate presentation without enabling DEMs, camera changes or provider layers", () => {
  for (const relief2d of [false, true]) for (const stars of [false, true]) {
    const input = { ...effects.DEFAULT_SCENE_EFFECTS, relief2d, stars, buildings: false, curtain: false, sunSync: true };
    for (const id of Object.keys(studio.SCENE_RECIPES)) {
      const before = structuredClone(input);
      const next = studio.sceneRecipePresentation(id, input);
      assert.deepEqual(input, before, "no in-place mutations");
      assert.equal(next.settings.relief2d, relief2d, "no additional DEM choice");
      assert.equal(next.settings.stars, stars, "every recipe retains the independent night-sky choice");
      for (const key of ["buildings", "curtain"]) assert.equal(next.settings[key], false, "opted-out effects remain off");
      assert.deepEqual(Object.keys(next).sort(), ["atmosphere", "azimuth", "settings"], "only existing presentation state changes");
      assert.equal(studio.matchingSceneRecipe(next), id);
      assert.equal(studio.matchingSceneRecipe({ ...next, azimuth: next.azimuth + 1 }), null, "manual light changes produce Custom");
      assert.equal(studio.matchingSceneRecipe({ ...next, settings: { ...next.settings, sunSync: true } }), null, "sun overrides cannot claim a recipe");
      assert.equal(studio.matchingSceneRecipe({ ...next, settings: { ...next.settings, cinematic: !next.settings.cinematic } }), null);
    }
  }
});

function cameraMap() {
  const state = { pitch: 35, bearing: -15, fieldOfView: 36, center: [-98, 38], zoom: 8 };
  const calls = [];
  return { state, calls,
    getPitch: () => state.pitch, getBearing: () => state.bearing,
    getVerticalFieldOfView: () => state.fieldOfView, getMaxPitch: () => 60,
    stop: () => calls.push(["stop"]),
    setVerticalFieldOfView: (value) => { calls.push(["fov", value]); state.fieldOfView = value; },
    easeTo: (value) => { calls.push(["camera", value]); state.pitch = value.pitch; state.bearing = value.bearing; },
  };
}

test("camera callbacks interrupt automation before bounded pose/lens changes and preserve location/zoom", () => {
  const map = cameraMap();
  const options = { view: "tilted", reducedMotion: false, interrupt: () => map.calls.push(["interrupt"]) };
  const changed = studio.applySceneComposition(map, { pitch: 100, bearing: 405, fieldOfView: 90 }, options);
  assert.equal(map.calls[0][0], "interrupt");
  assert.deepEqual(changed, { pitch: 60, bearing: 45, fieldOfView: 60 });
  assert.deepEqual(map.state.center, [-98, 38]);
  assert.equal(map.state.zoom, 8);
  assert.deepEqual(map.calls.at(-1), ["camera", { pitch: 60, bearing: 45, duration: 0, essential: false }]);
  map.calls.length = 0;
  studio.applySceneComposition(map, { fieldOfView: 20 }, options);
  assert.equal(map.calls.some(([kind]) => kind === "camera"), false, "lens does not rewrite pose");
  assert.equal(map.state.pitch, 60);
  assert.equal(map.state.bearing, 45);
  for (const reducedMotion of [false, true]) {
    studio.applySceneComposition(map, studio.compositionDefaults("tilted"), { ...options, reducedMotion, reset: true });
    assert.equal(map.calls.at(-1)[1].duration, reducedMotion ? 0 : 300);
    assert.deepEqual(map.state, { center: [-98, 38], zoom: 8, ...studio.compositionDefaults("tilted") });
  }
});

test("camera controls tolerate invalid values, retain real restored values and keep globe tilt level", () => {
  const map = cameraMap();
  const options = { view: "terrain", reducedMotion: true, interrupt() {} };
  assert.deepEqual(studio.applySceneComposition(map, { pitch: NaN, fieldOfView: Infinity }, options), { pitch: 35, bearing: -15, fieldOfView: 36 });
  map.state.pitch = 22; map.state.bearing = 280; map.state.fieldOfView = 48;
  assert.deepEqual(studio.readSceneComposition(map), { pitch: 22, bearing: -80, fieldOfView: 48 }, "reads actual drag or snapshot state");
  studio.applySceneComposition(map, { pitch: 50 }, { ...options, view: "globe" });
  assert.equal(map.state.pitch, 0);
});

// Execute the actual renderer environment callback, with real scene-effect
// helpers, without importing unrelated source/network modules from map-runtime.
async function environmentCallback() {
  const source = await read("app/map-runtime.ts");
  const tree = ts.createSourceFile("runtime.ts", source, ts.ScriptTarget.Latest, true);
  const statement = (name) => tree.statements.find((node) => ts.isVariableStatement(node) && node.declarationList.declarations.some((decl) => decl.name.getText(tree) === name)).getText(tree).replace(/^export /, "");
  const code = transpile(`${statement("SCENE_SKIES")}\n${statement("applySceneEnvironment")}`);
  return new Function("effects", `const { effectiveSceneLight, registerCurtainLight, sceneEffectsFor, CINEMATIC_SKIES, GLOBE_ATMOSPHERE_BLEND, CINEMATIC_LIGHT_COLOR, CINEMATIC_LIGHT_INTENSITY } = effects; ${code}; return applySceneEnvironment;`)(effects);
}

function curtainHarness() {
  const counts = { buffers: 0, programs: 0, vaos: 0, uploads: 0, paints: 0, draws: 0, frames: 0 };
  const uniforms = {};
  const gl = new Proxy({}, { get(_target, name) {
    if (name === "createBuffer") return () => { counts.buffers++; return {}; };
    if (name === "createProgram") return () => { counts.programs++; return {}; };
    if (name === "createVertexArray") return () => { counts.vaos++; return {}; };
    if (name === "bufferData" || name === "bufferSubData") return () => { counts.uploads++; };
    if (name === "getUniformLocation") return (_program, uniform) => uniform;
    if (name === "uniform3fv") return (uniform, value) => { uniforms[uniform] = [...value]; };
    if (name === "uniform1f") return (uniform, value) => { uniforms[uniform] = value; };
    if (name === "getShaderParameter" || name === "getProgramParameter") return () => true;
    if (name === "getAttribLocation") return () => 0;
    if (name === "drawArrays") return () => { counts.draws++; };
    return () => ({});
  } });
  let layer;
  let visibility;
  const map = {
    on() {}, off() {}, getTerrain: () => null, getZoom: () => 6, getCenter: () => ({ lng: -98, lat: 38 }),
    getPitch: () => 55, getProjection: () => ({ type: "mercator" }), getStyle: () => ({ layers: [] }),
    getBounds: () => ({ getWest: () => -103, getEast: () => -94, getSouth: () => 36, getNorth: () => 41 }),
    setSky() {}, setLight() {}, triggerRepaint: () => { counts.paints++; },
    getLayer: () => layer,
    addLayer: (next) => { layer = next; layer.onAdd(map, gl); },
    removeLayer: () => { layer.onRemove(map, gl); layer = undefined; },
    getLayoutProperty: () => visibility, setLayoutProperty: (_id, _key, value) => { visibility = value; },
  };
  const frame = { getProjectionData:()=>({mainMatrix:[],fallbackMatrix:[],tileMercatorCoords:[0,0,1/8192,1/8192],clippingPlane:[0,0,0,0],projectionTransition:0}), shaderData: { variantName: "mercator",vertexShaderPrelude:"",define:"" }, modelViewProjectionMatrix: [] };
  return { map, gl, counts, uniforms, render: () => { counts.frames++; layer.render(gl, frame); } };
}

test("real lighting updates replace curtain uniforms in place, including sun sync, with no new GPU work or loop", async (t) => {
  t.mock.method(performance, "now", () => 1000);
  const environment = await environmentCallback();
  const h = curtainHarness();
  effects.setCurtainShimmer(false);
  effects.registerSceneEffects(h.map, effects.DEFAULT_SCENE_EFFECTS);
  environment(h.map, "clear", 210);
  effects.syncBorderCurtain(h.map, false);
  h.render();
  const layer = h.map.getLayer();
  const resources = [h.counts.buffers, h.counts.programs, h.counts.vaos, h.counts.uploads];
  for (const preset of ["dusk", "night", "clear"]) {
    environment(h.map, preset, 210);
    effects.syncBorderCurtain(h.map, false);
    h.render();
    assert.equal(h.map.getLayer(), layer);
    assert.deepEqual(h.uniforms.u_foot, curtain.CURTAIN_PALETTES[preset].foot);
    assert.deepEqual(h.uniforms.u_crest, curtain.CURTAIN_PALETTES[preset].crest);
    assert.equal(h.uniforms.u_time, 0, "paused shimmer stays paused through palette changes");
    assert.deepEqual([h.counts.buffers, h.counts.programs, h.counts.vaos, h.counts.uploads], resources);
  }
  effects.registerSceneEffects(h.map, { ...effects.DEFAULT_SCENE_EFFECTS, sunSync: true });
  environment(h.map, "dusk", 210);
  h.render();
  assert.deepEqual(h.uniforms.u_foot, curtain.CURTAIN_PALETTES.night.foot, "computed night fill overrides manual dusk");
  assert.equal(h.counts.paints, 0, "palette adds no repaint request");
  assert.equal(h.counts.draws, h.counts.frames, "one draw per existing frame");
  effects.syncBorderCurtain(h.map, true);
  assert.equal(h.map.getLayoutProperty(), "none", "Battery saver remains authoritative");
});

async function controlsModule(forceOpen = false) {
  const drawingUrl = toUrl(transpile(await read("app/terrain-drawing.ts")));
  const surfaceUrl = toUrl(transpile((await read("app/terrain-surface.ts")).replace('"./terrain-drawing"', JSON.stringify(drawingUrl))));
  // Element-tree tests execute the real component callbacks; only React's
  // render lifecycle hook is replaced to avoid bringing a DOM into Node tests.
  const hooks = toUrl(("let next = 0; export const useId = () => `studio-${++next}`; export const useState = () => [false, () => {}]; export const useEffect = () => {}; export const useRef = () => ({current:null});").replace("[false,", "[" + forceOpen + ","));
  const source = (await read("app/scene-effects-controls.tsx")).replace('"./terrain-surface"', JSON.stringify(surfaceUrl))
    .replace('"react"', JSON.stringify(hooks)).replace('"./scene-effects"', JSON.stringify(effectsUrl)).replace('"./scene-studio"', JSON.stringify(studioUrl));
  return import(toUrl(transpile(source).replace('"react/jsx-runtime"', JSON.stringify(pathToFileURL(require.resolve("react/jsx-runtime")).href))));
}
const descendants = (node) => !node || typeof node !== "object" ? [] : typeof node.type === "function" ? descendants(node.type(node.props)) : [node, ...[node.props?.children].flat(Infinity).flatMap(descendants)];

test("real controls dispatch recipe, light and camera changes; repeated panels have unique labels", async () => {
  const { SceneEffectsControls } = await controlsModule();
  const changes = [];
  const props = { settings: effects.DEFAULT_SCENE_EFFECTS, light: null, efficient: false, reducedMotion: false, flyoverActive: false, view: "tilted", presentation: { atmosphere: "night", azimuth: 210 }, camera: { pitch: 25, bearing: -22, fieldOfView: 44 }, cameraReady: true,
    onRecipe: (value) => changes.push(["recipe", value]), onLight: (value) => changes.push(["light", value]), onCamera: (...value) => changes.push(["camera", ...value]), onChange: (value) => changes.push(["effects", value]), onFlyover() {} };
  const first = descendants(SceneEffectsControls(props));
  first.find((node) => node.props?.["data-look"] === "golden").props.onClick();
  first.find((node) => node.props?.id?.endsWith("-light")).props.onChange({ target: { value: "260" } });
  for (const [id, value] of [["tilt", "50"], ["lens", "25"], ["bearing", "90"]]) first.find((node) => node.props?.id?.endsWith(`-${id}`)).props.onChange({ target: { value } });
  first.find((node) => node.type === "button" && node.props?.title?.includes("Keeps location")).props.onClick();
  assert.deepEqual(changes, [["recipe", "golden"], ["light", { atmosphere: "night", azimuth: 260 }], ["camera", { pitch: 50 }], ["camera", { fieldOfView: 25 }], ["camera", { bearing: 90 }], ["camera", studio.compositionDefaults("tilted"), true]]);
  const second = descendants(SceneEffectsControls(props));
  const ids = [...first, ...second].map((node) => node.props?.id).filter(Boolean);
  assert.equal(ids.length, new Set(ids).size, "all repeated controls use unique IDs");
  for (const node of first.filter((node) => node.props?.htmlFor)) assert.ok(ids.includes(node.props.htmlFor));
  assert.equal(first.find((node) => node.props?.id?.endsWith("-tilt")).props.max, 60);
  const globe = descendants(SceneEffectsControls({ ...props, view: "globe", reducedMotion: true, settings: { ...props.settings, sunSync: true } }));
  assert.equal(globe.find((node) => node.props?.id?.endsWith("-tilt")).props.disabled, true);
  assert.equal(globe.find((node) => node.props?.id?.endsWith("-light")).props.disabled, true);
  assert.equal(globe.find((node) => node.props?.className === "scene-effects-flyover").props.disabled, true);
  let stopped = 0;
  first[0].props.onPointerDown({ stopPropagation() { stopped++; } });
  first[0].props.onClick({ stopPropagation() { stopped++; } });
  assert.equal(stopped, 2, "controls do not leak pointer/click actions onto map features");
});

test("the merged studio retains the real night-sky toggle, catalog copy and Battery saver state", async () => {
  const { SceneEffectsControls } = await controlsModule();
  const textOf = (node) => Array.isArray(node) ? node.map(textOf).join("") : typeof node === "string" || typeof node === "number" ? String(node) : node && typeof node === "object" ? textOf(node.props?.children) : "";
  for (const efficient of [false, true]) for (const stars of [false, true]) {
    const changes = [];
    const settings = { ...effects.DEFAULT_SCENE_EFFECTS, relief2d: false, stars };
    const props = { settings, light: null, efficient, reducedMotion: false, flyoverActive: false, view: "terrain", presentation: { atmosphere: "night", azimuth: 225 }, camera: { pitch: 48, bearing: 0, fieldOfView: 44 }, cameraReady: true, onRecipe() {}, onLight() {}, onCamera() {}, onFlyover() {}, onChange: (value) => changes.push(value) };
    const tree = SceneEffectsControls(props), nodes = descendants(tree);
    const label = nodes.find((node) => node.type === "label" && textOf(node).includes("Real night sky"));
    assert.ok(label);
    assert.equal(label.props["data-held"], efficient && stars || undefined);
    assert.ok(textOf(label).includes(efficient && stars ? "Paused while Battery saver is on" : "Hipparcos stars where they are right now"));
    assert.ok(textOf(label).includes(!stars ? "Off" : efficient ? "Paused · Battery saver" : "Needs a dark sky and a tilted horizon"));
    assert.ok(textOf(tree).includes("Stars are placed from the Hipparcos-based catalog for the current time; the Milky Way and Sun glow are illustrative."));
    const toggle = descendants(label).find((node) => node.type === "input");
    assert.equal(toggle.props.checked, stars);
    toggle.props.onChange();
    assert.deepEqual(changes, [{ ...settings, stars: !stars }], "only the selected effect changes");
  }
});

test("merged curtain, star and water callback shares bounded repaint timing and respects hidden, reduced-motion and efficient guards", async () => {
  const tree = ts.createSourceFile("page.tsx", await read("app/page.tsx"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const matches = [];
  const walk = (node) => { if (ts.isCallExpression(node) && node.expression.getText(tree) === "useEffect" && node.arguments[0]?.getText(tree).includes("setNightSkyTwinkle(twinkle)")) matches.push(node); ts.forEachChild(node, walk); };
  walk(tree); assert.equal(matches.length, 1, "one shared shimmer/twinkle loop");
  const code = transpile(`const effect = ${matches[0].arguments[0].getText(tree)};`);
  for (const mode of ["twinkle", "curtain", "water", "off", "reduced", "efficient", "loading"]) {
    let paints = 0, nextFrame = 0, waterChecks = 0;
    const frames = new Map(), listeners = new Map(), shimmer = [], twinkle = [], flow = [];
    const context = {
      mapRef: { current: { triggerRepaint() { paints += 1; } } }, runtime: { kind: mode === "loading" ? "loading" : "ready" },
      primaryWorkspace: "map", guideOpen: false,
      dynamicEffects: true, reducedMotion: mode === "reduced", renderQuality: "auto", browserRenderBudget: () => ({ efficient: mode === "efficient" }),
      sceneEffects: { curtain: mode === "curtain", stars: mode !== "curtain" && mode !== "off" && mode !== "water", waterFlow: mode === "water" },
      setCurtainShimmer: (value) => shimmer.push(value), setNightSkyTwinkle: (value) => twinkle.push(value), curtainIsVisible: () => true, nightSkyIsTwinkling: () => true,
      setWaterFlowMotion: (value) => flow.push(value), setFireDetectionMotion: () => {}, waterFlowIsAnimating: () => { waterChecks++; return mode === "water"; },
      document: {
        hidden: false,
        addEventListener: (type, callback) => listeners.set(type, callback),
        removeEventListener: (type, callback) => { if (listeners.get(type) === callback) listeners.delete(type); },
      }, window: { requestAnimationFrame(callback) { const id = ++nextFrame; frames.set(id, callback); return id; }, cancelAnimationFrame(id) { frames.delete(id); } },
    };
    const cleanup = new Function(...Object.keys(context), `${code}; return effect;`)(...Object.values(context))();
    const moving = mode === "twinkle" || mode === "curtain" || mode === "water";
    assert.deepEqual(shimmer, [mode === "curtain"]); assert.deepEqual(twinkle, [mode === "twinkle"]); assert.deepEqual(flow, [mode === "water"]);
    assert.equal(frames.size, moving ? 1 : 0);
    if (!moving) continue;
    const tick = (now) => { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(now); };
    if (mode === "water") {
      tick(33); tick(66); tick(80);
      assert.equal(paints, 2, "flowing water repaints at most once per 33 ms");
    } else {
      tick(66); tick(100); tick(132);
      assert.equal(paints, 2, "at most one repaint per66ms");
    }
    const heldCallback = frames.values().next().value;
    const observedWaterChecks = waterChecks;
    context.document.hidden = true;
    listeners.get("visibilitychange")?.();
    assert.equal(frames.size, 0, "hiding the document cancels scheduled work");
    heldCallback(200);
    assert.equal(waterChecks, observedWaterChecks, "a hidden frame does not inspect the renderer");
    assert.equal(paints, 2);
    context.document.hidden = false;
    listeners.get("visibilitychange")();
    listeners.get("visibilitychange")();
    assert.equal(frames.size, 1, "visibility notifications resume exactly one frame");
    tick(266);
    assert.equal(paints, 3);
    cleanup(); assert.equal(frames.size, 0); assert.equal(listeners.size, 0); assert.equal(shimmer.at(-1), false); assert.equal(twinkle.at(-1), false); assert.equal(flow.at(-1), false);
  }
});

test("shared decorative repaint pauses behind workspaces and welcome, then resumes one loop with preferences intact", async () => {
  const tree = ts.createSourceFile("page.tsx", await read("app/page.tsx"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let effectCall;
  const walk = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(tree) === "useEffect" && node.arguments[0]?.getText(tree).includes("setNightSkyTwinkle(twinkle)")) effectCall = node.getText(tree);
    ts.forEachChild(node, walk);
  };
  walk(tree); assert.ok(effectCall);
  for (const effect of ["curtain", "stars", "waterFlow"]) {
    const frames = new Map(), clocks = {}, settings = Object.freeze({ curtain: effect === "curtain", stars: effect === "stars", waterFlow: effect === "waterFlow" });
    let paints = 0, serial = 0, previous, cleanup;
    const context = {
      mapRef: { current: { triggerRepaint() { paints++; } } }, runtime: { kind: "ready" },
      primaryWorkspace: "map", guideOpen: false, dynamicEffects: true, reducedMotion: false,
      renderQuality: "auto", browserRenderBudget: () => ({ efficient: false }), sceneEffects: settings,
      setCurtainShimmer: value => { clocks.curtain = value; }, setNightSkyTwinkle: value => { clocks.stars = value; }, setWaterFlowMotion: value => { clocks.waterFlow = value; },
      curtainIsVisible: () => true, nightSkyIsTwinkling: () => true, waterFlowIsAnimating: () => true,
      document: { hidden: false, addEventListener() {}, removeEventListener() {} }, window: {
        requestAnimationFrame(callback) { frames.set(++serial, callback); return serial; }, cancelAnimationFrame(id) { frames.delete(id); },
      },
      // Run the real dependency list as well as the callback: return-to-map must
      // restart the clock even when all renderer and preference inputs are stable.
      useEffect(callback, dependencies) {
        if (!previous || dependencies.some((value, index) => !Object.is(value, previous[index]))) {
          cleanup?.(); cleanup = callback(); previous = dependencies;
        }
      },
    };
    const render = (workspace, guide) => {
      context.primaryWorkspace = workspace; context.guideOpen = guide;
      new Function(...Object.keys(context), transpile(effectCall))(...Object.values(context));
    };
    const tick = timestamp => { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(timestamp); };
    render("map", false); assert.equal(frames.size, 1); tick(66); assert.equal(paints, 1);
    for (const [workspace, guide] of [["reports", false], ["stories", false], ["map", true], ["map", null]]) {
      render(workspace, guide);
      assert.equal(frames.size, 0, `${effect}: ${workspace}/${guide} must cancel covered-map animation`);
      assert.deepEqual(clocks, { curtain: false, stars: false, waterFlow: false });
      assert.equal(paints, 1, "changing covered workspaces never repaints the map");
    }
    render("map", false); assert.equal(frames.size, 1); assert.equal(clocks[effect], true);
    render("map", false); assert.equal(frames.size, 1, "an unchanged render cannot create another clock");
    tick(132); assert.equal(paints, 2, "returning to the map resumes the chosen effect");
    assert.equal(context.sceneEffects, settings, "presentation pause does not alter the user's preferences");
    cleanup(); assert.equal(frames.size, 0);
  }
});


test("station halos stop behind the guide and resume with their settings", async () => {
  const tree = ts.createSourceFile("page.tsx", await read("app/page.tsx"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let effectCall;
  const walk = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(tree) === "useEffect"
      && node.arguments[0]?.getText(tree).includes("const emphasizeWaterStations")) effectCall = node.getText(tree);
    ts.forEachChild(node, walk);
  };
  walk(tree);
  assert.ok(effectCall);
  const frames = new Map(), listeners = new Map(), samples = [];
  const map = { isMoving: () => false, getLayer: () => true, getPaintProperty: () => null, setPaintProperty() {} };
  const visible = { "usgs-streamflow": true };
  let serial = 0, previous, cleanup;
  const context = {
    mapRef: { current: map }, styleGenerationReadyRef: { current: true }, styleReady: true,
    buildYearCurrent: true, temporalQuery: { frame: 2026 }, OFFICIAL_CONTEXT_PRESENT_FRAME: 2026,
    primaryWorkspace: "map", guideOpen: false, runtime: { kind: "ready" },
    projection: "mercator", dynamicEffects: true, reducedMotion: false, renderQuality: "auto",
    browserRenderBudget: () => ({ efficient: false }), officialVisibility: visible, officialOpacityRef: { current: {} },
    OFFICIAL_CONTEXT_BY_ID: Object.fromEntries(["usgs-streamflow", "noaa-nwps-gauges"]
      .map(id => [id, { layerIds: [id], defaultOpacity: 1 }])),
    opacity: {}, visibility: {}, applyDynamicMapEffects(_map, _timestamp, _opacity, active) { samples.push(active); },
    runMapMutation(_label, action) { action(); return true; },
    document: { hidden: false, addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: (type) => listeners.delete(type) },
    window: { requestAnimationFrame(fn) { frames.set(++serial, fn); return serial; }, cancelAnimationFrame(id) { frames.delete(id); } },
    useEffect(callback, dependencies) {
      if (!previous || dependencies.some((value, index) => !Object.is(value, previous[index]))) {
        cleanup?.(); cleanup = callback(); previous = dependencies;
      }
    },
  };
  const evaluate = new Function(...Object.keys(context), transpile(effectCall));
  const render = (guide) => { context.guideOpen = guide; evaluate(...Object.values(context)); };
  const tick = (timestamp) => { const [id, callback] = frames.entries().next().value; frames.delete(id); callback(timestamp); };
  render(false);
  tick(80);
  assert.equal(samples.at(-1), true);
  render(true);
  assert.equal(frames.size, 0, "guide coverage cancels pulse work");
  assert.equal(samples.at(-1), false, "the covered map retains the static source symbols");
  assert.equal(listeners.size, 0);
  render(null);
  assert.equal(frames.size, 0, "unresolved guide state also holds pulse work");
  render(false);
  assert.equal(frames.size, 1);
  tick(160);
  assert.equal(samples.at(-1), true);
  assert.equal(context.officialVisibility, visible);
  cleanup();
  assert.equal(frames.size, 0);
  assert.equal(listeners.size, 0);
});

test("ground view moves closer without relocating or changing bearing, and obeys reduced motion", () => {
  for (const reducedMotion of [false, true]) for (const zoom of [7, 12]) {
    const state = { center: [-95.4, 38.2], bearing: 32, zoom, pitch: 48, fieldOfView: 44 };
    const calls = [];
    const map = { getZoom: () => state.zoom, getMaxPitch: () => 72, stop: () => calls.push("stop"), setVerticalFieldOfView: value => { state.fieldOfView = value; }, easeTo: options => { calls.push(options); Object.assign(state, options); } };
    studio.applyGroundView(map, { reducedMotion, interrupt: () => calls.push("interrupt") });
    assert.deepEqual(calls.slice(0, 2), ["interrupt", "stop"]);
    assert.deepEqual(state.center, [-95.4, 38.2]); assert.equal(state.bearing, 32);
    assert.equal(state.zoom, Math.max(10.5, zoom)); assert.equal(state.pitch, 66); assert.equal(state.fieldOfView, 50);
    assert.equal(calls.at(-1).duration, reducedMotion ? 0 : 650); assert.equal(calls.at(-1).essential, false);
  }
});

test("Scene depth controls dispatch the displayed scale and ground action from the real component", async () => {
  const { SceneEffectsControls } = await controlsModule();
  const calls = [];
  const props = { settings: effects.DEFAULT_SCENE_EFFECTS, light: null, efficient: false, reducedMotion: false, flyoverActive: false, view: "terrain", presentation: { atmosphere: "clear", azimuth: 235 }, camera: studio.compositionDefaults("terrain"), cameraReady: true,
    terrain: { scale: 2.5, available: true, onScale: value => calls.push(value), onGroundView: () => calls.push("ground") }, onRecipe() {}, onLight() {}, onCamera() {}, onChange() {}, onFlyover() {} };
  const nodes = descendants(SceneEffectsControls(props));
  const slider = nodes.find(n => n.type === "input" && n.props.id?.endsWith("-depth"));
  slider.props.onChange({ target: { value: "3" } });
  const presets = nodes.find(n => n.props?.["aria-label"] === "Terrain depth presets");
  for (const button of descendants(presets).filter(n => n.type === "button")) button.props.onClick();
  nodes.find(n => n.props?.className === "scene-ground-view").props.onClick();
  assert.deepEqual(calls, [3, 1, 2.5, 3, "ground"]);
  assert.equal(slider.props.value, 2.5); assert.equal(slider.props.max, "3");
  const unavailable = descendants(SceneEffectsControls({ ...props, terrain: { ...props.terrain, available: false } }));
  assert.equal(unavailable.find(n => n.props?.className === "scene-ground-view").props.disabled, true);
  assert.equal(descendants(SceneEffectsControls({ ...props, view: "2d" })).some(n => n.props?.className === "scene-terrain-depth"), false);
});

test("actual shared-link and saved-view restoration retain the full terrain scale", async () => {
  const source = await read("app/page.tsx");
  const tree = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const nodes = []; const visit = n => { if (ts.isVariableDeclaration(n) && n.name.getText(tree) === "nextVerticalExaggeration") nodes.push(n.initializer); ts.forEachChild(n, visit); }; visit(tree);
  assert.equal(nodes.length, 2);
  for (const scale of [1, 2.5, 3, 20]) for (const node of nodes) {
    const ctx = { terrainDepth: studio.terrainDepth, DEFAULT_TERRAIN_DEPTH: studio.DEFAULT_TERRAIN_DEPTH, nextScenePreset: "elevation-3d", params: new URLSearchParams({ zscale: String(scale) }), savedScene: { verticalExaggeration: scale }, clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), parseNumber: (v, fallback) => v === null ? fallback : Number(v) };
    const actual = new Function(...Object.keys(ctx), `return (${node.getText(tree)});`)(...Object.values(ctx));
    assert.equal(actual, Math.min(3, scale));
  }
});


test("toolbar effects exposes water immediately, reuses exact settings and retains advanced studio controls", async () => {
 const {ScenePanel}=await controlsModule(true), changes=[];
 const settings={...effects.DEFAULT_SCENE_EFFECTS,waterFlow:false,stars:true};
 const props={settings,light:null,efficient:false,reducedMotion:false,flyoverActive:false,view:"2d",presentation:{atmosphere:"clear",azimuth:210},camera:{pitch:0,bearing:0,fieldOfView:36},cameraReady:true,
 onRecipe(){},onLight(){},onCamera(){},onChange:v=>changes.push(v),onFlyover(){},onRepresentation(){},toolbar:true,
 rendering:{type:"select",props:{"aria-label":"Rendering quality",children:[]}}};
 const nodes=descendants(ScenePanel(props));
 assert.ok(nodes.some(n=>n.props?.["aria-label"]==="Effects & rendering" && n.type==="button"));
 const dialog=nodes.find(n=>n.props?.role==="dialog");assert.equal(dialog.props["aria-label"],"Effects & rendering");
 assert.equal(nodes.filter(n=>n.props?.role==="switch")[0].props["aria-label"],"Flowing water");
 const water=nodes.find(n=>n.props?.["aria-label"]==="Flowing water");water.props.onChange();
 assert.deepEqual(changes,[{...settings,waterFlow:true}]);
 assert.ok(nodes.some(n=>n.props?.["aria-label"]==="Rendering quality"));
 assert.equal(nodes.filter(n=>n.props?.["aria-label"]==="Flowing water").length,1,"no duplicated effect switches in advanced studio");
 assert.ok(nodes.some(n=>n.props?.["aria-label"]==="Scene light direction"));
});
