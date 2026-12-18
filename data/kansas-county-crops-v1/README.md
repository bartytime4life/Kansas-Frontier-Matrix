# Kansas county crops v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:agriculture:kansas-county-crops:v1`, from the monorepo
at `data/processed/agriculture/kansas-county-crops/v1`. The Crops section of the county pages and the Wheat and Corn
layers of `/kansas-through-time` are built from it by `scripts/prepare-kansas-county-crops.mjs`, which refuses files
whose sha256 differs from `sha256sums.txt`.

- `county_crop_years.csv`: one row per county, crop (winter wheat, corn, sorghum, soybeans) and year with at least one
  figure: planted and harvested acres, production in bushels, yield in bushels per harvested acre, and irrigated
  harvested acres and yield where NASS published them. A blank is a figure NASS did not publish for that county.
- `validation_report.json`: counts per crop, the NASS series behind each column, and notes.

From USDA NASS Quick Stats county survey estimates (bulk crops file of 2026-12-18). U.S. Government work, public
domain. Do not edit these files by hand. Replace them with a new release and rerun the script.
