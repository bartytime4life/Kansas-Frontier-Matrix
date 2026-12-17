# Kansas places v1 (copy)

A checksummed copy of Kansas Frontier Matrix release
`release:settlements-infrastructure:kansas-places:v1`, from the monorepo at
`data/processed/settlements-infrastructure/kansas-places/v1`. The county pages' Towns section is built from it by
`scripts/prepare-kansas-places.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `places.csv`, `place_population.csv`: 747 places the census counted from 1900 to 2020, from the Kansas
  Statistical Abstract table 2pop33 (Institute for Policy & Social Research, University of Kansas), located with
  the U.S. Census Bureau 2020 Gazetteer, plus 55 historical towns and military posts from USGS GNIS.
- `places.lpf.geojson`: the same places in the Linked Places format.
- `validation_report.json`: source digests, totals and known limits.

The census and GNIS sources are public domain. Do not edit these files by hand. Replace them with a new release
and rerun the script.
