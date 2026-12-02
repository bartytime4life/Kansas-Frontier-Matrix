import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { bridgeLegacy, createEngine, normalizeWord, validDate, verifyReceipt, canonicalJSON } from '../app/labs/newspaper-pulse/cohort-v2.mjs';

const SNAPSHOT_SHA256 = 'e7fd8db60fcae4b299fed36285c3ae9f5eb3e14ed8101f65685870a7683e2479';
const snapshotBytes = await readFile(new URL('../app/labs/newspaper-pulse/reflector-cohort.json', import.meta.url));
assert.equal(createHash('sha256').update(snapshotBytes).digest('hex'), SNAPSHOT_SHA256, 'tests must use the exact preserved evidence bytes');
const snapshot = JSON.parse(snapshotBytes);
const binding = { snapshotSha256: SNAPSHOT_SHA256, sourceRevision: '75378d253f7676a0a5a470aa0ab7ab4fac402d0f' };
const bridged = bridgeLegacy(snapshot, binding);
const engine = createEngine(bridged.corpus, bridged.policies);
const selection = (dateFrom, dateTo = dateFrom, titleIds = []) => ({ titleIds, dateFrom, dateTo });
const originalQuery = (terms = ['school', 'teacher']) => ({
  terms,
  cohortA: selection('1890-01-02'),
  cohortB: selection('1900-01-04'),
});
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} differs from ${expected}`);

// These values were independently extracted with integer division/remainder,
// not by calling the implementation's bitwise predecessor or new measurement helper.
const GOLDENS = [
  ['school', 4, 8], ['teacher', 4, 4], ['election', 3, 3], ['council', 4, 3],
  ['hospital', 1, 3], ['fever', 6, 4], ['wedding', 3, 4], ['church', 4, 6],
  ['bank', 4, 6], ['merchants', 2, 1], ['snow', 3, 3], ['storm', 4, 2],
  ['wheat', 4, 5], ['cattle', 5, 4], ['railroad', 7, 4], ['depot', 2, 1],
];

// All rows below are artificial, including their dates. They are unit-test inputs,
// never additional historical evidence or an admission claim.
function synthetic(rows) {
  const sourceId = 'synthetic-source-measurement-tests';
  const issueMap = new Map();
  const titleMap = new Map();
  const sequence = new Map();
  const pages = rows.map((row, index) => {
    const titleId = row.titleId ?? 'synthetic-title';
    titleMap.set(titleId, { id: titleId, label: `Artificial fixture ${titleId}`, language: row.language ?? 'English', frequency: row.frequency ?? 'Weekly' });
    const date = row.date ?? '1890-01-02';
    const issueId = `synthetic/${titleId}/${date}/ed-1`;
    issueMap.set(issueId, { id: issueId, titleId, sourceId, date, edition: 1, url: null, inventoryUrl: null, inventorySha256: 'c'.repeat(64), inventoriedPageCount: 0 });
    const number = (sequence.get(issueId) ?? 0) + 1;
    sequence.set(issueId, number);
    const indexStatus = row.indexStatus ?? 'verified-ocr';
    const counts = row.counts ?? { school: 1, teacher: 1 };
    const present = indexStatus === 'verified-ocr';
    return {
      id: `synthetic/page-${String(index).padStart(4, '0')}`, sourceId, titleId, issueId, date, number,
      url: null, ocrUrl: null, ocrSha256: present ? 'b'.repeat(64) : null,
      indexStatus, integrityVerified: present, verificationScope: 'Artificial test bytes only; no archive source.',
      terms: present ? Object.keys(counts).sort() : [],
      termCounts: present ? counts : null,
      tokenTotal: present ? Object.values(counts).reduce((sum, n) => sum + n, 0) : null,
    };
  });
  for (const issue of issueMap.values()) issue.inventoriedPageCount = sequence.get(issue.id);
  return {
    corpus: {
      format: 'kfm-newspaper-corpus-v2', id: 'synthetic-measurement-regressions', evidenceClass: 'synthetic',
      parentSnapshotSha256: 'a'.repeat(64), sourceRevision: 'synthetic-fixture-not-a-git-revision',
      retrievedAt: 'synthetic-fixture-no-retrieval', inventoryScope: 'complete-selected-frame', verificationScope: 'Synthetic tests only.',
      sources: [{ id: sourceId, title: 'Artificial test source', url: null, rightsUrl: null }],
      titles: [...titleMap.values()], issues: [...issueMap.values()], pages,
    },
    policies: [{ sourceId, scope: 'synthetic-test', decisionRef: 'Synthetic fixture; no source admission', pageIds: pages.map(p => p.id), permissions: { measure: true, exportMetrics: true } }],
  };
}

for (let index = 0; index < GOLDENS.length; index += 2) {
  const pair = GOLDENS.slice(index, index + 2);
  test(`legacy golden page counts and shares: ${pair.map(r => r[0]).join(' / ')}`, () => {
    const result = engine.compare(originalQuery(pair.map(r => r[0])));
    assert.equal(result.outcome, 'ANSWER');
    for (let cohort = 0; cohort < 2; cohort++) {
      const actual = result.cohorts[cohort];
      const denominator = cohort === 0 ? 8 : 12;
      assert.equal(actual.coverage.inventoryPages, denominator);
      assert.equal(actual.coverage.searchablePages, denominator);
      assert.equal(actual.coverage.excludedPages, 0);
      for (let term = 0; term < 2; term++) {
        const expected = pair[term][cohort + 1];
        assert.equal(actual.termMetrics[term].matchedPages, expected);
        near(actual.termMetrics[term].pageShare, expected / denominator);
      }
    }
  });
}

test('changing queried words never changes selected denominator membership', () => {
  const first = engine.compare(originalQuery(['school', 'teacher']));
  const second = engine.compare(originalQuery(['railroad', 'zzqneveroccurs']));
  assert.equal(second.outcome, 'ANSWER');
  for (let index = 0; index < 2; index++) {
    assert.deepEqual(second.cohorts[index].coverage, first.cohorts[index].coverage);
    assert.deepEqual(second.cohorts[index].pages.map(p => p.id), first.cohorts[index].pages.map(p => p.id));
    assert.equal(second.cohorts[index].termMetrics[1].matchedPages, 0);
    assert.equal(second.cohorts[index].termMetrics[1].pageShare, 0);
  }
});

test('pooled page weighting and equal issue weighting remain distinct', () => {
  const both = selection('1890-01-02', '1900-01-04');
  const result = engine.compare({ terms: ['school', 'teacher'], cohortA: both, cohortB: selection('1900-01-04') });
  assert.equal(result.cohorts[0].coverage.searchablePages, 20);
  assert.equal(result.cohorts[0].coverage.indexedIssues, 2);
  assert.equal(result.cohorts[0].termMetrics[0].matchedPages, 12);
  near(result.cohorts[0].termMetrics[0].pageShare, 12 / 20);
  near(result.cohorts[0].termMetrics[0].equalIssueShare, (4 / 8 + 8 / 12) / 2);
  assert.notEqual(result.cohorts[0].termMetrics[0].pageShare, result.cohorts[0].termMetrics[0].equalIssueShare);
  assert.ok(result.warnings.some(w => w.code === 'OVERLAPPING_COHORTS'));
});

test('zero matches with a known denominator differs from an empty cohort', () => {
  const zero = engine.compare(originalQuery(['zzqneveroccurs', 'school']));
  assert.equal(zero.outcome, 'ANSWER');
  assert.equal(zero.cohorts[0].termMetrics[0].matchedPages, 0);
  const empty = engine.compare({ ...originalQuery(), cohortA: selection('1891-01-01', '1891-12-31') });
  assert.equal(empty.outcome, 'ABSTAIN');
  assert.equal(empty.cohorts[0].coverage.inventoryPages, 0);
  assert.equal(empty.cohorts[0].coverage.searchablePages, 0);
  assert.equal(empty.cohorts[0].termMetrics[0].matchedPages, null);
  assert.equal(empty.cohorts[0].termMetrics[0].pageShare, null);
  assert.equal(empty.cohorts[0].termMetrics[0].equalIssueShare, null);
});

test('missing OCR is excluded and a zero-OCR issue is not treated as a 0% issue', () => {
  const fixture = synthetic([
    { date: '1890-01-02', counts: { school: 1, other: 1 } },
    { date: '1890-02-06', indexStatus: 'missing-ocr' },
    { date: '1900-01-04', counts: { school: 1, other: 1 } },
  ]);
  const local = createEngine(fixture.corpus, fixture.policies);
  const result = local.compare({ ...originalQuery(), cohortA: selection('1890-01-01', '1890-12-31') });
  const cohort = result.cohorts[0];
  assert.equal(cohort.coverage.inventoryPages, 2);
  assert.equal(cohort.coverage.searchablePages, 1);
  assert.equal(cohort.coverage.missingOcrPages, 1);
  assert.equal(cohort.coverage.issueCount, 2);
  assert.equal(cohort.coverage.indexedIssues, 1);
  assert.equal(cohort.termMetrics[0].pageShare, 1);
  assert.equal(cohort.termMetrics[0].equalIssueShare, 1);
  assert.equal(cohort.pages.find(p => !p.eligible).matches, null);
});

test('an all-missing-OCR cohort abstains instead of returning zero', () => {
  const fixture = synthetic([{ indexStatus: 'missing-ocr' }, { date: '1900-01-04' }]);
  const result = createEngine(fixture.corpus, fixture.policies).compare(originalQuery());
  assert.equal(result.outcome, 'ABSTAIN');
  assert.equal(result.cohorts[0].termMetrics[0].matchedPages, null);
  assert.equal(result.cohorts[0].coverage.missingOcrPages, 1);
});

test('empty OCR cannot become searchable zero-match evidence', () => {
  const fixture = synthetic([{ counts: {} }, { date: '1900-01-04' }]);
  let local;
  try { local = createEngine(fixture.corpus, fixture.policies); }
  catch (error) {
    assert.ok(['INVALID_FREQUENCY_DATA', 'EMPTY_OCR', 'INVALID_EMPTY_OCR'].includes(error.code), `unexpected rejection: ${error.code}`);
    return;
  }
  const result = local.compare(originalQuery());
  assert.equal(result.outcome, 'ABSTAIN');
  assert.equal(result.cohorts[0].coverage.searchablePages, 0);
  assert.equal(result.cohorts[0].termMetrics[0].matchedPages, null);
});

test('word normalization is explicit Unicode NFKC plus lowercase, without phrase or stem expansion', () => {
  const examples = [[' Ｓｃｈｏｏｌ ', 'school'], ['TEACHER', 'teacher'], ['Cafe\u0301', 'café'], ['ſchool', 'school'], ['ﬀ', 'ff'], ['学校', '学校']];
  for (const [input, expected] of examples) assert.equal(normalizeWord(input), expected);
  for (const invalid of ['', 'two words', 'school-teacher', 'teacher*', '!', '🚂', 'a'.repeat(41), null, 123]) assert.equal(normalizeWord(invalid), null);
  const fullwidth = engine.compare(originalQuery(['ＳＣＨＯＯＬ', 'Ｔｅａｃｈｅｒ']));
  assert.deepEqual(fullwidth.terms, ['school', 'teacher']);
  assert.equal(fullwidth.cohorts[0].termMetrics[0].matchedPages, 4);
  assert.equal(engine.compare(originalQuery(['school', 'ＳＣＨＯＯＬ'])).outcome, 'ERROR');
});

test('legacy page presence never fabricates occurrences, token totals or raw OCR verification', () => {
  const result = engine.compare(originalQuery());
  for (const cohort of result.cohorts) for (const metric of cohort.termMetrics) {
    assert.equal(metric.occurrences, null);
    assert.equal(metric.tokenTotal, null);
    assert.equal(metric.tokenRatePer10000, null);
  }
  assert.ok(result.warnings.some(w => w.code === 'FREQUENCY_UNAVAILABLE'));
  assert.ok(result.evidence.every(p => /not reverified/i.test(p.verificationScope)));
  assert.ok(engine.corpus.pages.every(p => p.integrityVerified === false));
});

test('token frequency uses occurrences divided by the same eligible token denominator', () => {
  const fixture = synthetic([
    { counts: { school: 2, other: 3 } },
    { counts: { school: 1, other: 4 } },
    { date: '1900-01-04', counts: { other: 10 } },
  ]);
  const result = createEngine(fixture.corpus, fixture.policies).compare(originalQuery());
  const metric = result.cohorts[0].termMetrics[0];
  assert.equal(metric.matchedPages, 2);
  assert.equal(metric.occurrences, 3);
  assert.equal(metric.tokenTotal, 10);
  assert.equal(metric.tokenRatePer10000, 3000);
  assert.equal(result.cohorts[1].termMetrics[0].occurrences, 0);
  assert.equal(result.cohorts[1].termMetrics[0].tokenRatePer10000, 0);
});

test('aggregate frequency counts cannot exceed JavaScript safe integer precision', () => {
  const fixture = synthetic([
    { counts: { school: Number.MAX_SAFE_INTEGER } },
    { counts: { school: 2 } },
    { date: '1900-01-04', counts: { school: 1 } },
  ]);
  let local;
  try { local = createEngine(fixture.corpus, fixture.policies); }
  catch (error) {
    assert.match(error.code ?? '', /BUDGET|OVERFLOW|FREQUENCY|COUNT|TOTAL/);
    return;
  }
  const result = local.compare(originalQuery());
  const metrics = result.cohorts.flatMap(c => c.termMetrics);
  assert.ok(metrics.every(m => m.occurrences === null || Number.isSafeInteger(m.occurrences)), 'unsafe occurrence total was emitted');
  assert.ok(metrics.every(m => m.tokenTotal === null || Number.isSafeInteger(m.tokenTotal)), 'unsafe token denominator was emitted');
  assert.ok(result.outcome !== 'ANSWER' || metrics.some(m => m.tokenTotal === null), 'inexact frequency was silently reported as a complete answer');
});

test('mixed title or seasonal support is explicitly marked as noncomparable composition', () => {
  const fixture = synthetic([
    { titleId: 'synthetic-title-a', date: '1890-01-02' },
    { titleId: 'synthetic-title-b', date: '1900-01-04' },
  ]);
  const result = createEngine(fixture.corpus, fixture.policies).compare(originalQuery());
  assert.equal(result.outcome, 'ANSWER', 'descriptive measurements can still be computed');
  assert.equal(result.comparability.status, 'descriptive-only');
  assert.ok(result.warnings.some(w => w.code === 'STRATA_MISMATCH'));
  assert.ok(result.comparability.reasons.some(r => /Stratify/.test(r)));
  const seasonal = engine.compare({ ...originalQuery(), cohortA: selection('1890-01-02'), cohortB: selection('1900-02-01', '1900-02-28') });
  assert.equal(seasonal.outcome, 'ABSTAIN');
});

test('invalid dates, impossible dates and reversed ranges fail visibly', () => {
  for (const invalid of ['1890-02-29', '1900-02-29', '2026-04-31', '1890-13-01', '1890-00-01', '1890-01-00', '1890-1-2', '1890-01-02T00:00:00Z', '', null]) {
    assert.equal(validDate(invalid), false, String(invalid));
    const result = engine.compare({ ...originalQuery(), cohortA: { titleIds: [], dateFrom: invalid, dateTo: '1900-01-04' } });
    assert.equal(result.outcome, 'ERROR');
    assert.ok(result.warnings.some(w => w.code === 'INVALID_COHORT_SELECTION'));
  }
  for (const valid of ['1890-01-02', '1896-02-29', '2000-02-29']) assert.equal(validDate(valid), true);
  assert.equal(engine.compare({ ...originalQuery(), cohortA: selection('1900-01-04', '1890-01-02') }).outcome, 'ERROR');
});

test('engine state is isolated and immutable after construction', () => {
  const original = bridgeLegacy(snapshot, binding);
  const local = createEngine(original.corpus, original.policies);
  original.corpus.pages[0].terms.length = 0;
  original.policies[0].permissions.measure = false;
  const expected = engine.compare(originalQuery());
  assert.deepEqual(local.compare(originalQuery()), expected);
  assert.ok(Object.isFrozen(local.corpus));
  assert.ok(Object.isFrozen(local.corpus.pages[0].terms));
  assert.throws(() => local.corpus.pages[0].terms.push('tamper'), TypeError);
  assert.throws(() => { local.policies[0].permissions.measure = false; }, TypeError);
  const mutableResult = local.compare(originalQuery());
  mutableResult.cohorts[0].termMetrics[0].matchedPages = 999;
  assert.deepEqual(local.compare(originalQuery()), expected);
});

test('receipts are deterministic, independently hashed, and detect tampering', async () => {
  const result = engine.compare(originalQuery());
  const first = await engine.receipt(result);
  const second = await engine.receipt(engine.compare(originalQuery()));
  assert.deepEqual(second, first);
  const { integrity, ...body } = first;
  const independentHash = createHash('sha256').update(canonicalJSON(body)).digest('hex');
  assert.equal(integrity.bodySha256, independentHash);
  assert.equal(await verifyReceipt(first), true);
  const tampered = structuredClone(first);
  tampered.comparison.cohorts[0].termMetrics[0].matchedPages = 999;
  assert.equal(await verifyReceipt(tampered), false);
  const modifiedResult = structuredClone(result);
  modifiedResult.cohorts[0].termMetrics[0].matchedPages = 999;
  await assert.rejects(engine.receipt(modifiedResult), error => error.code === 'RECEIPT_INPUT_MISMATCH');
  const changedQuery = await engine.receipt(engine.compare(originalQuery(['railroad', 'depot'])));
  assert.notEqual(changedQuery.integrity.bodySha256, first.integrity.bodySha256);
});

test('equivalent ordering of corpus entities yields the same semantic receipt', async () => {
  const original = bridgeLegacy(snapshot, binding);
  const reorderedCorpus = structuredClone(original.corpus);
  reorderedCorpus.pages.reverse();
  reorderedCorpus.issues.reverse();
  reorderedCorpus.titles.reverse();
  reorderedCorpus.sources.reverse();
  const reorderedPolicies = structuredClone(original.policies).reverse();
  for (const policy of reorderedPolicies) policy.pageIds.reverse();
  const reordered = createEngine(reorderedCorpus, reorderedPolicies);
  assert.deepEqual(reordered.compare(originalQuery()), engine.compare(originalQuery()));
  const first = await engine.receipt(engine.compare(originalQuery()));
  const second = await reordered.receipt(reordered.compare(originalQuery()));
  assert.equal(second.integrity.bodySha256, first.integrity.bodySha256);
});

test('missing rights decision yields DENY rather than empty measured zero', () => {
  const noPolicy = createEngine(bridged.corpus, []);
  const result = noPolicy.compare(originalQuery());
  assert.equal(result.outcome, 'DENY');
  assert.equal(result.cohorts[0].coverage.inventoryPages, 8);
  assert.equal(result.cohorts[0].coverage.searchablePages, 0);
  assert.equal(result.cohorts[0].termMetrics[0].matchedPages, null);
  assert.equal(result.cohorts[0].termMetrics[0].pageShare, null);
});

test('partially available term frequencies never silently shrink the denominator', () => {
  const fixture = synthetic([
    { counts: { school: 2, other: 3 } },
    { counts: { school: 1, other: 4 } },
    { date: '1900-01-04', counts: { school: 1, other: 1 } },
  ]);
  fixture.corpus.pages[1].tokenTotal = null;
  fixture.corpus.pages[1].termCounts = null;
  const result = createEngine(fixture.corpus, fixture.policies).compare(originalQuery());
  const a = result.cohorts[0];
  assert.equal(a.coverage.searchablePages, 2);
  assert.equal(a.termMetrics[0].matchedPages, 2);
  assert.equal(a.termMetrics[0].occurrences, null);
  assert.equal(a.termMetrics[0].tokenTotal, null);
  assert.equal(a.termMetrics[0].tokenRatePer10000, null);
  assert.equal(result.cohorts[1].termMetrics[0].tokenTotal, 2);
});

test('invalid historical issue dates are rejected before any measurements', () => {
  const changed = structuredClone(bridged.corpus);
  changed.issues[0].date = '1890-02-29';
  assert.throws(() => createEngine(changed, bridged.policies), error => error.code === 'INVALID_ISSUE');
});

test('a changed source digest changes the receipt even when literal counts stay the same', async () => {
  const fixture = synthetic([{ counts: { school: 1, other: 1 } }, { date: '1900-01-04', counts: { school: 1, other: 1 } }]);
  const firstEngine = createEngine(fixture.corpus, fixture.policies);
  const first = await firstEngine.receipt(firstEngine.compare(originalQuery()));
  const changed = structuredClone(fixture.corpus);
  changed.pages[0].ocrSha256 = 'd'.repeat(64);
  const secondEngine = createEngine(changed, fixture.policies);
  const second = await secondEngine.receipt(secondEngine.compare(originalQuery()));
  assert.deepEqual(first.comparison.cohorts.map(c => c.termMetrics), second.comparison.cohorts.map(c => c.termMetrics));
  assert.notEqual(first.integrity.bodySha256, second.integrity.bodySha256);
  assert.equal(await verifyReceipt(first), true);
  assert.equal(await verifyReceipt(second), true);
});

test('CSV export replays measurements and cannot evade rights through altered evidence', () => {
  const result = engine.compare(originalQuery());
  const csv = engine.csv(result);
  assert.match(csv, /page_hits/);
  const tamperedCount = structuredClone(result);
  tamperedCount.cohorts[0].termMetrics[0].matchedPages = 999;
  assert.throws(() => engine.csv(tamperedCount), error => error.code === 'RECEIPT_INPUT_MISMATCH');
  const restrictedPolicies = structuredClone(bridged.policies);
  restrictedPolicies[0].permissions.exportMetrics = false;
  const restricted = createEngine(bridged.corpus, restrictedPolicies);
  const denied = restricted.compare(originalQuery());
  assert.throws(() => restricted.csv(denied), error => error.code === 'EXPORT_DENIED');
  denied.evidence = [];
  assert.throws(() => restricted.csv(denied), error => error.code === 'RECEIPT_INPUT_MISMATCH' || error.code === 'EXPORT_DENIED');
});
