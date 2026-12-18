# Kansas groundwater levels v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:hydrology:kansas-groundwater-levels:v1`, from the
monorepo at `data/processed/hydrology/kansas-groundwater-levels/v1`. The groundwater section of the county pages and
the Groundwater layer of `/kansas-through-time` are built from it by `scripts/prepare-kansas-groundwater.mjs`, which
refuses files whose sha256 differs from `sha256sums.txt`.

- `winter_levels.csv`: one row per USGS well and winter (December-March, named by the year it ends): the median
  approved static depth to water below land surface, in feet, and the number of readings behind it.
- `wells.csv`: one row per well: name, county, location, well depth, winters measured, and, where it was measured in
  at least 3 winters of 1961-1970, its reference depth and the change in depth from it to its last winter.
- `validation_report.json`: counts, the winters with statewide coverage (1961-2015) and notes.

From the USGS Water Data API field measurements, including readings by Kansas state agencies that USGS stores.
U.S. Government work, public domain. Do not edit these files by hand. Replace them with a new release and rerun the
script.
