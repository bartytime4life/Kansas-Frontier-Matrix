# Kansas county history v1 (copy)

A checksummed copy of Kansas Frontier Matrix release
`release:settlements-infrastructure:kansas-county-history:v1`, from the monorepo at
`data/processed/settlements-infrastructure/kansas-county-history/v1`. The county pages' History section is built
from it by `scripts/prepare-county-history.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_versions.csv`, `county_boundaries.geojson`: derived from the *Atlas of Historical County Boundaries:
  Kansas*, Dr. William M. Scholl Center for American History and Culture, The Newberry Library. Licensed
  [CC BY-NC-SA 2.5](https://creativecommons.org/licenses/by-nc-sa/2.5/); these copies and the drawings made
  from them carry the same license.
- `county_population.csv`: U.S. Census counts, 1860–2020, as tabulated in the Kansas Statistical Abstract
  (Institute for Policy & Social Research, University of Kansas).

Do not edit these files by hand. Replace them with a new release and rerun the script.
