<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-county-income
title: Kansas county income and poverty v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-19; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-county-income.md
owning_root: docs/
responsibility: what the Kansas county income and poverty release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/settlements-infrastructure/kansas_county_income.py
  - release/manifests/settlements-infrastructure/kansas-county-income-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county income and poverty v1

A companion to [county history v1](kansas-county-history.md): **each Kansas county's median household
income and share of people in poverty**, 1993 to 2024, from the U.S. Census Bureau's Small Area Income
and Poverty Estimates (SAIPE).

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-county-income/v1/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-county-income-v1.published.json). The project owner approved the release on 2026-12-19. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/settlements-infrastructure/kansas-county-income/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_income_years.csv` | 3,150 rows, one per county and year (105 counties × 30 years) | 369 KB |
| `kansas_income_years.csv` | The Kansas statewide row for each of the 30 years | 4 KB |
| `validation_report.json` | Years, gaps and known limits | 1 KB |
| `sha256sums.txt` | SHA-256 of the three files above | |

Each row carries, with a 90% confidence interval (`_lo`, `_hi`) beside every estimate:

- people of all ages in poverty, as a count and a percent;
- people under 18 in poverty, count and percent;
- related children 5 to 17 in families in poverty, count and percent;
- median household income, in dollars of that year.

Years: 1993, 1995 and every year from 1997 to 2024. In 2024 the Kansas median household income was
$75,402 and 10.9% of Kansans were in poverty; in 1993 the figures were $29,544 and 12.2%. Johnson County
had the highest median income in both years ($50,174 in 1993, $109,357 in 2024).

## Where it came from

| Source | Publisher | Used for |
|---|---|---|
| [SAIPE state and county files](https://www.census.gov/programs-surveys/saipe.html), Kansas, `est93-ks.dat` to `est24-ks.txt` | U.S. Census Bureau | Every figure |
| [County history v1](kansas-county-history.md) | this project | County names and the 105 county codes |

The 30 files are pinned by URL and SHA-256 in
`data/raw/settlements-infrastructure/kansas-county-income/capture-manifest.json`.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_income.py capture /tmp/kfm-raw-saipe
python pipelines/domains/settlements-infrastructure/kansas_county_income.py build /tmp/kfm-raw-saipe
python pipelines/domains/settlements-infrastructure/kansas_county_income.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/settlements_infrastructure/test_kansas_county_income.py`. It checks that the
files match `sha256sums.txt`, that every one of the 105 counties has a row in every year, that each
estimate lies inside its own interval, that percents are between 0 and 100, and that income is in whole
dollars. Two builds from the same files gave identical checksums.

## What it cannot tell you

- **Estimates, not counts.** SAIPE models each county from survey data, federal tax records and
  program data. Small counties have wide intervals; read the `_lo` and `_hi` columns before comparing
  two of them.
- **Dollars are not adjusted for inflation.** Income is in dollars of each year. Compare a county with
  Kansas in the same year rather than across decades.
- **Two years are missing.** SAIPE made no county estimates for 1994 or 1996. They are gaps, not zeros.
- **The method changed in 2005.** Before 2005 SAIPE used the Current Population Survey; from 2005 it
  uses the American Community Survey. A jump across 2004–2005 can be partly the method.
- **College towns read high on poverty.** Poverty counts students living off campus, so counties such
  as Riley (Kansas State University) show higher rates than their households alone would.
- **County lines are today's.** SAIPE reports by today's 105 counties for every year in the file.

## Promotion

The project owner approved promotion on 2026-12-19. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-income-v1.json`. SAIPE data are a U.S. Government work in the public domain, so no license limits reuse; cite the U.S. Census Bureau, Small Area Income and Poverty Estimates.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/settlements-infrastructure/kansas-county-income/v1/` and recorded
in `release/manifests/settlements-infrastructure/kansas-county-income-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as [county history v1](kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
