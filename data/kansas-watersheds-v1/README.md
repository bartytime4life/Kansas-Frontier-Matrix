# Kansas watersheds v1 (copy)

A checksummed copy of Kansas Frontier Matrix release `release:hydrology:kansas-watersheds:v1`, from the monorepo
at `data/processed/hydrology/kansas-watersheds/v1`. The county pages' Watersheds and stream gauges section is built
from it by `scripts/prepare-kansas-watersheds.mjs`, which refuses files whose sha256 differs from `sha256sums.txt`.

- `watersheds.csv`, `watersheds.geojson`: the 2,057 HUC12 watersheds that touch Kansas, from the USGS and USDA NRCS
  Watershed Boundary Dataset. The polygons are simplified for display.
- `gauges.csv`: the 367 Kansas stream gauges that have reported daily mean discharge, from the USGS National Water
  Information System, with their period of record as of 2026-12-17.
- `validation_report.json`: source digests, counts and known limits.

All sources are U.S. Government works in the public domain. Do not edit these files by hand. Replace them with a new
release and rerun the script.
