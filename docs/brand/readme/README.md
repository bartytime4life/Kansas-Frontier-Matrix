<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/brand/readme-artwork
title: docs/brand/readme — README artwork
type: readme
version: v1.9
status: draft
owners: ["@bartytime4life"]
created: 2026-10-08
updated: 2026-12-28
policy_label: public
owning_root: docs/
responsibility: "Human-facing inventory of illustrative SVG artwork and separately attributed recorded map-tour derivatives; not map product, evidence, policy, review, release, or publication authority."
truth_posture: CONFIRMED asset inventory, counted figures and accessibility treatment in this directory / PROPOSED palette tokens inherited from docs/brand/visual-language.md
related:
  - README.md
  - docs/README.md
  - apps/site/README.md
  - connectors/README.md
  - CONTRIBUTING.md
  - docs/encyclopedia/chapters/01-cover.md
  - docs/brand/README.md
  - docs/brand/visual-language.md
[/KFM_META_BLOCK_V2] -->

# README visuals

Illustrative, animated SVG artwork for the repository's front doors: the [root README](../../../README.md), the [docs landing page](../../README.md), the [Explorer README](../../../apps/site/README.md), the [connectors README](../../../connectors/README.md) and the [contribution guide](../../../CONTRIBUTING.md).

The charts and diagrams at the front of the root README, the help pages and the wiki are not here. They are drawn from the
released datasets and live in the [data gallery](../../gallery/README.md).

> [!IMPORTANT]
> **The legacy SVG images below are artwork, not data.** They depict the *kind* of experience an Explorer workspace offers. They are not screenshots, map products, data displays, acceptance evidence, or released KFM layers. Kansas outlines and rivers are hand-simplified; grids, echoes, columns and curves are invented for illustration. Numbers that appear (for example the Underground record counts) are quoted from the linked Site guides at the README's evidence commit and are labelled there.

## Recorded map tours · October 27, 2026

`kfm-tour-*.webp` and their JPEG posters are **derivatives of existing rendered
Explorer map tours**, recorded October 20, 2026. They retain burned-in attribution,
source clocks and limitations. They are separate from the illustrative SVG gallery.
They show actual renderer output, with interpolated camera poses and illustrative
wind trails, not real-time application speed, live observations or released KFM data.

| Preview | Recorded display | Essential limit |
|---|---|---|
| [Terrain](kfm-tour-terrain.webp) · [still](kfm-tour-terrain.jpg) | Flint Hills elevation relief | Mixed-source DEM; 1.0× vertical display; not a survey |
| [Water](kfm-tour-water.webp) · [still](kfm-tour-water.jpg) | Tuttle Creek terrain and mapped hydrography | No present level, discharge, flood extent or lake-bed depth |
| [Groundwater](kfm-tour-groundwater.webp) · [still](kfm-tour-groundwater.jpg) | KGS High Plains classified saturated thickness | 2022–2024 regional estimates; no parcel measurement |
| [History](kfm-tour-history.webp) · [still](kfm-tour-history.jpg) | Digitized 1918 road routes on modern imagery | Modern background; approximate route alignment |
| [Wind](kfm-tour-wind.webp) · [still](kfm-tour-wind.jpg) | Forecast-grid-driven trails | October 20 forecast; trails are not measured air parcels |

[showcase-media.json](showcase-media.json) records exact source/delivery SHA-256,
capture timestamps, original attribution, source limitations, dimensions and playback
checks. Its role is derivative traceability, not a new evidence or proof store.
Source is pinned to hosted application `bbcec824fe57e6be0409ba1e35d737fa99581560`;
the [original manifest](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/scripts/welcome-demos/runtime-assets.json)
and [capture method](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/scripts/welcome-demos/README.md)
remain inspectable. Data imagery stays under the named providers' terms; Apache-2.0
for KFM code does not relicense provider pixels. These documentation excerpts reuse
the existing attributed project tours; broader reuse or rights clearance is not certified.

Each preview is 960×540, sampled at 8 fps, seven seconds and **one play**. No frame
interpolation or new map values are added. Pages that show them use one motion hero,
JPEG gallery links and a `prefers-reduced-motion` still source. Since December 28, 2026 the root README, the website
tour and the wiki show the [newer recordings](../../gallery/motion/README.md) instead. GitHub controls image
caching and sanitization; a still link is always available. Inline image behavior is
not a measured page-load or application performance improvement.

To reproduce with Python, Pillow and imageio-ffmpeg installed in an operator environment:

```bash
python tools/docs/build_showcase_media.py \
  --app-checkout /path/to/pinned-hosted-checkout \
  --output docs/brand/readme
```

The builder refuses a different checkout SHA, mismatched source hash or incomplete
capture. It reopens every output to check duration, finite playback, native dimensions
and distinct decoded frames. Encoder/library versions are retained in the manifest;
byte-identical output across different versions is not claimed.

## Live site screenshots · November 23, 2026

Six JPEG captures of the public site, used in the
[earlier project home](../../reports/project-home-autumn-2026.md#new-on-the-public-site--november-2026). They live in
[`live-20261123/`](live-20261123/).

| File | Address captured | What it shows |
|---|---|---|
| `kfm-live-bridges.jpg` | `/?ctx=kdot-bridges-state,kdot-bridges-local&c=-97.34,37.69&z=9.2` | KDOT bridge circles around Wichita; status bar "In view: 643 state highway bridges · 1,829 local bridges" |
| `kfm-live-trails.jpg` | the "Open this map" link on `/explore/frontier-trails` | NPS historic trail routes and trail sites; 96 trail sites in view |
| `kfm-live-drought.jpg` | `/?topic=agriculture&drought=newest` | U.S. Drought Monitor categories over Kansas with county lines |
| `kfm-live-observatory.jpg` | `/observatory` | Event Observatory with radar returns and the shared event clock |
| `kfm-live-county.jpg` | `/counties/sedgwick` | The Sedgwick County page |
| `kfm-live-records.jpg` | `/records` | The Kansas records page |

- **How.** Headless Chromium, 1280 by 760 CSS pixels at 1.25 device pixels, JPEG quality 78,
  after waiting 20 seconds on map pages and 3 seconds on text pages. No retouching.
- **When.** 2026-11-23, about 06:18 UTC. `/api/build` reported application inputs
  `sha256:c404670f…` at that time.
- **What they are.** Display captures of provider context as the public site drew it at that
  moment. They are not readbacks, live readings, acceptance evidence or released datasets.
  Counts in a caption describe that view on that date; providers revise their data.
- **What they are not checked by.** The artwork tests in `tests/docs/test_readme_artwork.py`
  cover the SVG illustrations only.

## Gallery

Paired assets follow your GitHub theme. Open the light or dark file directly to see it full size; governance diagrams are static, and decorative motion on linked-page assets stops within four seconds.

<p align="center">
  <img src="kfm-hero.svg" alt="Hero banner: Place. Time. Evidence." width="100%" />
</p>

<table>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-explorer-walkthrough-dark.svg" /><img src="kfm-explorer-walkthrough.svg" alt="Thumbnail: Explorer walkthrough" width="100%" /></picture><br/><sub><b>Explorer walkthrough</b> · <a href="kfm-explorer-walkthrough.svg">light</a> · <a href="kfm-explorer-walkthrough-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-focus-mode-dark.svg" /><img src="kfm-focus-mode.svg" alt="Thumbnail: Focus Mode" width="100%" /></picture><br/><sub><b>Focus Mode</b> · <a href="kfm-focus-mode.svg">light</a> · <a href="kfm-focus-mode-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-layer-stack-dark.svg" /><img src="kfm-layer-stack.svg" alt="Thumbnail: Layer stack" width="100%" /></picture><br/><sub><b>Layer stack</b> · <a href="kfm-layer-stack.svg">light</a> · <a href="kfm-layer-stack-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-capability-board-dark.svg" /><img src="kfm-capability-board.svg" alt="Thumbnail: Capability board" width="100%" /></picture><br/><sub><b>Capability board</b> · <a href="kfm-capability-board.svg">light</a> · <a href="kfm-capability-board-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-trust-membrane-dark.svg" /><img src="kfm-trust-membrane.svg" alt="Thumbnail: Trust membrane" width="100%" /></picture><br/><sub><b>Trust membrane</b> · <a href="kfm-trust-membrane.svg">light</a> · <a href="kfm-trust-membrane-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-trust-path-dark.svg" /><img src="kfm-trust-path.svg" alt="Thumbnail: Trust path" width="100%" /></picture><br/><sub><b>Trust path</b> · <a href="kfm-trust-path.svg">light</a> · <a href="kfm-trust-path-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-time-depth-dark.svg" /><img src="kfm-time-depth.svg" alt="Thumbnail: Time depth" width="100%" /></picture><br/><sub><b>Time depth</b> · <a href="kfm-time-depth.svg">light</a> · <a href="kfm-time-depth-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-source-lanes-dark.svg" /><img src="kfm-source-lanes.svg" alt="Thumbnail: Source lanes" width="100%" /></picture><br/><sub><b>Source lanes</b> · <a href="kfm-source-lanes.svg">light</a> · <a href="kfm-source-lanes-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-by-the-numbers-dark.svg" /><img src="kfm-by-the-numbers.svg" alt="Thumbnail: By the numbers" width="100%" /></picture><br/><sub><b>By the numbers</b> · <a href="kfm-by-the-numbers.svg">light</a> · <a href="kfm-by-the-numbers-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-contributor-paths-dark.svg" /><img src="kfm-contributor-paths.svg" alt="Thumbnail: Contributor paths" width="100%" /></picture><br/><sub><b>Contributor paths</b> · <a href="kfm-contributor-paths.svg">light</a> · <a href="kfm-contributor-paths-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-river-pulse-dark.svg" /><img src="kfm-feature-river-pulse.svg" alt="Thumbnail: River Pulse" width="100%" /></picture><br/><sub><b>River Pulse</b> · <a href="kfm-feature-river-pulse.svg">light</a> · <a href="kfm-feature-river-pulse-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-observatory-dark.svg" /><img src="kfm-feature-observatory.svg" alt="Thumbnail: Event Observatory" width="100%" /></picture><br/><sub><b>Event Observatory</b> · <a href="kfm-feature-observatory.svg">light</a> · <a href="kfm-feature-observatory-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-underground-dark.svg" /><img src="kfm-feature-underground.svg" alt="Thumbnail: Underground 3D" width="100%" /></picture><br/><sub><b>Underground 3D</b> · <a href="kfm-feature-underground.svg">light</a> · <a href="kfm-feature-underground-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-evidence-drawer-dark.svg" /><img src="kfm-feature-evidence-drawer.svg" alt="Thumbnail: Evidence Drawer" width="100%" /></picture><br/><sub><b>Evidence Drawer</b> · <a href="kfm-feature-evidence-drawer.svg">light</a> · <a href="kfm-feature-evidence-drawer-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-history-dark.svg" /><img src="kfm-feature-history.svg" alt="Thumbnail: Kansas through time" width="100%" /></picture><br/><sub><b>Kansas through time</b> · <a href="kfm-feature-history.svg">light</a> · <a href="kfm-feature-history-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-atmosphere-dark.svg" /><img src="kfm-feature-atmosphere.svg" alt="Thumbnail: Sky to soil" width="100%" /></picture><br/><sub><b>Sky to soil</b> · <a href="kfm-feature-atmosphere.svg">light</a> · <a href="kfm-feature-atmosphere-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-roads-rail-dark.svg" /><img src="kfm-feature-roads-rail.svg" alt="Thumbnail: Roads, rail &amp; bridges" width="100%" /></picture><br/><sub><b>Roads, rail &amp; bridges</b> · <a href="kfm-feature-roads-rail.svg">light</a> · <a href="kfm-feature-roads-rail-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-hazards-dark.svg" /><img src="kfm-feature-hazards.svg" alt="Thumbnail: Hazards &amp; disasters" width="100%" /></picture><br/><sub><b>Hazards &amp; disasters</b> · <a href="kfm-feature-hazards.svg">light</a> · <a href="kfm-feature-hazards-dark.svg">dark</a></sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-survey-dark.svg" /><img src="kfm-feature-survey.svg" alt="Thumbnail: Survey &amp; land records" width="100%" /></picture><br/><sub><b>Survey &amp; land records</b> · <a href="kfm-feature-survey.svg">light</a> · <a href="kfm-feature-survey-dark.svg">dark</a></sub></td>
    <td width="50%" valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="kfm-feature-reports-dark.svg" /><img src="kfm-feature-reports.svg" alt="Thumbnail: Reports &amp; stories" width="100%" /></picture><br/><sub><b>Reports &amp; stories</b> · <a href="kfm-feature-reports.svg">light</a> · <a href="kfm-feature-reports-dark.svg">dark</a></sub></td>
  </tr>
</table>

<p align="center">
  <img src="kfm-divider.svg" alt="" width="100%" />
</p>

<p align="center">
  <img src="kfm-footer.svg" alt="Footer: Built in the open, for Kansas." width="100%" />
</p>

## Assets

| File | Used for | What it depicts |
|---|---|---|
| [`kfm-hero.svg`](kfm-hero.svg) | Root README banner | Kansas outline, major rivers, observation points and a west-to-east time sweep through eras |
| [`kfm-feature-river-pulse.svg`](kfm-feature-river-pulse.svg) | Feature tour | Pulsing gauges and a discharge chart with a visible gap |
| [`kfm-feature-observatory.svg`](kfm-feature-observatory.svg) | Feature tour | Radar echoes crossing Kansas while an archive playhead advances |
| [`kfm-feature-underground.svg`](kfm-feature-underground.svg) | Feature tour | Isometric strata block with recorded columns on the cut faces |
| [`kfm-feature-evidence-drawer.svg`](kfm-feature-evidence-drawer.svg) | Feature tour | A selected point opening a drawer of source, clocks, role and limits (example values) |
| [`kfm-feature-history.svg`](kfm-feature-history.svg) | Feature tour | A swipe comparison between two years |
| [`kfm-feature-atmosphere.svg`](kfm-feature-atmosphere.svg) | Feature tour | Crossfading soil-moisture cells with drifting, labelled-illustrative wind |
| [`kfm-time-depth.svg`](kfm-time-depth.svg) | Time-depth section | Timeline from 1800 to today with source milestones (piecewise scale) |
| [`kfm-source-lanes.svg`](kfm-source-lanes.svg) | Data-sources section | Seven source themes feeding a single evidence gate |
| [`kfm-trust-path.svg`](kfm-trust-path.svg) | Trust-path section | Lifecycle stages and gates, with publish, hold and abstain/deny outcomes |
| [`kfm-explorer-walkthrough.svg`](kfm-explorer-walkthrough.svg) | “See it in action”; Explorer README | 36-second loop of the eight-step journey: map, area, layers, time, inspect, evidence, report, share |
| [`kfm-by-the-numbers.svg`](kfm-by-the-numbers.svg) | Root README | Odometer digits that roll once to counted figures (see below) |
| [`kfm-layer-stack.svg`](kfm-layer-stack.svg) | “One place, many layers” | Six layer plates separating and settling beside a shared clock |
| [`kfm-focus-mode.svg`](kfm-focus-mode.svg) | “Ask, and see why” | Intents, an example six-gate trace and the four finite outcomes, using names and codes from `app/focus-mode.ts` |
| [`kfm-capability-board.svg`](kfm-capability-board.svg) | Build status; Explorer README | All 23 entries of `app/site-features.ts` grouped by declared status |
| [`kfm-trust-membrane.svg`](kfm-trust-membrane.svg) | Trust section | What public pages may read (released files and the Governed API), and a refused direct read of the internal stores |
| [`kfm-feature-roads-rail.svg`](kfm-feature-roads-rail.svg) | Feature tour | 1918-style roads drawing over today's grid; a moving train; bridges |
| [`kfm-feature-hazards.svg`](kfm-feature-hazards.svg) | Feature tour | Declared counties, flood-zone bands and lightning-density cells |
| [`kfm-feature-survey.svg`](kfm-feature-survey.svg) | Feature tour | One PLSS township with sections numbered from the northeast |
| [`kfm-feature-reports.svg`](kfm-feature-reports.svg) | Feature tour | A map view fanning out into report, story and workspace drafts |
| [`kfm-contributor-paths.svg`](kfm-contributor-paths.svg) | Contributing; `CONTRIBUTING.md` | Six contributor paths flowing into one draft pull request |
| [`kfm-divider.svg`](kfm-divider.svg) | Section breaks | A sunflower (the Kansas state flower) on a gold rule with a travelling glint; transparent, works in both themes |
| [`kfm-footer.svg`](kfm-footer.svg) | Page footer | Prairie at dusk with stars, a grain elevator, a turning windmill and swaying grass |
| [`kfm-social-preview.png`](kfm-social-preview.png) | Repository social card | 1280 × 640 still drawn on December 23, 2026 from the released watershed table, with counts from the release records. `python3 tools/docs/gallery/build_gallery.py --social-card card.svg` draws it again. To use it, a repository admin uploads it under **Settings → General → Social preview**; nothing in this repository applies it automatically |
| [`kfm-local-store-flow.svg`](kfm-local-store-flow.svg) | Local-data runbook and tools README | doctor → init → describe → plan → sync → verify, and the private store kept apart from the checkout |
| [`kfm-domain-constellation.svg`](kfm-domain-constellation.svg) | Domain atlas chapter | The thirteen domains around Kansas, each with the distinction it preserves |
| [`kfm-sensitive-dispositions.svg`](kfm-sensitive-dispositions.svg) | Sensitive-material chapter | Six kinds of sensitive material → authorized review → five dispositions |
| [`kfm-install-paths.svg`](kfm-install-paths.svg) | Installation guide | Four independent components with their tools and the command that starts each one |
| `kfm-banner-*.svg` (14) | Linked pages | 1280 × 220 page headers with a topic motif: trust membrane, lifecycle law, security, installation, local data store, local data tools, acquisition, verification backlog, brand, changelog, code of conduct, domain atlas, feature matrix, sensitive material |

### Light and dark themes

Every graphic on a paper background has a `-dark.svg` twin. Pages use `<picture>` with `prefers-color-scheme` so the image matches the reader's GitHub theme. The hero, footer and divider carry their own backgrounds or are transparent, so they have no twin. Text drawn on navy uses the reserved colours `#FFFFFE` and `#DCE6F3` so theme conversion leaves it legible.

### Counted figures

| Figure | Counted from |
|---|---|
| 23 Explorer features (7 LIVE UI · 12 ACTIVE CONTEXT · 2 BOUNDED PROOF · 2 HELD) | `apps/site/source/app/site-features.ts` |
| 104 connector lanes | direct child directories of `connectors/` |
| 314,844 water-well records · 6,598 core locations | `apps/site/source/docs/underground-explorer.md` |
| 105 Kansas counties | 2020 Census county baseline used by the Explorer |
| 1800, first year on the map clock | `apps/site/source/README.md` (temporal sweep) |
| Focus Mode gates, intents, outcomes and codes | `apps/site/source/app/focus-mode.ts` |

Re-count these when their sources change, and update the images and the README text together.

## Design rules applied

- **Palette** — the PROPOSED roles in [`visual-language.md` §6.2](../visual-language.md#62-proposed-palette). Linked-document artwork uses neutral accents for holds, verification and other non-STALE motifs; it does not borrow the reserved amber/gold lane. The remaining front-door gallery also uses logo navy and gold from [`logo/tokens/colors.tokens.json`](../logo/tokens/colors.tokens.json) and requires separate design disposition. Each image carries its own background so it reads in GitHub light and dark themes.
- **Motion** — linked-page banners and their topic graphics use either a complete still or CSS-only decorative motion that plays once and stops within four seconds. Command text and diagram labels stay visible throughout. Animated files retain `@media (prefers-reduced-motion: reduce)` for an instant still. Other front-door artwork has its own motion profile; this bounded review does not certify the entire gallery.
- **Trust signals stay static** — lifecycle stages, membrane routes, verification cards, sensitive dispositions and capability labels do not animate or imply an automatic decision. Static branches describe possible dispositions; they record no promotion, release or acceptance, per [`trust-state-visuals.md`](../trust-state-visuals.md).
- **Icons** — linked-document artwork uses its existing shapes and text labels; decorative emoji pictograms have been removed rather than substituted with unratified glyphs. When a pictogram goes, close the gap it leaves.
- **Labels fit** — in the contributor paths, install paths, trust membrane, sensitive dispositions and domain constellation, words are at least 13 pixels on the 1280-pixel canvas, stay inside their boxes and never overlap. `test_readme_artwork.py` checks this with the widths of a common sans-serif font.
- **Accessibility** — every SVG has `role="img"`, a `<title>` and a `<desc>`; embedding `<img>` tags supply the accessible alternative. An embedded image does not expose its inner SVG description as page text. The linked page remains the authoritative text alternative; governance headers explicitly identify their illustrative role.
- **Self-contained** — no scripts, external fonts, `foreignObject` or remote references, for image embedding. GitHub rendering is checked separately from XML validity.

## Showcase blocks on linked pages

Pages linked from the project home carry a theme-aware illustrative banner above their H1, a badge row (family, reading time, project home, tour), an optional topic graphic, and a footer navigation strip. Each block is wrapped in `<!-- kfm-showcase:start -->` … `<!-- kfm-showcase:end -->` so it can be found, refreshed or removed without touching the page's own text.

| Page | Banner | Topic graphic |
|---|---|---|
| [`docs/doctrine/trust-membrane.md`](../../doctrine/trust-membrane.md) | trust-membrane | trust membrane |
| [`docs/doctrine/lifecycle-law.md`](../../doctrine/lifecycle-law.md) | lifecycle-law | trust path |
| [`SECURITY.md`](../../../SECURITY.md) | security | — |
| [`docs/installation.md`](../../installation.md) | installation | install paths |
| [`docs/runbooks/local-pc-data-store.md`](../../runbooks/local-pc-data-store.md) | local-data-store | local store flow |
| [`tools/local_data/README.md`](../../../tools/local_data/README.md) | local-data-tools | local store flow |
| [`docs/runbooks/free-data-acquisition.md`](../../runbooks/free-data-acquisition.md) | free-data-acquisition | time depth |
| [`docs/registers/VERIFICATION_BACKLOG.md`](../../registers/VERIFICATION_BACKLOG.md) | verification-backlog | — |
| [`docs/brand/README.md`](../README.md) | brand | layer stack |
| [`CHANGELOG.md`](../../../CHANGELOG.md) | changelog | — |
| [`CODE_OF_CONDUCT.md`](../../../CODE_OF_CONDUCT.md) | code-of-conduct | contributor paths |
| [`05-master-domain-atlas.md`](../../encyclopedia/chapters/05-master-domain-atlas.md) | domain-atlas | domain constellation |
| [`09-master-feature-matrix.md`](../../encyclopedia/chapters/09-master-feature-matrix.md) | feature-matrix | capability board |
| [`13-sensitive-deny-by-default-register.md`](../../encyclopedia/chapters/13-sensitive-deny-by-default-register.md) | sensitive-material | sensitive dispositions |

Not decorated, on purpose:

- `apps/site/source/**` is a byte mirror of the separately versioned Site, checked by `tools/qa/site_mirror.py`. Change those guides in the Site source, not here.
- `docs/doctrine/directory-rules.md` and ADR-0029 are adopted as exact bytes.
- `docs/doctrine/truth-posture.md` currently duplicates the trust-membrane text, and `docs/doctrine/ai-build-operating-contract.md` holds an authoring-agent prompt. Each needs its own content fix before a banner would describe it truthfully.

## Changing an asset

Keep claims inside an image in step with the README text and the linked source guides. If a feature's behavior or a quoted count changes, update both. Run `python -m unittest discover -s tests/docs -p test_readme_artwork.py`, then check rendered light, dark and reduced-motion frames. Source tests establish bounded motion and self-contained SVG structure; they do not grant design, accessibility, review or merge acceptance. These images may be reused in talks or posts with the caption “Illustration — not a data product”.
