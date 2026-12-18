# Kansas county farm profile v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:agriculture:kansas-county-farms:v1`, from the monorepo
at `data/processed/agriculture/kansas-county-farms/v1`. The county pages' Farms section is built from it by
`scripts/prepare-kansas-county-farms.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_farms.csv`: one row per county with its 2022 Census of Agriculture farms, land in farms, harvested acres
  and crop and livestock sales, and the percent of land in farms for 2002-2022. From the Kansas Statistical Abstract
  (KU Institute for Policy & Social Research), compiled from USDA NASS figures.
- `validation_report.json`: state totals, withheld values and notes.

USDA NASS figures are public domain. Do not edit these files by hand. Replace them with a new release and rerun the
script.
