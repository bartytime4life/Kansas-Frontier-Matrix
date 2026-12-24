<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/agriculture/kansas-county-cattle
title: Kansas county cattle v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/agriculture/kansas-county-cattle.md
owning_root: docs/
responsibility: what the Kansas county cattle release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/agriculture/kansas-county-crops.md
  - docs/domains/agriculture/kansas-county-farms.md
  - pipelines/domains/agriculture/kansas_county_cattle.py
  - release/manifests/agriculture/kansas-county-cattle-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county cattle v1

The third agriculture release, beside [county farms](kansas-county-farms.md) and
[county crops](kansas-county-crops.md): **how many cattle each Kansas county held on January 1 of each
year**, 1975 to 2026, from the USDA National Agricultural Statistics Service (NASS) county estimates.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/agriculture/kansas-county-cattle/v1/) with a [release record](../../../release/manifests/agriculture/kansas-county-cattle-v1.published.json). The project owner approved the release on 2026-12-18. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/agriculture/kansas-county-cattle/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_cattle_years.csv` | 5,439 rows, one per county and year with at least one figure: all cattle and calves, beef cows, milk cows and cattle on feed, in head | 194 KB |
| `validation_report.json` | Counts per series, the NASS series behind each column, and known limits | 1.7 KB |
| `sha256sums.txt` | SHA-256 of the two files above | |

| Column | Years | County-years published |
|---|---|---|
| All cattle and calves | 1975–2026 | 5,435 |
| Beef cows | 1975–2026 | 4,338 |
| Milk cows | 1975–2026 | 3,228 |
| Cattle on feed | 1975–2013 | 3,119 |

In 1975 every county was published and the counties add up to the state's 6.4 million head. The
largest county herd in the file is Haskell County's 420,000 head on January 1, 2023; in 1975 it held
116,000, of which 99,000 were on feed.

## Where it came from

| Source | Publisher | Used for |
|---|---|---|
| [Quick Stats bulk file, animals and products sector](https://www.nass.usda.gov/datasets) `qs.animals_products_20261218.txt.gz` | USDA NASS | Every figure |
| [County history v1](../settlements-infrastructure/kansas-county-history.md) | this project | County names and the 105 county codes |

The build keeps NASS **survey** estimates of inventory on January 1 (point in time), for one Kansas
county, with no domain breakdown, for the four series listed in `validation_report.json`. It does not
use the five-yearly Census of Agriculture rows in the same file.

NASS writes a new bulk file every day under a new name and removes the old one. The pin in
`data/raw/agriculture/kansas-county-cattle/capture-manifest.json` names the 2026-12-18 edition
(465 MB). That exact file cannot be downloaded again once NASS replaces it, so a new capture is a new
version.

## How to rebuild and check it

```bash
python pipelines/domains/agriculture/kansas_county_cattle.py capture /tmp/kfm-raw-cattle --repin --url <today's qs.animals_products file>
python pipelines/domains/agriculture/kansas_county_cattle.py build /tmp/kfm-raw-cattle
python pipelines/domains/agriculture/kansas_county_cattle.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/agriculture/test_kansas_county_cattle.py`. It checks that the files match
`sha256sums.txt`, that the rows are sorted with no repeats, that every county is one of the 105 in
county history v1, that every figure is a whole head count, and that no county has more beef and milk
cows than cattle. Two builds from the same file gave identical checksums.

## What it cannot tell you

- **Gaps are not zeros.** NASS leaves out a county when too few farms report or to avoid disclosing
  one operation, and folds it into an "other (combined) counties" row for its district. Those 313
  rows are not a county and are left out.
- **Later years are thinner for the parts.** All cattle has every county in nearly every year, but in
  2026 NASS published beef cows for 71 counties and milk cows for 9.
- **Cattle on feed stops in 2013,** and from 1999 to 2008 NASS published it for only 19 to 62
  counties.
- **The parts overlap.** Beef and milk cows are part of all cattle; cattle on feed are too, and are
  not a separate herd to add on.
- **Estimates, not counts.** County figures are NASS survey estimates, revised as better data arrive.
- **County lines are today's.** NASS reports by today's 105 counties for every year in the file.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/agriculture/kansas-county-cattle-v1.json`. NASS data are a U.S. Government work in the public domain, so no license limits reuse; cite USDA NASS.

The manifest now has rights `APPROVED` and points to that decision. Like the earlier releases, it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/agriculture/kansas-county-cattle/v1/` and recorded
in `release/manifests/agriculture/kansas-county-cattle-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as
[county history v1](../settlements-infrastructure/kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
