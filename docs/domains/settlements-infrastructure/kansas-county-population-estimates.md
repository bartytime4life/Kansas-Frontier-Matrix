<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-county-population-estimates
title: Kansas county population estimates v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-19; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-19
updated: 2026-12-23
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-county-population-estimates.md
owning_root: docs/
responsibility: what the Kansas county population estimates release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/settlements-infrastructure/kansas_county_population_estimates.py
  - release/manifests/settlements-infrastructure/kansas-county-population-estimates-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county population estimates v1

A companion to [county history v1](kansas-county-history.md), which holds the census count every ten years:
**every Kansas county's population each year from 1980 to 2025**, and **why it changed from 2021 to 2025**
(births, deaths and migration), all from the U.S. Census Bureau's Population Estimates Program. Nothing is
interpolated: every figure is one the Census Bureau published.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-county-population-estimates/v1/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-county-population-estimates-v1.published.json). The project owner approved the release on 2026-12-19. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/settlements-infrastructure/kansas-county-population-estimates/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_population_years.csv` | 4,830 rows: each of the 105 counties in each year, 1980–2025, with the basis of the figure | 258 KB |
| `kansas_population_years.csv` | Kansas in each year | 2 KB |
| `county_components_years.csv` | 525 rows: births, deaths, natural change, net international and net domestic migration, the residual and the total change, per county, 2021–2025 | 24 KB |
| `validation_report.json` | Years, sources and notes | 1 KB |
| `sha256sums.txt` | SHA-256 of the four files above | |

Kansas grew from 2,364,236 people at the 1980 census to an estimated 2,977,220 on July 1, 2025. Over the
same years 77 of the 105 counties lost people. Jewell County fell 46%, from 5,241 to 2,830, and Johnson County
grew 136%, from 270,269 to 636,906. From 2021 to 2025, 78 counties recorded more deaths than births.

## Where it came from

| Years | File | Kind |
|---|---|---|
| 1980 | `e8089co.txt` | April 1 census count |
| 1981–1989 | `e8089co.txt` | intercensal estimates, July 1 |
| 1990–1999 | `stch-icen1990.txt` … `stch-icen1999.txt` | intercensal estimates by age, sex, race and Hispanic origin, July 1, added up to county totals |
| 2000–2009 | `co-est00int-tot.csv` | intercensal estimates, July 1 |
| 2010–2019 | `cc-est2020int-agesex-20.csv` (YEAR codes 2–11) | intercensal estimates, July 1 |
| 2020–2025 | `co-est2025-alldata.csv` | Vintage 2025 estimates, July 1, and components of change |

All files come from `www2.census.gov/programs-surveys/popest/` and are pinned by URL and SHA-256 in
`data/raw/settlements-infrastructure/kansas-county-population-estimates/capture-manifest.json`. County names and
the 105 codes come from county history v1.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_population_estimates.py capture /tmp/kfm-raw-popest
python pipelines/domains/settlements-infrastructure/kansas_county_population_estimates.py build /tmp/kfm-raw-popest
python pipelines/domains/settlements-infrastructure/kansas_county_population_estimates.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/settlements_infrastructure/test_kansas_county_population_estimates.py`. It checks that
the files match `sha256sums.txt`. It checks that every county has a positive count in every year, with the right
basis label, and that the counties add up to Kansas in every year. It also checks that births minus deaths is
natural change, that the two kinds of migration add up to net migration, and that natural change, migration and
the residual add up to the year's change. Two builds from the same files gave identical checksums.

## What it cannot tell you

- **Estimates, not counts.** Only 1980 is a census count. The other years are the Census Bureau's estimates,
  built from births, deaths, tax-return addresses, Medicare enrollment and immigration records. Small counties'
  figures can be off by more than their year-to-year change.
- **The 2020s will be revised.** 1981–2019 were revised after the next census (intercensal). 2020–2025 are
  Vintage 2025 and will change after 2030.
- **The years in this file do not match the census counts in county history v1.** Those are April counts every
  ten years; these are mostly July estimates. Use the census for 1990, 2000, 2010 and 2020 counts.
- **The residual is real.** The Census Bureau shows the part of each year's change it cannot assign to births,
  deaths or migration as a residual. It is kept as published.
- **County lines are today's.** Every year is reported by today's 105 counties.

## Promotion

The project owner approved promotion on 2026-12-19. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-population-estimates-v1.json`. Census Bureau estimates are a U.S. Government work in the public domain, so no license limits reuse; cite the U.S.
Census Bureau, Population Estimates Program.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/settlements-infrastructure/kansas-county-population-estimates/v1/` and recorded
in `release/manifests/settlements-infrastructure/kansas-county-population-estimates-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as [county history v1](kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
