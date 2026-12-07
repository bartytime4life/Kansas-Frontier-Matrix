# NOAA satellite products

Satellite observations offers GeoColor, Infrared, Water vapor and True color in
the welcome preview and Explorer layer controls. A choice made on the welcome
carries into Open this map. Only the selected product loads, and switching clears
the prior image immediately. Superseded responses cannot draw under a new label.

The products follow NOAA's [Earth in Real-Time](https://www.nesdis.noaa.gov/imagery/satellite-maps/earth-real-time)
map, including its scene configuration (ArcGIS item
`fcd711bfb5e44948b9cea0e8afc9baea`, read on 2026-12-07):

| Product | Fixed NOAA service | Time contract |
| --- | --- | --- |
| GeoColor | NESDIS `ABIGC_Last_24hr/ImageServer` | GOES East rolling 24-hour catalog; exact start/end times and locked raster ID |
| Infrared | NESDIS `ABI13_Last_24hr/ImageServer` | GOES East Band 13; exact start/end times and locked raster ID |
| Water vapor | NESDIS `ABI10_Last_24hr/ImageServer` | GOES East Band 10; exact start/end times and locked raster ID |
| True color | NNVL `TRUE/TRUE_current/ImageServer/tile/{z}/{y}/{x}` | Official daily-composite cache; image date and scan time unavailable |

GeoColor's former `MERGEDGC_Last_24hr` service is no longer advertised by the
live NESDIS service directory. The checked GOES East GeoColor archive covers
Kansas. All three GOES products keep their own source times, bounded frame lists
and 90-minute freshness rule. The separately labeled nowCOAST visible fallback
remains exclusive to GeoColor. A failed infrared or water-vapor request never
substitutes visible or GeoColor imagery.

True color requires a distinct contract. NOAA's map uses its cached tile endpoint.
On 2026-12-07, the raw catalog returned `TRUE.daily.20240624.color`, while
`exportImage` produced a checkerboard and the cached tiles showed imagery.
That catalog name therefore does not verify the cached image's date. The adapter
checks the fixed service's Web Mercator tile metadata, supplies null observation
and validity times, and marks freshness `unknown`. The UI says **image date
unavailable**. `checkedAt`/`retrievedAt` describes service retrieval only. True
color has one provider image, no historical-frame slider or claim of live timing.
The cache may update independently; its pixels cannot be pinned to an observation.

Unknown products are rejected before any upstream request. The client verifies
product/source/frame agreement. NOAA imagery remains external informational
context, not a warning, forecast, surface measurement, fire or smoke finding,
source admission, or KFM EvidenceBundle. Water vapor is atmospheric context,
not a surface-humidity measurement.
