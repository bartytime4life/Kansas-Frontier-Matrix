<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/agriculture/kansas-county-crops
title: Kansas county crops v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/agriculture/kansas-county-crops.md
owning_root: docs/
responsibility: what the Kansas county crops release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/agriculture/kansas-county-farms.md
  - docs/phase-4-domain-review.md
  - pipelines/domains/agriculture/kansas_county_crops.py
  - release/manifests/agriculture/kansas-county-crops-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county crops v1

The second agriculture release. [Kansas county farms v1](kansas-county-farms.md) is a 2022 snapshot;
this one is the **history**: how many acres of each big Kansas field crop each county planted and
harvested, how much it produced and how much each acre yielded, year by year, from the USDA National
Agricultural Statistics Service (NASS) county estimates.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/agriculture/kansas-county-crops/v1/) with a [release record](../../../release/manifests/agriculture/kansas-county-crops-v1.published.json). The project owner approved the release on 2026-12-18. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/agriculture/kansas-county-crops/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_crop_years.csv` | 31,734 rows, one per county, crop and year with at least one figure: planted acres, harvested acres, production (bushels), yield (bushels per acre), and, where NASS published them, irrigated harvested acres and irrigated yield | 1.7 MB |
| `validation_report.json` | Counts per crop, the NASS series behind each column, and known limits | 3.7 KB |
| `sha256sums.txt` | SHA-256 of the two files above | |

| Crop | Years | County-years with a harvest |
|---|---|---|
| Winter wheat | 1926–2025 (no 2024) | 10,032 |
| Grain sorghum | 1940–2025 | 8,023 |
| Soybeans | 1940–2025 | 7,164 |
| Corn for grain | 1958–2025 | 6,474 |

Irrigated figures cover winter wheat 1970–2019, corn 1972–2018, sorghum 1970–2009 and soybeans 1984–2016.

What the numbers show, for example (bushels per harvested acre, over the counties NASS published):

| Crop | Early decade | 2016–2025 |
|---|---|---|
| Winter wheat | 13.2 (1926–1935) | 46.1 |
| Grain sorghum | 17.5 (1940–1949) | 74.8 |
| Soybeans | 11.6 (1940–1949) | 37.9 |
| Corn for grain | 49.3 (1958–1967) | 133.3 |

The largest county wheat crop in the file is Sumner County's 22.1 million bushels in 1997. In Haskell
County nearly every acre of corn harvested from 1972 to 2005 was irrigated.

## Where it came from

| Source | Publisher | Used for |
|---|---|---|
| [Quick Stats bulk file, crops sector](https://www.nass.usda.gov/datasets) `qs.crops_20261218.txt.gz` | USDA NASS | Every figure |
| [County history v1](../settlements-infrastructure/kansas-county-history.md) | this project | County names and the 105 county codes |

The build keeps NASS **survey** estimates that are annual, for the whole year, for one Kansas county,
with no domain breakdown, for the series listed in `validation_report.json`. It does not use the
five-yearly Census of Agriculture rows in the same file.

NASS writes a new bulk file every day under a new name and removes the old one. The pin in
`data/raw/agriculture/kansas-county-crops/capture-manifest.json` names the 2026-12-18 edition
(1.1 GB). That exact file cannot be downloaded again once NASS replaces it, so a new capture is a new
version.

## How to rebuild and check it

```bash
python pipelines/domains/agriculture/kansas_county_crops.py capture /tmp/kfm-raw-crops --repin --url <today's qs.crops file>
python pipelines/domains/agriculture/kansas_county_crops.py build /tmp/kfm-raw-crops
python pipelines/domains/agriculture/kansas_county_crops.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/agriculture/test_kansas_county_crops.py`. It checks that the files match
`sha256sums.txt`, that the rows are sorted with no repeats, that every county is one of the 105 in
county history v1, that no figure is negative, that harvested acres do not exceed planted acres for
wheat and soybeans, and that irrigated acres do not exceed harvested acres. Two builds from the same
file gave identical checksums.

## What it cannot tell you

- **Gaps are not zeros.** NASS leaves out a county when too few farms report or to avoid disclosing
  one operation, and folds it into an "other (combined) counties" row for its district. Those 2,474
  rows are not a county and are left out, so county rows need not add up to the state total.
- **Later years are thinner.** NASS publishes fewer counties separately now: winter wheat has all 105
  counties through 2000 but 71 in 2025; sorghum has 24 in 2025. Averages over the published counties
  in late years lean toward the big producers.
- **No 2024 winter wheat.** The file has no county winter wheat estimates for 2024.
- **Corn and sorghum planted acres are all purposes.** Harvested acres, production and yield are for
  grain only, so planted minus harvested is not acres lost.
- **Estimates, not counts.** County figures are NASS survey estimates, revised as better data arrive.
- **County lines are today's.** NASS reports by today's 105 counties for every year in the file.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/agriculture/kansas-county-crops-v1.json`. NASS data are a U.S. Government work in the public domain, so no license limits reuse; cite USDA NASS.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/agriculture/kansas-county-crops/v1/` and recorded
in `release/manifests/agriculture/kansas-county-crops-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as
[county history v1](../settlements-infrastructure/kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
