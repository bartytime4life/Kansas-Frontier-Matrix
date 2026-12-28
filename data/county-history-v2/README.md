# Kansas county history v2 (copy)

A checksummed copy of Kansas Frontier Matrix release
`release:settlements-infrastructure:kansas-county-history:v2`, from the monorepo at
`data/processed/settlements-infrastructure/kansas-county-history/v2`. The county pages' History section is built
from it by `scripts/prepare-county-history.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_versions.csv`, `county_boundaries.geojson`: derived from the *Atlas of Historical County Boundaries:
  Kansas*, Dr. William M. Scholl Center for American History and Culture, The Newberry Library. The library
  [allows any lawful use](https://publications.newberry.org/ahcb/downloads/states.html), commercial or not, and says to ignore
  the old license inside its files. The Library of Congress [lists the atlas as CC0](https://www.loc.gov/item/2018487899/).
  Keep the credit to the library on every drawing made from them.
- `county_population.csv`: U.S. Census counts, 1860–2020, as tabulated in the Kansas Statistical Abstract
  (Institute for Policy & Social Research, University of Kansas).

Version 1 said the boundaries were not for commercial use, which was out of date. Version 2 has the same lines and numbers.
Version 1 stays at `/data/county-history/v1/`, exactly as it was released, so old links keep working.

Do not edit these files by hand. Replace them with a new release and rerun the script.
