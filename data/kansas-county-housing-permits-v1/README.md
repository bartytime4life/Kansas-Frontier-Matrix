# Kansas county building permits v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:settlements-infrastructure:kansas-county-housing-permits:v1`,
from the monorepo at `data/processed/settlements-infrastructure/kansas-county-housing-permits/v1`. The New homes
section of the county pages and the New homes layer of `/kansas-through-time` are built from it by
`scripts/prepare-kansas-county-housing.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_permit_years.csv`: for each county and year, 1990–2025, with a reporting permit place: buildings and new
  housing units authorized in one-unit, two-unit, three-and-four-unit and five-or-more-unit buildings, total units,
  value, and the reported-only units and value. A county-year with no row had no permit data, which is not zero.
- `validation_report.json`: years, counties reporting each year, units each year and notes.

From the U.S. Census Bureau's Building Permits Survey. U.S. Government work, public domain. Do not edit these files
by hand. Replace them with a new release and rerun the script.
