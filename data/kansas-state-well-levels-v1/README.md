# Kansas state well levels v1

Winter depth to water after winter 2015, for wells that are also in `data/kansas-groundwater-levels-v1`. The federal
record stops covering the state after that winter. The Kansas Geological Survey (KGS) still measures, and its WIZARD
database holds the readings. Built by `scripts/prepare-state-well-levels.mjs`, which explains the rule.

- `state_wells.csv`: one row per well: how many winters are in both records and how closely they agree, its level in
  2011-2015, and its winters since.
- `state_winter_levels.csv`: one row per well and winter: depth to water in feet, and the number of readings behind it.
- `validation_report.json`: counts, source, terms and credit.

**Same wells only.** A well is used only if the two records share a winter and agree within a foot (the median gap). A
county's figure after 2015 is its 2011-2015 figure plus the median move of the same wells since then, and it needs at
least three of them. So neither a new source nor a new mix of wells can look like a change in the water.

Names of well owners and remarks about wells were left out.

Terms: https://www.kgs.ku.edu/General/copyright.html (read January 1, 2027). Required credit: The source of this
material is the Kansas Geological Survey website at http://www.kgs.ku.edu/. All Rights Reserved.

**Adding a winter.** WIZARD has no single file for the state. Pick three counties at a time on
https://geohydro.kgs.ku.edu/geohydro/wizard/, open the download page and save the water levels file. Join them into one
CSV with the columns the script names, and run it with the new last winter. Then run `prepare-kansas-groundwater.mjs`,
`prepare-farm-wells.mjs` and `prepare-light-table.mjs`. A winter's readings are usually complete by the end of February.
