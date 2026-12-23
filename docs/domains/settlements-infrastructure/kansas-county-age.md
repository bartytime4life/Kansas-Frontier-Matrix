<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/settlements-infrastructure/kansas-county-age
title: Kansas county age profiles v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-19; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-19
updated: 2026-12-23
policy_label: public
current_path: docs/domains/settlements-infrastructure/kansas-county-age.md
owning_root: docs/
responsibility: what the Kansas county age profiles release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/settlements-infrastructure/kansas-county-population-estimates.md
  - pipelines/domains/settlements-infrastructure/kansas_county_age.py
  - release/manifests/settlements-infrastructure/kansas-county-age-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county age profiles v1

The age-and-sex companion to [county population estimates v1](kansas-county-population-estimates.md):
**men and women in each five-year age group, for every Kansas county, each year from 1990 to 2025**, from the
U.S. Census Bureau's Population Estimates Program. Nothing is interpolated: every count is one the Census Bureau
published, and the age groups add up to the population estimates release in every county and year.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/settlements-infrastructure/kansas-county-age/v1/) with a [release record](../../../release/manifests/settlements-infrastructure/kansas-county-age-v1.published.json). The project owner approved
promotion on 2026-12-19. The county pages on the public site draw it from a checksummed copy of these files. The
[candidate record](../../../release/manifests/settlements-infrastructure/kansas-county-age-v1.json) from December 19
limited it to internal use; the December 22 release replaced that (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/settlements-infrastructure/kansas-county-age/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_age_sex_years.csv` | 68,040 rows: each county, year and age group (0–4, 5–9, … 80–84, 85+), with men and women | 2.1 MB |
| `kansas_age_sex_years.csv` | The same for Kansas, as the sum of its counties | 16 KB |
| `county_age_summary_years.csv` | 3,780 rows: per county and year, the population; people under 20, 20–64, 65 and older, and 85 and older; and the published median age from 2010 | 172 KB |
| `validation_report.json` | Years, age groups, sources and notes | 1 KB |
| `sha256sums.txt` | SHA-256 of the four files above | |

Kansas is older than it was. People 65 and older were 13.8% of Kansans in 1990 and 18.9% in 2025, while people
under 20 fell from 29.7% to 25.9%. In 1990, 8 counties had more people 65 and older than under 20; in 2025, 31
did. Kansans 85 and older grew from 42,174 to 63,246. In 2025 the oldest counties by published median age were
Elk (50.8), Jewell (50.5) and Rush (48.8), and the youngest were Riley (25.6), Geary (27.7) and Seward (30.8).

## Where it came from

| Years | File | Kind |
|---|---|---|
| 1990–1999 | `stch-icen1990.txt` … `stch-icen1999.txt` | intercensal estimates by age, sex, race and Hispanic origin, July 1; race and origin rows added together, and "<1" and "1–4" joined into "0–4" |
| 2000–2009 | `co-est00int-agesex-5yr.csv` | intercensal estimates by sex and five-year age group, July 1 |
| 2010–2019 | `cc-est2020int-agesex-20.csv` (YEAR codes 2–11) | intercensal estimates by sex and age group, July 1, with median age |
| 2020–2025 | `cc-est2025-agesex-20.csv` (YEAR codes 2–7) | Vintage 2025 estimates by sex and age group, July 1, with median age |

All files come from `www2.census.gov/programs-surveys/popest/` and are pinned by URL and SHA-256 in
`data/raw/settlements-infrastructure/kansas-county-age/capture-manifest.json`. County names and the 105 codes
come from county history v1.

## How to rebuild and check it

```bash
python pipelines/domains/settlements-infrastructure/kansas_county_age.py capture /tmp/kfm-raw-age
python pipelines/domains/settlements-infrastructure/kansas_county_age.py build /tmp/kfm-raw-age
python pipelines/domains/settlements-infrastructure/kansas_county_age.py verify
```

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/settlements_infrastructure/test_kansas_county_age.py`. It checks that the files match
`sha256sums.txt` and that every county, year and age group appears once. It checks that Kansas is the sum of its
counties in every age group, that the summary columns are the sums of their age groups, and that each county's
age groups add up to the population estimates v1 figure for that year. It also checks that the median age is
present from 2010 and blank before. The build checks that the 2010s and 2020s age groups add up to each file's
own total. Two builds from the same files gave identical checksums.

## What it cannot tell you

- **Estimates, not counts.** Every year is a July 1 estimate. Small counties' older age groups can hold a few
  dozen people, so a change of a few people can look large.
- **No median age before 2010.** The Census Bureau publishes county median age in the 2010s and 2020s files only.
  A median worked out from five-year groups would be an interpolation, so the earlier years are blank.
- **"Under 20," not "under 18."** The five-year groups split at 15–19, so the release gives under 20, 20–64 and 65
  and older, which are exact.
- **The 2020s will be revised** after 2030, as the earlier decades were.
- **Men and women only.** The estimates report two sexes.
- **County lines are today's.** Every year is reported by today's 105 counties.

## Promotion

The project owner approved promotion on 2026-12-19. The decision is recorded in
`release/promotion_decisions/settlements-infrastructure/kansas-county-age-v1.json`. Census Bureau estimates are a U.S. Government work in the public domain, so no license limits reuse; cite the U.S.
Census Bureau, Population Estimates Program.

The manifest records rights as `APPROVED` and references the owner decision. It remains in
`FIXTURE_ONLY` mode. Policy evaluation and signature verification remain incomplete. Promotion, release, publication and public use remain unauthorized under this manifest.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/settlements-infrastructure/kansas-county-age/v1/` and recorded
in `release/manifests/settlements-infrastructure/kansas-county-age-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as [county history v1](kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
