import test from 'node:test';
import assert from 'node:assert/strict';
import { terrainReadinessTransitionRecorder } from './terrain-detail-browser-fixtures.mjs';

function entry(elapsedMs, { provider = 'usgs-3dep', instance = 1, loaded = false,
  attachedTerrain = 'kfm-terrain-dem', surface = null, type = 'sourcedata' } = {}) {
  return { elapsedMs, type, currentTerrain: { provider, instance, loaded },
    currentRelief: null, attachedTerrain, surface };
}

test('terrain transition evidence survives repeated identical source events and records late readiness separately', () => {
  const trace = { dropped: {} }, observe = terrainReadinessTransitionRecorder(trace);
  const loading = { terrain: 'USGS 3DEP · DEM loading', announcement: null };
  observe(entry(0, { surface: loading, type: 'surface' }));
  for (let tick = 1; tick <= 300; tick++) observe(entry(tick));
  observe(entry(10397, { surface: { terrain: 'Mapzen · DEM loading', announcement: 'Fallback' }, type: 'surface' }));
  observe(entry(16860, { loaded: true, attachedTerrain: null }));
  observe(entry(16862, { provider: 'mapzen', instance: 2, attachedTerrain: null }));
  observe(entry(17165, { provider: 'mapzen', instance: 2, loaded: true }));
  assert.deepEqual(trace.transitions.map(x => x.elapsedMs), [0, 10397, 16860, 16862, 17165]);
  assert.equal(trace.transitions[1].terrain.provider, 'usgs-3dep', 'visible intent does not relabel the current source');
  assert.equal(trace.transitions[2].terrain.loaded, true);
  assert.equal(trace.transitions[2].attachedTerrain, null, 'source-loaded is not attached terrain');
  assert.equal(trace.transitions[4].terrain.provider, 'mapzen');
  assert.equal(trace.dropped.transitions, 0);
});

test('terrain transition storage has an independent first-and-recent bound', () => {
  const trace = { dropped: { events: 7, errors: 1 } }, observe = terrainReadinessTransitionRecorder(trace, 4);
  for (let i = 0; i < 7; i++) observe(entry(i, { instance: i + 1 }));
  assert.deepEqual(trace.transitions.map(x => x.elapsedMs), [0, 1, 5, 6]);
  assert.deepEqual(trace.dropped, { events: 7, errors: 1, transitions: 3 });
});

test('serialized test-only recorder is self-contained', () => {
  const factory = new Function('return (' + terrainReadinessTransitionRecorder.toString() + ')')();
  const trace = { dropped: {} }, observe = factory(trace);
  observe(entry(0)); observe(entry(1, { loaded: true }));
  assert.equal(trace.transitions.length, 2);
});
