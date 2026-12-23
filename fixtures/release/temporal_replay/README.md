<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/fixtures-release-temporal-replay
title: Synthetic temporal replay and recovery fixture
type: fixture-family-readme
version: v0.3.0
status: proposed; synthetic-only; no-network; non-authoritative
owner: "@bartytime4life via CODEOWNERS; temporal and compatibility acceptance pending"
created: 2026-11-17
updated: 2026-12-01
policy_label: public; synthetic-fixture; no-release-authority
owning_root: fixtures/
responsibility: Bind one synthetic legacy/evidence compatibility replay to distinct common chronology, a successor receipt and isolated recovery branches.
truth_posture: CONFIRMED bounded executable fixture proof; UNKNOWN external consumers and operational migration acceptance.
related:
  - ../README.md
  - ../../../contracts/evidence/evidence_temporal_posture_assessment.md
  - ../../../contracts/evidence/temporal_authority_envelope.md
  - ../../../contracts/common/temporal_authority_envelope.md
  - ../../../tools/release/temporal_replay.py
  - ../../../tests/release/test_temporal_replay.py
[/KFM_META_BLOCK_V2] -->

# Synthetic temporal replay and recovery

This is the first bounded replay fixture for
[#3394](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3394).
It exercises the existing legacy evidence compatibility alias and
`EvidenceTemporalPostureAssessment` against versioned synthetic records, while
the common envelope retains its separate meaning and chronology. It performs
no common/evidence translation and does not migrate a persisted store.

| Input | Responsibility |
|---|---|
| `case.json` | Explicit synthetic marker, fixed evaluation instant and fixture release identities |
| `legacy.json` | Original evidence identifier and exact bytes, including fractional seconds, an explicit UTC offset and an unknown correction time |
| `successor.json` | Corrected evidence assessment with a distinct revision, predecessor reference and all seven evidence clock fields populated distinctly |
| `common-v1.json`, `common-v2.json` | Separate common envelopes, preserving their object/revision identities and source correction before capture |
| `successor-receipt.json` | Synthetic digest binding of both evidence records, common context, schema IDs and the explicit dual-read-only boundary |
| `withdrawn.json` | Later evidence posture whose withdrawal reference and correction instant bind the synthetic withdrawal record |

The evidence clock fields are observation, validity start/end, source update,
retrieval, release and correction. Original spellings and missing values remain
byte-identical on legacy replay. Common source correction precedes capture;
the evidence correction follows release. Cross-family false acceptance is
rejected by the existing validators. This fixture does not resolve ADR-0014 or
declare a universal temporal vocabulary.

## Exact replay cutoff

The five recorded-event clocks are compared with `case.json`'s `evaluated_at`
before any recovery workspace is created. Comparisons retain every fractional
digit and normalize explicit offsets for ordering. Input strings and record
bytes are preserved, including trailing zeros and unknown correction times.

| Relationship to the evaluation instant | Replay result |
|---|---|
| Observation, source update, retrieval, release or correction occurs later | `FAIL / REPLAY_EVENT_AFTER_AS_OF`; recovery does not start |
| An event is exactly equal, including equivalent offsets or trailing zeros | The cutoff passes; all remaining fixture, receipt and recovery checks still apply |
| An event occurs earlier | The cutoff passes; the original bytes remain bound to the report |
| A nullable event clock is unknown | It remains unknown; no timestamp is inferred |
| Validity start/end | Retain their separate validity-window meaning and existing family checks |

For example, a withdrawal correction at `00:15:00.0000002Z` is after an
evaluation at `00:15:00.0000001Z` on the same day. It must fail even though
Python's `datetime` rounds both down to the same microsecond. A correction at
`18:15:00.0000001000-06:00` on the previous day is exactly equal to that
evaluation and passes the cutoff.

The evaluation clock uses an explicit RFC 3339 date, time and UTC offset:
`YYYY-MM-DDThh:mm:ss[.fraction]Z` or an offset of `+hh:mm` / `-hh:mm`.
Lowercase `t` / `z` are accepted. Unparseable dates, absent offsets and
Python-only variants such as comma fractions or offset seconds return
`FAIL / EXPLICIT_TIME_REQUIRED` before recovery. The cutoff belongs to this
rehearsal; evidence and common families retain their separate meanings.

## Freshness during recovery

The original `evaluated_at` string reaches both evidence validators during
fixture validation and restored-legacy readback. It is never rounded through a
datetime adapter. The canonical evidence validator and its legacy alias compare
all chronology edges and CURRENT freshness deadlines at full precision.

| CURRENT record deadline | Recovery behavior |
|---|---|
| Before evaluation, even after the sixth fractional digit | `FAIL / EVIDENCE_REPLAY_INVALID` before recovery starts |
| Equal to or after evaluation | Freshness passes; all remaining fixture, receipt and recovery checks apply |
| Unknown | Remains unknown; no freshness deadline is inferred |

For example, records expiring at `00:20:00.0000001Z` cannot be recovered as
CURRENT at `00:20:00.0000002Z` on the same day. Original record bytes and their
successor-receipt bindings remain intact. See the
[evidence comparison rules](../../../contracts/evidence/evidence_temporal_posture_assessment.md#compatibility-boundary)
for explicit string/datetime evaluation and legacy diagnostic compatibility.

## Run and inspect

Run with the repository's hash-locked `project-test` dependencies:

```bash
PYTHONPATH="$PWD/tools/ci/kfm_no_network:$PWD" KFM_NO_NETWORK=1 \
  python tools/release/temporal_replay.py --fixtures
python -m pytest -q tests/release/test_temporal_replay.py
```

The command has no production-root or apply argument. It validates the complete
fixture before creating disposable workspaces. Withdrawal and rollback run on
**separate copies of the same successor state** through the existing synthetic
`rollback_apply.py` helper. Plan mode writes nothing; applied branches read back
the alias, complete correction and all nine invalidations. Every manifest and
record in both release histories must retain its original bytes. Rollback
reopens the original evidence bytes through both supported evidence validators;
withdrawal leaves no current release selected.

`PASS` means these fixture assertions passed. The report binds input and schema
hashes plus six declared first-party consumers. It is not a complete repository
consumer census. Databases, object storage, deployed clients, downstream
repositories and generated CI artifacts retain `NOT_INSPECTED`, unknown counts
and unknown digests. **Legacy removal remains `HOLD_EXTERNAL_INVENTORY_REQUIRED`.**
Real source authentication, persisted-record migration, public API/UI/AI parity,
operator recovery and accountable acceptance remain separate work.

The existing `rollback-drill` workflow runs the new `synthetic-temporal-replay`
job under the Python-process no-network guard. Passing checks create no source,
policy, review, release, publication or legacy-removal authority. No historical
fixture, schema, validator, identifier prefix or generated receipt is replaced.
