# Flint Hills fires, inputs

Neither file is kept here. Both were downloaded on December 23, 2026.

- `prairie_perims_DD.zip` (71 MB), Prairie Fire Assessment of Burned Areas Boundaries, version 12.0, from
  https://www.sciencebase.gov/catalog/item/63b62140d34e92aad3cacaaf (https://doi.org/10.5066/P97UMU6K).
  SHA-256 `028a3ae68b4323a0fe4b8e143a6f518ed3fc89962fc96ac464d4200bb218faf4`. U.S. public domain; the metadata asks for acknowledgement.
- `cb_2023_us_county_500k.zip`, U.S. Census Bureau, from https://www2.census.gov/geo/tiger/GENZ2023/shp/.
  SHA-256 `99d6597b1fc7767deef62e01d28d8b5dcbd578e151855f7dc0d173cbf5bf0868`.

Unpack each into its own folder, then run
`python3 scripts/prepare-flint-hills-fires.py PERIMETERS_DIR COUNTIES_DIR` (needs geopandas, rasterio and Pillow; about 40 seconds).
