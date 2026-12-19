# Kansas county population estimates v1 (copy)

A checksummed copy of Kansas Frontier Matrix release
`release:settlements-infrastructure:kansas-county-population-estimates:v1`, from the monorepo at
`data/processed/settlements-infrastructure/kansas-county-population-estimates/v1`. The Population year by year section
of the county pages and the Growth since 1980 layer of `/kansas-through-time` are built from it by
`scripts/prepare-kansas-county-population.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_population_years.csv`: every county in every year, 1980–2025, and the basis of the figure (the 1980 census
  count, intercensal July 1 estimates for 1981–2019, Vintage 2025 July 1 estimates for 2020–2025).
- `kansas_population_years.csv`: Kansas in each year.
- `county_components_years.csv`: births, deaths, migration and the residual per county, 2021–2025.
- `validation_report.json`: years, sources and notes.

From the U.S. Census Bureau's Population Estimates Program. U.S. Government work, public domain. Do not edit these
files by hand. Replace them with a new release and rerun the script.
