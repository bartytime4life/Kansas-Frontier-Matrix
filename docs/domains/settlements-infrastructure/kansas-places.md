<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-places
title: Kansas places v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-17; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-17
updated: 2026-12-23
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-places.md
owning_root: docs/
responsibility: what the Kansas places gazetteer contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below; promotion recorded by the project owner
related:
  - docs/project-reality-and-delivery-plan.md
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/settlements-infrastructure/kansas_places.py
  - release/manifests/settlements-infrastructure/kansas-places-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas places v1

This is Phase 3, item 1 of the [delivery plan](../../project-reality-and-delivery-plan.md): a
gazetteer of Kansas towns, built with the same capture, build and verify pattern as
[county history v1](kansas-county-history.md). It answers: **which towns has the census counted,
where are they, which county are they in, and how many people lived there each decade from 1900
to 2020**. It also lists towns and military posts that USGS records as historical.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-places/v1/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-places-v1.published.json). The project owner approved the release on 2026-12-17. The county pages on
the public site list each county's towns from a checksummed copy of these files (see
[Promotion](#promotion)).

## What is in it

All files live in `data/processed/settlements-infrastructure/kansas-places/v1/`.

| File | What it holds | Size |
|---|---|---|
| `places.csv` | 802 places: ID, name, kind, status, county, point, source of the point, Census GEOID, GNIS ID, first and last decade counted, notes | 103 KB |
| `place_population.csv` | 7,312 census counts for the 747 counted places, 1900–2020 | 225 KB |
| `places.lpf.geojson` | The same 802 places in the [Linked Places format](https://github.com/LinkedPasts/linked-places-format), with GNIS and Census links, counted decades as `when`, and the required `fclasses` (P and A for cities, P for CDPs and historical towns, S for military posts) | 524 KB |
| `validation_report.json` | Source digests, population totals per decade, how each place was located, and known limits | 3 KB |
| `sha256sums.txt` | SHA-256 of the four files above | |

| Kind | Status | Places |
|---|---|---|
| city | counted in 2020 | 625 |
| census-designated place (CDP) | counted in 2020 | 114 |
| city or CDP | not counted in 2020 (dissolved, merged or renamed) | 8 |
| historical town (GNIS) | historical | 31 |
| military post (GNIS) | historical | 24 |

A place's ID is `gnis:<feature id>` when it has a GNIS record, which 797 of 802 do. The other five
use `ksah:<name>` (see [What it cannot tell you](#what-it-cannot-tell-you)).

## Where it came from

| Key | Source | License |
|---|---|---|
| `ksah_2pop33` | [Population of Cities in Kansas, 1900–2020](https://ksdata.ku.edu/ksdata/ksah/population/2pop33.xls), Kansas Statistical Abstract, KU Institute for Policy & Social Research | Census counts are public domain; table by KU IPSR |
| `census_gaz_place_2020` | [2020 Census Gazetteer, places, Kansas](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_gaz_place_20.txt) | Public domain |
| `gnis_populated_places` | [USGS GNIS Populated Places, national file](https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/Topical/PopulatedPlaces_National_Text.zip), edition of 2026-11-02 | Public domain |
| `gnis_historical_features` | [USGS GNIS Historical Features, national file](https://prd-tnm.s3.amazonaws.com/StagedProducts/GeographicNames/Topical/HistoricalFeatures_National_Text.zip), edition of 2026-11-02 | Public domain |

SHA-256 digests for each are pinned in the pipeline and in
`data/raw/settlements-infrastructure/kansas-places/capture-manifest.json`.

How the sources join:

1. Each KSAH row is matched by exact name to the 2020 Gazetteer, which supplies the GEOID, the
   GNIS ID, city or CDP, and the internal point. 738 of 747 rows match.
2. Four rows that left the 2020 census (Countryside, Doniphan, Freeport, Treece) are linked by hand
   to their one same-name GNIS populated place. KSAH's "Vasser" is the 2020 CDP "Vassar".
3. Five rows are not given a point, because no single source location is certain: Fort Riley
   (KSAH footnote: the former Camp Whiteside CDP), Fort Riley North, Camp Forsyth, El Paso and
   Holmdel Gardens.
4. GNIS historical populated places and military features are added, except Treece, which is
   already in from step 2.
5. Every point gets its county by point-in-polygon against the county-history v1 boundaries
   current at 2000-12-31. GNIS's own county agrees for every place but one: Fort Cavagnolle, which
   GNIS puts in Johnson County and whose point falls just inside Wyandotte. The report lists it.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_places.py capture /tmp/kfm-raw-places
pip install xlrd   # operator dependency, not needed by CI
python pipelines/domains/settlements-infrastructure/kansas_places.py build /tmp/kfm-raw-places
python pipelines/domains/settlements-infrastructure/kansas_places.py verify
```

`verify` uses only the standard library, and CI runs it through
`tests/pipelines/domains/settlements_infrastructure/test_kansas_places.py`. It checks:

- the files match `sha256sums.txt`;
- every KSAH row is a place, and the place counts add up to the KSAH column total for every decade;
- every located place falls inside Kansas and in one of the 105 current counties;
- the Linked Places features are the same places, in the same order, as `places.csv`, and each one carries `fclasses` from the Linked Places v1.3 list.

Two clean builds from the same inputs gave identical checksums on 2026-12-17. The build receipt
is `data/receipts/settlements-infrastructure/kansas-places/build-receipt.json`.

GNIS republishes its national files. A later `capture` of the two GNIS files will refuse the new
edition until someone reviews it and re-pins the digests in a `v2`.

## What it cannot tell you

- **First and last counted are not founding or dissolution dates.** They are the first and last
  decades with a count in the KSAH table. The table has counts for only 28 places in 1900, so most
  places start in 1910 or later even when the town is much older.
- A census count covers the place as it was bounded at that census. Annexations change what a
  count covers.
- Points are the Census internal point or the GNIS primary point, not a town plat or boundary.
- GNIS historical features have no dates. Forts and army air fields are listed without their
  years of use.
- Missions, stage stations and post offices are not in v1. GNIS lists none of them as historical
  features in Kansas, so they need another source.
- Five counted places have no point (listed above). They are in the files, with a note.

## Promotion

The project owner approved promotion on 2026-12-17. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-places-v1.json`. Every source is
public domain (U.S. Census Bureau, USGS GNIS) or public census counts compiled in a KU table, so
no license limits reuse; cite the sources listed above.

The manifest now has rights `APPROVED` and points to that decision. Like
[county history v1](kansas-county-history.md#promotion), it still says `CANDIDATE` with audience
`INTERNAL`, because the release-manifest contract is fixture-only and cannot record a public
release yet. Until that gap is closed, the owner's recorded decision is the authority for showing
the data on the public site.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/settlements-infrastructure/kansas-places/v1/` and recorded
in `release/manifests/settlements-infrastructure/kansas-places-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

If this dataset has to be pulled from the public site, follow the same four steps as
[county history v1](kansas-county-history.md#rollback): file a `RollbackCard`, stop serving `v1`,
keep the `v1` files as the record, and fix the problem in `v2`.
