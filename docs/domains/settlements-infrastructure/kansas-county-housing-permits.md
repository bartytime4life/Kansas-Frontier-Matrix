<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-county-housing-permits
title: Kansas county building permits v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-20; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-20
updated: 2026-12-23
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-county-housing-permits.md
owning_root: docs/
responsibility: what the Kansas county building permits release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/settlements-infrastructure/kansas-county-jobs.md
  - pipelines/domains/settlements-infrastructure/kansas_county_housing_permits.py
  - release/manifests/settlements-infrastructure/kansas-county-housing-permits-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county building permits v1

**New housing units authorized by building permits in Kansas counties, by size of building, each year from 1990 to
2025**, from the U.S. Census Bureau's Building Permits Survey. Every figure is one the Census Bureau published.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-county-housing-permits/v1/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-county-housing-permits-v1.published.json). The project owner approved the release on 2026-12-20. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/settlements-infrastructure/kansas-county-housing-permits/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_permit_years.csv` | 3,668 rows, one per county and year with a reporting permit place: buildings and units in one-unit, two-unit, three-and-four-unit and five-or-more-unit buildings, total units, total value, and the reported-only units and value | 199 KB |
| `validation_report.json` | Years, counties reporting each year, units each year, the imputed share, and notes | 2 KB |
| `sha256sums.txt` | SHA-256 of the two files above | |

Kansas permit places authorized 380,921 new homes from 1990 to 2025. The busiest year was 1999 (15,688 units) and the
quietest 2010 (5,140), after the housing crash; 2025 had 10,299. Johnson County alone authorized 34% of them and
Sedgwick County 21%. Apartments (buildings of five or more units) were 16% of units in 1990, 11% in 2005 and 23% in
2025. Elk and Sheridan counties never appear: neither had a reporting permit place in any of these years.

## Where it came from

One file per year, `coYYYYa.txt`, from `www2.census.gov/econ/bps/County/`, 1990–2025 (36 files, 15 MB), pinned by URL
and SHA-256 in `data/raw/settlements-infrastructure/kansas-county-housing-permits/capture-manifest.json`. The build
keeps the Kansas rows and checks that each row's date is that year's annual figure. County names and the 105 codes
come from county history v1, and each county's name in the file must match.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_housing_permits.py capture /tmp/kfm-raw-bps
python pipelines/domains/settlements-infrastructure/kansas_county_housing_permits.py build /tmp/kfm-raw-bps
python pipelines/domains/settlements-infrastructure/kansas_county_housing_permits.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/settlements_infrastructure/test_kansas_county_housing_permits.py`. It checks that the files
match `sha256sums.txt`, that rows are sorted with no repeats, and that county names match county history. It checks
that the units by building size add up to the total, that one-unit buildings hold one unit, two-unit buildings two,
three-and-four-unit buildings three or four, and five-or-more-unit buildings at least five. Two builds from the same
files gave identical checksums.

## What it cannot tell you

- **Only places that issue permits.** Much of rural Kansas has no permit office. A county's figure counts the homes
  authorized in its permit places, not every home built there. A county with no reporting permit place in a year
  has no row: that is no permit data, not zero. Rows with zero units are real zeros from places that reported.
- **Authorized, not built.** A permit is permission to build. Most homes start within a few months, some a year
  later, and a few never.
- **Estimates include imputation.** The main columns are the Census Bureau's estimates, which fill in for permit
  offices that did not answer all year. The `reported_*` columns hold what the offices reported. Across all rows,
  4.73% of units were imputed.
- **New homes only.** Additions, alterations, demolitions and manufactured homes placed on lots are not counted.
- **Values are construction cost** on the permit, in dollars of that year, not adjusted for inflation, and leave out
  land.

## Promotion

The project owner approved promotion on 2026-12-20. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-housing-permits-v1.json`. The Building Permits Survey is a U.S. Government work in the public domain, so no license limits reuse; cite the U.S.
Census Bureau, Building Permits Survey.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/settlements-infrastructure/kansas-county-housing-permits/v1/` and recorded
in `release/manifests/settlements-infrastructure/kansas-county-housing-permits-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as [county history v1](kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
