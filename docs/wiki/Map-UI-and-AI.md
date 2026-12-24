<!--
KFM_WIKI_SOURCE
page_id: Map-UI-and-AI
title: Map, UI, and AI
status: source-grounded orientation; independent review pending
updated: 2026-12-24
authority: orientation-only; repository evidence and adopted authority outrank this page
source_path: docs/wiki/Map-UI-and-AI.md
previous_evidence_checkpoint: main@d4d84171653a2f2582b48ece511dc010857fde15; historical-hosted@bbcec824fe57e6be0409ba1e35d737fa99581560
reviewed_sources: main@c2f8703f41fc35bae75a247a69856844a3f1fc27; hosted@f13cf9a4d505bcd75db40ed5596ce5ab6da3d124; live site opened 2026-12-24; December 14 edition used main@fcc5df777150e40430b7570833297a6c00fb1141 and hosted@ccdf1e3d112420cf6eb82c16354a44bd289e0e09
publication_effect: native wiki documentation only; no application deployment or data release
-->

<a id="top"></a>

# Map, UI, and AI

**Every layer on the map says who published it, what time it shows and what it cannot tell you. The chat helps you look. It is
not a source.**

<a href="https://kansasfrontiermatrix.com/?ctx=usgs-streamflow"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/screens/map-river-gauges.webp" width="100%" alt="The live map of Kansas with one layer on. Colored circles mark river gauges, and the panel beside the map names the U.S. Geological Survey as the source and gives the exact time of the readings."></a>

<sub>River gauges on the live map, December 24, 2026, 11:10 AM Central. A filled circle is a gauge with a reading, and a larger one carries more
water. Blue is rising, purple is falling and green is steady. Data: U.S. Geological Survey, which can still revise it. Select the picture to open
the map with today's readings.</sub>

[Open the map](https://kansasfrontiermatrix.com/) · [Website tour](website-tour.md) · [How KFM works](how-it-works.md)

## Choose what to see

Open **Layers** at the top of the map. The panel has four parts:

| Part | What is in it |
|---|---|
| **On map** | What is on now, with its source, its status and a slider to make it lighter |
| **Browse** | Every layer in 22 topics, from weather and water to roads and history |
| **Imagery** | Pictures from satellites and aircraft, by date |
| **Status** | How each source answered, with its details and limits |

**Start with a purpose** turns on a small set that fits together, such as Rivers & watersheds, Fire season or Trails west.
The map can show 60 layers that come straight from the organizations that publish them, and none of them is on until you
choose it. The screen that greets you also has 21 ready-made maps by topic, and five
[map guides](https://kansasfrontiermatrix.com/explore) each walk you through one.

## What every layer tells you

Open **Details & controls** under a layer, then **Source details & quality**.

| You can read | Why it matters |
|---|---|
| Who publishes it, with a link | You can check the original |
| How often it is updated, and the time you are looking at | A picture from this morning is not the weather now |
| What it cannot tell you | River gauges, for example, say nothing about a stretch of river without a gauge |
| What a gap means | A missing gauge reading is shown as missing. It is never shown as zero |

The status beside the name is just as useful:

| Status | What it means |
|---|---|
| **Displayed** | The source answered, and you see what it sent |
| **Displayed · partial response** | Only part of the answer arrived, so expect holes |
| **Selected · no features in response** | The source answered and has nothing for this place and time |
| **Selected · not displayed** | It is on but out of sight, usually because you need to zoom in |
| **Held** | The source does not cover the date on the timeline, or it needs the flat map |
| **Loading** | The source has not answered yet |
| **Unavailable** | The source did not answer. That does not mean there is nothing to see |

## Three kinds of chat

Open **Chat with KFM**. The buttons above the box give very different kinds of answers:

| Button | What it does | How far to trust it |
|---|---|---|
| **Find** | Looks up places and layers by name, without AI | It finds what is in its lists, and nothing else |
| **Ask** | An AI writes an answer | A starting point. It can be wrong, and its answers are not released data |
| **Evidence** | Searches released records, without AI | It shows only what it can support. When it cannot answer, it says so and gives no number |

**What the AI is told.** With each question it gets the date you chose, the names of up to 14 layers that are on, and the title,
source and date of the item you selected. It does not see your screen or the exact area you are looking at. If the map is
using your own location, or you selected a protected place, the layers and the item stay in your browser.

**What it cannot do.** It has no files, no internet and no controls of the website. Your question goes to a project-managed
inference service. The conversation stays in your browser tab, and a finished answer expires on the service after 15
minutes.

## Follow a map claim back to its source

1. Select the thing on the map. Its record shows the value with the source, the date and the limits.
2. Follow the link to the publisher and find the same value there.
3. Write down the date of the data as well as the day you looked.
4. If a number changes between two visits, compare those dates before you decide that the land or the river changed.
5. If the chat gives you a number without a source, treat the question as open.

For a number you want to publish, start from the [data catalog](data-catalog.md) or a
[county page](https://kansasfrontiermatrix.com/counties). Those come from files with a release record, so they stay the same
until a new version is released.

**Share current view** copies a link that opens the same map settings again. The sources may have newer data by then, so make a
dated report if you need to keep what you saw.

## For developers

The live website is built from the
[website branch](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/a0-hosted-ai-web-20261017). These files hold what
this page describes, as published on December 24, 2026:

| To change or check | Look at |
|---|---|
| The outside layers, with their sources, limits and gap rules | [`app/live-context.ts`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/f13cf9a4d505bcd75db40ed5596ce5ab6da3d124/app/live-context.ts) |
| Topics, the layer catalog and the status words | [`app/layer-workspaces.ts`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/f13cf9a4d505bcd75db40ed5596ce5ab6da3d124/app/layer-workspaces.ts) |
| The three kinds of chat | [`app/assistant/workspace.tsx`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/f13cf9a4d505bcd75db40ed5596ce5ab6da3d124/app/assistant/workspace.tsx) and the [public chat guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/f13cf9a4d505bcd75db40ed5596ce5ab6da3d124/docs/public-hosted-ai.md) |
| Shared links | [`app/map-share-dialog.tsx`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/f13cf9a4d505bcd75db40ed5596ce5ab6da3d124/app/map-share-dialog.tsx) |

[Repository Map](Repository-Map.md) shows how this branch relates to `main`.

<details>
<summary>Notes from earlier editions: December 14, November 11, October 27 and October 9, 2026</summary>

## Follow a map claim back to its source

Open the layer key and record the [source date](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/map-key-and-source-dates-20261106.md), extent and selection. If a number changes, compare the source edition before attributing the change to the landscape. For a long text field, check the [reader warning](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/collection-browser-usability.md) before combining passages. If a chat response lacks supporting evidence, keep the factual claim unresolved. See the [public response rules](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/public-hosted-ai.md).

## December map and research controls

The hosted branch supports [dated satellite selections](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/satellite-library.md), [Fauna record density and managed areas](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/fauna-map.md) and [terrain recovery diagnostics](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/terrain-readiness-diagnostics.md). Record the layer, place, source date and attribution before interpreting an image. Receipts from the local Studio apply to their private review context. The signed release decision and any public answer have separate evidence requirements.

## Repository update — November 11, 2026

Main `d4d84171653a2f2582b48ece511dc010857fde15` includes merged Explorer
recovery, replay-inspection and Flight/Zod corrections. The
[repository review](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/reports/documentation-currentness-review-20261111.md)
separates current source and recorded validation from the historical public
website and media qualification below. Use the
[Explorer guide index](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/apps/site/source/docs/README.md)
for current usage. This source update does not synchronize the native wiki or
establish a new deployed version.


## Public application · October 27, 2026

Use [the public Node composition](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/bbcec824fe57e6be0409ba1e35d737fa99581560) for the October 27 Explorer,
map controls and server-mediated AI. The [moving tour](visual-tour.md) shows dated
renderer output; [Project Status](Project-Status.md) gives the actual build/test scope.
The [public AI guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/public-hosted-ai.md) describes anonymous discussion,
source context, configured inference and explicit unverified interpretation. This
session did not qualify the current live model, worker or answer quality.

The October 9 material below is historical Sites-lineage orientation. Its private
Site metadata and local bridge descriptions do not establish today's public Node
behavior. Keep its original source identities when using it as historical evidence.

<details>
<summary>Historical October 9 reference</summary>

## From interaction to evidence

**Design the investigation around place, time, and the selected source.**

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/9666e026682c514c0086155a8754cbe58abed0eb/docs/brand/readme/kfm-focus-mode-dark.svg" /><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/9666e026682c514c0086155a8754cbe58abed0eb/docs/brand/readme/kfm-focus-mode.svg" alt="Illustrative map investigation with contextual controls and a focused explanation panel." width="100%" /></picture>

<sub>Illustrative project artwork; not a runtime screenshot or measured data.</sub>

### The user journey and the state it owns

| Moment | User intent | State that must stay attached |
|---|---|---|
| Frame an area | Establish where to investigate | Accepted area, source selection and time |
| Inspect a record | Understand an observation or interval | Stable record identity, units, original description and limitations |
| Compare two years | Examine compatible historical views | Product identity and separate observation periods |
| Save an investigation | Return to the same setup | Settings and eligible source IDs; fresh data is loaded on reopening |
| Create a report | Keep a dated account | Captured context, provenance and privacy state |

The [research tools guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/9666e026682c514c0086155a8754cbe58abed0eb/apps/site/source/docs/map-research-tools.md) explains nearby dossiers, filtered source lists and report capture. The [research-context model](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/9666e026682c514c0086155a8754cbe58abed0eb/apps/site/source/app/research-context.ts) and [its tests](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/9666e026682c514c0086155a8754cbe58abed0eb/apps/site/source/tests/research-context.test.mjs) are a useful next step for technical readers.

### Two interaction problems worth inspecting

**The user moves on before the network finishes.** Selection identity and cancellation protect the next area, station or imagery pair from a late result. See [historical comparison and export case studies](engineering-case-studies.md).

**The visual channel fails.** Missing tiles and unavailable WebGL require a legible explanation and bounded fallback. The [comparison guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/9666e026682c514c0086155a8754cbe58abed0eb/apps/site/source/docs/history-comparison.md) describes a 2D mosaic that keeps the selected source and time intact.

### AI has two different roles

**During development**, AI helps author, explain, and test artifacts under human direction. [Contributing](Contributing.md) describes that review workflow.

**Inside an application**, any optional model integration has its own runtime, availability, evidence and privacy boundaries. The presence of [optional local-model code](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/9666e026682c514c0086155a8754cbe58abed0eb/apps/site/source/README.md) does not establish that a provider is connected or that an AI answer is governed evidence. This wiki renovation does not start a model or qualify its answers.

**Next:** [Understand the architecture](Architecture.md) → [inspect privacy and trust](Security-and-Sensitivity.md) → [evaluate the product visually](visual-tour.md).

<sub>Current introduction grounded in repository `9666e026682c`; historical details retain their own dates. [Portfolio home](Home.md) · [Builder profile](builder-profile.md).</sub>

---

<details>
<summary>Earlier reference edition — historical context and detailed background</summary>

> **Historical material:** The retained text below predates this renovation. Its source pins, commands, runtime statements, counts and open questions apply only to their original checkpoints. Read the current introduction above and the linked source for present navigation. It does not update implementation or approval state.

<p align="center"><strong>How KFM turns released spatial evidence into a map-first, trust-visible, evidence-bounded experience.</strong></p>

<p align="center">
  <a href="Home.md">Home</a> ·
  <a href="Architecture.md">Architecture</a> ·
  <a href="Governance-and-Evidence.md">Governance and evidence</a> ·
  <a href="Data-Lifecycle.md">Data lifecycle</a> ·
  <a href="Security-and-Sensitivity.md">Security and sensitivity</a> ·
  <a href="Glossary.md">Glossary</a>
</p>

KFM is **map-first**, but the browser is downstream of trust. Maps, panels, popups, timelines, stories, exports, and AI explanations make released knowledge usable; they do not create evidence, decide policy, approve release, or become sovereign truth.

> **Important**
>
> This page is a **public orientation projection**. It does not accept an ADR, define a canonical contract or schema, approve a model or plugin, prove deployment, activate a source, promote data, synchronize the native wiki, or publish KFM claims.

> **Note**
>
> **Evidence checkpoint:** repository claims below were reviewed against [`main@85fa02e81d0e8ca0b746d5b659aa987b910aecd2`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/85fa02e81d0e8ca0b746d5b659aa987b910aecd2). A commit proves bytes at that revision. It does not by itself prove production behavior, live service availability, rights clearance, policy approval, release state, or native-wiki synchronization.

## At a glance

| Surface | Safe current description | What remains unproved |
|---|---|---|
| **Explorer Web** | Repository-present Vite/TypeScript shell with bounded fixture-first trust UI, synthetic map-selection and composed-claim slices, and app-local tests | Live map, live Governed API transport, released-layer composition, authentication, deployment, or public operation |
| **Governed API** | Executable fail-closed WSGI scaffold with `/bootstrap`, `/layers`, and `/evidence`, each returning deterministic `ABSTAIN / NOT_IMPLEMENTED` | Evidence resolution, policy execution, caller authorization, release binding, client-envelope convergence, or deployed isolation |
| **Evidence Drawer** | Executable browser projection with finite states, keyboard open/close, focus return, labeled landmarks, and negative-state no-leak checks | Canonical cross-root payload binding, live map-click lookup, live API transport, full accessibility, telemetry, or deployment |
| **Focus Mode UI** | Synthetic composed-claim parser, injected-resolver boundary, EvidenceRef scope enforcement, Evidence Drawer handoff, citations, limitations, and no-leak tests | Live model/provider call, governed AI route, active policy engine, runtime receipt persistence, or released public AI feature |
| **Model adapters** | Deterministic no-I/O `MockAdapter` covers the four finite outcomes with repository tests | Semantic orchestration, evidence/policy/citation work, provider admission, or client-facing service |
| **MapLibre** | Proposed browser-renderer family with architecture, boundary checks, readiness tooling, and a private `0.0.0` package scaffold | Accepted renderer ADR, pinned dependency, functioning adapter, browser probes, released layer flow, or production map |
| **Shared UI package** | Documented reusable component boundary under `packages/ui/` | A mature exported design system or confirmed consumption across applications |
| **Public deployment** | **UNKNOWN** at this checkpoint | Deployed endpoints, service health, operational access policy, and public release evidence |

**Quick navigation:** [Experience law](#experience-law) · [Interaction flow](#governed-interaction-flow) · [Responsibility map](#responsibility-map) · [Current baseline](#current-bounded-implementation) · [MapLibre](#maplibre-boundary) · [Explorer](#explorer-web) · [API](#governed-api) · [Drawer](#evidence-drawer) · [Focus](#focus-mode-and-governed-ai) · [Outcomes](#finite-outcomes-and-trust-visible-state) · [Time and context](#map-time-and-context-state) · [Accessibility](#accessibility-is-governance) · [Security](#security-privacy-and-prompt-injection) · [3D](#3d-offline-and-synthetic-views) · [Acceptance](#acceptance-checklist) · [References](#where-to-inspect-next)

---

## Experience law

The public experience follows one rule:

> **A visual or generated surface may carry an inspectable claim only after evidence, policy, validation, review, release, and correction state make that claim safe to expose.**

A map click is a **candidate interaction**, not proof. A feature property is a **delivery value**, not evidence authority. A retrieval hit is a **candidate support pointer**, not evidence closure. A model response is **interpretation**, not a public contract.

### The four questions every consequential surface must answer

| Question | Reader-facing obligation |
|---|---|
| **What is being shown or said?** | Name the feature, claim, layer, time slice, comparison, or answer precisely |
| **What supports it?** | Resolve the relevant `EvidenceRef` records to governed `EvidenceBundle` support and citations |
| **Why is it allowed here?** | Preserve source role, rights, sensitivity, audience, review, release, and transformation state |
| **How can it change?** | Expose freshness, correction, withdrawal, supersession, replay, and rollback context where material |

> **Tip**
>
> Ask **“What claim does this surface carry, what evidence supports it, what policy applies, and what release state made it visible?”** before asking whether the layer, popup, export, or answer looks complete.

[Back to top](#top)

---

## Governed interaction flow

A normal claim-bearing interaction should be explainable end to end:

```mermaid
flowchart LR
    REL["Released public-safe layer<br/>or artifact"] --> MAP["Browser map / Explorer Web"]
    MAP --> SELECT["Feature, place, layer,<br/>time, or question selected"]
    SELECT --> API["Governed API boundary"]
    API --> EVID["EvidenceRef → EvidenceBundle"]
    EVID --> POL["Policy, sensitivity, rights,<br/>release and correction checks"]
    POL --> OPT{{"Optional bounded<br/>analysis or AI adapter"}}
    OPT --> CITE["Citation and output validation"]
    CITE --> ENV{{"RuntimeResponseEnvelope"}}
    ENV --> ANSWER["ANSWER"]
    ENV --> ABSTAIN["ABSTAIN"]
    ENV --> DENY["DENY"]
    ENV --> ERROR["ERROR"]
    ANSWER --> DRAWER["Evidence Drawer"]
    ANSWER --> FOCUS["Focus Mode result"]
    ABSTAIN --> NEG["Accessible negative state"]
    DENY --> NEG
    ERROR --> NEG
    DRAWER --> FIX["Correction / withdrawal<br/>rollback / recompile"]
    FOCUS --> DRAWER
```

The browser may contribute viewport, camera, layer, selected-feature, and time context. Those values narrow the request; they do not establish truth.

### Trust-membrane test

The trust membrane has been bypassed when a public surface:

- reads RAW, WORK, QUARANTINE, unpublished candidates, canonical/internal stores, or direct model output;
- treats renderer properties, pixels, popups, badges, graph edges, search hits, or generated prose as evidence;
- hides a consequential deny/restrict rule with client-side styling instead of applying an upstream public-safe transform;
- renders an answer without evidence scope, policy state, release state, or citation validation;
- suppresses stale, corrected, withdrawn, conflicted, or unsupported state to keep the interface looking complete.

Read the whole-system boundary in [Architecture](Architecture.md) and the evidence rules in [Governance and Evidence](Governance-and-Evidence.md).

[Back to top](#top)

---

## Responsibility map

KFM keeps map rendering, user experience, evidence, policy, release, and model execution in distinct responsibility homes.

| Responsibility | Owning surface | Public-experience relationship |
|---|---|---|
| Deployable browser composition | [`apps/explorer-web/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web) | Composes governed responses and released carriers into the map-first shell |
| Dynamic trust boundary | [`apps/governed-api/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/apps/governed-api) | Validates request scope and assembles finite public envelopes |
| Shared UI primitives | [`packages/ui/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/packages/ui) | Reusable trust-visible presentation only |
| Renderer adapter seam | [`packages/maplibre/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/packages/maplibre) | Proposed reusable MapLibre boundary; renderer remains downstream |
| Semantic meaning | [`contracts/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/contracts) | Defines what request, response, evidence, UI, and receipt objects mean |
| Machine shape | [`schemas/contracts/v1/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/schemas/contracts/v1) | Defines machine-checkable fields and constraints |
| Admissibility and obligations | [`policy/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/policy) | Decides allow, deny, restrict, hold, redact, generalize, or abstain posture |
| Evidence and lifecycle instances | [`data/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/data) | Stores governed lifecycle, evidence, receipt, proof, catalog, and published instances in their owning lanes |
| Release and repair authority | [`release/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/release) | Owns release, correction, withdrawal, supersession, and rollback records |
| Model-runtime boundary | [`runtime/model_adapters/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/runtime/model_adapters) | Keeps provider-specific execution behind governed orchestration |
| Human review | [`apps/review-console/`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/apps/review-console) and governing review lanes | Preserves review as a separate authorized judgment |

A public UI may **reference** these authorities. It must not recreate them in browser state.

[Back to top](#top)

---

## Current bounded implementation

The repository contains real executable slices, but they do not yet compose into a released public map-and-AI product. The table separates **repository-present proof** from **target architecture**.

| Area | Confirmed at the checkpoint | Bounded conclusion |
|---|---|---|
| Explorer entrypoint | Static Vite entrypoint, fail-closed shell state, and a no-input Evidence Drawer path are present | Executable UI baseline, not a functional map application |
| Evidence Drawer | Projection parser/resolver, finite states, keyboard close, focus return, labeled landmarks, and browser no-leak fixtures exist | Trust-panel projection slice, not evidence resolution authority |
| Focus composed claims | Strict request/projection parsing, injected resolver, response identity checks, allowed-EvidenceRef enforcement, citation/evidence parity checks, fixed negative copy, embedded Drawer handoff, and tests exist | Synthetic governed-UI proof, not live AI or API integration |
| Map-selection bridge | Renderer-neutral selection parsing and an injected governed resolver path exist | Candidate-selection proof, not a real MapLibre click or released-layer flow |
| Governed API | WSGI dispatch and three deterministic `ABSTAIN / NOT_IMPLEMENTED` routes exist | Fail-closed scaffold, not the complete trust membrane |
| Runtime envelopes | Contracts, schemas, fixtures, builders, validators, and finite-outcome proof tests exist | Bounded contract/proof surface; route/client convergence remains incomplete |
| Mock model adapter | No-I/O selector returns isolated prevalidated envelopes for `ANSWER`, `ABSTAIN`, `DENY`, and `ERROR` | Deterministic test adapter only |
| Ollama adapter | Placeholder file exists | No admitted live provider or model integration |
| MapLibre package | Private package metadata and placeholder export exist; readiness checks remain held | Renderer implementation and dependency admission are not established |
| Native wiki | Source page exists in `docs/wiki/` | Native-wiki synchronization is a separate reviewed action |

### Important status distinctions

- **Configured** does not mean **accepted**.
- **Present** does not mean **integrated**.
- **Tested with synthetic fixtures** does not mean **connected to live sources**.
- **Buildable** does not mean **deployed**.
- **Deployed** would not by itself mean **released KFM truth**.
- **An AIReceipt** is process memory, not proof, review, release, or publication.

For a wider implementation snapshot, read [Project Status](Project-Status.md).

[Back to top](#top)

---

## MapLibre boundary

MapLibre is the proposed disciplined browser renderer family for KFM. It should render released public-safe map products and expose bounded interaction context. It must never become the source registry, evidence store, policy engine, review authority, release system, correction authority, or AI authority.

### MapLibre may

- render released styles, sources, layers, sprites, glyphs, terrain, and public-safe delivery artifacts;
- expose camera, viewport, projection, selected feature, visible layer, and time context;
- support feature emphasis, hit testing, legends, comparison, and visual exploration;
- send stable candidate identifiers and bounded map context to governed services;
- emit safe performance and runtime diagnostics;
- consume an explicitly admitted plugin or protocol only through the accepted adapter and dependency-governance path.

### MapLibre must not

- read RAW, WORK, QUARANTINE, unreleased candidates, canonical stores, proof internals, source credentials, or model runtimes directly;
- decide source authority, evidence validity, rights, sensitivity, audience, review, release, citation validity, or correction state;
- treat style filters as public-safety transforms;
- treat rendered pixels, feature properties, clustering, interpolation, extrusion, or camera state as evidence;
- load arbitrary user-controlled URLs, plugins, protocols, workers, glyphs, sprites, styles, or tiles without admission controls;
- turn a successful render, screenshot, benchmark, or browser probe into proof of truth or publication.

### Current renderer posture

The repository includes MapLibre architecture and boundary documentation, a private `@kfm/maplibre` `0.0.0` package scaffold, a placeholder export, a comment-only Explorer adapter, import-boundary checks, and readiness tooling. The sole-renderer ADR remains proposed, and a functioning, pinned, browser-tested runtime is not established at this checkpoint.

> **Caution**
>
> Do not describe KFM as having a working MapLibre map merely because the package, adapter path, performance scripts, schemas, or proposed ADR exist.

**Inspect:** [MapLibre architecture](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/maplibre.md) · [MapLibre package](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/packages/maplibre/README.md) · [Renderer ADR](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0007%20%E2%80%94%20MapLibre%20GL%20JS%20Is%20the%20Sole%20Browser-Side%20Renderer.md)

[Back to top](#top)

---

## Explorer Web

`apps/explorer-web/` is the repository-present map-first browser composition lane. Its proposed canonical-shell ADR remains proposed, so the safest language separates the configured path from the still-unaccepted decision.

### What the shell should make visible

| Surface | Trust-visible obligation |
|---|---|
| **Explore** | Released layers, source role, time state, loading state, and map limitations |
| **Evidence Drawer** | Evidence support, citations, policy/release posture, transformations, and correction lineage |
| **Focus Mode** | Bounded question scope, finite outcome, evidence coverage, citations, limitations, and process-receipt reference |
| **Story Player** | Evidence continuity and time/release identity across every scene or step |
| **Compare** | Source, method, geography, time, version, uncertainty, and release differences |
| **Export** | Public-safe scope, citations, redaction/generalization, release identity, and correction reference |
| **Settings** | Display preferences only; never policy or release side effects |
| **Diagnostics** | Safe version, envelope, adapter, layer, and runtime information without secrets or protected payloads |

### Current shell posture

The current entrypoint is intentionally fail closed. It does not establish live API transport, a working map, authentication, a production route tree, released data, or deployment. Separately tested feature modules demonstrate important boundaries, but repository presence does not prove they are fully composed into the default user journey.

**Inspect:** [Explorer Web README](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/README.md) · [Explorer features](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features) · [proposed shell ADR](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0005-apps-explorer-web-is-the-canonical-map-first-shell.md)

[Back to top](#top)

---

## Governed API

The Governed API is the intended dynamic trust membrane between ordinary clients and trust-bearing KFM state. It is not a truth store; it is the enforcement and projection boundary that assembles a safe response from evidence, policy, review, release, freshness, and correction authorities.

### Target request path

```text
bounded request
  -> request and caller validation
  -> evidence resolution
  -> policy / rights / sensitivity checks
  -> release / freshness / correction checks
  -> optional bounded adapter or analysis
  -> citation and output validation
  -> exactly one finite RuntimeResponseEnvelope
```

### Current API posture

At the checkpoint, the executable app registers three GET routes:

| Route | Current behavior |
|---|---|
| `/bootstrap` | deterministic `ABSTAIN / NOT_IMPLEMENTED` scaffold |
| `/layers` | deterministic `ABSTAIN / NOT_IMPLEMENTED` scaffold |
| `/evidence` | deterministic `ABSTAIN / NOT_IMPLEMENTED` scaffold |

That behavior is valuable because it fails closed. It does **not** prove authentication, authorization, evidence resolution, accepted policy evaluation, release binding, AI orchestration, client-facing `RuntimeResponseEnvelope` convergence, deployed isolation, or public availability.

> **Important**
>
> The trust-membrane ADR remains proposed. Repository configuration and placement evidence do not silently accept it.

**Inspect:** [Governed API README](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/apps/governed-api/README.md) · [proposed trust-membrane ADR](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0004-apps-governed-api-is-the-trust-membrane.md) · [runtime envelope contract](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/contracts/runtime/runtime_response_envelope.md)

[Back to top](#top)

---

## Evidence Drawer

The Evidence Drawer is the primary trust-inspection panel for a selected map feature, claim, table row, Story Node, comparison result, or Focus citation. It is a **projection of governed evidence state**, not the evidence source.

### Minimum reader-facing content

A consequential Drawer should expose, at a level appropriate to the claim:

| Dimension | Example content |
|---|---|
| Identity | Claim, feature, layer, dataset, geography, and stable IDs |
| Source | Source title, source role, authority class, and limitations |
| Evidence | Evidence references, bundle summary, citations, and validation state |
| Place | Geometry or geography version, scale, CRS, and generalization notice |
| Time | Valid, observed, source, retrieval, release, and correction time where material |
| Policy | Rights, sensitivity, access, redaction, consent, embargo, or review obligations |
| Release | Release ID, review state, manifest reference, and public-safe transform |
| Uncertainty | Missing support, disagreements, method limits, confidence, and degraded state |
| Repair | Correction, withdrawal, supersession, report-an-issue, and rollback context |
| Outcome | Finite outcome and safe reason code |

### Negative-state safety

For `DENY` and `ERROR`, the Drawer must not leak protected or private content through:

- hidden DOM nodes;
- browser logs or stack traces;
- telemetry payloads;
- copied text;
- aria labels or screen-reader-only text;
- data attributes;
- cached client objects;
- error fallbacks or retry URLs.

The current fixture-first implementation includes finite-state rendering, keyboard close, focus return, labeled landmarks, and synthetic no-leak tests. Live API lookup, accepted cross-root payload binding, production telemetry, and full accessibility remain bounded or unproved.

**Inspect:** [Evidence Drawer feature](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features/evidence_drawer/README.md) · [implementation](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features/evidence_drawer/index.tsx) · [architecture](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/ui/EVIDENCE_DRAWER.md)

[Back to top](#top)

---

## Focus Mode and governed AI

Focus Mode is a bounded, map-context-aware interpretive surface. It may help a reader understand released evidence. It cannot make evidence, approve policy, widen source authority, expose private reasoning, or publish a claim.

### Governed Focus path

```mermaid
flowchart LR
    Q["Bounded question"] --> CTX["Map / time / feature context"]
    CTX --> SCOPE["Allowed EvidenceRef scope"]
    SCOPE --> API["Governed API"]
    API --> PRE["Policy precheck"]
    PRE --> BUNDLE["EvidenceBundle resolution"]
    BUNDLE --> ADAPTER["Provider-neutral adapter"]
    ADAPTER --> CITE["Citation + structured-output validation"]
    CITE --> POST["Policy postcheck"]
    POST --> ENV{{"ANSWER / ABSTAIN / DENY / ERROR"}}
    ENV --> PANEL["Focus Panel"]
    PANEL --> DRAWER["Evidence Drawer support inspection"]
    ENV --> RECEIPT["AIReceipt reference<br/>process memory only"]
```

### Browser rules

The Focus Panel must not:

- call OpenAI, Ollama, Anthropic, Google, or another model provider directly;
- read vector, graph, source, evidence, lifecycle, or canonical stores;
- submit unbounded prompts or hidden application state;
- render raw provider streams as authoritative content;
- expose chain-of-thought, private scratchpads, provider traces, secrets, or hidden policy reasons;
- accept evidence references outside the request's declared scope;
- invent citations, expand a source role, or answer after citation/policy failure;
- treat `AIReceipt`, schema success, model confidence, or workflow success as release proof.

### Current synthetic composed-claim slice

The repository now contains a real, no-network Focus UI proof:

- strict request and projection parsing;
- rejection of unknown fields, duplicate evidence references, unsafe control characters, and private-reasoning fields;
- request/response identity matching;
- allowed-EvidenceRef subset enforcement;
- citation-to-evidence and Drawer-to-evidence parity checks;
- `SUPPORTED` and `QUALIFIED` answer projections;
- fixed no-leak `ABSTAIN`, `DENY`, and `ERROR` copy;
- an injected governed resolver rather than browser transport;
- citations, evidence references, dependency visibility, limitations, and an embedded Evidence Drawer;
- keyboard close and focus return;
- an AI process-receipt label that explicitly says it is **not release proof**;
- tests confirming no provider, network, MapLibre, lifecycle-store, or private-reasoning imports.

This proves a bounded client-side projection and anti-bypass pattern. It does not prove a live Governed API route, model call, evidence service, policy engine, citation service, receipt store, or public AI release.

### Current adapter posture

`MockAdapter.py` is a deterministic no-I/O selector for prevalidated synthetic envelopes covering `ANSWER`, `ABSTAIN`, `DENY`, and `ERROR`. It does not interpret a request, choose an outcome semantically, resolve evidence, evaluate policy, validate citations, call a provider, or emit a receipt. `OllamaAdapter.py` remains a placeholder.

**Inspect:** [Focus Panel source](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features/focus_panel) · [Focus tests](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/tests/focus-composed-claim.test.ts) · [Focus flow](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/governed-ai/FOCUS_FLOW.md) · [model adapters](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/runtime/model_adapters) · [proposed adapter ADR](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0019-ai-adapter-contract-and-finite-envelopes.md)

[Back to top](#top)

---

## Finite outcomes and trust-visible state

Truth labels, runtime outcomes, and lifecycle/review states answer different questions. The UI must not collapse them.

### Public runtime outcomes

| Outcome | Meaning | UI obligation |
|---|---|---|
| `ANSWER` | The bounded request has sufficient released, policy-safe, citation-valid support | Show the answer with evidence access, scope, limits, release state, and correction state where material |
| `ABSTAIN` | Support is missing, stale, conflicted, unresolved, too weak, or outside supported scope | Explain the limitation without guessing or presenting a weaker claim as complete |
| `DENY` | Rights, sensitivity, caller role, source terms, release state, or exposure risk blocks the request | Refuse safely without leaking protected detail |
| `ERROR` | A required resolver, validator, policy service, adapter, or runtime failed | Show a safe failure reference; never fall back to an unsupported answer |

### Additional display states

These may qualify the UI without becoming new public answer outcomes:

| State | Meaning |
|---|---|
| `HOLD` | Required review, evidence, policy, or release work is incomplete |
| `STALE` | Freshness requirements are not met |
| `CONFLICTED` | Relevant support or authority surfaces disagree |
| `RESTRICTED` | A bounded audience or obligation applies |
| `REDACTED` / `GENERALIZED` | Upstream public-safety transform changed exposed precision |
| `CORRECTED` | A first-class correction affects the displayed state |
| `SUPERSEDED` | A newer governed object or release replaces the current one |
| `WITHDRAWN` | The prior claim or release is no longer active for public use |

A green badge, successful request, or attractive map state must never hide a negative or corrective state.

[Back to top](#top)

---

## Map, time, and context state

Map interaction is useful because it narrows **where**, **when**, and **what** the user is asking about. Context remains separate from evidence.

| Context family | May narrow | Must not prove |
|---|---|---|
| Viewport and camera | Geographic area and presentation | Feature existence, source authority, or public safety |
| Selected feature | Candidate identity and lookup key | Evidence closure or claim truth |
| Visible layers | User's current comparison context | Release validity or semantic compatibility |
| Time window | Requested valid/observed period | Dataset freshness or correction state |
| Projection / terrain / extrusion | Representation context | Reality beyond the source and method |
| Browser role/settings | Presentation and allowed request scope | Policy approval or hidden access |
| Cached artifact | Performance and offline continuity | Current release, correction, or withdrawal state |

### Time should be explicit

Where material, the interface should distinguish:

- observation time;
- valid time;
- source publication time;
- retrieval time;
- KFM release time;
- correction or withdrawal time.

A single generic “updated” label is often insufficient. The map, Drawer, Focus Panel, comparison view, and export should use the time vocabulary owned by their contracts.

### Correction propagation

When a release is corrected, superseded, or withdrawn, the affected state may need to propagate to:

- layer and style manifests;
- tiles, PMTiles, COGs, GeoParquet, and caches;
- search and graph projections;
- map popups and Evidence Drawer payloads;
- Focus responses and citation links;
- exports, stories, screenshots, and saved views;
- service-worker or offline stores.

The browser does not decide the correction. It must faithfully project the governed correction state and invalidate stale carriers as directed.

[Back to top](#top)

---

## Accessibility is governance

A trust-bearing interface is not inspectable if important state is inaccessible.

### Minimum obligations

- Use semantic landmarks and headings.
- Make every outcome and trust state available as text, not color alone.
- Support keyboard activation, focus entry, Escape/close behavior, and focus return.
- Keep citations and evidence links navigable and understandable out of context.
- Provide non-map access to the same public-safe claim and evidence summary where practical.
- Announce meaningful outcome changes with appropriate live-region behavior.
- Respect reduced motion and avoid animation that obscures state changes.
- Keep zoom, text scaling, contrast, touch targets, and screen-reader order testable.
- Do not hide denied, stale, corrected, or unsupported state from assistive technology.
- Ensure safe negative copy does not reveal protected values in accessible names or descriptions.

The repository has bounded keyboard, focus-return, landmark, and no-leak fixture evidence for the current Drawer and composed-claim Focus slice. That is meaningful progress, not a claim of complete WCAG conformance or production accessibility.

[Back to top](#top)

---

## Security, privacy, and prompt injection

Map, UI, and AI features create a broad input and output surface. KFM should treat all external content, retrieved text, map attributes, provider output, story content, and user prompts as untrusted until admitted for the exact operation.

### Required boundaries

| Risk | Fail-closed posture |
|---|---|
| Direct model access | Browser never calls a model provider; provider credentials stay server-side |
| Prompt injection | Retrieved or uploaded content cannot expand tools, evidence scope, policy authority, or release authority |
| Sensitive geometry | Redact, generalize, delay, stage, or deny **before** public delivery; style-only hiding is insufficient |
| Denial leakage | Return safe reason codes and copy; omit protected payload and private diagnostics |
| Telemetry leakage | Do not log raw prompts, raw evidence, secrets, protected coordinates, living-person data, or private policy reasons |
| Arbitrary resource loading | Admit hosts, protocols, workers, plugins, glyphs, sprites, styles, and tiles explicitly |
| Cache drift | Bind caches to release/correction identity and invalidate withdrawn or superseded state |
| Export escalation | Reapply audience, rights, precision, citation, and release obligations to exports |
| DOM persistence | Remove or never insert denied/error payloads; hidden content still counts as exposure |
| Client-only authorization | Do not rely on browser controls as the only enforcement boundary |

For sensitive domains, read [Security and Sensitivity](Security-and-Sensitivity.md). For AI-specific boundaries, inspect [prompt-injection guidance](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/governed-ai/PROMPT_INJECTION.md).

[Back to top](#top)

---

## 3D, offline, and synthetic views

Terrain, globe views, extrusions, point clouds, reconstructed places, camera paths, and offline tile archives can deepen spatial understanding. They remain **conditional carriers**.

### Admission questions

- Does the view add explanatory value beyond a simpler 2D representation?
- Does it preserve the same released evidence, filters, time slice, and policy state?
- Is it labeled as 2D, 2.5D, true 3D, modeled, reconstructed, simulated, or synthetic?
- Is vertical datum, scale, exaggeration, uncertainty, and source method visible where material?
- Were sensitive coordinates transformed before terrain, point-cloud, or offline packaging?
- Are plugins, protocols, workers, assets, and formats admitted and pinned?
- Can the view fall back to an accessible non-map or 2D representation?
- Can its manifests, caches, screenshots, and offline copies be corrected or withdrawn?

> **Caution**
>
> A reconstruction is not an observation. A terrain mesh is not a measured subsurface volume. An extrusion is not proof of building height. A digital twin or synthetic scene needs an explicit reality-boundary note.

PMTiles, COGs, vector tiles, GeoParquet, screenshots, and offline bundles should remain bound to release identity, integrity, evidence references, policy posture, and rollback/correction handling. A downloadable or cacheable artifact is not automatically public-safe merely because it is technically static.

[Back to top](#top)

---

## Acceptance checklist

Use this checklist before describing a map, UI, or AI feature as operational.

### Authority and placement

- [ ] The owning responsibility root and feature boundary are verified.
- [ ] Applicable ADR status is checked; a proposed ADR is not described as accepted.
- [ ] Contracts define meaning, schemas define shape, and policy defines admissibility without parallel authority.
- [ ] Compatibility paths, aliases, and migration obligations are explicit.

### Evidence and release

- [ ] Consequential output resolves admitted evidence or returns a finite negative outcome.
- [ ] Source role, spatial scope, temporal scope, limitations, and citations are visible.
- [ ] Release, freshness, correction, withdrawal, and rollback state are carried where material.
- [ ] Derived carriers cannot silently become canonical truth.

### Map and renderer

- [ ] The browser consumes only governed responses or released public-safe artifacts.
- [ ] Selected IDs and map context are treated as candidates, not evidence.
- [ ] Sensitive precision is transformed upstream.
- [ ] Renderer dependency, plugin, protocol, worker, asset, host, and version admission are recorded.
- [ ] Loading, empty, stale, deny, abstain, error, and rollback states are tested.

### Governed API and AI

- [ ] Public clients never call lifecycle stores or model providers directly.
- [ ] Exactly one accepted finite envelope is returned.
- [ ] Evidence, policy, citation, precision, release, and correction checks happen in the governed path.
- [ ] Prompt injection cannot expand evidence scope, tools, authority, or network access.
- [ ] AIReceipt references are treated as process records, not release proof.
- [ ] Provider deactivation and safe fallback are testable.

### Accessibility and safety

- [ ] Keyboard, focus, landmarks, text labels, contrast, and non-map access are tested.
- [ ] Deny/error paths do not leak through DOM, logs, telemetry, accessible names, caches, or exports.
- [ ] Reduced-motion and screen-reader behavior are reviewed.
- [ ] Public-safety disclaimers do not substitute for actual policy and evidence controls.

### Operations and reversibility

- [ ] Observability is safe, bounded, and free of protected payloads.
- [ ] Cache and offline invalidation follow correction/withdrawal state.
- [ ] Rollback restores the prior compatible client and released-artifact state.
- [ ] Deployment, release, publication, and native-wiki synchronization are verified as separate transitions.

[Back to top](#top)

---

## Anti-patterns

| Anti-pattern | Why it fails |
|---|---|
| **Popup-as-evidence** | Renderer properties are not evidence closure |
| **Direct browser-to-model chat** | Bypasses evidence, policy, citation, receipt, and release controls |
| **Style-only secrecy** | Hidden features may remain downloadable, queryable, cached, or visible in the DOM |
| **Map click equals claim** | Selection supplies context, not truth |
| **Green test equals release** | Validation, review, promotion, release, deployment, and publication are separate |
| **AIReceipt equals proof** | A receipt records process memory; it does not approve or substantiate the claim |
| **One confidence score** | Hides source role, time, rights, geometry, evidence, and policy uncertainty |
| **Negative states as empty UI** | Encourages invented fallback content and conceals governance |
| **Second renderer as a shortcut** | Creates parallel runtime, dependency, evidence-parity, and rollback burdens |
| **Client-side citation construction** | Lets the browser manufacture support instead of projecting validated citations |
| **Unbounded export** | Can reintroduce restricted precision or omit release/correction context |
| **Synthetic scene presented as observation** | Collapses reconstruction, model, and measured reality |

[Back to top](#top)

---

## Reader journeys

| Goal | Reading path |
|---|---|
| Understand the whole trust path | [Architecture](Architecture.md) → this page → [Governance and Evidence](Governance-and-Evidence.md) |
| Understand current implementation | [Project Status](Project-Status.md) → [Explorer Web README](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/README.md) → [Governed API README](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/apps/governed-api/README.md) |
| Review map rendering | [MapLibre architecture](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/maplibre.md) → [MapLibre package](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/packages/maplibre/README.md) |
| Review evidence UI | [Evidence Drawer architecture](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/ui/EVIDENCE_DRAWER.md) → [Drawer feature](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features/evidence_drawer) |
| Review governed AI | [Governed AI index](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/governed-ai/README.md) → [Focus flow](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/architecture/governed-ai/FOCUS_FLOW.md) → [adapter ADR](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0019-ai-adapter-contract-and-finite-envelopes.md) |
| Review sensitive-data posture | [Security and Sensitivity](Security-and-Sensitivity.md) → [deny-by-default ADR](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0010-deny-by-default-for-dna-rare-species-archaeology-infrastructure.md) |
| Contribute safely | [Development and Validation](Development-and-Validation.md) → [Contributing](Contributing.md) → [Wiki Maintenance](Wiki-Maintenance.md) |

[Back to top](#top)

---

## Where to inspect next

### Wiki orientation

- [Architecture](Architecture.md)
- [Governance and Evidence](Governance-and-Evidence.md)
- [Data Lifecycle](Data-Lifecycle.md)
- [Project Status](Project-Status.md)
- [Security and Sensitivity](Security-and-Sensitivity.md)
- [Glossary](Glossary.md)

### Canonical or implementation-bearing repository surfaces

- [Directory Rules](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/doctrine/directory-rules.md)
- [ADR index](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/INDEX.md)
- [Explorer Web](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web)
- [Governed API](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/apps/governed-api)
- [Evidence Drawer implementation](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features/evidence_drawer/index.tsx)
- [Focus Panel implementation](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features/focus_panel)
- [Map runtime feature boundary](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/13f66982ef1db9dc733ed3588d42bf1b92e19e8d/apps/explorer-web/src/features/map_runtime)
- [MapLibre package](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/packages/maplibre)
- [UI package](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/packages/ui)
- [Model adapters](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/runtime/model_adapters)
- [Runtime response contract](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/contracts/runtime/runtime_response_envelope.md)
- [Runtime response schema](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/schemas/contracts/v1/runtime/runtime_response_envelope.schema.json)
- [AIReceipt contract](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/contracts/runtime/ai_receipt.md)
- [Generated authoring receipts](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/main/data/receipts/generated)

## Maintenance and non-effects

Update this page when verified repository evidence materially changes the public map/UI/AI posture. Pin a new evidence checkpoint, preserve the source-page identity, and keep implementation, decision, release, deployment, and publication claims separate.

A source-only change to this page:

- does not accept ADR-0004, ADR-0005, ADR-0007, or ADR-0019;
- does not implement MapLibre, the Governed API, Evidence Drawer transport, Focus Mode transport, or a model adapter;
- does not approve a plugin, endpoint, provider, prompt, contract, schema, or policy;
- does not activate a source, release data, deploy software, publish KFM claims, or synchronize the native wiki;
- remains reversible through the normal reviewed repository workflow.

For projection and rollback procedure, read [Wiki Maintenance](Wiki-Maintenance.md).

[Back to top](#top)

</details>

</details>

</details>
