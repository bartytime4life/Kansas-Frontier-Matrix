<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/phase-4-domain-review
title: Phase 4 — deliver-or-retire review of every domain
type: review-record
version: v1.0
status: verdicts approved by the project owner on 2026-12-17; no guide is moved or archived by this document
owners: ["project-owner"]
created: 2026-12-17
updated: 2026-12-17
policy_label: public
current_path: docs/phase-4-domain-review.md
owning_root: docs/
responsibility: one verdict per domain (deliver, narrow, or move to a policy page), the evidence behind it, and the first release each delivering domain should ship
truth_posture: counts come from commands run on main@ada5e7c7 and the public site source at 8d65ca4 on 2026-12-17; verdicts are recommendations until the owner records a decision
related:
  - docs/project-reality-and-delivery-plan.md
  - docs/domains/README.md
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - docs/domains/settlements-infrastructure/kansas-places.md
[/KFM_META_BLOCK_V2] -->

# Phase 4: deliver or retire, one domain at a time

**As of December 17, 2026.** This review covers Phase 4 of the
[delivery plan](project-reality-and-delivery-plan.md#phase-4--one-domain-at-a-time-deliver-or-retire).
It looks at each of the 15 folders under `docs/domains/` and recommends one of three outcomes:

- **Deliver.** Ship one released dataset through the same capture, build and verify pipeline used for
  [county history v1](domains/settlements-infrastructure/kansas-county-history.md) and
  [Kansas places v1](domains/settlements-infrastructure/kansas-places.md).
- **Narrow.** The live site already serves this domain from provider feeds. Keep the guide, but open it
  with a short "what ships, what is planned, what is out of scope" header. Plan no release until there is a
  user need that a live feed cannot meet.
- **Policy page.** The domain must not get public layers. Shrink the public guide to the access rules.

This document recommends only. Nothing is moved, archived or deleted. Any move of an existing guide waits
for the owner's decision.

## What the evidence shows

Released data is the scarce thing, not documentation. Across the 15 domains there are about 209,000 lines of
guide text and 2 released datasets, both in settlements-infrastructure. Most domains already have useful
**live** features on the public site, served from provider APIs at request time. The guides describe a
governed release path for those features that was never built.

| Domain | Guide lines (files) | Pipeline code (lines of Python) | Live site today | Verdict |
|---|---|---|---|---|
| settlements-infrastructure | 10,592 (26) | 838 | County pages with history, towns, newspapers, downloads; civic districts | **Delivered** (2 releases) |
| hydrology | 14,961 (32) | 1,808 | Streamflow, well levels, aquifer layers, flood forecast, drought series, hydrology observatory | **Deliver next** |
| hazards | 13,232 (26) | 1,168 | Storm reports, tornado records, FEMA declarations, fire detections, SPC outlooks, earthquakes | **Deliver** |
| agriculture | 20,917 (31) | 26 | Cropland, crop history, farm season, frost dates, growing degree days | **Deliver** |
| geology | 19,169 (43) | 0 | Geology layers, point explorer, subsurface cutaway, LiDAR, earthquakes | **Deliver later** |
| roads-rail-trade | 16,531 (38) | 1,619 | KDOT bridges, 1918 road maps, road-year study, aviation | **Narrow** |
| atmosphere | 15,516 (32) | 475 | Radar, satellite, lightning, smoke, rainfall, wind, aviation weather | **Narrow** |
| soil | 5,215 (23) | 1,460 | Soil moisture, crop and soil context | **Narrow** |
| habitat | 20,167 (47) | 213 | Land cover, NEON LiDAR | **Narrow** |
| flora | 15,914 (35) | 371 | Flora context from public occurrence records | **Narrow** |
| fauna | 14,521 (30) | 133 | Fauna context, GBIF occurrence raster | **Narrow** |
| planetary-3d | 289 (1) | 0 | Night sky, moon, daylight, terrain scenes | **Narrow** (already one page) |
| spatial-foundation | 73 (1) | 0 | Basemaps, terrain, PLSS inspector | **Narrow** (already one page) |
| archaeology | 22,798 (35) | 0 | Nothing public, which is correct | **Policy page** |
| people-dna-land | 18,672 (42) | 93 | History people and events (re-sourced Dec 2026) | **Policy page** |

How the columns were counted:

- **Guide lines** are all Markdown lines under `docs/domains/<domain>/`.
- **Pipeline code** is the Python under any `pipelines/` path that names the domain. Most of it is
  fixture-first scaffolding: it validates a captured package but has never written a released file.
- **Live site** lists the public site's own modules (`app/*.ts`, `app/api/*`) that serve the domain. Those
  read provider APIs directly, not through `connectors/` or `data/`.

Only settlements-infrastructure has non-README files in `data/processed/`. Every other domain's
`release/manifests/` entries are placeholders.

## Deliver: the first release for each

Each first release follows the rules that worked for county history and places:

- Use public sources that need no account.
- Pin every input by sha256.
- Make the build deterministic and keep `verify` to the standard library.
- Write a dataset card that names the release's limits.
- Show the result on a public page with downloads and checksums.

### Hydrology: Kansas HUC12 watersheds, with gauges

**Status on 2026-12-17:** the owner approved the verdicts and this release. It is built and promoted
(2026-12-17), [Kansas watersheds v1](domains/hydrology/kansas-watersheds.md): 2,057 watersheds and 367 gauges.

- **What:** every HUC12 watershed that touches Kansas, from the USGS Watershed Boundary
  Dataset. Each watershed carries its name, area, downstream HUC12 and parent HUC8.
- **Gauges:** a table of the USGS stream gauges and the watershed each one sits in.
- **Why first:** there is already a 562-line fixture pipeline for this
  (`pipelines/domains/hydrology/ingest_wbd_huc/produce_wbd_huc12_candidate.py`). The live site already
  draws streamflow, so the release gives every gauge a stable "which watershed" answer.
- **Sources:** USGS WBD and USGS NWIS site inventory, both public domain.
- **Shows up as:** a "Watersheds and stream gauges" section on each county page, with downloads.

### Hazards: county storm history, 1950 to the latest complete year

- **What:** tornado, hail, wind and flood events per Kansas county from the NOAA Storm Events Database,
  plus FEMA disaster declarations per county.
- **Why:** the live site shows single storm reports and tornado records. It cannot answer "how many
  tornadoes has this county had since 1950?" A county table can, and it fits the county pages next to
  history and towns.
- **Sources:** NOAA NCEI Storm Events bulk CSV files and OpenFEMA, both public domain. The release must
  state that reporting practice changed over time (for example, F-scale to EF-scale in 2007), so early
  decades undercount.

### Agriculture: county crop history from NASS

- **What:** planted and harvested acres and yield for wheat, corn, sorghum and soybeans, per county per year,
  from USDA NASS county estimates.
- **Note:** NASS Quick Stats needs a free API key, so the capture step must use the bulk download files,
  or the owner must agree to a key. The live crop-history feature can then read the release instead of
  calling NASS on every request.

### Geology (later): county earthquake catalog

- **What:** USGS ComCat earthquakes in and near Kansas, with magnitude and county.
- **Why later:** the live site already serves single earthquake records. Kansas Geological Survey layers
  would add the most value, but their terms of reuse need checking before anything is copied.

## Narrow: keep live, write the header, plan no release

These domains already deliver through live provider feeds:

- **Atmosphere:** radar, satellite, lightning, smoke and rainfall.
- **Soil:** soil moisture.
- **Habitat, flora and fauna:** land cover and public occurrence records.
- **Roads, rail and trade:** bridges, historical road maps and aviation.

A frozen release adds little where the value is in being current, so the recommendation for these
domains is:

1. **Header.** Add a short "what ships today" header to the top of each guide's README. It should link to
   the live features above and say plainly that nothing is released. This is a small edit to one file per
   domain, not a restructure.
2. **Species locations.** For habitat, flora and fauna, never publish exact locations of sensitive
   species. This matches the generalization rules the guides already state.
3. **Rail release.** Roads-rail-trade has one release worth planning later: historical railroad lines
   by decade. No public-domain, statewide, dated source has been confirmed yet.

## Policy page: archaeology and people-DNA-land

The plan already says these two domains should stay out of public layers. KSHS's site-file access rules and
the CARE principles for Indigenous data govern archaeology. Genealogy and DNA data concern living people.

- **Recommendation:** replace each public guide's README with a one-page access and ethics policy. Move
  the rest of the guide (22,798 and 18,672 lines) to `docs/archive/`, with a pointer back.
- **Owner decision:** this is a large move of existing documentation, so it waits for the owner.
- **People and events:** the public history layer stays where it is. It is already re-sourced
  (archives first, Ranker and fiction hidden).

## Decisions for the owner

1. ~~Approve the verdict table?~~ Approved on 2026-12-17.
2. ~~Start with hydrology?~~ Approved on 2026-12-17; hazards and agriculture follow.
3. **Narrow headers:** may each "narrow" domain's README get a short "what ships today" header?
4. **Policy pages:** archive the archaeology and people-DNA-land guides behind one-page policies, or leave
   them as they are?
5. **NASS API key:** use a free key for agriculture, or bulk files only?

## How this was checked

The counts above came from:

- `find docs/domains/<domain> -name '*.md' | xargs cat | wc -l`
- `find pipelines -path '*<domain>*' -name '*.py' | xargs wc -l`
- a file listing of `app/` and `app/api/` on the public site source

The pipeline line counts include fixture-only scaffolding, so they overstate what runs today.
