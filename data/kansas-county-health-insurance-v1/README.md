# Kansas county health insurance v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:settlements-infrastructure:kansas-county-health-insurance:v1`,
from the monorepo at `data/processed/settlements-infrastructure/kansas-county-health-insurance/v1`. The Health
insurance section of the county pages and the Uninsured layer of `/kansas-through-time` are built from it by
`scripts/prepare-kansas-county-insurance.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_insurance_years.csv`: for each county (and Kansas as `20000`), year 2008–2024, age group (under 65, under
  19, 18 to 64) and income group (all incomes, at or below 200% and at or below 138% of the poverty line): people,
  uninsured and percent uninsured, each with its 90% margin of error.
- `validation_report.json`: years, groups, the Kansas rate each year and notes.

From the U.S. Census Bureau's Small Area Health Insurance Estimates (SAHIE). U.S. Government work, public domain. Do
not edit these files by hand. Replace them with a new release and rerun the script.
