<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://contract/evidence/evidence-temporal-posture-assessment
title: EvidenceTemporalPostureAssessment Contract
type: contract
version: v1.0.0
status: proposed; fixture-first; local-only; non-authoritative
owners: OWNER_TBD — evidence steward; temporal-data steward; validation steward
created: 2026-08-17
updated: 2026-12-01
policy_label: repository-facing; temporal-posture; exact-shape-compatibility
owning_root: contracts/
responsibility: Assess evidence-local temporal posture and chronology while preserving legacy record shape and the common-envelope responsibility boundary.
truth_posture: cite-or-abstain
related:
  - ../../schemas/contracts/v1/evidence/evidence_temporal_posture_assessment.schema.json
  - ../../tools/validators/evidence/validate_evidence_temporal_posture_assessment.py
  - ../../tests/evidence/test_evidence_temporal_posture_assessment.py
  - ../../fixtures/contracts/v1/evidence/evidence_temporal_posture_assessment/
  - temporal_authority_envelope.md
  - ../common/temporal_authority_envelope.md
notes:
  - "First V2 metadata block; the contract was introduced in commit 22e9d6547bbe5a9086f24f4b3846f85b005df756 on 2026-08-17."
  - "Clock grammar validation does not authorize legacy removal or establish external inventory closure."
[/KFM_META_BLOCK_V2] -->

# EvidenceTemporalPostureAssessment

Status: **PROPOSED**, fixture-first, deterministic, no-network, and non-authoritative.

`EvidenceTemporalPostureAssessment` is the distinctly named evidence-local object extracted from the former evidence-side `TemporalAuthorityEnvelope` collision. It evaluates finite temporal posture, evidence-source update and retrieval chronology, release/correction chronology, a freshness deadline, and evidence-local lineage references. The common [`TemporalAuthorityEnvelope`](../common/temporal_authority_envelope.md) remains the only canonical semantic object named `TemporalAuthorityEnvelope`.

## Responsibility split

| Surface | Responsibility |
|---|---|
| Common `TemporalAuthorityEnvelope` | Cross-domain identity, governed `SourceDescriptor#/source_role` binding, authority scope, time, space, state/certainty, typed lineage, and governance references. |
| `EvidenceTemporalPostureAssessment` | Evidence-local posture and freshness assessment over the legacy evidence record shape. |
| Legacy evidence `TemporalAuthorityEnvelope` | Temporary exact-shape compatibility alias only; no common-family conformance or new semantic authority. |

The assessment retains the legacy fields and meanings without translating them:

- finite posture: `CURRENT`, `STALE`, `SUPERSEDED`, `WITHDRAWN`, or `UNKNOWN`;
- `SUPERSEDED` requires `supersedes_ref`;
- `WITHDRAWN` requires `withdrawal_ref`.

Clock comparisons retain every fractional-second digit and compare explicit UTC
offsets as instants. Equality is allowed; original strings, unknown values and
record identities remain unchanged.

| Existing clock rule | Rejection when violated |
|---|---|
| `valid_from <= valid_to` when both are known | `valid_from must not exceed valid_to` |
| `source_updated_at <= retrieved_at` when source update is known | `source_updated_at must not exceed retrieved_at` |
| `retrieved_at <= released_at` when release is known | `released_at must not precede retrieved_at` |
| Correction requires release and `released_at <= corrected_at` | `corrected_at requires and must not precede released_at` |
| A known `CURRENT` freshness deadline is at or after evaluation | `CURRENT envelope freshness_deadline is elapsed` |

For example, a deadline at `00:15:00.0000001Z` has elapsed at
`00:15:00.0000002Z` on the same day. Rounding both down to the same microsecond
must not make the assessment current. Equivalent offsets and trailing zeros
still compare equal.

The `source_role` enum is an evidence-assessment label. It is **not** a substitute for the common envelope's governed `source_descriptor_ref` plus exact `source_role_ref` binding. No common↔evidence translator is defined because the two families carry different fields and incompatible correction chronologies.

## Compatibility boundary

The legacy evidence schema, fixture bytes, identifier prefix `kfm:temporal-authority:`, and validator entry point remain available. The legacy validator delegates to the canonical assessment engine while loading the unchanged legacy schema. Replay must produce the same diagnostics at the same validation instant.

Both Python entry points accept `now` as a timezone-aware `datetime` or an
explicit RFC 3339 string. The existing datetime API retains its native
microseconds and offset precision; the string form retains every supplied
fractional digit. An explicit `now` takes precedence over `KFM_VALIDATION_NOW`.
Without one, a nonempty `KFM_VALIDATION_NOW` supplies the exact evaluation
string; otherwise the current UTC clock is used. A null deadline or non-CURRENT
posture does not infer freshness or require an unused evaluation clock.

All record timestamp strings, including `times.observed_at`, and configured or
explicit evaluation strings require RFC 3339 spelling with an offset. Calendar
dates must exist, hours range from `00` to `23`, and minutes and seconds range
from `00` to `59`. Offset hours and minutes have the same bounds. A private
date-time format check enforces these rules even when optional schema format
packages are absent. It leaves other users of `FormatChecker` unchanged.

| Clock spelling | Validation behavior |
|---|---|
| Uppercase or lowercase `t`/`z`, numeric offsets, arbitrary fractional digits | Accepted and compared without rounding; existing `-00:00` handling remains. |
| `2026-08-08T24:00:00Z` | Rejected, including zero or nonzero fractions after the seconds. Python's ISO normalization cannot change the declared clock. |
| `2026-08-09T00:00:00Z` | Accepted as the explicitly stated next-day instant. |
| Invalid dates, out-of-range offsets, trailing whitespace, comma fractions, compact offsets or offset seconds | Rejected as malformed timestamp strings. |

`observed_at` retains its schema-only metadata role: it may be null, and a
well-formed value adds no observation-to-retrieval chronology rule. Other field
types and nullability remain those of the unchanged schemas. The separate
timezone-aware `datetime` evaluation API keeps its existing offset precision;
the timestamp-string grammar does not narrow that API.

| CLI result | Exit code |
|---|---|
| Valid record at the chosen evaluation instant | `0` |
| Malformed record timestamp or an existing chronology/posture finding | `1` |
| Invalid evaluation-clock configuration used by a known `CURRENT` deadline | `2` |

Canonical and legacy entry points retain identical diagnostics. An invalid
explicit `now` or used `KFM_VALIDATION_NOW` remains a `ValueError` through the
Python API; it is not recast as a finding about the record.

Existing opaque references are identities only. The split assessment classifies the synthetic ProgramOutcomeChain legacy prefix as a fenced compatibility reference; it does not infer conformance to either temporal schema. New unclassified implementation references fail closed in the split assessment.

## Validation

```bash
python -m unittest tests.evidence.test_evidence_temporal_posture_assessment --verbose
python -m unittest tests.evidence.test_temporal_authority_envelope --verbose
python tools/validators/evidence/validate_evidence_temporal_posture_assessment.py \
  fixtures/contracts/v1/evidence/evidence_temporal_posture_assessment/valid/current_observation.json
```

A green result proves only bounded schema, chronology, fixture replay, and compatibility behavior. It does not resolve evidence, authenticate source roles, accept ADR-0014, change lifecycle state, authorize release/publication, or prove that external persisted records are absent.

## Removal gate and rollback

Databases, object storage, deployed clients, downstream repositories, and generated CI artifacts remain outside the tracked-text proof boundary. Their counted and digest-bound inventory is mandatory before deprecating, tombstoning, or removing the legacy path, schema ID, validator, workflow, fixtures, or identifier prefix.

Before merge, close the draft pull request and abandon the branch. After an authorized merge, revert the additive assessment, wrapper, workflow, split-assessment, tests, and successor receipt. The unchanged legacy evidence schema and records remain the fallback; the common family and Advisory `$ref` chain require no restoration.
