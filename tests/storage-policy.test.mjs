import test from 'node:test';
import assert from 'node:assert/strict';
import { storagePolicy, storagePlan } from '../scripts/pc-pipeline/storage-policy.mjs';
test('defaults reserve hosting for one compact release; settings cannot remove hard bounds', () => {
  assert.deepEqual(storagePolicy({}), { priority: ['nws-alerts','usgs-streamflow','usgs-earthquakes'], maxPublicationsPerTick: 1, maxBytesPerTick: 8388608 });
  for (const storagePolicyValue of [null, [], { priority: ['nws-alerts','nws-alerts'] }, { priority: ['nws-alerts'] }, { maxBytesPerTick: Infinity }, { maxBytesPerTick: 1 }, { maxPublicationsPerTick: 4 }, { uploadRaw: true }]) {
    assert.throws(() => storagePolicy({ storagePolicy: storagePolicyValue }), /STORAGE_POLICY_INVALID/);
  }
  const policy = storagePolicy({ storagePolicy: { priority: ['usgs-streamflow','nws-alerts'], maxPublicationsPerTick: 2, maxBytesPerTick: 16777216 } });
  assert.equal(policy.priority[0], 'usgs-streamflow');
  const plan = storagePlan({ publish: false, sources: ['nws-alerts'], root: '/private/not-for-export' });
  assert.equal(plan.publicationEnabled, false); assert.equal(plan.capacity, 'unverified'); assert.doesNotMatch(JSON.stringify(plan), /not-for-export/);
});
