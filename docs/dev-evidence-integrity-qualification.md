# KFM Dev evidence integrity qualification — HOLD

## Scope and current status

Owner approved preparation of draft PRs A–D and isolated synthetic regression
testing. No actual Dev data, local host execution, installation, inference,
merge, deployment, publication, source admission, repair, restore or signed
gate changes. This document does not authorize those actions. A, B and C
are stacked draft candidates; C is intentionally metadata-only. All assertions
of installed behavior remain UNVERIFIED.

## Operator workflow (future, not enabled)

1. Authenticate as a local Studio administrator using the existing session
   handshake; keep server bound to the approved private loopback interface.
2. Open Intake evidence. Bind exact file ID, original digest and current saved
   revision; for historical capture explicitly select the exact captured review
   digest and its item/run identity. Never silently substitute the newest review.
3. Select original, capture or complete-chain scope. Display recorded byte
   estimates, separate metadata budget, unavailable storage and conflicts.
   Metadata matching is not verification. No automatic byte reads on navigation.
4. After separate authorization of the live feature, present a confirmation
   with the exact identity and budget. Mint a short-lived, single-use token
   server-side, bound to operator, session, selection and budget; revalidate
   before any payload access. Admit one worker; refuse queue overflow/replay.
5. Resolve canonical native paths only. Verify original and selected capture
   independently with the same native manifest/run semantics; never scan a drive,
   download, extract, profile, rewrite a digest, or run Qwen.
6. Show scope-specific results, measured bytes, timestamp and receipt state.
   No successful overall result if any required check is missing, refused,
   cancelled, stale, timed out, or unable to be recorded. A saved success is
   historical, not a live proof. Never infer scientific validity or admission.
7. Show HOLD and separate signed review gates at every terminal state.

## Deployment prerequisites — design only

- Keep Studio preparation, Working Data and repository roots distinct; validate
  existing private ownership and access, mount identity, safe directories,
  marker and approved volume configuration. No root discovery from the browser.
- Inspect native pipeline, intake writer and capture lock ordering. Use existing
  locks only after confirming owner/regular-file/no-follow semantics and
  compatible lifecycle. Account for runtime lock writes; do not claim zero
  writes if locks/receipts are created. Avoid holding account transactions
  while hashing. Revalidate record and index before final receipt.
- One supervised process, with hard wall deadline and bounded output. Cooperative
  chunk cancellation cannot interrupt a blocked kernel read. Kill/reap policy,
  worker death, session revocation and restart must fail closed. A process
  stuck in uninterruptible kernel I/O is unavailable, not successful, and must
  not admit another worker until containment is established.
- Protect path resolution using pinned directory descriptors, no-follow, file
  identity before/after, mount and ownership checks. Same-device tests alone
  do not prove mount identity (bind mounts may share devices). Establish
  Linux mount ID evidence or an equivalently reviewed platform mechanism.
  Detect replacement of ancestors, mount changes and concurrent writers.
- Default maximums: one original and one capture, 512 MiB aggregate payload,
  64 MiB aggregate metadata, 1 MiB chunk, 120 s deadline; separately
  authorized expanded profile at most 4 GiB payload and 300 s. Count actual
  reads, including retries, and all metadata/DB operations; use resource
  limits on the supervised worker. No GPU, network or inference.
- Approved receipt root outside checkout, public roots and synchronization
  folders; private directory, 0600 files, immutable no-overwrite creation.
  Separate typed receipts from software acceptance ledger; no generic export.
  Propose cap of 1,000 receipts and 32 MiB aggregate, 32 KiB per receipt;
  enforce with an atomic admission reservation and refuse at limit. Do not
  delete automatically. Persistence failure is explicit and never success.
- Receipt schema must be strict: exact selection and scope, authenticated
  local actor reference, expected and observed evidence references, per-check
  state, stable error code, measured counts, verifier build identity and
  timestamps, canonical digest, all authority false, HOLD. The current B
  envelope is a candidate; strict schema, safe persistence, typed failure
  receipts and retention enforcement are unresolved. A digest is not a signature.
- Exact-origin/session validation, bounded JSON, deny unsupported fields,
  server-side one-use token, no paths or arbitrary commands from browsers,
  per-run ownership, stale response suppression, no data in URLs/logs beyond
  already approved identifiers. No public assets, telemetry or cloud export.
- No bypass by Qwen, CLI or automated scheduling. Keep native review authority,
  sensitivity clearance, scientific evidence, signed acceptance and public
  deployment independent.

## Qualification matrix

| Control | Synthetic evidence required | State |
|---|---|---|
| Native CLI parity | Existing plan/verify, immutable snapshot and receipt regressions | UNVERIFIED |
| Exact historical binding | Old captured review with edited current review, alternate valid manifest, index conflict | UNVERIFIED |
| Byte checks | Generated original and captured object, same-size corruption of each, missing copy | UNVERIFIED |
| Native metadata | Missing/tampered full snapshot, per-source snapshot, version, ingest receipt, duplicate keys | UNVERIFIED |
| Filesystem | Symlink, FIFO, hard link, ancestor race, replaced root and mount | UNVERIFIED |
| Limits | Exact-boundary actual bytes, one-byte overflow, retries, metadata cap, no scan | UNVERIFIED |
| Supervision | Cancel, expiry, process death, blocked I/O, concurrent writer, restart | HOLD |
| Session admission | Viewer denial, origin mismatch, expired token, replay, cross-session status/cancel | HOLD |
| Receipts | Validated envelope, no overwrite, failure receipt, unsafe directory, full store, interrupted persistence | HOLD |
| UI | Desktop and 390×844, keyboard, scope update, stale selection and no executable control | UNVERIFIED |
| Network and authority | No egress, no Qwen, no native evidence mutations, no promotion or release | UNVERIFIED |
| Installed Dev | Separate owner-approved non-production qualification | HOLD |
| Signed public gate | Independent signed release procedure; never set here | HOLD |

## Synthetic-only test proposal

Run only against the exact reviewed candidate in an isolated environment using
generated temporary fixtures, no Dev mounts, no production credentials and no
egress. Do not use the host's KFM_DATA_ROOT. The following is a proposed test
selection, not an execution receipt:

```sh
python3 -m pytest -q \
  tests/local_data/test_evidence_integrity_contract.py \
  tests/local_data/test_evidence_integrity_reader.py \
  tests/local_data/test_evidence_integrity_qualification.py \
  tests/local_data/test_manage.py \
  tests/local_data/test_manifest_contract.py \
  tests/local_data/test_manifest_operations.py \
  tests/local_data/test_intake_evidence.py \
  tests/local_data/test_intake_studio_handoff.py \
  tests/local_data/test_intake_studio_integrity.py \
  tests/local_data/test_intake_studio_security.py \
  tests/local_data/test_intake_studio_browser.py
```

Use existing reviewed browser test infrastructure; do not install or download
dependencies without authorization. Record exact source tree, environment,
test selection, pass/fail/skip counts and untested lanes. No claim of installed
or live behavior from CI. Require independent exact-head review and integration
regression after rebasing or merging the stacked candidates.

## Rollback and later approval

No data migrations or release changes are intended. Revert the UI first, then
unexposed worker and contract through ordinary reviewed changes. Preserve all
native originals, review history, receipts and quarantine bytes. Do not delete
evidence to repair a mismatch. For any future active verification, require
separate explicit authorization of exact head, qualified process/safety design,
specific local scope, operator, limits, receipt destination, and rollback.
