<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/runbooks-local-acceptance-evidence
title: Local Acceptance and Evidence in Intake Studio
type: runbook
version: v1
status: implementation-candidate
owners: ["@bartytime4life"]
created: 2026-11-15
updated: 2026-12-08
policy_label: public
owning_root: docs/
responsibility: Explain the private acceptance-evidence module and its boundaries.
truth_posture: CONFIRMED targeted synthetic tests; NEEDS VERIFICATION rendered browser, full Studio integration, installed machine and independent review.
[/KFM_META_BLOCK_V2] -->

# One workspace, distinct decisions

Intake Studio already hosts Intake, Working Data and the read-only Data Library.
**Acceptance & evidence** adds software/source verification to that same local
navigation and origin. It does not merge verification with private-file intake
review or Qwen's local-use recommendation. A locally accepted file is not a
verified Explorer feature, and a passing test does not clear sensitivity.

This is a new repository implementation of a receipt-compatible local desk,
not a recovered copy of the hosted Category Acceptance Site application.
The hosted Site and its ledger remain unchanged. There is no automatic sync,
cloud upload, provider request, repository write, model call or deployment action.

## Decide what the evidence supports

| Evidence in hand | Supported conclusion | Next check |
| --- | --- | --- |
| Current Intake record | What the current revision says | Select its captured review digest before making a historical claim. |
| Transfer receipt, saved review digest and indexed dataset edition agree | The desk can resolve that historical handoff | Inspect native payload and manifest bytes separately if integrity is the question. |
| Operator or Qwen receipt matches its indexed digest | The retained receipt corresponds to that review | Read the scope, input edition, model attribution and holds. |
| Completed native verification for an explicit manifest on a qualified checkout | The objects and native metadata checked in that run matched | Retain the local result. Rights, scientific interpretation and release each require their own evidence. |

The [workbench contract](private-evidence-integrity-contract.md) and [worker design](../dev-evidence-integrity-worker.md) describe bounded verification. Opening a page must never start a byte scan. The [December checkout review](../reports/documentation-review-20261208.md) records a verifier import failure on the inspected revision. Use the exact code and synthetic qualification results when evaluating a later fix.

## Inspect dataset editions

The Studio overview offers a direct **Inspect acceptance evidence** action.
**Dataset evidence** in Acceptance & evidence uses the existing Working Data
index. It is available to a signed-in local administrator, with the same
loopback origin and session-request token as the private workspace. No second
database, ingestion job, model execution or release connection is introduced.

- Filter indexed files by name/path, exact domain or native routing status.
  Pages contain at most 40 records, including an explicit missing-record filter.
  The domain suggestions combine native review choices and up to 100 observed
  values; a domain can also be entered directly. Each page reflects the index
  at read time. Changing data between pages may change results.
- The selected record has separate capture, operator-review and Qwen evidence
  summaries. Expand the edition and coverage groups for the recorded SHA-256,
  identity, rights, sensitivity, temporal scope, profile issues and holds.
  Use the native Working Data link for full profiling, review and history.
- In Research, expand a result's source receipts. An **Inspect dataset
  evidence (admin)** link is offered only for an indexed item whose digest
  matches the Research capture. A PRISM link uses the Kansas **clip** digest,
  while Research continues to display the publisher-archive digest separately.
  The same inspector is linked from Working Data item details. Browser Back
  returns to the original bookmarked Research selection.
- The detail read compares the requested item and edition SHA-256 with the
  current index. A changed edition, absent item, missing indexed file or absent
  digest yields an explicit unresolved state, without presenting a newer
  edition's review as the requested one. Refresh rereads the same requested
  edition. The check time is displayed in Central time and retained in UTC.

The adapter opens the existing SQLite index in read-only/query-only mode,
including its committed WAL state, and uses the native current-review and
Qwen-context logic. It checks a supported SQL capture receipt against the index
and compares bounded operator and Qwen review receipt bytes with their
indexed records. A matching operator-receipt or Qwen-receipt digest identifies
the retained receipt; it does not rehash the source payload, verify all model
input/response bytes, assess scientific measurements, or establish release
authority. An indexed routing status or recorded model outcome stays visible
even when its receipt is unavailable or mismatched. A stale/reopened review is
not treated as current. Model-pin comparison uses the configured tag/digest,
not a new inference.

Other non-SQL captures, legacy Library records, standalone hosted-kit grain review,
and unindexed data may lack a projected capture receipt. Follow their owning
native workflows; an unmatched capture receipt does not prove the data is
missing. No private file paths supplied by the browser are resolved and no
provider URLs are followed. Receipt references, hashes, model attribution and
screen images are owner-local operational information. Keep actual evidence
outside Git checkouts and cloud-synced folders. Submit only portable code and
synthetic tests to GitHub.

The software evidence ledger below remains independent. Dataset inspection
works without importing its historical report.

## Inspect Intake originals and handoff editions

- From the native Intake Inbox, open a saved document or photograph and choose
  **Inspect Intake evidence (admin)**. The link binds file ID, original
  SHA-256 and saved record revision. A changed digest or revision clears the
  selected evidence; open the current native detail separately.
- In Dataset evidence, a declared Studio original is inspected through its
  fixed native file ID and captured review digest. A matched handoff has a
  direct **Inspect captured Intake review** link. An unverified declaration
  is explicitly unresolved, even if the current indexed file has a digest.
- In Intake originals, the current saved decision and extraction/sensitivity
  summary are separate from each captured review. Select the current or
  historical handoff. The native transfer receipt must match the saved
  transfer metadata, its review.json byte digest must match the captured
  review digest, and the current Working Data index must retain that exact
  source ID, item ID, original digest, byte count and declared version. Only
  all three matches offer the exact dataset and Qwen evidence link.
- A software observation's optional Intake file ID still binds neither an
  original digest nor a captured review revision. Its explicit drill-down
  opens the current record in a new tab without changing the observation or
  clearing the current form; do not treat the result as historical evidence.

The projection reads one existing Studio SQLite record in read-only/query-only
mode, with a maximum 8 MiB record and the database/sidecar directory guards.
It recomputes the native conservative sensitivity projection in memory and
does not save it. Up to 20 recent unique recorded handoffs are listed; the
omitted count remains visible and a link with an exact earlier captured-review
digest can still inspect that one recorded handoff. Invalid or conflicting
references remain unresolved, not accepted. Only the selected 16 KiB receipt,
up to 4 MiB saved review digest and exact indexed item are checked, using the
fixed native metadata folder; no browser-supplied paths are resolved. The
native original and capture manifest/payload are not reverified, and metadata
agreement does not establish authenticity, scientific interpretation, Qwen
execution, source clearance or publication. The view returns no OCR, review
description, source/reviewer text or raw model responses. If Working Data is
not configured or its volume is unavailable, the Intake original can still
be inspected without claiming a match. The existing sealed native files and
history remain authoritative. Keep actual record identifiers, receipts,
screenshots and raw review context in approved local storage, not Git.

## Open and import

After a separately reviewed and authorized installation of this candidate,
start Studio using its established launcher and existing configuration. Select
**Acceptance & evidence** in the sidebar. The page uses
`/api/workspace/acceptance/page` on that same exact loopback origin; it needs no
additional listener, hosted service or account.

Choose the original `KFM_5856_Acceptance_Receipt_2026-11-15.json`, then **Import
locally**. The initial adapter supports only the existing
`kfm-pr5856-continuation-evidence/v1` envelope: 59 distinct source cases, 13 distinct
download observations, full candidate revision, and matching top-level and
nested SHA-256 payload digests. Other schemas fail closed. This is a bounded
adapter, not a new canonical KFM evidence contract.

The exact original bytes are retained and can be downloaded unchanged. A second
identical import is idempotent. Each imported receipt starts **UNREVIEWED**, even
when its original report contains PASS or VERIFIED claims. Historical timestamps,
limits, holds, expected drawer labels, source plans and build comparisons remain
part of the original. The UI labels them historical, not fresh observations.

A checksum identifies bytes. It does not authenticate a signer, establish source
truth, confirm a deployed revision, or provide acceptance or release authority.
No attachments or URLs named inside the receipt are opened or fetched. The 52
external evidence files in the original archive are not silently imported or
reverified by this adapter; preserve the archive separately.

## Record, review and retest

Select a source plan and record only checks actually performed. Use distinct
lanes for repository inspection, focused tests, browser catalog/fallback,
rendered feature/drawer behavior, installed machine, deployment identity and
download/provider checks. Keep candidate, installed, deployed and public
contexts separate. Enter the original observation time with a timezone, run ID,
expected and observed results, reproduction steps, and evidence references.

PASS requires evidence and build identity. A PASS for rendered, installed or
deployment checks also requires a full revision. A rendered PASS additionally
requires target-browser details, viewport and WebGL2 availability. A fallback
observation belongs in the separate browser-catalog lane; WebGL2 unavailable is
not a successful rendered-feature test. These validations check completeness of
operator declarations, not the factual truth of the attached references.

An optional 32-character Intake file ID in a software observation is a reference
only: appending the observation neither reads nor changes the file, confirms its
existence, nor copies its review or clearance. An explicit administrator
drill-down can inspect current Intake metadata separately; it does not bind the
previous observation to that current revision.

Observations are immutable. Reusing the same run ID with identical fields is
idempotent; changed content under that ID is refused. A retest appends a record
linked to a prior observation in the same receipt, source, lane and environment.
Changing the selected receipt clears unsaved forms so stale evidence cannot be
silently reassigned to a different candidate snapshot.

A review is a separate append-only record with **HOLD**, **RETEST**, or
**ACCEPT_EVIDENCE**. Only a PASS observation can receive ACCEPT_EVIDENCE. Later
review records supersede earlier review labels for that observation; the earlier
records remain visible. A new retest starts unreviewed. Names are audit
attribution under the existing local-session capability, not an independent
administrator identity or cryptographic signature.

Overall public acceptance remains **HOLD** in this first integration. The module
cannot promote a release, authorize a merge, admit a source, clear sensitivity,
update private intake review, or change the public website. It is deliberately
not a replacement for the existing governed release and policy processes.

## Storage, access and export

The additive `acceptance.sqlite3` ledger lives below Studio's private root,
separate from original-file objects, intake records, Working Data and Library.
Reading an empty evidence desk does not initialize it. Explicit imports and
appends use transactions; no update/delete routes are exposed. Existing exact
Host, same-origin and workspace-session guards remain in force. POST also
requires exact Origin, bounded JSON, no Transfer-Encoding and the existing
volume check. No permissions, exposure, CSP, CORS or session guard is weakened.

Limits: 2 MiB per receipt, 32 receipts, 1,000 local events and 16 MiB total stored
body bytes. Full stores refuse new writes rather than deleting history. Original
bytes and event-chain consistency are checked on read/export. These are
corruption checks, not protection against an owner who can rewrite the database
and recompute every hash. Back up the private ledger through the existing
approved backup procedure; do not delete or move live SQLite files casually.

**Export ledger** emits canonical UTF-8 JSON with sorted keys, preserved arrays,
all saved receipts and events, and a SHA-256 digest of its payload. Unchanged
state exports byte-identically; there is no newly generated export timestamp.
**Download unchanged original** returns the selected receipt's original bytes.
The export is portable evidence, not an automatic-import request for the hosted
Site. Ledger re-import and general receipt-schema support are not implemented.

## Validation and acceptance

Run the targeted tests from a full repository checkout:

```sh
python -m unittest discover -s tests/local_data -p test_intake_acceptance.py -v
node --check tools/local_data/intake_studio/local-web/acceptance.js
```

Preparation executed 50 synthetic unit/request-dispatch tests, JavaScript syntax,
and a smoke test against the supplied historical receipt in a disposable store.
The dispatch test isolates unrelated Desk dependencies; it is not a full Studio
server, installed-machine or rendered-browser test. No native OCR, real-model,
provider, camera, mobile or public acceptance is claimed. Run the normal
`make local-data-check` and a fresh full-Studio browser session before merge or
installation approval. Keep all failures visible.

Browser acceptance should cover navigation from every shared view, keyboard and
mobile layout, persistence after restart, import rejection/duplicate handling,
context changes, review/retest transitions, downloads, and scrolling beyond long
source tables. Confirm no external requests and no changes to Intake, Library,
Working Data or public-release state. Verify the running source fingerprint;
its existing file enumeration includes these new Python and local-web assets.

## Rollback

Before merge, close or revise the draft. After a separately approved merge,
revert this bounded code change and return to the retained prior installed
release through the normal installation procedure. Preserve `acceptance.sqlite3`,
original receipts, exported ledgers and existing intake data. Removing code must
not erase review history. No public or hosted rollback is needed because this
change does not deploy or modify those systems.
