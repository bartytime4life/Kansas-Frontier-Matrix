<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tests-evidence-readme
title: tests/evidence/README.md — Evidence-assessment test lane
type: README
version: v0.2
status: draft; repository-grounded; executable-partial; workflow-bound; non-authoritative
owner: "@bartytime4life — CONFIRMED CODEOWNERS review route; evidence, test, policy, privacy, security, and release stewardship remain NEEDS VERIFICATION"
created: 2026-08-30
updated: 2026-12-02
policy_label: repository-facing; tests; evidence-assessment; deterministic; no-network; fail-closed; non-publisher
owning_root: tests/
responsibility: executable conformance checks for selected evidence assessment schemas, fixtures, validators, compatibility behavior, and safety boundaries
truth_posture: CONFIRMED source and fixture evidence support only the named assertions at the checked revision; test success is not evidence closure, policy approval, review completion, release, deployment, or publication authority
evidence_snapshot: bartytime4life/Kansas-Frontier-Matrix main@9ee918a00e884a066ca1e7f81d24c24171a3114a
notes:
  - "This file is an authored lane README. It is not generated or mirrored."
  - "The inventory and workflow map describe source at the pinned commit, not a recorded test run or a durable coverage promise. Use pytest collection for the checked revision's cases."
  - "Eight modules are named by focused workflow commands; full-python-suite.yml also collects tests/, including all nine modules in this lane."
  - "No dedicated Make target for tests/evidence is present. Required-check settings and independent acceptance are not established by workflow source."
  - "This refresh supersedes this README's August 30 inventory and workflow snapshot; historical test totals remain in Git history."
[/KFM_META_BLOCK_V2] -->

# `tests/evidence/` — Evidence-assessment test lane

> Executable, fixture-backed checks for selected evidence assessment contracts
> and validators. This lane tests bounded behavior; it does not establish that
> evidence is adequate, a claim is true, policy permits use, or publication is
> authorized.

<a id="top"></a>

## Purpose and audience

This directory helps maintainers and reviewers locate the direct tests for nine
evidence-assessment families. The tests exercise declared schema shape,
positive and negative fixture polarity, deterministic identity, finite
outcomes, compatibility, correction posture, unsafe-input rejection, and
selected no-network boundaries.

The lane is subordinate to the responsibility roots that own meaning and
behavior:

| Concern | Authority home | Role of this lane |
|---|---|---|
| Evidence semantics | [`contracts/evidence/`](../../contracts/evidence/README.md) | Exercise named rules; do not redefine them. |
| Machine shape | [`schemas/contracts/v1/evidence/`](../../schemas/contracts/v1/evidence/README.md) | Check selected schemas and fixture polarity. |
| Reusable fixtures | [`fixtures/contracts/v1/evidence/`](../../fixtures/contracts/v1/evidence/README.md) | Consume deterministic examples; do not become fixture authority. |
| Validator implementation | [`tools/validators/evidence/`](../../tools/validators/evidence/README.md) | Exercise entrypoints, results, diagnostics, and side-effect boundaries. |
| Policy, proof, and release | `policy/`, `data/proofs/`, `data/receipts/`, and `release/` | Remain outside test authority. |

Placement under `tests/` follows the accepted
[Directory Rules decision](../../docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md)
and the [test-root contract](../README.md). Adding this README creates no new
authority home or executable behavior.

## Confirmed inventory

The inventory below is pinned to
[`main@9ee918a00e88`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/commit/9ee918a00e884a066ca1e7f81d24c24171a3114a).
Parametrization and subtests make a count of source-defined `test_*` functions
different from the number of executed cases. Use the collection command below
for the revision you are reviewing; retain the execution summary separately.

| Module | Direct subject and bounded assertion |
|---|---|
| [`test_distribution_coverage_assessment.py`](test_distribution_coverage_assessment.py) | [Distribution-coverage validator](../../tools/validators/evidence/validate_distribution_coverage_assessment.py): finite-state matrix, no inferred absence, deterministic identity, no-network execution, CLI replay, and unsafe JSON denial. |
| [`test_evidence_temporal_posture_assessment.py`](test_evidence_temporal_posture_assessment.py) | [Canonical temporal-posture validator](../../tools/validators/evidence/validate_evidence_temporal_posture_assessment.py): schema separation, fixture polarity, legacy byte/diagnostic compatibility, chronology, source-role distinction, and reference-family checks. |
| [`test_geometry_quality_scope_assessment.py`](test_geometry_quality_scope_assessment.py) | [Geometry-quality validator](../../tools/validators/evidence/validate_geometry_quality_scope_assessment.py): result polarity, identity binding, precision/accuracy separation, attachment modes, abstention, derived-quality limits, no-coordinate and no-network boundaries, safe inputs, CLI behavior, and diagnostic non-disclosure. |
| [`test_non_detection_support_assessment.py`](test_non_detection_support_assessment.py) | [Non-detection validator](../../tools/validators/evidence/validate_non_detection_support_assessment.py): scoped non-detection, abstention, privacy-transform hold, exact sampling chronology, identity integrity, safe inputs, and absence of network-client imports. |
| [`test_observation_fitness_assessment.py`](test_observation_fitness_assessment.py) | [Observation-fitness validator](../../tools/validators/evidence/validate_observation_fitness_assessment.py): retain-and-exclude behavior, qualified single-observation handling, exact evaluation/expiry chronology, contradiction denial, append-only correction lineage, identity integrity, safe inputs, and absence of network-client imports. |
| [`test_reality_boundary_note.py`](test_reality_boundary_note.py) | [Reality-boundary validator](../../tools/validators/evidence/validate_reality_boundary_note.py): synthetic material remains illustrative and cannot claim direct-evidence status. |
| [`test_representation_fitness_assessment.py`](test_representation_fitness_assessment.py) | [Representation-fitness validator](../../tools/validators/evidence/validate_representation_fitness_assessment.py): schema validity, fixture polarity, exact expiry chronology, false-precision denial, and obligations for conditional results. |
| [`test_temporal_authority_envelope.py`](test_temporal_authority_envelope.py) | [Legacy evidence temporal wrapper](../../tools/validators/evidence/validate_temporal_authority_envelope.py): valid/invalid temporal behavior and explicit compatibility with the canonical EvidenceTemporalPostureAssessment family. |
| [`test_temporal_support_assessment.py`](test_temporal_support_assessment.py) | [Temporal-support validator](../../tools/validators/evidence/validate_temporal_support_assessment.py): schema validity, fixture polarity, stale/support mismatch denial, and correction-reference requirements. |

The matching schema and fixture families live under
[`schemas/contracts/v1/evidence/`](../../schemas/contracts/v1/evidence/README.md)
and [`fixtures/contracts/v1/evidence/`](../../fixtures/contracts/v1/evidence/README.md).
The table is a direct-lane inventory, not a claim of complete evidence-contract
coverage.

## Running the lane

Run from the repository root with the validation dependencies installed in a
virtual environment. This local example uses Python 3.12 and the locked
[`project-test` installer](../../tools/ci/install_python_ci.py). Focused
workflows use Python 3.11 or 3.12 as listed below; match the workflow's
interpreter when reproducing a hosted result.

```bash
python3.12 -m venv .venv
. .venv/bin/activate
python tools/ci/install_python_ci.py project-test
```

Dependency installation may use the network. The test command below uses the
repository's no-network convention; that environment flag alone is not an
operating-system network sandbox.

Run the entire evidence lane:

```bash
KFM_NO_NETWORK=1 \
PYTHONDONTWRITEBYTECODE=1 \
PYTHONHASHSEED=0 \
PYTHONUNBUFFERED=1 \
TZ=UTC \
python -m pytest -q -p no:cacheprovider tests/evidence
```

Keep the same environment assignments when narrowing or inspecting the run:

| Need | Change to the command above |
|---|---|
| Inspect collected cases without executing them | Add `--collect-only`; collection imports test modules. |
| Check one family | Replace `tests/evidence` with a module path from the inventory. |
| Diagnose a failing case | Add `-vv -x` and, if needed, select its reported pytest node ID. |
| Reproduce a hosted result | Use that run's checked-out revision, interpreter, dependency profile, environment and exact command; record skips and exit status. |

There is no dedicated Make target for this directory. `make test` runs
`tests/schemas` and `tests/contracts`; `make validate` adds the configured
validator aggregate. Neither substitutes for the evidence-lane command.

The temporal-posture workflow uses this narrower `unittest` command. It names
two evidence modules and the adjacent governance split-assessment module:

```bash
KFM_NO_NETWORK=1 \
KFM_VALIDATION_NOW=2026-08-17T00:00:00Z \
PYTHONDONTWRITEBYTECODE=1 \
PYTHONHASHSEED=0 \
PYTHONUNBUFFERED=1 \
TZ=UTC \
python -m unittest \
  tests.evidence.test_evidence_temporal_posture_assessment \
  tests.evidence.test_temporal_authority_envelope \
  tests.validators.governance.test_assess_temporal_authority_envelope_conflict \
  --verbose
```

This command exercises temporal compatibility; it does not run the whole lane.

## Workflow boundary

This map records executable commands in workflow source at the pinned revision.
It establishes orchestration, not whether a particular run passed or whether a
check is required by current repository settings.

| Evidence module | Focused workflow that explicitly runs it | Python |
|---|---|---|
| Distribution coverage | [`distribution-coverage-assessment.yml`](../../.github/workflows/distribution-coverage-assessment.yml) | 3.11 |
| Canonical temporal posture and legacy temporal wrapper | [`evidence-temporal-posture-assessment.yml`](../../.github/workflows/evidence-temporal-posture-assessment.yml) | 3.12 |
| Geometry quality | [`geometry-quality-scope-assessment.yml`](../../.github/workflows/geometry-quality-scope-assessment.yml) | 3.11 |
| Non-detection support | [`non-detection-support-assessment.yml`](../../.github/workflows/non-detection-support-assessment.yml) | 3.11 |
| Observation fitness | [`observation-fitness-assessment.yml`](../../.github/workflows/observation-fitness-assessment.yml) | 3.11 |
| Representation fitness | [`representation-fitness-profile.yml`](../../.github/workflows/representation-fitness-profile.yml) | 3.11 |
| Temporal support | [`temporal-support-assessment.yml`](../../.github/workflows/temporal-support-assessment.yml) | 3.11 |
| Reality-boundary note | No focused workflow command naming this module was found; it is collected by the full Python suite below. | 3.12 / 3.15 |

Some modules also run in adjacent workflows; this table gives a primary route,
not an exclusive mapping. For example, the geometry-quality workflow also runs
representation-fitness tests.

```mermaid
flowchart TD
    F[Focused workflow] --> S[Selected named modules]
    P[Full Python suite workflow] --> T[pytest tests]
    T --> L[Entire evidence lane, including reality-boundary]
    S --> R[Record revision, results, skips and exit status]
    L --> R
    R --> B[Bounded test evidence for review]
```

[`full-python-suite.yml`](../../.github/workflows/full-python-suite.yml) runs
`python -m pytest -q -p no:cacheprovider -rs tests`, which includes this
directory under the root [pytest configuration](../../pyproject.toml). It has
an unfiltered `pull_request` trigger, a push trigger for `main`, and manual
dispatch. Its Python 3.12 and 3.15 jobs use different supported dependency
profiles; interpreter-specific skips must remain visible. See the workflow for
its additional suites outside `tests/` and their explicit exception.

A README-only pull request is therefore in the full-suite trigger scope. It
does not match the temporal-posture workflow's focused path filter. Actual
execution and conclusions still require the native run record; workflow source
does not establish enabled state, required-check settings or acceptance.

| Evidence level | What must be recorded |
|---|---|
| Workflow wiring | Versioned command, trigger, dependency profile and selected modules |
| Executed checks | Run/job, checked-out commit or merge tree, command, result, skips and exit status |
| Real-source evidence | Authentic source/capture, scope, lineage, rights and evidence bindings |
| Independent review | Reviewer, reviewed candidate, findings and disposition |
| Operational acceptance | Intended consumer, deployed identity, observed behavior, recovery and accountable acceptance |

Passing tests support their named assertions. The later rows require their own
evidence; neither a green workflow nor a merge completes them.

## Interpreting failures

| Failure area | Investigate first | Do not infer |
|---|---|---|
| Schema or fixture polarity | Matching schema, contract, fixture family, validator, and expected finding codes | That the schema or contract should be weakened to make a fixture pass |
| Identity or tamper checks | Canonical serialization, `spec_hash`, `assessment_id`, and correction lineage | That a changed identity is harmless |
| Finite outcome mismatch | Validator derivation, fixture expectation, and obligation/reason codes | That `PASS`, `HOLD`, `ABSTAIN`, `DENY`, and `ERROR` are interchangeable |
| Network, symlink, duplicate-key, or non-finite input checks | Input loader, import boundary, diagnostics, and fail-closed handling | That a harness error is an expected denial |
| Temporal compatibility | Canonical and legacy validator bytes, fixture parity, schema identity, and downstream references | That the legacy surface may be removed or renamed |
| Reality or representation boundary | Synthetic/direct-evidence role, precision claims, qualifications, and obligations | That plausible output is direct evidence or sovereign truth |

A test failure is a review signal for the checked revision. A test success does
not admit a source, resolve an EvidenceRef, create an EvidenceBundle, approve
rights or sensitivity handling, authorize policy, complete review, move data
through the lifecycle, or authorize release, deployment, promotion, or
publication.

## Fixture and safety requirements

- Keep fixtures synthetic or otherwise explicitly approved for public
  repository use.
- Do not add personal, restricted, culturally sensitive, precise protected
  location, credential, secret, or externally retrieved payload data.
- Preserve deterministic time, hashing, ordering, locale, and network
  assumptions where the subject depends on them.
- Keep positive, negative, abstention, hold, denial, error, correction, stale,
  and compatibility outcomes explicit.
- Diagnostics must identify a safe path and finding code without echoing
  protected values.
- A map, dashboard, generated answer, model output, or test result never
  becomes evidence authority.

## Maintenance checklist

When this directory changes:

1. Update the module inventory and pinned source revision when the lane changes;
   record collected/executed case counts with the run instead of hard-coding
   them as a coverage promise.
2. Link each new module to its actual validator, schema, fixture, contract, or
   compatibility dependency; label missing bindings `UNKNOWN`.
3. Add negative and failure-path cases for consequential behavior, not only
   happy-path shape checks.
4. Keep reusable fixture data under the accepted fixture root.
5. Verify network, unsafe-input, sensitivity, deterministic-identity, and
   diagnostic boundaries where relevant.
6. Update workflow commands and path filters in the same reviewed change when
   hosted collection is intentionally expanded.
7. Reconcile canonical and compatibility consumers before changing a legacy
   temporal identifier or entrypoint.
8. Record what was actually run; do not convert command presence or a green
   workflow into broader maturity.

## Open verification

| Question | Status |
|---|---|
| Who provides accountable evidence, QA, policy, privacy, security, and release review beyond the confirmed CODEOWNERS route? | `NEEDS VERIFICATION` |
| Does a particular candidate's full-suite run execute and pass the lane? | Inspect that candidate's run and job logs; source wiring is confirmed above. |
| Should this README also trigger a focused workflow? | `OPEN`; the full-suite pull-request trigger already covers README changes. |
| Is this lane a required check under current repository rules? | `UNKNOWN` |
| What complete evidence-contract and validator coverage remains outside this directory? | `UNKNOWN` |
| What operational correction, rollback, and public-surface tests are required before release use? | `NEEDS VERIFICATION` |

## Rollback

This README changes documentation only. Before merge, close the draft pull
request to abandon it. After merge, revert the documentation commit. Neither
action changes validators, fixtures, evidence, policy, lifecycle state,
runtime behavior, release state, deployment, or publication.

[Back to top](#top)
