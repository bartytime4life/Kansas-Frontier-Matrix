<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://runbook/synthetic-rollback-rehearsal
title: Synthetic rollback, withdrawal, and correction rehearsal
type: runbook
version: v1.0.0
status: draft; synthetic-only; non-operational
owners: OWNER_TBD — Release steward · Recovery steward
created: 2026-08-23
updated: 2026-12-01
policy_label: public
owning_root: docs/
current_path: docs/runbooks/rollback-rehearsal.md
responsibility: explain bounded rehearsal execution, append-only records, output isolation, and failure recovery
truth_posture: CONFIRMED synthetic helper behavior; UNKNOWN operational acceptance
related:
  - ../../tools/release/rollback_apply.py
  - ../../tests/release/test_synthetic_rollback_rehearsal.py
  - ../../.github/workflows/rollback-rehearsal.yml
  - ../security/incident-response-handoff-decision.md
notes:
  - "The current path first appears in repository history at 818cef4ad43a2cf64bc62ff361694ebf06aa58fd on 2026-08-23."
  - "This is the first explicit document version; it grants no incident, release, or rollback authority."
[/KFM_META_BLOCK_V2] -->

# Synthetic rollback, withdrawal, and correction rehearsal

## Purpose

Exercise the correction and rollback path in an isolated temporary root before any real
release machinery is admitted. The rehearsal verifies identity, artifact digests, append-only
correction lineage, the required cache/index invalidation declarations, alias restoration or withdrawal, and
retention of the affected release bytes.

[Run](#run) · [Write order](#write-order-and-history) · [Failures](#failure-and-recovery) · [Checks](#required-checks)

## Authority boundary

`tools/release/rollback_apply.py` is **synthetic-only**. It requires a marker-protected
workspace and a scenario with `synthetic: true`. Its report is process evidence for tests; it
is not a `RollbackCard`, `PolicyDecision`, `ReviewRecord`, `ReleaseManifest`, promotion
approval, release mutation, or publication authority.

Directory ownership follows the adopted responsibility roots: executable release tooling is
under `tools/release/`, proof of behavior under `tests/release/`, synthetic fixture guidance
under `fixtures/release/`, and this operator explanation under `docs/runbooks/`.

## Run

```bash
python -m unittest -q tests.release.test_synthetic_rollback_rehearsal
```

The CLI defaults to a plan that does not change rehearsal state. `--apply` still changes only a synthetic workspace:

```bash
python tools/release/rollback_apply.py \
  --workspace /tmp/kfm-rehearsal \
  --scenario /tmp/kfm-rehearsal/scenario.json
```

An optional `--report /tmp/kfm-rehearsal/reports/latest.json` writes a separate
diagnostic report in either mode. That output is mutable: an older diagnostic
report may be replaced. It must not resolve to the scenario input, workspace
root, marker, or anything under `releases/`, `published/`, `corrections/` or
`invalidations/`. A conflicting report destination is refused before the
rehearsal starts, and the error report is printed only to stdout.

## Write order and history

Both plan and apply validate the record destinations before creating anything.
Correction and invalidation identifiers must name unused paths, even when an
existing record has identical content. Existing files, directories and symbolic
links are not replaced. The helper does not treat an old record as permission to
reuse its identifier.

```mermaid
flowchart LR
    verify[Verify marker, inputs, digests and destinations] -->|plan| plan[Return plan without state writes]
    verify -->|apply| correction[Append correction record]
    correction --> invalidation[Append invalidation record]
    invalidation --> alias[Replace current alias]
    verify -->|invalid or occupied path| hold[HOLD before any state write]
```

| Output | Write behavior | Meaning |
|---|---|---|
| `corrections/<correction_id>.json` | Publish a complete file only if the name is still unused | Preserve the correction history |
| `invalidations/<scenario_id>.json` | Publish a complete file only if the name is still unused | Record required invalidation categories; no live cache or index is contacted |
| `published/current.json` | Replace only after both records have been appended | Restore or withdraw the synthetic alias |
| Optional diagnostic report | Replace at a separate permitted path | Describe the result; it is not a correction record or release receipt |

The record writer links a completed temporary file into an unused destination
name. If another file appears after preflight, the exclusive creation fails
without replacing that file. The helper removes only its own temporary file.
This requires a filesystem supporting hard links within the destination directory.

## Failure and recovery

| Condition | Result |
|---|---|
| Existing correction or invalidation path | `REHEARSAL_RECORD_EXISTS`; preflight leaves state unchanged |
| Symbolic link or traversal in a record path | Existing `UNSAFE_SYMLINK` or `UNSAFE_PATH`; preflight leaves state unchanged |
| A record's parent is a file | `OUTPUT_PARENT_NOT_DIRECTORY`; preflight leaves state unchanged |
| CLI report overlaps protected state or its scenario | `REPORT_PATH_CONFLICT`; no rehearsal or report write |
| Another record appears during append | `REHEARSAL_RECORD_EXISTS`; preserve that record and keep the prior alias |

These refusals remain API `RehearsalError` values and CLI `HOLD` reports with exit
code **2**. A valid separate `--report` may record a rehearsal refusal. Plan and
apply success remain exit **0**.

This is a sequential rehearsal, not a transaction across three files. If the
second append or final alias write fails, earlier appended records remain for
inspection. Unexpected I/O failures are not converted into automatic rollback;
an optional report-write failure can occur after the rehearsal itself completed.
Retain the failed disposable workspace, inspect its state, and recreate a fresh
workspace from the verified fixtures for another attempt. Do not erase history
to make a reused identifier pass.

Use isolated, single-operator synthetic roots. These checks do not establish
concurrent production release management, a real rollback, key revocation or
the proposed [incident-response handoff](../security/incident-response-handoff-decision.md).

## Required checks

- current alias identifies the affected release and matches its expected digest;
- affected and target manifests have stable release identities and canonical JSON digests;
- every referenced artifact digest matches the bytes in the synthetic release directory;
- rollback targets a distinct prior release; withdrawal has no target release;
- a correction identifier, reason, and fixed decision time are present;
- all API/CDN/tile/catalog/triplet/search/vector/AI/downstream invalidations are explicit;
- original release manifests and artifacts remain byte-identical after the rehearsal;
- occupied, unsafe or blocked record destinations fail preflight without changing state;
- a competing record cannot be replaced, and the alias changes only after both appends;
- optional reports cannot overwrite rehearsal state or scenario input;
- the resulting alias no longer exposes the affected release as current.

The [regression tests](../../tests/release/test_synthetic_rollback_rehearsal.py)
cover both operations, plan/apply, record collisions, path and symlink rejection,
creation races, alias-write failure, finite CLI diagnostics and separate reports.
The existing [CI workflow](../../.github/workflows/rollback-rehearsal.yml) runs the
same standard-library unittest command shown above.

## Rollback of this repository change

Revert the feature-branch commits. No real release record, public alias, cache, catalog,
artifact, source, policy decision, or published state is touched by the helper or its tests.
