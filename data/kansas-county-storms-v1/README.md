# Kansas county storm history v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:hazards:kansas-county-storms:v1`, from the monorepo
at `data/processed/hazards/kansas-county-storms/v1`. The county pages' Storm history section is built from it by
`scripts/prepare-kansas-county-storms.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `county_storm_summary.csv`: one row per county with event counts by group, deaths, injuries, reported damage, the
  strongest rated tornado and FEMA declaration counts. Built from the 92,345 Kansas records in the NOAA NCEI Storm
  Events Database for 1950-2025.
- `county_storm_by_decade.csv`: the same records by county, decade and event group.
- `county_notable_events.csv`: up to five events per county with the most deaths, injuries or damage.
- `fema_declarations.csv`: every Kansas row of FEMA's OpenFEMA Disaster Declarations Summaries.
- `validation_report.json`: counts, coverage by era and known limits.

NOAA recorded only tornadoes in 1950-1954, and only tornadoes, thunderstorm wind and hail until 1995. Damage is in
nominal dollars. All sources are U.S. Government works in the public domain. Do not edit these files by hand. Replace
them with a new release and rerun the script.
