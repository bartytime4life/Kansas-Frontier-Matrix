<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-county-health-insurance
title: Kansas county health insurance v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-20; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-20
updated: 2026-12-23
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-county-health-insurance.md
owning_root: docs/
responsibility: what the Kansas county health insurance release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/settlements-infrastructure/kansas-county-jobs.md
  - pipelines/domains/settlements-infrastructure/kansas_county_health_insurance.py
  - release/manifests/settlements-infrastructure/kansas-county-health-insurance-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county health insurance v1

**How many people under 65 had no health insurance in each Kansas county, each year from 2008 to 2024**, from the
U.S. Census Bureau's Small Area Health Insurance Estimates (SAHIE). Every figure is one the Census Bureau published,
with its 90% margin of error.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-county-health-insurance/v1/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-county-health-insurance-v1.published.json). The project owner approved the release on 2026-12-20. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/settlements-infrastructure/kansas-county-health-insurance/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_insurance_years.csv` | 16,218 rows, one per county (and Kansas as `20000`), year, age group (under 65, under 19, 18 to 64) and income group (all incomes, at or below 200% of poverty, at or below 138% of poverty): people, uninsured and percent uninsured, each with its margin of error | 1.2 MB |
| `validation_report.json` | Years, groups, the Kansas under-65 uninsured rate each year, and notes | 1 KB |
| `sha256sums.txt` | SHA-256 of the two files above | |

In 2008, 12.8% of Kansans under 65 had no health insurance. The rate peaked at 15.8% in 2010, fell to 9.9% by 2016,
and was 10.1% in 2024 (241,618 people). Johnson County had the lowest rate in every year but 2017 and 2018, when
Leavenworth County did (Johnson was 6.3% in 2024);
the highest are in the southwest (Haskell 19.5%, Gray and Hamilton 19.3% in 2024). 104 of 105 counties had a lower
rate in 2024 than in 2013. Among Kansans 18 to 64 at or below 138% of the poverty line, the rate fell from 37.8%
in 2013 to 23.0% in 2024. For children under 19 it was 6.7% in 2024.

## Where it came from

One file per year, `sahie-YYYY-csv.zip`, from
`www2.census.gov/programs-surveys/sahie/datasets/time-series/estimates-acs/`, 2008–2024 (17 files, 166 MB), pinned
by URL and SHA-256 in `data/raw/settlements-infrastructure/kansas-county-health-insurance/capture-manifest.json`. The
build keeps the Kansas rows for both sexes and all races. For 2013 the file holds only the "Updated" version the
Census Bureau released in 2016. County names and the 105 codes come from county history v1, and each county's name in
the file must match.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_health_insurance.py capture /tmp/kfm-raw-sahie
python pipelines/domains/settlements-infrastructure/kansas_county_health_insurance.py build /tmp/kfm-raw-sahie
python pipelines/domains/settlements-infrastructure/kansas_county_health_insurance.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/settlements_infrastructure/test_kansas_county_health_insurance.py`. It checks that the files
match `sha256sums.txt`, that every county, year and group is present once and in order, and that county names match
county history. It checks that uninsured is between zero and the number of people, that the percent matches the
counts, that no income group is larger than all incomes, and that fewer people are at or below 138% of poverty than
at or below 200%. Two builds from the same files gave identical checksums.

## What it cannot tell you

- **Estimates, not counts.** SAHIE are modelled from the American Community Survey, tax and program records and the
  population estimates. In small counties the margin of error can be several points: two counties a point apart may
  not really differ.
- **Under 65 only.** People 65 and older are not estimated, because nearly all have Medicare.
- **At the time of the survey.** Insured means covered by any health insurance when asked. Someone uninsured for part
  of the year may count as insured. The Indian Health Service alone does not count as coverage.
- **2008–2012 percents.** In those files the published percent uninsured can differ from uninsured divided by people
  by up to about 0.7 points. Both are kept as published; from 2013 they agree to rounding.
- **2020.** The pandemic disrupted the 2020 American Community Survey, which SAHIE are built on.

## Promotion

The project owner approved promotion on 2026-12-20. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-health-insurance-v1.json`. SAHIE are a U.S. Government work in the public domain, so no license limits reuse; cite the U.S. Census Bureau, Small
Area Health Insurance Estimates.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/settlements-infrastructure/kansas-county-health-insurance/v1/` and recorded
in `release/manifests/settlements-infrastructure/kansas-county-health-insurance-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as [county history v1](kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
