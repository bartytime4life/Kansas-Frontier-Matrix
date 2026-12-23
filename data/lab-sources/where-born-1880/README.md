# Birthplaces by county, 1880, inputs

Hand-transcribed from Table XIV, "Native and foreign-born population, by counties", in *Statistics of the Population of the
United States at the Tenth Census* (Washington, 1883), pp. 508–509. Federal census of June 1, 1880. Public domain.

- Main scan: https://www2.census.gov/library/publications/decennial/1880/vol-01-population/1880_v1-14.pdf (PDF pages 55–56).
- Second scan: Table XXXI of the *Compendium of the Tenth Census*, pp. 505–506, which reprints 13 of the 20 places,
  https://www2.census.gov/library/publications/decennial/1880/1880-compendium/1880b_p1-05.pdf (PDF pages 24–25).
- `birthplaces.csv`: one row per printed figure. A dotted line in the book has no row.
- `county_totals.csv`: all native-born and all foreign-born people in the county, from the same table.
- `state_totals.csv`: the Kansas rows of Tables X and XIII in the same volume (PDF pages 25–41). England and Wales, and Sweden
  and Norway, are printed separately there and added together here.

The book lists only ten states (Kansas and the nine other largest) and ten foreign places. Everyone else is in the county total only.

The main scan is a poor one: 0, 6 and 9 are easily confused. Every column now adds up to the printed state total. Three figures
could be settled only by the scan plus that total, because the *Compendium* leaves out Missouri and Tennessee: Missouri-born in
Cloud (556) and Franklin (868), and Tennessee-born in Cowley (393).
