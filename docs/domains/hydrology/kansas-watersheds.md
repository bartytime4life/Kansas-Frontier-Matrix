<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/hydrology/kansas-watersheds
title: Kansas watersheds v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-17; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-17
updated: 2026-12-23
policy_label: public
current_path: docs/domains/hydrology/kansas-watersheds.md
owning_root: docs/
responsibility: what the Kansas watersheds release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below; promotion recorded by the project owner
related:
  - docs/phase-4-domain-review.md
  - docs/project-reality-and-delivery-plan.md
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/hydrology/kansas_watersheds.py
  - release/manifests/hydrology/kansas-watersheds-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas watersheds v1

The first hydrology release, and Phase 4's first delivery (see the
[Phase 4 domain review](../../phase-4-domain-review.md)). It answers two questions for any place in
Kansas: **which small watershed is this in**, and **which USGS stream gauges measure the water here, and
for how long have they measured it**.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/hydrology/kansas-watersheds/v1/) with a [release record](../../../release/manifests/hydrology/kansas-watersheds-v1.published.json). The project owner approved the release on 2026-12-17. The county pages on the
public site list each county's watersheds and stream gauges from a checksummed copy of these files (see
[Promotion](#promotion)).

## What is in it

Files in `data/processed/hydrology/kansas-watersheds/v1/`:

| File | What it holds | Size |
|---|---|---|
| `watersheds.csv` | 2,057 HUC12 watersheds that touch Kansas: name, HUC10 and HUC8 parents, area, states, downstream HUC12, an interior label point, the county holding that point, and the number of gauges inside | 242 KB |
| `watersheds.geojson` | The same watersheds as polygons, simplified for display | 7.1 MB |
| `gauges.csv` | 367 Kansas stream gauges that have ever reported daily mean discharge: location, county, HUC12, drainage area, first and last day of record, number of days, and whether they still report | 49 KB |
| `validation_report.json` | Source digests, counts, the four gauges whose NWIS HUC8 differs from the containing watershed, and known limits | 2 KB |
| `sha256sums.txt` | SHA-256 of the four files above | |

Counts as built on 2026-12-17:

| | Count |
|---|---|
| HUC12 watersheds, Missouri region (HU2 10) | 1,039 |
| HUC12 watersheds, Arkansas-White-Red region (HU2 11) | 1,018 |
| Watersheds shared with a neighbouring state | 311 |
| Watersheds whose label point is outside Kansas (no county) | 164 |
| Stream gauges with daily discharge, all time | 367 |
| Gauges still reporting (last value within 30 days) | 184 |
| Earliest daily discharge record | 1895-04-01 |

## Where it came from

| Source | Publisher | Used for | Pinned sha256 |
|---|---|---|---|
| [WBD HU2 10 shapefile](https://prd-tnm.s3.amazonaws.com/StagedProducts/Hydrography/WBD/HU2/Shape/WBD_10_HU2_Shape.zip) | USGS and USDA NRCS | HUC12 watersheds, Missouri region | `986b4902…` |
| [WBD HU2 11 shapefile](https://prd-tnm.s3.amazonaws.com/StagedProducts/Hydrography/WBD/HU2/Shape/WBD_11_HU2_Shape.zip) | USGS and USDA NRCS | HUC12 watersheds, Arkansas-White-Red region | `49047c89…` |
| NWIS site inventory, Kansas stream sites with daily discharge | USGS | Gauge names, points, HUC8, drainage area | `c71a8873…` |
| NWIS series catalog, daily mean discharge | USGS | First and last day of record, day counts | `3f79cd21…` |

The full URLs and digests are in `data/raw/hydrology/kansas-watersheds/capture-manifest.json`.

How the pieces were joined:

- **Watersheds:** every WBD HUC12 whose `states` attribute includes `KS`.
- **Gauge to watershed:** by point-in-polygon against the full-resolution WBD polygons, not the
  simplified ones. For 363 of 367 gauges, the containing HUC12 agrees with the HUC8 that NWIS lists for
  the site. The four that differ sit on or near a HUC8 line, and the report lists them.
- **Counties:** point-in-polygon against the current boundaries in
  [county history v1](../settlements-infrastructure/kansas-county-history.md), so the two releases agree.
  A watershed's county is the county holding one interior label point. That point is found by a
  horizontal scan, so it always lies inside the watershed, unlike a centroid.

## How to rebuild and check it

```bash
python pipelines/domains/hydrology/kansas_watersheds.py verify                       # the committed v1
python pipelines/domains/hydrology/kansas_watersheds.py capture /tmp/kfm-raw-hydro   # next version, about 760 MB
pip install pyshp   # operator dependency, not needed by CI
python pipelines/domains/hydrology/kansas_watersheds.py build /tmp/kfm-raw-hydro /tmp/kfm-watersheds-v2
```

v1 took its gauges from the NWIS site service (`waterservices.usgs.gov/nwis/site`), which USGS shuts down on
**February 22, 2027** ([USGS schedule](https://waterdata.usgs.gov/blog/wdfn-waterservices-degradation)). The v1
files are committed and do not depend on it. Since 2026-12-21 `capture` and `build` read the gauges from the
replacement, the `combined-metadata` collection of the
[USGS Water Data API](https://api.waterdata.usgs.gov/docs/ogcapi/). They prepare the next version in a separate
directory and refuse to overwrite v1.

A build from the new API on 2026-12-21 gave the same 2,057 watersheds and 363 of the 367 gauges, with the same
names, counties, HUC8s and drainage areas and points within 0.000001 degrees. Three differences matter
before publishing a v2:

- Four small gauges (06818494, 06818498, 06889992, 06892510) are listed without dates, because the new API holds no
  daily values for them. The build leaves them out and names them in the report.
- Vermillion Creek near Wamego (06888000) starts in June 2026 in the new API, and in 1936 in v1.
- `discharge_days` is empty, because the new API gives no count of daily values.

The WBD files match their pins until USGS republishes them. The gauge list changes every day, so `capture` writes
its digest to `capture-manifest.json` beside the files; commit that manifest with a new version.

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/hydrology/test_kansas_watersheds.py`. It checks:

- the files match `sha256sums.txt`;
- HUC codes are well formed, unique and sorted, and every watershed touches Kansas;
- every gauge is inside Kansas, and its HUC12 is in `watersheds.csv`;
- each watershed's gauge count matches `gauges.csv`;
- every county is one of the 105 current counties;
- the GeoJSON features are the same watersheds, in the same order, as the CSV, and every ring is closed.

Two clean builds from the same inputs gave identical checksums on 2026-12-17. The build receipt is
`data/processed/hydrology/kansas-watersheds/build-receipt.json`. It sits next to the data, not in
`data/receipts/hydrology/`, because that folder is a baselined scaffold and the topology ratchet rejects
any change to it without an owner-approved baseline refresh.

## What it cannot tell you

- **The polygons are for display.** They are simplified with Douglas-Peucker at 0.0005 degrees (about
  50 m) and rounded to 5 decimals. Each ring is written as its own polygon part, so a watershed with a
  hole would show it filled. Use WBD itself for area or overlay work.
- **A watershed's county is a pointer, not a split.** Most HUC12s cross county lines.
- **A gauge on a boundary may land on the other side.** Gauges on a watershed line can fall in the
  neighbouring HUC12. Gauges on a river that forms a county line, such as the Kansas River at De Soto, can
  fall in the county across the river.
- **The gauge list is narrow.** It has only stream sites with daily mean discharge (parameter 00060).
  Stage-only gauges, lake sites and wells are not in v1.
- **"Still reporting" is a snapshot.** It is as of the NWIS retrieval on 2026-12-17.
- **No flows are included.** There are no flow values, flood stages or forecasts, and no safety claim.
  For current flows, use the live site's streamflow layer or USGS directly.

## Promotion

The project owner approved promotion on 2026-12-17. The decision is recorded in
`release/promotion_decisions/hydrology/kansas-watersheds-v1.json`. Every source is a U.S. Government work in
the public domain, so no license limits reuse; cite USGS and NRCS as listed above.

The manifest now has rights `APPROVED` and points to that decision. Like
[county history v1](../settlements-infrastructure/kansas-county-history.md#promotion), it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/hydrology/kansas-watersheds/v1/` and recorded
in `release/manifests/hydrology/kansas-watersheds-v1.published.json` with audience `PUBLIC` and state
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
