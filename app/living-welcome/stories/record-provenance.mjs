// Keep provider acquisition clocks separate from preparation of the public bundle.
// These are bundle-wide receipt clocks, not inferred per-record observation dates.
export function recordExportProvenance(bundle, snapshotSha256) {
  const data = bundle?.data || {};
  const snapshots = data.sourceSnapshots || (data.sourceSnapshot ? [data.sourceSnapshot] : []);
  const publicHash = typeof snapshotSha256 === 'string' && /^[a-f0-9]{64}$/.test(snapshotSha256) ? snapshotSha256 : null;
  const rawHashes = snapshots.map(snapshot => snapshot.rawSha256 || '').join(' | ');
  const clocks = snapshots.map(snapshot => snapshot.retrievedAt || '');
  return {
    publicHash,
    snapshotHash: publicHash || rawHashes,
    rawHashes,
    // A public inventory may have many paged receipts with repeated clocks.
    // Preserve every distinct capture time without repeating identical values.
    retrievedAt: (publicHash ? [...new Set(clocks.filter(Boolean))] : clocks).join(' | '),
    preparedAt: bundle?.built_at || '',
  };
}
