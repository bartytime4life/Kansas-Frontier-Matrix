# Which map is older?

`/older-map` shows two old USGS topographic maps of the same Kansas place, and the visitor picks the older one. The rules are in `app/older-map.ts`.

- The 40 pairs, their dates and their notes are in `app/older-map-pairs.json`. Each note was written from looking at that pair.
- `scripts/prepare-older-map-images.py` cuts the pictures into `public/older-map/` from the USGS GeoTIFF scans. It lines both maps up on the same ground and evens out the paper color, which would otherwise give the answer away. Run it again after changing a pair, and delete pictures no pair uses.
- Dates are the USGS map dates. The [USGS list of historical maps](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/Metadata/historicaltopo.zip) (December 22, 2026) gives the same date for all 80 maps and lists no photo revision for any of them. The date printed on the scan was also read and matched for 76.
- Where USGS has several copies of an older map, a copy without the purple overprint was used, because that overprint adds later changes to the earlier map.
- Answers are kept in the visitor's browser under `kfm-older-map-v1`, as pair ids. Renaming a pair id loses its answer. If storage is blocked, the game still plays.
- The answer can be found in the page's code. It is a game, so nothing is hidden.
- The link picture and the result picture are described in [county-poster.md](county-poster.md#pictures-to-send).

The game does not use the Explorer's old map search (`/api/historical-topo`), so it works when that USGS service is down.
