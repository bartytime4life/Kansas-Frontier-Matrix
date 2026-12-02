<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/contracts-domains-hydrology-western-kansas-observation-assessment
title: Western Kansas Observation Assessment
type: contract
version: v0.1.0
status: PROPOSED_INACTIVE
owner: TODO-hydrology-owner-and-independent-reviewer
created: 2026-08-15
updated: 2026-12-02
policy_label: synthetic-only; no-network; proposed-inactive; non-authoritative
owning_root: contracts/
responsibility: Explain the existing inactive synthetic observation assessment, source support, clock and claim rules, finite outcomes, and input recovery without granting source or release authority.
truth_posture: CONFIRMED bounded implementation and synthetic checks; PROPOSED_INACTIVE profile; authenticated consumers and independent acceptance remain unverified.
related:
  - ../../../schemas/contracts/v1/domains/hydrology/western_kansas_observation_assessment.schema.json
  - ../../../tools/validators/evidence/validate_western_kansas_observation_assessment.py
  - ../../../tests/validators/test_western_kansas_observation_assessment.py
notes:
  - "v0.1.0 is the first document metadata edition; the machine profile and schema version remain unchanged."
[/KFM_META_BLOCK_V2] -->

# Western Kansas Observation Assessment

Status: `PROPOSED_INACTIVE`

Profile: `kfm.western-kansas-observation-assessment.v1`

This profile is a synthetic, no-network claim-assessment layer over KFM's
existing Hydrology `domain_observation` contract. It does not replace that
contract, create a second observation authority, admit a source, or publish a
drought product.

## Purpose

The profile evaluates whether a bounded western-Kansas observation/join/claim
packet preserves:

- source-family authority;
- observation, validity, publication, retrieval, and revision time;
- source spatial support, CRS, method, unit, and resolution;
- tuple-level evidence references and payload digests;
- correction and supersession lineage;
- material-change declarations; and
- finite `OBSERVED`, `DERIVED`, `CONFLICT`, `STALE`, or `ABSTAIN` states.

Malformed, contradictory, support-erasing, governance-changing, or
declared-outcome-mismatched packets return `ERROR`.

## Source families

The profile keeps these source roles separate:

| Source family | Direct claim scope |
| --- | --- |
| `USDM` | Drought classification at the source polygon/version |
| `USGS_STREAMFLOW` | Streamflow condition at the station and observation time |
| `KGS_GROUNDWATER` | Groundwater condition at the admitted well/aquifer support |
| `PRECIP_EDDI` | Precipitation or evaporative-demand condition at the source grid/support |
| `SOIL_MOISTURE` | Soil-moisture condition at the source grid/support |
| `AGRICULTURE_CONTEXT` | Crop/rangeland context only |
| `WATER_MANAGEMENT_BOUNDARY` | Join/reference boundary context only |

No family inherits another family's authority, cadence, method, support, or
uncertainty.

## Finite outcomes

- `OBSERVED` — one directly supporting source family backs an unresampled claim
  at its recorded support and time.
- `DERIVED` — an explicit transformation resamples an observation candidate or
  combines multiple source candidates while preserving source support and tuple
  evidence. This classification does not establish source admission.
- `CONFLICT` — relevant sources disagree and the packet does not force a winner.
- `STALE` — one or more relied-on observations exceed the declared freshness
  envelope, even when publication or retrieval is recent.
- `ABSTAIN` — evidence is missing, superseded, spatially overgeneralized, or
  cannot support the requested claim.
- `ERROR` — the packet is malformed, temporally contradictory, loses source
  support, misdeclares material change, claims governance effects, or disagrees
  with the computed outcome.

## Temporal rules

Every source object carries distinct fields for:

- `observation_start` and `observation_end`;
- optional `valid_start` and `valid_end`;
- `publication_time`;
- `retrieval_time`;
- `revision_status`; and
- correction or supersession links where applicable.

The validator requires:

`observation_start <= observation_end <= publication_time <= retrieval_time <= analysis_time`.

A recent publication cannot make an older observation fresh. Freshness is
computed from `observation_end`, `analysis_time`, and `max_age_days`.

The validator parses every declared instant defensively. A malformed or
timezone-less value remains inside the finite result boundary as `ERROR` with
`TEMPORAL_ORDER_INVALID`; parser exceptions are not exposed as execution
failures.

### Exact fractions at ordering and freshness boundaries

Every fractional-second digit participates in comparison, including digits
beyond Python's six-digit microsecond precision. The validator compares whole
UTC seconds and the exact decimal fraction separately; it does not round the
fraction or convert elapsed time to a floating-point number. Equivalent offsets
and trailing fractional zeros represent the same instant. The input strings are
preserved, including lowercase `t`/`z` permitted by RFC 3339.

| Declared clocks | Result |
| --- | --- |
| Retrieval at `.0000002Z`, analysis at `.0000001Z` within the same second | `ERROR / TEMPORAL_ORDER_INVALID`; the seventh digit cannot disappear. |
| Validity start at `.0000002Z`, validity end at `.0000001Z` within the same second | `ERROR / TEMPORAL_ORDER_INVALID`. |
| Exactly one day after observation end, with `max_age_days: 1` | Still within the freshness envelope. |
| One day plus `0.0000001` seconds after observation end, with `max_age_days: 1` | `STALE / OBSERVATION_STALE`; declaring `OBSERVED` instead returns `ERROR / DECLARED_OUTCOME_MISMATCH`. |
| `00:00:00.5Z` and `05:45:00.500000000+05:45` on the same date | Equal instants, with both source spellings retained. |

The parser requires the schema's date-time form with seconds and an offset.
Compact dates, ISO week dates, space separators, comma fractions and offsets
containing seconds are not RFC 3339 date-times and return the existing finite
temporal error. Invalid dates, timezone-less values and UTC normalization outside
the supported calendar range also remain errors. Leap-second values remain
unsupported; this change does not introduce a leap-second time scale.

Both null validity endpoints remain unknown; one missing endpoint remains an
error. Exact ordering does not establish cross-source temporal compatibility,
resolve unknown validity, authenticate clocks or change source cadence. The
inactive profile and its original fixture declarations retain those boundaries.

## Spatial and join rules

Every source records support kind, support identifier, CRS, method, unit, and
resolution where meaningful. A claim records its requested support separately.

The profile denies:

- county-wide uniformity inferred only from polygon/county intersection;
- loss of source support or resolution, whether or not resampling is declared;
- management boundaries treated as condition or cause;
- direct claims from a source family outside its admitted role; and
- cross-source derivation without a transformation reference and complete
  tuple-level evidence.

### Minimum join integrity

`source_support_preserved: false` is an error for every claim. Setting
`resampled: false` cannot bypass that requirement. A `CROSS_SOURCE_STRESS`
candidate also needs at least two distinct declared source-version identities:
`(source_family, source_id, source_version_ref)`. Repeating a record or giving
the same source version another citation, payload digest or method description
does not supply another input. This checks declared identities; it does not
authenticate them or prove that distinct versions are independent observations.

| Candidate input | Result or required behavior |
| --- | --- |
| Direct streamflow claim with one supporting source | Remains eligible for `OBSERVED`. |
| Drought polygon plus streamflow station, each retaining its support and evidence | Eligible for bounded `DERIVED` context after the existing checks. |
| One source version, including repeated copies, declared as cross-source context | `ERROR` / `CROSS_SOURCE_INPUTS_REQUIRED`. |
| Source support explicitly lost, with either value of `resampled` | `ERROR` / `SOURCE_SUPPORT_ERASURE_DENIED`. |
| An invalid join also marked missing, superseded, stale or conflicting | The integrity error takes precedence; applicable missing, superseded and stale reasons remain visible. |

### Resampling and transformation references

A resampled claim is derived context even when its requested support identifier
is unchanged. It cannot be relabelled as a direct `OBSERVED` value by changing
the claimed support from a station to a grid, or by declaring `OBSERVED` in the
packet. A declaration that disagrees with the computed result returns `ERROR`
with `DECLARED_OUTCOME_MISMATCH`.

Both resampling and `CROSS_SOURCE_STRESS` require a nonblank
`transformation_ref`. Null, empty and whitespace-only references return `ERROR`
with `DERIVATION_REFERENCE_REQUIRED`. A direct, unresampled observation may
retain a null transformation reference. Missing, superseded, stale, conflicting
or otherwise invalid source evidence retains its existing disposition before
any successful derived classification.

When the other semantic checks permit a result:

```mermaid
flowchart LR
    A{"Resampled or cross-source?"} -->|Yes| B{"Nonblank transformation reference?"}
    B -->|Yes| C["DERIVED candidate context"]
    B -->|No| D["ERROR: derivation reference required"]
    A -->|No| E["OBSERVED at original support"]
```

The validator classifies the declaration; it does not execute resampling,
resolve the transformation reference, authenticate it, verify spatial overlap,
or quantify interpolation uncertainty. The source records, support, clocks,
payload digests and tuple evidence remain unchanged. This tightens the inactive
profile's result semantics without changing its JSON shape or authority flags.

The [join-integrity tests](../../../tests/validators/test_western_kansas_join_integrity.py)
select the existing synthetic USDM/streamflow pair with matching observation
windows. They verify deterministic assessment, distinct polygon/station support,
tuple evidence, unchanged input bytes and the real CLI failure exit. The
assessment has no spatial engine or rights, sensitivity or uncertainty fields:
these tests do not establish actual overlap, public-safe precision, quantitative
uncertainty or permission to combine real data. Those remain acceptance work in
[#3391](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3391).

## Prohibited inference shortcuts

The exact synthetic matrix proves fail-closed handling for:

- USDM to groundwater condition;
- streamflow to groundwater condition;
- soil moisture or contextual evidence to agricultural loss;
- management boundary to condition;
- county intersection to county-wide uniformity;
- recent publication with stale observation time;
- resampling that erases support;
- missing observation as normal or zero;
- superseded source as current truth; and
- material-change declarations that do not match claim digests.

## Corrections and material change

`CORRECTED` observations require both a correction reference and the superseded
observation reference. `SUPERSEDED` observations cannot support a current claim.

### Reference presence and exact evidence coverage

Required correction and supersession references must contain non-whitespace
text. Null, empty and whitespace-only values cannot stand in for a lineage
link. Each source's `evidence_ref` and every supplied `tuple_evidence_refs`
entry must also be nonblank; matching two blank strings does not establish
evidence coverage, and complete source coverage does not excuse extra blank
entries.

| Declaration | Assessment |
| --- | --- |
| `CORRECTED` with a blank correction or predecessor reference | `ERROR` / `CORRECTION_LINK_REQUIRED`. |
| `SUPERSEDED` with a blank predecessor reference | `ERROR` / `SUPERSESSION_LINK_REQUIRED`; `SOURCE_SUPERSEDED` remains visible. |
| Blank source evidence, blank tuple evidence, or a source reference absent from the tuple list | `ERROR` / `TUPLE_EVIDENCE_INCOMPLETE`. |
| Valid corrected source, valid superseded source, or ordinary source with optional null lineage fields | Existing disposition remains: eligible for `OBSERVED`, `ABSTAIN`, or `OBSERVED`, respectively, after the other checks. |

Presence checking does not trim, rewrite, resolve or authenticate a reference.
Evidence coverage still compares the exact opaque strings: `evidence:x` and
` evidence:x ` are different identities. This is not a canonical identifier
parser, a lineage resolver or proof of predecessor existence, direction,
acyclicity, correction authority or evidence admissibility. Source and claim
bytes stay unchanged; actual lineage and consumer replay remain acceptance work.

A packet records prior and current claim digests. The declared material-change
flag must equal whether the digests differ. This prevents a source revision from
silently rewriting a prior briefing conclusion.

## Authority boundary

All governance effects are fixed false. A green result is not a
`SourceDescriptor`, `EvidenceBundle`, `PolicyDecision`, `ValidationReport`,
promotion, release, deployment, publication, emergency alert, groundwater
declaration, agricultural-loss finding, or public-use authorization.

The profile uses only synthetic fixtures. Live observations remain gated by
source admission, rights, sensitivity, evidence, policy, correction, and release
review.

## Validation and rollback

### Unreadable inputs and batch recovery

The file CLI reports a finite error when a file cannot be read or decoded,
including invalid UTF-8, malformed JSON, and JSON decoder integer-conversion or
recursion limits. It retains the configured interpreter limits. A failed input
does not interrupt the remaining files in the existing sorted batch.

| Input or failure | Result | Recovery |
| --- | --- | --- |
| Missing or unreadable file, invalid UTF-8 or JSON | `ERROR / INPUT_UNAVAILABLE`; exit 1 for the batch | Correct the input or access problem and retry. Other files are still assessed. |
| JSON integer exceeds the interpreter's configured digit limit, or the decoder raises a recursion-limit error | The same finite input error | Reduce or correct the input; the validator does not raise the interpreter limits. |
| Case-matrix file cannot be read or decoded, including those decoder limits | `ERROR / CASES_UNAVAILABLE`; exit 1 | Restore the intended case matrix before rerunning `--cases`. |
| Decoded input has the wrong shape | Existing `SCHEMA_INVALID` or `CASES_INVALID` behavior | Correct the declared structure; a readable file is not necessarily a valid assessment. |
| Unexpected exception escaping assessment, memory exhaustion or process interruption | Remains visible to the caller | Investigate or retry after resolving the underlying failure. These are not reported as ordinary input rejection. |

File diagnostics retain the input basename and finite reason code, without exposing
the input content, full path or decoder exception. Input bytes stay unchanged,
and valid files before and after a rejected input retain their existing
assessment. A corrected, independently valid input can pass a later invocation.
This is a decoder-failure boundary, not a general input-size or execution-time
budget. It does not change schema, claim, temporal, source or authority rules.

The [input-failure regressions](../../../tests/validators/test_western_kansas_observation_assessment.py)
exercise actual numeric-limit failures through the file and case-matrix entrypoints,
batch continuation, unchanged bytes and safe diagnostics. Recursion failures are
also injected at the read boundary because decoder depth limits vary between
interpreters; that check does not claim a universal supported nesting depth.

### Existing checks and rollback

The focused workflow runs the validator's exact case matrix, focused unit tests,
schema meta-validation, and generated-receipt integrity with networking disabled.

Rollback is an ordinary revert of the additive contract, schema, fixtures,
validator, tests, workflow, and receipt. No live source, data store, release, or
public system requires cleanup.
