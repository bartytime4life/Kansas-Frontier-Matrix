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

Compared record clocks, configured evaluation strings and explicit evaluation strings
require RFC 3339 spelling, including an offset; lowercase `t`/`z` are accepted.
Runtime checks retain this boundary when optional schema format support is
absent. Python-only forms such as comma fractions, compact offsets and offset
seconds are rejected. CLI findings retain exit 1, bad clock configuration exit
2, and successful validation exit 0. Canonical/legacy diagnostics remain equal.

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
