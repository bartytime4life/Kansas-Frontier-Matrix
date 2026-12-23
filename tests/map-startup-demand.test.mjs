import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { modelUrl } from '../scripts/lib/typescript-model.mjs';

const { USGS_DEM_STARTUP_WAIT_MS, USGS_DEM_STARTUP_HARD_DEADLINE_MS, USGS_DEM_TILE_TIMEOUT_MS } = await import(await modelUrl('app/terrain-sources.ts'));

const {watchTerrainStartup,inspectTerrainStartup}=await import(await modelUrl('app/terrain-startup.ts'));

const source = ts.createSourceFile('page.tsx', readFileSync(process.env.KFM_STARTUP_PAGE ?? 'app/page.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let startup, latch, dependencies, terrainDeadline;
function visit(node) {
  if (ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect') {
    const body = node.arguments[0]?.getText(source) ?? '';
    if (body.includes('new mapLibre.Map(')) { startup = body; dependencies = node.arguments[1].getText(source); }
    if (body.includes('setMapRequested(true)')) latch = body;
    if (body.includes('USGS_DEM_STARTUP_WAIT_MS')) terrainDeadline = body;
  }
  ts.forEachChild(node, visit);
}
visit(source);
function run(code, context) {
  return new Function(...Object.keys(context), ts.transpileModule(`return (${code});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText)(...Object.values(context));
}
function fixture(requested) {
  let loads = 0;
  const context = { mapRequested: requested, mapContainerRef: { current: {} },
    webgl2Available: () => true,
    loadConfiguredMapLibre() { loads++; return { then() { return { catch() {} }; } }; } };
  const cleanup = run(startup, context)();
  return { loads, cleanup };
}

test('welcome and unresolved startup allocate no hidden Explorer renderer', () => {
  assert.equal(fixture(false).loads, 0);
  assert.equal(fixture(false).cleanup, undefined);
});
test('opening the Explorer starts its real bootstrap exactly once', () => {
  const f = fixture(true);
  assert.equal(f.loads, 1);
  assert.equal(typeof f.cleanup, 'function', 'existing map cleanup remains owned by its effect');
});
test('initial restore and guide reopening retain a one-way startup request', () => {
  assert.ok(latch, 'actual page owns the startup latch');
  let requested = false;
  for (const [guideOpen, expected] of [[null, false], [true, false], [false, true], [true, true], [false, true]]) {
    run(latch, { guideOpen, setMapRequested(value) { requested = value; } })();
    assert.equal(requested, expected);
  }
  const stable = { announce() {}, appendMeasurementPoint() {}, runMapMutation() {}, runtimeOfficialVisibility() {}, previewEvidence() {}, setRightOpen() {}, mapRequested: true };
  const before = run(`() => ${dependencies}`, { ...stable, guideOpen: false })();
  const after = run(`() => ${dependencies}`, { ...stable, guideOpen: true })();
  assert.deepEqual(after, before, 'returning to welcome must not dispose and recreate Explorer');
});

function terrainFixture({ loading = true, automatic = true, byHand = false, attached = true } = {}) {
  let scheduled, delay, fallbacks = 0, clock = 0, timerId=0;
  const detail = { current: { auto: automatic, failed: false, byHand } };
  const scene = { current: 'elevation-3d' }, provider = { current: 'usgs-3dep' };
  const dem = { source: {}, loaded: false, decoded: false, attached: true }, listeners=new Map();
  const map={
    getSource:()=>dem.source, getTerrain:()=>dem.attached?{source:'kfm-terrain-dem'}:null, isSourceLoaded:()=>dem.loaded,
    style:{tileManagers:{'kfm-terrain-dem':{_inViewTiles:{getAllTiles:()=>dem.decoded?[{state:'loaded',actor:{},dem:{}}]:[]}}}},
    on:(name,fn)=>listeners.set(name,fn),off:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);},
  };
  // Execute the current real page effect and the current real startup model.
  // The fake clock only supplies deterministic native timer delivery.
  const cleanup = run(terrainDeadline, {
    terrainStartupLoading: loading,
    terrainStartupSource: attached ? dem.source : undefined,
    terrainDetailRef: detail, scenePresetRef: scene, terrainProviderRef: provider,
    attachedTerrainProviderRef: { current: 'usgs-3dep' }, failedTerrainSourceRef:{current:null},
    mapRef:{current:map}, watchTerrainStartup, inspectTerrainStartup,
    TERRAIN_SOURCE_ID: 'kfm-terrain-dem',
    USGS_DEM_STARTUP_WAIT_MS, USGS_DEM_STARTUP_HARD_DEADLINE_MS,
    terrainDetailFallbackRef: { current: () => { fallbacks++; } },
    performance:{now:()=>clock},
    window: {
      setTimeout(callback, ms) { scheduled = {callback,at:clock+ms,id:++timerId}; delay = ms; return timerId; },
      clearTimeout(id) { if(scheduled?.id===id)scheduled=null; },
    },
  })();
  return { cleanup, get delay(){return delay;}, detail, dem, scene, provider, count: () => fallbacks,
    // A responsive page runs each timer when it is due.
    advance(now){while(scheduled&&scheduled.at<=now){const {callback,at}=scheduled;clock=at;scheduled=null;callback();}clock=now;},
    expire(){this.advance(Math.max(clock,USGS_DEM_STARTUP_WAIT_MS));},
    observe(sourceId='kfm-terrain-dem'){listeners.get('sourcedata')?.({sourceId});},
    idle(){listeners.get('idle')?.();},
    listeners };
}

test('a stalled automatic 3DEP startup falls back once before its tile service deadline', () => {
  const attempt = terrainFixture();
  assert.equal(USGS_DEM_STARTUP_WAIT_MS, 10_000);
  assert.ok(USGS_DEM_STARTUP_WAIT_MS < USGS_DEM_TILE_TIMEOUT_MS);
  attempt.advance(USGS_DEM_STARTUP_WAIT_MS - 1);
  assert.equal(attempt.count(), 0);
  attempt.expire();
  attempt.expire();
  assert.equal(attempt.count(), 1);
  assert.deepEqual(attempt.detail.current, { auto: false, failed: true, byHand: false });
});

test('a settled source, explicit provider or retired map selection keeps its own state', () => {
  for (const options of [{ loading: false }, { automatic: false }, { byHand: true }, { attached: false }]) {
    assert.equal(terrainFixture(options).cleanup, undefined);
  }
  for (const transition of [
    attempt => { attempt.dem.loaded = true; },
    attempt => { attempt.dem.source = {}; },
    attempt => { attempt.dem.attached = false; },
    attempt => { attempt.detail.current.byHand = true; },
    attempt => { attempt.provider.current = 'mapzen'; },
    attempt => { attempt.scene.current = 'overview-2d'; },
    attempt => attempt.cleanup(),
  ]) {
    const attempt = terrainFixture();
    transition(attempt);
    attempt.expire();
    assert.equal(attempt.count(), 0);
    assert.equal(attempt.detail.current.failed, false);
  }
});

test('the page delegates decoded progress and cleanup to the current absolute deadline watcher',()=>{
 const a=terrainFixture();
 a.advance(7350); a.dem.decoded=true;
 const waiting=a.delay; a.observe('unrelated'); assert.equal(a.delay,waiting,'an unrelated source grants no time');
 a.observe(); assert.equal(a.delay,USGS_DEM_STARTUP_HARD_DEADLINE_MS-7350);
 a.advance(10400); assert.equal(a.count(),0);
 a.advance(16860); a.dem.loaded=true; a.idle();
 a.advance(30000); assert.equal(a.count(),0);
 a.cleanup(); assert.equal(a.listeners.size,0);
});
