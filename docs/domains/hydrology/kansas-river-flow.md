<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/hydrology/kansas-river-flow
title: Kansas river flow v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages and the time explorer
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/hydrology/kansas-river-flow.md
owning_root: docs/
responsibility: what the Kansas river flow release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below
related:
  - docs/domains/hydrology/kansas-watersheds.md
  - docs/phase-4-domain-review.md
  - pipelines/domains/hydrology/kansas_river_flow.py
  - release/manifests/hydrology/kansas-river-flow-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas river flow v1

The second hydrology release. It builds on [Kansas watersheds v1](kansas-watersheds.md), which lists
where the stream gauges are, and adds **how much water each gauge measured, year by year**: the mean
flow for every complete water year at every Kansas USGS stream gauge, from 1896 to 2026.

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/hydrology/kansas-river-flow/v1/) with a [release record](../../../release/manifests/hydrology/kansas-river-flow-v1.published.json). The project owner approved the release on 2026-12-18. The county pages and the time explorer on the public site draw it from a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/hydrology/kansas-river-flow/v1/`:

| File | What it holds | Size |
|---|---|---|
| `gauge_annual_flow.csv` | 12,164 rows, one per gauge and complete water year: mean flow in cubic feet per second (cfs) and the number of daily values behind it (365 or 366) | 280 KB |
| `gauges.csv` | 352 gauges with at least one complete year: name, county, drainage area, first and last complete year, number of complete years, and the median yearly flow over 1991–2020 where at least 20 of those years are complete | 26 KB |
| `validation_report.json` | Counts, the 15 gauges with no complete year, the longest record, and known limits | 1.5 KB |
| `sha256sums.txt` | SHA-256 of the three files above | |

Counts as built on 2026-12-18:

| | Count |
|---|---|
| Gauges asked for (all of watersheds v1) | 367 |
| Gauges with at least one complete water year | 352 |
| Gauge-years | 12,164 |
| Water years covered | 1896–2026 |
| Gauges with a 1991–2020 median | 121 |
| Counties with a gauge | 92 |
| Longest record | Solomon River at Niles (Ottawa County), 113 complete years, 1898–2025 |

What the numbers show, for example (means of yearly flow, cfs):

| Gauge | Water years to 1960 | Water years 1996–2025 |
|---|---|---|
| Arkansas River at Garden City | 208 | 56 |
| Arkansas River at Great Bend | 472 | 112 |
| Smoky Hill River at Elkader | 52 | 3 |
| Arkansas River at Arkansas City | 1,769 | 2,144 |

The Kansas River at De Soto had its highest yearly mean in water year 1993 (30,570 cfs) and its
lowest in 1956 (1,326 cfs).

## Where it came from

| Source | Publisher | Used for |
|---|---|---|
| NWIS statistics service (`waterservices.usgs.gov/nwis/stat`, [retired by USGS](#the-usgs-service-behind-v1-is-closing) on 2027-02-22), annual statistics by water year, parameter 00060 (discharge), `missingData=off` | USGS | Yearly mean flow per gauge |
| [Kansas watersheds v1](kansas-watersheds.md) `gauges.csv` | this project | The gauge list, counties and drainage areas |
| [County history v1](../settlements-infrastructure/kansas-county-history.md) | this project | County names |

The service takes at most ten gauges per request, so the capture is 37 requests. Their URLs and
digests are in `data/raw/hydrology/kansas-river-flow/capture-manifest.json`. Each answer starts with a
`# retrieved:` line that holds the request time; the digest is taken without that line, so a later
fetch of unchanged data matches its pin. Re-fetching one batch gave the same digest.

## The USGS service behind v1 is closing

USGS shuts down `waterservices.usgs.gov` on **February 22, 2027**, after slowdowns and trial outages from
January ([USGS schedule](https://waterdata.usgs.gov/blog/wdfn-waterservices-degradation)). The v1 files do
not depend on it: they are committed here and copied to the public site. What ends is the ability to fetch the
v1 answers again.

On 2026-12-21 the pipeline's `capture` and `build` moved to the replacement, the
[USGS Water Data statistics API](https://api.waterdata.usgs.gov/statistics/v0/docs), which USGS labels beta. They
prepare the next version in a separate directory and refuse to overwrite v1. A build from the new API that day,
compared with v1:

| | Gauge-years |
|---|---|
| In both | 12,108 |
| Of those, further apart than rounding | 0 |
| Only in the new API | 103 |
| Only in v1 | 56 |

- **The 103 new years** are mostly older records: 53 for the Verdigris River at Independence (1896–1967), 26 for
  the Republican River near Hardy, Nebraska (1914–1957), and 10 for the South Fork Republican River near the state
  line (1946–1955). For one new year at each of these three gauges, the mean of the published daily values matched the
  statistic.
- **The 56 missing years** are a gap in the new API. 48 are Vermillion Creek near Wamego (06888000), where the
  new API has daily values only from June 2026 while the old service has them back to 1936. Six belong to three small
  gauges (06818494, 06818498, 06889992) whose series have no dates in the new API. Two are water year 2026 at
  06863500 and 06916600, which are no longer complete after USGS changed them.

**Do not publish a v2 that drops those years without saying so.** Run `compare` first. If Vermillion Creek is
still missing, either wait for USGS to load it or carry the v1 values forward and label them as v1.

## How to rebuild and check it

```bash
python pipelines/domains/hydrology/kansas_river_flow.py verify                                  # the committed v1
python pipelines/domains/hydrology/kansas_river_flow.py capture /tmp/kfm-raw-flow               # next version, about 30 seconds
python pipelines/domains/hydrology/kansas_river_flow.py build /tmp/kfm-raw-flow /tmp/kfm-flow-v2
python pipelines/domains/hydrology/kansas_river_flow.py compare /tmp/kfm-flow-v2                # against v1
```

`capture` writes the digest of each answer to `capture-manifest.json` beside the files. The digest covers the
values, not the bytes, so a recomputation by USGS that changes no value keeps it. When a new version is
published, commit that manifest with it. The new API gives more digits than the old one, which rounded to
three or four figures.

`verify` uses only the standard library. CI runs it through
`tests/pipelines/domains/hydrology/test_kansas_river_flow.py`. It checks that the files match
`sha256sums.txt`, that every row is a complete year with a non-negative flow, that every gauge is in
watersheds v1, and that the gauge summaries agree with the yearly rows. Two v1 builds from the same
inputs gave identical checksums.

## What it cannot tell you

- **A trend is not only weather.** Dams and reservoirs, irrigation, and groundwater pumping change the
  flow at many gauges. The fall of the Arkansas River in western Kansas follows the decline of the
  High Plains aquifer and upstream diversions, not rainfall alone.
- **Water years, not calendar years.** Water year 2026 runs from October 1, 2025 to September 30, 2026.
- **2026 is thin.** Only 44 gauges have an approved, complete 2026 so far, against 178 for 2025. Use
  2025 as the last full year.
- **Gaps are real gaps.** Years with any missing day are left out, not filled. A gauge that stopped and
  started again has holes in its record.
- **Means hide floods and droughts.** A yearly mean says nothing about the peak of a flood or the
  driest week. Peak flows are not in v1.
- **County is where the gauge sits.** The water comes from upstream, often from other counties and
  states. A gauge on a river that forms a county line can fall in the county across the river.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/hydrology/kansas-river-flow-v1.json`. Every source is a U.S. Government work in the
public domain, so no license limits reuse; cite USGS.

The manifest now has rights `APPROVED` and points to that decision. Like
[Kansas watersheds v1](kansas-watersheds.md#promotion), it still says `CANDIDATE` with audience `INTERNAL`, because
the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/hydrology/kansas-river-flow/v1/` and recorded
in `release/manifests/hydrology/kansas-river-flow-v1.published.json` with audience `PUBLIC` and state
`RELEASED`. The released files are identical to the promoted ones, and
`tools/validators/release/validate_published_release.py` checks that. Policy evaluation, review authentication and
signing are not set up, and the record says so.

## Rollback

Follow the same four steps as
[county history v1](../settlements-infrastructure/kansas-county-history.md#rollback): file a
`RollbackCard`, stop serving `v1`, keep the `v1` files as the record, and fix the problem in `v2`.
