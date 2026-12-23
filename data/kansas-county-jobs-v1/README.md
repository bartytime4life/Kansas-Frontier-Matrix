# Kansas county jobs by industry v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:settlements-infrastructure:kansas-county-jobs:v1`, from
the monorepo at `data/processed/settlements-infrastructure/kansas-county-jobs/v1`. The Jobs section of the county
pages and the Jobs layer of `/kansas-through-time` are built from it by `scripts/prepare-kansas-county-jobs.mjs`,
which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_sector_years.csv`: for each county and year, 1998–2023, a `total` row and one row per published NAICS
  sector: establishments, paid employees in mid-March, the Census Bureau's range where employees were withheld,
  annual payroll in thousands of dollars, and the noise flag.
- `sectors.csv`: NAICS sector codes and names.
- `validation_report.json`: years, row counts and notes.

From the U.S. Census Bureau's County Business Patterns. U.S. Government work, public domain. Do not edit these files
by hand. Replace them with a new release and rerun the script.
