<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/hydrology/kansas-groundwater-levels
title: Kansas groundwater levels v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/hydrology/kansas-groundwater-levels.md
owning_root: docs/
responsibility: what the Kansas groundwater levels release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/hydrology/kansas-watersheds.md
  - docs/phase-4-domain-review.md
  - pipelines/domains/hydrology/kansas_groundwater_levels.py
  - release/manifests/hydrology/kansas-groundwater-levels-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas groundwater levels v1

The water under Kansas, measured. This hydrology release gives the **winter depth to water** at every Kansas well
that USGS holds records for, from 1900 to 2026. Most of these wells are measured once each winter, before
irrigation pumping starts. From the early 1960s to 2015, about 1,000 to 2,700 wells were measured each winter.
That is long enough to see the High Plains aquifer fall under southwest Kansas.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/hydrology/kansas-groundwater-levels/v1/) with a [release record](../../../release/manifests/hydrology/kansas-groundwater-levels-v1.published.json). The project owner approved the release on 2026-12-18. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/hydrology/kansas-groundwater-levels/v1/`:

| File | What it holds | Size |
|---|---|---|
| `winter_levels.csv` | 116,898 rows, one per well and winter: depth to water in feet below land surface (the median of that winter's static readings), and the number of readings | 3.9 MB |
| `wells.csv` | 9,577 wells: name (township, range and section), county, location, land-surface altitude, national aquifer code, well depth, first and last winter, number of winters, the mean winter depth over 1961–1970 where at least 3 of those winters were measured, and the change from that to the last winter measured | 1.0 MB |
| `validation_report.json` | Counts, wells per winter, coverage and notes | 3 KB |
| `sha256sums.txt` | SHA-256 of the three files above | |

Counts as built on 2026-12-18:

| | Count |
|---|---|
| Depth-to-water readings captured | 514,607 |
| Approved, static, winter readings used | 187,352 |
| Wells | 9,577 |
| Counties with a well | 99 |
| Winters with at least 1,000 wells measured | 1961–2015 |
| Wells with a 1961–1970 reference level | 2,705 |

What the numbers show, for example: a well in Stanton County (29S 39W 21DBD 01) stood at 85 feet in the 1960s and
292 feet in winter 2015, a fall of 207 feet. Wells in Stevens, Haskell and Grant counties fell 170 to 195 feet over
the same years.

## Where it came from

| Source | Publisher | Used for |
|---|---|---|
| [Water Data API, field measurements](https://api.waterdata.usgs.gov/ogcapi/v0/collections/field-measurements), parameter 72019 (depth to water below land surface), one request per county | USGS | Every depth reading |
| [Water Data API, monitoring locations](https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations), Kansas wells (site type GW) | USGS | Well names, counties, locations, altitude, aquifer, depth |
| [County history v1](../settlements-infrastructure/kansas-county-history.md) | this project | County names |

USGS stores readings that it made and readings made by Kansas agencies (the Division of Water Resources and others)
under its cooperative program. Each reading keeps its measuring agency in the raw capture.

The API pages through results in no fixed order, so `capture` writes each answer as a CSV sorted on every column and
pins that file's SHA-256. The 106 pins (one locations file and one file per county) are in
`data/raw/hydrology/kansas-groundwater-levels/capture-manifest.json`. USGS retired its older groundwater-level
service in 2025, which is why this release uses the new API.

## How to rebuild and check it

```bash
python pipelines/domains/hydrology/kansas_groundwater_levels.py capture /tmp/kfm-raw-groundwater   # about 51 MB
python pipelines/domains/hydrology/kansas_groundwater_levels.py build /tmp/kfm-raw-groundwater
python pipelines/domains/hydrology/kansas_groundwater_levels.py verify
```

The capture waits between requests because the API rate-limits callers without a key. The pins hold until USGS
adds or revises a reading. When a pin no longer matches, run `capture --repin`, review the change, and publish it as
`v2`.

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/hydrology/test_kansas_groundwater_levels.py`. It checks that the files match
`sha256sums.txt`, that the winter rows are sorted and unique, that each well's first, last and count of winters
agree with its rows, that county names match county history, and that every reference level and change can be
recomputed from the published depths. Two builds from the same inputs gave identical checksums.

## What it cannot tell you

- **It stops in 2016.** After winter 2016 almost no Kansas wells reach USGS. The state's annual network is
  published by the Kansas Geological Survey instead, and is not in v1. Use winters up to 2015 for comparisons.
- **A winter is December to March.** Winter 1965 is December 1964 to March 1965. Readings from April to November,
  which pumping can lower, are left out.
- **Only clean readings.** Only approved readings marked static are used. Readings taken while pumping, in a dry
  well or with something in the well are left out, so a well that went dry may simply stop.
- **Wells come and go.** A well's record can start late, stop early, or have gaps. Nothing is filled in. The 1960s
  reference exists only for wells measured in at least 3 winters of 1961–1970.
- **Not every well taps the same water.** Most western wells reach the High Plains (Ogallala) aquifer. Many eastern
  wells are shallow alluvial wells beside rivers. Read the `national_aquifer` and `well_depth_ft` columns, which are
  often blank.
- **County is the one USGS lists.** It is not recomputed from the boundaries.
- **Depth, not storage.** A fall in feet is not a volume of water lost, and says nothing about how much water is
  left above the base of the aquifer.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/hydrology/kansas-groundwater-levels-v1.json`. Every source is a U.S. Government work in the public domain, so no license limits reuse; cite USGS.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/hydrology/kansas-groundwater-levels/v1/` and recorded
in `release/manifests/hydrology/kansas-groundwater-levels-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as
[county history v1](../settlements-infrastructure/kansas-county-history.md#rollback): file a `RollbackCard`, stop
serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
