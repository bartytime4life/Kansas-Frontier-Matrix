import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { modelUrl } from '../scripts/lib/typescript-model.mjs';

const { USGS_DEM_STARTUP_WAIT_MS, USGS_DEM_STARTUP_HARD_DEADLINE_MS, USGS_DEM_TILE_TIMEOUT_MS } = await import(await modelUrl('app/terrain-sources.ts'));
const { watchTerrainStartup, inspectTerrainStartup } = await import(await modelUrl('app/terrain-startup.ts'));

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
  let now = 0, nextTimer = 0, delay, fallbacks = 0;
  const timers = new Map(), listeners = new Map();
  const detail = { current: { auto: automatic, failed: false, byHand } };
  const scene = { current: 'elevation-3d' }, provider = { current: 'usgs-3dep' };
  const dem = { source: {}, loaded: false, decoded: false, attached: true };
  const map = {
    getSource: () => dem.source, isSourceLoaded: () => dem.loaded,
    getTerrain: () => dem.attached ? { source: 'kfm-terrain-dem' } : null,
    style: { tileManagers: { 'kfm-terrain-dem': { _inViewTiles: { getAllTiles: () => dem.decoded ? [{ state: 'loaded', actor: {}, dem: {} }] : [] } } } },
    on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    off(name, fn) { listeners.get(name)?.delete(fn); },
  };
  const cleanup = run(terrainDeadline, {
    terrainStartupLoading: loading,
    terrainStartupSource: attached ? dem.source : undefined,
    terrainDetailRef: detail, scenePresetRef: scene, terrainProviderRef: provider,
    attachedTerrainProviderRef: { current: 'usgs-3dep' },
    mapRef: { current: map }, failedTerrainSourceRef: { current: null },
    TERRAIN_SOURCE_ID: 'kfm-terrain-dem',
    USGS_DEM_STARTUP_WAIT_MS, USGS_DEM_STARTUP_HARD_DEADLINE_MS,
    watchTerrainStartup, inspectTerrainStartup, performance: { now: () => now },
    terrainDetailFallbackRef: { current: () => { fallbacks++; } },
    window: {
      setTimeout(callback, ms) { const id = ++nextTimer; delay = ms; timers.set(id, { callback, at: now + ms }); return id; },
      clearTimeout(id) { timers.delete(id); },
    },
  })();
  const advance = time => { now = time; for (const [id, timer] of [...timers]) if (timer.at <= now && timers.delete(id)) timer.callback(); };
  return { cleanup, delay, detail, dem, scene, provider, timers, listeners, advance,
    emit: (name, event) => { for (const fn of listeners.get(name) ?? []) fn(event); },
    count: () => fallbacks, expire: () => { if (timers.size) advance(Math.min(...[...timers.values()].map(timer => timer.at))); } };
}

test('a stalled automatic 3DEP startup falls back once before its tile service deadline', () => {
  const attempt = terrainFixture();
  assert.equal(attempt.delay, USGS_DEM_STARTUP_WAIT_MS);
  assert.equal(attempt.delay, 10_000);
  assert.ok(attempt.delay < USGS_DEM_TILE_TIMEOUT_MS);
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

test('the page observes real decoded progress and removes owned terrain listeners on disposal', () => {
  const attempt = terrainFixture();
  attempt.advance(7_350);
  attempt.dem.decoded = true;
  attempt.emit('sourcedata', { sourceId: 'unrelated' });
  assert.equal([...attempt.timers.values()][0].at, USGS_DEM_STARTUP_WAIT_MS);
  attempt.emit('sourcedata', { sourceId: 'kfm-terrain-dem' });
  assert.equal([...attempt.timers.values()][0].at, USGS_DEM_STARTUP_HARD_DEADLINE_MS);
  attempt.advance(10_400);
  assert.equal(attempt.count(), 0);
  attempt.dem.loaded = true;
  attempt.emit('idle');
  assert.equal(attempt.timers.size, 0);
  attempt.advance(30_000);
  assert.equal(attempt.count(), 0);
  attempt.cleanup();
  assert.ok([...attempt.listeners.values()].every(set => set.size === 0));
});
