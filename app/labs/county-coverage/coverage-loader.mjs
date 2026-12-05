import { PUBLIC_LAB_SNAPSHOTS } from '../public-snapshots.mjs';
import { loadPublicLabSnapshot } from '../snapshot-loader.mjs';
import { loadDroughtSnapshot } from '../county-drought/snapshot-loader.mjs';

const STORY_IDS = new Set(['census-mosaic', 'county-conditions', 'air-and-health']);

export function coverageDescriptors(droughtManifest) {
  return {
    ...Object.fromEntries([...STORY_IDS].map(id => [id, PUBLIC_LAB_SNAPSHOTS[id]])),
    'county-drought': {
      path: droughtManifest.snapshot.url, sha256: droughtManifest.snapshot.sha256,
      bytes: droughtManifest.snapshot.bytes, records: droughtManifest.snapshot.records,
      observed: droughtManifest.period, retrievedAt: droughtManifest.generatedAt,
    },
  };
}

/** Four existing public files only. Each existing loader verifies bytes, hash and contract. */
export async function loadCoverageSource(id, droughtManifest, options = {}) {
  if (id === 'county-drought') {
    return { state: 'ready', value: await loadDroughtSnapshot(droughtManifest, options) };
  }
  if (!STORY_IDS.has(id)) throw new Error('This dataset is outside the county coverage board.');
  const result = await loadPublicLabSnapshot(id, {
    signal: options.signal, fetcher: options.fetchImpl ?? globalThis.fetch,
    digest: (options.cryptoImpl ?? globalThis.crypto)?.subtle,
  });
  if (result.state !== 'ready') throw new Error('The captured file could not be read and verified.');
  return { state: 'ready', value: result.bundle };
}
