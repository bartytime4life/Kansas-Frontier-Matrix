<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/runbook/county-comparison-rehearsal
title: Synthetic county-year comparison rehearsal
type: runbook
version: v1.0
status: implementation-candidate; synthetic-only; HOLD
owners: ["@bartytime4life"]
created: 2026-12-26
updated: 2026-12-26
policy_label: public; synthetic-only
owning_root: docs/
responsibility: Explain an isolated synthetic comparison rehearsal and its limits without creating policy, evidence, release or publication authority.
truth_posture: CONFIRMED bounded local behavior / PROPOSED real-data adapter / NEEDS VERIFICATION independent review and hosted execution
[/KFM_META_BLOCK_V2] -->

# Synthetic county-year comparison rehearsal

This is a small offline design rehearsal, **not a production comparison gate**.
Run it from the repository root with Python 3.11 or later:

```bash
python3 tools/local_data/county_comparison_rehearsal.py --demo
python3 -m unittest discover -s tests/local_data -p test_county_comparison_rehearsal.py -v
```

The command prints seven built-in synthetic cases. Exit zero means the demo
executed, even when its cases are conflicting or insufficient. It reads no data
files, accepts no external input, downloads nothing, starts no model or service,
writes no output file, and cannot alter lifecycle state. Redirected stdout, if
the operator chooses to save it, is an explanatory report, not a signed receipt.
No installation, schedule, workstation change or SSD storage is required.

## What is checked

The internal function compares literal declarations for county identity,
boundary version, metric definition/version, reference period, statistic,
unit, uncertainty kind and year. Reference periods are checked separately from
year so an annual estimate and a five-year estimate cannot be treated as the
same window merely because they share an end year. Decimal values are compared
exactly; no unit conversion, rounding tolerance, crosswalk or interpolation is
invented. The demo's year range 1800–2200 is an input sanity bound, not a KFM
historical-coverage policy.

| Relationship | Meaning within this rehearsal only |
|---|---|
| `CONSISTENT` | Declared context, value and uncertainty match; no truth or independence established |
| `CONFLICTING` | Comparable declared context but different values or uncertainty; neither wins |
| `INAPPLICABLE` | At least one comparison axis differs; keep records separate |
| `INSUFFICIENT` | Missing, suppressed, malformed, dependent or unresolved declarations |
| `REVOKED_EVIDENCE` | A valid synthetic record declares revoked evidence; do not reuse it |

Every result retains `hold: true`, `execution_mode: FIXTURE_ONLY` and false
evidence-resolution, policy-evaluation, claim-resolution and publication flags.
Reason codes are fixed and do not echo supplied text or values. A retained or
current declaration is not evidence authentication or a freshness check.

`EXACT` and `MOE_95` are the only two supported uncertainty demonstrations.
Different margins remain visible as a conflict; that is **not** a statistical
significance test or proof that the estimates are scientifically incompatible.
A missing or suppressed value is never zero. A shared origin remains
non-independent even across editions; different origin labels do not prove
independence, and this tool cannot discover copied or paraphrased sources.

## Existing authority remains separate

The existing [SourceConflictInfluenceAssessment contract](../../contracts/evidence/source_conflict_influence_assessment.md)
and its [validator](../../tools/validators/evidence/validate_source_conflict_influence_assessment.py)
check a proposed fixture-only declaration profile. This rehearsal neither
changes that contract nor emits an instance of it. Its dataclasses and output
are private implementation details, not a new canonical schema or runtime API.
No production consumer is added. Policy, source-role, rights, review, release,
correction and withdrawal decisions retain their existing owning surfaces.

`LOCAL_REVIEW_DECLARED`, `SYNTHETIC` and other internal markers are synthetic
test declarations, not new KFM permission or lifecycle vocabulary. Default
UNKNOWN declarations hold. No declaration grants permission to process private
data or publish a claim; all non-synthetic rows remain held by this rehearsal.

## Reading provenance and adaptation

Design input: Can Liu, Tengteng Zhu, Xinyu Jiang, Xiaolin Wen and Yong Wang,
*DataRecycle: Trustworthy Distillation of Structured Data from Scattered Web
Evidence*, IEEE TVCG online publication November 25, 2026,
[DOI](https://doi.org/10.1109/TVCG.2026.3757169),
[open manuscript v1](https://arxiv.org/html/2611.29206v1).

**Source claims:** §§IV and VII describe context-bearing numerical facts,
retained contradictions, heuristic source weights, incomplete retrieval and
dependent-source limitations. The manuscript does not establish a KFM gate.

**KFM adaptation/inference:** Require explicit comparison context and preserve
unresolved states before attempting any real county-year join. This rehearsal
does not copy DataRecycle's source scoring, cloud/search services or visual
probability encodings. It does not treat agreement as a probability of truth.

## Later real-data work: deliberately not implemented

Before an adapter or UI is proposed, select one already-approved county-year
dataset and reuse the existing registry, source descriptor and release contracts.
Resolve evidence to a retained edition/digest and table/page/row locator; bind
geography, metric, period and uncertainty to their actual versioned authorities.
Do not infer those facts from matching labels or a checksum alone.

Keep private candidate records and restricted excerpts local on DATA14TB under
existing access controls. Check permissions for storage, processing and reuse,
not just download availability; enforce retention and withdrawal obligations.
Do not send private text or metadata to external models. Public output requires
separate approved release/policy/evidence closure and source citations with
scope and uncertainty. If evidence cannot support a comparison, abstain from
the definitive comparison rather than average contradictions or fill gaps.

Source correction, expiry or withdrawal must invalidate dependent review
results and trigger re-review; a cache or prior receipt cannot revive permission.
Those effects need independent tests in the eventual adapter and are **not
proved here**. Full-suite, native-host and hosted exact-head acceptance remain
separate from this isolated rehearsal.

## Placement, review and rollback

Accepted [ADR-0029](../adr/ADR-0029-adopt-directory-governance-standard-v2.md)
and [Directory Rules](../doctrine/directory-rules.md) place the operator in
`tools/local_data/`, its tests in `tests/local_data/`, human procedure here and
AI authorship receipt in `data/receipts/generated/`. No root or authority is added.
The local-data README links this focused procedure; the general runbook index
is not rewritten or presented as a fresh repository-wide inventory.

Human review is pending. Before merge, close the draft if the approach is not
wanted; after an authorized merge, revert this additive packet as a unit.
No data migration, source rollback, public correction or deployment is involved.
