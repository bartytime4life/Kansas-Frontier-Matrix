# KFM Dev: Evidence Integrity Workbench qualification dossier (consolidated draft)

**State: HOLD / NOT ENABLED.** This is a design and qualification package, not
an installation or execution authorization. PR #6411 is the original metadata
projection baseline; the candidate stack adds native verification reuse,
historical capture binding, an unwired bounded reader and a disabled private
UI preview. These observations are not scientific acceptance or signed release
evidence. Keep every actual record, local path, device identity, account,
receipt, raw output and screenshot outside Git.

## 1. What the desk must prove

| Layer | Required evidence | Authority |
| --- | --- | --- |
| Identity | File ID, original digest, current revision, explicit historical review | None |
| Metadata | Native transfer, hashed historical snapshot and exact index edition | None |
| Capture | Exact canonical historical declaration and native run ID | None |
| Bytes | Independently streamed original and/or quarantine copy, native snapshots, version binding and ingest receipt | None |
| Authenticity and scientific validity | Separate source and domain-specific checks | Separate approval |
| Admission, promotion, signed acceptance, public release | Existing governed gates only | HOLD |

A matching historical capture must not become the latest review, even when
a later revision differs. The existing native review and capture files remain
authoritative; never repair, recapture, reclassify, overwrite or promote them.
Original-only can be evaluated separately when Working Data is unavailable.
A complete-chain success requires both copies and every required native check.

## 2. Activation blockers (all mandatory)

- [ ] Reconcile overlapping A/B/C/D candidates into one reviewed stack; no
  merges or branch policy changes under draft authorization.
- [ ] Independent exact-head review and successful native manage/handoff,
  contract, worker, access, and desktop/narrow browser regressions.
- [ ] Server-side exact selection: reject paths, unknown or duplicate fields,
  booleans-as-integers, unresolved/conflicting handoffs and stale revision.
- [ ] Mandatory authenticated local admin, existing exact-origin/session guard,
  bounded content length, no transfer encoding, no state-changing GET.
- [ ] Metadata-only preflight on the server. No use of manage plan as a
  metadata-only operation (it hashes files). Short-lived one-use token bound
  to actor/session, full selection, scope, policy and mount identity; consume
  atomically before any payload read. Never write the token into a receipt.
- [ ] One active job across processes, with bounded admission and no hidden
  queues. Coordinate pipeline, native intake writer, local capture writer
  and record review locks in a documented non-deadlocking order. A read-only
  verifier must not initialize lock files or missing stores implicitly.
- [ ] Qualify Studio and Working Data roots separately; ensure both are private
  and outside the checkout. Pin the operator-approved device/mount and
  directory identities. Do not accept path normalization as proof of
  containment: external_root checks and resolves separately; an adversarial
  ancestor change between these operations can redirect a path. Reject
  symlink/ancestor substitution, hard links, special files and unexpected
  ownership or mode. Pin directory descriptors through the run and commit,
  verify mount continuity; fail closed on volume loss. The current candidate
  reader walks directories per file and is not sufficient proof of a single
  unchanged root. The same applies to the receipt destination.
- [ ] Bounded read-only SQLite projection, sidecar and lock checks. A trusted
  supervisor, not a browser callback, must resolve and revalidate committed
  record/transfer/index identity before opening payloads and before result
  commit. Account DB transactions must not span long I/O.
- [ ] Isolated worker with a hard process deadline and parent watchdog:
  cooperative chunk checkpoints do not bound a blocked syscall. Terminate
  and reap on cancellation, deadline, session expiry, server shutdown or
  disk disconnect. No false success or orphan workers.
- [ ] Finalize typed receipt schema, exact field allowlist, status mapping and
  receipt persistence protocol; candidate envelope alone is not sufficient.
  Revalidate receipts against exact selection and approved schema, not a
  browser-supplied result. No stored paths, content, descriptions, OCR,
  credentials, raw Qwen output or untrusted exception text. Count and
  capacity checks must be serialized, and every pre-existing receipt must
  satisfy permission, type, link, size and ownership policy. Define partial
  persistence recovery after link/fsync failure; report uncertain state, never
  overwrite or silently discard. Keep integrity receipts out of the existing
  software acceptance import/export lane.
- [ ] Implement distinct result states: NOT_CHECKED, METADATA_MATCHED,
  BYTE_MATCHED, PARTIAL, MISMATCH, MISSING, UNSAFE_PATH, STALE_SELECTION,
  BUSY, LIMIT_EXCEEDED, TIMEOUT, CANCELLED, UNAVAILABLE, ERROR and
  persistence uncertain. Classify native exceptions without exposing paths.
- [ ] Enable only through an independently reviewed local configuration and
  separate owner approval. Disabled by default; no public or hosted route.

## 3. Proposed local-only policy (not configuration to apply)

| Limit | Initial candidate |
| --- | --- |
| Active worker | 1 |
| Selection | one original, one explicit historical capture |
| Per payload | 2 GiB native maximum |
| Total payload | 512 MiB default; up to 4 GiB only under explicit approved policy |
| Aggregate metadata | 64 MiB, includes record/index and all rereads |
| Per file read chunk | 1 MiB |
| Transfer receipt | 16 KiB |
| Historical review / capture manifest | 4 MiB each |
| Deadline | 120 s default, 300 s maximum |
| Integrity receipt | 32 KiB, up to 1,024 retained pending reviewed policy |
| Network / model / repair | zero |

Count actual bytes, not only declared sizes. No automatic retries or hidden
recursive scans. If the proposed scope exceeds the default budget, refuse it;
do not silently narrow scope or expand the budget. Check storage performance
with generated fixtures before any larger policy is approved. Resource limits
are not throughput guarantees; no GPU is needed.

## 4. Receipt contract proposal

Versioned, canonical SHA-256 envelope; a hash is not a signature. Exact scope,
record digest and revision, historical review digest, transfer receipt digest,
capture run ID, item ID, selected checks, expected/observed digest references,
authenticated local operator reference, verifier build identity, timestamps,
actual byte counts, limits, typed outcome and false authority flags.
Separate incomplete/failed result from an inability to persist it. All
identifiers in this dossier are synthetic; no example real receipt is included.
Persist in approved owner-only Studio storage outside Git, never existing
native capture or acceptance ledger, with no replacement or automatic cleanup.
No upload, public telemetry, inference, repository export or release effect.

## 5. Qualification matrix

| Test | Required result |
| --- | --- |
| Generated exact original and capture | BYTE_MATCHED for requested checks only |
| Same-size original or quarantine corruption | MISMATCH; no automatic repair |
| Wrong historical manifest, run, item, receipt or review digest | Refusal before unrelated payload access |
| Tampered/missing native full or source snapshot/version/receipt | Non-success, explicit reason |
| Duplicate key, malformed or oversized metadata | Refused, bounded reads |
| Reopened review, stale token or replay | Refused; no current/historical reassignment |
| Unauthorized/expired session, cross-origin POST, GET | Refused before byte access |
| Symlink, FIFO, device, hard link, ancestor race | No outside or blocking special-file read |
| Mount loss, concurrent writer, midstream mutation | BUSY/UNAVAILABLE/STALE or typed failure; no false success |
| Budget exhausted or blocked syscall | Limit/timeout; child reaped |
| Cancel and stale browser reply | No success, no attribution to newer selection |
| Receipt capacity, permission or fsync failure | No persisted-success claim; prior files unchanged |
| Desktop and 390x844 narrow view | No overflow, keyboard accessible, exact history retained |
| Network, subprocess/inference, source mutation and gate tripwires | Zero unauthorized effects |

The current stack contains only a subset of these tests. Missing controls
above are mandatory release blockers, not passing tests.

## 6. Isolated synthetic regression procedure

Run only in an independently reviewed checkout/container with no Dev volume
mounts, personal credentials, model access, network or deployment tooling.
Do not run on Dev under the draft authorization. Example command for an
already provisioned synthetic test environment (no install is implied):

    python3 -m pytest -q tests/local_data/test_manage.py tests/local_data/test_manifest_contract.py tests/local_data/test_intake_studio_handoff.py tests/local_data/test_intake_studio_integrity.py tests/local_data/test_intake_studio_security.py tests/local_data/test_evidence_integrity_contract.py tests/local_data/test_evidence_integrity_worker.py tests/local_data/test_evidence_integrity_qualification.py

Browser test requires an already provisioned Playwright/Chromium environment:

    KFM_INTAKE_BROWSER_TESTS=1 python3 -m pytest -q tests/local_data/test_intake_studio_browser.py

Record exact commit/tree, Python/browser versions, command, exit status,
pass/fail/skip counts and generated-only evidence. No actual filesystem or
Qwen evidence may be represented by synthetic success. Do not dispatch a
workflow that installs, deploys, publishes or accesses Dev. Never substitute
a screenshot or a source review for an executed test.

## 7. Future operator procedure (requires separate authorization)

1. Review exact candidate heads and signed release HOLD independently.
2. Approve specific local storage/mounts and metadata-only qualification,
   with no data acquisition or inference. Keep values in local-only config.
3. Separately authorize a single synthetic on-host test, then, only after
   review, explicitly authorize one selected real original/capture.
4. Sign in locally as admin; select exact saved revision and explicit
   historical digest, review scope and byte budget, confirm.
5. Observe status/cancel; inspect typed result and local receipt. A missing
   or mismatched item is not grounds to rewrite evidence.
6. Preserve the observed receipt locally; perform separate scientific/source
   validation and independent signed-gate review if ever requested.

## 8. Rollback and scope

Keep verification disabled. Revert candidate code in dependency order under
normal separate review; do not delete native evidence or existing receipts.
If activation was ever separately approved, first stop/reap the isolated job,
revoke its authorization and retain local failure receipts; review rollback
without reinstalling or touching the public branch. No automatic release.
Extend across hydrology, terrain, geology, agriculture, history, aviation and
other domains only with independently reviewed native adapter contracts.
Qwen may eventually explain redacted status codes under separate approval;
it never grants authority, computes trusted integrity status, or starts jobs.

## 9. Consolidation and review identity

Main ba64906f2317bef395d264525ce7ad4c2f3f16a7 includes #6431's authoritative verifier. This candidate
reuses that unchanged module, adopts #6433's compatible worker and historical
binding, #6434's server metadata projection, both UI designs' disabled status,
and the synthetic integration cases from #6436. Root descriptor pinning and
post-revalidation identity checks strengthen the candidate but do not qualify
mount continuity or writer exclusion. The earlier parallel branches are retained
for history, not independent merge targets. No private data, execution route,
installation, deployment, publication or signed gate changes are authorized.
Full integration and browser tests are not established by source review.
