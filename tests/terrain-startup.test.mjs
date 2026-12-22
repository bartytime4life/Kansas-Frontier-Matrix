import assert from 'node:assert/strict';
import test from 'node:test';
// Keep the repository's minimum Node 22.13 support; current CI and Node 24
// strip types natively, while older supported Node uses the pinned compiler.
const { watchTerrainStartup, currentTerrainHasDecodedTiles, inspectTerrainStartup } = process.features.typescript
  ? await import('../app/terrain-startup.ts')
  : await (async () => {
    const { readFile } = await import('node:fs/promises');
    const { default: ts } = await import('typescript');
    const source = await readFile(new URL('../app/terrain-startup.ts', import.meta.url), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
    return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
  })();

function harness() {
  let now = 0, state = 'waiting', fellBack = 0, nextTimer = 0;
  const timers = new Map();
  const watcher = watchTerrainStartup({
    now: () => now,
    schedule: (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, at: now + delay }); return id; },
    cancel: id => timers.delete(id),
    observeCurrent: () => state,
    fallback: () => { fellBack++; },
    noProgressMs: 10_000, hardDeadlineMs: 25_000,
  });
  return {
    watcher, timers,
    setState(value) { state = value; watcher.observe(); },
    setUnobservedState(value) { state = value; },
    // A responsive page: every timer runs when it is due.
    advance(time) {
      assert.ok(time >= now);
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= time).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        now = due[1].at; timers.delete(due[0]); due[1].fn();
      }
      now = time;
    },
    // A frozen page: nothing runs until `time`, then overdue timers run at once.
    freeze(time) {
      assert.ok(time >= now);
      now = time;
      for (const [id, timer] of [...timers]) if (timer.at <= time && timers.delete(id)) timer.fn();
    },
    get fallbackCount() { return fellBack; },
  };
}

test('no decoded data preserves the 10-second outage recovery, once', () => {
  const h = harness();
  h.advance(9_999); assert.equal(h.fallbackCount, 0);
  h.advance(10_000); assert.equal(h.fallbackCount, 1);
  h.setState('progress'); h.advance(35_000);
  assert.equal(h.fallbackCount, 1); assert.equal(h.timers.size, 0);
});

test('decoded tiles at 7.35s permit late renderer readiness without 10s fallback', () => {
  const h = harness();
  h.advance(7_350); h.setState('progress');
  h.advance(10_400); assert.equal(h.fallbackCount, 0);
  h.advance(16_860); h.setState('ready');
  h.advance(30_000); assert.equal(h.fallbackCount, 0);
  assert.equal(h.timers.size, 0);
});

test('ongoing or repeated progress cannot renew the hard deadline', () => {
  const h = harness();
  h.advance(5_000); h.setState('progress');
  for (const time of [10_000, 15_000, 20_000, 24_999]) {
    h.advance(time); h.setState('progress');
    assert.equal(h.timers.size, 1);
    assert.equal([...h.timers.values()][0].at, 25_000);
  }
  h.advance(25_000); assert.equal(h.fallbackCount, 1);
});

test('a delayed browser timer rechecks present evidence before falling back', () => {
  const h = harness();
  h.setUnobservedState('progress'); h.freeze(12_000);
  assert.equal(h.fallbackCount, 0);
  assert.equal([...h.timers.values()][0].at, 25_000);
  h.setUnobservedState('ready'); h.freeze(26_000);
  assert.equal(h.fallbackCount, 0); assert.equal(h.timers.size, 0);
});

test('answers queued during a freeze are read before 3DEP is abandoned', () => {
  // Hosted run 49191594114: five answers arrived at 2.2s, the page froze until
  // 10.9s, and the overdue 10s timer ran before any answer could be decoded.
  const h = harness();
  h.advance(2_215); h.freeze(10_860);
  assert.equal(h.fallbackCount, 0);
  h.advance(11_085); h.setState('progress');
  h.advance(16_000); h.setState('ready');
  assert.equal(h.fallbackCount, 0); assert.equal(h.timers.size, 0);
});

test('a queued map event reaching the watcher before the overdue timer does not abandon 3DEP', () => {
  const h = harness();
  h.advance(2_215);
  const [id, overdue] = [...h.timers][0];
  h.timers.delete(id); h.freeze(10_860); h.timers.set(id, overdue);
  h.watcher.observe();
  assert.equal(h.fallbackCount, 0);
});

test('a provider that never answers still falls back after a freeze', () => {
  const h = harness();
  h.advance(2_000); h.freeze(10_000);
  h.advance(17_999); assert.equal(h.fallbackCount, 0);
  h.advance(18_000); assert.equal(h.fallbackCount, 1); assert.equal(h.timers.size, 0);
});

test('repeated freezes without data cannot pass the hard deadline', () => {
  const h = harness();
  for (let time = 3_000; time < 25_000; time += 3_000) h.freeze(time);
  assert.equal(h.fallbackCount, 0);
  h.freeze(25_000); assert.equal(h.fallbackCount, 1); assert.equal(h.timers.size, 0);
});

test('a long scheduling stall cannot give incomplete terrain additional time past the hard deadline', () => {
  const h = harness();
  h.setUnobservedState('progress'); h.freeze(26_000);
  assert.equal(h.fallbackCount, 1); assert.equal(h.timers.size, 0);
});

test('provider replacement, explicit failure, scene exit or disposal retire the old watcher', () => {
  for (const retire of [h => h.setState('retired'), h => h.watcher.stop()]) {
    const h = harness(); h.advance(2_000); h.setState('progress');
    retire(h); h.setState('progress'); h.advance(30_000);
    assert.equal(h.fallbackCount, 0); assert.equal(h.timers.size, 0);
  }
});

test('a current mesh must have an actually decoded current in-view tile; unrelated or stale tile is not progress', () => {
  const decoded = { state: 'loaded', actor: {}, dem: {} };
  const loading = { state: 'loading', actor: {}, dem: {} };
  const manager = tiles => ({ _inViewTiles: { getAllTiles: () => tiles } });
  const map = { style: { tileManagers: { mesh: manager([loading]), shadow: manager([decoded]) } } };
  assert.equal(currentTerrainHasDecodedTiles(map, 'mesh'), false);
  map.style.tileManagers.mesh = manager([decoded]);
  assert.equal(currentTerrainHasDecodedTiles(map, 'mesh'), true);
  const abandoned = map.style.tileManagers.mesh;
  map.style.tileManagers.mesh = manager([{ state: 'loaded', actor: {} }]);
  assert.equal(currentTerrainHasDecodedTiles(map, 'mesh'), false);
  assert.ok(abandoned._inViewTiles.getAllTiles()[0].dem);
  assert.equal(currentTerrainHasDecodedTiles({}, 'mesh'), false);
  map.style.tileManagers.mesh = { _inViewTiles: { getAllTiles: () => { throw Error('renderer compatibility'); } } };
  assert.equal(currentTerrainHasDecodedTiles(map, 'mesh'), false);
});

test('current source identity, attachment, manual choice and failure latches gate readiness', () => {
  const first = {}, replacement = {};
  let source = first, attached = { source: 'mesh' }, loaded = false;
  const map = {
    getSource: () => source, getTerrain: () => attached, isSourceLoaded: () => loaded,
    style: { tileManagers: { mesh: { _inViewTiles: { getAllTiles: () => [{ state: 'loaded', actor: {}, dem: {} }] } } } },
  };
  const inspect = (expected, eligible = true, failed = null, needProgress = true) =>
    inspectTerrainStartup(map, 'mesh', expected, eligible, failed, needProgress);
  assert.equal(inspect(first), 'progress');
  assert.equal(inspect(first, true, null, false), 'waiting');
  source = replacement;
  assert.equal(inspect(first), 'retired', 'same-ID late event cannot extend an abandoned source');
  assert.equal(inspect(replacement), 'progress');
  loaded = true;
  assert.equal(inspect(first), 'retired', 'stale ready event cannot mark a replacement');
  assert.equal(inspect(replacement), 'ready');
  assert.equal(inspect(replacement, false), 'retired', 'manual provider choice owns recovery');
  assert.equal(inspect(replacement, true, replacement), 'retired', 'an explicit source failure is not readiness');
  attached = null;
  assert.equal(inspect(replacement), 'retired', 'detached loaded source is not readiness');
});
