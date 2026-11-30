<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/architecture-map-master-renderer-boundary
title: Map Master — Renderer Boundary
type: architecture-reference
version: v2.7-draft
status: draft; repository-grounded; mixed-maturity; renderer-neutral-bounded-slices; production-runtime-hold; non-authoritative; non-publication
owners:
  - '@bartytime4life — current CODEOWNERS review route'
  - NEEDS VERIFICATION — independent map-runtime, security, evidence, policy, review, release, correction, rollback, accessibility, and operations stewardship
created: 2026-05-24
updated: 2026-11-30
policy_label: public; architecture; map-master; renderer-boundary; trust-membrane; evidence-bound; fail-closed; non-publication
owning_root: docs/
current_path: docs/architecture/map-master/RENDERER_BOUNDARY.md
responsibility: Explain the seven negative authorities at KFM's browser-renderer boundary, reconcile them with current repository evidence, identify the bounded enforcement that exists, and keep production activation, source/layer admission, broader runtime proof, release, and publication claims on HOLD until their owning decisions and evidence close.
truth_posture: CONFIRMED accepted ADR-0006 package seam and exact Site exception, accepted ADR-0007 renderer family, exact MapLibre 6.9.0 manifests, concrete package adapter and Vite worker, seven synthetic browser cases across six bounded probe families, acquisition v16 structural HOLD and readiness v5 HOLD / CONFIRMED historical retirement of Explorer selection, admission and cache fixtures / PROPOSED broader runtime qualification and ADR-0050 Three.js exception / NEEDS VERIFICATION accepted twelve-probe evidence, deployed identity, independent review, live evidence authentication, correction and rollback.
inspection_boundary: November 30 source review covers accepted ADRs, package and Site seams, package browser tests, and fresh acquisition/readiness scans at the pinned main base. Browser execution is the separately linked CI run and report; it was not rerun for this documentation edit. Hosted public capture belongs to a separate branch and is not main-package qualification. August fixture claims below are historical, not current executable coverage. This edit changes no runtime, dependency, source admission, release or deployment.
related:
  - README.md
  - ../map-shell.md
  - ../maplibre-master.md
  - ../ui/MAP_RUNTIME_BOUNDARY.md
  - ../cross-domain/trust-membrane.md
  - VIEWER_VERIFICATION.md
  - LAYER_LIFECYCLE.md
  - EVIDENCE_DRAWER.md
  - TILE_ARTIFACTS.md
  - 2D_3D_PARITY.md
  - ../../adr/ADR-0006-maplibre-boundary--only-maplibreadapter-imports-maplibre.md
  - ../../adr/ADR-0007 — MapLibre GL JS Is the Sole Browser-Side Renderer.md
  - ../../adr/ADR-0029-adopt-directory-governance-standard-v2.md
  - ../../doctrine/directory-rules.md
  - ../../../packages/maplibre/package.json
  - ../../../packages/maplibre/src/index.ts
  - ../../../packages/maplibre/src/map-runtime-port.ts
  - ../../../packages/maplibre/src/null-map-runtime.ts
  - ../../../packages/maplibre/src/maplibre-adapter.ts
  - ../../../packages/maplibre/src/maplibre-vite-adapter.ts
  - ../../../tools/validators/maplibre/assess_acquisition_inventory.py
  - ../../../tools/validators/maplibre/validate_v6_readiness.py
  - ../../../.github/workflows/maplibre-acquisition-inventory.yml
tags:
  - kfm
  - architecture
  - map-master
  - renderer
  - maplibre
  - boundary
  - evidence
  - policy
  - review
  - release
  - correction
  - rollback
  - runtime-hold
notes:
  - v2.7 reconciles November 30 implementation and browser evidence. The complete August snapshot pins remain in section 15.5 under historical_snapshot_2026_08_29; prior prose remains in immutable Git history.
  - The seven negative authorities and accepted architecture decisions are preserved. Historical Explorer fixtures do not prove current Site behavior.
  - All twelve readiness classifier slots remain NOT_RUN; seven passing synthetic cases across six families do not constitute accepted full qualification.
  - The Site exception is scoped to ADR-0006 section 2.6. ADR-0050 remains proposed; the acquisition inventory is not a complete peer-renderer conformance check.
  - data/published/ is a released public-safe carrier lane, not the canonical truth store. This documentation creates no operational authority.
evidence_snapshot: main@0d0f38cbff799dd2fdcbb79b4c866f48891b5a4e; current and historical blob pins preserved in section 15.5.
[/KFM_META_BLOCK_V2] -->

<a id="top"></a>

# Map Master — Renderer Boundary

> **Operating rule.** A browser renderer is downstream of trust. It may display released public-safe carriers and return bounded interaction context; it does not create evidence, source authority, policy, review, release, publication, or AI authority by putting something on the screen.

[![Status: repository-grounded draft](https://img.shields.io/badge/status-repository--grounded%20draft-d4a72c?style=flat-square)](#status-and-authority)
[![Path: confirmed](https://img.shields.io/badge/path-confirmed-2da44e?style=flat-square)](#directory-rules-basis)
[![Boundary: seven negative authorities](https://img.shields.io/badge/boundary-seven%20negative%20authorities-0969da?style=flat-square)](#2-the-seven-negative-authorities)
[![Browser cases: seven bounded](https://img.shields.io/badge/browser%20cases-seven%20bounded-8250df?style=flat-square)](#current-repository-evidence)
[![Full qualification: held](https://img.shields.io/badge/full%20qualification-HOLD-b42318?style=flat-square)](#113-twelve-runtime-probes-still-required)
[![Publication: none](https://img.shields.io/badge/publication-none-6e7781?style=flat-square)](#non-effects)

> [!IMPORTANT]
> **The boundary is independent of renderer-family selection.** ADR-0007 selects MapLibre GL JS as the sole normal production browser renderer family, but that accepted family—and any later scoped exception or successor—remains a projection and interaction surface, not the source of truth or permission.

> [!NOTE]
> **November 30 checkpoint.** Both current manifests pin MapLibre 6.9.0. The package has a concrete adapter and seven passing synthetic Chrome cases across six probe families. The separately built Site uses its accepted acquisition exception. Both older Explorer app paths are retired; their null-runtime and trust fixtures below are historical.

> [!WARNING]
> **Full qualification remains on HOLD.** All twelve readiness classifier slots remain `NOT_RUN` until an accepted probe-results record is supplied. Bounded browser results, a permitted import seam and a successful public capture have different scopes; none grants source, release or publication authority.

**Quick navigation:** [Status](#status-and-authority) · [Directory Rules](#directory-rules-basis) · [Current evidence](#current-repository-evidence) · [Scope](#1-scope) · [Seven authorities](#2-the-seven-negative-authorities) · [Truth store](#3-authority-1--not-the-canonical-truth-store) · [Source registry](#4-authority-2--not-the-source-registry) · [Policy](#5-authority-3--not-the-policy-engine) · [Citation](#6-authority-4--not-the-citation-authority) · [Review](#7-authority-5--not-the-review-authority) · [Publication](#8-authority-6--not-the-publication-authority) · [AI](#9-authority-7--not-the-ai-authority) · [Contract](#10-renderer-as-downstream-contract) · [Enforcement](#11-boundary-enforcement) · [Anti-patterns](#12-anti-patterns) · [Open work](#13-open-questions-and-adr-triggers) · [Related](#14-related-docs) · [Appendix](#15-appendix)

---

<a id="status-and-authority"></a>

## Status and authority

| Field | Current bounded result |
|---|---|
| **Tracked path** | `docs/architecture/map-master/RENDERER_BOUNDARY.md` |
| **Document identity** | `kfm://doc/architecture-map-master-renderer-boundary` |
| **Owning root** | `docs/` — human-readable architecture and boundary explanation |
| **Placement** | **CONFIRMED / PLACE** under accepted ADR-0029 and Directory Rules v2 |
| **Repository evidence base** | `main@0d0f38cbff799dd2fdcbb79b4c866f48891b5a4e` — November 30, 2026 |
| **Historical evidence** | [August snapshot and retired fixtures](#historical-explorer-evidence); original blob pins retained in section 15.5 |
| **Review route** | `@bartytime4life` through current CODEOWNERS |
| **Independent specialist review** | **NEEDS VERIFICATION** |
| **ADR-0006 adapter/acquisition decision** | **ACCEPTED architecture** |
| **ADR-0007 sole/default browser-renderer decision** | **ACCEPTED architecture** |
| **Current Site composition** | **IMPLEMENTED / SEPARATE BUILD** — `apps/site/source/`, with the ADR-0006 §2.6 exception |
| **Package runtime** | **IMPLEMENTED / BOUNDED** — concrete adapter, renderer-neutral port, null implementation and Vite worker helper |
| **Browser qualification** | Seven synthetic cases across six families; full twelve-profile acceptance **HOLD** |
| **Deployed public behavior** | Separate hosted-branch evidence; not inferred from this main snapshot |
| **Release, deployment, publication effect** | None |


This file is explanatory architecture. Semantic meaning belongs to contracts; machine shape to schemas; admissibility to policy and accountable review; release decisions to `release/`; process memory to receipts; evidence and proof to their own families; public-safe carriers to `data/published/`; and executable behavior to apps, packages, validators, tests, workflows, and runtime evidence.

### Truth labels

| Label | Meaning here |
|---|---|
| **CONFIRMED** | Verified from current repository bytes, accepted decisions, tests, workflows, or generated artifacts inspected for this revision |
| **PROPOSED** | A decision, seam, dependency, behavior, field family, or future state not accepted and verified as current behavior |
| **UNKNOWN** | Available repository or operational evidence does not establish the claim |
| **NEEDS VERIFICATION** | A concrete review, run, artifact, or platform check remains before relying on the claim |

`PASS`, `HOLD`, `DENY`, `ABSTAIN`, `FAIL`, `ERROR`, `READY`, and `PUBLISHED` are bounded system or workflow states. They do not replace the four evidence labels.

[Back to top](#top)

---

<a id="directory-rules-basis"></a>

## Directory Rules basis

Accepted [ADR-0029](../../adr/ADR-0029-adopt-directory-governance-standard-v2.md) adopts [Directory Rules v2](../../doctrine/directory-rules.md). The target already exists in the architecture lane and explains a cross-root browser-renderer boundary to humans. This same-path update therefore receives **PLACE**.

It creates no new root, child lane, contract, schema, policy, source registry, receipt, proof, release record, runtime, or published carrier. The former `path-PROPOSED` / `OPEN-DR-12` footer was stale after Directory Rules adoption and is removed.

### Responsibility split

| Responsibility | Owning surface | This document may do |
|---|---|---|
| Architecture explanation | `docs/architecture/` | Explain and reconcile current evidence |
| Renderer-family or adapter decision | Accepted ADR | Record status and remaining gates; never accept implicitly |
| Reusable renderer implementation | `packages/` after a reviewed child-home decision | Link and report maturity |
| Site composition | `apps/site/source/` under ADR-0006 §2.6 | Explain the separate build and exact import exception |
| Object meaning | `contracts/` | Consume accepted semantics |
| Machine shape | `schemas/` | Link validated profiles |
| Admissibility and restrictions | `policy/` plus decision records | State obligations, not decide |
| Release, correction, withdrawal, rollback | `release/` and governed operators | Explain state effects, not apply them |
| Process receipts | `data/receipts/` | Reference process memory |
| Evidence and proof | evidence/proof families | Require resolution without fabricating support |
| Released public-safe carriers | `data/published/` | Treat as downstream carriers, not canonical truth |
| Repository-wide validators | `tools/validators/` | Report bounded enforcement |
| Runtime and browser evidence | applications, packages, tests, probe records, logs | Report only what was exercised |

[Back to top](#top)

---

<a id="current-repository-evidence"></a>

## Current repository evidence

Current source observations are pinned to the main commit above. The architecture decision,
implementation, browser results and deployed application each need their own evidence.

| Surface | Current observation | Limit |
|---|---|---|
| Private package | [`@kfm/maplibre`](../../../packages/maplibre/package.json) pins `maplibre-gl@6.9.0`; root, adapter and Vite-adapter exports remain explicit | Manifest and lock resolution are source facts, not dependency admission |
| Package runtime | `MapRuntimePort`, `NullMapRuntime`, concrete lifecycle/camera adapter and bounded rendered-feature selection projection | Inline styles reject external resource locators; no governed released-layer loader is established here |
| Vite helper | Package-owned worker URL setup precedes adapter construction | The browser fixture measures local CSP allow/deny paths only |
| Current Site | [`apps/site/source/`](../../../apps/site/source/) is separately built and also pins 6.9.0 | ADR-0006 §2.6 permits exactly its manifest, `app/maplibre-seam.ts` and `app/maplibre-seam.css`; it does not require the Site to consume the package port |
| Site protocol registration | The seam also owns `installMapProtocol` and the lazy `kfm-basemap` loader | Structural placement does not admit a protocol or its data |
| Retired apps | `apps/explorer-web/` and `apps/kansas-frontier-matrix-explorer/` are absent | Their null-runtime, selection, layer-admission and cache fixtures are historical |
| Acquisition scan | Profile `kfm-maplibre-acquisition-inventory-v16`: 931 files, `HOLD / RENDERER_ACQUISITION_PRESENT`, no outside-seam finding | Bounded structural scan; not whole-system policy or peer-renderer approval |
| Readiness scan | Profile `kfm-maplibre-v6-9-readiness-v5`: exact 6.9.0, ESM/ES2022, `HOLD / RUNTIME_PROBES_PENDING` | All twelve classifier slots remain `NOT_RUN` |
| Three.js scenes | Accepted ADR-0006/0007 November reviews identify the Site scenes; [ADR-0050](../../adr/ADR-0050-bounded-site-subsurface-three-scenes.md) remains proposed | The MapLibre Site exception does not resolve the separate renderer-family question |

### Browser evidence checkpoint — November 30

The [seven-case suite](../../../packages/maplibre/tests/browser-runtime.test.mjs)
passed in [run 46333145463](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46333145463)
at candidate `ee0a3e0c7ed7d9f25362202db935411c6ca00335`. Its tree matches the pinned
main merge. Report SHA-256 is
`8191ed38fd8612bbe49d2fa947742986e37439a145c93c10e879e7debdd0d68b`.
The report binds 28 source files; the CI extractor compares the reconstructed
log report with the artifact bytes. [Artifact 15338652736](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46333145463/artifacts/15338652736)
expires December 14 at 01:12:34 UTC. The source fixture and linked CI evidence
remain the references after artifact expiry; retention is not permanent.

| Observed family | Bounded result | Still unproved |
|---|---|---|
| Worker/CSP and WebGL2 | Worker allowed, worker denied and WebGL disabled settle into expected finite states | Deployed CSP, hardware/browser matrix and broader failure modes |
| GeoJSON updates | Move, replace, clear and restore yield expected visible identities | Sustained or tile-churn behavior |
| Rendered queries | Spatial/layer/property filters, visibility, ordering and camera changes | Evidence Drawer flow and tile transitions |
| Selected style expressions | Seven checkpoints and 28 exact RGBA assertions, including invalid-input rejection and recovery | Full style-spec conformance or screenshot parity; legacy key `style_spec_v25` runs against style-spec 26.4.4 |
| Image-source lifecycle | Three warm-ups and 36 measured cycles; all 117 observed textures deleted and all 39 bitmaps closed | Physical GPU memory, long sessions, CanvasSource and VideoSource |

These are synthetic, loopback-served, headless software-rendered cases. See
[the twelve-profile register](#113-twelve-runtime-probes-still-required) for the
six families without a case and the acceptance work still required for all twelve.

### Main package and hosted application are separate evidence scopes

The Node-hosted composition lives on `a0-hosted-ai-web-20261017`, not at this main
source layout. [PR #6206](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6206)
merged as `1fe81efcfe35966237f3403f119587c3bd0c07df` with a tree identical to its
tested candidate. Its [public capture](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46337320471)
completed the aircraft selection, Follow/Orbit, wheel, resize and Midnight sequence
with matching application-input identity. No basemap warning was observed in that
run; separate catalog HTTP 503s were recorded. [Issue #5779](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/5779)
remains open because the earlier warning's cause is unresolved. This capture does
not qualify the main package or establish full artifact/recovery identity.

### Current boundary diagram

```mermaid
flowchart TB
  ADR["Accepted ADR-0006 and ADR-0007"]
  ADR --> PKG["Reusable package: MapRuntimePort and adapter<br/>MapLibre 6.9.0 + Vite worker"]
  ADR --> SITE["Separate Site build: exact three-path exception<br/>MapLibre 6.9.0"]
  PKG --> CASES["Seven synthetic Chrome cases<br/>Six bounded families"]
  CASES -. "partial evidence" .-> GATE["Twelve-profile acceptance: HOLD"]
  SITE -. "separate deployed identity required" .-> HOST["Hosted branch public capture"]
  TRUST["Source, evidence, policy and release decisions"] --> VIEW["Renderer projects permitted inputs"]
  VIEW --> SELECT["Bounded interaction context"]
  SELECT --> RESOLVE["Governed evidence resolution"]
```

<a id="historical-explorer-evidence"></a>

### Historical Explorer evidence — August 29

The [prior document at this base](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/0d0f38cbff799dd2fdcbb79b4c866f48891b5a4e/docs/architecture/map-master/RENDERER_BOUNDARY.md)
retains the earlier prose, and [the historical snapshot in section 15.5](#155-source-pins) retains every prior
blob pin. Its original evidence base was `c7ef0eaa9170aec6def180261c560b1bfa7f91c8`.

That snapshot described synthetic selection controls, a strict selection-to-drawer
bridge, injected fixture resolution, non-mutating LayerManifest admission and
release-scoped PMTiles cache decisions, MapLibre 6.6.0 and two null-runtime shells.
The app paths have since been retired. Those examples remain useful boundary
design evidence, but they are neither runnable current tests nor proof that the
present Site implements the same trust behavior. Sections 3–9 and clauses C-1–C-7
explicitly identify these historical examples below.

### Non-effects

This document and the inspected bounded slices do not:

- change or expand ADR-0006 or ADR-0007;
- change the selected MapLibre dependency, package exports, adapter, worker binding, or consumer composition;
- admit a plugin, protocol, worker, CDN, source, layer, style, tile archive, or terrain asset;
- authenticate evidence, policy, reviewers, release authority, or signatures;
- admit a registry entry, cache, renderer source, release record, correction, rollback, deployment, or publication; synthetic browser fixtures do create and remove local renderer sources;
- prove deployed CSP, CORS, authentication, public hosting, telemetry, cache invalidation, or runtime parity.

[Back to top](#top)

---

<a id="1-scope"></a>

## 1. Scope

This document defines the **negative-authority boundary** for KFM browser renderers. It explains what a renderer must never become, the current repository evidence that already exercises parts of the boundary, the gaps that keep full browser qualification and governed operational acceptance on hold, and the review evidence required to graduate.

**In scope:**

- the seven negative authorities;
- the trust direction between released carriers, browser interaction, governed services, and evidence surfaces;
- current package/Site seams and historical renderer-neutral selection examples;
- historical fixture-only layer admission and cache-decision behavior;
- structural acquisition and readiness validation;
- production activation, broader browser, source/layer, review, correction, and rollback holds;
- anti-patterns, validation, ADR triggers, and rollback of this documentation change.

**Out of scope:**

- changing ADR-0006 or ADR-0007;
- choosing a different child package home or a second adapter location;
- defining semantic contracts or JSON Schemas;
- activating a policy bundle or live evidence resolver;
- changing the exact dependency, implementing a broader MapLibre capability, or activating it in production;
- executing the twelve browser probes;
- admitting PMTiles, terrain, plugins, protocols, workers, or a second renderer;
- releasing, deploying, publishing, changing access, or changing repository settings.

> [!TIP]
> **When this boundary applies.** Use it whenever a feature proposal would make browser state authoritative, derive source identity from a URL, treat style filtering as policy, use feature properties as evidence, approve review or release in the map client, call a model directly, or claim a visible map proves publication.

[Back to top](#top)

---

<a id="2-the-seven-negative-authorities"></a>

## 2. The seven negative authorities

The stable architecture spine is:

| # | The renderer is NOT | It must not | Authority and evidence belong to |
|---:|---|---|---|
| 1 | **Canonical truth store** | Treat pixels, feature properties, client state, cache entries, tile bytes, or screenshots as authoritative records | Accepted domain/evidence contracts, resolved evidence, lineage, and release records |
| 2 | **Source registry** | Admit a source, mint source identity, change source role, or infer authority from a URL | Governed source admission, `SourceDescriptor`, source registries, rights and role review |
| 3 | **Policy engine** | Decide allow, deny, redact, generalize, hold, or abstain | Accepted policy source, evaluator profile, accountable decision records, and public-safe artifact generation |
| 4 | **Citation authority** | Treat a popup, hit-test result, feature property, or layer metadata as support for a consequential claim | Evidence resolution, `EvidenceBundle`, citation validation, and bounded response envelopes |
| 5 | **Review authority** | Approve, reject, supersede, or attest to a candidate merely through a UI action | Authenticated reviewers, role/scope assignments, review records, and separation-of-duties controls |
| 6 | **Publication authority** | Treat `addSource`, `addLayer`, visibility, upload, cache fill, workflow success, or deployment as publication | Promotion decision, release manifest, applied transition, public-safe carrier, correction, and rollback closure |
| 7 | **AI authority** | Call a model directly or render generated language as evidence or approval | Governed AI over admissible evidence, policy, finite outcomes, citations, and AI/process receipts |

```mermaid
flowchart TB
  R["Browser renderer<br/>projection + bounded interaction"]

  R -. NOT .-> T["canonical truth store"]
  R -. NOT .-> S["source registry"]
  R -. NOT .-> P["policy engine"]
  R -. NOT .-> C["citation authority"]
  R -. NOT .-> V["review authority"]
  R -. NOT .-> L["publication authority"]
  R -. NOT .-> A["AI authority"]

  E["Evidence + domain records"] --> G["Governed services"]
  SR["Source admission"] --> G
  PD["Policy + review decisions"] --> G
  REL["Release / correction / rollback"] --> G
  G --> R
  R -->|"selection candidate, time, viewport, intent"| G
  G --> ED["Evidence Drawer / finite outcome"]
```

The retired Explorer click bridge exercised part of the lower interaction path. That historical fixture proof does not establish current Site authority services, production transport or a public release path.

[Back to top](#top)

---

<a id="3-authority-1--not-the-canonical-truth-store"></a>

## 3. Authority 1 — NOT the canonical truth store

### Boundary

The renderer holds a transient projection of already governed inputs. Browser memory, DOM state, style state, rendered features, service-worker cache, PMTiles ranges, screenshots, and camera state are derived delivery or interaction state.

`data/published/` is the logical lane for released public-safe carriers. It is **not** the canonical truth store, and a carrier's presence there does not replace evidence, semantic records, release decisions, or correction lineage.

### Historical fixture evidence — retired Explorer

| Evidence | What it proves | What it does not prove |
|---|---|---|
| Renderer-neutral selection profile | A click candidate is reduced to strict IDs and declared evidence references | Feature truth, evidence authenticity, or renderer execution |
| Evidence-subset enforcement | Returned drawer evidence cannot silently exceed the selection's declared scope | Upstream evidence is true or authorized |
| Release-scoped PMTiles cache decision | Future cache identity can bind release, artifact, and policy digests | CacheStorage behavior, network behavior, or operational invalidation |
| `cacheMutated: false`, `networkRequested: false` | Fixture evaluation is side-effect free | A production cache implementation exists |
| Map stage labeled synthetic | The historical synthetic composition did not impersonate a real map | A concrete renderer is ready |

### Required posture

- Cache keys must bind stable release, artifact, and policy identity where applicable.
- Withdrawal, supersession, correction, artifact mismatch, policy mismatch, incomplete assets, and offline miss must remain finite and visible.
- A client must never use a mutable `latest` pointer, URL, local-storage value, or stale cache entry as the sole source of release truth.
- Reconciliation with a governed current-release pointer and invalidation evidence remains **PROPOSED / NEEDS VERIFICATION**.

[Back to top](#top)

---

<a id="4-authority-2--not-the-source-registry"></a>

## 4. Authority 2 — NOT the source registry

### Boundary

The renderer consumes source and artifact identities that were admitted upstream. It does not infer source authority from a host, URL, TileJSON response, source-layer name, attribution string, browser plugin, or protocol handler.

### Historical fixture evidence — retired Explorer

The historical fixture-only LayerManifest admission decision required a declared `source_url_class` of `GOVERNED_API` and always returned:

```text
authority: NONE
registryMutated: false
maplibreSourceCreated: false
```

A `PASS` means only that a closed synthetic projection is **registration eligible for a later governed loader**. It does not admit the underlying source, update a source registry, or call `addSource`.

The current acquisition inventory, separately from that retired fixture, scans renderer dependencies and runtime-acquisition paths. It caps the number of candidate files, each candidate input at 1 MiB, the logical scan at 16 MiB, and the two-pass descriptor work at 32 MiB of physical reads. Both the classified read and its digest-verification read count against that physical budget. Symlink entries under scanned roots are denied without reading their targets, and every regular input must resolve within the repository root. Reads then traverse from a pinned repository directory descriptor with no-follow protection on every component and require the opened descriptor to retain the pre-open device, inode, and file type. Missing descriptor safeguards, an input replacement, or insufficient physical-read budget returns `ERROR` without classifying the diagnostic as renderer acquisition. It is **not** a source registry, a package allowlist, or source admission.

### Required posture

- Source identity and role travel through accepted manifests, descriptors, or governed response fields.
- Live URLs remain transport locations, not authority.
- Protocol registration and plugin acquisition require separate dependency and source review.
- Rights, attribution, redistribution, sensitivity, geographic precision, and update cadence must be resolved before a public carrier reaches the renderer.
- Unknown source role or rights fail closed upstream; the renderer must not repair the gap locally.

[Back to top](#top)

---

<a id="5-authority-3--not-the-policy-engine"></a>

## 5. Authority 3 — NOT the policy engine

### Boundary

Client code may **render** an upstream finite policy outcome. It must not calculate public admissibility, sensitivity clearance, source terms, audience access, or redaction from local role checks, feature properties, or style expressions.

> [!WARNING]
> **Style-only hiding is not access control.** A style filter can hide a feature while the underlying geometry or attributes remain in delivered bytes. Restricted precision must be removed, generalized, aggregated, staged, or denied before public delivery.

### Historical fixture evidence — retired Explorer

| Surface | Bounded behavior | Authority limit |
|---|---|---|
| LayerManifest admission fixture | Consumes declared `policy_allowed` and denies false values | Does not execute an accepted live policy evaluator |
| Evidence Drawer projection | Renders fixed finite policy outcomes and safe denial copy | Does not authenticate the decision |
| Policy-denial test | Preserves `DENY` without reflecting protected canary text | Fixture/no-leak proof only |
| Explorer source scan | Rejects direct internal-store path literals | Lexical boundary, not deployed network isolation |

### Required posture

- The public renderer receives only policy-filtered or safely transformed inputs.
- Denial explanations must not leak protected reasons, identities, coordinates, or source payloads.
- Client visibility controls remain user-experience aids after policy—not policy themselves.
- Production evaluator identity, bundle version, decision authenticity, obligations, and enforcement coupling remain **UNKNOWN / NEEDS VERIFICATION** for the concrete renderer path.

[Back to top](#top)

---

<a id="6-authority-4--not-the-citation-authority"></a>

## 6. Authority 4 — NOT the citation authority

### Boundary

A rendered feature is a **selection candidate**, not a claim and not evidence. Feature properties, popup copy, legend labels, style metadata, and hit-test results may scope a governed request; they cannot establish support.

### Historical fixture evidence — retired Explorer

The historical renderer-neutral bridge:

1. strictly parses `selection_id`, `layer_id`, `feature_id`, and unique bounded `evidence_refs`;
2. rejects unknown fields, unsafe identifiers, and duplicate evidence references;
3. returns `ABSTAIN / MISSING_EVIDENCE` without calling the injected resolver when no reference exists;
4. accepts a positive result only when returned drawer evidence stays within the selected evidence-reference set;
5. preserves a governed `DENY` without exposing protected canary text;
6. fails closed when evidence exceeds selection scope;
7. converts resolver exceptions into fixed no-leak `ERROR` copy; and
8. contains no direct fetch, renderer import, model-runtime call, or lifecycle-store literal.

This is a **bounded selection-to-projection proof**. The resolver is injected, its positive cases used fixtures, and no live `EvidenceRef → EvidenceBundle` authentication is established by the bridge.

### Required posture

```text
rendered candidate
  -> strict selection envelope
  -> governed transport
  -> evidence resolution
  -> policy/review/release checks
  -> finite Evidence Drawer projection
```

A popup may preview identifiers or invite inspection. It must not replace the Evidence Drawer or claim that rendered properties are citations.

[Back to top](#top)

---

<a id="7-authority-5--not-the-review-authority"></a>

## 7. Authority 5 — NOT the review authority

### Boundary

A browser renderer and ordinary Explorer surface do not approve evidence, policy, release, correction, or rollback. They may display authenticated review state and provide a route to a separately governed review system.

### Current repository evidence

- CODEOWNERS routes repository review to `@bartytime4life`; it explicitly does not prove review, actor authority, or separation of duties.
- The historical Explorer bridge consumed projection data without writing `ReviewRecord`; current Site equivalence needs its own proof.
- Historical layer admission consumed `review_approved` inside a synthetic packet while all authority and mutation fields remained false.
- ADR-0006 and ADR-0007 carry synchronized accepted source/index status in their stated architecture scopes.
- Separate dependency, browser-evidence, release, deployment, and publication transitions remain review-gated.

### Required posture

- Review identity, role, scope, subject, hash binding, outcome, reason codes, and time must be authenticated outside the renderer.
- A UI button, checkbox, badge, hover state, or locally persisted flag cannot approve anything.
- A renderer may show `PENDING`, `APPROVED`, `CHANGES_REQUESTED`, `REJECTED`, or another accepted finite state only as a projection of the owning review record.
- Independent map-runtime, security, policy, accessibility, and release stewardship remains **NEEDS VERIFICATION**.

[Back to top](#top)

---

<a id="8-authority-6--not-the-publication-authority"></a>

## 8. Authority 6 — NOT the publication authority

### Boundary

Loading, displaying, caching, exporting, deploying, or making a route reachable does not promote an object to `PUBLISHED`. Publication requires a separately governed release decision and applied transition, with evidence, validation, policy, review, integrity, correction, and rollback support appropriate to consequence.

### Current repository evidence

| Surface and date scope | Finite result | Non-effect |
|---|---|---|
| Historical LayerManifest admission | `PASS / HOLD / DENY / ERROR` | `PASS` is registration eligibility only |
| Historical admission result | `registryMutated: false` | No layer registry change |
| Historical admission result | `maplibreSourceCreated: false` | No renderer source |
| Historical PMTiles cache decision | `PASS / HOLD / DENY / ERROR` | No cache or network mutation |
| Acquisition workflow | `PASS` or structural `HOLD` may make the job green | No dependency, renderer, release, deployment, or publication authority |
| Readiness classifier | `READY / HOLD / ERROR` | `READY` would be review eligibility only |
| Current readiness scan | Exact 6.9.0; all twelve classifier slots `NOT_RUN` | Full qualification remains `HOLD` despite the bounded browser cases |
| Current acquisition scan | Raw acquisition stays within the package and exact Site exception | Structural `HOLD`; no authority is created |

The `transition`, `release`, `correction`, `withdrawal`, `supersession`, and rollback records remain distinct from the renderer and from each other.

### Required posture

A concrete loader must not run until the accepted release profile identifies:

- the exact carrier and digest;
- the governing release state and subject binding;
- public audience and policy obligations;
- evidence and review closure;
- stale, correction, withdrawal, and supersession behavior;
- a valid rollback target;
- alias, cache, tile, search, graph, Evidence Drawer, and AI invalidation obligations where applicable.

Operational transition application and consumer invalidation remain **HOLD / NEEDS VERIFICATION**.

[Back to top](#top)

---

<a id="9-authority-7--not-the-ai-authority"></a>

## 9. Authority 7 — NOT the AI authority

### Boundary

The browser renderer does not call Ollama, OpenAI, another model provider, a vector store, or a graph/model runtime directly. Generated language must not be embedded in a feature property, popup, style, tile, or screenshot and presented as evidence.

### Current repository evidence

- The retired renderer-neutral bridge and its tests excluded model-runtime calls; the old Explorer README made a matching declaration.
- These historical checks do not establish present Site or hosted application egress.
- Current Focus Mode and AI architecture remain separately governed concerns. The MapLibre acquisition scan is not an AI-egress validator.

### Required posture

```text
map selection + time + scope
  -> governed client
  -> resolved admissible evidence
  -> policy and sensitivity checks
  -> governed AI adapter when allowed
  -> ANSWER / ABSTAIN / DENY / ERROR
  -> citations, limitations, receipt, and correction state
```

The renderer may display the returned finite result. It may not change the outcome, invent citations, infer confidence from pixels, or authorize a map action with release or policy significance.

[Back to top](#top)

---

<a id="10-renderer-as-downstream-contract"></a>

## 10. Renderer-as-downstream contract

Keep the retired trust fixtures, current package/Site implementation, bounded browser results and still-held operational qualification distinct.

### 10.1 Bounded clauses and their evidence age

| Clause | Historical Explorer behavior (C-1–C-7); current validators (C-8–C-9) | Limit |
|---|---|---|
| **C-1 — Selection is not evidence** | Strict renderer-neutral selection envelope | Synthetic/fixture-driven input |
| **C-2 — Resolve through an injected seam** | Resolver is supplied by composition, not hard-coded | No live governed transport established |
| **C-3 — Evidence cannot widen silently** | Drawer evidence must be a subset of selection refs | Ref authenticity not proved |
| **C-4 — Missing support abstains** | Empty evidence refs return `ABSTAIN` without resolver call | Local bounded outcome |
| **C-5 — Failures do not leak** | Resolver failures become fixed safe `ERROR` copy | Does not prove production logging/redaction |
| **C-6 — Admission is non-mutating** | Registry and MapLibre-source flags fixed false | Fixture-only eligibility |
| **C-7 — Cache decision is non-mutating** | Cache/network flags fixed false | No Service Worker or CacheStorage proof |
| **C-8 — Structural inventory is non-authoritative** | Acquisition scan emits explicit false authority fields | Bounded repository roots only |
| **C-9 — Runtime readiness is finite** | Exact candidate and twelve probe names produce `READY / HOLD / ERROR` | No authenticated probe record |

### 10.2 Implemented architecture/runtime clauses

| Clause | Current implemented behavior | Limit |
|---|---|---|
| **C-10 — KFM-owned port** | `MapRuntimePort` and serializable KFM-owned values are exported from `@kfm/maplibre` | Initial surface; future expansion remains compatibility-governed |
| **C-11 — Reusable seam and scoped exception** | `packages/maplibre/` is the reusable home; ADR-0006 §2.6 lists exactly three Site acquisition paths | Structural inventory returns `HOLD`; Three.js conformance is separately unresolved |
| **C-12 — Exact dependency ownership** | Package and Site manifests pin exact `maplibre-gl@6.9.0` | No plugin, protocol, source, release, deployment, or publication authority |

### 10.3 PROPOSED / HOLD clauses

| Clause | Required future behavior | Current blocker |
|---|---|---|
| **C-13 — Released-layer loader** | Loader resolves release, policy, evidence, integrity, correction, and rollback state before renderer registration | No concrete loader |
| **C-14 — Authenticated browser proof** | All twelve required probes bind exact source, package, browser, fixtures, environment, results, and review | Issue #2906 remains open |
| **C-15 — Consumer correction/rollback** | Current release pointer, caches, selections, drawers, exports, and downstream projections invalidate or supersede visibly | No operational integration proof |
| **C-16 — Public runtime controls** | CSP, worker, egress, authentication, telemetry, and error posture are measured in the deployment profile | The hosted capture is bounded; broader deployment controls are not established here |

### 10.4 Graduation sequence

```text
accepted architecture decision (complete)
  -> one physical package / adapter home (complete)
  -> exact dependency + lock + initial port/adapter (complete)
  -> enforce package seam and accepted Site exception (structural HOLD)
  -> resolve separate peer-renderer and supply-chain questions
  -> released public-safe fixture loader
  -> accepted browser and long-session evidence (six families have bounded cases)
  -> correction / withdrawal / rollback rehearsal
  -> independent review
  -> separately governed release and deployment decisions
```

No step may be inferred from a later-looking file, a successful fixture, or a green workflow.

[Back to top](#top)

---

<a id="11-boundary-enforcement"></a>

## 11. Boundary enforcement

### 11.1 Current enforcement surfaces

| Surface | Scope | Finite behavior | Current limit |
|---|---|---|---|
| `assess_acquisition_inventory.py` | Bounded manifests and executable/package/test/example/runtime/public-web roots | `PASS / HOLD / FAIL / ERROR` | Permits package acquisition and exactly three Site paths; no operational admission |
| `maplibre-acquisition-inventory.yml` | Read-only no-network orchestration | Allows structural `PASS` or `HOLD`; fails `FAIL`/`ERROR` | Path-scoped; this docs edit does not itself trigger it |
| `validate_v6_readiness.py` | Exact `6.9.0`, ESM/ES2022, Site seam/import checks and twelve slots | `READY / HOLD / ERROR` | Review eligibility only; current `HOLD` |
| Package browser suite and report extractor | Seven synthetic Chrome cases; source/environment/report binding | Test result and exact reconstructed-report comparison | Six bounded families; not full readiness or deployed acceptance |
| Retired Explorer policy, drawer, admission and cache tests | Historical app paths only | Historical fixture outcomes | Absent from current tree; no current Site coverage claim |
| Code review | Comparison against this boundary and accepted ADRs | Review outcome | Authority and independence require verification |

### 11.2 Current acquisition findings

The bounded acquisition validator is designed to report:

- manifest dependencies;
- static and type imports;
- raw renderer re-exports;
- dynamic imports;
- CommonJS `require`, Node `createRequire` aliases, and explicit `import.meta.resolve` / `require.resolve` module resolution;
- stylesheet `@import` acquisition from renderer packages, including quoted and `url(...)` forms;
- renderer CDN URLs and browser globals;
- worker construction;
- protocol registration; and
- parallel active package homes.

Before applying those patterns, the validator masks bounded JavaScript line/block,
HTML, and stylesheet block comments while preserving quoted runtime strings,
regular-expression literals, and line positions. A bounded expression-context check
distinguishes regex literals from division before comment masking. This prevents regex
contents from hiding active acquisition or exposing inert comment examples without
treating a quoted CDN URL or active stylesheet import as inert.

Import, `require`, re-export, and stylesheet `@import` forms are matched on a second
view that also blanks string and template-literal contents (keeping delimiters,
`${...}` expressions, and offsets) and, in HTML, everything outside tags and
`<script>`/`<style>` contents. Specifiers are read back from the original text, so a
quoted or `<pre>` example of an import is data, not acquisition. If that lexer meets
an unterminated literal it falls back to the comment-masked view, which can only
over-report. Profile `kfm-maplibre-acquisition-inventory-v16` carries this change.

It treats `packages/maplibre/**` and the exact three paths in ADR-0006 §2.6 as
the permitted acquisition seams. Lookalike or nested Site seam names are not
exceptions. Acquisition elsewhere produces `ACQUISITION_OUTSIDE_CANDIDATE_SEAM`;
parallel active package homes also fail closed. Documentation links, CSS class
assertions and package-local filenames alone are not renderer acquisition.

The November 30 scan returned `HOLD / RENDERER_ACQUISITION_PRESENT`, with 931
files scanned and no outside-seam finding. It found two manifest dependencies,
five static imports, one re-export, one dynamic import, one CSS import and one
protocol registration. The older v14 package-only finding belongs to the August
snapshot. Neither result approves dependencies, protocol data or deployment.
The finite renderer-name patterns also do not resolve the Three.js question
recorded in proposed ADR-0050.

The former standalone performance harness is retired and exits with a finite `WORKFLOW_HOLD` before acquiring a renderer or network endpoint. That retirement and a clean outside-seam inventory do not establish that the concrete Explorer runtime is activated, released, deployed, or published.

### 11.3 Twelve runtime probes still required

Every classifier slot is currently **`NOT_RUN`**. The table records separate
CI observations; it does not change those machine statuses or declare a probe accepted.

| Required profile | November 30 bounded observation | Remaining acceptance |
|---|---|---|
| `webgl2_failure_handling` | WebGL-disabled finite failure | Broader environment/support review |
| `worker_csp_loading` | Allowed and denied local worker cases | Deployed worker/CSP combinations |
| `style_spec_v25` | Selected expressions; actual style-spec 26.4.4 | Full intended style behavior and legacy-key reconciliation |
| `geojson_set_data` | Move/replace/clear/restore | Broader data and sustained-update coverage |
| `query_rendered_features` | Filters, ordering, visibility and camera | Broader rendered-query behavior |
| `visual_pixel_diff` | No qualifying case | Visual comparison and review |
| `image_source_texture_reclamation` | Bounded texture API balance | Longer sessions, hardware/memory and source variants |
| `query_rendered_features_tile_churn` | No qualifying case | Multi-tile churn and stale-selection checks |
| `pmtiles_vector_tile_loading` | No qualifying case | PMTiles loading and finite failures |
| `terrain_dem_regression` | No qualifying case | DEM/terrain regression evidence |
| `evidence_drawer_selection_stability` | No current application-flow case | Real drawer stability through renderer changes |
| `headless_render_parity` | No qualifying parity case | Headless/interactive comparison |

All twelve need exact source/version, browser, fixture, environment, result and
review bindings appropriate to their claim. Missing, stale or unauthenticated
evidence keeps readiness on `HOLD`. [Issue #2906](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/2906)
tracks the remaining qualification; the six observed families are partial progress.

### 11.4 Validation for this documentation change

The minimum source-level checks are:

- parse the KFM Meta Block as YAML;
- exactly one H1;
- unique explicit anchors and resolved local fragments;
- balanced code fences and HTML details blocks;
- stable Markdown table column counts;
- repository-relative link closure against the proposed head;
- no tabs, trailing whitespace, secrets, or protected detail;
- final newline;
- exact changed-path comparison; and
- generated authoring receipt with pending human review.

Repository-native and hosted checks remain separate execution evidence.

[Back to top](#top)

---

<a id="12-anti-patterns"></a>

## 12. Anti-patterns

| Anti-pattern | Negative authority | Fail-safe response |
|---|---:|---|
| Client state, tile bytes, or cache entry treated as canonical truth | 1 | Re-resolve governed release/evidence state; hold stale or mismatched content |
| Mutable `latest` or URL used as sole release identity | 1 | Bind immutable release, artifact, and policy identity |
| URL, attribution, source-layer, or plugin metadata treated as source admission | 2 | Require admitted source identity and role upstream |
| Client role check or style filter used as policy | 3 | Deny/generalize before delivery; render the upstream decision |
| Hidden style layer described as redaction | 3 | Treat as exposure defect; remove restricted bytes |
| Popup, tooltip, legend, or feature property treated as evidence | 4 | Route selection to governed evidence resolution |
| Renderer widens returned evidence beyond clicked scope | 4 | `ERROR` and no substantive claim |
| UI badge or checkbox treated as review approval | 5 | Require authenticated review record |
| `addSource`, `addLayer`, visibility, cache fill, build, or deploy treated as publication | 6 | Require governed release transition and public carrier closure |
| Green structural `HOLD` described as operational readiness | 6 | Report the exact bounded result and preserve the HOLD |
| Browser calls model/vector/graph runtime directly | 7 | Deny egress; route through governed API/AI adapter |
| Generated language embedded in feature properties as truth | 7 | Remove or label as unadmitted interpretation; cite or abstain |
| New renderer acquisition treated as authorized by an existing manifest or fixture | C-10–C-14 | Recheck the accepted seam, dependency review and #2906 evidence scope |
| Parallel `packages/maplibre*` homes | C-11 | Fail closed; adopt one migration/survivor decision |
| Documentation says the seam is accepted because a placeholder path exists | All | Correct the document; path presence is not decision authority |
| 2D and 3D views diverge in evidence, policy, time, release, or correction state | All | Hold the view; require parity and a reality-boundary note where synthetic |

[Back to top](#top)

---

<a id="13-open-questions-and-adr-triggers"></a>

## 13. Open questions and ADR triggers

### 13.1 Active governance and evidence work

| Open item | Current status | Owning decision or evidence |
|---|---|---|
| Keep `packages/maplibre/` as the sole reusable home | **ACCEPTED / IMPLEMENTED initial slice** | ADR-0006; changes require an amendment or successor |
| Preserve `MapRuntimePort` and one package-owned concrete adapter seam | **ACCEPTED / IMPLEMENTED initial slice** | ADR-0006 and package tests |
| Keep MapLibre as the sole normal browser renderer family | **ACCEPTED architecture** | ADR-0007; peer renderers require a scoped accepted exception |
| Keep the current Site inside ADR-0006 §2.6 and resolve the Three.js exception | **SCOPED MAPLIBRE EXCEPTION / THREE.JS UNRESOLVED** | ADR-0006; proposed ADR-0050 and accepted ADR-0007 |
| Complete license/provenance, broader CSP, browser, and supply-chain review | **HOLD / NEEDS VERIFICATION** | Exact dependency exists; broader review evidence remains separate |
| Complete exact `6.9.0` browser/long-session qualification | **HOLD — six families have bounded cases, all twelve classifier slots NOT_RUN** | Issue [#2906](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/2906) |
| Implement a released public-safe layer loader | **PROPOSED** | After consumer-boundary, source, policy, evidence, release, and browser gates close |
| Authenticate live evidence, policy, review, release, and correction transport | **UNKNOWN** | Governed API/runtime integration |
| Prove alias, cache, tile, drawer, search, export, AI, and graph invalidation | **NEEDS VERIFICATION** | Correction/rollback rehearsal |
| Integrate fixture-first 3D admission, reality-boundary, and representation-receipt evidence with any future renderer loader | **PROPOSED / HOLD** | After consumer-boundary, runtime, policy, review, source, and release closure |
| Decide whether renderer telemetry is opt-in, class-allowlisted, or both | **PROPOSED** | Privacy/operations decision |
| Decide whether `MapRuntimePort` stays in-process or gains worker/iframe isolation | **PROPOSED** | Architecture/security decision |
| Encode the seven negative authorities as machine data | **PROPOSED / owner decision required** | Do not create a new policy or contract home from this docs change |

### 13.2 ADR triggers

An accepted ADR or amendment is required before:

- changing the accepted physical adapter/package home;
- changing the accepted sole/default renderer-family rule;
- creating a second peer renderer or independently evolving package home;
- changing the trust direction so the browser resolves canonical evidence or policy directly;
- allowing public clients to reach internal stores or model runtimes;
- changing the seven negative authorities;
- treating renderer telemetry as a new evidence or publication input; or
- making 3D/synthetic scenes authoritative without equivalent evidence, policy, release, correction, and reality-boundary controls.

[Back to top](#top)

---

<a id="14-related-docs"></a>

## 14. Related docs

| Reference | Current role | Reading posture |
|---|---|---|
| [`README.md`](README.md) | Map Master lane entry point and direct-child map | Repository-present but stale on ADR, package, dependency, adapter, and current-app facts |
| [`../map-shell.md`](../map-shell.md) | Explorer composition and implementation lineage | Reverify dated app-path claims against the current tree |
| [`../maplibre-master.md`](../maplibre-master.md) | MapLibre component/function/feature and graduation register | Repository-grounded lineage; reverify decision and implementation claims against current package evidence |
| [`../ui/MAP_RUNTIME_BOUNDARY.md`](../ui/MAP_RUNTIME_BOUNDARY.md) | Detailed proposed port/adapter lineage | Proposal-era and partially stale; useful design input |
| [`VIEWER_VERIFICATION.md`](VIEWER_VERIFICATION.md) | Verification-before-render guidance | Draft; browser enforcement requires current evidence |
| [`LAYER_LIFECYCLE.md`](LAYER_LIFECYCLE.md) | Layer, manifest, runtime-admission, release, correction, and rollback boundaries | Repository-grounded; fixture-first and operational loader/release held |
| [`EVIDENCE_DRAWER.md`](EVIDENCE_DRAWER.md) | Click-to-evidence presentation boundary | Draft guidance; historical fixture proof does not qualify the current Site |
| [`TILE_ARTIFACTS.md`](TILE_ARTIFACTS.md) | Tile carrier and integrity concepts | Draft guidance |
| [`2D_3D_PARITY.md`](2D_3D_PARITY.md) | Renderer-neutral trust parity across 2D, 2.5D, globe, and 3D candidates | Repository-grounded; candidate admission is fixture-first and renderer/runtime release remains held |
| [`../../adr/ADR-0006-maplibre-boundary--only-maplibreadapter-imports-maplibre.md`](../../adr/ADR-0006-maplibre-boundary--only-maplibreadapter-imports-maplibre.md) | Adapter/acquisition decision | Accepted architecture |
| [`ADR-0007`](<../../adr/ADR-0007 — MapLibre GL JS Is the Sole Browser-Side Renderer.md>) | Renderer-family decision | Accepted architecture |
| [`../../adr/ADR-0029-adopt-directory-governance-standard-v2.md`](../../adr/ADR-0029-adopt-directory-governance-standard-v2.md) | Placement authority | Accepted |
| [Historical Explorer evidence](#historical-explorer-evidence) | Retired selection, layer-admission and PMTiles cache fixtures | Historical source/test evidence only |
| [`Acquisition inventory`](../../../tools/validators/maplibre/assess_acquisition_inventory.py) | Structural package and Site seam checks | Bounded executable / current structural HOLD |
| [`Readiness classifier`](../../../tools/validators/maplibre/validate_v6_readiness.py) | Exact `6.9.0` and twelve required profiles | Bounded executable / current HOLD |
| [`packages/maplibre/`](../../../packages/maplibre/) | Accepted reusable package home | Use current source and the dated browser subsection; older README claims also need source verification |
| [`Browser suite`](../../../packages/maplibre/tests/browser-runtime.test.mjs) | Seven synthetic cases across six families | Not full qualification |
| [`Site seam`](../../../apps/site/source/app/maplibre-seam.ts) | Current separate-build exception | Exact scope in ADR-0006 §2.6 |
| [`ADR-0050`](../../adr/ADR-0050-bounded-site-subsurface-three-scenes.md) | Proposed Site Three.js exception | Not accepted |


[Back to top](#top)

---

<a id="15-appendix"></a>

## 15. Appendix

### 15.1 The seven negative authorities — at a glance

```text
THE BROWSER RENDERER IS NOT:

1. canonical truth store
   -> evidence, semantic records, lineage, and governed release state remain upstream

2. source registry
   -> source admission, role, rights, and identity remain upstream

3. policy engine
   -> policy evaluation and public-safe transformation remain upstream

4. citation authority
   -> a rendered feature scopes evidence resolution; it is not evidence

5. review authority
   -> authenticated review records and accountable roles remain upstream

6. publication authority
   -> rendering, caching, deployment, and visibility are not promotion

7. AI authority
   -> model use stays behind governed evidence, policy, and finite outcomes
```

### 15.2 Current maturity card

| Evidence level | November 30 status |
|---|---|
| Architecture | ADR-0006/0007 accepted; Site MapLibre exception explicit; ADR-0050 proposed |
| Implementation | Package adapter/port/worker and separate Site seam present; both manifests 6.9.0 |
| Structural checks | Acquisition v16 HOLD; readiness v5 HOLD with twelve NOT_RUN slots |
| Browser execution | Seven synthetic headless cases across six bounded families; six families without a qualifying case |
| Historical examples | Retired Explorer selection, admission, cache and null-runtime descriptions remain dated design evidence |
| Public readback | Separate hosted branch capture completed; earlier basemap failure cause unresolved |
| Acceptance still open | Full qualification, live trust coupling, independent review, correction, rollback and operational identity |

### 15.3 No-loss modernization ledger

| Prior element | Disposition |
|---|---|
| Document ID, path, H1, and top anchor | Preserved |
| Sections 1–15 and their heading identities | Preserved and expanded |
| Seven negative authorities | Preserved as the architecture spine |
| “Renderer is downstream of trust” rule | Preserved and grounded |
| `path-PROPOSED` / `OPEN-DR-12` claim | Removed as stale after accepted ADR-0029 |
| `data/published/` as canonical truth store | Corrected: released public-safe carrier lane |
| Gate-letter and authority-home certainty | Replaced with current object-family and decision boundaries |
| `MapLibreAdapter` as literal sole importer | Corrected to the reusable package seam and exact ADR-0006 Site exception |
| August implementation/version/pin claims | Complete prior blob pins retained as historical; immutable prior document linked |
| Retired Explorer fixtures described as current | Relabeled historical; current Site equivalence requires separate proof |
| Browser execution versus accepted qualification | Seven passing cases recorded without changing the twelve NOT_RUN statuses |
| Browser routes, CSP, runtime, release, and cache behavior implied as current | Bounded as PROPOSED, HOLD, UNKNOWN, or fixture-only |
| Cesium peer-renderer assumption | Corrected in the repository-grounded 2D/3D companion to renderer-neutral trust parity; ADR-0007 now prohibits peer renderers by default without an accepted scoped exception |
| Truth-label legend with `INFERRED` replacing a core label | Replaced with the core four labels |
| Related links and relative paths | Corrected to repository-present targets |
| Publication or authority effect | Explicitly none |

### 15.4 Maintenance and rollback

**Review this page when** any of these change: ADR-0006/0007 status; package home; renderer dependency or lockfile; acquisition validator; concrete adapter; map-selection bridge; release/admission profile; browser probe record; plugin/protocol policy; public exposure; evidence/policy transport; correction; rollback; or deployment.

**Rollback of this documentation change:** revert the documentation commit. No dependency, lockfile, runtime, registry, cache, source, release record, deployment, or public carrier is changed by this page.

### 15.5 Source pins

<details>
<summary>Current source hashes and preserved August evidence snapshot</summary>

The November source pins describe the inspected main base. The August block is
historical and does not assert that its retired paths still exist.

```yaml
evidence_snapshot:
  repository: bartytime4life/Kansas-Frontier-Matrix
  base_ref: main
  base_commit: 0d0f38cbff799dd2fdcbb79b4c866f48891b5a4e
  target_prior_blob: a42b846750e7ed97fe4f8a5624defa183a0cf310
  adr_0006_blob: 62a8fa14b832ad1dfcadc22e75181cb841483f64
  adr_0007_blob: 48f701762dc95866641cc9cae0a1eaff99e45f87
  adr_0050_blob: 7adf6d2eb6958dea4ea544088622994aea08f819
  package_manifest_blob: 0714a01534efc74d4b19392b8f6805e09facce32
  lockfile_blob: 4e485794b817f51d58f3fc3beac6d2cfeaf5aa08
  port_blob: 5a033319649d5fa55fabbab4d077e29d5235980c
  adapter_blob: 42a4cecb7f955c66b6018d312075b43bac22430f
  vite_adapter_blob: f8380f0f9155419001dbcbd2fb9c8cad96c01b29
  site_manifest_blob: 7e5e984dd15948f1a5372e430fca1eee881952dc
  site_seam_blob: 95662ba88cfd0028651a2a111aeecf86c5f6314f
  site_stylesheet_blob: d7e6b70f15e229336d63ec47feb6c6458eda6220
  browser_test_blob: ebdfd2f9962c5ef5eae2dcb033fae97f420241f9
  browser_report_blob: 719c2fa343654477d8c52b4c451357ac206fca9e
  acquisition_inventory_blob: dfade5cdf8f3a1f7f8294f7e62830c45d66b50a4
  readiness_validator_blob: be26ef1f7089f3d4ce6d0ffcf191b56c078fc104
historical_snapshot_2026_08_29:
  repository: bartytime4life/Kansas-Frontier-Matrix
  base_ref: main
  base_commit: c7ef0eaa9170aec6def180261c560b1bfa7f91c8
  authoring_base_commit: c7ef0eaa9170aec6def180261c560b1bfa7f91c8
  target_prior_blob: 1622e9fabe2b63fd1e07d6222a2f4546c7366945
  lane_readme_blob: e26f81e3452b812b70ef25b4b7f791be72e88154
  map_shell_blob: b0ae23f2399c019a737a27c6aaaf0d34323b1fb7
  maplibre_master_blob: b53ecbf447afb0a9828b10ae0c1910d683dbff5b
  directory_rules_blob: fd49a0b83e55cef52c1124281f093e263526898d
  directory_rules_adr_blob: a4de0d7a96b78da59cfc499d1025e1508afd8dd9
  codeowners_blob: dd2a84aa514d8ecd9208bc347f90f9a2ed37dd61
  adr_0006_blob: 4bf4292dc05a85fd4cd829c491808b13894bc223
  adr_0007_blob: 2482eea382fd97e68544bb04bc2e2ea1e1cedebe
  maplibre_package_manifest_blob: f6d450af19c33011e159e123c8a07ca2bca6dfd3
  maplibre_package_entry_blob: 08a48ac008665317833a9476b21cd35b1679c595
  maplibre_port_blob: 2f267f0f5e542f64131bbf43b5af1dbbfc3d4348
  maplibre_null_runtime_blob: f67d5f90fe58ce49b5e6496cd4398688e35b6399
  maplibre_adapter_blob: f198c5b5d1ffb1b88cd795e1fd35cbdcd5f733d7
  maplibre_vite_adapter_blob: e9cf66060d34780df53d04fb1284edd921d3a6a0
  explorer_adapter_blob: 663ba0f7a05498948f67d644387c73ab19d5c16c
  explorer_site_readme_blob: 3f2821cf221bb3b44e8e1236fe409edb34174787
  map_selection_bridge_blob: 18d61ea0ef2fbe2fc2f3cc9d42291c101003037f
  map_selection_test_blob: 953bf536f1d3062c194a09855ed3dde4bc9fa311
  layer_admission_blob: 895100728c9eb676b9e2aef84680073142694b27
  pmtiles_cache_blob: 9e52c7c186ce72d56e2728c8c1a35737fe5f1540
  acquisition_inventory_blob: 2c6d2b709e2cf4a519b32c2274820008a18ad0f4
  acquisition_workflow_blob: 3cba141b59aba19a02759a0f8e1c74e893fe9a93
  readiness_validator_blob: 2e79257aa64890ff7e2fca4d8b793970baa27f89
  original_explorer_composition_blob: 5049930e8b9fb0b6e5724a83b4ea018f65395bd3
  direct_explorer_manifest_blob: 6a1554ecaa12894b518921deb6eb46560b111fe9
  direct_explorer_runtime_blob: 579375ad1844a3c272bd363644e6d1882d6c8c86
  legacy_adapter_test_blob: 97d44069b0a5ab4a82b1e1fc48665e905c08a287
  two_d_three_d_parity_blob: 0c56d7a27a1d26d34779b4a40f576e06d79a6c6a
  layer_lifecycle_blob: 630557b79421e70033a9a2d906c3c472be714ecb
```

</details>

---

**Related (mini)** · [`README.md`](README.md) · [`../map-shell.md`](../map-shell.md) · [`../maplibre-master.md`](../maplibre-master.md) · [`VIEWER_VERIFICATION.md`](VIEWER_VERIFICATION.md) · [`EVIDENCE_DRAWER.md`](EVIDENCE_DRAWER.md) · [`2D_3D_PARITY.md`](2D_3D_PARITY.md)

**Last updated:** 2026-11-30 · **Doc version:** v2.7-draft · **Doc status:** repository-grounded draft · **Browser evidence:** seven bounded cases · **Full qualification:** HOLD · **Publication effect:** none

[Back to top](#top)
