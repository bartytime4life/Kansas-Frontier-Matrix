import { createHash } from 'node:crypto';
const digest = value => createHash('sha256').update(value).digest('hex');
export const BOUNDARY_MARKERS = [0, 23, 24, 30, 31, 32, 63, 64, 127, 255, 4095, 9999];

/** Artificial stress fixture. No real source identifiers, admission or page URLs. */
export function syntheticFixture(count = 10000) {
  const corpus = {
    format: 'kfm-newspaper-corpus-v2', id: `synthetic-${count}-pages-v1`, evidenceClass: 'synthetic',
    parentSnapshotSha256: digest(`synthetic-fixture-v1:${count}`), sourceRevision: 'synthetic-generator-v1',
    retrievedAt: '2000-01-01T00:00:00.000Z', inventoryScope: 'complete-selected-frame',
    verificationScope: 'Artificial deterministic software fixture; no historical evidence.',
    sources: [{ id: 'synthetic-source', title: 'Synthetic test source — not an archive', provider: 'Synthetic generator', url: null, rightsUrl: null,
      admissionStatus: 'test-only-not-admitted', permissions: { measure: true, link: false, exportMetrics: true, snippet: false, rawOcrExport: false },
      verificationScope: 'Synthetic fixture only' }],
    titles: [{ id: 'synthetic-title', label: 'Synthetic test title', language: 'synthetic', frequency: 'synthetic' }], issues: [], pages: []
  };
  for (let n = 0; n < count; n++) {
    const issueNumber = Math.floor(n / 50);
    const date = new Date(Date.UTC(2000, 0, issueNumber + 1)).toISOString().slice(0, 10);
    const issueId = `synthetic-issue-${String(issueNumber).padStart(6, '0')}`;
    if (n % 50 === 0) corpus.issues.push({ id: issueId, titleId: 'synthetic-title', sourceId: 'synthetic-source', date, edition: 1,
      url: null, inventoryUrl: null, inventorySha256: digest(issueId), inventoriedPageCount: Math.min(50, count - n), inventoryVerification: 'Synthetic' });
    const counts = Object.create(null);
    counts.alpha = 2;
    if (n % 2 === 0) counts.beta = 3;
    if (BOUNDARY_MARKERS.includes(n)) counts.needle = 1;
    counts['marker' + String(n).padStart(6, '0')] = 1;
    const text = JSON.stringify(counts);
    corpus.pages.push({ id: `synthetic-page-${String(n).padStart(6, '0')}`, sourceId: 'synthetic-source', titleId: 'synthetic-title', issueId,
      date, number: n % 50 + 1, url: null, ocrUrl: null, ocrSha256: digest(text), ocrDigestKind: 'synthetic-fixture-content-sha256',
      indexStatus: 'verified-ocr', integrityVerified: true, verificationScope: 'Synthetic fixture only',
      terms: Object.keys(counts).sort(), termCounts: counts, tokenTotal: Object.values(counts).reduce((a, b) => a + b, 0) });
  }
  const policies = [{ sourceId: 'synthetic-source', scope: 'synthetic-test', decisionRef: 'Local isolated test fixture; no admission authority.',
    permissions: { measure: true, link: false, exportMetrics: true, snippet: false, rawOcrExport: false } }];
  return { corpus, policies };
}

export function syntheticQuery(terms = ['needle', 'beta']) {
  return { terms, cohortA: { titleIds: [], dateFrom: '2000-01-01', dateTo: '2005-12-31' },
    cohortB: { titleIds: [], dateFrom: '2000-01-01', dateTo: '2005-12-31' } };
}
