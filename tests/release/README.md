<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tests-release-readme
title: tests/release/ — Release-Prerequisite Test Inventory and Authority Boundary
type: readme
document_roles: directory-readme; release-test-boundary; executable-inventory
version: v1.4
status: repository-grounded; executable; mixed-dependency; no-release-authority
owner: "@bartytime4life — CONFIRMED CODEOWNERS review route; independent QA, release, and separation-of-duties stewardship remain NEEDS VERIFICATION"
created: 2026-07-06
updated: 2026-12-02
supersedes: https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/45d99c951397927c4015d975077f5e2e14a10a3d/tests/release/README.md
supersedes_note: Documentation-only predecessor binding; no test, fixture, validator, workflow, release object, or public surface is superseded.
policy_label: public-doc; tests; release-prerequisites; promotion-safety; synthetic; fail-closed; non-authoritative
current_path: tests/release/README.md
owning_root: tests/
responsibility: Index executable release-prerequisite tests and distinguish bounded fixture proof from release and operational acceptance.
truth_posture: CONFIRMED 25 direct modules and source-bound workflow routing at the pinned snapshot / PARTIAL cross-family and native coverage / UNKNOWN required-check status and independent stewardship
evidence_repository: bartytime4life/Kansas-Frontier-Matrix
evidence_repository_id: "1059091169"
evidence_visibility: public
evidence_snapshot: main@45d99c951397927c4015d975077f5e2e14a10a3d
target_prior_blob: d9253410bf2b9d44fad59fb9fe3ce558e49ca8c3
direct_modules: 25
count_note: tracked direct test_*.py files, not collected cases or executed assertions
related:
  - ../README.md
  - ../../release/README.md
  - ../../contracts/release/README.md
  - ../../schemas/contracts/v1/release/README.md
  - ../../fixtures/release/README.md
  - ../../tools/release/README.md
  - ../../tools/validators/release/README.md
  - ../../docs/doctrine/directory-rules.md
  - ../../docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md
  - ../../Makefile
  - ../../pyproject.toml
tags: [kfm, tests, release, promotion, rollback, publication-deny, compatibility, no-network, fail-closed]
notes:
  - "v1.4 refreshes the direct inventory and groups it by reader purpose; older snapshots remain in Git history."
  - "full-python-suite.yml runs root Python tests and discovers owner-local Python suites. Dedicated native and browser workflows retain separate dependencies and evidence boundaries."
  - "Passing tests and workflows are bounded evidence only and never approve review, promotion, release, deployment, publication, correction, withdrawal, or rollback."
[/KFM_META_BLOCK_V2] -->

<a id="top"></a>

# `tests/release/` — Release-Prerequisite Test Inventory and Authority Boundary

`tests/release/` contains executable checks for bounded release prerequisites,
negative publication behavior, compatibility assessments, review projections,
promotion verification, and synthetic rollback behavior. It does not create or
approve a release.

[Choose a check](#direct-module-inventory) · [Run it](#execution) ·
[Match the environment](#workflow-bindings) · [Interpret results](#failure-interpretation)

```mermaid
flowchart TB
    question["What behavior changed?"] --> python["Fixtures, validators, helpers<br/>Python modules below"]
    question --> native["Real carrier reads or writes<br/>Dedicated native probes"]
    question --> browser["Map rendering or interaction<br/>MapLibre browser workflow"]
    python --> evidence["Record revision, environment, results and skips"]
    native --> evidence
    browser --> evidence
    evidence --> review["Review remaining gaps before relying on the result"]
```

These checks complement one another. Browser work lives outside this directory;
its entry point is [MapLibre browser runtime][wf-browser].

> [!IMPORTANT]
> A green test or workflow supports only its named assertions at the checked
> revision. It does not establish source truth, evidence sufficiency, policy
> approval, human review, promotion, release, deployment, publication, or
> successful operational rollback.

## Status

At `main@45d99c951397927c4015d975077f5e2e14a10a3d` (2026-12-02), this directory
contains **25 direct `test_*.py` modules**, all indexed below. The earlier
15-module / 123-function snapshot and subsequent additions remain in the
predecessor linked in the metadata; they are historical inventories.

Module counts describe tracked files. Collected cases, parametrization and
dependency skips belong to a particular run, so this guide does not maintain
per-function counts or claim an execution result from source inspection.

| Property | Confirmed boundary |
|---|---|
| Placement | Canonical executable conformance evidence under `tests/` |
| Direct inventory | 25 modules, grouped by purpose below |
| Runners | Mix of pytest-compatible `unittest` and pytest functions |
| Inputs | Repository-owned synthetic fixtures, schemas, validators, helpers, and temporary files |
| Network posture | Bounded tests and workflows deny or avoid network use; no universal lane-wide network guard is proven |
| Side effects | Tests use temporary paths or read-only fixtures; some probe workflows build synthetic carriers in controlled environments |
| Shared Python execution | `full-python-suite.yml` runs `tests/` and discovers out-of-tree Python suites; native dependencies, exclusions and skips still matter |
| Native and browser evidence | Separate workflow environments; shared Python success does not replace them |
| Review route | `/tests/` routes to `@bartytime4life` through CODEOWNERS |
| Authority | Test evidence only; never a release, review, policy, or publication decision |

## Authority and placement

Accepted [ADR-0029](../../docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md)
makes the [Directory Rules](../../docs/doctrine/directory-rules.md) the writable
human placement authority. Those rules assign executable conformance,
boundary, negative, integration, and end-to-end evidence to `tests/`. This
same-path README update does not create a new authority root or move an
artifact.

| Responsibility | Authority home | Role of this lane |
|---|---|---|
| Release records and state | [`release/`](../../release/README.md) | Exercise prerequisites and denial paths; never create state |
| Semantic meaning | [`contracts/release/`](../../contracts/release/README.md) | Assert bounded invariants; never redefine them |
| Machine shape | [`schemas/contracts/v1/release/`](../../schemas/contracts/v1/release/README.md) | Validate selected profiles; never select schema authority |
| Reusable synthetic examples | [`fixtures/release/`](../../fixtures/release/README.md) and `fixtures/contracts/v1/release/` | Consume reviewed inputs; never become fixture authority |
| Release helpers | [`tools/release/`](../../tools/release/README.md) | Exercise deterministic behavior and non-effects |
| Release validators | [`tools/validators/release/`](../../tools/validators/release/README.md) and specialized validator paths | Test diagnostics, polarity, and fail-closed behavior |
| Executable evidence | `tests/release/` | This lane |

Promotion, review, merge, release, deployment, publication, correction,
withdrawal, supersession, and rollback are distinct states. Test naming,
fixture validity, workflow success, or a generated report does not collapse
those distinctions.

## Direct module inventory

Each row links the source and a dedicated runner. The runner column is a
practical entry point, not an exhaustive list of callers or required checks.

### Review, promotion and publication boundaries

| Module | What it exercises | Dedicated runner |
|---|---|---|
| [`test_review_record.py`](test_review_record.py) | Identity, time, separation of duties, supersession, expiry and safe diagnostics | [Promotion gate][wf-gate] |
| [`test_promotion_decision_schema.py`](test_promotion_decision_schema.py) | PromotionDecision fixture shape | [Promotion gate][wf-gate] |
| [`test_promotion_gate.py`](test_promotion_gate.py) | A–G candidate prerequisites, finite outcomes, review separation and no-network behavior | [Promotion gate][wf-gate] |
| [`test_promotion_receipt.py`](test_promotion_receipt.py) | Gate ordering, fixture polarity, status precedence and deterministic CLI | [Promotion receipt][wf-receipt] |
| [`test_promotion_verification_execution.py`](test_promotion_verification_execution.py) | Synthetic execution with subject, carrier, tool and specification bindings | [Verification execution][wf-verification] |
| [`test_cosign_attestation_verification_plan.py`](test_cosign_attestation_verification_plan.py) | Plan shape, unsafe-input rejection and no Cosign execution by the validator | [Cosign plan][wf-cosign] |
| [`test_signed_bundle_timestamp_evidence.py`](test_signed_bundle_timestamp_evidence.py) | Timestamp-evidence shape and replay, without cryptographic verification or network effects | [Timestamp evidence][wf-timestamp] |
| [`test_trust_projection_manifest.py`](test_trust_projection_manifest.py) | Digest meaning, read-only packets, revocation, expiry and precise temporal boundaries | [Trust projections][wf-trust] |
| [`test_publication_deny_dry_run.py`](test_publication_deny_dry_run.py) | Five negative publication paths, deterministic no-network reporting and no file emission | [Release dry run][wf-dry-run] |
| [`test_synthetic_release_closure.py`](test_synthetic_release_closure.py) | Catalog, provenance and rollback references bound to one synthetic artifact | [Release dry run][wf-dry-run] |

### Correction, withdrawal and recovery

| Module | What it exercises | Dedicated runner |
|---|---|---|
| [`test_synthetic_rollback_rehearsal.py`](test_synthetic_rollback_rehearsal.py) | Synthetic alias switch or withdrawal, immutable history, collision refusal, safe paths and recovery after write failure | [Rollback rehearsal][wf-rehearsal] |
| [`test_temporal_replay.py`](test_temporal_replay.py) | Exact legacy bytes, separate correction clocks, receipt tampering, precise as-of boundaries and withdrawal/rollback readback | [Rollback drill, synthetic temporal job][wf-drill] |

The [temporal fixture guide](../../fixtures/release/temporal_replay/README.md)
records the replay boundary. External persisted-consumer inventory remains
required before legacy retirement; a synthetic rehearsal is not an operational
rollback.

### Carrier and delivery assessments

| Module | What it exercises | Dedicated runner |
|---|---|---|
| [`test_geospatial_carrier_readiness.py`](test_geospatial_carrier_readiness.py) | Finite MVT, COG and GeoParquet profile cases, deterministic CLI and no-network validation | [Carrier readiness][wf-readiness] |
| [`test_geoparquet_2_rc_compatibility_assessment.py`](test_geoparquet_2_rc_compatibility_assessment.py) | Exact toolchain declarations, evidence identity and `READY`/`HOLD`/`ERROR` assessment | [Compatibility assessment][wf-compatibility] |
| [`test_tile_delivery_strategy_assessment.py`](test_tile_delivery_strategy_assessment.py) | Strategy matrix, public-safety and mediation rules, identity binding and non-effects | [Delivery strategy][wf-strategy] |

### Real raster bytes and serving

| Module | What it exercises | Dedicated runner |
|---|---|---|
| [`test_cog_native_probe.py`](test_cog_native_probe.py) | Real TIFF controls, repeatable writes, structural damage, one changed pixel, truncation and same-process recovery | [COG native][wf-cog] |
| [`test_cog_pillow_probe.py`](test_cog_pillow_probe.py) | Independent raw-decoder reads of the same TIFFs, pixels, overviews, GeoTIFF scale and rejection of permissive decoder configuration | [COG native, Pillow step][wf-cog] |
| [`test_cog_http_probe.py`](test_cog_http_probe.py) | Actual loopback ranges, conditional requests, CORS, short bodies, malformed responses, GDAL reads and recovery | [COG HTTP][wf-cog-http] |

Use the [COG experiment guide](../../tools/experiments/cog/README.md) for
retained-byte and report details. Structural conformance, decoded pixels and
serving behavior are separate assertions.

### Real vector bytes and reader/writer observations

| Module | What it exercises | Dedicated runner |
|---|---|---|
| [`test_geoparquet_2_rc_pyarrow_carriers.py`](test_geoparquet_2_rc_pyarrow_carriers.py) | PyArrow carrier generation, hashes, CRS and finite handling of readable malformed metadata | [PyArrow carriers][wf-pyarrow] |
| [`test_geoparquet_2_rc_gdal_consumer_probe.py`](test_geoparquet_2_rc_gdal_consumer_probe.py) | Result classification, semantic comparison, carrier/image identity and bounded acquisition recovery | [GDAL consumer][wf-gdal-consumer] |
| [`test_geoparquet_gdal_producer_observation.py`](test_geoparquet_gdal_producer_observation.py) | Native writer modes, attributes, metadata loss, readback and tamper-resistant observation replay | [GDAL producer][wf-gdal-producer] |
| [`test_geoparquet_gdal_crs_observation.py`](test_geoparquet_gdal_crs_observation.py) | Native/inline CRS conflicts, projected numeric oracle, unknown SRID and spherical metadata | [GDAL producer][wf-gdal-producer] |
| [`test_geoparquet_gdal_pruning_observation.py`](test_geoparquet_gdal_pruning_observation.py) | Row-group statistics, full-scan oracle, native selection diagnostics and explicit trace limits | [GDAL producer][wf-gdal-producer] |
| [`test_geoparquet_gdal_false_bounds_observation.py`](test_geoparquet_gdal_false_bounds_observation.py) | Underreported bounds, silent omissions, all-null groups, fresh-process rebuild and separately retained repair results | [GDAL producer][wf-gdal-producer] |
| [`test_pmtiles_native_probe.py`](test_pmtiles_native_probe.py) | Fixed PMTiles point archives, IDs/properties/CRS, malformed bytes, coordinate drift and recovery | [PMTiles native][wf-pmtiles] |

Observation tests can correctly retain an interoperability failure. Passing
their assertions does not turn that observation into supported interoperability.
The [PMTiles guide](../../tools/experiments/pmtiles/README.md) also distinguishes
reader tolerance of the nonconforming zero-entry fixture from format validity.

### What the inventory proves

The inventory proves that these files and assertions exist at the pinned
revision. It does not prove complete semantic coverage, a complete fixture
crosswalk, dependency-complete local collection, required-check status, or
production parity.

## Execution

Run commands from the repository root in a fresh supported virtual environment.
For the ordinary Python fixture/helper modules, use the existing hash-locked
installer; see [installation guidance](../../docs/installation.md):

```bash
python tools/ci/install_python_ci.py project-test
python -m pytest -q -p no:cacheprovider -rs tests/release/test_promotion_gate.py
```

Installation may use the package index. Test-process network scope is a separate
concern. The baseline profile does not supply every native probe dependency.

The following bounded repository targets are confirmed:

```bash
# ReviewRecord and promotion-gate fixtures and tests.
make publish-check

# Five synthetic publication-denial paths and their focused test module.
make release-dry-run
```

Use the runner and environment in the matching workflow. Other baseline examples:

```bash
python -m pytest -q -p no:cacheprovider -rs tests/release/test_geospatial_carrier_readiness.py
python -m unittest -q tests.release.test_promotion_receipt
python -m pytest -q -p no:cacheprovider -rs tests/release/test_tile_delivery_strategy_assessment.py
```

After installing the dependencies for the intended scope, pytest can target the
directory. Keep skip reasons visible:

```bash
python -m pytest -q -p no:cacheprovider -rs tests/release
```

That command does not build the native workflow environments or supply their
generated carriers. A green result with dependency skips is only evidence for
the assertions that executed.

For broader Python work, [the shared suite][wf-full] runs on every pull request
and push to `main`, without path filters. It runs `tests/`, discovers tracked
out-of-tree Python suites separately, and checks that the checkout stays clean.
Its CPython 3.12 job uses the
[full local bundle](../../docs/installation.md#repository-wide-python-test-setup);
the 3.15 job omits the CPython-3.12-only PyArrow profile. The workflow explicitly
routes `crop_casma_tiles` to its own locked lane and reports placeholder-only
directories with no collected tests.

Native GDAL/Pillow execution and browser acceptance still use dedicated
workflows. The shared suite permits loopback serving and does not inject the
Python socket guard; `KFM_NO_NETWORK=1` and `PROJ_NETWORK=OFF` are not a universal
network-isolation proof. Follow the native workflow's isolation settings for
native probes instead of copying a fixture-only environment onto an HTTP test.

`make test` does not run this directory. It is limited to `tests/schemas` and
`tests/contracts`.

## Workflow bindings

The inventory links each module to an executing workflow, including calls
through Make targets. Use the YAML for exact setup, commands, triggers and
artifact retention; use a run at the relevant revision for execution evidence.

| Environment | Entry point | What a shared Python pass can miss |
|---|---|---|
| Baseline Python fixtures and helpers | `project-test` installer and the per-module runner above | Native tools, generated carriers and workflow-only commands |
| PyArrow 25 on CPython 3.12 / Linux x86_64 | [PyArrow carrier workflow][wf-pyarrow], `geoparquet-pyarrow-25` profile | PyArrow-dependent modules explicitly skip when the dependency is absent |
| PyArrow plus pinned GDAL container | [GDAL consumer][wf-gdal-consumer] and [producer][wf-gdal-producer] workflows | Unit replay of synthetic observations does not execute every native command |
| Pinned GDAL COG and PMTiles readers | [COG native][wf-cog] and [PMTiles native][wf-pmtiles] | GDAL-dependent test classes skip without the bindings |
| Pillow 13 raw decoder plus generated COG controls | [Pillow step in COG native][wf-cog], `crop-casma-tiles` profile, `KFM_COG_FIXTURE_DIR` | Missing Pillow or native fixture directory skips the corresponding checks |
| GDAL plus isolated loopback HTTP | [COG HTTP][wf-cog-http] | HTTP-only assertions can run while native reads skip; no external-server or CDN acceptance is implied |
| Browser/JavaScript consumer | [MapLibre browser runtime][wf-browser] | Outside `tests/release/`; Python success supplies no browser result |

`rollback-drill.yml` also contains explicit operational holds beside the
implemented synthetic jobs. A workflow's name or overall success does not
establish operational rollback, published-alias verification or branch
protection. Path-filtered workflows may not run for a README-only change.

## Inputs, outputs, and side effects

### Inputs

Depending on the module, tests read:

- versioned schemas and semantic contracts;
- synthetic valid, invalid, hold, deny, partial, and error fixtures;
- validator or release-helper source;
- pinned compatibility and toolchain declarations;
- temporary files created inside the test process;
- controlled fake executables or generated synthetic carriers in dedicated
  probe workflows.

### Outputs

Normal test output is runner status and diagnostics. Temporary carriers,
packets, aliases, and reports are test evidence only and must remain isolated
from governed release and public artifact stores.

The tests do not create a PromotionDecision, ReleaseManifest, ReviewRecord,
PromotionReceipt, release approval, deployment, publication, correction,
withdrawal, or operational rollback by passing.

### Safety boundary

- Keep committed fixtures synthetic and public-safe.
- Do not place credentials, private keys, real reviewer identities, restricted
  payloads, or harmful-precision locations in tests or logs.
- Preserve no-network and safe-diagnostic assertions when validators change.
- A probe that invokes a tool in a controlled workflow must not gain ambient
  credentials, writable production mounts, or publication side effects.
- Treat missing rights, sensitivity, sovereignty, provenance, review, or
  rollback support as a hold, deny, abstention, or explicit unknown according
  to the tested contract; never infer permission from test success.

## Failure interpretation

| Failure class | First check | Safe conclusion |
|---|---|---|
| Import or collection failure | Compare the module's dedicated workflow dependencies and command | The test did not establish an assertion result |
| Schema or fixture polarity failure | Schema version, fixture family, expected findings, and validator change | The bounded profile drifted or the test/fixture is stale |
| Integrity or identity failure | Digest, subject, tool pin, timestamp, and stable-ID inputs | Required binding is absent or mismatched for this case |
| Network, unsafe path, or diagnostic leak | Validator/helper effect surface and redaction behavior | Fail closed; do not retry with broader access or expose input values |
| Review or promotion-gate failure | Evidence, identity, time, separation, obligations, and rollback context | Candidate remains unapproved; tests cannot self-approve |
| Publication-deny failure | Negative case inventory and report non-effects | Potential boundary regression; never downgrade to a warning |
| Rollback rehearsal failure | Synthetic marker, target, digest, invalidations, alias, and history | Reversal evidence is incomplete; no operational rollback conclusion is valid |
| Workflow skipped by paths | Workflow trigger and changed paths | No exact-head execution evidence for that workflow |
| Infrastructure error | Install/tooling logs and base-versus-head attribution | No release-prerequisite conclusion is valid |
| Dependency skip or no tests collected | `-rs` output, expected module inventory and the dedicated environment | The omitted assertions have no result; do not count them as passes |
| Expected negative observation retained | The asserted oracle, original report and repair report | The test can pass while the observed native behavior remains unsupported or failed |

Do not change implementation, schema, fixture, policy, workflow, or release
state merely to make this README or a green check appear consistent. Repair the
owning artifact in a separately scoped, reviewed change.

## Maintenance

Update this README when a direct module is added, removed, renamed, or split;
when its purpose or dependency requirements change; or when a Make target,
workflow binding, dependency, fixture family, authority limit, or side-effect
posture changes.

For a test or fixture change:

1. identify the owning contract, schema, validator, helper, and workflow;
2. preserve positive and negative polarity and finite outcomes;
3. verify deterministic replay and safe diagnostics;
4. review rights, sensitivity, sovereignty, privacy, and harmful precision;
5. run the narrow module in its declared dependency environment;
6. update workflow and fixture links without duplicating authority;
7. record unresolved collection, required-check, ownership, or production
   questions as `UNKNOWN` or `NEEDS VERIFICATION`.

## Open verification register

| Question | Status |
|---|---|
| What is the exact collected/pass/skip count at a given revision? | Read that run; this source inventory does not claim a count |
| Does the shared Python workflow replace native and browser environments? | `NO`; use the separate bindings above |
| Are all named workflows required checks for protected branches or release review? | `UNKNOWN` |
| Do README-only changes trigger each path-filtered dedicated workflow? | `NO` for definitions whose filters omit this path; check exact workflow evidence before claiming execution |
| Is the current no-network posture universal across every runner and imported helper? | `PARTIAL / NEEDS VERIFICATION` |
| Do the modules cover every accepted release contract, schema, policy, correction, withdrawal, and public consumer? | `NOT ESTABLISHED` |
| Who provides accountable independent QA, release, security, sensitivity, and separation-of-duties review? | `NEEDS VERIFICATION`; CODEOWNERS supplies routing only |
| Have rollback, deployment, release, publication, or public-state correction been exercised operationally? | `UNKNOWN`; synthetic tests do not prove them |

## Evidence used

This revision uses the tracked direct module inventory, test declarations and
dependency guards, dedicated workflow invocations, shared Python workflow,
locked installer profiles, installation guide, Make targets, prior README and
parent guide at the pinned commit. Accepted ADR-0029 and the unchanged Directory
Rules supply placement authority. The parent guide contains older dated
orchestration snapshots; current commands here are grounded in the linked
workflow and installer sources.

The earlier edition's Drive/Notion consultation remains historical lineage in
Git. This update imports no external prose and claims no new native, browser,
operational or human-review result from documentation checks.

## Documentation rollback

Before merge, close the draft pull request or restore the prior blob on the
feature branch. After merge, revert the documentation commit or make a focused
forward correction. Do not rewrite shared history.

Rolling back this README changes no test, fixture, validator, workflow,
release, deployment, promotion, publication, correction, withdrawal, or
operational rollback state.

[Back to top](#top)

[wf-full]: ../../.github/workflows/full-python-suite.yml
[wf-browser]: ../../.github/workflows/maplibre-browser-runtime.yml
[wf-gate]: ../../.github/workflows/promotion-gate.yml
[wf-receipt]: ../../.github/workflows/promotion-receipt.yml
[wf-verification]: ../../.github/workflows/promotion-verification-execution.yml
[wf-cosign]: ../../.github/workflows/cosign-attestation-verification-plan.yml
[wf-timestamp]: ../../.github/workflows/signed-bundle-timestamp-evidence.yml
[wf-trust]: ../../.github/workflows/source-and-trust-projection-profiles.yml
[wf-dry-run]: ../../.github/workflows/release-dry-run.yml
[wf-rehearsal]: ../../.github/workflows/rollback-rehearsal.yml
[wf-drill]: ../../.github/workflows/rollback-drill.yml
[wf-readiness]: ../../.github/workflows/geospatial-carrier-readiness.yml
[wf-compatibility]: ../../.github/workflows/geoparquet-2-rc-compatibility-assessment.yml
[wf-strategy]: ../../.github/workflows/tile-delivery-strategy-assessment.yml
[wf-cog]: ../../.github/workflows/cog-native-probe.yml
[wf-cog-http]: ../../.github/workflows/cog-http-probe.yml
[wf-pyarrow]: ../../.github/workflows/geoparquet-2-rc-pyarrow-carrier-probe.yml
[wf-gdal-consumer]: ../../.github/workflows/geoparquet-2-rc-gdal-consumer-probe.yml
[wf-gdal-producer]: ../../.github/workflows/geoparquet-gdal-producer-probe.yml
[wf-pmtiles]: ../../.github/workflows/pmtiles-native-probe.yml
