<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/ci-gate-coverage
title: CI coverage at a known revision
type: quality-guide
version: v0.2
status: proposed; repository-grounded; human-review-pending; documentation-only
owners: ["OWNER_TBD - CI and supply-chain acceptance steward"]
created: 2026-11-30
updated: 2026-11-30
policy_label: public-doc; quality-guidance; no-acceptance-authority
owning_root: docs/
responsibility: Explain current CI routing, exact-revision execution evidence, exclusions and remaining acceptance without changing checks or deciding conformance.
truth_posture: CONFIRMED configuration and observed execution at the pinned revision; PROPOSED guidance; absent or skipped evidence is not PASS
related:
  - ./README.md
  - ../../tools/ci/README.md
  - ../../tests/ci/README.md
  - ../../contracts/governance/ci_conformance_report.md
  - ../runbooks/mrts-06-ci-conformance-handoff.md
[/KFM_META_BLOCK_V2] -->

# CI coverage at a known revision

A green workflow answers a bounded question about one revision. Read the
commands, individual jobs and retained result together: some successful jobs
verify that an operation remains on hold. This guide maps the core CI lanes and
corrects the older synthetic-release test gap tracked in
[issue #3366](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3366).

**Source snapshot:** `main@9e5a8d1415b3620598d69e47cb39f7441262d79b`, tree
`75d418785f108808eed810b31b5266004cc182ab`, inspected November 30, 2026.
[Immutable workflow tree](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/9e5a8d1415b3620598d69e47cb39f7441262d79b/.github/workflows).
File links identify each lane; the immutable workflow tree supplies the exact
baseline bytes. The proposed image-evidence follow-up is described separately below.
Required-check settings, credentials and independent acceptance were not inspected.

## Read configuration, execution and acceptance separately

```mermaid
flowchart LR
  A[Exact commit and workflow bytes] --> B[Event and path eligibility]
  B --> C{Matching hosted run?}
  C -->|No| D[NOT_RUN in this snapshot]
  C -->|Yes| E[Inspect jobs and steps]
  E --> F[PASS / FAIL / SKIPPED / pending]
  F --> G[Read measured result and exclusions]
  G --> H[Record remaining acceptance]
  I[Contracts, policy and accountable review] --> H
```

| Observed state | What it establishes |
| --- | --- |
| `PASS` | The recorded execution succeeded for its declared scope. A successful expected-denial or HOLD check retains that negative readiness result. |
| `FAIL` | An executed check failed; retain the failure and its attribution. |
| `SKIPPED` | GitHub or the command explicitly reports an excluded operation. Record its condition; do not count it as execution. |
| `NOT_RUN` | No matching execution is present in the inspected snapshot. It does not establish that the workflow has never run. |
| Pending, cancelled, timed out, or unknown | Preserve the exact status; do not convert it to PASS or infer a reason for missing evidence. |

These are reading conventions, not a new result schema. The existing
[CIConformanceReport contract](../../contracts/governance/ci_conformance_report.md)
separates execution state from outcome and uses `CHECK_NOT_RUN` for missing
evidence. Its `BLOCKED`/`HOLD_INHERITED` boundaries remain unchanged.

## Snapshot of workflow presence

The [exact-head Actions query](https://api.github.com/repos/bartytime4life/Kansas-Frontier-Matrix/actions/runs?head_sha=9e5a8d1415b3620598d69e47cb39f7441262d79b&per_page=100)
returned **49 records** in the inspected response. Comparing their workflow
paths with all **510 committed workflow definitions** gives:

| Committed workflow definition | Count |
| --- | ---: |
| Matching successful run | 46 |
| Matching skipped run | 2 |
| No matching run in this snapshot | 462 |
| Total | 510 |

The two skipped records are APIsec's push run and the scheduled hosted capture.
One successful dynamic Dependabot update is outside the committed-workflow
census. All matching records were complete; none failed. The 462 absent records
are **not a test-coverage percentage or proof of missing tests**: path filters,
event scope and shared test commands affect which workflow records exist.

## Core gate map

`PASS` below refers to the linked execution. `NOT_RUN` refers only to the
snapshot above. The table does not assert that every test or every application
path is covered.

| Lane and source | Recorded execution | Scope and remaining boundary |
| --- | --- | --- |
| [Full Python suite](../../.github/workflows/full-python-suite.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060289), Python 3.12 and 3.15 | Runs `pytest tests` on every PR and main push, then discovers tracked extra-directory suites. Opt-in skips remain separate. Crop-CASMA uses its own dependency lane. |
| [Python dependency locks](../../.github/workflows/python-dependency-lock.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060497), five interpreter jobs and full collection | Verifies Python 3.11–3.15 and collects the complete 3.12 bundle. Full execution belongs to `full-python-suite`, not this workflow. |
| [Schema validation](../../.github/workflows/schema-validation.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060251) | Checks configured schema/fixture inventory and `make schemas`; fixture validity does not prove every semantic contract. |
| [Contracts](../../.github/workflows/contracts-validate.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060517) | Manifest-driven positive/negative fixture polarity and `make test` for schema/contract tests. |
| [Validator aggregate](../../.github/workflows/validator-suite.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060458), both jobs | Registry, structure, workflow-security, topology, receipt and configured validator checks; the invalid EvidenceBundle must fail for its expected reason. Baseline warnings are not silently resolved. |
| [Policy readiness](../../.github/workflows/policy-test.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060504), two drift guards | These jobs inspect readiness and fixture shape. They do not evaluate Rego or establish a general policy runtime; broader OPA and PolicyDecision HOLDs remain. |
| [Bounded Pass 12 Rego](../../.github/workflows/pass12-release-policy-v1.yml) | NOT_RUN as a dedicated workflow here | Path-scoped PR/dispatch lane pins OPA 1.19.0 and tests the named release-gate pair and fixture polarity. Its absence does not imply that no other test invoked OPA. |
| [Policy boundary guards](../../.github/workflows/policy-boundary-guards.yml) | NOT_RUN as a dedicated workflow here | Path-scoped `make boundary-guards-ci` and nonempty JUnit checks; structural guards are distinct from evaluator or release acceptance. |
| [Denial suites](../../.github/workflows/deny-test.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060270), four jobs | Narrow API/public-boundary, raw-path, model-runtime and aggregate denial checks. They do not establish every deployed boundary. |
| [Offline pipelines](../../.github/workflows/offline-pipeline-check.yml) | NOT_RUN as a dedicated workflow here | Path-scoped synthetic pipeline tests explicitly inject the Python startup egress guard. See the network distinction below. |
| [CodeQL](../../.github/workflows/codeql.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060459), three languages | `security-extended` for Python, JavaScript/TypeScript and Actions; successful analysis is not vulnerability absence. |
| [Dependency audits](../../.github/workflows/dependency-scan.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060519), four jobs | Python/Crop-CASMA, root pnpm and standalone Site npm scopes; advisory thresholds, exceptions and development dependencies need separate interpretation. |
| [Security aggregate](../../.github/workflows/security.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060544) | Repository/container scans and Scorecard pass; **dependency review is SKIPPED on this push**. PR execution reverses the dependency-review/Scorecard applicability. |
| APIsec (workflow removed December 22, 2026; it was never configured and skipped every run) | [SKIPPED](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060451) | PRs are excluded. Other events require `APISEC_ENABLED == 'true'`; enabled runs require project and credentials. No external API scan is established by this skipped result. |
| [Dedicated Scorecard](../../.github/workflows/scorecard.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060576) | Default-branch posture signal, also present inside `security`. Neither result supplies artifact signatures, SBOMs or acceptance. External Scorecard publication is disabled. |
| [Promotion aggregate](../../.github/workflows/promotion-gate.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060488), four jobs | Normalized-summary regression and prerequisite checks retain explicit missing-artifact, review and operational-promotion HOLDs. No lifecycle transition follows. |
| [Release dry run](../../.github/workflows/release-dry-run.yml) | [PASS](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060567), three jobs | Synthetic publication denial, identity closure, prerequisites and rollback-card presence. No real candidate or release decision is created. |
| [Conformance report](../../.github/workflows/ci-conformance-report.yml) and [governance parity](../../.github/workflows/repository-governance-parity.yml) | NOT_RUN as dedicated workflows here | Report/profile integrity does not change retained BLOCKED or inherited-hold results. #3361 and #3364 own the unresolved decisions. |

The static workflow-security scanner also passed against all 510 source
definitions: **20 implemented rules, zero findings and zero baseline waivers**.
That is a bounded source inspection, not a universal Actions security proof.

## Limits that matter when reading a green result

- **Network:** setting `KFM_NO_NETWORK=1` is not runner isolation. The startup
  guard requires explicit `PYTHONPATH` injection and covers named Python APIs.
  The full suite intentionally omits that injection so serving tests can use
  loopback. Its subprocess guard tests remain separate. Dependency bootstrap
  and advisory scans use their declared network paths.
- **Licenses:** PR dependency review sets `license-check: false`. A passing
  vulnerability review does not complete license acceptance.
- **Scan scope:** Trivy gates HIGH/CRITICAL findings with `ignore-unfixed: true`.
  Root Node audits retain hash-bound, expiring exceptions. Site npm production
  dependencies gate the job; development findings are reported separately.
- **Provenance:** pinned actions and lockfiles do not establish a same-artifact
  SBOM, attestation, signature verification or deployment provenance. Those
  requirements remain in #3366.
- **Required checks:** workflow names and successful runs do not prove current
  branch-protection rules. Preserve check identities until that dependency is
  inspected. Both Scorecard paths remain configured; this guide removes neither.

## Resolved historical gap: synthetic-release test collection

Issue #3366's September history records a missing invocation of
[`test_synthetic_release_closure.py`](../../tests/release/test_synthetic_release_closure.py).
At this snapshot, [the Makefile](../../Makefile) invokes it in `release-dry-run`,
and the workflow asserts that exact wiring before executing the target.
[Native job 141662387997](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46363060567/job/141662387997)
retains the command and **two passing tests**. Full-suite collection supplies
another route, with its own result and skip boundaries.

The earlier gap is resolved; its historical failure record remains valid for
its original revision. This does not close the broader release, policy or
supply-chain acceptance work.

## Proposed follow-up: one review image with retained inventory

The current draft extends `security.yml` to scan the exact built-image ID and
retain a [four-file image/SBOM/source packet](../../infra/docker/README.md#retained-image-inventory).
It preserves the existing vulnerability threshold and failed scan outcome.
The subject is the payload-free Governed API review placeholder, not a running
application. Synthetic negative tests and native hosted execution have separate
results; consult the draft's exact-head checks before claiming the latter.

This is a bounded first artifact binding for #3366. It does not make the
baseline's absent SBOM evidence present retrospectively, clear licenses, verify
signatures, or bind other workflows to an application release. The table above
continues to describe its dated baseline.

## Refresh and review

From a local checkout with the pinned commit available, these read-only Git
commands inspect source definitions without executing a workflow or using the
network:

```bash
git ls-tree -r --name-only 9e5a8d1415b3620598d69e47cb39f7441262d79b -- .github/workflows
git show 9e5a8d1415b3620598d69e47cb39f7441262d79b:.github/workflows/security.yml
```

To refresh the hosted inventory, use the connected GitHub reader or the linked
API query, retain every page, and match each run's repository, full head SHA,
event and workflow path. Record all attempts and pending/negative outcomes;
do not select only successful runs. Fetch job/step details before claiming that
a named check ran. If a PR used a synthetic merge, verify its checkout and tree
instead of treating the advertised PR head as the executed tree automatically.

Update this guide after workflow, command, dependency, guard or required-check
changes. Preserve dated evidence and publish a successor receipt for changed
documentation. Correct an inaccurate statement with its source/run reference;
reverting this documentation does not disable any gate.

Issue #3366 owns CI/supply-chain acceptance; #3361 owns governance debt and
#3364 owns final conformance. Accountable and independent review remain pending.
This guide stays in the existing human-readable quality lane under
[ADR-0029](../adr/ADR-0029-adopt-directory-governance-standard-v2.md); it does not
reclassify that lane or create a parallel machine report.
