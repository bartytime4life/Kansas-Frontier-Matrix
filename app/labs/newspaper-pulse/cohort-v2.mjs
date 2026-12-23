/**
 * KFM Newspaper Pulse v2 research prototype. No IO, source admission or writes.
 * Runtime policy is supplied separately from corpus metadata. It is a prototype
 * policy decision input, NOT an authenticated production admission service.
 */
export const ENGINE_VERSION = 'pulse-research-2.0.1-prototype';
export const LIMITS = Object.freeze({ pages: 50000, queryPages: 10000, terms: 250000, postings: 5000000, bytes: 64 * 1024 * 1024 });
const TOKEN = /^[\p{L}\p{N}]{1,40}$/u;
const SHA256 = /^[a-f0-9]{64}$/;
const own = (o, k) => Object.hasOwn(o, k);
const fail = (code, message = code) => { throw Object.assign(new Error(message), { code }); };
const clone = value => structuredClone(value);
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
};

export function normalizeWord(value) {
  if (typeof value !== 'string' || value.length > 80) return null;
  const word = value.trim().normalize('NFKC').toLowerCase();
  return TOKEN.test(word) ? word : null;
}

export function canonicalJSON(value) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('NONFINITE_NUMBER');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return '[' + value.map(canonicalJSON).join(',') + ']';
  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonicalJSON(value[k])).join(',') + '}';
  }
  fail('NON_JSON_VALUE');
}

export async function sha256(text) {
  if (!globalThis.crypto?.subtle) fail('SHA256_UNAVAILABLE', 'SHA-256 requires a supported secure browser context or Node 22+.');
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

function validURL(value, nullable = false) {
  if (nullable && value === null) return true;
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
}

function uniqueMap(rows, kind) {
  if (!Array.isArray(rows)) fail('INVALID_' + kind.toUpperCase());
  const map = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id || row.id.length > 400 || map.has(row.id)) fail('DUPLICATE_OR_INVALID_' + kind.toUpperCase());
    map.set(row.id, row);
  }
  return map;
}

function issueStats(pages, terms, selectedIssues) {
  const metadata = new Map(selectedIssues.map(issue => [issue.id, issue]));
  const byIssue = new Map(selectedIssues.map(issue => [issue.id, []]));
  for (const p of pages) {
    if (!byIssue.has(p.issueId)) byIssue.set(p.issueId, []);
    byIssue.get(p.issueId).push(p);
  }
  return [...byIssue.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([id, rows]) => {
    const issue = metadata.get(id);
    const eligible = rows.filter(p => p.eligible);
    const hits = terms.map((_, ti) => eligible.length ? eligible.filter(p => p.matches[ti]).length : null);
    return { id, date: issue.date, titleId: issue.titleId, inventoriedPageCount: issue.inventoriedPageCount ?? null,
      inventoryPages: rows.length, searchablePages: eligible.length,
      hits, shares: hits.map(n => eligible.length ? n / eligible.length : null) };
  });
}

/** Validate and build sorted postings. Numeric ordinals are IDs, never bit masks. */
export function createEngine(input, suppliedPolicies, requestedLimits = {}) {
  const limits = { ...LIMITS, ...requestedLimits };
  for (const [name, value] of Object.entries(limits)) if (!Number.isSafeInteger(value) || value < 1 || value > LIMITS[name]) fail('INVALID_LIMIT');
  if (input?.format !== 'kfm-newspaper-corpus-v2' || !['historical', 'synthetic'].includes(input.evidenceClass)) fail('INVALID_CORPUS');
  if (!Array.isArray(input.pages) || input.pages.length > limits.pages) fail('PAGE_BUDGET_EXCEEDED');
  if (new TextEncoder().encode(JSON.stringify(input)).length > limits.bytes) fail('BYTE_BUDGET_EXCEEDED');
  if (!SHA256.test(input.parentSnapshotSha256 ?? '')) fail('MISSING_PARENT_DIGEST');
  const corpus = freeze(clone(input));
  const policies = freeze(clone(suppliedPolicies ?? []));
  const policyMap = new Map(policies.map(p => [p.sourceId, p]));
  if (policyMap.size !== policies.length) fail('DUPLICATE_POLICY');
  const sources = uniqueMap(corpus.sources, 'source');
  const titles = uniqueMap(corpus.titles, 'title');
  const issues = uniqueMap(corpus.issues, 'issue');
  uniqueMap(corpus.pages, 'page');
  for (const s of sources.values()) {
    if (typeof s.title !== 'string' || !validURL(s.url, corpus.evidenceClass === 'synthetic') || !validURL(s.rightsUrl, corpus.evidenceClass === 'synthetic')) fail('INVALID_SOURCE');
  }
  for (const i of issues.values()) if (!validDate(i.date) || !titles.has(i.titleId) || !sources.has(i.sourceId) || !Number.isSafeInteger(i.edition) || i.edition < 1) fail('INVALID_ISSUE');
  const pages = [...corpus.pages].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const postings = new Map();
  const canonicalPages = new Set();
  const eligibility = new Map();
  const representedPageCounts = new Map();
  let postingCount = 0;

  function decision(page) {
    const p = policyMap.get(page.sourceId);
    if (!p || p.permissions?.measure !== true || typeof p.decisionRef !== 'string' || !p.decisionRef) return 'RIGHTS_OR_ADMISSION_DENY';
    if (!['preserved-snapshot', 'admitted-artifact', 'synthetic-test'].includes(p.scope)) return 'RIGHTS_OR_ADMISSION_DENY';
    if (p.scope === 'synthetic-test' && corpus.evidenceClass !== 'synthetic') return 'EVIDENCE_CLASS_MISMATCH';
    if (corpus.evidenceClass === 'synthetic' && p.scope !== 'synthetic-test') return 'EVIDENCE_CLASS_MISMATCH';
    if (p.scope === 'preserved-snapshot' && (p.snapshotSha256 !== corpus.parentSnapshotSha256 || !p.pageIds?.includes(page.id))) return 'SNAPSHOT_SCOPE_DENY';
    if (p.scope === 'admitted-artifact' && (!SHA256.test(p.admissionReceiptSha256 ?? '') || !p.pageIds?.includes(page.id))) return 'ADMISSION_SCOPE_DENY';
    if (page.indexStatus === 'legacy-index' && p.scope !== 'preserved-snapshot') return 'LEGACY_SCOPE_DENY';
    if (!['legacy-index', 'verified-ocr'].includes(page.indexStatus)) return page.indexStatus.toUpperCase().replaceAll('-', '_');
    if (page.indexStatus === 'verified-ocr' && page.integrityVerified !== true) return 'INTEGRITY_FAILED';
    if (page.indexStatus === 'verified-ocr' && page.terms.length === 0) return 'EMPTY_OCR';
    return null;
  }

  for (let ordinal = 0; ordinal < pages.length; ordinal++) {
    const page = pages[ordinal];
    const issue = issues.get(page.issueId);
    if (!issue || !sources.has(page.sourceId) || !titles.has(page.titleId) || page.date !== issue.date || page.titleId !== issue.titleId || page.sourceId !== issue.sourceId) fail('PAGE_ISSUE_MISMATCH');
    representedPageCounts.set(page.issueId, (representedPageCounts.get(page.issueId) ?? 0) + 1);
    if (!Number.isSafeInteger(page.number) || page.number < 1 || !validURL(page.url, corpus.evidenceClass === 'synthetic') || !validURL(page.ocrUrl, true)) fail('INVALID_PAGE_PROVENANCE');
    if (!['legacy-index', 'verified-ocr', 'missing-ocr', 'unindexed', 'integrity-failed'].includes(page.indexStatus)) fail('INVALID_INDEX_STATUS');
    if (['legacy-index', 'verified-ocr'].includes(page.indexStatus) && !SHA256.test(page.ocrSha256 ?? '')) fail('MISSING_OCR_DIGEST');
    const key = `${page.titleId}\u0000${page.date}\u0000${issue.edition}\u0000${page.number}`;
    if (canonicalPages.has(key)) fail('DUPLICATE_CANONICAL_PAGE');
    canonicalPages.add(key);
    if (!Array.isArray(page.terms)) fail('INVALID_PAGE_TERMS');
    if (new Set(page.terms).size !== page.terms.length) fail('DUPLICATE_PAGE_TERM');
    if (!['legacy-index', 'verified-ocr'].includes(page.indexStatus) && page.terms.length) fail('UNINDEXED_PAGE_HAS_TERMS');
    if (page.tokenTotal !== null) {
      if (page.indexStatus !== 'verified-ocr' || !Number.isSafeInteger(page.tokenTotal) || page.tokenTotal < 0 || !page.termCounts || typeof page.termCounts !== 'object') fail('INVALID_FREQUENCY_DATA');
      let total = 0;
      for (const [term, count] of Object.entries(page.termCounts)) {
        if (normalizeWord(term) !== term || !Number.isSafeInteger(count) || count <= 0) fail('INVALID_FREQUENCY_DATA');
        total += count;
      }
      if (!Number.isSafeInteger(total) || total !== page.tokenTotal || canonicalJSON(Object.keys(page.termCounts).sort()) !== canonicalJSON([...page.terms].sort())) fail('TOKEN_TOTAL_MISMATCH');
    } else if (page.termCounts !== null) fail('FREQUENCY_WITHOUT_DENOMINATOR');
    eligibility.set(page.id, decision(page));
    for (const term of page.terms) {
      if (normalizeWord(term) !== term) fail('INVALID_INDEX_TERM');
      if (!postings.has(term)) {
        if (postings.size >= limits.terms) fail('TERM_BUDGET_EXCEEDED');
        postings.set(term, []);
      }
      if (++postingCount > limits.postings) fail('POSTING_BUDGET_EXCEEDED');
      if (eligibility.get(page.id) === null) postings.get(term).push(ordinal);
    }
  }

  // Missing OCR still needs a page metadata row. A declared inventory count
  // cannot silently disappear when only a subset of its pages was materialized.
  for (const issue of issues.values()) {
    if (issue.inventoriedPageCount == null) continue;
    if (!Number.isSafeInteger(issue.inventoriedPageCount) || issue.inventoriedPageCount < 0) fail('INVALID_ISSUE_INVENTORY_COUNT');
    if (issue.inventoriedPageCount !== (representedPageCounts.get(issue.id) ?? 0)) fail('ISSUE_INVENTORY_COUNT_MISMATCH');
  }

  const coverage = { pages: pages.length, issues: issues.size, titles: titles.size, terms: postings.size, postings: postingCount };
  const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  function sourceIndex() {
    return { format: 'kfm-newspaper-source-index-v2', corpusId: corpus.id, engineVersion: ENGINE_VERSION,
      parentSnapshotSha256: corpus.parentSnapshotSha256, ordinalToPageId: pages.map(p => p.id),
      postingLists: [...postings.keys()].sort().filter(t => postings.get(t).length).map(term => ({ term, ordinals: [...postings.get(term)] })) };
  }
  let commitmentPromise;
  function commitments() {
    if (!commitmentPromise) {
      const manifest = { ...corpus, sources: [...corpus.sources].sort(byId), titles: [...corpus.titles].sort(byId),
        issues: [...corpus.issues].sort(byId), pages: pages.map(p => ({ ...p, terms: [...p.terms].sort() })) };
      commitmentPromise = Promise.all([sha256(canonicalJSON(manifest)), sha256(canonicalJSON(sourceIndex()))]).then(([manifestSha256, sourceIndexSha256]) => ({ manifestSha256, sourceIndexSha256 }));
    }
    return commitmentPromise;
  }

  function normalizeSelection(s) {
    if (!s || !Array.isArray(s.titleIds) || !validDate(s.dateFrom) || !validDate(s.dateTo) || s.dateFrom > s.dateTo) fail('INVALID_COHORT_SELECTION');
    if (s.titleIds.some(id => typeof id !== 'string' || !titles.has(id))) fail('UNKNOWN_TITLE');
    return { titleIds: [...new Set(s.titleIds)].sort(), dateFrom: s.dateFrom, dateTo: s.dateTo };
  }

  function measure(selection, terms, id, hits) {
    const selectedIssues = [...issues.values()].filter(i => (!selection.titleIds.length || selection.titleIds.includes(i.titleId)) && i.date >= selection.dateFrom && i.date <= selection.dateTo);
    const selected = pages.filter(p => (!selection.titleIds.length || selection.titleIds.includes(p.titleId)) && p.date >= selection.dateFrom && p.date <= selection.dateTo);
    if (selected.length > limits.queryPages) fail('QUERY_PAGE_BUDGET_EXCEEDED');
    const rows = selected.map(page => {
      const exclusionReason = eligibility.get(page.id);
      const linksAllowed = policyMap.get(page.sourceId)?.permissions?.link === true;
      return { id: page.id, sourceId: page.sourceId, titleId: page.titleId, title: titles.get(page.titleId).label,
        issueId: page.issueId, date: page.date, number: page.number, url: linksAllowed ? page.url : null, ocrUrl: linksAllowed ? page.ocrUrl : null,
        ocrSha256: page.ocrSha256, ocrDigestKind: page.ocrDigestKind ?? 'synthetic-or-raw-ocr-sha256', indexStatus: page.indexStatus, verificationScope: page.verificationScope,
        eligible: exclusionReason === null, exclusionReason,
        matches: exclusionReason === null ? terms.map((_, ti) => hits[ti].has(page.id)) : null };
    });
    const eligible = rows.filter(p => p.eligible);
    const issueRows = issueStats(rows, terms, selectedIssues);
    const measurableIssues = issueRows.filter(i => i.searchablePages > 0);
    const eligibleIds = new Set(eligible.map(p => p.id));
    const fullRows = selected.filter(p => eligibleIds.has(p.id));
    const frequencyAvailable = fullRows.length > 0 && fullRows.every(p => p.tokenTotal !== null);
    const tokenTotal = frequencyAvailable ? fullRows.reduce((sum, p) => sum + p.tokenTotal, 0) : null;
    if (tokenTotal !== null && !Number.isSafeInteger(tokenTotal)) fail('TOKEN_TOTAL_OVERFLOW');
    const termMetrics = terms.map((term, ti) => {
      const matchedPages = eligible.filter(p => p.matches[ti]).length;
      const occurrences = frequencyAvailable ? fullRows.reduce((sum, p) => sum + (own(p.termCounts, term) ? p.termCounts[term] : 0), 0) : null;
      if (occurrences !== null && !Number.isSafeInteger(occurrences)) fail('TOKEN_TOTAL_OVERFLOW');
      return { term, matchedPages: eligible.length ? matchedPages : null,
        pageShare: eligible.length ? matchedPages / eligible.length : null,
        equalIssueShare: measurableIssues.length ? measurableIssues.reduce((sum, i) => sum + i.shares[ti], 0) / measurableIssues.length : null,
        issueHits: measurableIssues.length ? measurableIssues.filter(i => i.hits[ti] > 0).length : null,
        issueShare: measurableIssues.length ? measurableIssues.filter(i => i.hits[ti] > 0).length / measurableIssues.length : null,
        occurrences, tokenTotal, tokenRatePer10000: tokenTotal > 0 ? occurrences / tokenTotal * 10000 : null };
    });
    const excludedReasons = {};
    for (const p of rows.filter(p => !p.eligible)) excludedReasons[p.exclusionReason] = (excludedReasons[p.exclusionReason] ?? 0) + 1;
    return { id, label: `Cohort ${id}`, selection,
      coverage: { inventoryPages: rows.length, searchablePages: eligible.length,
        missingOcrPages: selected.filter(p => p.indexStatus === 'missing-ocr').length,
        unindexedPages: selected.filter(p => p.indexStatus === 'unindexed').length,
        excludedPages: rows.length - eligible.length, excludedReasons,
        issueCount: issueRows.length, indexedIssues: measurableIssues.length,
        unknownInventory: corpus.inventoryScope !== 'complete-selected-frame' || selectedIssues.some(i => i.inventoriedPageCount == null), expectedIssues: null, expectedPages: null },
      termMetrics, issues: issueRows, pages: rows };
  }

  function compare(query) {
    try {
      const terms = query?.terms?.map(normalizeWord);
      if (!terms || terms.length !== 2 || terms.includes(null) || terms[0] === terms[1]) fail('INVALID_DISTINCT_WORDS');
      const selections = [normalizeSelection(query.cohortA), normalizeSelection(query.cohortB)];
      const hits = terms.map(term => new Set((postings.get(term) ?? []).map(i => pages[i].id)));
      const cohorts = selections.map((s, i) => measure(s, terms, i === 0 ? 'A' : 'B', hits));
      const warnings = [{ code: 'FIXED_SELECTION', message: 'This is a frozen selection of digitized newspaper pages. It cannot establish statewide conditions, public opinion, historical event frequency or trends outside the selected evidence.' },
        { code: 'OCR_CAVEAT', message: 'Exact normalized words in OCR may be wrong or missed. Page hits are not articles, word occurrences, readership or events.' }];
      if (corpus.evidenceClass === 'synthetic') warnings.unshift({ code: 'SYNTHETIC_ONLY', message: 'Artificial test data. No historical evidence or source admission.' });
      const reasons = [];
      const secondIds = new Set(cohorts[1].pages.map(p => p.id));
      const overlap = cohorts[0].pages.some(p => secondIds.has(p.id));
      if (overlap) { reasons.push('Cohorts share pages. Their results are not independent.'); warnings.push({ code: 'OVERLAPPING_COHORTS', message: reasons.at(-1) }); }
      const strata = cohorts.map(c => [...new Set(c.issues.map(p => {
        const t = titles.get(p.titleId); return `${t.id}|${t.language ?? 'unknown'}|${t.frequency ?? 'unknown'}|month-${p.date.slice(5, 7)}`;
      }))].sort());
      if (canonicalJSON(strata[0]) !== canonicalJSON(strata[1])) { reasons.push('Title, language, publication frequency or month composition differs. Stratify before interpreting an aggregate change.'); warnings.push({ code: 'STRATA_MISMATCH', message: reasons.at(-1) }); }
      if (cohorts.some(c => c.coverage.indexedIssues < 2)) reasons.push('At least one cohort has fewer than two searchable issues; no period-level or sampling inference is available.');
      if (cohorts.some(c => c.coverage.excludedPages)) warnings.push({ code: 'EXCLUSIONS', message: 'Some inventoried pages are excluded. Missing, unindexed or disallowed pages are not zero hits.' });
      if (cohorts.some(c => c.termMetrics.some(m => m.occurrences === null))) warnings.push({ code: 'FREQUENCY_UNAVAILABLE', message: 'Complete term frequencies and token denominators are unavailable. Token rates are not estimated from page-presence data.' });
      if (cohorts.some(c => c.coverage.unknownInventory)) warnings.push({ code: 'UNKNOWN_INVENTORY', message: 'Expected publication and digitization coverage outside this frozen selection is unknown; gaps cannot be labeled historical absence.' });
      const empty = cohorts.some(c => c.coverage.searchablePages === 0);
      const onlyDenied = cohorts.some(c => c.coverage.inventoryPages > 0 && c.coverage.searchablePages === 0 && c.pages.every(p => /DENY|MISMATCH/.test(p.exclusionReason ?? '')));
      const outcome = onlyDenied ? 'DENY' : empty ? 'ABSTAIN' : 'ANSWER';
      if (empty) warnings.push({ code: outcome === 'DENY' ? 'NO_PERMITTED_EVIDENCE' : 'NO_SEARCHABLE_EVIDENCE', message: 'At least one cohort has no permitted searchable pages. Its measurements are unavailable, not zero.' });
      const evidence = [];
      const evidenceMap = new Map();
      for (const c of cohorts) for (const p of c.pages) {
        const previous = evidenceMap.get(p.id);
        if (previous) previous.cohortIds.push(c.id); else { const row = { ...p, cohortIds: [c.id] }; evidence.push(row); evidenceMap.set(p.id, row); }
      }
      return { outcome, corpusId: corpus.id, evidenceClass: corpus.evidenceClass, engineVersion: ENGINE_VERSION, terms, cohorts, evidence,
        denominator: 'Permitted searchable pages in each frozen cohort; each normalized exact word contributes at most one hit per page.',
        comparability: { status: 'descriptive-only', reasons }, warnings };
    } catch (error) {
      const budget = error.code === 'QUERY_PAGE_BUDGET_EXCEEDED';
      return { outcome: budget ? 'ABSTAIN' : 'ERROR', corpusId: corpus.id, terms: [], cohorts: [], evidence: [], warnings: [{ code: error.code ?? 'UNEXPECTED_ERROR', message: error.message }], comparability: { status: 'unavailable', reasons: [] } };
    }
  }

  function selectedExportIdentities(comparison) {
    const issueIds = new Set(comparison.cohorts.flatMap(c => c.issues.map(i => i.id)));
    const sourceIds = new Set([...issueIds].map(id => issues.get(id).sourceId));
    if ([...sourceIds].some(id => policyMap.get(id)?.permissions?.exportMetrics !== true)) fail('EXPORT_DENIED');
    return { issueIds, sourceIds };
  }

  async function receipt(result) {
    if (!result?.cohorts || result.cohorts.length !== 2) fail('NO_EXPORTABLE_COMPARISON');
    const recomputed = compare({ terms: result.terms, cohortA: result.cohorts[0].selection, cohortB: result.cohorts[1].selection });
    if (canonicalJSON(result) !== canonicalJSON(recomputed)) fail('RECEIPT_INPUT_MISMATCH');
    // Only independently recomputed state is used after the asynchronous hash boundary.
    // Selected issues remain part of the receipt even if they have no page rows.
    const { sourceIds: selectedSourceIds, issueIds: selectedIssueIds } = selectedExportIdentities(recomputed);
    const textOrNull = value => typeof value === 'string' ? value : null;
    const digestOrNull = value => typeof value === 'string' && SHA256.test(value) ? value : null;
    const exportedURL = (value, sourceId) => policyMap.get(sourceId)?.permissions?.link === true && validURL(value) ? value : null;
    // Corpus rows may retain local OCR or other nonexportable extensions. A metric
    // receipt exports this explicit metadata schema, never arbitrary input fields.
    const exportedSources = [...corpus.sources].filter(s => selectedSourceIds.has(s.id)).sort(byId).map(s => ({
      id: s.id, title: s.title, provider: textOrNull(s.provider), digitizedBy: textOrNull(s.digitizedBy),
      url: exportedURL(s.url, s.id), rightsUrl: exportedURL(s.rightsUrl, s.id),
      admissionStatus: textOrNull(s.admissionStatus), verificationScope: textOrNull(s.verificationScope)
    }));
    const exportedIssues = corpus.issues.filter(i => selectedIssueIds.has(i.id)).sort(byId).map(i => ({
      id: i.id, titleId: i.titleId, sourceId: i.sourceId, date: i.date, edition: i.edition,
      url: exportedURL(i.url, i.sourceId), inventoryUrl: exportedURL(i.inventoryUrl, i.sourceId),
      inventorySha256: digestOrNull(i.inventorySha256),
      inventoriedPageCount: Number.isSafeInteger(i.inventoriedPageCount) && i.inventoriedPageCount >= 0 ? i.inventoriedPageCount : null,
      inventoryVerification: textOrNull(i.inventoryVerification)
    }));
    const exportedPolicies = [...policies].filter(p => selectedSourceIds.has(p.sourceId))
      .sort((a, b) => a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0).map(p => ({
        sourceId: p.sourceId, scope: textOrNull(p.scope), decisionRef: textOrNull(p.decisionRef),
        permissions: Object.fromEntries(['measure', 'link', 'exportMetrics', 'snippet', 'rawOcrExport'].map(operation => [operation, p.permissions?.[operation] === true])),
        snapshotSha256: digestOrNull(p.snapshotSha256), admissionReceiptSha256: digestOrNull(p.admissionReceiptSha256)
      }));
    const body = { format: 'kfm-newspaper-pulse-comparison-v2', engineVersion: ENGINE_VERSION,
      corpus: { id: corpus.id, evidenceClass: corpus.evidenceClass, parentSnapshotSha256: corpus.parentSnapshotSha256,
        ...await commitments(),
        sourceRevision: corpus.sourceRevision, retrievedAt: corpus.retrievedAt,
        inventoryScope: corpus.inventoryScope, verificationScope: corpus.verificationScope },
      method: { tokenizer: 'NFKC-lowercase-unicode-LN-1to40-v1', match: 'exact-page-presence',
        tokenFrequency: 'Only when all eligible pages have complete term counts and token totals.',
        missing: 'Excluded and unsearchable pages never become negative matches; empty denominators remain null.',
        weighting: 'Pooled page share and arithmetic mean of per-issue page shares are separate measures.' },
      policies: exportedPolicies, sources: exportedSources, issueInventories: exportedIssues,
      comparison: recomputed };
    return { ...body, integrity: { algorithm: 'SHA-256', canonicalization: 'recursively-sorted-json-keys-v1', bodySha256: await sha256(canonicalJSON(body)), note: 'Integrity checksum, not an approval signature or independent verification of original OCR bytes.' } };
  }

  function csv(result) {
    if (result?.cohorts?.length !== 2) fail('NO_EXPORTABLE_COMPARISON');
    const recomputed = compare({ terms: result.terms, cohortA: result.cohorts[0].selection, cohortB: result.cohorts[1].selection });
    if (canonicalJSON(result) !== canonicalJSON(recomputed)) fail('RECEIPT_INPUT_MISMATCH');
    selectedExportIdentities(recomputed);
    const rows = [['evidence_class','cohort','from','to','term','page_hits','searchable_pages','page_share','mean_issue_page_share','issue_hits','searchable_issues','token_occurrences','token_total','per_10000_tokens','inventory_pages','excluded_pages','outcome','parent_snapshot_sha256']];
    for (const c of result.cohorts) for (const m of c.termMetrics) rows.push([corpus.evidenceClass,c.id,c.selection.dateFrom,c.selection.dateTo,m.term,m.matchedPages,c.coverage.searchablePages,m.pageShare,m.equalIssueShare,m.issueHits,c.coverage.indexedIssues,m.occurrences,m.tokenTotal,m.tokenRatePer10000,c.coverage.inventoryPages,c.coverage.excludedPages,result.outcome,corpus.parentSnapshotSha256]);
    return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  return Object.freeze({ compare, receipt, csv, corpus, policies, coverage: freeze(coverage),
    lookup(term) { const word = normalizeWord(term); return word ? (postings.get(word) ?? []).map(i => pages[i].id) : []; },
    sourceIndex
  });
}

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export async function verifyReceipt(receipt) {
  if (!receipt || receipt.format !== 'kfm-newspaper-pulse-comparison-v2' || !SHA256.test(receipt.integrity?.bodySha256 ?? '') || receipt.integrity.algorithm !== 'SHA-256' || receipt.integrity.canonicalization !== 'recursively-sorted-json-keys-v1') return false;
  const { integrity, ...body } = receipt;
  return await sha256(canonicalJSON(body)) === integrity.bodySha256;
}

/** Only the exact preserved snapshot is authorized by the caller's byte check. */
export function bridgeLegacy(legacy, binding) {
  if (legacy?.format !== 'kfm-newspaper-pulse-cohort-v1' || !binding || !SHA256.test(binding.snapshotSha256 ?? '')) fail('INVALID_LEGACY_BINDING');
  const oldPages = legacy.issues.flatMap(issue => issue.pages);
  if (oldPages.length > 24 || oldPages.length < 1) fail('UNSUPPORTED_LEGACY_PAGE_COUNT');
  const pageTerms = oldPages.map(() => []);
  for (const [word, mask] of Object.entries(legacy.index)) {
    if (normalizeWord(word) !== word || !Number.isSafeInteger(mask) || mask <= 0 || mask >= 2 ** oldPages.length) fail('INVALID_LEGACY_MASK');
    for (let n = 0; n < oldPages.length; n++) if (Math.floor(mask / 2 ** n) % 2 === 1) pageTerms[n].push(word);
  }
  if (pageTerms.some(terms => terms.length === 0)) fail('LEGACY_PAGE_WITHOUT_INDEX');
  const sourceId = 'loc-reflector-preserved-v1';
  const titleId = legacy.lccn;
  let n = 0;
  const issues = legacy.issues.map(i => ({ id: `${titleId}/${i.date}/ed-${i.edition}`, titleId, sourceId, date: i.date, edition: i.edition,
    url: i.issueUrl, inventoryUrl: i.inventoryUrl, inventorySha256: i.inventorySha256, inventoriedPageCount: i.pageCount,
    inventoryVerification: 'Digest preserved from legacy snapshot; original response not re-fetched in this prototype.' }));
  const pages = legacy.issues.flatMap((issue, issueIndex) => {
    if (issue.pageCount !== issue.pages.length) fail('LEGACY_INVENTORY_COUNT_MISMATCH');
    return issue.pages.map(page => ({ id: `${issues[issueIndex].id}/seq-${page.number}`, sourceId, titleId, issueId: issues[issueIndex].id,
      date: issue.date, number: page.number, url: page.url, ocrUrl: page.ocrUrl, ocrSha256: page.ocrSha256,
      indexStatus: 'legacy-index', integrityVerified: false, ocrDigestKind: 'raw-text-service-json-response-sha256',
      verificationScope: 'Preserved index snapshot; original OCR response JSON byte SHA-256 recorded, not reverified. Not a digest of extracted text.',
      terms: pageTerms[n++].sort(), termCounts: null, tokenTotal: null }));
  });
  const corpus = { format: 'kfm-newspaper-corpus-v2', id: 'reflector-preserved-1890-1900-v2', evidenceClass: 'historical',
    parentSnapshotSha256: binding.snapshotSha256, sourceRevision: binding.sourceRevision,
    retrievedAt: legacy.retrievedAt, inventoryScope: 'fixed-selected-editions-only',
    verificationScope: 'Original Git blob and local snapshot bytes verified; original inventory and OCR hashes retained without re-downloading.',
    sources: [{ id: sourceId, title: legacy.source.provider, provider: legacy.source.provider, digitizedBy: legacy.source.digitizedBy,
      url: legacy.source.url, rightsUrl: legacy.source.rightsUrl, admissionStatus: 'preserved-existing-snapshot',
      permissions: { measure: true, link: true, exportMetrics: true, snippet: false, rawOcrExport: false },
      verificationScope: 'Existing 20-page snapshot only. No broader archive admission established.' }],
    titles: [{ id: titleId, label: legacy.title, language: 'English', frequency: 'Weekly',
      metadataBasis: 'Existing title and original source; full title-history/crosswalk review remains proposed.' }], issues, pages };
  const policies = [{ sourceId, scope: 'preserved-snapshot', snapshotSha256: binding.snapshotSha256,
    decisionRef: 'User-authorized isolated analysis of the existing PR #6309 snapshot; no source admission.',
    pageIds: pages.map(p => p.id), permissions: { measure: true, link: true, exportMetrics: true, snippet: false, rawOcrExport: false } }];
  return { corpus, policies };
}

/** Latest-only presentation helper: cancellation invalidates a result, not history. */
export function latestOnly(compute, commit) {
  let generation = 0;
  return Object.freeze({
    async run(input) {
      const requestId = ++generation;
      try {
        const result = await compute(input);
        if (requestId !== generation) return { status: 'stale', requestId };
        commit(result);
        return { status: 'committed', requestId, result };
      } catch (error) {
        if (requestId !== generation) return { status: 'stale', requestId };
        throw error;
      }
    },
    cancel() { generation++; }
  });
}
