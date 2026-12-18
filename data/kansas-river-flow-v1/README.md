# Kansas river flow v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:hydrology:kansas-river-flow:v1`, from the monorepo at
`data/processed/hydrology/kansas-river-flow/v1`. The river flow charts on the county pages and the Rivers layer of
`/kansas-through-time` are built from it by `scripts/prepare-kansas-river-flow.mjs`, which refuses files whose
sha256 differs from `sha256sums.txt`.

- `gauge_annual_flow.csv`: one row per USGS stream gauge and complete water year (October-September), 1896-2026:
  mean flow in cubic feet per second and the number of daily values behind it.
- `gauges.csv`: one row per gauge: name, county, drainage area, record span, number of complete years, and the
  median yearly flow over 1991-2020 where at least 20 of those years are complete.
- `validation_report.json`: counts and notes.

From the USGS NWIS statistics service, computed by USGS from approved daily values. U.S. Government work, public
domain. Do not edit these files by hand. Replace them with a new release and rerun the script.
