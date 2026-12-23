<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://contract/data/temporal-slice
title: TemporalSlice Contract
type: contract
version: v0.2.0
status: proposed; fixture-first; no-network; non-authoritative
owners: OWNER_TBD — Data steward · Temporal steward · Evidence steward · Contract steward · Validation steward
created: 2026-08-06
updated: 2026-12-01
policy_label: public; data; temporal-slice; process-memory; non-publisher
owning_root: contracts/
responsibility: Define the proposed derived-view slice identity, embedded interval, local change lineage, and bounded consumer meaning.
truth_posture: PROPOSED semantic profile; CONFIRMED synthetic validation; external reference resolution, source truth, and consumer acceptance remain unverified.
related:
  - ./README.md
  - ../common/temporal_window.md
  - ./dataset_version.md
  - ./material_change_assessment.md
  - ../evidence/evidence_bundle.md
  - ../runtime/run_receipt.md
  - ../../schemas/contracts/v1/data/temporal_slice.schema.json
  - ../../tools/validators/validate_temporal_slice.py
notes:
  - "v0.2.0 documents exact interval comparison and finite timestamp diagnostics without changing the canonical identity projection, schema, or time roles."
  - "Implements one bounded persistent-observation pattern mined from New Ideas 3-16-26.pdf."
  - "The source's deterministic-ULID suggestion is adapted to a content-derived SHA-256 identity."
  - "This object permits PROCESSED or CATALOG candidates only and creates no release or public-use authority."
[/KFM_META_BLOCK_V2] -->

# TemporalSlice

`TemporalSlice` is deterministic metadata for one time-bounded, spatially supported derived view, such as a tile, coverage cell, feature set, or story section. It supports “what changed here, when, and under which evidence and run?” without treating the view, artifact, or change score as source truth.

## Responsibility and placement

The object belongs in `contracts/data/` because it describes a derived data view and its lineage. `TemporalWindow` remains the shared time value under `contracts/common/`; artifact and release semantics remain under their existing release families. Machine shape, fixtures, validator, tests, CI, source assay, and authoring receipt remain in their existing responsibility roots. No new root, lifecycle stage, database, API route, proof family, or public surface is created.

## Deterministic identity

```text
slice_id = "kfm:temporal-slice:sha256:" + sha256(canonical_json({
  dataset_version_ref,
  temporal_window,
  footprint_hash,
  grid_system,
  grid_key,
  spec_hash
}))
```

Canonical JSON uses UTF-8, sorted object keys, no insignificant whitespace, finite numbers, and preserved array order. The profile name is `kfm-temporal-slice-id-v1`.

Interval comparison does not rewrite the embedded timestamps. Their original
spelling and precision remain part of the identity projection. Equal instants
with different offset spellings can therefore produce different slice IDs under
this existing profile; validation does not normalize persisted identity inputs.

## Required meaning

A slice binds one `DatasetVersion` reference; one explicit `TemporalWindow`; spatial support and footprint digest; one or more `EvidenceBundle` references; one `RunReceipt` reference; the governing `spec_hash`; declared checks, policy labels, obligations, and optional policy/gate references; local change lineage; and digest-bound references to materialized map, story, Focus Mode, API, or export artifacts.

A reference is not proof that its target resolves. This fixture-first validator checks local shape and consistency only.

## Invariants

- Timestamps are timezone-aware and `start <= end` at every supplied fractional digit after timezone normalization.
- Reference and label arrays are sorted and unique.
- Artifact references are sorted, unique, payload-free, and bound to non-placeholder SHA-256 digests.
- `BASELINE` has no previous slice or change support.
- `CHANGED` requires a distinct previous slice, change support, and a declared change signal.
- `UNCHANGED` requires a previous slice and `MaterialChangeAssessment` reference, with no delta details.
- A `CATALOG` candidate records the gate reference that admitted it to that stage.
- Self-lineage, all-zero digest placeholders, governance overclaim, and deterministic-ID mismatch fail closed.
- Validation success creates no evidence, policy, promotion, release, publication, or public-use authority.

### Embedded interval examples

These rules apply to all six existing `TemporalWindow.time_kind` values.
Clock-only examples share the date `2026-08-03`.

| Embedded interval | Result |
|---|---|
| `12:00:00.0000002Z` → `12:00:00.0000001Z` | Reject with `TEMPORAL_ORDER_INVALID` at `/temporal_window/end`. |
| `12:00:00.0000001Z` → `07:00:00.00000010-05:00` | Equal instants; pass the interval comparison while preserving both input strings. |
| `2026-08-03t12:00:00.000002z` → `2026-08-03T12:00:00.000001Z` | Reject the reversed interval; lowercase spelling cannot bypass comparison. |
| One timezone-naive endpoint | Return `SCHEMA_INVALID` and `TEMPORAL_TIMEZONE_REQUIRED` at that endpoint; the CLI returns structured failure without a traceback. |
| Equal year-1 or year-9999 endpoints whose UTC offsets cross the local calendar bounds | Compare finitely without constructing an out-of-range UTC datetime. |
| Missing, null, or malformed required endpoint | Reject with `SCHEMA_INVALID`; this is not an open-ended interval. |

The embedded schema accepts RFC 3339 `T`/`t`, `Z`/`z`, decimal fractions and
explicit `±HH:MM` offsets. Clock hours remain `00`–`23`, and minutes/seconds
`00`–`59`. ISO-only `24:00:00`, comma fractions, compact spellings, offset
seconds and impossible dates remain invalid even without optional format-checking
packages. This adds no time role, freshness rule, precision limit or vocabulary
decision.

## Lifecycle boundary

This profile permits only `PROCESSED` and `CATALOG`. `PUBLISHED` is deliberately absent. A later governed release may reference a reviewed slice only after evidence resolution, policy and sensitivity evaluation, review, proof closure, release-manifest closure, correction support, and a rollback target exist.

## Validation

```bash
PYTHONPATH=. KFM_NO_NETWORK=1 \
  python tools/validators/validate_temporal_slice.py --fixtures

PYTHONPATH=. KFM_NO_NETWORK=1 \
  python -m unittest discover \
    --start-directory tests/validators \
    --pattern 'test_validate_temporal_slice.py' \
    --verbose
```

A green result proves only the proposed schema, deterministic identity profile, exact synthetic fixture polarity, temporal ordering, canonical references, and local change-lineage rules.

## Correction and rollback

Before merge, close the draft pull request and abandon the feature branch. After an authorized merge, revert the dependency-closed contract/schema/fixtures/validator/tests/workflow/source-map/receipt change. If later persisted records rely on stable `slice_id` values, preserve those records and use correction or supersession rather than destructive deletion.
