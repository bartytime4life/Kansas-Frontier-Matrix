<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/atmosphere/kansas-county-climate
title: Kansas county climate history v1 — dataset card
type: dataset-card
version: v1.0
status: released on 2026-12-22; promoted by the project owner on 2026-12-18; shown on the public county pages
owners: ["project-owner"]
created: 2026-12-18
updated: 2026-12-23
policy_label: public
current_path: docs/domains/atmosphere/kansas-county-climate.md
owning_root: docs/
responsibility: what the Kansas county climate history release contains, where it came from, how it was checked, what it cannot tell you, and how to pull it back
truth_posture: confirmed by the pipeline verify command for every number below; promotion recorded by the project owner
related:
  - docs/domains/settlements-infrastructure/kansas-county-history.md
  - pipelines/domains/atmosphere/kansas_county_climate.py
  - release/manifests/atmosphere/kansas-county-climate-v1.json
[/KFM_META_BLOCK_V2] -->

# Kansas county climate history v1

The first atmosphere release. It answers, for every Kansas county and every year from 1895 to 2025:
**how warm was it, how much rain fell, and how dry was the ground**, using NOAA's county climate
database (nClimDiv).

**Status:** released on December 22, 2026, in [`data/published/`](../../../data/published/atmosphere/kansas-county-climate/v1/) with a [release record](../../../release/manifests/atmosphere/kansas-county-climate-v1.published.json). The project owner approved the release on 2026-12-18. The county pages, the county atlas and the Kansas through time explorer on the public site use a checksummed copy of these files (see [Promotion](#promotion)).

## What is in it

Files in `data/processed/atmosphere/kansas-county-climate/v1/`:

| File | What it holds | Size |
|---|---|---|
| `county_climate_annual.csv` | One row per current county and year, 1895–2025: annual mean temperature, summer (June–August) mean temperature, mean daily high, total precipitation, and the annual mean and lowest monthly Palmer Drought Severity Index | 740 KB |
| `county_climate_normals.csv` | One row per county and month: 1991–2020 means of the same measures | 48 KB |
| `validation_report.json` | Row counts, periods, mean-of-counties figures, the extremes, and notes | 2 KB |
| `sha256sums.txt` | SHA-256 of the three files above | |

Figures as built on 2026-12-18 (mean of the 105 counties, unweighted):

| | |
|---|---|
| Mean temperature, 1901–2000 → 1991–2020 | 54.2 °F → 55.1 °F |
| Mean precipitation, 1901–2000 → 1991–2020 | 28.0 in → 29.9 in |
| Warmest year | 2012 (58.3 °F), then 2024, 1934, 1954, 2016 |
| Driest year | 1956 (16.2 in), then 1966, 1936 |
| Lowest annual mean drought index | 1956, then 1934, 1954, 1955, 1937 |
| Hottest county summer | Sumner County, 1934 (86.2 °F June–August mean) |
| Driest county year | Grant County, 1956 (6.31 in) |
| Wettest county year | Crawford County, 2019 (66.51 in) |

## Where it came from

| Source | Element | Pinned sha256 |
|---|---|---|
| [nClimDiv county average temperature](https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current/climdiv-tmpccy-v1.0.0-20261207) | 02 | `69183a44…` |
| [nClimDiv county maximum temperature](https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current/climdiv-tmaxcy-v1.0.0-20261207) | 27 | `1d729201…` |
| [nClimDiv county precipitation](https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current/climdiv-pcpncy-v1.0.0-20261207) | 01 | `88a1bd85…` |
| [nClimDiv county Palmer Drought Severity Index](https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current/climdiv-pdsicy-v1.0.0-20261207) | 05 | `ac305bee…` |

Publisher: NOAA National Centers for Environmental Information. U.S. Government work, public domain.
Cite as: Vose, R. S., et al. (2014), *NOAA Monthly U.S. Climate Divisional Database (NClimDiv)*,
doi:10.7289/V5M32STR. The full URLs, sizes and digests are in
`data/raw/atmosphere/kansas-county-climate/capture-manifest.json`. The raw files (about 40 MB each, every
U.S. county) are not stored in git.

The build keeps nClimDiv state code 14 (Kansas; NOAA's own alphabetical code, not FIPS 20), turns the
county codes into FIPS codes, and matches them to the 105 current counties in
[county history v1](../settlements-infrastructure/kansas-county-history.md). It stops at 2025 because
the 2026 values are not complete.

## How the values were made

nClimDiv county values are **modelled estimates, not station readings.** NOAA takes daily station
records from GHCN-Daily, mostly the volunteer Cooperative Observer network, removes bad readings, and
adjusts temperatures for known changes in observation time, instruments and station moves. It then
interpolates the stations onto a grid of about 5 km and averages the grid over each county (Vose et al.
2014, doi:10.1175/JAMC-D-13-0248.1). Early decades had far fewer stations, so values before about 1930
lean more on interpolation.

The annual values are computed here from NOAA's twelve monthly values: means for temperature and the
drought index, the sum for precipitation, and June–August for the summer mean.

## How to rebuild and check it

```bash
mkdir -p /tmp/kfm-raw-climate && cd /tmp/kfm-raw-climate
for f in tmpccy tmaxcy pcpncy pdsicy; do
  curl -fLO "https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current/climdiv-$f-v1.0.0-20261207"
done
cd -
python pipelines/domains/atmosphere/kansas_county_climate.py capture /tmp/kfm-raw-climate
python pipelines/domains/atmosphere/kansas_county_climate.py build /tmp/kfm-raw-climate
python pipelines/domains/atmosphere/kansas_county_climate.py verify
```

All three use only the standard library, and none of them touches the network: Atmosphere pipeline stages
must not import network libraries (`tests/domains/atmosphere/test_dryrun_no_live_fetch.py`), so the download is
a separate step. `capture` only checks the files against their pinned digests. CI runs `verify` through
`tests/pipelines/domains/atmosphere/test_kansas_county_climate.py`. It checks:

- the files match `sha256sums.txt`;
- there is one row per current county and year, and twelve months per county, named as in county history;
- temperatures, precipitation and the drought index are in plausible ranges and in order (summer and
  daily-high means above the annual mean, the lowest drought index at or below the mean);
- the twelve monthly precipitation normals add up to the 1991–2020 annual mean.

The build also refuses any missing month inside 1895–2025 and any value outside Kansas-plausible bounds.
Two clean builds from the same inputs gave identical checksums on 2026-12-18. The build receipt is
`data/processed/atmosphere/kansas-county-climate/build-receipt.json`.

## What it cannot tell you

- **It is not a thermometer reading.** A county value is an area average of a gridded estimate. A single
  town's weather station can differ by a degree or more.
- **Early years are thinner.** Fewer stations reported before about 1930, so county-to-county detail
  then is smoother than it looks.
- **The latest years will change.** NOAA revises the two most recent calendar years every month, and
  re-runs the whole record when the dataset version changes. This release is the 2026-12-07 edition.
- **The drought index is one index.** PDSI tracks long-term soil moisture balance. It is slow to show
  short, sharp dry spells.
- **No statewide series.** Mean-of-counties figures above weight every county equally. NOAA's own
  statewide series is area-weighted and is not part of this release.

## Promotion

The project owner approved promotion on 2026-12-18. The decision is recorded in
`release/promotion_decisions/atmosphere/kansas-county-climate-v1.json`. The data are U.S. Government work in the
public domain, cited as above.

The manifest now has rights `APPROVED` and points to that decision. Like
[county history v1](../settlements-infrastructure/kansas-county-history.md#promotion), it still says
`CANDIDATE` with audience `INTERNAL`, because the release-manifest contract is fixture-only.

That changed on 2026-12-22 under [ADR-0052](../../adr/ADR-0052-verified-byte-release-into-data-published.md). The candidate
record stays as it is. v1 is now released in `data/published/atmosphere/kansas-county-climate/v1/` and recorded
in `release/manifests/atmosphere/kansas-county-climate-v1.published.json` with audience `PUBLIC` and state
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
