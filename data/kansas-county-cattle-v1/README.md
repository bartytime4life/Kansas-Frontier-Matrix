# Kansas county cattle v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:agriculture:kansas-county-cattle:v1`, from the monorepo
at `data/processed/agriculture/kansas-county-cattle/v1`. The Cattle section of the county pages and the Cattle layer
of `/kansas-through-time` are built from it by `scripts/prepare-kansas-county-cattle.mjs`, which refuses files whose
sha256 differs from `sha256sums.txt`.

- `county_cattle_years.csv`: one row per county and year with at least one figure: all cattle and calves, beef cows,
  milk cows and cattle on feed on January 1, in head. A blank is a figure NASS did not publish for that county.
- `validation_report.json`: counts per series, the NASS series behind each column, and notes.

From USDA NASS Quick Stats county survey estimates (bulk animals and products file of 2026-12-18). U.S. Government
work, public domain. Do not edit these files by hand. Replace them with a new release and rerun the script.
