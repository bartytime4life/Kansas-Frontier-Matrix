import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

async function compile(file) {
  let js = ts.transpileModule(await readFile(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const match of [...js.matchAll(/from "(\.[^"]+)"/g)]) js = js.replace(match[0], `from ${JSON.stringify(await compile(path.resolve(path.dirname(file), match[1]) + ".ts"))}`);
  js = js.replace('from "next/server"', `from ${JSON.stringify(pathToFileURL(path.resolve("node_modules/next/server.js")).href)}`);
  return `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`;
}
const flow = await import(await compile("app/water-flow-motion.ts"));
let routeInstance = 0;
const freshRoute = async () => (await import(await compile("app/api/hydrology/flowlines/route.ts") + "#instance=" + routeInstance++)).GET;
const request = (suffix) => ({ nextUrl: new URL(`https://local/api/hydrology/flowlines${suffix}`), signal: new AbortController().signal });
const reach = (id, coordinates, extra = {}) => ({ properties: { id3dhp: id, hydrosequence: 30, dnhydrosequence: 20, uphydrosequence: null, levelpath: 10, flowdirection: 1, featuretype: 1, gnisidlabel: "Fixture Creek", ...extra }, geometry: { type: "LineString", coordinates } });
const near = (actual, expected, tolerance, message) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} vs ${expected}`);

test("flowline cells sit on the 0.25° Kansas grid", () => {
  assert.deepEqual(flow.parseFlowlineCell("-97.25,38.00"), [-97.25, 38]);
  assert.deepEqual(flow.parseFlowlineCell("-102.25,36.75"), [-102.25, 36.75]);
  for (const bad of [null, "", "-97.1,38", "-97.25,38.10", "-120,38", "-94.50,38", "-97.25,40.25", "x,y", "-97.25,38,1", "-97.25, 38"]) {
    assert.equal(flow.parseFlowlineCell(bad), null, String(bad));
  }
  assert.equal(flow.flowlineCellKey([-97.25, 38]), "-97.25,38.00");
});

test("the view asks for nearby cells only at river zoom, nearest first and capped", () => {
  const bounds = { west: -98.2, south: 37.6, east: -96.8, north: 38.4 };
  assert.deepEqual(flow.flowCellsForView(bounds, [-97.5, 38], 4), [], "too far out");
  const cells = flow.flowCellsForView(bounds, [-97.5, 38], 11);
  assert.ok(cells.length > 0 && cells.length <= flow.MAX_FLOW_CELLS);
  const first = cells[0];
  assert.ok(Math.abs(first[0] + 0.125 + 97.5) <= 0.126 && Math.abs(first[1] + 0.125 - 38) <= 0.126, "first cell contains the centre");
  for (const cell of cells) assert.ok(flow.parseFlowlineCell(flow.flowlineCellKey(cell)), "every cell is valid");
  assert.deepEqual(flow.flowCellsForView({ west: -110, south: 45, east: -109, north: 46 }, [-109.5, 45.5], 12), [], "outside Kansas");
});

test("the route returns only provider-directed reaches for a valid cell", async () => {
 const GET = await freshRoute();
  const original = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url) => {
    seen = new URL(url);
    return Response.json({ features: [reach("A1", [[-97.2, 38.1], [-97.19, 38.1]]), reach("B2", [[-97.19, 38.1], [-97.18, 38.11]], { flowdirection: 0 })], exceededTransferLimit: true });
  };
  try {
    const response = await GET(request("?cell=-97.25,38.00"));
    assert.equal(response.status, 200);
    assert.equal(seen.hostname, "3dhp.nationalmap.gov");
    assert.equal(seen.searchParams.get("where"), "flowdirection=1 AND featuretype IN (1,4,5,6)");
    assert.equal(seen.searchParams.get("geometry"), "-97.25,38.00,-97.00,38.25");
    const payload = flow.parseFlowlinePayload(await response.json());
    assert.equal(payload.reaches.length, 1, "a reach without the downstream flag is never returned");
    assert.equal(payload.reaches[0].id, "A1");
    assert.equal(payload.truncated, true);
    assert.equal(payload.evidenceRole, "EXTERNAL_CONTEXT_ONLY");
  } finally { globalThis.fetch = original; }
});

test("the route refuses bad cells before calling USGS and reports provider failure", async () => {
 const GET = await freshRoute();
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return new Response("down", { status: 502 }); };
  try {
    for (const suffix of ["", "?cell=-97.10,38.00", "?cell=-97.25,38.00&extra=1", "?cell=-97.25,38.00&cell=-97.00,38.00"]) {
      assert.equal((await GET(request(suffix))).status, 400, suffix);
    }
    assert.equal(calls, 0);
    assert.equal((await GET(request("?cell=-97.25,38.00"))).status, 503);
  } finally { globalThis.fetch = original; }
});

test("the payload check rejects foreign sources, bad reaches and inconsistent state", () => {
  const good = { format: "kfm-3dhp-flowlines-v1", cell: [-97.25, 38], state: "ready", truncated: false, reaches: [{ id: "A1", sequence: 3, downstream: null, levelpath: 9, name: null, featureType: 1, coordinates: [[-97.2, 38.1], [-97.19, 38.1]] }], source: flow.FLOWLINE_SERVICE, retrievedAt: "2026-10-10T00:00:00Z", evidenceRole: "EXTERNAL_CONTEXT_ONLY", limitation: "x" };
  assert.equal(flow.parseFlowlinePayload(good).reaches.length, 1);
  for (const broken of [
    { ...good, source: "https://example.com/" },
    { ...good, state: "empty" },
    { ...good, reaches: [{ ...good.reaches[0], featureType: 2 }] },
    { ...good, reaches: [{ ...good.reaches[0], coordinates: [[-97.2, 38.1]] }] },
    { ...good, reaches: [{ ...good.reaches[0], coordinates: [[-80, 38.1], [-97.19, 38.1]] }] },
    { ...good, cell: [-97.1, 38] },
  ]) assert.throws(() => flow.parseFlowlinePayload(broken));
});

test("gauge cues come from current measured or zero readings only", () => {
  const at = [-97.2, 38.1];
  assert.equal(flow.gaugeCue({ value: null, missing: true }, at), null, "missing");
  assert.equal(flow.gaugeCue({ value: 40, readingState: "stale", trend: "rising" }, at), null, "stale");
  assert.equal(flow.gaugeCue({ value: 40, readingState: "measured" }, [-80, 38]), null, "outside Kansas");
  const zero = flow.gaugeCue({ value: 0, readingState: "zero" }, at);
  assert.equal(zero.moving, false, "measured zero stills the water");
  const rising = flow.gaugeCue({ value: 900, readingState: "measured", trend: "rising", visualMagnitude: 2.95 }, at);
  assert.equal(rising.tint, "rising");
  assert.equal(rising.moving, true);
  near(rising.intensity, 0.59, 1e-9, "intensity follows the column scale");
  assert.equal(flow.gaugeCue({ value: 5, readingState: "measured", trend: "odd" }, at).tint, "unknown");
});

test("geometry runs downstream, and gauge styling stays on the gauged reach", () => {
  const reaches = [
    { id: "MAIN", sequence: 2, downstream: null, levelpath: 1, name: "Fixture River", featureType: 1, coordinates: [[-97.3, 38.1], [-97.25, 38.1], [-97.2, 38.1], [-97.1, 38.1]] },
    { id: "TRIB", sequence: 5, downstream: 2, levelpath: 2, name: null, featureType: 1, coordinates: [[-97.25, 38.2], [-97.25, 38.1]] },
  ];
  const gauge = flow.gaugeCue({ value: 120, readingState: "measured", trend: "falling", visualMagnitude: 2 }, [-97.2495, 38.0998]);
  const geometry = flow.buildFlowGeometry(reaches, [gauge]);
  assert.equal(geometry.count, 4);
  assert.equal(geometry.reaches, 2);
  assert.equal(geometry.gauged, 1);
  const segment = (index) => Array.from(geometry.segments.slice(index * flow.FLOW_SEGMENT_FLOATS, (index + 1) * flow.FLOW_SEGMENT_FLOATS));
  // Distance grows along digitized (downstream) order, segment to segment.
  const main = [0, 1, 2].map(segment);
  assert.equal(main[0][6], 0);
  for (let i = 0; i < 3; i += 1) assert.ok(main[i][7] > main[i][6], "distance increases downstream");
  near(main[1][6], main[0][7], 1e-3, "segments chain");
  // The gauge sits at the first junction of MAIN: emphasis there, none far away.
  assert.ok(main[0][8] > 0 && main[1][8] > 0, "segments near the gauge are emphasised");
  assert.equal(main[2][8], 0, "a segment beyond the window keeps the direction-only look");
  assert.equal(main[0][10], flow.FLOW_TINT_INDEX.falling);
  assert.equal(main[2][10], flow.FLOW_TINT_INDEX.direction);
  // The tributary joins 50 m from the gauge, but the gauge snapped to MAIN only.
  assert.equal(segment(3)[8], 0, "values are not painted onto a neighbouring reach");
  for (const vertex of geometry.vertices) for (const slot of vertex.slots) assert.ok(slot % flow.FLOW_SEGMENT_FLOATS === 2 || slot % flow.FLOW_SEGMENT_FLOATS === 5);
});

test("a measured zero stills only its own stretch, and duplicates across cells draw once", () => {
  const coordinates = [[-97.3, 38.1], [-97.29, 38.1], [-97.2, 38.1], [-97.1, 38.1]];
  const reaches = [{ id: "R", sequence: 1, downstream: null, levelpath: 1, name: null, featureType: 1, coordinates }];
  const geometry = flow.buildFlowGeometry([...reaches, ...reaches], [flow.gaugeCue({ value: 0, readingState: "zero" }, [-97.295, 38.1])]);
  assert.equal(geometry.count, 3, "a reach returned by two cells is drawn once");
  const motion = (index) => geometry.segments[index * flow.FLOW_SEGMENT_FLOATS + 9];
  assert.ok(motion(0) < 0.05, "still water at the zero gauge");
  assert.equal(motion(2), 1, "water keeps its direction cue beyond the window");
  near(flow.gaugeFalloff(0), 1, 1e-12, "full at the gauge");
  near(flow.gaugeFalloff(flow.GAUGE_REACH_WINDOW_M), 0, 1e-12, "gone at the window edge");
});

test("the flow layer has a globe shader path, bounded widths and palettes for every light", async () => {
  const layerModule = await import(await compile("app/water-flow-layer.ts"));
  const source = await readFile("app/water-flow-layer.ts", "utf8");
  assert.match(source, /projectTileWithElevation\(p\.xy/);
  assert.match(source, /variantName === "globe"/);
  assert.match(source, /drawArraysInstanced/);
  for (const preset of ["night", "dusk", "clear"]) {
    const palette = layerModule.WATER_FLOW_PALETTES[preset];
    assert.equal(palette.tints.length, 5, `${preset} has a tint per trend`);
    for (const channel of [...palette.base, ...palette.streak, ...palette.tints.flat()]) assert.ok(channel >= 0 && channel <= 1);
  }
  assert.equal(layerModule.flowHalfWidth(10), 1.6);
  assert.ok(layerModule.flowHalfWidth(20) <= 6 && layerModule.flowHalfWidth(5) >= 1.4);
  near(layerModule.metersPerPixel(0, 0), 2 * Math.PI * 6378137 / 512, 1e-6, "metres per pixel at the equator, zoom 0");
  const layer = layerModule.createWaterFlowLayer({ id: "w", clock: () => null, palette: () => layerModule.WATER_FLOW_PALETTES.night });
  assert.equal(layer.type, "custom");
  assert.equal(layer.renderingMode, "3d", "depth-tested so hills hide the water behind them");
  assert.equal(layer.segmentCount, 0);
  assert.doesNotThrow(() => layer.render({}, {}), "render before onAdd is a no-op");
});

test("drawing budget reports only represented reaches and gauge cues, with omitted geometry explicit", () => {
  const reaches = Array.from({length: 400}, (_, i) => ({ id: `C${i}`, coordinates: Array.from({length: 501}, (_, j) => [-97 + i * .0001 + j * .000001, 38]), sequence: null, downstream: null, levelpath: null, name: null, featureType: 1 }));
  const omittedGauge = flow.gaugeCue({ value: 100, readingState: "measured" }, reaches[399].coordinates[0]);
  const geometry = flow.buildFlowGeometry(reaches, [omittedGauge]);
  assert.equal(geometry.count, flow.MAX_FLOW_SEGMENTS);
  assert.equal(geometry.reaches, 120, "only 120 reaches have any drawn segments");
  assert.equal(geometry.availableReaches, 400);
  assert.equal(geometry.gauged, 0, "a gauge on omitted geometry is not reported as drawn");
  assert.equal(geometry.truncated, true);
});

test("nearest-first terrain queue preserves exact order while calculating each distance once", async t => {
  const layer = await import(await compile("app/water-flow-layer.ts"));
  const vertices = Array.from({length: 60000}, (_, i) => ({lng: -97 + Math.sin(i * 17.1) * .3, lat: 38 + Math.cos(i * 13.7) * .2, slots: []}));
  const center = {lng: -97.15, lat: 38.1};
  let beforeCalls = 0;
  const before = () => vertices.map((_, i) => i).sort((a, b) => {
    beforeCalls += 2;
    return Math.hypot(vertices[a].lng - center.lng, vertices[a].lat - center.lat) - Math.hypot(vertices[b].lng - center.lng, vertices[b].lat - center.lat);
  });
  const expected = before();
  assert.deepEqual(layer.orderedFlowVertices(vertices, center), expected);
  const times = {before: [], after: []};
  for (let i = 0; i < 7; i++) for (const kind of i % 2 ? ["after", "before"] : ["before", "after"]) {
    const start = performance.now();
    (kind === "before" ? before : () => layer.orderedFlowVertices(vertices, center))();
    times[kind].push(performance.now() - start);
  }
  const median = values => values.sort((a,b) => a-b)[3];
  t.diagnostic(JSON.stringify({scenario: "synthetic-60000-vertex-order", runs: 7, beforeMedianMs: median(times.before), afterMedianMs: median(times.after), beforeDistanceCalls: beforeCalls / 8, afterDistanceCalls: vertices.length, exactOrder: true}));
});

test("actual terrain callbacks avoid sorting in 2D and skip interrupted camera priorities in 3D", async () => {
  const source = await readFile("app/water-flow-layer.ts", "utf8");
  const tree = ts.createSourceFile("water-flow-layer.ts", source, ts.ScriptTarget.Latest, true);
  const names = ["queueTerrainSamples", "settledTerrainSamples", "markDirty", "cancelCameraSamples"], parts = {};
  function visit(node) {
    if (ts.isVariableDeclaration(node) && names.includes(node.name.getText(tree))) parts[node.name.getText(tree)] = `const ${node.getText(tree)};`;
    ts.forEachChild(node, visit);
  }
  visit(tree); names.forEach(name => assert.ok(parts[name], name));
  const {createSettledMapCommit} = await import(await compile("app/map-performance.ts"));
  const {orderedFlowVertices} = await import(await compile("app/water-flow-layer.ts"));
  let terrain = null, moving = false, center = {lng:-97,lat:38}, sorts = 0;
  const vertices = [{lng:-97.02,lat:38,slots:[0]},{lng:-97.001,lat:38,slots:[1]}];
  const ctx = {createSettledMapCommit, geometry:{vertices,segments:new Float32Array([7,8])}, sampleQueue:[1,0], sampleCursor:2,
    map:{getTerrain:()=>terrain,isMoving:()=>moving,getCenter:()=>center},
    orderedFlowVertices:(values, pose)=>{sorts++;return orderedFlowVertices(values, pose);}};
  const js = ts.transpileModule(`${names.map(name=>parts[name]).join("\n")} globalThis.dirty=markDirty; globalThis.cancel=cancelCameraSamples;`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(js,ctx);
  ctx.dirty(); await Promise.resolve(); assert.equal(sorts,0); assert.equal(ctx.sampleQueue.length,0); assert.equal(ctx.sampleCursor,0);
  terrain = {source:"dem"};
  for (let i=0;i<48;i++) {moving=false;ctx.dirty();moving=true;ctx.cancel();await Promise.resolve();}
  assert.equal(sorts,0);
  moving=false;center={lng:-97.019,lat:38};ctx.dirty();await Promise.resolve();
  assert.equal(sorts,1);assert.deepEqual([...ctx.sampleQueue],[0,1]);assert.equal(ctx.sampleCursor,0);
  assert.deepEqual(ctx.geometry.segments,new Float32Array([7,8]));
  ctx.dirty();ctx.cancel();await Promise.resolve();assert.equal(sorts,1,"disposal invalidates pending terrain work");
});


test("statewide detail covers all Kansas cells while adding smaller channels only at closer zooms", () => {
  const bounds={west:-103,south:36,east:-94,north:41}, center=[-98.4,38.5];
  const overview=flow.flowCellSelectionForView(bounds,center,6.9);
  assert.equal(overview.cells.length,8);
  assert.equal(overview.limited,false);
  assert.ok(overview.cells.some(c=>c[0]===-102.25) && overview.cells.some(c=>c[0]===-96.25));
  for (const [zoom,detail] of [[6.9,"overview"],[8,"regional"],[10,"local"]]) {
    assert.equal(flow.flowDetailForZoom(zoom),detail);
    const selection=flow.flowCellSelectionForView(bounds,center,zoom);
    assert.ok(selection.cells.length<=flow.FLOW_PROFILES[detail].cells);
    assert.equal(selection.limited,detail!=="overview");
    for (const cell of selection.cells) assert.deepEqual(flow.parseFlowRequestKey(flow.flowRequestKey(cell,detail)),{cell,detail});
  }
  for (const key of ["unknown:-98.25,38.75","overview:-98.00,38.00","overview:-200.25,38.75","local:-98.1,38","local:overview:0,0"]) assert.equal(flow.parseFlowRequestKey(key),null);
});

test("overview query is fixed, source-ranked and refuses unranked or mismatched provider data", async () => {
 const GET = await freshRoute();
 const original=globalThis.fetch; let calls=0;
 globalThis.fetch=async url=>{
   calls++; const u=new URL(url);
   assert.match(u.searchParams.get("where"),/flowdirection=1.*streamorder>=6/);
   assert.equal(u.searchParams.get("geometry"),"-98.25,36.75,-96.25,38.75");
   assert.equal(u.searchParams.get("maxAllowableOffset"),"0.001");
   assert.equal(u.searchParams.get("resultRecordCount"),"400");
   return new Response(JSON.stringify({type:"FeatureCollection",exceededTransferLimit:true,features:[{type:"Feature",properties:{id3dhp:"A1",flowdirection:1,featuretype:1,streamorder:6},geometry:{type:"LineString",coordinates:[[-98,38],[-97.9,38]]}}]}));
 };
 try {
   const response=await GET(request("?cell=-98.25,36.75&detail=overview"));
   assert.equal(response.status,200);
   const payload=await response.json();assert.equal(payload.detail,"overview");assert.equal(payload.reaches[0].streamOrder,6);assert.equal(payload.truncated,true);
   assert.deepEqual(flow.parseFlowlinePayload(payload),payload);
   for(const order of [undefined,null,2,21]) assert.throws(()=>flow.parseFlowlinePayload({...payload,reaches:[{...payload.reaches[0],streamOrder:order}]}));
   for (const suffix of ["?cell=-98.25,36.75&detail=unknown","?cell=-98.25,36.75&detail=overview&detail=local","?cell=-98.00,38.00&detail=overview","?cell=-98.25,36.75&detail=overview&url=https://example.com"]) assert.equal((await GET(request(suffix))).status,400);
   assert.equal(calls,1);
   globalThis.fetch=async()=>new Response(JSON.stringify({features:[{properties:{id3dhp:"B1",flowdirection:1,featuretype:1,streamorder:2},geometry:{type:"LineString",coordinates:[[-98,38],[-97.9,38]]}}]}));
   const coldGET = await freshRoute(); // validation must run on an uncached provider read
   assert.equal((await coldGET(request("?cell=-98.25,36.75&detail=overview"))).status,503);
 } finally {globalThis.fetch=original;}
});


test("edge-cell server and client accept the same bounded provider coordinates", async () => {
 const GET = await freshRoute();
 const original=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({features:[reach("EDGE1",[[-102.24,36.76],[-102.23,36.77]],{streamorder:6}),reach("EDGE2",[[-100.2,40.23],[-100.1,40.24]],{streamorder:6})]});
 try {
  const response=await GET(request("?cell=-102.25,36.75&detail=overview"));assert.equal(response.status,200);
  const payload=flow.parseFlowlinePayload(await response.json());assert.equal(payload.reaches.length,2);
  assert.deepEqual(payload.reaches[0].coordinates,[[-102.24,36.76],[-102.23,36.77]],"no stretching or replacement geometry");
  assert.throws(()=>flow.parseFlowlinePayload({...payload,reaches:[{...payload.reaches[0],coordinates:[[-102.3,36.76],[-102.23,36.77]]}]}));
 } finally {globalThis.fetch=original;}
});


// The exhaustive public snapper remains the distance/tie-order reference.
// Exercise the optimized geometry path with radius-edge and indexing cases.
function litReachIndices(reaches, cue) {
  const geometry = flow.buildFlowGeometry(reaches, [cue]);
  const unique = [...new Map(reaches.map(reach => [reach.id, reach])).values()];
  let offset = 0;
  const lit = [];
  for (let index = 0; index < unique.length; index++) {
    const count = unique[index].coordinates.length - 1;
    if (Array.from({ length: count }, (_, i) => geometry.segments[(offset + i) * flow.FLOW_SEGMENT_FLOATS + 8]).some(value => value > 0)) lit.push(index);
    offset += count;
  }
  return { geometry, lit, unique };
}
const searchReach = (id, coordinates) => ({ id, sequence: null, downstream: null, levelpath: null, name: null, featureType: 1, coordinates });

test("gauge bounds retain exact radius-edge hits at southern and northern Kansas latitudes", () => {
  for (const latitude of [37, 40]) for (const meters of [249.9999, 250, 250.0001]) for (const sign of [-1, 1]) {
    const angle = meters / 6371008.8;
    const delta = sign * angle * 180 / Math.PI;
    const longitudeDelta = sign * 2 * Math.asin(Math.sin(angle / 2) / Math.cos(latitude * Math.PI / 180)) * 180 / Math.PI;
    for (const coordinates of [
      [[-98.00001, latitude + delta], [-97.99999, latitude + delta]],
      [[-98 + longitudeDelta, latitude], [-98 + longitudeDelta, latitude]],
      [[-98 + longitudeDelta, latitude - .00001], [-98 + longitudeDelta, latitude + .00001]],
    ]) {
      const reaches = [searchReach("far", [[-101, 38], [-100.99, 38]]), searchReach("edge", coordinates)];
      const cue = { coordinate: [-98, latitude], intensity: 1, moving: true, tint: "rising" };
      const exact = flow.snapGauge(reaches, cue.coordinate);
      const { geometry, lit } = litReachIndices(reaches, cue);
      assert.equal(geometry.gauged, exact ? 1 : 0, JSON.stringify({latitude, meters, sign, coordinates}));
      assert.deepEqual(lit, exact ? [exact.reach] : []);
    }
  }
});

test("gauge filtering preserves original indices, duplicate replacement and nearest-reach ties", () => {
  const coordinates = [[-98.0002, 38], [-97.9998, 38]];
  const reaches = [searchReach("far", [[-101, 38], [-100.99, 38]]), searchReach("a", coordinates), searchReach("b", coordinates), searchReach("far", [[-100, 39], [-99.99, 39]])];
  const cue = { coordinate: [-98, 38], intensity: 1, moving: false, tint: "unknown" };
  const { geometry, lit, unique } = litReachIndices(reaches, cue);
  assert.equal(flow.snapGauge(unique, cue.coordinate).reach, 1);
  assert.deepEqual(lit, [1]);
  assert.equal(geometry.reaches, 3);
  assert.equal(geometry.gauged, 1);
  assert.equal(geometry.segments[flow.FLOW_SEGMENT_FLOATS + 9], 0);
});

test("bounds retain a reach crossing the gauge even when both endpoints are outside the radius", () => {
  const reaches = [searchReach("crossing", [[-98.1, 38], [-97.9, 38]]), searchReach("degenerate", [[-98, 38], [-98, 38]])];
  const cue = { coordinate: [-98, 38], intensity: 1, moving: true, tint: "steady" };
  const { geometry, lit } = litReachIndices(reaches, cue);
  assert.deepEqual(lit, [0]);
  assert.equal(geometry.gauged, 1);
  assert.equal(flow.buildFlowGeometry([reaches[1]], [cue]).gauged, 0);
});

test("water ribbons vary continuously through fractional zoom and retain bounded detail", async () => {
  const { flowHalfWidth } = await import(await compile("app/water-flow-layer.ts"));
  assert.equal(flowHalfWidth(NaN), 1.6);
  assert.equal(flowHalfWidth(6), 2.1);
  assert.equal(flowHalfWidth(8), 1.85);
  assert.equal(flowHalfWidth(10), 1.6);
  for (let i = 1; i <= 2200; i++) {
    const width = flowHalfWidth(i / 100);
    assert.ok(width >= 1.6 && width <= 6);
    assert.ok(Math.abs(width - flowHalfWidth((i - 1) / 100)) <= 0.00601);
  }
});
