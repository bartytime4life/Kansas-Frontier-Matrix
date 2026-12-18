# Kansas county climate history v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:atmosphere:kansas-county-climate:v1`, from the
monorepo at `data/processed/atmosphere/kansas-county-climate/v1`. The county pages' Climate section, the
`/counties` climate measures and the climate layers of `/kansas-through-time` are built from it by
`scripts/prepare-kansas-county-climate.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_climate_annual.csv`: one row per county and year, 1895-2025: annual, summer (June-August) and daily-high
  mean temperature (deg F), total precipitation (inches), and the annual mean and lowest monthly Palmer Drought
  Severity Index.
- `county_climate_normals.csv`: 1991-2020 monthly means per county.
- `validation_report.json`: periods, extremes and notes.

From NOAA NCEI's nClimDiv county database (edition 2026-12-07). The values are NOAA's gridded, bias-adjusted county
estimates, not station readings. U.S. Government work, public domain. Do not edit these files by hand. Replace them
with a new release and rerun the script.
