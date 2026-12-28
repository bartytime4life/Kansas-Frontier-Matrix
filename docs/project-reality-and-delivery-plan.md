<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/project-reality-and-delivery-plan
title: Kansas Frontier Matrix — What Works, What Is Promised, and the Plan to Close the Gap
type: plan
version: v1.0
status: draft for owner review
owners: ["project-owner"]
created: 2026-12-17
updated: 2026-12-22
policy_label: public
current_path: docs/project-reality-and-delivery-plan.md
owning_root: docs/
responsibility: single plain-language account of delivered capability, documented promises, and the prioritized plan to deliver, narrow or retire each promise
truth_posture: every finding names the file, command or URL it rests on; inspected main@df8fa5c4 and public site source 6dd05096 on 2026-12-17
related:
  - README.md
  - docs/wiki/Project-Status.md
  - docs/registers/VERIFICATION_BACKLOG.md
[/KFM_META_BLOCK_V2] -->

# What works, what is promised, and the plan to close the gap

**As of December 17, 2026.** Inspected `main` at `df8fa5c4` and the public site source at
`6dd05096` (the commit that [`/api/build`](https://kansasfrontiermatrix.com/api/build)
reported live on the same day).

## The short version

1. **The public Explorer is the real product, and it is good.** It ships 105 county pages,
   22 Kansas records, about 56 API routes, live provider feeds (radar, drought, rivers,
   storms, bridges, trails, aquifers) and careful source and limit labels on every view.
2. **The governed data pipeline the documentation centres on has not released one record.**
   `data/published/` holds 101 files and 99 of them are READMEs. Every release manifest,
   promotion decision, rollback card and the one "DSSE signature" in `release/` is a
   placeholder whose body says *"Placeholder created from the current docs/domains markdown
   inventory."* The live site's own About page says *"No KFM domain records are currently
   released in this Site."*
3. **So the headline promise cannot be kept today.** The README says `EvidenceRef` resolves
   through an `EvidenceBundle` and answers come back as ANSWER / ABSTAIN / DENY / ERROR.
   On the live site the governed endpoints return `ERROR RELEASE_STORE_UNAVAILABLE` and
   `ERROR STORAGE_UNAVAILABLE`, and the chat contract only accepts ABSTAIN, DENY or ERROR.
   The only ANSWER the code can produce is for a demonstration fixture.
4. **Documentation outgrew the software by about five to one.** The monorepo holds about
   1.93 million lines of Markdown against about 373,000 lines of non-test code. 1,519 of
   3,805 tracked directories contain nothing but a README. 78 of 108 connector folders have
   no code.
5. **The fix is not more doctrine. It is one real release.** The plan below delivers a
   single end-to-end governed release (Kansas county history, 1855 to today), uses it to
   turn the first real ANSWER on, then narrows or retires the promises that have no path
   to delivery. It also gives the "Frontier" in the name real content: today a county page
   has no history at all.

## What KFM delivers today

These are verified working, with the evidence used.

| Capability | Where it lives | Evidence |
|---|---|---|
| County pages for all 105 counties, with Census estimates, margins of error and KDOT bridge summaries | `app/counties/`, `app/county-facts.generated.json` on the live branch | [Sedgwick County page](https://kansasfrontiermatrix.com/counties/sedgwick) loaded and read on 2026-12-17 |
| Kansas records (22 extremes, each tied to one dataset) | `app/records/`, `app/kansas-records.generated.json` | [Project Status, Nov 23 readback](wiki/Project-Status.md) |
| Counted map layers: bridges, National Register places, trail sites, walk-in hunting | live branch map code | Project Status, Nov 23 readback |
| Live feeds with a per-feed cache (13 feeds) | `app/live-context.ts` and `app/api/*` | Project Status, Nov 23 readback |
| Drought Monitor history back to January 2000 (1,403 weeks) | `app/api/drought-series` | README numbers table |
| Event Observatory (radar, storm cells, rivers on one clock) | `/observatory` | README screenshots |
| Groundwater and subsurface datasets shipped with the app | `public/data/groundwater/*.geojson`, 260 files in `public/data/subsurface/` | `git ls-files` on the live branch |
| Honest limit labels: every external layer says it is provider context and not a KFM EvidenceBundle | `app/live-context.ts`, `app/fauna-context.ts` and others | 20 files on the live branch carry this wording |
| Owner-only staging and activation routes for governed water and weather packages | `app/api/governed/*-admin/` | Code present; no active package on the live site |
| Private local-data tooling (Dev Studio, capture CLI, about 46,000 lines) | `tools/local_data/` on `main` | Code present; private use only |
| Strong CI hygiene: 515 workflows, every action pinned, permissions declared | `.github/workflows/` | Earlier review |

**Shape of the codebase.** The live site is about 107,000 lines of application code and
685 test files. One file, `app/page.tsx`, is 13,749 lines, which is a maintenance risk
on its own. On `main`, `tools/validators/` alone is about 196,000 lines, much of it
validating schemas, fixtures and documentation rather than released data.

## The promise ledger

Each row is a promise the documentation makes, what the code and data actually show,
and what to do about it. **Deliver** means build it. **Narrow** means keep the idea but
cut the claim to what will really ship. **Retire** means move it to an archive folder and
stop describing it as part of KFM.

| # | Promise in the docs | Reality on 2026-12-17 | Verdict | Plan | Priority |
|---|---|---|---|---|---|
| 1 | A governed lifecycle takes data from RAW to PUBLISHED with review gates ([README](../README.md#how-kfm-protects-meaning), [lifecycle law](doctrine/lifecycle-law.md)) | `data/raw` 58 files, all READMEs. `data/published` 101 files, 99 READMEs. No released dataset exists | Not delivered | **Deliver** one thin slice end to end (Phase 1) | P0 |
| 2 | Release manifests, promotion decisions, rollback cards and signed run receipts | 26 such files in `release/`; every one is a `status: PROPOSED` placeholder. `release/signatures/.../run-receipt.dsse.json` is a placeholder, not a signature | Placeholder that looks real | **Deliver** for the Phase 1 slice; delete or rename the rest so nothing named `.dsse.json` is fake | P0 |
| 3 | Answers resolve through `EvidenceRef` → `EvidenceBundle` and return ANSWER / ABSTAIN / DENY / ERROR | Live [`/api/governed/v1/bootstrap`](https://kansasfrontiermatrix.com/api/governed/v1/bootstrap) returns `ERROR RELEASE_STORE_UNAVAILABLE`. Focus Mode reaches ANSWER only for a "site-local fixture" (`app/focus-mode.ts:55`) | Not delivered | **Deliver** the first real ANSWER from the Phase 1 release | P0 |
| 4 | Ask KFM gives evidence-bound answers | `app/assistant/response-contract.ts:73` rejects any outcome but ABSTAIN, DENY or ERROR. Chat is labelled "unverified discussion". It depends on a project-managed inference service and a site-wide limit of 30 jobs an hour | Partial, honestly labelled | **Narrow** the docs to "discussion with sources attached"; **Deliver** ANSWER only after Phase 1; decide on a per-visitor limit | P1 |
| 5 | Knowledge search | Live [`/api/governed/v1/knowledge?term=flint`](https://kansasfrontiermatrix.com/api/governed/v1/knowledge?term=flint) returns `ERROR STORAGE_UNAVAILABLE`, as it did on Nov 23 | Not delivered | **Deliver** with the Phase 1 store, or hide every entry point until then | P1 |
| 6 | 108 source connectors across 13 domains ([connectors/](../connectors/README.md)) | 78 connector folders have no code. Of the 30 with code, most have 1 to 4 files. The live site fetches providers through its own server code, not through `connectors/` | Mostly scaffold | **Narrow**: keep folders only for sources the site or a pipeline actually reads; move the rest to a "candidate sources" list | P1 |
| 7 | Thirteen domain guides (about 208,000 lines under `docs/domains/`) describing releases, layers and APIs per domain | Every domain's release index points at placeholder manifests. Several domains (archaeology 22,800 lines, people-DNA-land 18,700) have no public layer and should not get exact-location layers | Over-documented | **Narrow** each guide to a one-page "what ships, what is planned, what is out of scope" header; archive the rest | P2 |
| 8 | Focus Mode plans for every county (`docs/focus-mode/`, 232 files, some over 2,000 lines) | The live Focus Mode is a generic panel. County plans are not read by any code | Not delivered | **Retire** the per-county plans into one template; make county pages the place county content goes | P2 |
| 9 | Standards stack: STAC, DCAT, PROV-O, PMTiles, GeoParquet, OpenLineage, SLSA, DSSE, Sigstore, CIDOC-CRM | Docs mention these in 35 to 1,030 files each. PROV-O and CIDOC have no code anywhere. SLSA, DSSE, cosign and Sigstore have 1 to 5 files on `main`, including a SLSA provenance v1 receipt builder (`tools/attest/build_runreceipt.py`) checked in `pmtiles-attestation.yml`; none are used on the live site. `crop_progress_county/2026Q2.pmtiles/` is a folder containing a README | Mostly aspirational | **Narrow** to the three that pay off now: a STAC or DCAT record per release, GeoParquet or GeoJSON downloads, SHA-256 checksums. Keep the existing SLSA receipt tooling for the Phase 1 release; mark PROV-O and CIDOC "considered, not adopted" | P2 |
| 10 | Monorepo builds and tests from the root | Root `npm test`, `lint` and `build` print `WORKFLOW_HOLD` and exit 1 | Not delivered | **Deliver** a root command that runs the live-site tests and the Python validators, or say plainly in the README that the root is not buildable | P2 |
| 11 | People, events and history are reviewed and source-grounded | `public/history/people-events.csv` has 2,886 rows. Sources: Wikipedia lists 641, Ranker 583, Find a Grave 405, "legends" 300, onthisday 218, Kansas Historical Society 213. 24 rows are fictional characters | Lower authority than the doctrine promises | **Deliver** a re-sourced history layer that leads with KSHS, Kansas Memory and newspapers; demote list sites to "popular sources" | P1 |
| 12 | "Frontier" history across the map (settlement, land, boundaries, trails, newspapers) | Trails (NPS), 1918 roads, historical topo and National Register are live. County pages show no history. No land patents, no historical boundaries, no historical population, no newspaper links | Partial | **Deliver** Phase 1 and Phase 3 | P0 |
| 13 | Data downloads and reuse | County pages and records offer no CSV or GeoJSON download | Not delivered | **Deliver** in Phase 2 | P1 |
| 14 | A "Science Pack" and seven scientific-analysis directions | README already marks it PROPOSED and says no such pack exists | Honestly labelled | **Keep** as a north star; no action until Phase 2 is done | P3 |
| 15 | Verification backlog keeps the human and machine registers in sync | `VERIFICATION_BACKLOG.md` (572 lines, "~43 min" read) says itself that `control_plane/verification_backlog.yaml` has zero entries while the register has open items | Not delivered | **Narrow**: replace with GitHub issues labelled `promise` (see below) | P2 |

## Why the gap grew

Four patterns explain most rows above. Naming them helps stop them recurring.

1. **Scaffold first, content later, and later never came.** Directories, READMEs, schemas
   and validators were created for every domain before any domain shipped data. The
   result is 1,519 README-only directories and validators that mostly check other
   scaffolding.
2. **Placeholders that look like artifacts.** A file called `run-receipt.dsse.json` or
   `2026Q2.pmtiles/` reads as delivered to anyone skimming the tree. A placeholder should
   be named and shaped so it cannot be mistaken for the real thing.
3. **Status words carry the weight that releases should.** `main` contains about 52,800
   uses of PROPOSED, 40,400 of CONFIRMED and 31,700 of NEEDS VERIFICATION in Markdown.
   When nearly every sentence is labelled, readers cannot find the few claims that matter.
4. **Two products share one name.** The live site (branch `a0-hosted-ai-web-20261017`)
   delivers features using provider context. The monorepo describes a governed system the
   site does not yet use. The README spends much of its length explaining which tree is
   which.

## Who KFM can serve in the real world

Research on historical spatial platforms shows what users need and where KFM can stand
out. In a review of 12 historical data platforms, 58% offered downloads and the authors
identified "data file users" and "machine-readable data users" as distinct groups who need
files, flexible handling of time and enough metadata to compare datasets
([Roose et al. 2021](https://mdpi.com/2220-9964/10/7/467)). A 117-person evaluation of
the Atlas Fontium portal found historians wanted ready-made map files and interactive
maps, while geographers wanted WMS/WFS services and GIS downloads
([Atlas Fontium evaluation, 2024](https://ica-abs.copernicus.org/articles/8/24/2024/ica-abs-8-24-2024.pdf)).

| Audience | What they come for | What KFM has | Biggest gap |
|---|---|---|---|
| Kansas residents and teachers | "What happened here?" for their county or town; a map they can show a class | County pages, trails, records, drought and weather replays | County pages have no history; no printable or shareable county map |
| Genealogists and local historians | When a county formed, its boundaries in a given year, who patented land, where the newspapers are | Nothing county-historical yet | Historical boundaries, land patent links, newspaper links |
| Researchers and students | Clean, cited, downloadable data with time and uncertainty | Careful source and limit labels | No downloads; no released dataset; no persistent identifiers |
| Planners and journalists | Current conditions with context: drought, water, bridges, storms | Strong live feeds and counted layers | Feeds are context only; no archive export of what was shown |

## Outside sources KFM should reuse, not rebuild

Each of these is an established, citable source that fills a gap in the ledger. Rights
must be checked through KFM's own admission process before anything is released.

| Source | What it gives KFM | Terms to check |
|---|---|---|
| [Newberry Library, Atlas of Historical County Boundaries — Kansas](https://publications.newberry.org/ahcb/documents/KS_Metadata1.htm) | Every Kansas county boundary change from 1804 to 2000 as 341 dated polygons, plus chronologies | Free for any lawful use, commercial or not ([library notice](https://publications.newberry.org/ahcb/downloads/states.html)); credit the library |
| [IPUMS NHGIS time series tables](https://www.nhgis.org/time-series-tables) | County population and other census statistics across decades, with an API | IPUMS terms and citation; redistribution limits may mean shipping derived totals with a link rather than raw extracts. The underlying census counts are public |
| [BLM General Land Office records](https://www.glorecords.blm.gov/) | Land patents, surveys and tract books; modernized with map search in July 2026 ([BLM](https://www.blm.gov/blog/2026-07-07/blm-launches-modernized-general-land-office-records-system)) | No bulk download or API is announced; link out per township rather than copy |
| [Kansas Digital Newspaper Program](https://www.kansashistory.gov/p/kansas-digital-newspaper-program/16126) and [Chronicling America via the loc.gov API](https://www.loc.gov/apis/additional-apis/chronicling-america-api/) | About 12 million Kansas pages (1854 to 1923) and 42 titles on Chronicling America; the old Chronicling America API was retired in 2025 | Link to titles by place and date; do not mirror page images |
| [Kansas Memory](https://www.kansasmemory.gov/) | Kansas Historical Society digitized items, photos and documents | Per-item rights |
| [World Historical Gazetteer, Linked Places format](https://blog.whgazetteer.org/2018/09/11/lp-format/) | A JSON-LD format for places whose names, types and geometry change over time | Open format; good fit for historical towns and forts |
| [KSHS archeological site GIS](https://www.kansashistory.gov/p/archeological-site-and-survey-location-gis-coverage/15739) | Not a data source for KFM. It shows the rule: over 16,000 site locations are exempt from the Kansas Open Records Act and restricted to qualified users | Confirms KFM should never publish exact archaeological locations |
| [FAIR principles](https://www.nature.com/articles/sdata201618) and [CARE principles](https://en.wikipedia.org/wiki/CARE_Principles_for_Indigenous_Data_Governance) | A short, widely recognised yardstick for release quality (FAIR) and for Indigenous data (CARE) | Use in place of long custom doctrine where they say the same thing |

## The delivery plan

Each phase ends with something a visitor can see. Nothing in a later phase starts until
the earlier phase's acceptance check passes.

```mermaid
flowchart LR
    P0["Phase 0 · 2 weeks<br/>Honesty pass<br/>placeholders renamed,<br/>dead entry points hidden"]
    P1["Phase 1 · 4–6 weeks<br/>First governed release<br/>Kansas county history"]
    P2["Phase 2 · 4 weeks<br/>Downloads and<br/>first real ANSWER"]
    P3["Phase 3 · 6–8 weeks<br/>Frontier layers<br/>land, newspapers, places"]
    P4["Phase 4 · ongoing<br/>Retire or deliver<br/>one domain at a time"]
    P0 --> P1 --> P2 --> P3 --> P4
    G1{{"Gate: knowledge store<br/>answers on the live site"}}
    G2{{"Gate: a stranger downloads<br/>and cites a county file"}}
    P1 --> G1 --> P2
    P2 --> G2 --> P3
```

### Phase 0 — Honesty pass (about 2 weeks)

Make every artifact say what it is. No new features.

- [ ] Rename every file that carries the placeholder sentence so its name ends in
      `.placeholder.json` or `.placeholder.yaml`, and delete the fake
      `run-receipt.dsse.json`. 79 files carry it today, in `release/`,
      `data/registry/sources/`, `policy/`, `schemas/contracts/v1/`, `connectors/`,
      `fixtures/` and `.github/workflows/`; update references in the same change.
- [ ] Rename `data/published/layers/agriculture/crop_progress_county/2026Q2.pmtiles/` so no
      folder is named like a data file.
- [ ] Hide the knowledge-search entry points on the live site until Phase 1 provides a
      store (Project Status already lists this as an option).
- [ ] Add a short "What ships today" box to the top of the README that links here, ahead of
      the governance material.
- [x] Open one GitHub issue per ledger row, labelled `promise`, so progress is tracked in one
      place rather than in a 572-line register ([#6507](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/6507) to [#6521](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/6521)).

**Done when** a search for the placeholder sentence finds only files whose names say
placeholder, and every ledger row has an issue.

**Blocker found on 2026-12-17.** The repository topology ratchet
(`tools/validators/directory_governance/repository_topology_baseline.json`) fingerprints
the placeholder paths. Renaming or deleting any of them, even the fake
`run-receipt.dsse.json`, changes a baselined fingerprint, and pull-request CI rejects any
baseline mutation as a waiver change. The renames therefore need one owner-approved
baseline refresh (likely an ADR) before they can land. Until then, the tracking issues
and the README notice carry Phase 0, and the Phase 1 release replaces the agriculture
and hazards placeholders with real files.

**Correction on 2026-12-22.** The blocker above was stated too broadly. The ratchet rejects
renaming in place, but accepts a change that only removes waivers.
The owner accepted [ADR-0051](adr/ADR-0051-retire-inventory-generated-release-placeholders.md)
the same day, and the 25 placeholders in `release/` were removed. The
[removal list](../release/signatures/agriculture/removed-placeholders.md) names each one.
The other 54 placeholders are still open.

### Phase 1 — First governed release: Kansas county history (4 to 6 weeks)

One dataset, all the way through the lifecycle the docs describe. It was chosen because it
is small, public, high-value to every audience above, and gives county pages the history
they lack.

**Contents.**
- Dated county boundaries 1855 to 2000 from the Newberry atlas, plus the current TIGER/Line
  county boundaries for after 2000.
- Decennial county population 1860 to 2020 from published census counts, cross-checked
  against NHGIS.
- Founding date and parent county for each county, from the Newberry chronology.

**Steps.**
1. Capture the sources into `data/raw/` with checksums and retrieval dates.
2. Transform in `pipelines/` into one GeoParquet or GeoJSON file per decade and one CSV of
   population; record the transform in a run receipt.
3. Write a real release manifest, a real rollback card and a checksum list in `release/`.
   Sign it only if signing is set up; otherwise say "unsigned" in the manifest.
4. Load it into the knowledge release store the live site already expects
   (`knowledge_releases`, `knowledge_active`) so `/api/governed/v1/knowledge` stops
   returning `STORAGE_UNAVAILABLE`. The `bootstrap`, `layers` and `evidence` views read the
   separate water store (`water_active`, `water_packages`); exposing county history there
   needs a routing and contract change.
5. Add a "History" section to every county page: founding year, parent county, a small
   boundary-through-time map and a population chart from 1860.

**Done when** `/api/governed/v1/knowledge?term=sedgwick` returns a record with a release ID on the live site, a county
page shows its 1870 boundary and population, and the manifest's checksums match the served
files.

**Progress on 2026-12-17.** Steps 1 to 3 are done as a held release candidate. See the
[dataset card](domains/settlements-infrastructure/kansas-county-history.md).
- The three sources are pinned by sha256 in
  `data/raw/settlements-infrastructure/kansas-county-history/capture-manifest.json`. They are
  the Newberry atlas plus two Kansas Statistical Abstract tables from KU, which hold the census
  counts. NHGIS needs an account, so it was not used for the cross-check. Instead, every
  decade's county sum is checked against the source's state total, and two counties were
  checked by hand against the 1900 Census Bulletin 24.
- `pipelines/domains/settlements-infrastructure/kansas_county_history.py` builds 326 dated
  boundary versions and 105 counties × 17 censuses. The build is deterministic.
- There is a run receipt, a checksum list and a release manifest
  (`release/manifests/settlements-infrastructure/kansas-county-history-v1.json`, state
  `HELD`) that passes `validate_release_manifest.py`. The manifest is unsigned.
- No rollback card is filed yet, because the schema requires a real trigger; the dataset card
  holds the rollback steps instead. TIGER/Line boundaries after 2000 are left out: the atlas
  runs to 2000-12-31, and no Kansas county line has changed since.
- The owner approved promotion and the CC BY-NC-SA 2.5 terms on 2026-12-17
  (`release/promotion_decisions/settlements-infrastructure/kansas-county-history-v1.json`).
  Step 5, the county page History section, is in a draft PR to the live-site branch.
- Step 4 is still open. Loading the knowledge store needs the hosted database, which is not
  provisioned.

**Progress on 2026-12-22.** The release itself is done. The owner accepted
[ADR-0052](adr/ADR-0052-verified-byte-release-into-data-published.md), which adds a published
manifest profile and a release tool that checks every byte. County history v1 is released in
`data/published/settlements-infrastructure/kansas-county-history/v1/` with a checksum list.
Its published manifest,
`release/manifests/settlements-infrastructure/kansas-county-history-v1.published.json`, says
`PUBLISHED`/`RELEASED` and keeps the checks no code performs yet (policy, review
authentication, signatures) at `false`. Step 4 is still open.

The other 16 promoted datasets were released the same day with the same tool, so
`data/published/` now holds 17 released datasets, each with a published manifest in
`release/manifests/` and a checksum list.

**Correction on 2026-12-28.** The CC BY-NC-SA 2.5 terms approved on 2026-12-17 were out of date. The library allows any
lawful use of the atlas, commercial or not, and says to ignore the old license inside its files. County history v2 carries
the right terms with the same lines and numbers. The owner approved the change on 2026-12-28.

### Phase 2 — Downloads and the first real ANSWER (about 4 weeks)

- [ ] Add "Download CSV" and "Download GeoJSON" to every county page and to the records
      page, each with a citation line and checksum.
- [ ] Publish a DCAT or STAC record for the Phase 1 release so catalogues can find it.
- [ ] Give each released record a stable URL (for example
      `/data/county-history/v1/20173`) so it can be cited.
- [ ] Let Focus Mode and Ask KFM return ANSWER when the selected feature is in the Phase 1
      release and the question is within its scope (for example "When was Sedgwick County
      formed?"). Extend `app/assistant/response-contract.ts` to accept ANSWER only with a
      matching release digest.
- [ ] Decide the chat limit: per visitor, or keep site-wide.

**Done when** a person with no KFM knowledge can download a county file, cite it, and get
an ANSWER about it that links back to the same release.

### Phase 3 — Frontier layers (6 to 8 weeks)

Each item is a separate small release that reuses the Phase 1 pipeline.

Status on 2026-12-17:

- Item 1 is promoted by the project owner (2026-12-17),
  [Kansas places v1](domains/settlements-infrastructure/kansas-places.md). It covers 747 places
  the census counted from 1900 to 2020, plus 55 historical towns and military posts from USGS
  GNIS. Missions and stage stations still need a source.
- Item 3 is built on the live site's county pages, in the live-site branch.
- Item 4 cannot deep-link yet. BLM's July 2026 GLO redesign removed search URLs, so the map's PLSS
  inspector keeps its copyable township reference and a link to GLO.

1. **Historic places gazetteer.** Towns, forts, missions and stage stations with dated names
   in the Linked Places format. Start from the National Register and KSHS records already on
   the map.
2. **Re-sourced history timeline.** Rebuild `people-events` to lead with KSHS, Kansas Memory
   and newspaper citations. Keep Wikipedia lists as a labelled "popular sources" tier and
   drop Ranker and fictional rows from the default view.
3. **Newspaper finder.** For a selected county and year, link to Kansas titles on
   Chronicling America and the KSHS open-access portal. Links only, no copied pages.
4. **Land records finder.** For a selected PLSS township (the BLM PLSS inspector already
   exists), link to the matching GLO patent search. Links only.

### Phase 4 — One domain at a time, deliver or retire

For each of the 13 domains, the owner picks one: ship one release through the same
pipeline, or move the domain guide to `docs/archive/` with a one-line reason. Suggested
order by user value and data readiness: hydrology and drought (live feeds already exist),
hazards (tornado and storm records already shipped), agriculture, geology and groundwater.
Archaeology and people-DNA-land should stay out of public layers, following the KSHS access
rules and the CARE principles; their guides can shrink to a policy page.

The per-domain review, with evidence and a recommended first release for each delivering domain, is in
[Phase 4 domain review](phase-4-domain-review.md) (2026-12-17, awaiting owner decisions).

## What to retire or park now

These have no code path and no near-term owner. Moving them to `docs/archive/` with a
pointer removes most of the noise without losing history.

| Item | Size | Why |
|---|---|---|
| Per-county Focus Mode plans (`docs/focus-mode/counties/`) | 232 files | No code reads them; county pages replace them |
| Doc-only connector folders | 78 folders | No code; list them as candidate sources instead |
| README and `.gitkeep` stubs under `data/`, `release/`, `catalog/` | about 600 files | Recreate each when its first real artifact lands |
| `docs/Kansas Frontier Matrix - Domains v1.1 + Pass 23_32 Consolidated Atlas.md` | 12,429 lines | Superseded by domain guides; filename has spaces |
| PROV-O and CIDOC-CRM claims | 232 and 35 docs | No code anywhere; mark "considered, not adopted". SLSA stays: it has receipt tooling to evaluate |

Before any large move, confirm with the owner. Links are checked by CI, so each move needs
a redirect stub or link update in the same change.

## How to tell the gap is closing

Track these six numbers monthly. Each can be produced by a one-line command on `main`.

| Measure | 2026-12-17 | Target after Phase 2 |
|---|---|---|
| Released datasets with a real manifest (17 on 2026-12-22) | 0 | 1 |
| Placeholder files not named as placeholders | 79 | 0 |
| Connector folders with no code | 78 | under 20 |
| README-only directories | 1,519 | under 800 |
| Live knowledge endpoint returns a released record | No | Yes |
| County pages with a history section | 0 of 105 | 105 of 105 |

## Decisions for the owner

1. **Approve Phase 0 renames?** They touch about 80 files but change no behaviour.
2. **Is county history the right first release?** Alternatives: hydrology (data already
   flows) or tornado tracks (already shipped as app data).
3. **Archive or delete** the retire list? Archiving keeps history and links; deleting is
   cleaner but needs a link sweep.
4. **Chat limit:** per visitor or site-wide?

## How this audit was done

- Counted tracked files, lines and README-only directories with `git ls-files` on `main`
  at `df8fa5c4` and on the live branch at `6dd05096`.
- Read every file in `release/` and searched the tree for the placeholder sentence.
- Read the governed API, Focus Mode and assistant contract code on the live branch.
- Loaded `/api/build`, `/api/governed/v1/bootstrap`, `/api/governed/v1/knowledge` and a
  county page on the public site on 2026-12-17.
- Profiled `public/history/people-events.csv` by source.
- Read the outside sources linked in the tables above.

Counts are of tracked files at the stated commits and will drift.

## Sources

- Roose, M., Nylén, T., Tolvanen, H. and Vesakoski, O. (2021). [User-Centred Design of Multidisciplinary Spatial Data Platforms for Human-History Research](https://mdpi.com/2220-9964/10/7/467). *ISPRS International Journal of Geo-Information* 10(7):467.
- [User evaluation of the Polish geohistorical platform Atlas Fontium](https://ica-abs.copernicus.org/articles/8/24/2024/ica-abs-8-24-2024.pdf). *Abstracts of the ICA* 8:24, 2024.
- Wilkinson, M. D. et al. (2016). [The FAIR Guiding Principles for scientific data management and stewardship](https://www.nature.com/articles/sdata201618). *Scientific Data* 3:160018.
- [CARE Principles for Indigenous Data Governance](https://en.wikipedia.org/wiki/CARE_Principles_for_Indigenous_Data_Governance), Research Data Alliance, 2019.
- Newberry Library. [Atlas of Historical County Boundaries — Kansas metadata](https://publications.newberry.org/ahcb/documents/KS_Metadata1.htm).
- IPUMS. [NHGIS time series tables](https://www.nhgis.org/time-series-tables).
- Bureau of Land Management. [BLM launches a modernized General Land Office records system](https://www.blm.gov/blog/2026-07-07/blm-launches-modernized-general-land-office-records-system), 2026-07-07.
- Kansas Historical Society. [Kansas Digital Newspaper Program](https://www.kansashistory.gov/p/kansas-digital-newspaper-program/16126).
- Library of Congress. [Chronicling America API](https://www.loc.gov/apis/additional-apis/chronicling-america-api/).
- Kansas Historical Society. [Archeological site and survey location GIS coverage](https://www.kansashistory.gov/p/archeological-site-and-survey-location-gis-coverage/15739).
- World Historical Gazetteer. [Linked Places format](https://blog.whgazetteer.org/2018/09/11/lp-format/).
