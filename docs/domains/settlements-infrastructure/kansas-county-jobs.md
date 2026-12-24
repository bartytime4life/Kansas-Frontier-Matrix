<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-county-jobs
title: Kansas county jobs by industry v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-19; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-19
updated: 2026-12-23
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-county-jobs.md
owning_root: docs/
responsibility: what the Kansas county jobs by industry release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/settlements-infrastructure/kansas-county-income.md
  - pipelines/domains/settlements-infrastructure/kansas_county_jobs.py
  - release/manifests/settlements-infrastructure/kansas-county-jobs-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county jobs by industry v1

**Business establishments, paid employees and annual payroll in every Kansas county, by industry sector, each year
from 1998 to 2023**, from the U.S. Census Bureau's County Business Patterns. Every figure is one the Census Bureau
published. Where it withheld a figure to protect a business, the figure stays blank, with the range the Census
Bureau gave.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-county-jobs/v1/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-county-jobs-v1.published.json). The project owner approved the release on 2026-12-19. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/settlements-infrastructure/kansas-county-jobs/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_sector_years.csv` | 49,006 rows: for each county and year, one `total` row and one row per published two-digit NAICS sector, with establishments, employees, the withheld range, annual payroll (thousands of dollars) and the noise flag | 1.7 MB |
| `sectors.csv` | The 21 NAICS sector codes and names | 1 KB |
| `validation_report.json` | Years, row counts, sources and notes | 1 KB |
| `sha256sums.txt` | SHA-256 of the three files above | |

The 105 counties had 1,080,237 paid private employees in March 1998 and 1,194,585 in March 2023. Over those years,
65 of the 105 counties lost paid private jobs. Osage County fell 52%, from 3,657 to 1,737. Pottawatomie County
nearly doubled, from 5,385 to 10,572, and Johnson County grew 39%. In 2023, health care and social assistance was the
largest employing sector in 50 counties and manufacturing in 30. Manufacturing leads in Finney, Ford and Seward,
where the meatpacking plants are.

## Where it came from

One file per year, `cbpYYco.zip`, from `www2.census.gov/programs-surveys/cbp/datasets/YYYY/`, 1998–2023 (26 files,
370 MB), pinned by URL and SHA-256 in `data/raw/settlements-infrastructure/kansas-county-jobs/capture-manifest.json`.
The build keeps the Kansas county rows for the all-sector total (`------`) and the two-digit sectors (`NN----`).
County names and the 105 codes come from county history v1.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_jobs.py capture /tmp/kfm-raw-cbp
python pipelines/domains/settlements-infrastructure/kansas_county_jobs.py build /tmp/kfm-raw-cbp
python pipelines/domains/settlements-infrastructure/kansas_county_jobs.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/settlements_infrastructure/test_kansas_county_jobs.py`. It checks that the files match
`sha256sums.txt`, that every county has a total row in every year, and that rows are sorted with no repeats. It
checks that a withheld row has neither employees nor payroll and carries a range, that letter ranges appear only
through 2017, and that noise flags appear only from 2007. Through 2016, when every sector was published, it checks
that the sectors' establishments add up to the county total. Afterwards it checks that they never exceed it. Two
builds from the same files gave identical checksums.

## What it cannot tell you

- **Paid private jobs only.** County Business Patterns leaves out the self-employed, most government workers
  (including public schools and state universities), private households, railroads and most farm workers (crop and
  animal production). Its "agriculture" sector is mostly forestry, fishing and farm support services. For farms see
  the farm profile and crop releases.
- **One week in March.** Employees are those on the payroll in the pay period that includes March 12. Seasonal and
  harvest work is mostly missed.
- **Withheld figures are not zero.** Through 2017 the Census Bureau withheld employees and payroll where they would
  reveal one business, and gave a range instead (for example 20–99). The release keeps the range and leaves the
  number blank. Twenty county totals are withheld this way: Clark and Coffey (7 years each), Linn (4), Decatur and Kearny (1 each).
- **Missing sectors are not zero from 2017.** From 2017 the Census Bureau leaves out sectors with too few
  establishments to publish. A sector missing from a county in 2017–2023 is not published, not empty.
- **Noise.** From 2007 the Census Bureau adds noise to employees and payroll. The noise flag says how much: G under
  2%, H 2–5%, J 5% or more. Small counties' sectors are mostly H or J.
- **Industry codes change.** NAICS was revised in 2002, 2007, 2012, 2017 and 2022. At the sector level the changes are
  small, but some businesses moved between sectors, especially in information (51) and in retail and wholesale.
  Sector 95 (auxiliaries) exists only to 2002.
- **Payroll is in current dollars,** not adjusted for inflation.
- **County 999 is left out.** Kansas businesses with no fixed county are reported as county 999, so the counties do
  not add up to the Census Bureau's state totals.

## Promotion

The project owner approved promotion on 2026-12-19. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-jobs-v1.json`. County Business Patterns is a U.S. Government work in the public domain, so no license limits reuse; cite the U.S.
Census Bureau, County Business Patterns.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/settlements-infrastructure/kansas-county-jobs/v1/` and recorded
in `release/manifests/settlements-infrastructure/kansas-county-jobs-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as [county history v1](kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
