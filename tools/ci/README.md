<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools-ci-readme
title: CI Tools README
type: tool-readme
version: v0.4.7
status: draft; ci-tooling-lane; verified-dependency-bootstrap; bounded-python-no-network-startup-guard; mixed-implementation-status
owners:
  - OWNER_TBD - Tooling steward
  - OWNER_TBD - CI steward
  - OWNER_TBD - QA steward
  - OWNER_TBD - Governance steward
created: 2026-07-07
updated: 2026-11-30
policy_label: public-doc; tools; ci; qa; reviewer-summary; no-network-default; workflow-support
owning_root: tools/
responsibility: Long-lived CI support helpers for deterministic dependency bootstrap, bounded process controls, and reviewer-readable signals; never workflow, policy, test, proof, or release authority.
truth_posture: cite-or-abstain
tags: [kfm, tools, ci, github-actions, qa, reviewer-summary, validation-summary, workflows, NEEDS_VERIFICATION]
related:
  - ../README.md
  - ../../tests/README.md
  - ../../tools/validators/
  - ../../tools/qa/
  - ../../policy/
  - ../../schemas/
  - ../../contracts/
  - ../../release/
  - ../../artifacts/qa/
  - ../../docs/quality/ci-gate-coverage.md
notes:
  - "This README replaces blank placeholder content at tools/ci/README.md."
  - "tools/README.md lists tools/ci/ as PROPOSED for CI helpers such as render_ui_validation_summary.py."
  - "This lane contains CI support helper code only. GitHub workflow definitions belong under .github/workflows/."
  - "CI helper scripts render and normalize signals; they do not author policy, schemas, contracts, release decisions, or test truth."
  - "The hash-locked Python CI installer, its finite profiles, lockfiles, focused tests, and workflow wiring are VERIFIED; unrelated proposed helper families retain their stated status."
  - "kfm_no_network/sitecustomize.py is an opt-in Python-process startup guard verified by the Hydrology negative proof; it is not runner-wide or non-Python isolation."
[/KFM_META_BLOCK_V2] -->

<a id="top"></a>

# CI tools

> Tooling lane for CI-support helpers under `tools/ci/`. Use this directory for long-lived helper scripts invoked by CI workflows to render summaries, normalize validation output, inspect reports, and make governance signals easier to review.

<p>
  <img alt="Status: draft" src="https://img.shields.io/badge/status-draft-yellow">
  <img alt="Root: tools" src="https://img.shields.io/badge/root-tools%2F-blue">
  <img alt="Lane: ci" src="https://img.shields.io/badge/lane-ci-purple">
  <img alt="Python network guard: opt in" src="https://img.shields.io/badge/Python__network__guard-opt__in-yellow">
</p>

**Path:** `tools/ci/README.md`  
**Status:** draft / CI tooling lane / dependency-bootstrap helper verified / bounded Python startup guard verified / mixed implementation status
**Owning root:** `tools/`  
**Lane family:** `ci`  
**Workflow companion:** `.github/workflows/`  
**Default posture:** deterministic, read-only over inputs, with explicit network scope; the Python startup guard requires opt-in injection

**Truth posture:** CONFIRMED `.github/` invokes validators, policies, and tools that live elsewhere and does not own their logic; VERIFIED `install_python_ci.py`, its finite profiles, SHA-256 lock enforcement, focused tests, and `python-dependency-lock.yml` wiring; VERIFIED the opt-in `kfm_no_network/sitecustomize.py` guard denies named Python-process egress paths when explicitly injected; runner-wide and non-Python isolation remain unproved; unrelated helper inventory and artifact destinations retain their file-level status.

For current workflow routing, dated execution evidence and skipped-job boundaries,
see [CI coverage at a known revision](../../docs/quality/ci-gate-coverage.md).

---

## Scope

In scope:

- validation-summary renderers;
- reviewer-summary renderers;
- report normalizers;
- CI gate status summarizers;
- artifact index helpers;
- workflow-safe wrappers around validators or QA tools;
- local-parity helper scripts used by CI and developer machines.
- finite dependency-bootstrap profiles backed by committed hash lockfiles.

Out of scope:

- GitHub workflow YAML files;
- policy, schema, contract, validator, or test authority;
- release decisions or promotion approvals;
- generated CI artifacts as source records;
- one-off convenience scripts.

---

## Repo fit

| Responsibility | Correct home | Relationship |
|---|---|---|
| CI helper scripts | `tools/ci/` | This lane. |
| GitHub workflows | `.github/workflows/` | Workflow orchestration that may call these helpers. |
| GitHub platform hooks | `.github/` | Platform governance hooks. |
| Validators and QA tools | `tools/validators/`, `tools/qa/` | Logic these helpers may call or summarize. |
| Tests | `tests/` | Tests prove behavior; CI helpers are not tests. |
| QA reports | `artifacts/qa/` or accepted report roots | Output location, not helper source. |
| Release gates | `release/` | Promotion/release authority. |
| Policy, schemas, contracts | `policy/`, `schemas/`, `contracts/` | Authority roots read or summarized by CI. |

> [!IMPORTANT]
> `tools/ci/` must not become workflow authority, policy authority, schema authority, contract authority, test authority, release authority, artifact storage, or generated-output storage.

---

## CI-helper rule

CI helpers make governance signals readable and repeatable. They do not invent governance.

| Expectation | Required posture |
|---|---|
| Thin wrapper | Calls or summarizes accepted tools, tests, policy, schemas, or contracts. |
| Local parity | Prefer commands that can run locally and in CI with the same inputs. |
| No-network default | Avoid live services unless a workflow explicitly enables a gated live tier. |
| Deterministic output | Same inputs should produce stable summaries. |
| Read-only by default | Do not mutate source, lifecycle data, release records, proofs, or receipts. |
| Fail closed | Missing input, malformed report, unknown gate status, or contradictory result fails visibly. |

---

## Expected helper families

| Family | Purpose | Status |
|---|---|---|
| `install_python_ci` | Install fixed third-party locks, then approved local packages without dependency resolution or build isolation. | VERIFIED with focused tests; `python-dependency-lock.yml` checks Python 3.11–3.15. |
| `install_full_local_test` | Compose the existing fixed installers for repository-wide Python collection and execution in a Linux x86_64 CPython 3.12 virtual environment; `--plan` validates inputs without installing. | Implemented with focused positive/negative tests; `python-dependency-lock.yml` collects the suite in `collect-full-local`. Execution runs in `full-python-suite.yml`'s `test-full-local` job. |
| `python-dependency-lock-migration.json` | Bind each historical workflow hash to exactly one reviewed locked-install transition. | VERIFIED by the installer and generated-receipt suites; one-time migration only. |
| `kfm_no_network/sitecustomize.py` | Fail closed on named IPv4/IPv6 connection, socket-send, resolver, and URL-open APIs for explicitly guarded Python processes. | VERIFIED by the Hydrology subprocess negative proof; not runner-wide, non-Python, or non-named API isolation. |
| [`collect_review_image_evidence`](collect_review_image_evidence.py) | Bind one review-image ID, CycloneDX inventory, checkout identity and source hashes into an allowlisted temporary diagnostic packet. | Implemented with synthetic mismatch and failure-path tests; native execution belongs to `security.yml`. Unsigned diagnostics, not license, signature or release acceptance. |
| `render_validation_summary` | Convert validator/test output into reviewer-readable Markdown or JSON. | PROPOSED. |
| `render_ui_validation_summary` | Render UI trust-state validation summaries. | PROPOSED in parent README. |
| `normalize_test_report` | Normalize JUnit/coverage/QA reports for downstream checks. | PROPOSED. |
| `gate_status_summary` | Summarize gate outcomes without making the gate decision. | PROPOSED. |
| `artifact_index` | Index generated QA artifacts for reviewer navigation. | PROPOSED. |
| `local_ci_parity` | Help reproduce CI commands locally. | PROPOSED. |

---

## Current and proposed layout

```text
tools/ci/
|-- README.md
|-- install_python_ci.py
|-- install_full_local_test.py
|-- install_kfm_cli.py
|-- collect_review_image_evidence.py
|-- kfm_no_network/
|   |-- README.md
|   `-- sitecustomize.py
|-- python-dependency-lock-migration.json
|-- python-audit.lock
|-- python-test.lock
|-- render_validation_summary.PROPOSED
|-- render_ui_validation_summary.PROPOSED
|-- normalize_test_report.PROPOSED
|-- gate_status_summary.PROPOSED
|-- artifact_index.PROPOSED
`-- local_ci_parity.PROPOSED
```

The dependency-bootstrap entries are tracked and verified. The `.PROPOSED` entries remain schematic.

For the complete collection bundle, see
[repository-wide Python test setup](../../docs/installation.md#repository-wide-python-test-setup).
`install_full_local_test.py` validates all inputs before the first install and
preserves each existing installer's hash and local-package checks. It requires
a virtual environment and the common supported interpreter/platform of all
included profiles, including the experiment's exact `cp312` PyArrow pin. It
does not change committed requirements or lock hashes, or run the test suite;
the `test-full-local` job in [`full-python-suite.yml`](../../.github/workflows/full-python-suite.yml)
runs the suite after this installer on every pull request.
Its regressions live in
[`tests/ci/test_install_full_local_test.py`](../../tests/ci/test_install_full_local_test.py).

The review-image collector uses only the Python standard library and local Git.
It writes a new manifest/checksum pair outside the checkout and refuses existing
or unexpected packet files. Its [image evidence guide](../../infra/docker/README.md#retained-image-inventory)
defines the four retained files, failure behavior and exact scope. Raw image
configuration and secret findings are not copied into the packet; license
clearance and authenticated provenance remain separate work.

---

## Run posture

Inspect the finite install profiles and run their invariant tests without performing an install:

```bash
python tools/ci/install_python_ci.py --help
python -m unittest tests/ci/test_install_python_ci.py -v
python -m pytest -q -p no:cacheprovider \
  tests/domains/hydrology/test_no_network_proof.py
```

Default operation should be deterministic, local, and no-network. Workflow-specific live checks must be explicit, gated, and reviewed.

---

## Pipeline and native Explorer CI entry points

The repository has two additional local-parity targets. These exercise existing
implementation and emit test diagnostics; they do not run live acquisition or
advance a lifecycle state.

| Target | Scope | Continuous workflow |
|---|---|---|
| `make offline-pipeline-check` | Synthetic KanPlan capture, geometry conversion, evidence resolution, refresh and rollback checks; WBD HUC12 candidates; Mesonet normalization and station health; the people/DNA/land assessment adapter; Python egress-denial proof | [offline-pipeline-check](../../.github/workflows/offline-pipeline-check.yml), Python 3.11 through 3.15 (binary-only) |
| `make native-explorer-check` | Retired monorepo Explorer app | Explicit `WORKFLOW_HOLD` for a retired target |
| `make site-check` | Mirrored Explorer Site lint, typecheck, build, node tests and local Worker smoke on temporary storage | [explorer-site](../../.github/workflows/explorer-site.yml), on `apps/site/**` changes |

Prepare the pipeline dependencies before enabling the test-process network guard:

```bash
python tools/ci/install_python_ci.py project-test
python tools/ci/install_python_ci.py geo-transforms
make offline-pipeline-check
```

The optional `nwm-netcdf` profile uses `python-nwm.lock` for Linux x86_64
CPython 3.11 through 3.15 binary readers. CPython 3.15 gets `numpy==2.5.4`, the
first release with cp315 wheels; 3.11 through 3.14 keep `numpy==2.3.3`. The local-data workflow uses it for synthetic
NetCDF4 time/packing/ID fixtures; no live NOAA requests run in CI. It does not
change root runtime dependencies.

Test profiles install `python-test.lock` with hash checking and require wheels
on every supported interpreter. PyYAML 6.0.4 has matching wheels on the Linux
x86-64 CPython 3.11–3.15 CI matrix.

The shared test profile supplies Hatchling 1.33.0 for the existing offline
`pipelines-core` wheel build as well as the root packaging checks. Before pip
runs, the installer requires every build requirement in
`packages/pipelines-core/pyproject.toml` to be an exact pin matching this lock.
Build isolation and dependency resolution remain disabled for local packages; a declaration change
must be reconciled and qualified with the locked toolchain, not just pass tests
using the preceding backend.

The CLI installer first installs hash-locked build tools from `python-build.lock`
(setuptools 84.2.1 and Cython 3.3.1) using wheels only. It then installs the CLI
lock with hash checking and `--no-build-isolation`. antlr4-python3-runtime 4.9.3
is source-only, and the lock also allows the hashed PyYAML source archive for
targets without a locked wheel.

The optional `intake-browser` profile uses `python-browser.lock`: binary-only,
hash-pinned Playwright 1.64.1 and its dependencies for CPython 3.11, 3.12 and 3.13.
It installs Playwright's Python driver only, never a browser. The
[intake-studio-browser](../../.github/workflows/intake-studio-browser.yml) workflow
installs it on Python 3.12 with `project-test`. It then runs the opt-in
`tests/local_data/test_intake_studio_browser.py` against the runner's preinstalled
Chrome (`KFM_INTAKE_BROWSER_TESTS=1`, `KFM_INTAKE_TEST_CHROMIUM`).

The finite `crop-casma-tiles` profile reuses the existing
`pipelines/domains/soil/crop_casma_tiles/requirements-tiles.lock`. Before pip runs,
every direct pin in `requirements-tiles.txt` must match that lock, including
NumPy 2.5.5. Missing, unpinned or duplicate inputs and version drift fail before
installation. The Crop CASMA Tile Compatibility workflow calls
the shared installer on Python 3.12 with SHA-256 enforcement and binary-only
distributions. Its synthetic tests still reject tampered inputs; no source
acquisition, lifecycle promotion or publication is authorized by this profile.

The `dependency-scan / pip-audit` job audits every `tools/ci/*.lock` (the
PyArrow, audit-tool, browser, build-tools, CLI, geo, NWM and test profiles) in one run with the same
`--require-hashes --disable-pip --strict` options, so it reads the exact pins
without installing them. pip-audit evaluates environment markers against its own
Python 3.11, so a second step audits the pins gated to other interpreters: it runs
`marker_gated_pins.py` to copy them, with hashes and without markers, to temporary
requirement files. Dependabot does not parse these lock files, so this job
is their only advisory check. A lock added to this directory must also be added
to that step; `tests/ci/test_dependency_scan_workflow.py` fails until it is.

The separate `dependency-scan / pip-audit-crop-casma` job audits that same
tile lock on Python 3.12 with the existing `audit-tool` profile. It runs on
pull requests, pushes to main, the advisory schedule, and manual dispatch.
It uses `--require-hashes --disable-pip --strict`: dependency collection uses
the pinned lock without a pip resolver/bootstrap, and skipped dependencies
fail the audit. It does not install the tile stack. Known findings and scanner errors fail
the job; an empty advisory result does not prove alert closure, vulnerability
absence, compatibility, or deployment. The offline regression executes the
committed audit shell with a synthetic scanner to check exit-code propagation:

```sh
python -m unittest discover -s tests/ci -p 'test_dependency_scan_workflow.py' -v
```

The finite `geo-transforms` profile uses `python-geo.lock`: the optional
pyproj pins declared by `packages/geo/pyproject.toml`, plus hash-pinned certifi.
CPython 3.11 through 3.14 use `pyproj==3.7.2` (PROJ 9.5.1). CPython 3.15 uses
`pyproj==3.8.0` (PROJ 9.8.1), the first release with cp315 wheels, which needs
Python 3.12 or later. CI requires binary distributions. This adds
an optional test dependency without changing the root runtime dependency set.
The Make target injects the existing Python startup guard and sets
`PROJ_NETWORK=OFF` to prevent native PROJ grid downloads. This is bounded
process-level protection, not a host firewall or proof of all native-code egress.

The former native app and Explorer Web workbench have been removed from this
branch. Their app-only CI workflows were retired; the Make target remains an explicit
hold for old command callers. Build and test the current application
from the [Site v74-derived source mirror](../../apps/site/README.md).

The existing local-data, inactive-spec, WBD-ingest, Mesonet-normalizer and
Mesonet-health workflows now react to their Python bootstrap/lock and shared
validator changes. Test processes explicitly inject the existing Python egress
guard, after dependency installation. Cached Python dependencies bind to the test lock where
caching is used. Existing check names and failure behavior remain intact. The three existing
workflow-bound authoring receipts replay their exact historical ancestor bytes
with a full-history checkout; their JSON is not rewritten. The new offline
workflow separately checks the current change receipt and its artifact hashes.
Path-filtered jobs are scoped checks; a filtered/skipped workflow is not passing
validation evidence. Repository-wide CI and independent acceptance remain
separate. See [GitHub workflow filtering](https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions#onpushpull_requestpull_request_targetpathspaths-ignore)
and [PROJ network settings](https://pyproj4.github.io/pyproj/stable/api/network.html).

Directory Rules basis: accepted [ADR-0029](../../docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md)
places platform orchestration in `.github/`, shared bootstrap tools in `tools/`,
conformance tests in `tests/`, and repository-wide commands in `Makefile`.
Generated authorship receipts remain under `data/receipts/generated/`; JUnit
files are temporary CI diagnostics, not release or proof authority.

Rollback before integration is branch abandonment. After authorized integration,
revert this bounded workflow/Make/bootstrap change together; preserve historical
receipts. Do not remove a later required check without its own control review.
No source registration, provider retrieval, real-data transformation, policy
decision, release, deployment, public serving, or hosted WebGL acceptance follows
from a green result.

---

## Maintenance checklist

- [ ] Keep workflow YAML in `.github/workflows/`, not `tools/ci/`.
- [ ] Keep generated reports in accepted artifact/report roots, not this source lane.
- [ ] Keep helpers read-only unless a reviewed workflow explicitly requires a write.
- [ ] Preserve local parity for commands whenever practical.
- [ ] Do not let CI summaries replace test results, policy decisions, release records, receipts, or proofs.
- [ ] Document CLI inputs, outputs, exit codes, and artifact destinations once implemented.

---

## Verification status

| Item | Status |
|---|---|
| Target README path | CONFIRMED; blank placeholder replaced. |
| Parent `tools/` boundary | CONFIRMED in `tools/README.md`. |
| `tools/ci/` placement | CONFIRMED as PROPOSED helper lane in `tools/README.md`. |
| `.github/` workflow boundary | Definitions are under [`.github/workflows/`](../../.github/workflows/); the [dated coverage guide](../../docs/quality/ci-gate-coverage.md) maps core commands and observed execution. |
| Dependency installer and lockfiles | VERIFIED by `tests/ci/test_install_python_ci.py`. |
| Dependency CLI shape and Python runtime | VERIFIED for fixed profiles; arbitrary package, URL, index, and shell input are denied by construction. |
| Dependency workflow wiring | VERIFIED in `.github/workflows/python-dependency-lock.yml` and migrated callers. |
| Python no-network startup guard | VERIFIED for 15 named Python-process connection, socket-send, resolver, and URL-open APIs; runner-wide, non-Python, and non-named API isolation remain NEEDS VERIFICATION. |
| Artifact/report destinations | NEEDS VERIFICATION. |
| Focused dependency tests | Hosted lock verification covers Python 3.11–3.15; the separate full-suite lane executes on 3.12 and 3.15 with its stated dependency and skip boundaries. Exact-revision results are linked in the coverage guide. |
| Unrelated tests and validators | Not claimed by this dependency-bootstrap update. |
