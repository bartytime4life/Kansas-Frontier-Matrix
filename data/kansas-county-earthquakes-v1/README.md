# Kansas county earthquake catalog v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:hazards:kansas-county-earthquakes:v1`, from the
monorepo at `data/processed/hazards/kansas-county-earthquakes/v1`. The county pages' Earthquakes section is built
from it by `scripts/prepare-kansas-county-earthquakes.mjs`, which refuses files whose sha256 differs from
`sha256sums.txt`.

- `county_earthquake_summary.csv`: one row per county with its earthquake count, counts at M2.5+, M3+ and M4+,
  counts before 2014 and from 2014 on, and its largest earthquake.
- `county_earthquakes.csv`: every earthquake located in a Kansas county, 1973-2025, with a link to its USGS page.
- `county_earthquakes_by_year.csv`: earthquakes per county per year.
- `validation_report.json`: counts at every step and source digests.

The earthquakes come from the USGS ANSS Comprehensive Earthquake Catalog (ComCat), a public domain U.S.
Government work. Do not edit these files by hand. Replace them with a new release and rerun the script.
