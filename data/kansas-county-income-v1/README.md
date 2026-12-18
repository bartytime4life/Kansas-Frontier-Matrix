# Kansas county income and poverty v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:settlements-infrastructure:kansas-county-income:v1`,
from the monorepo at `data/processed/settlements-infrastructure/kansas-county-income/v1`. The Income and poverty
section of the county pages and the Poverty layer of `/kansas-through-time` are built from it by
`scripts/prepare-kansas-county-income.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_income_years.csv`: one row per county and year: people in poverty (all ages, under 18, related children
  5 to 17) as counts and percents, and median household income in dollars of that year, each with its 90% interval.
- `kansas_income_years.csv`: the same figures for Kansas as a whole.
- `validation_report.json`: years, gaps and notes.

From the U.S. Census Bureau's Small Area Income and Poverty Estimates (SAIPE), 1993, 1995 and 1997–2024. Model-based
estimates, not counts. U.S. Government work, public domain. Do not edit these files by hand. Replace them with a new
release and rerun the script.
