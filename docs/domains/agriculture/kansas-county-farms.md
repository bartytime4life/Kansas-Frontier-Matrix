<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/agriculture/kansas-county-farms
title: Kansas county farm profile v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/agriculture/kansas-county-farms.md
owning_root: docs/
responsibility: what the Kansas county farm profile release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below; promotion recorded by the project owner
related:
  - docs/phase-4-domain-review.md
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/agriculture/kansas_county_farms.py
  - release/manifests/agriculture/kansas-county-farms-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county farm profile v1

The first agriculture release, and Phase 4's third delivery after
[Kansas watersheds](../hydrology/kansas-watersheds.md) and
[county storm history](../hazards/kansas-county-storms.md). It answers a simple question for every
Kansas county: **how much farming happens here**, using 2022 Census of Agriculture figures and the share
of land in farms since 2002.

This is a snapshot, not crop history. The plan's agriculture delivery is year-by-year county crop
acreage and yields from USDA NASS Quick Stats. The NASS site refuses this project's automated downloads,
so that work waits for a copy of the bulk file or an API key, and will be `v2`.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/agriculture/kansas-county-farms/v1/) with a [release record](../../../release/manifests/agriculture/kansas-county-farms-v1.published.json). The project owner approved the release on 2026-12-18. The county pages on the
public site show each county's farm profile from a checksummed copy of these files (see
[Promotion](#promotion)).

## What is in it

Files in `data/processed/agriculture/kansas-county-farms/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_farms.csv` | One row per current county: NASS crop-reporting district; farms, land in farms, harvested acres, and the market value of crops and of livestock sold in 2022; approximate land area; and the percent of land in farms for 2002, 2007, 2012, 2017 and 2022 | 9 KB |
| `validation_report.json` | State totals, Kansas percent in farms, district sizes, the withheld values, and notes | 2 KB |
| `sha256sums.txt` | SHA-256 of the two files above | |

Counts as built on 2026-12-18:

| | 2022 |
|---|---|
| Farms in Kansas | 55,734 |
| Land in farms | 44,794,702 acres |
| Harvested cropland | 20,314,273 acres |
| Crops sold | $8.42 billion |
| Livestock sold | $15.57 billion |
| Kansas land in farms, 2002 → 2022 | 90.2% → 85.6% |

Two counties, Lane and Pawnee, have their crop and livestock sales withheld by NASS to avoid disclosing
individual operations. Those cells are blank.

## Where it came from

| Source | Publisher | Used for | Pinned sha256 |
|---|---|---|---|
| [Kansas Statistical Abstract table 16ag6](https://ksdata.ku.edu/ksdata/ksah/ag/16ag6.xls) | KU Institute for Policy & Social Research, from USDA NASS | 2022 county farm, crop and livestock figures and districts | `aef73942…` |
| [Kansas Statistical Abstract table 16ag5](https://ksdata.ku.edu/ksdata/ksah/ag/16ag5.xls) | KU Institute for Policy & Social Research, from USDA NASS | Land area and percent in farms, 2002–2022 | `42a47e5c…` |

The full URLs and digests are in `data/raw/agriculture/kansas-county-farms/capture-manifest.json`. County
names are matched to the 105 current counties in
[county history v1](../settlements-infrastructure/kansas-county-history.md), so the releases share FIPS codes.

The build checks the tables against themselves. Each district's county rows must add up to that
district's published total. A total is skipped only when a county in the district has a withheld value.
The farms, land in farms and harvested acres must add up to the state total.

## How to rebuild and check it

```bash
python pipelines/domains/agriculture/kansas_county_farms.py capture /tmp/kfm-raw-ag
pip install xlrd   # operator dependency, not needed by CI
python pipelines/domains/agriculture/kansas_county_farms.py build /tmp/kfm-raw-ag
python pipelines/domains/agriculture/kansas_county_farms.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/agriculture/test_kansas_county_farms.py`. It checks:

- the files match `sha256sums.txt`;
- there is one row per current county, named as in county history;
- the county rows add up to the state totals;
- no county harvested more acres than it has in farms;
- the blank sales values are exactly the ones the report lists as withheld.

Two clean builds from the same inputs gave identical checksums on 2026-12-18. The build receipt is
`data/processed/agriculture/kansas-county-farms/build-receipt.json`.

The data and its manifest go in `data/processed/agriculture/` and `release/manifests/agriculture/`, which
held only READMEs before. That took both folders off the topology ratchet's scaffold-only list
(KFM-TOPO-009), so the baseline in `tools/validators/directory_governance/repository_topology_baseline.json`
shrank by those two entries. The project owner approved the shrink on 2026-12-18.

## What it cannot tell you

- **It is one year.** The 2022 figures are a census snapshot. Only the percent in farms has a trend, at
  five-year steps.
- **Percent in farms is not land use.** NASS counts every acre of an operation in its principal county,
  so a county's share can rise or fall when operations change, not only when land does.
- **Sales are nominal.** They are 2022 dollars, in thousands, for all products sold, including nursery
  crops and livestock products.
- **No crops by name.** Wheat, corn, sorghum and soybean acreage and yields need the NASS v2 release.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/agriculture/kansas-county-farms-v1.json`. The figures are USDA NASS Census of
Agriculture data, which are in the public domain. The tables are KU IPSR's compilation, cited as above.

The manifest now has rights `APPROVED` and points to that decision. Like
[county history v1](../settlements-infrastructure/kansas-county-history.md#promotion), it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/agriculture/kansas-county-farms/v1/` and recorded
in `release/manifests/agriculture/kansas-county-farms-v1.published.json` with audience `PUBLIC` and state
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
