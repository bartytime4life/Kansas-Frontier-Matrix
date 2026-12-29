> **Next runtime security update, 2026-12-28.** The repository mirror pins
> Next 16.5.3, the current stable patch on the 16.5 line, following the
> [December security release](https://nextjs.org/blog/december-2026-security-release)
> (first fixed 16.x release: 16.5.2). Its environment/SWC packages and new
> safe-image optimizer are resolved by the npm lock. The separately pinned
> lint tooling, React/RSC, Vinext Worker runtime and existing overrides stay
> unchanged. A [new dependency companion](../../data/receipts/generated/site-v268-next-security-overlay-20261228.json)
> binds only the two npm files to the unchanged December 23 full receipt.
> Historical companions remain immutable. Content parity and local validation
> confer no human approval, hosted equivalence or release authority. Revert
> this update's npm files, companion, selector, regression and note together
> to roll back; that restores the older Next runtime and its advisory ranges.
>
> **Semver security follow-up, 2026-12-17.** The lock refreshes all four
> affected `semver` copies to 6.3.2 or 7.8.6 for
> [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6),
> within their existing parent ranges. The Sharp copy is also reachable in the
> production dependency graph; this finding is not wholly development-only.
> The manifest and Vite 8.3.7 / Rolldown 1.2.19 repair remain unchanged.
> The [successor dependency companion](../../data/receipts/generated/site-v268-vite-semver-security-overlay-20261217.json)
> binds the resulting npm files to the same full receipt. The initial Vite
> companion and authoring receipt remain immutable history. This updates
> repository dependencies; application exposure, hosted operation and release
> acceptance remain separate. Review remains pending. Revert the follow-up
> lock, companion, selector, regression and note together to roll back; doing so
> restores the affected semver versions while retaining the earlier Vite repair.
>
> **Initial Vite security repair, 2026-12-17.** Dependabot alert
> [#162](https://github.com/bartytime4life/Kansas-Frontier-Matrix/security/dependabot/162)
> reports [GHSA-p4f5-76q4-ffq7](https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7).
> The mirror pins Vite 8.3.7, the first patched release on its existing 8.3 line,
> with Rolldown 1.2.19 and matching optional native bindings in the npm lock.
> The [historical dependency companion](../../data/receipts/generated/site-v268-vite-security-overlay-20261217.json)
> binds only those two npm files to the unchanged full receipt below. The
> development listener remains loopback-only; that default does not replace
> patching or cover an explicit network-host override. This is a repository
> dependency repair, not a hosted Site update or proof of application exposure.
> Review remains pending. Rollback reverts the two npm files, companion,
> selector, regression and this note together; it restores the affected version.
>
> **Repository fixture update, 2026-12-16.** The [full mirror receipt](../../data/receipts/generated/site-v268-js-fixtures-overlay-20261216.json)
> includes the three files already bound by the December 7 dependency companion.
> It lists the proposed tests, [benchmark and instructions](source/docs/layer-lifecycle-performance.md#reproducible-measurements)
> separately. The benchmark requires both baseline SHA-256 values. Source review
> remains pending. This check establishes repository content parity only.

> **Dependabot matcher repair — 2026-12-07:** the TypeScript parser's scoped
> minimatch override moves to 11.0.10 for
> [GHSA-3924-r96c-gp9w](https://github.com/isaacs/minimatch/security/advisories/GHSA-3924-r96c-gp9w).
> Legacy ESLint consumers retain their callable 3.1.5 API. `picomatch-legacy`
> declares the existing, unchanged 2.x vendor tarball as a development dependency
> so Dependabot includes it in the audit workspace; micromatch's existing
> override still selects those same patched bytes. The
> [dependency companion](../../data/receipts/generated/site-v268-minimatch-cache-overlay-20261207.json)
> binds only the manifest, lockfile and matcher regressions to the selected full
> receipt. Earlier receipts, review holds and hosted-equivalence declarations
> remain intact. Revert this repair as a unit to roll back; that restores the
> affected matcher and Dependabot's missing-tarball failure.

> **Mirror selector — 2026-12-03:** the parity check selects the full receipt
> [site-v268-qwen-site-surfaces-knowledge-overlay-20261203.json](../../data/receipts/generated/site-v268-qwen-site-surfaces-knowledge-overlay-20261203.json).
> Its predecessor, [site-v268-merged-npm-security-tests-overlay-20261203.json](../../data/receipts/generated/site-v268-merged-npm-security-tests-overlay-20261203.json),
> records the two npm files and the minimatch regression that were already
> merged, so the dependency overlay binding described below is retired and its
> receipt is kept as history. The newer receipt records six proposed paths: the
> local Qwen knowledge pack now names the Site's science tools and owner API
> connections as metadata only. Source identity, withheld paths and the pending
> review declaration are unchanged. Content parity is not review, hosted
> equivalence, deployment or release.

> **Dependency parity — 2026-12-02 (historical; binding retired 2026-12-03):** the [dependency overlay receipt](../../data/receipts/generated/site-v268-npm-security-tests-overlay-20261202.json)
> binds the two npm files changed by [#6303](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6303)
> and the existing minimatch regression to the immutable full mirror receipt.
> The parity check requires the exact predecessor digest and the listed file
> roles. The predecessor supplies file membership, source lineage, withheld
> paths, and the pending review declaration. The minimatch regression checks
> bounded rejection, match results, and legacy ESLint compatibility without
> depending on optimizer row counts. When a later full receipt includes these
> bytes, select it and retire this binding while retaining the historical receipts.

> **Repository checkpoint — 2026-11-11:** main
> `d4d84171653a2f2582b48ece511dc010857fde15` includes the merged Explorer recovery,
> committed replay-inspection and Flight/Zod corrections. Use the
> [complete guide index](source/docs/README.md), [Observatory guide](source/docs/observatory-replay.md)
> and [current review](../../docs/reports/documentation-currentness-review-20261111.md).
> Recorded validation at PR #5822's head: 1,804 Site tests, 380 conformance checks,
> 110 local smoke checks, build/types and lint (zero errors, 77 inherited warnings).
> Its CI readback has 52 successes and one skip. Browser acceptance for interval
> loading remains pending. The active parity selector is defined in
> [site_mirror.py](../../tools/qa/site_mirror.py); content parity is not hosted
> equivalence or source approval. Older versioned checkpoints below are historical.

> **Historical public website boundary — 2026-10-17:** the observed
> [GoDaddy Explorer](https://kansasfrontiermatrix.com/) is a separate standalone
> Node composition in the same GitHub repository. The [Node runbook](../../docs/runbooks/godaddy-node-hosting.md)
> pins the observed public source, preview and verification process. This
> directory preserves the original Sites mirror and its review history; its
> historical Site checkpoints do not establish the public Node version.

> **Minimatch dependency candidate — 2026-11-01:** Dependabot alert #141 is
> addressed in this mirror by pinning only `@typescript-eslint/typescript-estree`'s
> `minimatch` dependency to 11.0.1. Bounded regression tests exercise globparts
> amplification and large-set preprocessing, plus ordinary matching and legacy
> plugin compatibility. ESLint's callable 3.1.5 dependency remains separate;
> this is not a claim that all dependencies or deployments are vulnerability-free.
> The [append-only receipt](../../data/receipts/generated/site-v268-minimatch-security-overlay-20261101.json)
> records the two package files and one test while preserving source identity,
> withheld data and pending review. Exact-candidate validation belongs in the PR.
> Rollback must revert these files with their receipt, selector and regression;
> it restores vulnerable 10.2.5. No hosted deployment or database change follows.

> **Development boundary verification — 2026-10-29:** merged PR #5560 restricts
> Vite's default listener to loopback. The [successor content receipt](../../data/receipts/generated/site-v268-dev-loopback-boundary-20261029.json)
> records its two mirror changes without altering the Site source identity,
> withheld files, or pending source/overlay review. Runtime HTTP checks confirmed
> default development and preview loopback binding and the built launcher's
> additional identity-header rejection. Local callers and explicit host overrides
> remain outside the transport guarantee; hosted authentication and deployment
> were not changed or verified by these local checks.

> **Repository dependency safety candidate — 2026-10-22:** the [successor receipt](../../data/receipts/generated/site-v268-next-security-overlay-20261022.json)
> records Next.js and `eslint-config-next` 16.4.2 with an npm-regenerated lock as
> two repository safety overlays. Local checks pass: 48 mirror regressions,
> 1401 Node tests, typecheck, production build and lint (0 errors; 77 warnings).
> Local backend smoke passes 110 checks across 79 routes on an unused port;
> the initial attempt safely refused an occupied default port. Parity passes
> for 883 paths, with 258 withheld paths absent. Source and overlay
> review remains pending; human acceptance and hosted equivalence remain false.

<p align="center">
  <a href="../../README.md#see-it-in-action"><picture><source media="(prefers-color-scheme: dark)" srcset="../../docs/brand/readme/kfm-explorer-walkthrough-dark.svg" /><img src="../../docs/brand/readme/kfm-explorer-walkthrough.svg" alt="Animated illustration of the KFM Explorer: map, area, layers, time, inspect, evidence, report and share." width="100%" /></picture></a>
</p>

**The KFM Explorer** — a map-first Kansas workbench with attributed provider
context, date-bound replay, an Underground cutaway, inspectable source records
and map-to-draft handoffs. The interval selector accepts dates from 1800; each
source has its own coverage. Radar's 1995 query bound is not coverage for every
layer. Start with the [guide index](source/docs/README.md) and
[illustrated tour](../../README.md#take-the-tour).

<details>
<summary><b>Capability board</b> — all 23 registered features by declared status</summary>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../../docs/brand/readme/kfm-capability-board-dark.svg" /><img src="../../docs/brand/readme/kfm-capability-board.svg" alt="Capability board: 23 Explorer features grouped as 7 LIVE UI, 12 ACTIVE CONTEXT, 2 BOUNDED PROOF and 2 HELD." width="100%" /></picture>
</p>

Drawn from [`source/app/site-features.ts`](source/app/site-features.ts). Status is the code's own declaration — not hosted acceptance, source admission or release. Artwork is illustrative; see [README artwork](../../docs/brand/readme/README.md).
</details>

> **v232 mirror candidate — 2026-10-11:** the [verification record](verification-v232-20261011.md) binds the two privacy repairs, Scene readability/state fixes, river-display accounting and terrain-ordering change to exact Site source `2e35af50b61655cf2775f8db33b13b8055cc5779`. The newer repository weather overlay is retained, alongside v230 water-identity hardening carried in v232. This is a review candidate with a pending source/overlay receipt; it does not establish hosted equivalence or human acceptance.

> **Repository cinematic 3D — 2026-10-09:** `source/` adds display-only MapLibre scene effects: retuned relief lighting, dusk/night/day skies with distance haze, a glowing Kansas light curtain drawn by a custom WebGL layer, optional sun-following light, a starfield globe, selection glow and a **Fly over Kansas** terrain tour. A follow-up adds a **Scene panel** (✦ on the map) that works in every view: 2D, tilted, Terrain 3D and globe. It adds Cinematic/Natural/Plain looks, the curtain on the globe, Kansas glow, optional 2D shaded relief, 3D earthquake and streamflow columns, and lit 3D buildings. **Plain** restores the original look. Included in private Site v192; see the current checkpoint below. [What changed, validation and rollback](source/docs/cinematic-scene-effects.md).

> **Repository site audit — 2026-10-09:** a follow-up pass on `source/` adds two additive D1 indexes and a row-value page cursor for data submissions, a branded 404, baseline response headers, and accessibility fixes from an axe-core sweep of 13 routes. The application changes are included in private Site v192; hosted index introspection remains separately unverified. [Audit findings, validation and rollback](source/docs/explorer-site-audit-2026-10-09.md).

> **Repository interface refresh — 2026-10-08:** `source/` now carries a sleeker theme, a first-visit quick start, offline Kansas orientation for the local basemaps and simpler map controls. This refresh is included in private Site v192 and the aligned local installation. [Refresh notes, validation and rollback](source/docs/explorer-interface-refresh.md).

<a id="current-site-checkpoint"></a>

> **Historical Site checkpoint — v221 / 2026-10-10:** owner-private source `00b653cd4680965d4a311d3118442f9d40bc51de` deployed as `appgdep_6acabe1a4c788191b54a53352f831a3f`. The previous caption fix remains, while the redundant synchronous state reset that failed PR #5019's Site lint is removed. The effect cleanup still removes the previous detail; an actual component callback regression now verifies that a pending refresh does not retain **HIGH-DETAIL MAP**. Site lint has zero errors, all 1,006 tests pass, and type checking and build pass. The [926-file mirror receipt](../../data/receipts/generated/site-v221-cutaway-caption-lint-20261010.json) retains two canonical mappings and pending human review. The 928 source and 427 build files checksum-match the new PC installation at port 4173, with the original store and v220 installation retained. The owner-private hosted browser rendered the High Plains example with 28 columns, one aquifer overlap, partial-coverage disclosure and a ready 4096 × 3437 surface; the corrected caption was visible. Local application rollback v221→v220→v221 returned HTTP 200 at each step while retaining the original data-store path; data snapshot rollback was not tested. Broader device and accessibility acceptance remain separate. No source raster, data, schema or release logic changed.

> **Previous Site checkpoint — v220 / 2026-10-10:** owner-private source `19d19c2cb8ac02ba36389e863aba6d2e5b498878` deployed as `appgdep_6acab87ad70081918a81cdfc918fc69e`. The Underground caption reports **HIGH-DETAIL MAP** only when an intersecting map mesh is attached; otherwise it reports the selected-area fallback image or the unavailable state. Its actual component callback regression failed on v219 and passed on v220. All 1,006 Site tests, type checking and production build passed, but the merged PR #5019 Site lint check failed on a synchronous effect state reset; v221 repairs that. The [926-file mirror receipt](../../data/receipts/generated/site-v220-cutaway-image-status-20261010.json) retained two canonical mappings and pending human review. A local built-browser journey showed the corrected caption beneath a ready 4096 × 3437 surface with partial coverage.

> **Previous Site checkpoint — v219 / 2026-10-10:** source `24b469fab699a04db1a0ce6730a9257b1b800a4c` reuses unchanged cutaway map textures during appearance changes and retains Exact pixels/Smooth image on refreshed detail. A 24-update regression drops from 24 extra texture-upload requests to zero; this is not an FPS claim. The [926-file receipt](../../data/receipts/generated/site-v219-cutaway-textures-20261010.json) retains two canonical mappings and pending human review. All 1,006 tests, type checking and build pass. Browser rendered real source context; smoothing persisted after a ready surface refresh and opacity controls responded. The older fallback-image caption could incorrectly report the map image unavailable after detail rendered. [Behavior and rollback](source/README.md#embedded-shell-recovery-and-data-path--september-15-2026).

> **Previous Site checkpoint — v218 / 2026-10-10:** source `ca42e125009db406f9fa12700185559aac717008` combines cutaway redraw requests into animation frames, retaining camera steps, damping and source geometry. A synthetic 40-pose burst falls from 80 draws to one with identical final pose; this is not a browser FPS claim. [Behavior and rollback](source/README.md#embedded-shell-recovery-and-data-path--september-15-2026). Private deployment and local build are aligned. The [926-file receipt](../../data/receipts/generated/site-v218-cutaway-render-20261010.json) retains two canonical tool mappings and pending human review. All 1,004 tests, type checking and build pass. The built browser rendered the cutaway and exercised Top view, well selection, evidence drawer and Zoom to sample; intermittent browser-control timeouts leave broader acceptance open.

> **Previous Site checkpoint — v217 / 2026-10-10:** source `c1a192997c8ae94296756cc3406dd77b09eed880` loads Underground controls when requested. The unchanged panel shares one lazy import with its inspector, with close, cancellation and inline retry. Its initial map JavaScript list is 46,290 bytes smaller (14,293 bytes gzip); this is not a startup timing or FPS result. [Behavior and rollback](source/README.md#embedded-shell-recovery-and-data-path--september-15-2026). Private deployment and the local build are aligned. The [925-file receipt](../../data/receipts/generated/site-v217-deferred-underground-20261010.json) retains two canonical tool mappings and pending human review. All 999 tests, type checking and build pass. New loader/test lint passes. Browser opening, data-backed cutaway, close and reopen were observed; some browser-control calls timed out, so full acceptance remains open.

> **Historical Site checkpoint — v216 / 2026-10-10:** source `e7ec041d96fae5a4defc16b495d00ca817249da0` avoids a second initial layer/terrain/overlay setup after a successful style load. Failed setup still retries and subsequent basemap loads rebuild their layers. [Behavior and rollback](source/README.md#embedded-shell-recovery-and-data-path--september-15-2026). Private deployment and the local build are aligned. The [922-file receipt](../../data/receipts/generated/site-v216-map-startup-20261010.json) retains two canonical tool mappings and pending human review. All 994 tests, type checking and production build pass; changed-area lint has zero errors and 41 unchanged warnings. The browser reached ready and recovered after two basemap switches with no observed console errors. One setup pass replaces two; no overall startup-speed or FPS claim is made.

> **Historical Site checkpoint — v215 / 2026-10-10:** source `1d74c8ea4e4aff4eb14c62f7799ee65a3d36dcec` batches water-cell and gauge updates per display frame, rejects superseded responses and cancels map teardown work. [Scope and measured limits](source/docs/water-flow.md#frame-batching-follow-up--2026-10-10). Private deployment and the local build are aligned. The [921-file receipt](../../data/receipts/generated/site-v215-water-flow-performance-20261010.json) preserves two canonical tool mappings and keeps human review pending. All 990 Site tests, type checking, production build and focused lint pass. The synthetic burst submits 80% less repeated geometry; this is not an end-to-end map-load benchmark. Existing HUD, source semantics and stores are retained.

> **Historical Site checkpoint — v214 / 2026-10-10:** the [reconciliation report](../../docs/reports/kfm-reconciliation-20261010.md) records source `11f1c546d56dcaec08454f99130350ce536328a2`, owner-private deployment and the matching local build. Local Atlas/cache controls, Crop-CASMA preview, cutaway repairs and repository water/terrain changes are retained. The 921-file mirror plus two canonical tool mappings has verified content parity; human review remains pending. Build, type checking, the 985-test suite before comment-only lint annotations, 19 follow-up tests and lint pass (63 warnings). Data release and full device/accessibility acceptance remain separate.

> **Historical Site checkpoint — v192 / 2026-10-09:** the [repository/live alignment audit](../../docs/reports/repo-live-alignment-20261009.md) records private deployment of source `424e62cd429ba3ea13a109e6e37953eea857857f`, matching all 817 mirrored source files at repository `899dc274ffe37d2900f49eabd66ea3c7b0b2a484`. The local Explorer uses the same build. Daylight, lightning, map-state and Observatory playback fixes are aligned. Production build, TypeScript, 795 Site tests and the 57-check offline route smoke pass; lint has zero errors and 45 existing warnings. Bounded browser checks pass; full provider/device/accessibility acceptance remains separate. Owner-only access, eight local databases, stored blob bytes and historical `MIRROR_REVIEW_REQUIRED` are preserved.

> **Historical Site checkpoint — v173 / 2026-10-07:** the [Kansas selector receipt](../../data/receipts/generated/site-v173-kansas-selector-20261007.json) records private deployment of source `e2e7ba5de69f14ac9d91587a8680b8fd40a4d4d4`. On fresh Underground entry, the 2D selector fits Kansas after its compact layout is ready. The statewide view is a navigation starting point; it does not apply a cutaway or imply statewide data coverage. A deliberate local selection still uses **Show this area**. Switching Underground tools keeps the moved map. Production build, TypeScript and the 17 focused slice/entry tests pass; browser visual acceptance remains unverified.

> **Previous Site checkpoint — v172 / 2026-10-07:** the [cutaway repair receipt](../../data/receipts/generated/site-v172-cutaway-repair-20261007.json) binds all 708 source paths at that checkpoint to `88290afd1a974b62ffa0f1ccba5da48f7d8e4188`. **Show this area** now retains the request through the production map animation; a wide view offers center-preserving **Zoom in & explore**. Accepted bounds load independent recorded columns even when optional aquifer ranges or the surface image are unavailable. First records fit independently from aquifer loading, deliberate navigation is retained, and terminal record-worker failure provides finite close/reopen recovery.
> Underground starts with the large selector and concise guidance. The scene, compact orbit/move/zoom controls and record time appear when useful. One **Tools** disclosure replaces the specialist tab row; specialist settings and diagnostics are secondary. **Back to cutaway** retains the applied frame/image/camera within the open panel while inactive workers/renderers are released. Full panel closure still discards this transient state; saved settings and permitted IDs retain their existing schema.
> Production build, TypeScript, 609 Node tests, 77 focused tests and 43 independent changed-area tests pass. Four changed TypeScript files pass lint with zero errors/warnings; this is not a whole-tree lint claim. Independent same-provider source/behavior review passes. Fresh browser visual, touch, device WebGL and full keyboard acceptance remain **UNVERIFIED**. Private Site deployment and guarded local installation are verified separately; eight stores and 15,840 R2 blobs (738,852,346 bytes) were preserved, with PRISM unchanged. Source admission, audience, privacy/export rules, fixed aquifer source time and historical `MIRROR_REVIEW_REQUIRED` remain unchanged; no continuous geology is inferred.

> **Historical Site checkpoint — v171 / 2026-10-07 (superseded):** The owner subsequently reported that applying an area appeared inert and specialist views remained crowded. v172 repairs those paths; the following validation is historical delivery evidence, not user or rendered acceptance. The [v171 generated receipt](../../data/receipts/generated/genrec-site-v171-area-underlay-20261007.json) replays against repository checkpoint `c2631c68d37ddf143b95ca3e3990168509058aae`, not current artifact bytes. At that checkpoint, the [area-underlay delivery receipt](../../data/receipts/generated/site-v171-area-underlay-20261007.json) binds all 708 source paths to `71bfe886b03b05ba142bdeafa1fd479f1f141b00`. Frame an area in the large 2D selector and choose **Show this area** to apply the same rectangle to available records, cutaway geometry and the captured surface image. Orbit, move and zoom through the area, then scrub **record time** nearby; advanced settings and individual-log entry are secondary controls. Area and source/year eligibility filtering precede the 50-record cap, with partial coverage explicit. First record arrival fits the scene unless the user has already moved it; later time/source changes retain the camera and immediately remove ineligible records.
> Production build, TypeScript, 600 Node tests, 60 focused tests and an independent 60-test check pass. Changed-area lint has zero errors and 26 warnings with identical fingerprints at the exact v170 base. Bounded source/behavior review passes; fresh browser visual, touch, WebGL and full keyboard acceptance remain **UNVERIFIED**. Private Site deployment and guarded local installation are recorded separately; eight local stores and 15,840 R2 blobs (738,852,346 bytes) were preserved, with PRISM unchanged.
> The applied rectangle, captured image and inspection camera are transient. Saved settings and permitted IDs retain their existing schema; after reopening, frame and **Show this area** again. Record time filters available well/core records; aquifer ranges retain their fixed source period. No continuous strata or historical geological reconstruction are inferred. Source admission, rights, privacy/export rules, audience and historical `MIRROR_REVIEW_REQUIRED` remain unchanged.

> **Previous Site checkpoint — v170 / 2026-10-07:** the [slice-access delivery receipt](../../data/receipts/generated/site-v170-slice-access-20261007.json) binds all 707 source paths to `54e3f661d3dcede372ef8ae90dee99cd0798e3b9`. Underground now exposes **Open 3D slice** above the cutaway and a **3D slice & materials** tab. A named recorded column opens at a useful interior depth; the adjacent slider and whole-column action preserve a chosen window, source selection and camera. Keyboard entry transfers focus once. The larger v169 selector remains. Production build, TypeScript and 586 tests pass; independent source/behavior review passes. Fresh browser visual acceptance is **UNVERIFIED** because the admin policy check was unavailable. Earlier browser checks below apply only to their recorded versions.
> Existing source, rights, audience, storage and data-admission boundaries remain unchanged. This is a slice of one recorded column, not a continuous geological section.

> **Earlier Site checkpoint — v169 / 2026-10-07:** the [delivery receipt](../../data/receipts/generated/site-v169-fluid-cutaway-controls-20261007.json) binds all 705 mirrored source paths to standalone source `82c73327119909f9b034976bbf7cfb5f727b6caf`. The existing owner-private Site has a larger linked 2D selector, interruptible camera transitions, stable source selection and camera pose, and repeated-rotation fitting. Production build, TypeScript and 575 Node tests pass; bounded desktop/phone interaction checks and independent design review pass. Full accessibility, device and long-session acceptance remain open.
> The dated entries below remain historical evidence. Use the current receipt for
> exact source parity, private deployment, local installation and validation;
> each broader acceptance requirement remains separately tracked.

> **Single-toolbar Site v166 — 2026-10-06:** the [seven-path comparison](../../data/receipts/generated/site-v166-single-toolbar-20261006.json)
> pins all 699 source paths to same-Site source
> `a4d6b3dc69721fbfb270906a9ff3e44dd941d5c0` on repository base
> `283ed3d32ffb0ea46d55cd53a92ee5e63d778e0b`. The private Site and local
> Explorer now use one 54 px toolbar; the map begins directly below it.
> Existing controls remain reachable through direct buttons and Map/More menus.
> The final standalone source passed production build, TypeScript and 552 tests;
> lint has zero errors and 46 inherited warnings. Bounded browser checks passed
> desktop/mobile geometry and menu Escape/focus behavior. Source parity permits
> reuse of those application checks; full accessibility/WebGL acceptance remains separate.
> Local installation retained the physical store and verified 15,840 R2 blobs.
> Historical mirror receipts and `MIRROR_REVIEW_REQUIRED` remain unchanged;
> this layout update does not admit, activate or release data.

> **Site v165 source reconciliation — 2026-10-06:** the [comparison record](../../data/receipts/generated/site-v165-source-reconciliation-20261006.json)
> pins all 699 mirrored source paths to clean same-Site source
> `64ee0a61e577a0455fd1180fd18d346c017876bf`, privately deployed as v165.
> Repository base `07e6b26c3ba0cd1c689de29fa2c07d0a30c26ae5` receives ten bounded
> source paths: dropdown cleanup, saved-map state/privacy, knowledge retry,
> tests and documentation. Existing sharp 0.35.5 and worker-seam fixes remain.
> Production build, TypeScript, 552 Node tests and 53 local HTTP checks pass;
> lint has no errors and 46 inherited warnings. See [scope and rollback](source/docs/site-synchronization-2026-10-06.md).
> Historical mirror receipts and `MIRROR_REVIEW_REQUIRED` remain unchanged.
> Source parity does not establish full browser acceptance or dataset admission,
> activation or release. Local service installation is a separate operation.

> **History year-selection repair — 2026-10-06:** the [four-path delta](../../data/receipts/generated/site-history-year-selection-delta-20261006.json)
> matches owner-private Site v163 source `6b5477617a0f30bd70b266e3e45d4d0616dcccf8`
> on repository base `fc92589a3041a8d63ee79f72f70cf70f212049bb`. Deployment
> `appgdep_6ac53d7131b08191b3ef4edd0f9bda48` succeeded at 18:27:08 UTC.
> Landsat 4/5 defaults now agree with their supported years in the dropdown,
> source text and preparation link. Invalid selections retain the last valid
> choice; supported uninstalled years stay unavailable without substituted imagery.
> The source-recipe link no longer embeds a count. All 692 mirrored source paths
> match the clean v163 commit. Both copies passed production builds, TypeScript,
> 545 Node tests and lint with 0 errors and 46 inherited warnings.
> Bounded hosted checks confirmed the 1993/2012 defaults, keyboard selection
> updating the Landsat 4 year/link, unchanged approved 2024 imagery, and the saved
> 79-job owner receipt with its 500 GB policy. These checks do not establish full
> hosted equivalence or source admission. The v162 receipt below stays historical.
> The guarded local v163 installation on port 4173 also passed bounded keyboard,
> approved CDL raster, missing-year and one-year comparison/Escape checks.
> CI attribution pinned PR #4906 base `35a3dc29` and head `8bd4bcf8`: the same
> 12 renderer-acquisition findings, including four outside the permitted seam,
> were already present. Its runbook metadata omission is separately repaired;
> metadata validation reports zero failures with historical warnings remaining.
> Water conformance retains the inherited `MIRROR_REVIEW_REQUIRED` hold.
> The historical mirror guard and receipts remain unchanged; no review is waived.

> **Kansas history and acquisition — 2026-10-06:** the [bounded feature delta](../../data/receipts/generated/site-history-acquisition-delta-20261006.json)
> applies 46 paths from exact clean Site source `93ab891b1b28cc7c1bd14a4f6e12ca14097fdcb9`
> to repository base `35a3dc29d7fdef1afbf523cd2d03ca6d2b594ebc`: 21 updates and 25 additions,
> with no deletions. Repository compact/Qwen/water behavior, dependency locks and
> the aquifer-worker origin guard remain preserved. Site v162 deployment succeeded
> at 18:00:13 UTC from this source; hosted browser acceptance and local service
> cutover are separate. This mirror does not switch the local runtime.
> It adds approved same-product imagery comparison, Landsat 4/5/7/8/9 and PRISM
> preparation back to 1895, owner-only acquisition/terrain receipts, and the 500 GB
> local Kansas cache policy. Captured local files without provider checksums stay
> protected, unreviewed candidates. The mirrored source passed its build, TypeScript,
> 540 Node tests, 16 raster tests and lint (0 errors, 46 warnings). Offline smoke
> passed 53 checks across 44 routes; nine provider-only routes remained unprobed.
> Eleven mirror/startup QA tests, 119 acquisition tests plus 24 subtests, changed
> document links and the topology ratchet passed. All 691 mirrored source paths
> match the pinned Site commit. The historical mirror receipt and
> `MIRROR_REVIEW_REQUIRED` hold remain unchanged; this is not a release approval.

> **Map research tools — 2026-10-06:** the [bounded feature delta](../../data/receipts/generated/site-research-tools-delta-20261006.json)
> projects standalone source `d8f2db1ee6e0fedd495ed538a85ad23b3302e2ae`
> onto repository base `43ef1c22976b2114ec9a936b97651fba4970bed5`.
> At that historical checkpoint, Site v155 was privately deployed from this
> source; v153 and v154 remained saved.
> It adds catalog filters, pinned place dossiers, and optional saved/report context.
> All 12 feature paths apply cleanly; `app/page.tsx` retains the newer repository
> overlay. Other maintenance paths and the installed local service are preserved.
> Validation: Site 397 tests and review tree 408 tests pass, both typechecks/builds
> pass, lint has no errors (43/44 warnings), and local API smoke passes 48 checks.
> Repository topology passes with no new drift. Browser acceptance remains
> unverified because the admin browser security check is unavailable.
> Site source and GitHub are distinct trees; the historical mirror receipt and
> `MIRROR_REVIEW_REQUIRED` hold remain. See [behavior and verification scope](source/docs/map-research-tools.md).

> **Local maintenance candidate — 2026-10-05:** 23 files under `source/`
> carry local candidate `87bd864` on top of Site v153: dotenv startup refusal,
> setup/recovery documentation, river trail geometry/viewport fixes, and larger
> 3DHP tiles with scale guidance, USGS cooldown handling, saved station locations, private key support and a 15-minute network cache. The local service serves this candidate.
> It has not been saved or deployed through Sites. Historical receipt unchanged;
> `MIRROR_REVIEW_REQUIRED` remains until source reconciliation and mirror review.
> Water validation: 396 tests, TypeScript and production build pass; lint has
> no errors and 43 warnings. Browser visual acceptance remains blocked.
> See [water repair details](source/docs/water-flow-paths.md).

> **River corridor update — 2026-10-05:** local candidate extends verified
> mainstem geometry up to 100 km each way, with separate extents, progressive
> network/terrain loading, and viewport-bounded motion work. Live Ellsworth
> verification reached both caps; see the water repair details below.

> **Recorded v153 source checkpoint — 2026-10-05:** the [v153 file-level receipt](../../data/receipts/generated/site-mirror-v153-water-paths-candidate-20261005.json)
> pins 370 byte-identical Site source paths at `da94de300c1b20dc98e9f527ba54613cfd696f8b`.
> Site v153 is saved and privately deployed; v152 is the previous deployed version. Source parity does not
> establish hosted behavior, reviewed data, or acceptance. The dated notes
> below are historical. See the [water runbook](../../docs/runbooks/water-pilot.md).

> **Water delivery candidate — 2026-09-30:** source/ mirrors unpublished standalone candidate `6aced94d7bc935723c92441a7caa0bba416aeab1`, based on private Site v130 and including the Kansas-only historical-map filter. The live owner-private Site v131 was separately built from v130 with only that six-file fix, source `75d749ed5711ab20e3edabeb1c6ba135417ec1c0`. The [file-level receipt](../../data/receipts/generated/site-water-mirror-20260930.json) records source digests, the reviewed synthetic-recipe retirement, this follow-up, and the distinct hosted checkpoint. Repository-only Earth Engine and soil-state fixes were reconciled first. The dated checkpoints below are historical; hosted parity is not claimed. See the [water runbook](../../docs/runbooks/water-pilot.md).

> **Historical overlay and radar candidate — 2026-09-30:** The standalone Site candidate `6e8d79e507741608e8f5475c53fe82fb668b44fa` adds on-demand Kansas GeoTIFF layers and the complete bounded NOAA live loop. The [file-level comparison](../../data/receipts/generated/site-historical-overlay-mirror-20260930.json) records 232 identical files, 19 inherited repository overlays, and no missing or unexpected differences. This candidate is not deployed or activated; local browser acceptance was blocked by the admin browser security check. The repository retains its separate water and soil controls.

# GPT Site source

> **Repository checkpoint (2026-09-28):** `main@de2dcbd38a70af7668a18eac968e2b217390adfb`
> includes the v106 weather playback mirror, v107 demo-layer retirement, and a
> later repository-only Earth Engine restoration. The private Explorer uses
> [the stable Site address](https://kansas-frontier-matrix-explorer.blackbart-55.chatgpt.site).
> The Site project and this GitHub repository retain separate Git histories.

`source/` is the GitHub source for the private Explorer Site. Its version
history is distinct from the hosted deployment history:

| Checkpoint | Recorded relationship |
| --- | --- |
| Private Site v104, source `b6d1c7471ffd95a40934bbc0b768ceacf7ebe751` | Historical 2026-09-28 publication and 224-file source parity recorded by [the v104 mirror receipt](../../data/receipts/generated/genrec-explorer-site-v104-mirror-20260928.json) and merged PR #4786. That parity applies to the v104 snapshot only. |
| Private Site v106, source `26ca5ad192a7a911acd0f75c6e2b2b37d7bd5e64` | Weather playback fixes were privately hosted and eight changed files were mirrored in [PR #4787](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/4787), merged as `e2bdc7a9abbcb649f3047ccc0725c9e0d9577c5c`. |
| Private Site v107, source `8012c8a0d8cc9d86aa2d6868bce163a742460c63` | Demo extent and county starter layers were retired in the privately published Site, then mirrored in [PR #4788](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/4788), merged as `19a8147702ec80bdf9556d691c37f170addee51a`. |
| Repository after v107 | [PR #4789](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/4789), merged as `de2dcbd38a70af7668a18eac968e2b217390adfb`, restored Earth Engine inventory export, zoom-0 tiles, and preview parity in GitHub. No matching Site deployment is established by that merge. |

The current repository source must not be described as byte-identical to a
deployed Site without a fresh same-version comparison and hosted readback.
The v104 receipt remains an immutable record of its historical comparison;
it does not attest to later repository heads. Repository merge, source admission,
Site deployment, publication, and acceptance require separate evidence and decisions.

The repository-local
`.gitattributes` remains outside `source/`; private hosted D1/R2 records and
local development state are excluded.

### Mirrored file names

Files under `source/` that exist in the external site source keep their upstream names, including uppercase names such as `docs/SITE_PRESERVATION.md`. Do not rename a mirrored file here: `tools/qa/site_mirror.py --check` requires the mirrored file set to match the pinned receipt. That receipt is `REVIEW_ONLY`: it pins content and does not record human review. To rename a file, change it upstream and bring it in through a mirror sync. The repository topology check relaxes only its uppercase rule, and only for upstream-backed receipt entries. Repository-only files here follow the default lowercase grammar. See accepted [ADR-0048](../../docs/adr/ADR-0048-external-mirror-names-are-externally-fixed.md) and the [apps/ root naming decision](../README.md#root-naming-decision-external-site-mirror).

## Run locally

The repository-wide dependency and configuration map is in [Installation](../../docs/installation.md). This Site uses its own npm lockfile, separate from the root pnpm workspace.

Use Node.js 22.13 or newer on Linux. The install helper also needs `flock`,
`curl`, `sha256sum`, and GNU `timeout`.

```bash
cd apps/site/source
npm run install:ci
npm run build
../serve-local.sh
```

Open the printed local address. The launcher uses the built Site in a local
Cloudflare Worker simulator, creates an empty local D1 schema on first
run, reapplies the additive `drizzle/` migrations (governed water, Kansas
knowledge and crop CASMA tables) on every launch, and keeps local D1/R2 state
under the ignored `source/.wrangler/` directory across builds. It refuses to
start if a later migration is not purely `CREATE ... IF NOT EXISTS`, or if
the `drizzle/*.sql` files and `drizzle/meta/_journal.json` disagree (an
unlisted file, a listed file that is missing, or entries out of sequence). It binds
to `127.0.0.1:4173` by default; set `SITE_PORT` to another port from 1024 through
65535. `SITE_HOST` must remain `127.0.0.1`. The Site source has its own npm lockfile and is
deliberately outside the repository's root pnpm workspace. Run its npm commands
from `apps/site/source/`.

After a build, `../smoke-local.sh` (run from `apps/site/source/`) starts the
launcher on a temporary empty state and checks every API route that can answer
without a provider: D1-backed reads give their empty-store answers, and the
other routes give their deliberate validation (400), sign-in (401),
same-origin (403) or not-configured (503) refusals. It then stops the launcher.
It needs no provider network. The script lists every `app/api` route as either
smoke-checked or provider-only, and fails if a route file is in neither list.
The `explorer-site` workflow runs lint, typecheck, `npm test` and this smoke
check for changes under `apps/site/`; a green run is not evidence of hosted
behaviour or release.

The smoke runner refuses an occupied or invalid port before launching or making
HTTP requests. If the normal local Site already uses 4173, run
`SITE_PORT=4175 ../smoke-local.sh` with an unused port. It verifies its launched
process remains alive and stops with a startup failure if bounded readiness
checks expire; that failure is not reported as a set of route failures.
Startup regressions run with `python3 tests/qa/test_site_smoke.py` from the
repository root and use disposable stub processes, never the operator's store.

After applying migrations, `serve-local.sh` serves through the Site's direct
Miniflare launcher, `source/scripts/serve-local-worker.mjs`. Wrangler's
development proxy can return an intermittent 500 for the request after one
whose body the Worker never read; see `source/docs/local-pc-consolidation.md`.
The direct launcher binds only to `127.0.0.1`, requires Node 22.13 or newer,
and refuses `.env`, `.env.*`, `.dev.vars` and `.dev.vars.*` files. Unsupported
hosts, ports, Node versions or local secret files stop the launcher before
local storage setup or migrations. It never falls back to raw `wrangler dev`,
which lacks the direct runtime's rejection of caller-supplied hosted identity
headers. Move local secret files outside this Site checkout before launching;
the direct runtime retains its existing private archive and USGS access-file
support and local D1/R2 state paths. Local privileged operations cannot sign in
by supplying hosted identity headers. These guarantees cover `serve-local.sh`
and the direct runtime; the separate Vite `npm run dev` workflow is outside
this built-launcher boundary.

### Local audit scope — 2026-10-05

At repository base `8537dc9a1f650ccdcbfe8d08d9d440562e4488db`, the local Site
served its home, Earth Engine, Data, Stewards, and Knowledge pages. Its reviewed
water, knowledge, and soil reads reported their explicit no-active-package
states; the local reviewed-imagery catalog answered successfully. These are
HTTP checks, not rendered map acceptance. Browser inspection was denied because
the admin-enforced security check could not be verified.

The local source candidate passed build, lint, TypeScript, and 386 Node tests.
The repository smoke runner passed 48 checks across 41 routes with disposable
storage; nine provider-only routes remained unprobed. Three new startup tests
first failed on the original runner, then passed with busy-port, invalid-port,
and failed-readiness guards. This audit changed no provider adapters, data
admission, active packages, hosted storage, or Site audience.

The initial repository documentation scan checked 1,813 documents and 62,208
local targets, finding 141 missing targets and 39 missing anchors. Twelve
unambiguous navigation links in the atmosphere/fauna runbooks and source
descriptor standard were repaired; the changed-document link check passes.
The remaining 168 findings include unresolved authority documents, proposed
paths, retired application references and historical navigation. They remain
open; no placeholder file or doctrine redirect was created to silence them.
External links were not requested. Earlier audit and dependency results in
dated documents remain historical.

The same four documents also had eleven metadata-validation failures. Metadata
now uses the bounded grammar and declares its documentation responsibility.
Unknown creation dates are distinguished from the verified first tracked
addition (`bb6cbad6b0edfddf470bfa8880ae351501c0b22a`, 2026-05-19); earlier draft
origins remain unknown. Their substantive evidence snapshots were not refreshed.
The changed metadata check passes with existing warnings still reported.

Rollback the local runtime by selecting the preserved v153 source/build and
restarting only its local service with the same explicit physical state path.
Reverting the repository candidate restores its previous smoke runner and
documentation. Neither operation changes hosted versions or releases.

### Local configuration

| Setting or binding | Current use |
| --- | --- |
| `SITE_HOST`, `SITE_PORT` | Read by `serve-local.sh`; default `127.0.0.1:4173`. Only host `127.0.0.1` and ports 1024–65535 are accepted; unsupported settings stop before local storage setup. |
| `SITE_STATE_DIR` | Optional local D1/R2 state directory for `serve-local.sh`; default `source/.wrangler/local-state`. `smoke-local.sh` sets it to a temporary directory that it removes afterwards. |
| `DB`, `BUCKET` | Names declared in `source/.openai/hosting.json`; local Vite/Worker configuration supplies simulated D1/R2 bindings. |
| `KFM_STEWARD_EMAILS`, optional `KFM_STEWARD_USER_IDS` | Private server-side allowlists for hosted steward review. Do not commit values. |
| `KFM_EARTH_ENGINE_OWNER_EMAILS`, `KFM_EARTH_ENGINE_OWNER_IDS` | Comma-separated owner allowlists for the Earth Engine context API (catalog, staging, activation, tiles) and its installer page. Unset, the API answers 503 "not configured" to signed-in users (401 when signed out) and the installer page is a 404. |
| `KFM_HISTORICAL_OWNER_EMAILS`, `KFM_HISTORICAL_OWNER_IDS` | Comma-separated owner allowlists for historical-map review and activation. Unset answers 503 "not configured" to signed-in users. |
| `KFM_HISTORICAL_WORKER_TOKEN` | Bearer secret of at least 32 characters shared with the local historical-map worker for `/api/historical-topo/queue` and `/stage`. Unset answers 503 "not configured". Do not commit it. |
| `KFM_LOCAL_REVIEWED_IMAGERY_ORIGIN` | Set only by `scripts/serve-local-worker.mjs --local-reviewed-imagery`; allows reviewed Earth Engine imagery reads from that exact loopback origin. |
| `source/scripts/qwen-local-contract.mjs` | Versioned, non-secret local Qwen configuration shared by the UI, loopback companion, installer, and tests: the pinned model, bridge `127.0.0.1:8768`, and Ollama `127.0.0.1:11434`. The browser contacts only the companion. Hosted `/api/qwen` is dormant and fail-closed; endpoint/model environment aliases do not enable it and there is no hosted fallback. |
| `.wrangler/local-state/`, `.sites-runtime/` | Ignored local simulator state and install cache; neither contains hosted data. |

The local launcher and the source's separate Vite `npm run dev` workflow both
bind to loopback by default. Use the launcher when checking the built Worker and
its additional local identity-header rejection boundary. Changing a template
environment variable does not change a hosted Site setting.

The snapshot includes checked-in static assets and the D1 schema migrations.
Live provider responses, private D1 submission and review records, private R2
uploads, and external local archives are not copied into Git. Local D1/R2
development bindings do not grant access to production records. Read the
[Site README](source/README.md) for feature details and historical notes.

### Immersive Underground cutaway — 2026-10-07

The Explorer's 3D cutaway fills the Underground workspace below the single
54 px toolbar. A live inset locator and direct controls support exploration of
source log columns, aquifer uncertainty envelopes, and explicitly unobserved
space. The camera fits plotted depths and projected scene corners on narrow
and wide screens; labels remain readable, and record picking opens the
original source interval in the Evidence Drawer. The saved `aquifer` value
remains compatible with the new **3D cutaway** label.

This checkpoint mirrors private Site v168, source
`c74ca07a33f742eecef5461f13769167df3e1d9d`, from v166. The
[comparison and validation record](../../data/receipts/generated/site-v168-underground-cutaway-20261007.json)
separates source parity, native deployment, local installation and browser
observations. Source assets, dependencies, APIs, dataset eligibility, DB/R2
bindings and local storage are preserved. The geometry verifier reconciles
the incoming CodeQL autofix with static predicates and its normal timeout.

The final application passed its production build, TypeScript, 563 Node tests
with no failures or skips, and lint with zero errors and 46 inherited warnings.
Root-controlled captures at 1440 × 900, 1280 × 720 and 375 × 812 showed no
horizontal overflow; camera presets, opacity and original-interval picking
worked. Independent design evaluation passed using those captures. A hosted
v167 startup failure when entering Underground from persisted Terrain 3D was
found during delivery and corrected in v168. The corrected hosted transition
restored the source columns and aquifer range without new console errors.
These are bounded observations, not full accessibility, touch or WebGL acceptance.
The local v168 installation also passed the same startup path. Guarded readback
verified eight SQLite stores and all 15,840 R2 blobs while preserving the existing
physical store, local origin, and active PRISM curator.

Six inherited KFM-TOPO-017 findings and malformed DP-15 summary JSON remain on
the exact branch base; the historical mirror-review hold remains separate.
Neither authoring nor deployment changes dataset admission, activation,
publication or independent review. Application rollback selects saved v166
while retaining the physical local data store and subsequent writes.
