<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/packages-maplibre-readme
title: packages/maplibre/ — MapLibre Package, Adapter, Distribution, and Compatibility Boundary
type: readme
version: v1.18
status: draft
owners: OWNER_TBD — Package steward · MapLibre adapter steward · Map-runtime steward · UI steward · Governed API steward · Contract steward · Schema steward · Policy steward · Security steward · Privacy/sensitivity reviewer · Dependency steward · Supply-chain steward · Validation steward · Release steward · Migration steward · CI steward · Docs steward
created: 2026-08-23
updated: 2026-12-22
policy_label: "public-doctrine; package-boundary; maplibre; renderer-adapter; exact-dependency-admitted; concrete-adapter-initial-slice; vite-worker-configured; bounded-browser-fixture-implemented; legacy-cdn-harness-retired; null-runtime-implemented; browser-readiness-hold; private-npm-package; workspace-enrolled; distribution-not-authorized; accepted-single-importer; accepted-renderer-family; renderer-downstream; fail-closed; no-truth-authority; no-publication-authority; rollback-aware"
current_path: packages/maplibre/README.md
owning_root: packages/
responsibility: Document current package metadata, accepted renderer-boundary ownership, dependency and distribution posture, consumer compatibility, and held concrete-renderer work without becoming runtime, policy, release, or publication authority.
truth_posture: CONFIRMED accepted ADR-0006 package-owned seam, accepted ADR-0007 renderer family, renderer-neutral MapRuntimePort, deterministic NullMapRuntime, exact maplibre-gl 6.9.0 package dependency and lock closure, package-owned MapLibreAdapter lifecycle/camera plus bounded inline rendered-feature selection projection, Vite worker configuration, package-local positive and fail-closed tests, closed performance-envelope machine schema with no-network fixtures/tests, bounded real-browser fixture evidence, Sites-derived Explorer fail-closed use of the package-owned NullMapRuntime, acquisition profile v14 structural HOLD with raw acquisition confined to packages/maplibre, and retired CDN/global performance acquisition / HOLD full Sites consumer capability migration, Explorer production activation, governed performance execution, authenticated browser, broader CSP, PMTiles, terrain, accessibility, visual parity, release, deployment, and publication evidence / CONFLICTED stale packages/maplibre-runtime references, seven permissive trust-output performance schemas, legacy apps/web workflow filter, and trust-shaped candidate builders under artifacts/perf / NEEDS VERIFICATION owners, license/provenance review, broader browser probes, performance authority, correction, and rollback
evidence_snapshot: "base main@b30210971c41073a9a2e36b5a0d7d451ef43d592; current bounded schema/fixture/test/workflow reconciliation on 2026-09-08; prior detailed snapshot remains in Git history"
related:
  - src/README.md
  - src/index.ts
  - package.json
  - ../README.md
  - ../geo/README.md
  - ../hashing/README.md
  - ../../package.json
  - ../../docs/doctrine/directory-rules.md
  - ../../docs/doctrine/map-first.md
  - ../../docs/architecture/maplibre.md
  - ../../docs/architecture/map-master/README.md
  - ../../docs/architecture/maplibre-master.md
  - ../../docs/architecture/map-shell.md
  - ../../docs/architecture/ui/MAP_RUNTIME_BOUNDARY.md
  - ../../docs/adr/ADR-0006-maplibre-boundary--only-maplibreadapter-imports-maplibre.md
  - "../../docs/adr/ADR-0007 — MapLibre GL JS Is the Sole Browser-Side Renderer.md"
  - ../../configs/maplibre/README.md
  - ../../apps/explorer-web/src/features/map_runtime/README.md
  - ../../tools/validators/maplibre/README.md
  - ../../tools/validators/maplibre/validate_perf_envelope.py
  - ../../tests/maplibre/README.md
  - ../../tests/fixtures/maplibre/README.md
  - ../../tests/fixtures/maplibre/perf-envelope/README.md
  - ../../tests/maplibre/test_perf_envelope_contract.py
  - ../../.github/workflows/maplibre-perf-governance.yml
  - ../../.github/workflows/schema-validation.yml
  - ../../tests/maplibre/test_legacy_perf_harness_retirement.py
  - ../../tools/validators/maplibre/assess_acquisition_inventory.py
  - ../../apps/explorer-web/tests/browser/maplibre-vite-adapter.spec.ts
  - ../../schemas/maplibre/perf-envelope.schema.json
  - ../../contracts/
  - ../../schemas/contracts/v1/
  - ../../policy/
  - ../../data/registry/
  - ../../data/catalog/
  - ../../data/published/
  - ../../data/receipts/
  - ../../data/proofs/
  - ../../release/
tags: [kfm, packages, maplibre, typescript, npm-workspace, renderer-adapter, map-runtime-port, source-descriptor, layer-descriptor, style-manifest, release-manifest, evidence-ref, negative-state, protocol-admission, plugin-admission, pmtiles, cog, performance, import-boundary, supply-chain, privacy, distribution, compatibility, migration, rollback]
notes:
  - "v1.18 aligns Vite 8.4.4 across the manifest, workspace override, lock and exact governance pin after Dependabot had moved only the manifest; Vitest stays at 5.1.2 and the readiness hold is unchanged."
  - "v1.17 aligns the proposed Vite 8.3.8 / Vitest 5.1.2 development update across the manifest, workspace override, lock and exact governance pins; runtime readiness and release authority remain held."
  - "This v1.7 checkpoint records the smallest dependency-closed Sites repair: direct acquisition is removed, the renderer-neutral shell uses NullMapRuntime, and full renderer capability migration remains held."
  - "The exact maplibre-gl 6.9.0 acquisition remains package-owned; profile v14 reports structural HOLD because renderer acquisition exists only in the accepted seam and no runtime authority is created."
  - "Repository implementation remains separate from accountable review and #2906 broader browser readiness; it does not admit plugins, protocols, sources, release, deployment, or publication."
  - "The renderer may consume only governed, released, public-safe artifacts. Descriptor validity, package installation, and successful visual rendering are not truth, evidence closure, policy approval, or release approval."
  - "Package release is a software-distribution event, not KFM map/data/claim publication."
[/KFM_META_BLOCK_V2] -->

<a id="top"></a>

# MapLibre Package, Adapter, Distribution, and Compatibility Boundary

`packages/maplibre/`

> Private npm workspace package at KFM's accepted renderer-adapter seam. Exact `maplibre-gl@6.9.0` with a pinned DEM retry patch, the first package-owned lifecycle/camera adapter, the Vite worker seam, and a bounded real-browser fixture are implemented while Explorer production activation, broader browser readiness, source/layer admission, distribution, release, deployment, and publication remain on hold.

![status](https://img.shields.io/badge/status-draft-yellow)
![version](https://img.shields.io/badge/version-v1.17-informational)
![maturity](https://img.shields.io/badge/maturity-initial__adapter-blue)
![package](https://img.shields.io/badge/package-%40kfm%2Fmaplibre-blue)
![distribution](https://img.shields.io/badge/distribution-private__not__authorized-critical)
![adapter](https://img.shields.io/badge/adapter-lifecycle__slice-blue)
![renderer](https://img.shields.io/badge/renderer-downstream-blue)
![authority](https://img.shields.io/badge/truth__authority-none-red)

**Quick links:** [Purpose](#purpose) · [Evidence](#status-and-evidence) · [Placement](#directory-rules-and-authority) · [Responsibilities](#package-responsibilities) · [Conflicts](#compatibility-and-implementation-conflicts) · [Tree](#confirmed-package-tree) · [Invariants](#keystone-invariants) · [Metadata](#package-metadata-and-workspace-boundary) · [Dependencies](#dependency-and-supply-chain-boundary) · [Distribution](#distribution-and-publishing-posture) · [API](#public-api-and-export-boundary) · [Consumers](#consumer-and-import-boundary) · [Runtime](#renderer-runtime-and-source-boundary) · [Descriptors](#descriptor-manifest-and-release-boundary) · [Plugins](#plugin-protocol-and-network-boundary) · [Security](#security-rights-sensitivity-and-privacy) · [Performance](#performance-tooling-boundary) · [Testing](#testing-build-and-ci) · [Compatibility](#versioning-compatibility-and-consumer-migration) · [Implementation](#smallest-sound-implementation-sequence) · [Done](#definition-of-done) · [Open](#verification-register) · [Rollback](#rollback-correction-deprecation-and-package-release)

> [!IMPORTANT]
> **This README is not supply-chain approval, runtime readiness, a plugin or endpoint allowlist, distribution authorization, schema, policy, release, deployment, or publication authority.** The exact dependency and bounded adapter/browser slices are implemented; accountable review and the remaining #2906 browser probes remain `HOLD` or `NEEDS VERIFICATION`.

> [!CAUTION]
> **MapLibre draws released artifacts; it does not decide what is true.** Package presence, installation, a valid descriptor, a successful render, a screenshot, a popup, a camera state, or a map feature property is never evidence closure, policy approval, review approval, release approval, or public truth by itself.

---

<a id="purpose"></a>

## Purpose

This README defines the package-level responsibility boundary for `packages/maplibre/`.

The package owns the reusable adapter boundary and may expand the software-distribution boundary that:

- exposes one KFM-shaped interface for browser-side map lifecycle and renderer operations;
- isolates approved MapLibre runtime imports behind an accepted adapter seam;
- packages deterministic descriptor compilation and explicitly bounded runtime effects;
- preserves manifest, evidence, policy, release, correction, withdrawal, and rollback references;
- prevents raw MapLibre handles, events, source objects, and style-runtime types from leaking into shared KFM contracts;
- centralizes approved plugin, protocol, worker, asset, and endpoint bindings;
- provides stable finite outcomes and reason codes for renderer admission and failure;
- offers a tested, versioned internal package for accepted consumers;
- makes dependency, build, browser, licensing, supply-chain, and rollback posture inspectable.

The package must not become:

- the source, layer, dataset, style, tile, plugin, endpoint, or rights registry;
- a lifecycle-data, catalog, published-artifact, receipt, proof, or release store;
- a schema, semantic contract, policy, evidence resolver, citation validator, or publication authority;
- a direct RAW, WORK, QUARANTINE, connector, canonical-store, database, object-store, graph-store, vector-store, or model-runtime client;
- an app shell, Evidence Drawer, Focus Mode, public API route, search surface, export surface, or AI answer surface;
- a client-side geoprivacy engine that substitutes style filters for upstream transformation;
- a general-purpose network or arbitrary URL loading library;
- a second renderer/runtime package parallel to an accepted adapter seam without an ADR and migration plan;
- a public npm distribution merely because it has a package name.

The merged [`src/README.md`](src/README.md) governs source placement, module decomposition, effect isolation, and adapter implementation rules. This package README governs package metadata, workspace enrollment, dependencies, build and export surfaces, consumers, versioning, distribution, compatibility, correction, deprecation, and software rollback.

[Back to top](#top)

---

<a id="status-and-evidence"></a>

## Status and evidence

| Surface | Status | Safe conclusion |
|---|---:|---|
| This README | **CONFIRMED v1.7 repair** | Records the package-only raw acquisition boundary, Sites NullMapRuntime fallback, and held full consumer capability migration. |
| `src/README.md` | **CONFIRMED v1.5** | The source envelope accurately records the bounded implementation, hosted browser fixture, retired legacy harness, and remaining performance hold. |
| `package.json` | **CONFIRMED admitted on current main** | Private `0.0.0` package with exact `maplibre-gl@6.9.0`, focused test scripts, explicit exports, and no publication authority. |
| Root workspace enrollment | **CONFIRMED** | Root `package.json` includes `packages/*`, so this folder is inside the npm workspace pattern. |
| Root generic commands | **CONFIRMED placeholders** | `lint`, `test`, and `build` only echo TODO messages; they do not prove package checks. |
| Root MapLibre commands | **REMOVED** | The root `maplibre:*` scripts, the legacy harness, and its render-diff, attestation, manifest, proof, correction, rollback, and failure-bundle builders were removed. |
| Root package manager and lockfile | **CONFIRMED** | Root metadata pins `pnpm@11.17.0` and Node `>=22.13 <23`; `pnpm-lock.yaml` records the exact dependency closure. This does not prove review, runtime readiness, or distribution authorization. |
| Package exports | **IMPLEMENTED / SPLIT** | The root facade exports the renderer-neutral port/null runtime; `@kfm/maplibre/adapter` exports the package-owned adapter without raw renderer types. |
| Renderer-neutral source modules | **IMPLEMENTED / BOUNDED** | `MapRuntimePort`, `NullMapRuntime`, serializable values, strict validators, finite states, reason codes, listeners, and disposal behavior exist. |
| Concrete renderer modules | **IMPLEMENTED / BOUNDED SLICE** | `MapLibreAdapter` owns inline-only style construction, camera synchronization, finite errors, teardown, and an optional bounded rendered-feature query that emits only validated renderer-neutral selections. Live source loading, plugin/protocol behavior, and evidence resolution remain outside the adapter. |
| Package dependencies | **CONFIRMED / EXACT / PACKAGE-OWNED** | `packages/maplibre/package.json` owns the accepted exact `maplibre-gl@6.9.0` declaration; both Explorer applications consume the renderer-neutral facade. Accountable review and broader supply-chain disposition remain separate. |
| Acquisition conformance | **STRUCTURAL HOLD / CONFORMING** | Profile v14 detects raw acquisition only in the accepted package seam. Sites renderer capabilities and runtime probes remain held. |
| Package consumers | **CONFIRMED / MIXED CAPABILITY** | Explorer Web uses explicit TypeScript/Vite aliases; the Sites Explorer imports the root facade and runs `NullMapRuntime` while full capability migration remains held. |
| Package-local tests | **IMPLEMENTED / FOCUSED** | Seven deterministic tests cover lifecycle/camera success, invalid container, construction/error, in-flight disposal, Vite worker ordering, and factory forwarding. |
| MapLibre test lane | **IMPLEMENTED / MIXED MATURITY** | Executable acquisition, v6-readiness, source-metadata, envelope-contract, scalar-negative, and harness-retirement tests exist; full performance and operational proof remain held. |
| MapLibre fixture lane | **IMPLEMENTED / MIXED MATURITY** | The envelope and source-metadata profiles have executable synthetic no-network fixtures; visual/runtime baseline lanes remain held. |
| ADR-0006 | **CONFIRMED accepted architecture / STRUCTURAL HOLD** | Raw renderer acquisition is confined to the package seam; the Sites-derived Explorer fail-closes through the root facade while full consumer capability migration remains held. |
| ADR-0007 | **CONFIRMED accepted architecture** | The selected renderer family is followed; plugins, protocols, browser readiness, and operations remain held. |
| Referenced runtime package | **NOT FOUND at named README path** | `packages/maplibre-runtime/README.md` remains unresolved architecture drift. |
| Performance harness | **RETIRED / FINITE HOLD** | The root command exits `3` before renderer, browser, network, source, screenshot, receipt, or artifact acquisition; retirement guards fail if legacy acquisition markers return. |
| Performance workflow | **CONFIRMED executable hold gate** | It runs nine deterministic scalar, retirement, and export checks plus strict envelope inventory checks without installing dependencies or a browser; performance, render, attestation, proof, release, correction, and rollback stages remain held. |
| Performance schema | **CONFIRMED closed config shape** | It validates the repository-owned v1 threshold configuration; it does not validate package APIs, observed benchmarks, descriptors, or admission contracts. |
| Package publication | **NOT AUTHORIZED** | `private: true` blocks normal npm publication intent; no internal artifact-distribution process is established. |

### Truth posture

**CONFIRMED**

- `packages/maplibre/` is under the shared `packages/` responsibility root.
- The package is enrolled by the root `packages/*` workspace pattern.
- The package name is `@kfm/maplibre`, version `0.0.0`, and `private: true`.
- The package manifest declares exact `maplibre-gl@6.9.0`, a package-local test script, module/type exports, and no publishing configuration.
- The source facade exports a renderer-neutral `MapRuntimePort` and deterministic `NullMapRuntime`.
- The paired source README records the TypeScript source-envelope boundary.
- Root generic `lint`, `test`, and `build` scripts are placeholders.
- Root package metadata pins pnpm and Node, and the repository carries `pnpm-lock.yaml`.
- The root MapLibre performance/proof scripts were removed; no root entry point emits performance or trust artifacts.
- ADR-0006 and ADR-0007 are accepted architecture decisions.
- MapLibre remains downstream of governed evidence, policy, review, release, correction, and rollback.
- The package-owned adapter, Vite worker seam, focused mocked tests, and bounded real-browser fixture are implemented; Explorer production composition and broader authenticated runtime proof remain unestablished.

**PROPOSED**

- Package metadata completion and internal distribution rules.
- Accountable review and broader license, provenance, vulnerability, and transitive-dependency disposition.
- An explicit export map and KFM-shaped API.
- Pure/effectful entry-point separation.
- Manifest-gated source/layer/style activation.
- Approved protocol/plugin registration.
- Dependency, license, vulnerability, provenance, and browser-compatibility gates.
- Package tests, import-boundary enforcement, consumer contract tests, and dedicated CI.
- Semantic versioning, consumer inventory, migration, deprecation, correction, and rollback.

**CONFLICTED**

- The prior helper-only blanket no-network wording versus the required effects of a browser renderer.
- Accepted `packages/maplibre/` ownership versus repeated references to absent `packages/maplibre-runtime/`.
- ADR-0007's accepted renderer family and implemented exact dependency versus still-unaccepted plugin, exception, and broader supply-chain mechanisms.
- Canonical versioned-family doctrine versus the transitional `schemas/maplibre/`
  lane, where the envelope configuration is closed but seven trust-output shapes
  remain permissive.
- `tests/maplibre/` versus `tests/packages/maplibre/` as the executable test home.
- The performance workflow retains a legacy `apps/web/**` filter alongside the confirmed `apps/explorer-web/**` consumer path.
- Bounded package/Explorer workflow coverage versus still-unproved broader browser, performance, and operational readiness.
- Performance proof artifacts under `artifacts/perf/` versus the Directory Rules limitation on trust-bearing content in `artifacts/`.
- Implemented bounded adapter/browser slices versus still-held production composition and source/layer/plugin behavior.

**UNKNOWN**

- Applicability of the root pnpm/lock profile to future dependency updates and package-specific builds.
- Accountable license, provenance, vulnerability, and transitive-dependency disposition for the exact MapLibre GL JS version.
- Module format, TypeScript config, bundler, output directories, source maps, tree-shaking, and browser targets.
- Long-term compatibility guarantees for the current explicit export names.
- Complete consumer inventory and deployment path beyond the bounded Explorer Web imports.
- Runtime ownership between package and app-local feature code.
- Protocol, plugin, worker, sprite, glyph, tile, and endpoint allowlists.
- Contract/schema/policy/release bindings.
- Build reproducibility, artifact provenance, SBOM, license review, vulnerability thresholds, and dependency update process.
- Test coverage, CI enforcement, release use, and operational health.

**NEEDS VERIFICATION**

- Named owners and reviewers.
- Accountable review and enforcement evidence for the accepted ADR-0006/0007 architecture.
- One canonical renderer/runtime package home.
- Package metadata, dependency, lockfile, export, build, and browser-support decisions.
- Import inventory and enforcement.
- Consumer inventory and migration plan.
- Contract, schema, policy, manifest, evidence, and release bindings.
- Hermetic tests and approved external-network test mode.
- Package-specific CI path filters and required checks.
- Internal distribution, deprecation, correction, and rollback automation.

[Back to top](#top)

---

<a id="directory-rules-and-authority"></a>

## Directory Rules and authority

`packages/maplibre/` is a sound package lane because `packages/` owns reusable implementation shared by apps, workers, pipelines, tools, and tests.

The responsibility split is:

| Concern | Owning home | Package relationship |
|---|---|---|
| Package metadata, dependencies, exports, versioning, distribution | `packages/maplibre/` | **This README's package-level boundary.** |
| Source layout and adapter implementation | `packages/maplibre/src/` | Governed by [`src/README.md`](src/README.md). |
| App-local map composition | `apps/explorer-web/` | Consumes the accepted adapter; does not own shared renderer dependency rules. |
| Shared UI components | `packages/ui/` | Renderer-agnostic unless an accepted interface requires otherwise. |
| Map architecture and ADRs | `docs/architecture/`, `docs/adr/` | Define intent and accepted decisions; docs do not prove implementation. |
| Semantic meaning | `contracts/` | Owns object semantics. |
| Machine shape | `schemas/contracts/v1/` | Owns accepted validation shape. |
| Policy and admission | `policy/` | Owns allow, deny, restrict, abstain, rights, sensitivity, and plugin decisions. |
| Source and layer registries | `data/registry/` | Owns authority metadata and declared source/layer identity. |
| Catalog records | `data/catalog/` | Owns governed discovery records. |
| Published artifacts | `data/published/` | Owns released public-safe map derivatives. |
| Receipts and proofs | `data/receipts/`, `data/proofs/` | Owns auditable process/evidence artifacts. |
| Release, correction, withdrawal, rollback | `release/` | Owns governed publication state transitions. |
| Validators | `tools/validators/maplibre/` | Checks declared rules; does not implement the renderer. |
| Executable tests and fixtures | Accepted `tests/` and fixture lanes | Prove behavior with synthetic public-safe inputs. |

> [!WARNING]
> Package code must not become a second schema, policy, registry, release, evidence, artifact, or application authority. Package convenience never outranks root ownership.

### Compatibility-root restraint

The package may reference generated build artifacts during local or CI execution, but canonical trust artifacts must remain in their owning roots. `artifacts/` may hold temporary build, QA, or workflow outputs only under the repository's compatibility-root rules.

A performance report, screenshot, package tarball, source map, bundle, or CI artifact does not become:

- a ReleaseManifest;
- a PromotionDecision;
- a ProofPack;
- an EvidenceBundle;
- a correction or rollback record;
- a published map artifact;
- proof that the package is safe for production.

[Back to top](#top)

---

<a id="package-responsibilities"></a>

## Package responsibilities

A mature `@kfm/maplibre` package may own:

| Responsibility | Required behavior |
|---|---|
| Workspace package identity | Declare stable internal name, version, privacy, package-manager expectations, and ownership. |
| Dependency declaration | Pin or constrain approved renderer, protocol, plugin, and build dependencies through reviewed metadata and lockfile policy. |
| Export surface | Expose only KFM-shaped types and operations; do not export raw MapLibre runtime handles as the general interface. |
| Build surface | Produce deterministic, reviewable outputs for accepted module and browser targets. |
| Runtime seam | Isolate permitted effectful renderer operations behind accepted entry points. |
| Descriptor compilation | Convert already-governed inputs into bounded renderer commands or candidates without redefining contracts. |
| Manifest gating | Require declared release/integrity/policy/evidence support before activation. |
| Protocol/plugin registration | Centralize approved bindings and deny undeclared versions or arbitrary registration. |
| Negative states | Preserve deterministic denied, restricted, abstained, stale, invalid, unavailable, unsigned, and rollback states. |
| Consumer compatibility | Publish API/version change notes, migration instructions, and deprecation windows for known consumers. |
| Supply-chain posture | Record licenses, provenance, vulnerabilities, transitive dependencies, integrity, and artifact metadata. |
| Software rollback | Make prior known-good package/build versions restorable without rewriting map/data release history. |

The package must not own:

- truth or claim determination;
- evidence closure or citation acceptance;
- policy decisions;
- source/layer release;
- sensitive-geometry transformation approval;
- registry mutation;
- public API responses;
- UI shell composition;
- map-data storage;
- direct AI/model results;
- data-release rollback.

[Back to top](#top)

---

<a id="compatibility-and-implementation-conflicts"></a>

## Compatibility and implementation conflicts

These conflicts must remain visible until accepted decisions resolve them.

### 1. Package seam versus runtime-package references

ADR-0006 accepts `packages/maplibre/` as the single runtime importer. Other docs still reference `packages/maplibre-runtime/`, whose README was not found.

**Required resolution:**

- apply the accepted `packages/maplibre/` ownership decision;
- record migration/retirement of conflicting references without creating another package;
- inventory all references;
- migrate consumers and docs;
- freeze the losing path;
- define compatibility and removal dates;
- avoid creating both implementations.

### 2. Pure helper language versus renderer effects

The old package README described no-network helpers. A browser renderer necessarily performs bounded effects: DOM/WebGL setup, workers, resource requests, protocol handling, image/glyph/sprite loads, event subscriptions, and cleanup.

**Required resolution:**

- preserve pure descriptor modules where possible;
- isolate effects behind explicit adapter entry points;
- require admitted endpoints/protocols/plugins;
- forbid arbitrary URL loading;
- test cleanup, cancellation, timeouts, and denial;
- avoid pretending the entire package is pure or no-network.

### 3. Retired root smoke harness and replacement performance gap

The former root harness acquired MapLibre GL JS 5.5.0, CSS, and glyphs from public CDNs outside `packages/maplibre/`. It is now retired: the command returns a finite exit-3 `WORKFLOW_HOLD`, and focused tests require both the hold text and absence of renderer/network acquisition markers.

**Current conformance boundary:**

- the retired entry point must remain inert unless a reviewed replacement closes its dependencies;
- the acquisition inventory must continue to fail closed if any consumer regresses to raw renderer acquisition outside the accepted package surface;
- a replacement needs the package-owned v6 runtime, deterministic local fixtures, meaningful thresholds and schemas, accepted QA artifact homes, browser execution authority, and reviewed performance evidence;
- examples, tests, and root scripts must not recreate a production bypass or external-CDN exception.

### 4. Accepted renderer family versus plugin governance

ADR-0007 accepts MapLibre GL JS as the sole normal browser-renderer family, and the core renderer is selected at exact `6.9.0`; plugin contracts, additional dependencies, policy decisions, supply-chain attestations, and broader runtime admission remain unaccepted.

**Required resolution:**

- preserve ADR-0007 while separately admitting exact dependencies and plugins;
- define `PluginAdmission`;
- assign contract/schema/policy homes;
- pin versions and integrity;
- review licenses and vulnerabilities;
- define capability and fallback behavior;
- preserve explicit unsupported and denied states.

### 5. Schema-home drift

MapLibre doctrine points to versioned canonical families; current performance
tooling validates the repository-owned configuration against a closed but
transitional `schemas/maplibre/perf-envelope.schema.json`.

**Required resolution:**

- decide whether the performance schema migrates or remains a declared compatibility surface;
- do not present configuration validity as package API or benchmark validation;
- avoid divergent definitions.

### 6. Test-home drift

`tests/maplibre/` exists as a proposed executable lane; package docs previously proposed `tests/packages/maplibre/`.

**Required resolution:**

- choose the accepted test home;
- document fixture separation;
- migrate or redirect the losing lane;
- update CI and CODEOWNERS;
- prevent duplicate, divergent suites.

### 7. App path and CI-filter drift

Architecture names `apps/explorer-web/`, and the performance workflow now watches both that consumer and `packages/maplibre/**`.

**Current boundary:**

- the canonical `apps/explorer-web/**` consumer and `packages/maplibre/**` are watched;
- the legacy `apps/web/**` filter remains and should be classified or removed through a workflow-focused change;
- bounded static and negative-path checks execute for package changes;
- browser and operational readiness still require separate evidence.

### 8. Software release versus map/data release

An npm package version, bundle, CI artifact, or internal registry entry is not a MapReleaseManifest or data publication decision.

**Required resolution:**

- keep software distribution metadata separate;
- link software versions into release records only when required;
- never infer public map release from package build success.

[Back to top](#top)

---

<a id="confirmed-package-tree"></a>

## Confirmed package tree

Current bounded evidence supports:

```text
packages/maplibre/
├── README.md
├── package.json
├── tests/
│   └── maplibre-adapter.test.ts
└── src/
    ├── README.md
    ├── index.ts
    ├── maplibre-adapter.ts
    ├── map-runtime-port.ts
    └── null-map-runtime.ts
```

Confirmed details:

- `package.json` declares a private ESM package, exact `maplibre-gl@6.9.0`, and a focused Vitest script.
- `src/index.ts` retains the renderer-neutral port/null-runtime facade; the explicit `./adapter` subpath contains the effectful adapter export.
- `src/maplibre-adapter.ts` owns the raw renderer import, empty-style initialization, camera state, finite failures, and teardown.
- `src/map-runtime-port.ts` owns KFM-shaped values, strict validators, finite states, and the consumer interface.
- `src/null-map-runtime.ts` supplies deterministic no-network behavior for migration and tests.
- `tests/maplibre-adapter.test.ts` supplies deterministic positive and fail-closed adapter coverage through a renderer mock.
- No accepted build output directory was established.
- No package-local TypeScript configuration, bundler configuration, changelog, license file, or build output is established.
- No `packages/maplibre-runtime/README.md` was found.

### Proposed mature tree

The following tree is **PROPOSED** and must not be created wholesale without accepted ownership, contracts, dependencies, and tests:

```text
packages/maplibre/
├── README.md
├── package.json
├── tsconfig.json
├── CHANGELOG.md
├── src/
│   ├── README.md
│   ├── index.ts
│   ├── public-types.ts
│   ├── pure/
│   │   ├── descriptors.ts
│   │   ├── manifests.ts
│   │   ├── negative-states.ts
│   │   └── validation-results.ts
│   └── runtime/
│       ├── adapter.ts
│       ├── lifecycle.ts
│       ├── layers.ts
│       ├── events.ts
│       ├── protocols.ts
│       ├── plugins.ts
│       └── resource-policy.ts
└── tests/ or accepted repository test lane
```

Every new file requires:

- an owning responsibility;
- an accepted caller or implementation stage;
- contract/schema/policy references where applicable;
- tests, including negative paths;
- import and effect classification;
- rollback and migration consideration;
- no duplicate authority.

[Back to top](#top)

---

<a id="keystone-invariants"></a>

## Keystone invariants

1. **Renderer downstream.** MapLibre never becomes truth, source, evidence, policy, review, release, citation, or AI authority.
2. **Released public-safe artifacts only.** Public runtime activation requires governed release posture appropriate to the surface.
3. **Verify before activation.** Source, layer, style, protocol, and plugin binding must fail closed when required support is absent or mismatched.
4. **Raw renderer types stay inside the seam.** Shared KFM contracts use KFM-shaped values.
5. **Pure and effectful code remain distinguishable.** Descriptor compilation must not hide ambient runtime behavior.
6. **No arbitrary network access.** Effectful runtime access is endpoint-, protocol-, manifest-, and policy-bound.
7. **Sensitive geometry is transformed upstream.** Style filters and client-side omission are not geoprivacy controls.
8. **Negative states are first-class.** Denial, restriction, abstention, staleness, withdrawal, invalidity, and rollback mismatch must not disappear into visual behavior.
9. **Package identity is not release identity.** Software versioning is separate from map/data/claim release.
10. **Package build is not publication.** A successful bundle or install does not authorize public use.
11. **Plugins are not admitted by documentation mention.** Admission requires accepted policy and supply-chain evidence.
12. **One canonical runtime home.** Parallel package implementations require an ADR and migration plan.
13. **Consumer changes are reversible.** Breaking API changes require inventory, migration, compatibility, and rollback.
14. **No hidden credentials.** Secrets and source credentials never enter committed package code, examples, fixtures, logs, or bundles.
15. **Auditability over convenience.** Imports, dependencies, effects, endpoints, and release bindings must be inspectable.

[Back to top](#top)

---

<a id="package-metadata-and-workspace-boundary"></a>

## Package metadata and workspace boundary

### Confirmed manifest

The package manifest currently establishes only:

```json
{
  "name": "@kfm/maplibre",
  "private": true,
  "version": "0.0.0"
}
```

Safe interpretation:

- the package has an intended internal name;
- npm publication is not intended in the current state;
- version `0.0.0` signals scaffold maturity;
- workspace discovery is supplied by root `packages/*`;
- nothing else about installability, exports, runtime, build, or dependencies is established.

### Required metadata before implementation use

A mature manifest should explicitly decide and test:

| Field or concern | Required decision |
|---|---|
| `name` | Stable internal distribution identity. |
| `version` | Versioning policy and release provenance. |
| `private` | Whether publication remains denied. |
| `type` | ESM/CommonJS posture. |
| `exports` | Public entry points and type conditions. |
| `types` | Type declaration location. |
| `files` | Allowed packaged files. |
| `sideEffects` | Accurate tree-shaking/effect declaration. |
| `engines` | Supported Node tooling version. |
| browser targets | Supported browser/runtime matrix. |
| scripts | Build, typecheck, lint, test, package, and clean commands. |
| dependencies | Runtime dependencies with approved ranges. |
| peer dependencies | Consumer-supplied runtime expectations, if any. |
| dev dependencies | Build/test-only tooling. |
| publish configuration | Keep absent or explicitly deny unless distribution is approved. |
| license | Package/software licensing posture. |
| repository metadata | Traceable source and issue location where useful. |

### Root workspace limitations

Root workspace membership does not prove:

- successful workspace installation;
- a package manager choice;
- a lockfile;
- dependency hoisting behavior;
- build ordering;
- package exports;
- consumer imports;
- type resolution;
- browser bundling;
- CI coverage.

The current root `lint`, `test`, and `build` scripts are placeholders. Package maturity must not be inferred from their names.

[Back to top](#top)

---

<a id="dependency-and-supply-chain-boundary"></a>

## Dependency and supply-chain boundary

This bounded package slice declares exact `maplibre-gl@6.9.0` in the accepted package manifest and records its lockfile integrity closure. A [pinned dependency patch](../../configs/dependency-patches/README.md#maplibre-gl-js-690-dem-recovery-stalls-after-a-failed-tile) repairs DEM retries after tile errors; the workspace and lockfile identify the patched package. Reports include the patch and installed-file hashes, so these observations describe patched 6.9.0. The patch documentation records the upstream comparison, source-map limitation and removal procedure. The Sites-derived Explorer now depends on the renderer-neutral package root and does not create a second raw renderer authority. Human dependency-admission review still requires:

1. accepted adapter/runtime ownership;
2. dependency purpose and import location;
3. exact or bounded version policy;
4. lockfile/package-manager decision;
5. license review;
6. source/provenance review;
7. vulnerability scanning;
8. transitive dependency inventory;
9. browser bundle impact;
10. worker/WASM/native asset handling;
11. CSP and endpoint implications;
12. plugin/protocol admission where applicable;
13. update and rollback procedure;
14. compatibility tests;
15. SBOM or equivalent software inventory for released builds where required.

### Dependency classes

| Class | Examples | Required posture |
|---|---|---|
| Core renderer | `maplibre-gl` | One exact `6.9.0` version is selected and the accepted package owns dependency authority; consumer runtime activation remains held. |
| Style/type support | style-spec packages | Keep renderer-specific types inside package boundary. |
| Protocols | PMTiles, COG, vector-text protocols | Explicit registration, endpoint controls, integrity, cleanup, and admission. |
| 3D/custom layers | three.js, 3D Tiles, glTF, lidar, deck.gl integrations | Per-version PluginAdmission, supply-chain review, capability tests, fallback state. |
| Build tooling | TypeScript, bundler, declarations | Reproducible and package-scoped; no undeclared global tooling. |
| Test tooling | DOM/WebGL mocks, browser harness | Hermetic by default; live-network mode explicit and isolated. |
| Validation helpers | schema or runtime validators | Do not duplicate semantic contract authority. |

### Lockfile posture

The root workspace pins `pnpm@11.17.0`, Node `>=22.13 <23`, and carries `pnpm-lock.yaml`. The exact renderer dependency and lock closure are implemented. Until accountable supply-chain review and the required Node 22 and hosted runtime validation settle:

- do not claim reproducible installation;
- do not claim deterministic dependency resolution;
- do not publish or promote package artifacts;
- do not rely on undeclared transitive availability;
- do not treat a local install as repository-wide proof.

### Supply-chain outputs

Software supply-chain evidence may include:

- dependency inventory;
- license report;
- vulnerability report;
- source provenance;
- build provenance;
- package checksum;
- SBOM;
- signed internal package artifact;
- browser bundle inventory.

These are software integrity artifacts. They do not replace KFM evidence, policy, map release, or publication records.

[Back to top](#top)

---

<a id="distribution-and-publishing-posture"></a>

## Distribution and publishing posture

### Current posture

**Distribution is not authorized.**

Evidence:

- `private: true`;
- version `0.0.0`;
- only the renderer-neutral root facade is exported;
- no build;
- no files list;
- one exact renderer dependency owned by the accepted package seam;
- focused package tests and a bounded browser fixture, but no broader authenticated browser probe packet;
- no consumer inventory;
- no package publication workflow;
- a bounded KFM-owned API with an initial lifecycle/camera adapter and no admitted source/layer/plugin/protocol API.

### Internal distribution, if later approved

An internal package artifact should require:

- accepted owners;
- accepted ADR and runtime home;
- completed manifest metadata;
- deterministic build;
- package contents inspection;
- declarations/typecheck;
- dependency and license review;
- vulnerability policy;
- test and compatibility evidence;
- package checksum/provenance;
- consumer inventory;
- changelog;
- rollback target;
- distribution location and retention policy;
- no secrets or environment-specific endpoints.

### Software distribution is not map publication

A package release:

- does not release a layer;
- does not publish PMTiles, COG, MVT, MLT, sprites, glyphs, styles, scenes, or screenshots;
- does not approve a plugin;
- does not satisfy map policy;
- does not create an EvidenceBundle;
- does not establish a public claim;
- does not supersede a MapReleaseManifest;
- does not authorize a public endpoint.

Any data/map release that depends on a package version should reference that version as implementation context while retaining independent release authority.

[Back to top](#top)

---

<a id="public-api-and-export-boundary"></a>

## Public API and export boundary

The package currently has no ratified API.

A future export surface should be:

- KFM-shaped;
- narrow;
- versioned;
- typed;
- renderer-agnostic above the adapter seam where practical;
- explicit about effects;
- explicit about finite outcomes;
- free of raw credentials and unrestricted URLs;
- covered by consumer contract tests.

### Proposed entry-point classes

| Entry point | Effect class | Possible responsibility |
|---|---:|---|
| package root | Mixed but controlled | Stable KFM-facing types and factory functions only. |
| `pure` entry point | Pure | Descriptor compilation, bounded validation results, negative-state values. |
| `runtime` entry point | Effectful | Adapter creation, lifecycle, source/layer binding, events, cleanup. |
| test helpers | Test-only | Synthetic factories and deterministic mocks; excluded from production export unless explicitly intended. |

### Raw renderer leakage denied

General consumers should not receive:

- `maplibregl.Map`;
- raw MapLibre event objects;
- arbitrary source/layer/style objects without KFM wrappers;
- raw WebGL contexts;
- internal workers;
- protocol registries;
- plugin instances;
- unrestricted URL callbacks.

Renderer-native escape hatches require:

- a named use case;
- accepted owner;
- bounded scope;
- security and compatibility review;
- tests;
- migration/rollback plan;
- documentation that they are not stable general API.

### Proposed finite package outcomes

These names are **PROPOSED**, not implemented:

- `READY`
- `ADDED`
- `REMOVED`
- `UPDATED`
- `DENIED`
- `RESTRICTED`
- `ABSTAINED`
- `UNRELEASED`
- `STALE`
- `WITHDRAWN`
- `INVALID_DESCRIPTOR`
- `INVALID_MANIFEST`
- `INTEGRITY_MISMATCH`
- `UNSIGNED`
- `ENDPOINT_DENIED`
- `UNSUPPORTED_SOURCE`
- `UNSUPPORTED_STYLE`
- `UNSUPPORTED_PLUGIN`
- `PROTOCOL_NOT_ADMITTED`
- `ROLLBACK_MISMATCH`
- `RESOURCE_LIMIT`
- `DEPENDENCY_UNAVAILABLE`
- `RUNTIME_ERROR`
- `DESTROYED`

Outcome names must align with accepted contracts and consumers before implementation.

[Back to top](#top)

---

<a id="consumer-and-import-boundary"></a>

## Consumer and import boundary

Explorer Web source and tests import the renderer-neutral `@kfm/maplibre` facade. That bounded consumer evidence does not prove a concrete renderer, deployment, or complete consumer inventory.

Before expanding consumer use, complete the consumer inventory with:

- repository path;
- owner;
- import entry point;
- runtime environment;
- browser/support requirements;
- capabilities used;
- expected finite outcomes;
- error/negative-state handling;
- policy/release dependencies;
- migration contact;
- rollback behavior.

### Accepted import law; enforcement remains partial

- only `@kfm/maplibre` implementation code may import approved MapLibre runtime packages;
- apps and shared UI import the KFM-shaped package surface;
- tests outside the package use test adapters or accepted exception boundaries;
- scripts/examples are included in enforcement or explicitly classified;
- direct CDN script loading is denied except for documented, isolated test exceptions.

### Import enforcement

Potential enforcement mechanisms include:

- ESLint `no-restricted-imports`;
- dependency-cruiser;
- custom repository validator;
- workspace dependency checks;
- code search in CI;
- bundler dependency inspection;
- consumer contract tests.

The selected mechanism must:

- cover TypeScript and JavaScript;
- cover apps, packages, scripts, examples, tests, and viewer templates as intended;
- distinguish accepted package-local imports from violations;
- emit deterministic failures;
- be required in CI;
- produce reviewable evidence.

### Consumer obligations

Consumers must:

- pass governed descriptors and release-aware inputs;
- handle denied, abstained, stale, unavailable, withdrawn, and rollback states;
- avoid treating feature properties or render success as evidence;
- preserve accessibility and non-map alternatives;
- avoid direct registry/store/model access;
- destroy adapters and unsubscribe listeners;
- avoid logging sensitive payloads;
- follow version and migration policy.

[Back to top](#top)

---

<a id="renderer-runtime-and-source-boundary"></a>

## Renderer runtime and source boundary

The source-level rules live in [`src/README.md`](src/README.md). Package-level decisions must support that boundary.

### Pure/effect split

| Concern | Preferred class | Rule |
|---|---:|---|
| Descriptor candidate construction | Pure | Explicit inputs, deterministic output, no network or ambient state. |
| Local shape/result validation | Pure | Contract/schema-aligned, finite outcomes, no authority inflation. |
| Negative-state values | Pure | Preserve reason, refs, and current posture. |
| Adapter creation | Effectful | DOM/WebGL/browser capability checks and explicit cleanup. |
| Source/layer activation | Effectful | Manifest, policy, release, endpoint, and integrity gated. |
| Protocol/plugin registration | Effectful | Central, idempotent, admitted, version-pinned, reversible. |
| Event subscription | Effectful | Translate to KFM-shaped candidates; no raw event leakage. |
| Resource loading | Effectful | Endpoint/manifest/CSP bounded; no arbitrary fetch. |
| Destruction | Effectful | Remove listeners, workers, protocols, controls, and map resources. |

### Package/source delegation

| Package root owns | Source envelope owns |
|---|---|
| Package name and version | Module placement |
| Dependencies and lockfile posture | Import direction |
| Build, exports, declarations | Pure/effect separation |
| Browser/module targets | Adapter implementation |
| Package test commands | Runtime lifecycle |
| Consumer compatibility | Descriptor compilation |
| Distribution and artifact provenance | Event translation |
| Deprecation and package rollback | Protocol/plugin implementation |

Neither surface owns contracts, schemas, policy, data release, or public truth.

[Back to top](#top)

---

<a id="descriptor-manifest-and-release-boundary"></a>

## Descriptor, manifest, and release boundary

The package may consume accepted, validated objects or references. It must not invent their meaning.

Potential governed inputs include:

- LayerDescriptor or LayerManifest;
- StyleManifest;
- TileArtifactManifest;
- KFMGeoManifest;
- MapReleaseManifest;
- ReleaseManifest or PromotionDecision refs;
- EvidenceRef and EvidenceBundle refs;
- PolicyDecision and obligations;
- rights and sensitivity posture;
- correction, supersession, withdrawal, and rollback refs;
- camera/time/view context;
- artifact hashes and integrity metadata.

### Verify-before-activation

Before an effectful operation adds or updates a source, layer, style, terrain, protocol, or plugin, the adapter should fail closed when required support is:

- missing;
- malformed;
- unsupported;
- unreleased;
- stale;
- withdrawn;
- correction-pending;
- rollback-mismatched;
- unsigned where signatures are required;
- integrity-mismatched;
- endpoint-denied;
- policy-denied;
- rights-incompatible;
- sensitivity-unsafe;
- incompatible with accepted browser/runtime capabilities.

### What local validation means

A locally valid descriptor means only that:

- required local fields and refs are present;
- values conform to an accepted profile;
- the package can safely proceed to the next governed check.

It does not mean:

- the source is authoritative;
- evidence is sufficient;
- the layer is public;
- rights are cleared;
- sensitivity is resolved;
- release is approved;
- the rendered representation is accurate for every use;
- the map is safe for operational action.

[Back to top](#top)

---

<a id="plugin-protocol-and-network-boundary"></a>

## Plugin, protocol, and network boundary

### Default posture

- No arbitrary URL acceptance.
- No implicit plugin discovery.
- No runtime registration from user-controlled strings.
- No unpinned CDN runtime dependencies in production.
- No credentials in source URLs, logs, bundles, or fixtures.
- No source activation without admitted endpoint and release posture.
- No silent fallback to a less-governed source.

### Plugin admission

A plugin's mention in ADR-0007 or architecture documentation is not admission.

Per-plugin admission should include:

- package and version;
- capability;
- license;
- source/provenance;
- vulnerability posture;
- transitive dependencies;
- bundle and performance impact;
- browser compatibility;
- worker/WASM/native assets;
- endpoint behavior;
- data/sensitivity impact;
- policy decision;
- manifest representation;
- tests and rollback.

### Protocol registration

PMTiles, COG, vector-text, custom URL, 3D tile, lidar, or other protocols require:

- one central registration point;
- idempotent setup;
- deterministic conflict handling;
- explicit cleanup where supported;
- admitted URL schemes;
- endpoint allowlists or resolver interfaces;
- request timeouts, cancellation, and limits;
- integrity and release checks;
- negative-state mapping;
- no credential leakage.

### Network classes

| Class | Default | Example |
|---|---:|---|
| Local pure tests | **DENY network** | Descriptor unit tests. |
| Hermetic browser tests | **Local fixture server only** | Synthetic tiles/styles/glyphs. |
| Review-only live integration | Explicit opt-in | Approved external compatibility check. |
| Production runtime | Governed allowlist/resolver | Released tiles, sprites, glyphs, APIs. |
| Arbitrary user URL | **DENY** | Unreviewed TileJSON or plugin endpoint. |
| RAW/WORK/QUARANTINE/internal store | **DENY public client** | Direct lifecycle/store access. |

### CSP and browser security

Before production use, verify:

- script, worker, image, font, and connect-src requirements;
- no `unsafe-eval` dependency without accepted exception;
- worker URL strategy;
- cross-origin and credential behavior;
- referrer policy;
- integrity/pinning for static assets;
- error redaction;
- denial of dangerous schemes;
- browser memory and resource limits.

[Back to top](#top)

---

<a id="security-rights-sensitivity-and-privacy"></a>

## Security, rights, sensitivity, and privacy

The package must fail closed when rendering could expose:

- living-person data;
- private property or ownership detail;
- DNA/genomic or kinship information;
- precise rare-species locations;
- archaeology or cultural-sensitive locations;
- critical infrastructure;
- protected ecological resources;
- source credentials or private endpoints;
- unreleased or embargoed data.

### Sensitive geometry rule

Sensitive geometry must be transformed upstream through governed:

- generalization;
- aggregation;
- jitter;
- omission;
- delayed release;
- staged access;
- denial.

Client-side style filters, opacity, hidden layers, zoom conditions, or disabled popups do not remove sensitive coordinates from delivered tiles or source data and therefore do not satisfy geoprivacy.

### Logging and diagnostics

Logs and telemetry must not record unrestricted:

- full feature payloads;
- exact sensitive coordinates;
- credentials;
- signed URLs;
- private endpoints;
- raw evidence objects;
- living-person identifiers;
- user-generated sensitive map context.

Prefer:

- stable reason codes;
- redacted IDs;
- bounded counters;
- coarse performance metrics;
- package/build version;
- capability state;
- release reference where public-safe;
- correlation IDs that are non-secret and policy-safe.

### Resource bounds

Define and test limits for:

- maximum sources and layers;
- style size and expression complexity;
- tile/cache memory;
- concurrent requests;
- request duration and retry count;
- event subscriber count;
- feature-query result size;
- plugin count;
- worker count;
- image/sprite/glyph sizes;
- 3D asset and point-cloud budgets;
- adapter initialization and cleanup time.

Resource exhaustion must produce explicit, recoverable outcomes rather than silent degradation or unsafe fallback.

[Back to top](#top)

---

<a id="performance-tooling-boundary"></a>

## Performance tooling boundary

Repository-root MapLibre performance tooling is **adjacent evidence**, not package implementation proof.

Confirmed tooling includes:

- root npm scripts;
- root browser or screenshot development dependencies (removed with the legacy harness);
- a retired smoke-performance entry point that returns a finite hold;
- a performance-envelope config;
- validators;
- render-diff and proof-building scripts;
- a dedicated workflow;
- temporary artifacts under `artifacts/perf/`.

### What performance tooling can prove

When successfully executed and reviewed, it may support claims about:

- scenario load and idle timing;
- frame-time distributions;
- render-diff behavior;
- threshold checks;
- fixture compatibility;
- workflow artifact production.

### What it does not prove

It does not by itself prove:

- `@kfm/maplibre` is imported;
- the package builds or installs;
- ADR-0006 is enforced;
- descriptors are contract/schema aligned;
- plugins are admitted;
- endpoints are production-safe;
- sensitive geometry is protected;
- evidence/policy/release gates are wired;
- package API compatibility;
- public runtime readiness.

### Current drift

- the workflow watches the package and confirmed Explorer consumer but remains a bounded static/negative-path gate;
- the former public-CDN harness is retired and regression-guarded; performance execution remains `NOT_RUN`;
- the envelope machine schema is closed, while canonical placement and benchmark semantics remain held;
- trust-like outputs use `artifacts/perf/`;
- package use is established only for the bounded adapter and browser fixture, not production composition.

The package README records these remaining boundaries without treating the workflow or fixture as production proof.

[Back to top](#top)

---

<a id="testing-build-and-ci"></a>

## Testing, build, and CI

### Development tools agree on the installed version

The December 1 dependency proposal selected Vite 8.3.8 and Vitest 5.1.2 in the
package manifest, but the workspace override still forced Vite 8.3.3. A frozen
install succeeded with that override; the browser suite then rejected the
installed-versus-declared mismatch in its setup hook, before running any of its
eleven scenarios. The governance lane independently rejected the changed tool
pins. The repair aligned all four controls.

The same mismatch returned in December: Dependabot moved only the manifest, in steps
up to Vite 8.4.4, while the override, lock and governance pin stayed at 8.3.8. The
December 22 change moves those three to match. Current values:

| Control | Vite | Vitest | Purpose |
| --- | --- | --- | --- |
| Package manifest | 8.4.4 | 5.1.2 | Declares the exact development tools. |
| Workspace override | 8.4.4 | No override | Keeps Vite's direct and transitive selection consistent. |
| Frozen lock importer | 8.4.4 | 5.1.2 | Records the resolved dependency graph and peer identities. |
| Performance-governance gate | 8.4.4 | 5.1.2 | Requires these exact pins and retains the renderer-patch and readiness checks. |

For a later tool update, reconcile the manifest, applicable override, lock,
governance pins and this table together. Qualify the candidate with the existing
fresh/offline install tests, production exclusion, patched-picomatch regressions
and real-browser workflow. A successful frozen install alone does not prove
that an override selected the version declared by the package. The browser
setup assertion remains in force; exact-candidate CI is the execution evidence.
This development-tool update does not change the selected renderer or its
readiness hold.

### Bounded real-browser probes — 2026-11-30

The [browser workflow](../../.github/workflows/maplibre-browser-runtime.yml) runs
eleven real-browser scenarios across ten of #2906's required probe families. It
builds the package-owned Vite adapter plus direct-renderer data/query/style,
query-churn, image-source, synthetic terrain and PMTiles vector fixtures and serves their assets over loopback. Most
cases use headless Chrome; the parity case also runs headed Chrome under Xvfb,
with ANGLE SwiftShader in both modes. Startup, data and churn fixtures load the real emitted worker;
the image fixture generates decoded synthetic images in the browser.
Chrome's sandbox remains enabled. A missing or unusable browser fails the run.
Vite 8.4.4 is the exact development dependency selected by the aligned workspace
lock graph above. PMTiles 4.5.0 (BSD-3-Clause) is an exact test-only dependency with
fflate 0.8.3 locked transitively. The governance lane checks these direct pins
alongside Vitest; the package compatibility lane verifies fresh offline installs
and excludes Vite, Vitest and PMTiles from a production install.

```mermaid
flowchart TD
    A[Synthetic inline fixture] --> B[Package-owned Vite adapter]
    B --> C{WebGL2 available?}
    C -->|No| D[Finite ERROR before worker startup]
    C -->|Yes| E{Worker allowed by CSP?}
    E -->|Same origin allowed| F[Emitted worker loads and adapter becomes READY]
    E -->|Worker denied| G[Policy violation and finite ERROR]
    D --> H[Dispose and verify canvas cleanup]
    F --> H
    G --> H
```

| Scenario | Required observation |
| --- | --- |
| Same-origin worker | WebGL2 exists; the emitted worker is served; the inline source loads; the adapter becomes `READY`. |
| Browser WebGL disabled | The browser reports no WebGL2; initialization rejects with a finite adapter error; no renderer worker starts. |
| `worker-src 'none'` | WebGL2 still exists; the browser records an actual worker CSP violation; initialization settles into `ERROR`. |
| GeoJSON `setData` | Moving, replacing, clearing and restoring data updates visible IDs, locations and properties without stale results. |
| `queryRenderedFeatures` | Point/box, layer and property filters agree with rendered visibility; hidden, style-filtered and out-of-view features are excluded. |
| Style expressions | `match`, missing-property `coalesce` and revision-driven `case` produce expected center colors; invalid input preserves the previous expression and pixels; a subsequent valid color renders. |
| Image-source lifecycle | ImageData, canvas and bitmap inputs render through repeated image-source updates; measured cycles balance observed texture creation/deletion and return to the warm-up baseline after removal. |
| Multi-tile query churn | Thirty concurrent source-replacement and pan/zoom phases record native frames and source/tile events; transition queries contain only declared previous/current generations and settled queries contain exactly the independently expected new identities. |
| Headed/headless canvas parity | Two actual Chrome modes produce identical complete RGBA canvas frames and rendered-query identities at eight controlled checkpoints; native launch flags and user agents verify that the modes differ. |
| Terrain/DEM lifecycle | Two fixed synthetic Terrarium PNGs drive elevation/exaggeration, camera/source/style changes, an actual tile-load error, recovery, disable/re-enable and disposal. |
| PMTiles vector loading | Local byte ranges load real MVT features; camera changes, archive replacement/empty results, malformed/503 failures and same-source recovery preserve declared identities, geometry and pixels. |

Every scenario checks for uncaught page exceptions and verifies disposal removes
the renderer canvas. Startup cases import the adapter seam. Direct-renderer
fixtures use public APIs inside the owning package's tests; the
application runtime port gains no source-mutation or raw-renderer interface.
All coordinates and properties are synthetic; no provider or released data is
requested. Updates wait for both the source promise and the renderer's `idle`
event, with a bounded deadline, before checking what is visible.

```mermaid
flowchart LR
    A[Original: IDs 101 and 202] --> B[Move 101 and change its revision]
    B --> C[Replace 101 with 303]
    C --> D[Clear: no rendered features]
    D --> E[Restore: original IDs and properties]
```

The query case also checks topmost-layer ordering, camera departure/return and
style-filter changes. Each checkpoint retains its actual query results and a
screenshot. It is a short deterministic journey, not a long-session tile-churn
test or an Evidence Drawer integration test.

The style case samples four pixels at fixed synthetic feature centers and empty
locations after each update settles. The style and image-source cases enable
`canvasContextAttributes.preserveDrawingBuffer`; pixel sampling reads the canvas's default
read framebuffer and restores the previous binding. Each sample must have alpha
255 and RGB channels within **2** of the declared expected color. The raw RGBA,
expected values, coordinates, context attributes and WebGL error code are kept
with the checkpoint. This tests selected expression behavior, not image-wide
pixel parity, antialiasing edges or text rendering.

```mermaid
flowchart LR
    A[Literal baseline] --> B[Category match]
    B --> C[Missing-property fallback]
    C --> D[Revision expression + data move]
    D --> E[Invalid expression rejected; prior paint retained]
    E --> F[Valid color renders again]
```

Invalid input must emit exactly one validation error naming the paint property
and invalid expression. The recovery checkpoint and disposal must retain that
same error journal, without additional renderer errors. The other cases require
an empty renderer error journal where applicable.

The image-source case runs **three warm-up cycles, then 36 measured cycles**
(twelve each using native `ImageData`, `HTMLCanvasElement` and `ImageBitmap`
inputs). Every cycle displays red 16×16 pixels, resizes to green 32×32, restores
blue 16×16, and removes the layer/source. Each measured cycle holds the final
live image for at least one second: at least 36 seconds of holds in total.
Center pixels must match those three colors and the background after removal,
using the same RGB tolerance of 2 and alpha 255. Fixture dimensions, raw RGBA
hashes and actual input constructor names are recorded.

```mermaid
flowchart LR
    A[Red 16×16 image] --> B[Green 32×32 replacement]
    B --> C[Blue 16×16 replacement]
    C --> D[Hold live image at least one second]
    D --> E[Remove layer and source]
    E --> F[Background restored; texture counts return to baseline]
    F --> A
```

Test-only wrappers observe native texture creation/deletion on the map's own
WebGL2 context after initial load. Warm-ups establish the recorded baseline.
Every measured cycle must create actual observed textures, delete the same
number, and restore the baseline active/live counts. Deleted handles must no
longer be valid WebGL textures. Caller-owned bitmaps close after replacement or
removal; all 39 created bitmaps must be closed and have zero dimensions. Teardown
checks handle invalidation and restores the original context methods.

The report retains every cycle's colors, counts, duration and errors; screenshots
cover the first and last three measured cleanup checkpoints. These are **texture
API lifetime observations**, not physical GPU memory measurements. Dedicated
`CanvasSource`/`VideoSource` lifecycles, longer sessions and hardware/device
coverage remain open; the canvas input here passes through an image source.

The **multi-tile query churn** case uses a 357-point synthetic GeoJSON grid,
five repetitions of six fixed camera targets at zooms 3–5, and a new feature
generation for each of 30 source replacements. Source replacement and a
180 ms camera animation begin together. Queries are sampled immediately and
on real renderer frames until idle; only the declared previous/current
generations may appear during that transition. After idle, an independent
Mercator calculation in the Node test determines the exact feature identities
inside a centered query box and the point selected at its center. Retired
generations must be absent. Duplicate tile copies are recorded, while identity
comparisons use unique IDs, consistent with rendered-query tile semantics.

Native `sourcedata`/`sourcedataloading` events must establish at least eight
distinct tiles across at least three tile zooms. The report retains their public
tile coordinates, all sampled query identities, actual frame counts, elapsed
time and settled expectations. Each phase has an eight-second idle deadline,
a 96-frame budget and a 256-source-event budget; any dropped observation fails
the case. Five cycle-end screenshots are optional artifact context. This is
bounded synthetic GeoJSON tile churn, not remote vector/PMTiles loading,
hours-long sessions, a performance threshold or an application Evidence Drawer
stability claim. The readiness classifier remains unchanged.

The **headed/headless parity** case launches two fresh Chrome profiles from the
same binary, using the same 900×700 viewport, DPR 1, language, timezone, WebGL
renderer and inline fixture. It verifies Chrome's actual command-line mode and
native user agent; it does not emulate a headed browser by changing a user-agent
string. Linux uses the runner's existing Xvfb installation with TCP listening
disabled. The report records the actual image, Xvfb package version, display,
rendering flags and viewport. Missing Xvfb/xauth or an unusable Chrome fails;
there is no headless-only fallback or sandbox relaxation.

```mermaid
flowchart LR
    F["Same synthetic data, paint and camera sequence"] --> H["Headless Chrome<br/>fresh profile"]
    F --> X["Headed Chrome under Xvfb<br/>fresh profile"]
    H --> C["Eight complete canvas frames<br/>and rendered-query results"]
    X --> C
    C --> V["Exact RGBA byte comparison<br/>matching feature identities"]
```

Checkpoints are initial, moved, replaced, cleared, restored, paint change,
camera departure and camera return. Each canvas is 640×360, so eight pairs
compare **1,843,200 pixels with zero channel tolerance**. Query comparisons bind
IDs, properties and geometry without assuming within-layer enumeration order.
Independent expected IDs, opaque background/foreground checks and required
frame changes reject matching blank or unresponsive scenes. Restoring inputs
must restore the frame. Replacing an ID while keeping geometry/paint must leave
the image unchanged but change the query identity, illustrating why pixels are
not evidence identity.

Raw `.rgba` files use `RGBA8-bottom-left` row order; their dimensions and hashes
are recorded alongside optional context screenshots. The report contains hashes
and counts, not base64 frame payloads. Full-frame reads preserve the renderer's
read-framebuffer binding and reject canvases above 1,048,576 pixels. This is a
controlled software-rendered comparison, not an approved golden-image baseline,
DOM/widget comparison, physical-display check, manual interaction journey or
complete `visual_pixel_diff` qualification. All twelve readiness slots remain
separate from these execution observations.

The **terrain/DEM lifecycle** case uses two committed 256×256 PNGs, described and
hashed in [terrain-tiles.json](./tests/browser-fixture/terrain-tiles.json). They
are synthetic z=0 XYZ tiles: columns 0–127 and 128–255 have different constant
test heights. Terrarium decoding is `R × 256 + G + B / 256 − 32768`; alpha is
255, and the files contain only IHDR, IDAT and IEND chunks. They represent no
real location, vertical datum or source observation. Vite emits them as separate
assets; native HTTP responses must match the committed PNG hashes.

```mermaid
flowchart LR
    A["Fixed synthetic PNGs<br/>declared heights + digests"] --> B["Native DEM loading<br/>1× and 2× display height"]
    B --> C["Camera, tile replacement<br/>and style replacement"]
    C --> D["Intentional HTTP 503<br/>record finite tile error"]
    D --> E["Restore valid tiles<br/>disable and re-enable"]
    E --> F["Remove map<br/>inspect texture lifetime"]
```

Four query coordinates sit safely inside the two constant-height regions, away
from their boundary. The sequence asserts these **synthetic display heights**:

| Checkpoint | Left / right height | Meaning |
| --- | --- | --- |
| Initial flat map | `null` / `null` | Terrain is absent. |
| Base tile, 1× | 1,000 / 4,000 | Declared test heights load. |
| Base tile, 2×; camera change | 2,000 / 8,000 | `queryTerrainElevation` includes display exaggeration. |
| Replacement tile, 2× | 4,000 / 12,000 | Cached base heights must be replaced. |
| Replacement style, 1× | 2,000 / 6,000 | Style replacement restores its declared terrain configuration. |
| Failed tile request | No accepted height | HTTP 503 and the native DEM error are required; any fallback number is diagnostic only. |
| Recovery; later re-enable | 1,000 / 4,000 | Valid base data renders again. |
| Disabled terrain/source | `null` / `null` | Removed terrain cannot supply a display height. |

There are 28 numeric comparisons at 0.01 metre tolerance and eight required
`null` results. These renderer values are distinct from the package's separate
fixture-only source-elevation decoder, which deliberately excludes display
exaggeration. Neither test authenticates a real-world elevation claim.

Healthy checkpoints require loaded tiles, the four expected marker IDs, actual
colored marker pixels, no unexpected renderer errors and a live WebGL2 context.
Nine full canvas frames, hashes and context screenshots are retained; camera
and style changes must change the frame. This is not an approved terrain-shape
or color-management baseline. Native source/tile/terrain events and frame times
are bounded to 256/32 events and 512 frames, with at most 16 intentional errors;
overflow fails. Only the declared 503 is allowed, and recovery must introduce no
new error. The original case failed on upstream 6.9.0: after the 503, a valid
HTTP 200 was fetched but an existing worker actor caused the DEM decode to be
skipped. The pinned retry patch lets that tile leave `loading` and restores the
base heights on the same source. The recovery assertions are unchanged.

Texture observation starts on the actual context before DEM activation. Counts
are retained at each checkpoint; after map disposal no observed handle may
remain live, and the observation methods must be restored. Native deletion and
context invalidation are distinguished. This is a finite WebGL API-lifetime
check, not physical GPU memory reclamation or a frame-rate threshold. Broader
encodings, nodata/void behavior, terrain shapes, long sessions and device
coverage remain separate qualification work.

The **PMTiles vector lifecycle** case uses four committed archives, described in
[pmtiles-archives.json](./tests/browser-fixture/pmtiles-archives.json). The
[standard-library generator](./tests/browser-fixture/generate-pmtiles.py) creates
PMTiles v3 headers/directories and uncompressed MVT point geometry; it downloads
no data. Package tests decode those bytes independently with the pinned PMTiles
reader and the renderer's actual protobuf/vector-tile parsers.

```mermaid
flowchart LR
    A["Header + root<br/>bytes 0–16383"] --> B["Metadata range<br/>markers source layer"]
    B --> C["Tile range<br/>starts at byte 32768"]
    C --> D["Native worker decode<br/>known IDs + geometry"]
    D --> E["Rendered circles<br/>query + canvas checks"]
    E --> F["Replace / empty / fail<br/>recover same source"]
```

Tile bytes start beyond the reader's initial 16 KiB request, so a whole-file
shortcut cannot satisfy the test. The loopback server records request ranges,
HTTP 206 responses, strong ETags and SHA-256 digests for both the archive and
each served range. Metadata and tile ranges must match the declared offsets
and bytes. The helper rejects unsupported or unsatisfiable ranges with 416;
package tests cover partial reads, EOF clamping and rejected range forms.

| Archive state | Required result |
| --- | --- |
| Base | Rendered/source IDs `101, 202`; blue markers appear. The distant sentinel `909` is outside the loaded overzoomed tiles. |
| Replacement | Rendered/source IDs `202, 303`; new geometry/properties and orange markers replace the prior archive. Sentinel `919` is outside the loaded tiles. |
| Empty directory | No tile-byte request, no features, no renderer error and a completely background-colored canvas. |
| Malformed magic / HTTP 503 | Exact finite source error; any retained features are diagnostic and cannot represent successful loading. |
| Recovery | The same `VectorTileSource` returns the original features and identical base canvas after each error. |

MapLibre 6.9 slices the z0 vector archive into the four z3 tiles covering these
camera views. Native tile events must identify that exact coverage; a source
query describes loaded tiles, not every feature in the archive. The independent
parser tests verify all three features in each nonempty archive, including the
distant sentinels. Native rendered/source queries must agree with the declared IDs, properties and
quantized MVT coordinates within `1e-9` degrees. Eight full canvas frames, bounded
native source/tile/frame observations and exact range responses are retained.
The case uses public `setUrl`, then removes the map and calls `removeProtocol`
on disposal. The package runtime gains no protocol registration or source API.
This advances the bounded loading slice of #2906/#3374; compressed archives,
leaf directories, multi-zoom/large archives, changing ETags, cache eviction,
range failures mid-tile and real-source/cross-engine acceptance remain open.

From the repository root, using the supported Node 22 toolchain and the pinned
pnpm version, run the browser suite under Xvfb on Linux:

```sh
pnpm install --frozen-lockfile
pnpm --filter @kfm/maplibre test
KFM_TEST_CHROME=google-chrome xvfb-run --auto-servernum \
  --server-args="-screen 0 1280x1024x24 -nolisten tcp" \
  pnpm --filter @kfm/maplibre test:browser
```

Set `KFM_MAPLIBRE_BROWSER_ARTIFACTS` to a directory outside the checkout to retain
`browser-observations.json` and screenshots. The workflow does this automatically,
including failure observations when available, with a 14-day artifact retention.
The JSON records the Git commit/tree and clean-checkout flag, source and lock
hashes, built asset hashes, actual Node/browser versions, installed renderer/Vite/PMTiles
versions (including the resolved style-spec), runner details and per-scenario
outcomes. Logs also contain a `KFM_MAPLIBRE_OBSERVATIONS` diagnostic with the
report and its SHA-256. Node's TAP reporter escapes backslashes/hash characters
and can split large reports across diagnostic lines. The extraction helper joins
those chunks before decoding, verifies the digest, and rejects truncated,
ambiguous or altered packets:

```sh
node packages/maplibre/tests/browser-report.mjs /path/to/job.log /path/to/browser-observations.json
```

An existing output must already match; the helper will not overwrite different
bytes. This verifies report reconstruction, not CI provenance or acceptance.
CI retains the raw TAP log and checks that its reconstructed report is
byte-identical to the directly saved JSON artifact.
A dirty local run remains
labelled dirty. Record artifact identities with the exact tested commit when
reviewing a candidate; an expired CI artifact is not retained evidence.

These observations cover **software-rendered startup, synthetic data/query/style behavior, bounded multi-tile query churn, image-source texture API lifetime, controlled headed/headless canvas parity, a synthetic DEM lifecycle and synthetic PMTiles vector loading**. They do not
qualify physical devices, all worker/CSP combinations, approved visual baselines or application UI parity, long-session
resource reclamation, physical GPU memory, broad PMTiles archive/device compatibility, the full terrain/device matrix or the Evidence Drawer. The harness writes
no `configs/maplibre/v6-probe-results.json` and does not turn declared readiness
flags into authenticated acceptance. Keep the broader matrix and its review in
#2906. This fixture also does not restore the retired performance/proof builders.
The inherited `style_spec_v25` key is retained as a **legacy profile identifier**;
it does not describe the installed version. The current renderer resolves
style-spec **26.4.4**, and the style case records the actual resolved version
beside that key. These selected expression checks do not qualify all style-spec
features or rewrite the readiness profile.

### Required package test families

| Family | What it should prove |
|---|---|
| Manifest metadata | Package name, privacy, version, exports, files, engines, dependency classes, and side-effect declarations are intentional. |
| Build | Accepted module/browser outputs build reproducibly. |
| Typecheck | Public and internal types compile under supported toolchain versions. |
| Export map | Intended entry points resolve; internal modules do not leak. |
| Import safety | Importing pure entry points has no DOM, network, worker, timer, or global side effects. |
| Adapter lifecycle | Create, initialize, destroy, repeated destroy, cancellation, and cleanup are deterministic. |
| Single importer | Forbidden direct MapLibre imports fail outside accepted scope. |
| Descriptor compilation | Accepted synthetic descriptors produce deterministic candidates. |
| Negative states | Denied, restricted, abstained, stale, withdrawn, invalid, unsigned, and rollback paths remain visible. |
| Manifest gating | Missing/mismatched release and integrity support blocks activation. |
| Endpoint policy | Unapproved schemes/hosts/paths are denied. |
| Protocol registration | Registration is admitted, idempotent, bounded, and reversible. |
| Plugin admission | Unlisted/version-mismatched plugins fail closed. |
| Event translation | Raw renderer events become bounded KFM-shaped candidates. |
| Sensitive geometry | Unsafe exact detail never reaches public renderer fixtures. |
| Resource limits | Excess sources/layers/requests/assets produce deterministic limits. |
| Browser compatibility | Supported browsers/capabilities behave as declared. |
| Consumer contracts | Known consumers compile and pass expected interactions. |
| Bundle inspection | No secrets, undeclared endpoints, unexpected dependencies, or internal sources are bundled. |
| Rollback | Prior known-good package/build can be restored. |

### Fixture posture

Default fixtures should be:

- synthetic;
- public-safe;
- local;
- deterministic;
- small;
- versioned;
- free of source credentials and production URLs;
- explicit about expected outcomes.

Live external fixtures require an isolated opt-in mode and must not be required for ordinary unit or pull-request validation unless governance explicitly permits it.

### Required CI gates

Before production or internal distribution use, CI should include:

- package metadata validation;
- package-manager/lockfile verification;
- dependency and license scanning;
- vulnerability policy;
- typecheck;
- lint;
- unit tests;
- negative-path tests;
- import-boundary enforcement;
- build;
- bundle/content inspection;
- browser smoke tests;
- consumer contract tests;
- performance tests where material;
- documentation/link checks;
- rollback or prior-version compatibility checks;
- artifact provenance where required.

### Current CI limitation

The existing MapLibre performance workflow watches `packages/maplibre/**`, runs bounded static negative-path and retirement checks, and installs neither dependencies nor a browser. It is not a performance-execution, complete package, or browser-readiness workflow and must not be cited as operational runtime evidence.

[Back to top](#top)

---

<a id="versioning-compatibility-and-consumer-migration"></a>

## Versioning, compatibility, and consumer migration

### Versioning posture

`0.0.0` remains a pre-release marker. Before a concrete renderer or broader consumer commitment:

- choose versioning policy;
- define which surfaces are public;
- define compatibility guarantees;
- define prerelease handling;
- define release notes and provenance;
- identify the package owner who approves versions.

### Breaking changes

Treat these as breaking unless an accepted compatibility policy says otherwise:

- removing or renaming exports;
- changing outcome names or reason codes;
- changing required manifest/policy inputs;
- exposing or withdrawing raw renderer types;
- changing lifecycle or cleanup behavior;
- changing endpoint/protocol/plugin requirements;
- changing supported browser/module targets;
- changing event payloads;
- changing error classification;
- changing side-effect behavior;
- changing dependency or peer-dependency expectations.

### Consumer migration sequence

1. Inventory consumers and owners.
2. Define old and new API contracts.
3. Add compatibility adapters only when necessary.
4. Test both paths against accepted fixtures.
5. Publish migration instructions.
6. Stage consumer updates.
7. Observe compatibility and negative states.
8. Preserve rollback to prior package and consumer versions.
9. Deprecate with a dated window.
10. Remove compatibility code only after evidence confirms migration.

Compatibility adapters must be:

- explicit;
- versioned;
- temporary;
- documented;
- tested;
- measurable;
- removable;
- unable to bypass policy, release, or sensitivity gates.

### Correction

When package behavior misrepresents release, policy, evidence, or map state:

- stop or constrain the affected software distribution;
- identify impacted versions and consumers;
- preserve evidence and logs safely;
- issue the appropriate software correction notice or changelog;
- coordinate with data/map release owners if public output was affected;
- provide a patched version or rollback;
- test the correction and prior-version recovery;
- do not rewrite historical release records.

[Back to top](#top)

---

<a id="smallest-sound-implementation-sequence"></a>

## Smallest sound implementation sequence

### Stage 0 — Apply accepted architecture and resolve remaining governance

Before expanding the initial renderer slice:

- assign owners;
- preserve accepted ADR-0006 and ADR-0007 boundaries;
- retire or migrate stale `packages/maplibre-runtime/` references without creating a parallel package;
- decide package manager and lockfile;
- approve dependency and plugin governance;
- choose contract/schema/policy bindings;
- choose test home and CI enforcement;
- define consumer and migration strategy.

**Stop condition:** unresolved parallel runtime ownership or absent dependency policy.

### Stage 1 — Complete package scaffold

Add only the minimum metadata and tooling needed to:

- install deterministically;
- typecheck;
- lint;
- build;
- test;
- inspect package contents;
- keep publication denied;
- preserve the dependency-free `NullMapRuntime` rollback path while Explorer production activation and broader runtime evidence await review.

**Stop condition:** build metadata implies an API or runtime dependency not yet approved.

### Stage 2 — Pure descriptor core

Implement pure, profile-bound values and transformations for accepted contracts:

- no DOM;
- no MapLibre import;
- no network;
- finite outcomes;
- negative-state fixtures;
- contract/schema tests.

**Stop condition:** semantics are missing or conflict with owning contracts/schemas.

### Stage 3 — Minimal adapter lifecycle

Implement one bounded adapter seam:

- accepted MapLibre dependency;
- create/destroy;
- KFM-shaped view state;
- no public raw handle;
- cleanup tests;
- import enforcement.

**Stop condition:** direct imports remain uncontrolled or runtime ownership remains conflicted.

### Stage 4 — Manifest-gated layer binding

Add source/layer activation only after:

- accepted descriptor contracts;
- integrity/release refs;
- endpoint policy;
- negative states;
- rollback behavior;
- synthetic browser fixtures.

**Stop condition:** activation can bypass release, policy, rights, sensitivity, or integrity.

### Stage 5 — Events and map context

Translate clicks/camera/time into bounded KFM-shaped candidates:

- no feature property as claim;
- no raw event leakage;
- evidence resolution remains downstream;
- telemetry redaction;
- accessibility alternatives.

### Stage 6 — Protocols and plugins

Add one protocol/plugin at a time with:

- admission decision;
- pinned dependency;
- supply-chain evidence;
- endpoint/resource policy;
- capability and denial tests;
- fallback and rollback.

### Stage 7 — Consumer adoption

- onboard one named consumer;
- run contract tests;
- update CI path filters;
- measure performance;
- document version compatibility;
- retain rollback.

### Stage 8 — Internal distribution

Only after all prior gates:

- build deterministic package artifacts;
- inspect contents;
- attach software provenance/SBOM as required;
- publish to an approved internal channel;
- retain prior version;
- record consumer deployment;
- keep map/data release authority separate.

[Back to top](#top)

---

<a id="definition-of-done"></a>

## Definition of done

The package may be described as implemented only when:

- [ ] Owners and required reviewers are assigned.
- [x] Renderer/runtime package ownership is accepted through ADR-0006.
- [x] ADR-0006 is accepted and its package-owned dependency and initial adapter are implemented; production activation remains held.
- [x] ADR-0007 accepts the renderer family; plugin admission and broader runtime readiness remain separate.
- [x] Current workspace package manager/version, exact renderer dependency, and root lockfile closure are declared; review and readiness remain separate.
- [ ] Package metadata is complete and tested beyond the exact dependency and focused test-script slice.
- [x] Exact `maplibre-gl@6.9.0` is declared only in the accepted package; the Sites-derived Explorer consumes the renderer-neutral root and keeps full capability migration open.
- [ ] License, provenance, vulnerability, and transitive dependency reviews exist.
- [ ] Build, typecheck, lint, and package commands are real; the focused package test command is implemented.
- [x] The explicit export map keeps the root facade renderer-neutral and exposes the initial package-owned adapter only through `@kfm/maplibre/adapter`, without raw renderer types.
- [ ] Pure and effectful entry points are explicit.
- [x] The current renderer-neutral facade exposes no raw renderer types; full acquisition enforcement remains open.
- [ ] Manifest, evidence, policy, release, correction, withdrawal, and rollback bindings are implemented as required.
- [ ] Endpoint, protocol, plugin, worker, and asset policies are explicit.
- [ ] Sensitive geometry is transformed upstream.
- [x] The bounded renderer-neutral port exposes deterministic finite states and reason codes.
- [x] Package tests cover bounded adapter success and fail-closed paths, and a bounded Vite browser fixture exists; broader authenticated browser coverage remains open.
- [ ] Import-boundary enforcement is required in CI.
- [x] The bounded MapLibre performance workflow watches `packages/maplibre/**`; complete package and browser-readiness CI remains open.
- [x] Bounded Explorer Web consumers and contract-style tests exist; the complete inventory remains open.
- [ ] Browser and capability support are documented and tested.
- [ ] Build outputs are reproducible and inspected.
- [ ] No secrets or private endpoints enter artifacts.
- [ ] Internal distribution, deprecation, correction, and rollback are documented and tested.
- [ ] Package release remains distinct from map/data publication.
- [ ] Documentation reflects actual behavior.

Until review and browser gates close, describe the package as a **private package with an exact admitted MapLibre dependency, an initial package-owned lifecycle/camera adapter, and a bounded Vite browser fixture; operational runtime readiness remains on HOLD**.

[Back to top](#top)

---

<a id="verification-register"></a>

## Verification register

| ID | Verification item | Status |
|---|---|---:|
| MAPLIBRE-PKG-001 | Assign package owner. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-002 | Assign MapLibre adapter/runtime owner. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-003 | Assign dependency and supply-chain reviewer. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-004 | Confirm package root as canonical runtime home. | RESOLVED — ADR-0006 ACCEPTED |
| MAPLIBRE-PKG-005 | Resolve `packages/maplibre-runtime/` references. | CONFLICTED — migrate stale references without parallel implementation |
| MAPLIBRE-PKG-006 | Accept, supersede, or narrow ADR-0006. | RESOLVED — ACCEPTED |
| MAPLIBRE-PKG-007 | Accept, supersede, or narrow ADR-0007. | RESOLVED — ACCEPTED renderer family; plugin admission and runtime readiness separate |
| MAPLIBRE-PKG-008 | Resolve plugin-admission contract/schema/policy. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-009 | Select package manager. | RESOLVED for current workspace — pnpm 11.17.0 |
| MAPLIBRE-PKG-010 | Establish lockfile policy. | PARTIAL — root pnpm lock carries the exact renderer closure; broader update/review policy remains open |
| MAPLIBRE-PKG-011 | Confirm supported Node tooling version. | RESOLVED for current workspace — >=22.13 <23 |
| MAPLIBRE-PKG-012 | Confirm TypeScript configuration. | UNKNOWN |
| MAPLIBRE-PKG-013 | Confirm module format. | PARTIAL — package declares ESM |
| MAPLIBRE-PKG-014 | Confirm bundler/build tooling. | UNKNOWN |
| MAPLIBRE-PKG-015 | Confirm browser target matrix. | UNKNOWN |
| MAPLIBRE-PKG-016 | Confirm source-map posture. | UNKNOWN |
| MAPLIBRE-PKG-017 | Complete package export map. | PARTIAL — root renderer-neutral facade exported |
| MAPLIBRE-PKG-018 | Complete files/sideEffects metadata. | PROPOSED |
| MAPLIBRE-PKG-019 | Complete accountable MapLibre GL JS license, provenance, and vulnerability disposition. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-020 | Approve style-spec dependency posture. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-021 | Approve PMTiles protocol dependency. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-022 | Approve COG protocol dependency. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-023 | Approve 3D/plugin dependency set. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-024 | Establish license review. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-025 | Establish vulnerability threshold and update process. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-026 | Establish SBOM/provenance requirements. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-027 | Ratify KFM-shaped public API. | PARTIAL — renderer-neutral port accepted and implemented |
| MAPLIBRE-PKG-028 | Ratify finite outcomes/reason codes. | PARTIAL — renderer-neutral states/reasons implemented |
| MAPLIBRE-PKG-029 | Enforce raw renderer type containment. | PARTIAL — current facade contains no raw types |
| MAPLIBRE-PKG-030 | Enforce single-importer boundary. | IMPLEMENTED / STRUCTURAL HOLD — profile v14 confines raw acquisition to the accepted seam; complete runtime enforcement remains open |
| MAPLIBRE-PKG-031 | Inventory direct MapLibre imports. | IMPLEMENTED / BOUNDED — executable inventory covers the repaired Sites consumer; deployment inventory remains open |
| MAPLIBRE-PKG-032 | Classify or migrate external-CDN smoke harness. | RESOLVED — legacy harness is retired behind a finite hold and regression guards; governed replacement performance execution remains open |
| MAPLIBRE-PKG-033 | Define production endpoint allowlist/resolver. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-034 | Define CSP/worker/asset posture. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-035 | Bind accepted layer/source/style contracts. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-036 | Bind accepted schemas. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-037 | Bind policy and release decisions. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-038 | Bind integrity and rollback references. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-039 | Prove sensitive geometry is transformed upstream. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-040 | Choose executable test home. | CONFLICTED |
| MAPLIBRE-PKG-041 | Populate synthetic fixtures. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-042 | Add pure import-safety tests. | PROPOSED |
| MAPLIBRE-PKG-043 | Add lifecycle/cleanup tests. | RESOLVED — focused package tests cover lifecycle and teardown |
| MAPLIBRE-PKG-044 | Add denial/abstention/rollback tests. | PARTIAL — focused fail-closed adapter tests exist; broader policy/rollback coverage remains open |
| MAPLIBRE-PKG-045 | Add endpoint/protocol/plugin tests. | PROPOSED |
| MAPLIBRE-PKG-046 | Add resource-limit tests. | PROPOSED |
| MAPLIBRE-PKG-047 | Add browser compatibility tests. | PARTIAL — bounded Vite browser fixture exists; broader authenticated matrix remains open |
| MAPLIBRE-PKG-048 | Add package build/content inspection. | PROPOSED |
| MAPLIBRE-PKG-049 | Add dependency/license/vulnerability CI. | PROPOSED |
| MAPLIBRE-PKG-050 | Update CI to watch `packages/maplibre/**`. | RESOLVED — bounded performance workflow watches package paths |
| MAPLIBRE-PKG-051 | Resolve `apps/web/**` versus `apps/explorer-web/**`. | PARTIAL — workflow watches the confirmed Explorer path, but the legacy `apps/web/**` filter remains |
| MAPLIBRE-PKG-052 | Resolve permissive performance schema posture. | PARTIAL — envelope machine shape is closed; canonical placement, semantic authority, and seven trust-output schemas remain held |
| MAPLIBRE-PKG-053 | Resolve `artifacts/perf/` trust-artifact placement. | CONFLICTED |
| MAPLIBRE-PKG-054 | Inventory consumers and owners. | PARTIAL — Explorer Web imports confirmed |
| MAPLIBRE-PKG-055 | Add consumer contract tests. | PARTIAL — bounded Explorer port/evidence/status tests exist |
| MAPLIBRE-PKG-056 | Define versioning and changelog policy. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-057 | Define internal distribution channel. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-058 | Define software correction process. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-059 | Define deprecation period. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-060 | Prove package rollback. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-061 | Prove package release is not map/data publication. | NEEDS VERIFICATION |
| MAPLIBRE-PKG-062 | Verify operational health from real consumers and telemetry. | UNKNOWN |

[Back to top](#top)

---

<a id="rollback-correction-deprecation-and-package-release"></a>

## Rollback, correction, deprecation, and package release

### Documentation-only rollback

For this README change:

- revert the documentation commit; or
- restore the prior blob recorded in the evidence snapshot.

The v1.8 README correction changes no package behavior. Its accompanying
performance-envelope schema/fixture/test slice validates configuration outside
the package and does not activate renderer behavior.

### Future package rollback

A mature package rollback should preserve:

- prior package artifact and checksum;
- prior dependency lock state;
- prior export/API contract;
- known consumer compatibility;
- deployment/build references;
- reason and approver;
- correction and migration notes;
- test evidence for the restored version.

Rollback must not:

- delete historical package versions from audit records;
- rewrite map/data release meaning;
- silently retarget public map releases;
- erase affected consumer or incident evidence;
- bypass security or sensitivity remediation.

### Relationship to map/data rollback

Software rollback and map/data rollback are separate operations.

A package rollback may require:

- consumer redeployment;
- renderer cache invalidation;
- disabling a plugin or protocol;
- restoring a prior bundle.

A map/data rollback may require:

- ReleaseManifest changes;
- withdrawal/correction notices;
- published artifact alias changes;
- registry/catalog updates;
- public communication.

One operation must not silently imply the other.

### Deprecation

Deprecation requires:

- named surface;
- replacement;
- affected consumers;
- first warning version;
- removal version/date;
- migration guide;
- compatibility tests;
- rollback plan;
- owner.

### Status summary

| Concern | Current status |
|---|---:|
| Package path | CONFIRMED |
| npm workspace enrollment | CONFIRMED |
| Package name/privacy/version | CONFIRMED private `@kfm/maplibre` `0.0.0` |
| Source entry | CONFIRMED facade exports |
| Source boundary README | CONFIRMED v1.5 implementation and retirement status |
| Renderer-neutral port/null runtime | IMPLEMENTED / BOUNDED |
| Concrete `MapLibreAdapter` | IMPLEMENTED / INITIAL LIFECYCLE-CAMERA SLICE |
| Package dependencies | CONFIRMED exact `maplibre-gl@6.9.0` / LOCKED; acquisition confined to accepted seam |
| Package build/export | PARTIAL — source export map; no build output |
| Package tests | IMPLEMENTED / SEVEN FOCUSED TESTS PLUS BOUNDED BROWSER FIXTURE |
| Consumers | PARTIAL — both Explorers use the package seam; Sites-derived Explorer is intentionally limited to NullMapRuntime pending full capability migration |
| ADR-0006 | ACCEPTED architecture; raw acquisition conforms, runtime activation remains held |
| ADR-0007 | ACCEPTED renderer family; browser/runtime HOLD |
| Runtime package ownership | ACCEPTED / PACKAGE-OWNED |
| Performance tooling | PARTIAL — legacy acquisition retired; bounded hold workflow remains; actual performance execution is NOT_RUN |
| Package-specific CI | PARTIAL — bounded performance workflow watches package paths |
| Package publication | NOT AUTHORIZED |
| Truth/policy/release authority | NONE |
| Operational health | UNKNOWN |

> **Current safe description:** `packages/maplibre/` is the private accepted MapLibre seam. Exact `maplibre-gl@6.9.0` with the pinned DEM retry patch, the package-owned lifecycle/camera adapter, Vite worker configuration, and a bounded browser fixture are implemented. Profile v14 reports structural `HOLD` with raw acquisition confined to this seam; the Sites-derived Explorer runs the package-owned `NullMapRuntime`, and its full renderer capability migration remains held. The legacy CDN/global performance harness is retired; replacement performance execution remains `NOT_RUN`. #2906 broader browser readiness, source/layer/plugin/protocol admission, distribution, release, deployment, and publication remain held or unauthorized.

[Back to top](#top)
