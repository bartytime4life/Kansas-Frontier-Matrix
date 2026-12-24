<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/hazards/kansas-county-storms
title: Kansas county storm history v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/hazards/kansas-county-storms.md
owning_root: docs/
responsibility: what the Kansas county storm history release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below; promotion recorded by the project owner
related:
  - docs/phase-4-domain-review.md
  - docs/project-reality-and-delivery-plan.md
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/hazards/kansas_county_storms.py
  - release/manifests/hazards/kansas-county-storms-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county storm history v1

The first hazards release, and Phase 4's second delivery after
[Kansas watersheds](../hydrology/kansas-watersheds.md) (see the
[Phase 4 domain review](../../phase-4-domain-review.md)). It answers two questions for every Kansas
county: **what severe weather has NOAA recorded here since 1950**, and **when was the county part of a
federal disaster or emergency declaration**.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/hazards/kansas-county-storms/v1/) with a [release record](../../../release/manifests/hazards/kansas-county-storms-v1.published.json). The project owner approved the release on 2026-12-18. The county pages on the
public site show each county's storm history from a checksummed copy of these files (see
[Promotion](#promotion)).

## What is in it

Files in `data/processed/hazards/kansas-county-storms/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_storm_summary.csv` | One row per current county: event counts by group, deaths, injuries, reported damage, the strongest rated tornado, the year with the most storm deaths, and FEMA declaration counts with the latest one | 20 KB |
| `county_storm_by_decade.csv` | Events, deaths, injuries and reported property damage per county, decade and event group | 164 KB |
| `county_notable_events.csv` | Up to five events per county with the most deaths, then injuries, then reported damage, each linked to its NCEI event page | 68 KB |
| `fema_declarations.csv` | Every Kansas row of the OpenFEMA declarations summary: one row per declaration and county, tribal area, or statewide designation | 248 KB |
| `validation_report.json` | Counts, coverage note, the records that could not be placed in a county, and known limits | 2 KB |
| `sha256sums.txt` | SHA-256 of the five files above | |

Counts as built on 2026-12-18:

| | Count |
|---|---|
| Kansas Storm Events records, 1950–2025 | 92,411 |
| Placed in a current county | 92,345 |
| Of those, from forecast-zone records | 16,045 |
| Not placed (no county code in the source) | 66 |
| Hail / thunderstorm wind / tornado records | 39,650 / 25,455 / 4,922 |
| Deaths, direct and indirect | 375 and 98 |
| Counties with an F5 or EF5 tornado on record | 12 |
| FEMA declarations including Kansas (major disaster / emergency / fire management) | 98 (75 / 9 / 14) |
| FEMA declaration rows | 1,982 |

## Where it came from

| Source | Publisher | Used for |
|---|---|---|
| [Storm Events Database details files](https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/), one per year 1950–2025 | NOAA National Centers for Environmental Information | Every event record, its county or zone, casualties, damage and magnitude |
| [OpenFEMA Disaster Declarations Summaries v2](https://www.fema.gov/openfema-data-page/disaster-declarations-summaries-v2), Kansas rows | FEMA | Declarations by county |
| [County history v1](../settlements-infrastructure/kansas-county-history.md) | This project | The 105 current counties and their FIPS codes |

The 78 source URLs and their SHA-256 digests are in
`data/raw/hazards/kansas-county-storms/capture-manifest.json`. For each year the build used the newest NCEI
file vintage on 2026-12-18. The year 2026 is left out because it is not complete.

How the pieces were joined:

- **County records** (`CZ_TYPE` C) are placed by county FIPS. A record whose name does not match the
  FIPS county is left out. One such record names Camden, a Missouri county, under Crawford's code.
- **Forecast-zone records** (`CZ_TYPE` Z: winter, heat, drought, high wind and others from 1996) are
  placed by zone name. Every Kansas public forecast zone is one county and carries its name, and all 107
  zone names in the files match a county.
- **Event groups** map the 27 Storm Events types seen in Kansas into ten groups (tornado, hail,
  thunderstorm wind, flood, winter, heat, drought, high wind, wildfire, other). The full map is `GROUPS`
  in the pipeline, and the build stops on a type it does not know.
- **Damage** strings such as `10.00K` and `.5K` are turned into whole dollars. A blank, or a bare unit
  letter, means not reported, and adds nothing. NOAA's own connector parser in
  `connectors/noaa/src/noaa/storm_events.py` rejects the leading-dot form, which occurs in about 750
  Kansas rows from the 1990s, so this pipeline has its own parser.
- **FEMA declarations** are placed by `fipsCountyCode`. Statewide and tribal designations (15 rows)
  keep an empty `fips` and are not counted for any county.

## How to rebuild and check it

```bash
python pipelines/domains/hazards/kansas_county_storms.py capture /tmp/kfm-raw-hazards   # about 340 MB
python pipelines/domains/hazards/kansas_county_storms.py build /tmp/kfm-raw-hazards
python pipelines/domains/hazards/kansas_county_storms.py verify
```

The build needs only the standard library. A later capture will not match the pins: NCEI replaces its
files with newer vintages under new names, and OpenFEMA stamps every response with its run time. A rebuild
therefore needs a reviewed re-pin, and becomes `v2`.

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/hazards/test_kansas_county_storms.py`. It checks:

- the files match `sha256sums.txt`;
- the summary has exactly the 105 current counties, in FIPS order;
- each county's group counts add up to its total and match the decade table;
- no decade before the 1990s holds a group that NOAA did not record then;
- the event total matches the report, and placed plus not-placed records equal the Kansas rows;
- every notable event links to its own NCEI page and falls in 1950–2025;
- every FEMA declaration id is well formed, and each county's declaration count matches the FEMA file.

Two clean builds from the same inputs gave identical checksums on 2026-12-18. The build receipt is
`data/processed/hazards/kansas-county-storms/build-receipt.json`. Like the watersheds receipt, it sits next
to the data because `data/receipts/hazards/` is a baselined scaffold.

The data itself does go in `data/processed/hazards/`, which held only a README before. That took the folder
off the topology ratchet's scaffold-only list (KFM-TOPO-009), so the baseline in
`tools/validators/directory_governance/repository_topology_baseline.json` shrank by that one entry. The
project owner approved the shrink on 2026-12-18.

## What it cannot tell you

- **Counts across eras are not comparable.** NOAA recorded only tornadoes in 1950–1954, then tornadoes,
  thunderstorm wind and hail until 1995, and all event types from 1996. A county with no winter events
  before 1996 is a gap in the record, not a quiet climate.
- **More reports are not more storms.** Hail and wind reports rose with population, spotter networks and
  radar. A rise over time mostly reflects reporting.
- **A record is one county segment.** A tornado that crosses three counties counts once in each.
- **Damage is nominal and partial.** Dollars are as reported, not adjusted for inflation. Many records
  have no damage estimate, and estimates are forecaster judgments, not insurance or settlement figures.
- **Zone records are placed by name.** This holds for Kansas today. If a future zone change splits a
  county, the name match will stop and the build will need a zone-to-county table.
- **A FEMA declaration is administrative.** It says the county was designated for programs, not how
  badly it was hit. Declarations include non-weather events, such as the COVID-19 pandemic and the 2005
  hurricane evacuee emergency.
- **No forecasts or warnings.** This is history only. For current alerts, use the National Weather Service.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/hazards/kansas-county-storms-v1.json`. Every source is a U.S. Government work in
the public domain, so no license limits reuse. OpenFEMA's terms ask users not to imply FEMA endorsement.

The manifest now has rights `APPROVED` and points to that decision. Like
[county history v1](../settlements-infrastructure/kansas-county-history.md#promotion), it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/hazards/kansas-county-storms/v1/` and recorded
in `release/manifests/hazards/kansas-county-storms-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

If this dataset has to be pulled from the public site, follow the same four steps as
[county history v1](../settlements-infrastructure/kansas-county-history.md#rollback):

1. File a `RollbackCard`.
2. Stop serving `v1`.
3. Keep the `v1` files as the record.
4. Fix the problem in `v2`.
