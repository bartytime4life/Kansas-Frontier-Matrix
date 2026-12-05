import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, canonicalJSON, csvCell, latestOnly, verifyReceipt } from '../app/labs/newspaper-pulse/cohort-v2.mjs';
import { syntheticFixture, syntheticQuery, BOUNDARY_MARKERS } from './fixtures/newspaper-pulse-synthetic.mjs';

test('10,000 pages keep every boundary marker distinct beyond 24/31/32/64/127', () => {
  const { corpus, policies } = syntheticFixture();
  const engine = createEngine(corpus, policies);
  assert.deepEqual(engine.lookup('needle'), BOUNDARY_MARKERS.map(i => `synthetic-page-${String(i).padStart(6, '0')}`));
  const result = engine.compare(syntheticQuery());
  assert.equal(result.outcome, 'ANSWER');
  for (const c of result.cohorts) {
    assert.equal(c.coverage.searchablePages, 10000);
    assert.equal(c.coverage.indexedIssues, 200);
    assert.equal(c.termMetrics[0].matchedPages, 12);
    assert.equal(c.termMetrics[1].matchedPages, 5000);
    assert.equal(c.termMetrics[0].occurrences, 12);
    assert.equal(c.termMetrics[1].occurrences, 15000);
    assert.equal(c.termMetrics[0].tokenTotal, 45012);
  }
  assert.equal(result.evidence.length, 10000, 'overlap does not duplicate evidence');
  assert.ok(result.evidence.every(p => p.url === null));
  assert.ok(result.warnings.some(w => w.code === 'SYNTHETIC_ONLY'));
});

test('postings agree with an independent modulo predicate for every page', () => {
  const { corpus, policies } = syntheticFixture(257);
  const engine = createEngine(corpus, policies);
  const beta = new Set(engine.lookup('beta'));
  for (let i = 0; i < 257; i++) assert.equal(beta.has(`synthetic-page-${String(i).padStart(6, '0')}`), i % 2 === 0);
  const index = engine.sourceIndex();
  for (const p of index.postingLists) {
    assert.equal(new Set(p.ordinals).size, p.ordinals.length);
    assert.ok(p.ordinals.every((v, i) => v >= 0 && v < 257 && (i === 0 || v > p.ordinals[i - 1])));
  }
});

test('complete frequency data uses the same eligible-page denominator', () => {
  const { corpus, policies } = syntheticFixture(2);
  const result = createEngine(corpus, policies).compare(syntheticQuery(['alpha', 'beta']));
  const [a, b] = result.cohorts[0].termMetrics;
  assert.equal(a.occurrences, 4);
  assert.equal(b.occurrences, 3);
  assert.equal(a.tokenTotal, 10);
  assert.equal(a.tokenRatePer10000, 4000);
  assert.equal(b.tokenRatePer10000, 3000);
});

test('missing and empty OCR are excluded rather than transformed into negative matches', () => {
  const { corpus, policies } = syntheticFixture(4);
  Object.assign(corpus.pages[0], { indexStatus: 'missing-ocr', terms: [], tokenTotal: null, termCounts: null, ocrSha256: null });
  Object.assign(corpus.pages[1], { terms: [], tokenTotal: 0, termCounts: {} });
  const result = createEngine(corpus, policies).compare(syntheticQuery());
  const c = result.cohorts[0];
  assert.equal(c.coverage.inventoryPages, 4);
  assert.equal(c.coverage.searchablePages, 2);
  assert.equal(c.coverage.missingOcrPages, 1);
  assert.equal(c.coverage.excludedReasons.EMPTY_OCR, 1);
  assert.ok(c.pages.slice(0, 2).every(p => p.matches === null));
  assert.equal(c.termMetrics[1].matchedPages, 1);
  assert.equal(c.termMetrics[1].pageShare, 0.5);
});

test('no supplied policy is DENY and cannot be overridden by corpus permissions', () => {
  const { corpus } = syntheticFixture(2);
  const engine = createEngine(corpus, []);
  const result = engine.compare(syntheticQuery());
  assert.equal(result.outcome, 'DENY');
  assert.equal(result.cohorts[0].termMetrics[0].pageShare, null);
  assert.deepEqual(engine.lookup('alpha'), []);
  assert.ok(result.evidence.every(p => p.url === null && p.matches === null));
});

test('measurement permission does not silently grant export permission', async () => {
  const { corpus, policies } = syntheticFixture(2);
  delete policies[0].permissions.exportMetrics;
  const engine = createEngine(corpus, policies);
  const result = engine.compare(syntheticQuery());
  assert.equal(result.outcome, 'ANSWER');
  await assert.rejects(engine.receipt(result), { code: 'EXPORT_DENIED' });
  assert.throws(() => engine.csv(result), { code: 'EXPORT_DENIED' });
});

test('synthetic policy cannot promote a historical corpus', () => {
  const { corpus, policies } = syntheticFixture(2);
  corpus.evidenceClass = 'historical';
  corpus.sources[0].url = 'https://example.org/synthetic';
  corpus.sources[0].rightsUrl = 'https://example.org/synthetic-rights';
  for (const p of corpus.pages) p.url = 'https://example.org/' + p.id;
  assert.equal(createEngine(corpus, policies).compare(syntheticQuery()).outcome, 'DENY');
});

test('duplicate canonical page identity is rejected even with another row ID', () => {
  const { corpus, policies } = syntheticFixture(2);
  corpus.pages[1].number = corpus.pages[0].number;
  assert.throws(() => createEngine(corpus, policies), { code: 'DUPLICATE_CANONICAL_PAGE' });
});

test('malformed provenance, term counts and statuses fail validation', () => {
  const cases = [
    [p => p.url = 'javascript:alert(1)', 'INVALID_PAGE_PROVENANCE'],
    [p => p.tokenTotal++, 'TOKEN_TOTAL_MISMATCH'],
    [p => p.terms.push(p.terms[0]), 'DUPLICATE_PAGE_TERM'],
    [p => p.indexStatus = 'probably-fine', 'INVALID_INDEX_STATUS'],
    [p => p.ocrSha256 = 'bogus', 'MISSING_OCR_DIGEST'],
    [p => p.date = '2000-01-02', 'PAGE_ISSUE_MISMATCH']
  ];
  for (const [change, code] of cases) {
    const { corpus, policies } = syntheticFixture(2);
    change(corpus.pages[0]);
    assert.throws(() => createEngine(corpus, policies), { code });
  }
});

test('resource bounds return no partial complete answer', () => {
  const { corpus, policies } = syntheticFixture(4);
  assert.throws(() => createEngine(corpus, policies, { pages: 3 }), { code: 'PAGE_BUDGET_EXCEEDED' });
  assert.throws(() => createEngine(corpus, policies, { bytes: 100 }), { code: 'BYTE_BUDGET_EXCEEDED' });
  assert.throws(() => createEngine(corpus, policies, { postings: 2 }), { code: 'POSTING_BUDGET_EXCEEDED' });
  assert.throws(() => createEngine(corpus, policies, { terms: 1 }), { code: 'TERM_BUDGET_EXCEEDED' });
  const result = createEngine(corpus, policies, { queryPages: 2 }).compare(syntheticQuery());
  assert.equal(result.outcome, 'ABSTAIN');
  assert.equal(result.warnings[0].code, 'QUERY_PAGE_BUDGET_EXCEEDED');
  assert.deepEqual(result.cohorts, []);
});

test('immutable engine state does not follow later caller mutation', () => {
  const { corpus, policies } = syntheticFixture(2);
  const engine = createEngine(corpus, policies);
  const before = engine.compare(syntheticQuery());
  corpus.pages.length = 0;
  policies[0].permissions.measure = false;
  assert.deepEqual(engine.compare(syntheticQuery()), before);
  assert.throws(() => engine.corpus.pages.push({}), TypeError);
});

test('new OCR version changes receipt while old engine still replays original evidence', async () => {
  const { corpus, policies } = syntheticFixture(2);
  const first = createEngine(corpus, policies);
  const oldReceipt = await first.receipt(first.compare(syntheticQuery()));
  corpus.pages[0].ocrSha256 = 'f'.repeat(64);
  corpus.id = 'synthetic-corrected-v2';
  const second = createEngine(corpus, policies);
  const nextReceipt = await second.receipt(second.compare(syntheticQuery()));
  assert.notEqual(nextReceipt.integrity.bodySha256, oldReceipt.integrity.bodySha256);
  assert.ok(await verifyReceipt(oldReceipt));
  assert.deepEqual(await first.receipt(first.compare(syntheticQuery())), oldReceipt);
});

test('CSV escaping protects formula prefixes and distinguishes missing from zero', () => {
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(0), '"0"');
  for (const formula of ['=SUM(A1:A2)', '+danger', '-danger', '@danger', '\tcommand']) assert.ok(csvCell(formula).startsWith('"\''));
  assert.equal(csvCell('a"b,c'), '"a""b,c"');
});

test('prototype-name words are ordinary exact tokens, never object properties', () => {
  const { corpus, policies } = syntheticFixture(2);
  const engine = createEngine(corpus, policies);
  assert.deepEqual(engine.lookup('constructor'), []);
  const result = engine.compare(syntheticQuery(['constructor', 'alpha']));
  assert.equal(result.cohorts[0].termMetrics[0].matchedPages, 0);
});

test('latest-only helper suppresses late results and explicit cancellation', async () => {
  const pending = new Map(); const commits = [];
  const gate = latestOnly(key => new Promise(resolve => pending.set(key, resolve)), value => commits.push(value));
  const old = gate.run('old'); const current = gate.run('current');
  pending.get('current')('new evidence');
  assert.equal((await current).status, 'committed');
  pending.get('old')('obsolete evidence');
  assert.equal((await old).status, 'stale');
  const cancelled = gate.run('cancel'); gate.cancel(); pending.get('cancel')('cancelled');
  assert.equal((await cancelled).status, 'stale');
  assert.deepEqual(commits, ['new evidence']);
});

test('canonical serialization rejects invalid numeric evidence', () => {
  for (const invalid of [NaN, Infinity, undefined, { n: Infinity }]) assert.throws(() => canonicalJSON(invalid));
  assert.equal(canonicalJSON({ z: 1, a: 2 }), '{"a":2,"z":1}');
});

test('metric receipts export selected permitted metadata without raw extensions or denied links', async () => {
  const { corpus, policies } = syntheticFixture(2);
  corpus.sources[0].url = 'https://example.invalid/restricted-source';
  corpus.sources[0].rightsUrl = 'https://example.invalid/restricted-rights';
  corpus.sources[0].rawOcr = 'DO_NOT_EXPORT_SOURCE_OCR';
  corpus.sources[0].provider = { privateText: 'DO_NOT_EXPORT_NESTED_PROVIDER' };
  corpus.issues[0].url = 'https://example.invalid/restricted-issue';
  corpus.issues[0].inventoryUrl = 'https://example.invalid/restricted-inventory';
  corpus.issues[0].rawOcr = 'DO_NOT_EXPORT_ISSUE_OCR';
  policies[0].permissions.rawOcrExport = false;
  policies[0].permissions.localExtension = 'DO_NOT_EXPORT_POLICY_EXTENSION';
  corpus.sources.push({ id: 'unselected-source', title: 'DO_NOT_EXPORT_UNSELECTED_SOURCE', url: null, rightsUrl: null });
  policies.push({ sourceId: 'unselected-source', scope: 'synthetic-test', decisionRef: 'Unselected fixture', permissions: { measure: false, exportMetrics: false } });
  const engine = createEngine(corpus, policies);
  const receipt = await engine.receipt(engine.compare(syntheticQuery()));
  assert.deepEqual(receipt.sources.map(s => s.id), ['synthetic-source']);
  assert.deepEqual(receipt.policies.map(p => p.sourceId), ['synthetic-source']);
  assert.equal(receipt.sources[0].url, null);
  assert.equal(receipt.sources[0].rightsUrl, null);
  assert.equal(receipt.issueInventories[0].url, null);
  assert.equal(receipt.issueInventories[0].inventoryUrl, null);
  assert.equal(receipt.sources[0].provider, null);
  assert.doesNotMatch(JSON.stringify(receipt), /DO_NOT_EXPORT_|example\.invalid/);
  assert.ok(await verifyReceipt(receipt));
});

test('receipt hashing cannot observe caller mutation after its replay check', async () => {
  const { corpus, policies } = syntheticFixture(2);
  const engine = createEngine(corpus, policies);
  const result = engine.compare(syntheticQuery());
  const expected = structuredClone(result);
  const pendingReceipt = engine.receipt(result);
  result.evidence.length = 0;
  result.cohorts[0].termMetrics[0].matchedPages = 999;
  result.cohorts[0].selection.titleIds.push('invalid-after-check');
  const receipt = await pendingReceipt;
  assert.deepEqual(receipt.comparison, expected);
  assert.deepEqual(receipt.issueInventories.map(i => i.id), ['synthetic-issue-000000']);
  assert.ok(await verifyReceipt(receipt));
});

test('an issue with no searchable OCR has unavailable hits while valid nonmatches remain zero', () => {
  const { corpus, policies } = syntheticFixture(51);
  for (const page of corpus.pages.slice(0, 50)) Object.assign(page, { indexStatus: 'missing-ocr', terms: [], termCounts: null, tokenTotal: null, ocrSha256: null });
  const result = createEngine(corpus, policies).compare(syntheticQuery());
  const [missing, available] = result.cohorts[0].issues;
  assert.equal(missing.searchablePages, 0);
  assert.deepEqual(missing.hits, [null, null]);
  assert.deepEqual(missing.shares, [null, null]);
  assert.equal(available.searchablePages, 1);
  assert.deepEqual(available.hits, [0, 1]);
  assert.deepEqual(available.shares, [0, 1]);
});

test('declared issue inventories must reconcile with represented page metadata', () => {
  for (const count of [0, 1, 100]) {
    const { corpus, policies } = syntheticFixture(2);
    corpus.issues[0].inventoriedPageCount = count;
    assert.throws(() => createEngine(corpus, policies), { code: 'ISSUE_INVENTORY_COUNT_MISMATCH' });
  }
  for (const count of [-1, 1.5, '2', NaN]) {
    const { corpus, policies } = syntheticFixture(2);
    corpus.issues[0].inventoriedPageCount = count;
    assert.throws(() => createEngine(corpus, policies), { code: 'INVALID_ISSUE_INVENTORY_COUNT' });
  }
});

test('unknown issue inventory size cannot inherit a complete frame claim', async () => {
  for (const count of [null, undefined]) {
    const { corpus, policies } = syntheticFixture(2);
    if (count === undefined) delete corpus.issues[0].inventoriedPageCount;
    else corpus.issues[0].inventoriedPageCount = count;
    const engine = createEngine(corpus, policies);
    const result = engine.compare(syntheticQuery());
    assert.equal(result.outcome, 'ANSWER', 'represented page measurements remain available within their disclosed scope');
    assert.equal(result.cohorts[0].coverage.searchablePages, 2);
    assert.equal(result.cohorts[0].coverage.unknownInventory, true);
    assert.ok(result.warnings.some(w => w.code === 'UNKNOWN_INVENTORY'));
    const receipt = await engine.receipt(result);
    assert.equal(receipt.issueInventories[0].inventoriedPageCount, null);
    assert.ok(await verifyReceipt(receipt));
  }
});

test('selected issues without page rows retain their identity and zero-or-unknown inventory', async () => {
  for (const count of [0, null]) {
    const { corpus, policies } = syntheticFixture(0);
    corpus.issues.push({ id: 'synthetic-empty-issue', titleId: 'synthetic-title', sourceId: 'synthetic-source', date: '2000-01-01', edition: 1,
      url: null, inventoryUrl: null, inventorySha256: 'a'.repeat(64), inventoriedPageCount: count, inventoryVerification: 'Synthetic' });
    const engine = createEngine(corpus, policies);
    const result = engine.compare(syntheticQuery());
    assert.equal(result.outcome, 'ABSTAIN');
    assert.equal(result.evidence.length, 0);
    for (const cohort of result.cohorts) {
      assert.equal(cohort.coverage.issueCount, 1);
      assert.equal(cohort.coverage.indexedIssues, 0);
      assert.equal(cohort.coverage.unknownInventory, count === null);
      assert.equal(cohort.issues[0].id, 'synthetic-empty-issue');
      assert.equal(cohort.issues[0].inventoriedPageCount, count);
      assert.deepEqual(cohort.issues[0].hits, [null, null]);
      assert.deepEqual(cohort.issues[0].shares, [null, null]);
    }
    const receipt = await engine.receipt(result);
    assert.equal(receipt.issueInventories.length, 1);
    assert.equal(receipt.issueInventories[0].id, 'synthetic-empty-issue');
    assert.equal(receipt.issueInventories[0].inventoriedPageCount, count);
    assert.deepEqual(receipt.sources.map(s => s.id), ['synthetic-source']);
    assert.ok(await verifyReceipt(receipt));
  }
});

test('a selected issue with no pages cannot bypass metric export permissions', async () => {
  const { corpus, policies } = syntheticFixture(0);
  corpus.issues.push({ id: 'synthetic-restricted-empty-issue', titleId: 'synthetic-title', sourceId: 'synthetic-source', date: '2000-01-01', edition: 1,
    url: null, inventoryUrl: null, inventorySha256: 'a'.repeat(64), inventoriedPageCount: null });
  policies[0].permissions.exportMetrics = false;
  const engine = createEngine(corpus, policies);
  const result = engine.compare(syntheticQuery());
  assert.equal(result.evidence.length, 0);
  assert.equal(result.cohorts[0].coverage.issueCount, 1);
  await assert.rejects(engine.receipt(result), { code: 'EXPORT_DENIED' });
  assert.throws(() => engine.csv(result), { code: 'EXPORT_DENIED' });
});
