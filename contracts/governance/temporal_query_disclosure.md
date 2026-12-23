<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://contract/governance/temporal-query-disclosure
title: TemporalQueryDisclosure Contract
type: semantic-contract
version: v1.1.0
status: proposed-inactive; fixture-only; no-network; non-authoritative
owners: OWNER_TBD — Governance steward · Temporal steward · Validation steward
created: 2026-08-09
updated: 2026-12-01
owning_root: contracts/
policy_label: internal; governance; temporal; query-disclosure; auditability
responsibility: Define deterministic query-class and clock-basis disclosure without executing queries or creating evidence, review, release, or publication authority.
truth_posture: "CONFIRMED deterministic local identity and fixture traceability; PROPOSED inactive profile; NEEDS VERIFICATION human review and hosted CI"
related:
  - ../../schemas/contracts/v1/governance/temporal_query_disclosure.schema.json
  - ../../fixtures/contracts/v1/governance/temporal_query_disclosure/cases.json
  - ../../tools/generators/temporal_query_disclosure/build.py
  - ../../tools/validators/governance/validate_temporal_query_disclosure.py
  - ../../tests/validators/governance/test_temporal_query_disclosure.py
[/KFM_META_BLOCK_V2] -->

# TemporalQueryDisclosure

**Status:** PROPOSED fixture-first companion profile  
**Profile:** `kfm.governance.temporal-query-disclosure.v1`  
**Execution mode:** `FIXTURE_ONLY_NO_EXTERNAL_EFFECT`  
**Authority:** `NONE`

## Purpose

`TemporalQueryDisclosure` gives a query-derived output a small, deterministic explanation of **which temporal question was asked** and **which clock supplied the answer**.

It implements the bounded core of KFM-P9-PROG-0033: when temporal semantics affect a public claim, the system should disclose whether the result represents current state, prior state, a valid-time sequence, a nonsequenced transaction-history query, or a tracking log. The companion also discloses whether the calculation used valid time, transaction time, bitemporal state, or release time.

## Relationship to QueryRunRecord

This object references one existing `QueryRunRecord` through `query_run_ref`. It does not replace that record, execute a query, resolve an `EvidenceRef`, decide source authority, evaluate policy, approve review, promote, release, deploy, publish, or create a public claim.

Production API/UI integration remains **HOLD** until a governed query engine can prove that:

- its temporal operator and clock basis match this disclosure;
- snapshot references resolve to immutable or versioned records;
- EvidenceRefs resolve to admissible EvidenceBundles;
- release, correction, withdrawal, and rollback state are visible;
- the public explanation is rendered without upgrading a derivative into truth.

## Query classes

| `temporal_query_type` | Question represented |
|---|---|
| `CURRENT_STATE` | What state is current at the recorded evaluation time? |
| `PRIOR_STATE` | What valid state applied at a named earlier instant? |
| `SEQUENCED` | How did valid state evolve through a bounded interval? |
| `NONSEQUENCED` | How did the recorded transaction history evolve, independent of valid-state sequence? |
| `TRACKING_LOG` | What append-only record history existed through a named transaction cutoff? |

## Time bases

| `time_basis` | Meaning |
|---|---|
| `VALID_TIME` | When the represented fact was valid in the modeled world. |
| `TRANSACTION_TIME` | When KFM recorded or changed the record. |
| `BITEMPORAL` | Both valid and transaction time materially constrain the result. |
| `RELEASE_TIME` | The current released state at evaluation time. |

## Fixed public explanation codes

The profile permits fixed codes rather than arbitrary generated explanation text:

- `CURRENT_STATE_AT_EVALUATION`;
- `PRIOR_VALID_STATE_AS_OF`;
- `VALID_TIME_SEQUENCE`;
- `TRANSACTION_HISTORY_SEQUENCE`;
- `TRACKING_LOG_HISTORY`.

UI copy may later localize these codes through a governed adapter. The fixture profile does not author public prose.

## Whole seconds without silent rounding

Every supplied evaluation, requested-as-of, transaction-cutoff, and valid-interval clock must represent a whole UTC second. A nonzero fraction is rejected even when its first nonzero digit occurs after microsecond precision:

```text
2026-08-08T20:00:00.0000000Z  → whole second; accepted
2026-08-08T20:00:00.0000001Z  → fractional second; rejected
```

| Input spelling | Candidate builder | Disclosure validator |
|---|---|---|
| Uppercase `Z`, with no fraction or an all-zero fraction | Emit canonical `YYYY-MM-DDTHH:MM:SSZ`. | Accept the original spelling. |
| Numeric zero offset, `+00:00` or `-00:00` | Normalize to uppercase `Z`. | `DENY` / `TIME_FORMAT_INVALID`; the declaration requires literal `Z`. |
| Nonzero fraction or nonzero offset | Raise `ValueError`; construct no candidate. | `DENY` / `TIME_FORMAT_INVALID`. |
| Lowercase `z` | Retain the existing `ValueError` rejection. | `DENY` / `TIME_FORMAT_INVALID`. |
| Invalid RFC 3339 clock or calendar syntax | Raise `ValueError`. | `DENY` / `SCHEMA_INVALID`, including without optional format packages. |

Lowercase `t` is accepted. The builder preserves four-digit years, including `0001`. Its documented normalization occurs before identity construction; the validator compares the complete original declaration without rewriting it. The spec hash excludes only `disclosure_id` and `spec_hash`; the disclosure ID binds the declaration including its computed spec hash. All five query classes, time-basis constraints, fixed explanation codes, null-field rules, and collection ordering remain distinct.

## Finite outcomes

| Outcome | Meaning |
|---|---|
| `PASS` | Shape, time precision, class/basis semantics, snapshot/evidence collections, explanation code, deterministic ID, and spec hash verify. |
| `DENY` | A deterministic semantic or integrity rule fails. |
| `ERROR` | Input cannot be read or evaluated safely enough to decide. |

## Directory Rules basis

- `contracts/governance/` owns semantic meaning.
- `schemas/contracts/v1/governance/` owns machine shape.
- `fixtures/` and `tests/` own synthetic proof.
- `tools/generators/` owns deterministic candidate construction.
- `tools/validators/governance/` owns validation.
- `.github/workflows/` owns hosted orchestration.
- `data/receipts/generated/` records AI-authoring accountability.

No new root or parallel query, temporal, evidence, release, proof, or publication authority is created.

## Rollback

Revert the feature commit. No query engine, database, runtime route, public text, source, release, deployment, or published state is changed.
