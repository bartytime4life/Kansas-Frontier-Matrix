<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/root-readme
title: Kansas Frontier Matrix — Project Home
type: repository-readme
version: v3.9.1
status: source-grounded documentation candidate; independent review pending
owners: ["@bartytime4life"]
created: 2026-05-11
updated: 2026-12-17
policy_label: public
current_path: README.md
owning_root: repository-root
responsibility: repository-wide identity, orientation, contribution, and validation entry point
truth_posture: cite-or-abstain; implementation and validation claims retain exact source identities
previous_base_commit: d0192637d2afa0c0d572ac6ebc982c2d943c26dc
previous_hosted_commit: eb0878c3ba4c9c5a17d2f158e349f51a095f6943
base_commit: fcc5df777150e40430b7570833297a6c00fb1141
hosted_commit: ccdf1e3d112420cf6eb82c16354a44bd289e0e09
media_commit: 974d3b340e619effc91d8da98cf9e67d95119df9
related:
  - docs/doctrine/directory-rules.md
  - docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md
  - docs/runbooks/godaddy-node-hosting.md
  - docs/wiki/Home.md
  - docs/reports/documentation-showcase-qualification-20261027.md
notes:
  - "Recorded display tours are derivatives, not real-time speed benchmarks, live observations, scientific validation or released datasets."
  - "Public Node composition, monorepo and preserved Sites source are different trees."
  - "A native wiki sync remains separate from review of this source packet."
  - "The November 23 screenshots are display captures of the public site, not readbacks, live observations or released datasets."
[/KFM_META_BLOCK_V2] -->


# Kansas Frontier Matrix

Explore a Kansas place, follow a change through time and inspect the source behind the map.

**What this is.** Kansas Frontier Matrix (KFM) is a public map of Kansas. It puts county
facts, rivers, drought, weather replays, bridges and historic trails on one map you can
move through time.

**Try it.** [Open the Explorer](https://kansasfrontiermatrix.com/), pick a county or a
topic, and open **Layers** to see each source and its date.

**How it's built.** Every layer names its source and date, and the site says what is
still unknown. The public site is built from a separate branch
([which source should I use?](#which-source-should-i-use)); this repository holds the
software, the source registry and the rules that keep them honest.

[Open the Explorer](https://kansasfrontiermatrix.com/) · [Tour the map](docs/wiki/visual-tour.md) · [Browse documentation](docs/README.md) · [Contribute](CONTRIBUTING.md)

## December source guide

| I want to… | Start here | Check before drawing a conclusion |
| --- | --- | --- |
| Investigate a river or county | [Map and time controls](docs/wiki/Map-UI-and-AI.md) · [Water records](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/collection-data-lab.md#documented-usgs-water-fields) | Match the station, parameter, unit and observation time. A map refresh tells you when the view changed. |
| Compare records or save a study | [Hosted collection browser](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/collection-browser-usability.md) · [Report backups](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/kansas-research-report-portability-20261207.md) | Keep source editions and missing values. Matching field names alone cannot justify a comparison. |
| Work with a private collection | [Install locally](docs/installation.md) · [Studio](docs/runbooks/local-intake-studio.md) | Select the intended store. Keep originals, local receipts and Qwen drafts private. |
| Investigate a gap | [Feed recovery](docs/runbooks/sql-feeds.md) · [Check an edition](docs/runbooks/local-acceptance-evidence.md) | Trace the last complete source period through capture and review. |
| Change the software | [Choose a checkout](#which-source-should-i-use) · [Build and test](#try-it-yourself) | Match the tested commit to the intended application before claiming a fix shipped. |

**Release HOLD.** [Project status](docs/wiki/Project-Status.md) separates reviewed source, historical observations and checks still needed on the delivered build.

**What ships today, and what is still a plan.** The public Explorer's county pages, records and live provider layers work. No governed KFM dataset has been released yet. [What works, what is promised, and the plan to close the gap](docs/project-reality-and-delivery-plan.md).

<picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/brand/readme/kfm-tour-terrain.jpg" /><img src="docs/brand/readme/kfm-tour-terrain.webp" alt="Recorded Explorer map tour: Flint Hills elevation relief. Attributed October 20 display; seven-second finite playback." width="100%" /></picture>

*Actual Explorer renderer output: Flint Hills terrain, captured October 20, 2026.
Mixed-source elevation and imagery; 1.0× vertical display. This seven-second rendered
tour is not a recording of real-time performance. [Still image](docs/brand/readme/kfm-tour-terrain.jpg) · [Source and attribution](docs/brand/readme/README.md#recorded-map-tours--october-27-2026).*

<details>
<summary>November 2026 public readbacks and screenshots</summary>

## New on the public site — November 2026

**Six views recorded on November 23.** Every picture below is the public site itself,
captured on November 23, 2026. Select one to open that view.

<table>
<tr>
<td width="50%" valign="top"><a href="https://kansasfrontiermatrix.com/?ctx=kdot-bridges-state,kdot-bridges-local&c=-97.34,37.69&z=9.2"><img src="docs/brand/readme/live-20261123/kfm-live-bridges.jpg" alt="Public Explorer around Wichita with numbered circles for KDOT bridges and an in-view count in the status bar." width="100%" /></a><br/><strong>Count what is in view</strong><br/>Every bridge in the KDOT inventory, drawn as numbered circles that split into exact bridges as you zoom. The status bar counts what the map shows: 643 state highway bridges and 1,829 local bridges in this view. Inventory records, not a safety assessment.</td>
<td width="50%" valign="top"><a href="https://kansasfrontiermatrix.com/explore/frontier-trails"><img src="docs/brand/readme/live-20261123/kfm-live-trails.jpg" alt="Public Explorer showing National Park Service historic trail routes and trail sites across Kansas." width="100%" /></a><br/><strong>Follow the frontier trails</strong><br/>National Park Service historic trail routes across Kansas, with 96 trail sites in this view. The lines are the Park Service's mapped alignments, shown on a modern basemap.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="https://kansasfrontiermatrix.com/?topic=agriculture&drought=newest"><img src="docs/brand/readme/live-20261123/kfm-live-drought.jpg" alt="Public Explorer showing the U.S. Drought Monitor categories over Kansas with county lines." width="100%" /></a><br/><strong>Watch drought move</strong><br/>The weekly U.S. Drought Monitor over Kansas with county lines, and a week-by-week history back to January 2000. This map is valid for November 17, 2026; it is the authors' weekly assessment, not a forecast.</td>
<td width="50%" valign="top"><a href="https://kansasfrontiermatrix.com/observatory"><img src="docs/brand/readme/live-20261123/kfm-live-observatory.jpg" alt="Event Observatory on the public site with radar returns over Kansas and a shared event clock." width="100%" /></a><br/><strong>Replay a day of weather</strong><br/>The Event Observatory puts radar, storm cells, rivers and more on one clock. A dated replay for study, not a live warning service.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="https://kansasfrontiermatrix.com/counties/sedgwick"><img src="docs/brand/readme/live-20261123/kfm-live-county.jpg" alt="Sedgwick County page on the public site with Census estimates and margins of error." width="100%" /></a><br/><strong>Look up any county</strong><br/>A page for each of the 105 Kansas counties: population, income, age, homes and bridges. Survey figures carry their margin of error, and every number names its source.</td>
<td width="50%" valign="top"><a href="https://kansasfrontiermatrix.com/records"><img src="docs/brand/readme/live-20261123/kfm-live-records.jpg" alt="Kansas records page on the public site listing extremes for people, income, bridges and tornadoes." width="100%" /></a><br/><strong>Find the Kansas records</strong><br/>The most and fewest people, the oldest and longest bridges, the longest and widest tornado paths. Each entry is the extreme of one named dataset for the years it covers, and nothing more.</td>
</tr>
</table>

*Headless Chromium captures of the public site at 06:18 UTC. Display records, not live
readings or acceptance evidence. [Capture method and limits](docs/brand/readme/README.md#live-site-screenshots--november-23-2026).*

### Kansas by the numbers

| | What it counts | Where it comes from |
|---:|---|---|
| **105** | county pages, one for every Kansas county | [kansasfrontiermatrix.com/counties](https://kansasfrontiermatrix.com/counties) |
| **24,877** | bridge records on the map, as numbered circles | KDOT bridge inventory as of November 16, 2026 |
| **4,582** | tornado tracks that started in Kansas, 1950–2025 | NOAA Storm Prediction Center |
| **1,403** | weeks of drought history for Kansas since January 2000 | U.S. Drought Monitor, read November 22, 2026 |
| **22** | Kansas records, each with its source and limits | [kansasfrontiermatrix.com/records](https://kansasfrontiermatrix.com/records) |
| **130** | public pages listed for search engines | [sitemap](https://kansasfrontiermatrix.com/sitemap.xml), read November 23, 2026 |

Counts describe the named dataset on the date shown. Providers revise their data.

### From provider to your screen

```mermaid
flowchart LR
    P["Public providers<br/>USGS · NOAA · Census · KDOT · NPS"] --> F["Live feeds<br/>one good answer kept per feed"]
    P --> B["Shipped data bundles<br/>hashed, with source addresses"]
    F --> M["The map<br/>counted circles and in-view tallies"]
    B --> T["Generated tables<br/>rebuilt and compared by tests"]
    T --> C["County pages and Kansas records"]
    M --> V["You<br/>source, date and limits beside every view"]
    C --> V
```

Provider context on the public map is not the governed release path described under
[How KFM protects meaning](#how-kfm-protects-meaning). Both are real; they carry
different authority.

</details>

## See it in action

**Five glimpses of the program. One source trail for every view.** Select a picture
for its moving tour. Dates and limitations stay visible in the captured image.
Only the hero animates inline; gallery thumbnails are still images.

<table>
<tr>
<td width="50%" valign="top"><a href="docs/brand/readme/kfm-tour-water.webp"><img src="docs/brand/readme/kfm-tour-water.jpg" alt="Play the Tuttle Creek rendered map tour: hydrography above terrain." width="100%" /></a><br/><strong>Follow the water</strong><br/>Mapped tributaries over Tuttle Creek terrain. Water geometry does not establish present discharge, flood extent or lake-bed depth.</td>
<td width="50%" valign="top"><a href="docs/brand/readme/kfm-tour-groundwater.webp"><img src="docs/brand/readme/kfm-tour-groundwater.jpg" alt="Play the KGS High Plains aquifer saturated-thickness tour." width="100%" /></a><br/><strong>Look beneath the plains</strong><br/>KGS High Plains classified saturated thickness, 2022–2024. Regional estimates, not parcel measurements or current well levels.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/brand/readme/kfm-tour-history.webp"><img src="docs/brand/readme/kfm-tour-history.jpg" alt="Play the tour of digitized 1918 Kansas road routes on modern imagery." width="100%" /></a><br/><strong>Trace an earlier network</strong><br/>Digitized 1918 road routes on explicitly modern imagery. Approximate route alignment, not a reconstructed historic landscape.</td>
<td width="50%" valign="top"><a href="docs/brand/readme/kfm-tour-wind.webp"><img src="docs/brand/readme/kfm-tour-wind.jpg" alt="Play the October 20 forecast wind-grid visualization." width="100%" /></a><br/><strong>Read the atmosphere</strong><br/>October 20 GFS 10 m forecast-grid trails. Illustrative motion driven by the model; not measured air parcels or today's forecast.</td>
</tr>
</table>

[Full tour and source guides](docs/wiki/visual-tour.md) · [Exact input/output hashes](docs/brand/readme/showcase-media.json)

## Why KFM

A map becomes more useful when it can explain **where, when, what supports the
result, and what remains unknown**. KFM connects spatial exploration to source
context, temporal limits, inspectable records and reversible engineering.

The interface is an active build. Provider context, admitted evidence, AI discussion
and released KFM data have different authority. A polished map never removes those
differences. [Trust membrane](docs/doctrine/trust-membrane.md) · [Truth posture](docs/doctrine/truth-posture.md).

## Take the tour

The October 27 public welcome contained **19 categories in four groups**, verified against the
[category source](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/app/layer-workspaces.ts) and the public welcome on October 27.
These are navigation choices; this count does not certify every layer or provider.
The repository Explorer in `apps/site/source` currently arranges its layers into 17 subjects
in four groups, with 20 themed starters and 13 plain-language map guides under `/explore`
([November 18 note](apps/site/source/docs/explorer-old-and-new-data-2026-11-18.md)). Those
repository counts are not a hosted-site readback.

| Start with | Explore next | Read the implementation guide |
|---|---|---|
| Water & watersheds | Station observations, hydrography and modeled guidance | [Water paths](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/water-flow-paths.md) |
| Aquifers & groundwater | Aquifer extents, classified estimates and monitoring locations | [Groundwater](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/aquifers-groundwater.md) |
| Terrain & elevation | Relief, slope, imagery and scene controls | [Terrain](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/terrain-surface.md) |
| Weather & climate | Wind, radar, satellite and dated lightning products | [Weather](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/governed-weather.md) · [Lightning](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/lightning-flash-loop.md) |
| History & transportation | Historic route references, map editions and construction records | [Transport history](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/transport-construction-history.md) |
| Evidence & research tools | Sources, comparison, saved investigations and draft reports | [Research tools](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/map-research-tools.md) |

## Things to try

1. Open [the Explorer](https://kansasfrontiermatrix.com/), choose **Water & watersheds**, and inspect a tour's source/date/limitation caption.
2. Open its map and inspect the available layers. Distinguish mapped channels from a station observation or a forecast.
3. Explore **Aquifers & groundwater**. Read the regional class legend before drawing a local conclusion.
4. Use **Time**, **Layers** and the research tools to keep the chosen place and source period explicit.
5. Open [your county's page](https://kansasfrontiermatrix.com/counties), then press **Open the map** to land on it with county outlines on.
6. Turn on the bridge layers and zoom: the numbered circles split until each one is a single bridge, and the status bar keeps count.
7. Read [Kansas records](https://kansasfrontiermatrix.com/records), then check one against its source line.

These are exploration prompts. Network availability and installed/admitted coverage
still determine what a particular request can return.

## Travel through time

KFM offers several kinds of time: observation time, source edition, forecast valid
time and historical reference. A control's selected year does not make every visible
layer valid in that year. Missing imagery stays missing; modern backgrounds remain
modern. [History comparison](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/history-comparison.md) · [Calendar and time sweep](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/compact-calendar-time-sweep.md).

## Where the data comes from

The program integrates attributed external-provider context, with separate capture,
validation and governed release machinery in the monorepo. The tour manifest names
USGS, KGS, KDOT, Mapzen, Esri and Open-Meteo/GFS roles for these particular views.
Provider rights and attribution remain attached; KFM's code license does not
relicense provider data. [Connectors](connectors/README.md) · [Curated-source installer](docs/runbooks/github-data-baseline.md).

[Licenses and third-party credits](docs/governance/third_party_credits.md)
recognizes the data providers, open-source projects, apps and media creators
behind KFM, with links to their terms and existing attribution records.

## How KFM protects meaning

This is the **governed lifecycle**, not a claim that every public provider overlay
has completed it. [Lifecycle law](docs/doctrine/lifecycle-law.md) and
[the trust membrane](docs/doctrine/trust-membrane.md) define the boundary.

```mermaid
flowchart TD
    RAW["RAW: captured source"] --> WORK["WORK / QUARANTINE"]
    WORK --> PROCESSED["PROCESSED: validated transforms"]
    PROCESSED --> CATALOG["CATALOG / TRIPLET"]
    CATALOG --> GATE{"Rights, sensitivity, evidence and review"}
    GATE -->|approved release| PUB["PUBLISHED: governed public artifacts"]
    GATE -->|unresolved| HOLD["Hold, correct or abstain"]
```

Promotion is a governed transition. `EvidenceRef` resolves through an
`EvidenceBundle`; maps, tiles, graphs, summaries and AI remain carriers.
The governed outcome vocabulary is **ANSWER / ABSTAIN / DENY / ERROR**.

Historical private enrichment: [USGS water](docs/runbooks/historical-water-enrichment.md),
[NOAA monthly climate normals](docs/runbooks/historical-climate-normals-enrichment.md) and
[the KGS 2008 geology map](docs/runbooks/historical-geology-enrichment.md) reuse preserved
captures in pinned WORK review packages with release authority disabled.

<details>
<summary>Historical build results and their limits</summary>

## Build status at a glance

**Repository Explorer checkpoint — November 11, 2026.** At
`8a532b34eb691c06a53325ef553ea248ebbb11d5`, merged to main as
`d4d84171653a2f2582b48ece511dc010857fde15`, the Site mirror passed its production
build, types, 1,804 Site tests, 380 bounded conformance checks and 110 local route
smoke checks. Lint had zero errors and 77 inherited warnings. The PR reported
52 successful workflows and one skip at readback. Browser acceptance for the
interval-load correction remains pending. These results concern the repository
mirror; the [review record](docs/reports/documentation-currentness-review-20261111.md)
keeps the source and acceptance boundaries explicit.

**Historical public Node qualification — October 27, 2026.** The following
results remain bound to that application revision and environment.

| Evidence | Result | Scope |
|---|---|---|
| Public Node source `bbcec824` | Exact-lock `npm ci`, production build and TypeScript completed | Local Linux execution host; no hosted-source parity claim |
| Node application suite | **1,934 passed · 19 skipped · 0 failed** out of 1,953 tests | Existing program tests; synthetic/isolated coverage is not real-provider acceptance |
| Five documentation tours | Source hashes, finite playback, dimensions, duration and decoded motion checked | Derived recorded display pixels; not live readings or an FPS benchmark |
| Public welcome | Category screen and water-tour selection inspected in Chrome | Bounded browser observation, not whole-site or device acceptance |
| Remaining acceptance | **NEEDS VERIFICATION** | Provider health, full accessibility/device matrix, sustained performance, scientific validation and release closure |

Commands, skip boundaries and review limits are in the [qualification record](docs/reports/documentation-showcase-qualification-20261027.md).

</details>

## Which source should I use?

| Work | Source |
|---|---|
| Public Node application and science reports | [Inspected hosted tree](https://github.com/bartytime4life/Kansas-Frontier-Matrix/tree/ccdf1e3d112420cf6eb82c16354a44bd289e0e09) · [December 8 evidence](docs/reports/documentation-review-20261208.md) |
| Contracts, schemas, connectors, validators and release support | This monorepo's `main`; root npm commands report intentional `WORKFLOW_HOLD` |
| Current repository Explorer and preserved Sites lineage | [apps/site/](apps/site/README.md), with its own source, lockfile, [guide index](apps/site/source/docs/README.md) and checks; deployment is separately verified |
| Wiki orientation | Reviewable [docs/wiki/](docs/wiki/README.md); native sync follows source review |

[Hosting/source runbook](docs/runbooks/godaddy-node-hosting.md). A later main merge or
site publication has its own identity; it does not retroactively change this test run.

## Try it yourself

To reproduce the **November 11 repository Explorer**, use a separate checkout and the
Site's own lockfile:

```bash
git clone --branch main https://github.com/bartytime4life/Kansas-Frontier-Matrix.git kfm-review
cd kfm-review
git checkout --detach d4d84171653a2f2582b48ece511dc010857fde15
cd apps/site/source
npm run install:ci
npm run build
../serve-local.sh
```

On Linux, use Node.js 22.13 or newer plus `flock`, `curl`, `sha256sum` and GNU
`timeout`. The built Worker launcher prints a loopback URL, normally
`http://127.0.0.1:4173`. Read [Installation](docs/installation.md#explorer-site-mirror)
for local state, port conflicts and configuration boundaries.

To reproduce the **October 27 public Node composition**, use another separate
checkout. These are its historical tested
source revision and build commands; application startup/provider setup remain
separate from the tests performed here.

```bash
git clone --single-branch --branch a0-hosted-ai-web-20261017 https://github.com/bartytime4life/Kansas-Frontier-Matrix.git kfm-public-review
cd kfm-public-review
git checkout --detach bbcec824fe57e6be0409ba1e35d737fa99581560
npm ci
npm run build
PORT=5187 npm start
```

Use Node.js `>=22.13.0`. Chat requires separately configured server-side inference;
provider map layers require network access. Read the [hosting runbook](docs/runbooks/godaddy-node-hosting.md)
before changing settings. The [installation guide](docs/installation.md) covers the
monorepo, preserved Sites app and separate local-data tools.

## Start here

| You want to… | Open |
|---|---|
| See the experience | [Visual tour](docs/wiki/visual-tour.md) |
| Evaluate the engineering | [Case studies](docs/wiki/engineering-case-studies.md) · [This edition's tests](docs/reports/documentation-showcase-qualification-20261027.md) |
| Find a responsibility root | [Repository map](#repository-map) · [Directory Rules](docs/doctrine/directory-rules.md) |
| Work with local research and evidence | [Dev Studio](docs/runbooks/local-intake-studio.md) · Source discovery, archive coverage, intake, Working Data and handoff evidence |
| Run source or store local data | [Installation](docs/installation.md) · [Local data store](docs/runbooks/local-pc-data-store.md) |
| Review trust or contribute | [Doctrine](docs/doctrine/README.md) · [CONTRIBUTING](CONTRIBUTING.md) · [SECURITY](SECURITY.md) |

## Contributing

Choose a bounded, reversible improvement. Inspect governing material and source,
state exact base/head, check overlap, run proportionate validation and open a draft
with remaining unknowns and rollback. [Contributor guide](CONTRIBUTING.md).

## FAQ

**Is the Explorer public?** The website was reachable and its welcome inspected on
October 27. Current uptime, deployed revision and route/provider health require
fresh verification.

**Are the moving images live?** No. They are dated renderer tours. Their camera
motion is assembled from captured frames, and wind trails are illustrative.

**Does a map layer mean KFM has released the data?** No. External context and
governed releases retain separate identities. See [lifecycle law](docs/doctrine/lifecycle-law.md).

**What does AI contribute?** The public app has [server-mediated discussion](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/bbcec824fe57e6be0409ba1e35d737fa99581560/docs/public-hosted-ai.md).
Generated discussion is interpretive and unverified; it cannot replace evidence,
policy, approval or release state. Current live model/worker operation was not tested here.

## Current posture

An active, inspectable build with a runnable public application source and extensive
bounded tests. Read [Project Status](docs/wiki/Project-Status.md) for the source split
and exact qualification. Neither visual polish nor a passing test suite establishes
production readiness, security certification or scientific validity.

## Repository map

| Responsibility | Owning root |
|---|---|
| Human doctrine, design, decisions and runbooks | [docs/](docs/README.md) |
| Deployable apps and reusable adapters | [apps/](apps/README.md) · [packages/](packages/README.md) |
| Meaning, shape and admissibility | [contracts/](contracts/README.md) · [schemas/](schemas/README.md) · [policy/](policy/README.md) |
| Source capture and transformations | [connectors/](connectors/README.md) · [pipelines/](pipelines/README.md) |
| Lifecycle records and release decisions | [data/](data/README.md) · [release/](release/README.md) |
| Verification and operator tooling | [tests/](tests/README.md) · [tools/](tools/README.md) |

Placement follows adopted [Directory Rules](docs/doctrine/directory-rules.md) and
[ADR-0029](docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md).

## Validation

Run the command for the component under review. The November 11 repository
checks are recorded in the [November review](docs/reports/documentation-currentness-review-20261111.md).
The October 27 edition ran `npm test`
(build plus Node tests) and `node_modules/.bin/tsc --noEmit` in the pinned standalone
application. Root npm scripts intentionally fail with `WORKFLOW_HOLD`; they are
not substitute application checks. See [performed checks and limitations](docs/reports/documentation-showcase-qualification-20261027.md)
and [Development and Validation](docs/wiki/Development-and-Validation.md).

## Governing principles

Evidence outranks fluency. Public access crosses governed boundaries. Sensitive
material fails closed. Generation and approval stay separate. Corrections,
supersession and rollback remain traceable. [KFM doctrine](docs/doctrine/README.md).

## A finished KFM with a Science Pack

**PROPOSED north-star:** a versioned, governed cross-domain science workbench.
There is no claim here that a single installable, admitted, scientifically qualified
Science Pack exists. [Verification backlog](docs/registers/VERIFICATION_BACKLOG.md).

The [scientific-analysis guide](docs/architecture/scientific-analysis.md) develops
seven directions for that program: measurement support, uncertainty propagation,
spatial and temporal validation, Bayesian model checking, causal study design,
inverse problems, and experimental design. Four Kansas study proposals show how
to test an idea before treating it as a capability. These are research designs,
not newly implemented analytical services.

## Current edges and non-goals

The November 23 refresh adds six screenshots of the public site, a numbers table
and one diagram. The screenshots are display captures with their own
[capture record](docs/brand/readme/README.md#live-site-screenshots--november-23-2026).
Existing SVG illustrations and October tour derivatives retain their own provenance. Source admission, inference configuration, access,
deployment, merge and release remain separate actions.

## Project references

[Documentation](docs/README.md) · [Wiki sources](docs/wiki/README.md) · [Source/hosting](docs/runbooks/godaddy-node-hosting.md) · [LICENSE](LICENSE) · [CITATION.cff](CITATION.cff) · [CHANGELOG](CHANGELOG.md) · [Verification backlog](docs/registers/VERIFICATION_BACKLOG.md)

## Evidence review history

The [December 8 review](docs/reports/documentation-review-20261208.md) covers Studio, pipeline recovery and hosted science and reporting.

Public site readbacks through November 23, 2026 are recorded in the
[hosting runbook](docs/runbooks/godaddy-node-hosting.md#public-readback-2026-11-23-third);
the six screenshots were captured the same day from the public site.
Repository documentation inspected at main
`d4d84171653a2f2582b48ece511dc010857fde15` on November 11, 2026; see the
[November review](docs/reports/documentation-currentness-review-20261111.md).
The earlier showcase inspected monorepo `17f106d558674ec92a11809bcf3a06c82453777e` and standalone application `bbcec824fe57e6be0409ba1e35d737fa99581560`;
October 27, 2026. Media is pinned independently at `974d3b340e619effc91d8da98cf9e67d95119df9`.
The [qualification record](docs/reports/documentation-showcase-qualification-20261027.md) is the detailed account of this edition's
execution, source limits, placement, risks and rollback. Native wiki synchronization
and independent review remain separate steps.
