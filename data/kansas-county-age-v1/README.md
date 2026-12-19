# Kansas county age profiles v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:settlements-infrastructure:kansas-county-age:v1`, from
the monorepo at `data/processed/settlements-infrastructure/kansas-county-age/v1`. The Ages section of the county
pages and the Age 65 and older layer of `/kansas-through-time` are built from it by
`scripts/prepare-kansas-county-age.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_age_sex_years.csv`: men and women in each five-year age group, every county, July 1 1990–2025.
- `kansas_age_sex_years.csv`: the same for Kansas, as the sum of its counties.
- `county_age_summary_years.csv`: per county and year, the population, people under 20, 20–64, 65 and older and 85
  and older, and the Census Bureau's published median age from 2010 (blank before).
- `validation_report.json`: years, age groups, sources and notes.

From the U.S. Census Bureau's Population Estimates Program. U.S. Government work, public domain. Do not edit these
files by hand. Replace them with a new release and rerun the script.
