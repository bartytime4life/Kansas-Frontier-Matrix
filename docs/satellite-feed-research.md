# Satellite feeds for KFM

Research checked December 7, 2026, before implementation. See [Satellite library](satellite-library.md) for the resulting application behavior and [verification record](satellite-source-verification.json) for source probes.

NASA GIBS is the most practical expansion route. Its public Web Mercator service advertised **1,337 imagery layers**. This review checked **34 layers: 33 addition candidates and one existing KFM soil-moisture layer**. It made **118 small tile requests** over central Kansas and received decodable image responses for all 34 initial requests. **33 layers produced varying visible pixels at a sampled advertised or earlier time.** The snow sample remained empty. These checks establish response behavior, not scientific validation, statewide completeness, or browser integration.

## Best additions

| Addition | What users would see | Suggested place |
| --- | --- | --- |
| Dated VIIRS true color and false color | Daily regional landscapes; snow, smoke and vegetation contrast | Satellite observations |
| GOES dust, fire temperature and air masses | Animated weather and environmental RGB composites | Satellite observations / Weather |
| HLS Landsat and Sentinel imagery | Dated 30 m views of fields, cities and reservoir shores | Satellite observations / Compare dates |
| Rolling NDVI and EVI | Crop and grassland green-up and seasonal browning | Vegetation |
| Day and night land-surface temperature | Surface heating and nighttime cooling | Heat |
| SMAP L3 retrieval and freeze/thaw | Broad satellite-derived wet/dry and frozen/thawed soil patterns, complementing existing L4 model views | Soil and drought |
| OPERA optical/radar surface water | Changing water extent at 30 m | Water |
| OPERA vegetation disturbance | Candidate persistent vegetation loss at 30 m | Land change |
| TEMPO NO2, formaldehyde, ozone and aerosol index | Daytime atmospheric chemistry animations | Air |
| MAIAC aerosol optical depth | Regional haze, smoke and dust context | Air |
| IMERG precipitation | Half-hourly satellite rainfall estimates | Rainfall |
| Daily VIIRS nighttime radiance | Cities and illuminated land at night | Night |

This is a recommended sequence, not a requirement to put every product in one menu. Keep the four existing NOAA choices easy to reach; add groups for Weather, Imagery, Vegetation, Heat, Water, Air, Soil and Night. Use a date scrubber and before/after comparison for daily and historical layers, and animation controls for rapid weather layers.

## Existing KFM coverage

The reviewed source already includes NOAA HMS smoke, VIIRS thermal-detection raster/points, a NOAA lightning-density service, NASA lightning climatology, MODIS event imagery, NLCD land cover, USDA cropland, and SMAP L4 surface/root-zone moisture plus uncertainty views. Reuse the existing L4 control; the root-zone layer is included here as a checked reference, not a new feed. Landsat/Sentinel and other Earth Engine datasets also have discovery recipes and reviewed-imagery workflows. These are separate from a current dated imagery feed. New RGB composites and newly selected products should complement those sources, with clear provenance.

## What the checks revealed

- Today’s global catalog default can be blank in Kansas before acquisition or processing. Both NOAA-20 and NOAA-21 true color returned one-color tiles for December 7; December 6 returned imagery. A recent local observation should retain its actual date.
- HLS and OPERA are acquisition-based. Their December 5 sample covered only part of the test tile; older requests exposed other swaths. A daily index does not promise a new statewide image every day.
- TEMPO’s earliest December 7 scan was empty in the Kansas sample. Advertised December 6 daytime scans produced data. Select advertised UTC times and retain daylight/cloud/QA limits.
- SMAP L3 had very little usable coverage in the December 4 sample and much more on December 3. SMAP L4 offers more spatial continuity but is a model analysis.
- The simple `VIIRS_Black_Marble` layer defaults to **2016**; use the separate daily radiance product for recent night scenes.
- The selected GRACE GIBS visualization defaults to **July 2022** and advertises inconsistent ranges, including one with its end before its start. It is useful as an archive, not current groundwater monitoring. The implementation excludes invalid ranges, reports a partial catalog, and caps offered dates at the provider default.
- Snow’s empty sample cannot establish snow-free conditions. Investigate the legend, masking and a known snow event before enabling it.
- Successful earlier probes included `Access-Control-Allow-Origin: *`. App-level request handling and map rendering still require implementation checks.
- NOAA's satellite-map ArcGIS directory was also checked. Its root advertises variants of GeoColor, infrared Band 13 and water-vapor Band 10; the broader RGB choices are available through NASA GIBS or NOAA STAR rather than new products in that same root directory.

## Integration contract

Use NASA’s [public WMTS/WMS documentation](https://nasa-gibs.github.io/gibs-api-docs/access-basics/). Each selected record in the application catalog and `satellite-source-verification.json` includes its exact layer ID, tile template, maximum tile zoom, metadata URL, color-map URL when supplied, advertised time ranges, sampled actual time and preview link.

1. Use EPSG:3857 tiles and the per-layer format/matrix set; WMTS URL order is `{z}/{y}/{x}`. The verified tiles are 256 × 256 pixels. Tile zoom and grid posting do not establish native sensor detail.
2. Resolve explicitly advertised dates/times. Read `Layer-Time-Actual` and `Layer-Identifier-Actual` from server-side responses; the `best` endpoint may select NRT or standard versions. Retain processing identity.
3. Distinguish an observation instant, a daily collection of swaths, a rolling/composite period and a fixed historical mosaic. Keep retrieval time separate from observation time. Do not label every product live.
4. Keep missing/transparent coverage visible as unavailable. Bounded earlier-date choices can be offered with their true dates; do not silently substitute products or mosaic different dates as a single observation.
5. Show provider, date/period, units or class legend, grid/footprint, processing maturity and limitations. Preserve NASA GIBS and underlying dataset attribution. Obtain original science data and QA flags for calculations; rendered colors are browse imagery.
6. Add independently selectable overlays and a base imagery choice. Vegetation, soil, air and water layers need legends and opacity controls. Product changes should clear old images and reject late requests, as in the existing NOAA selector.

GIBS image probes used no API key or account. This does not imply that original HLS/OPERA/SMAP science-file downloads use the same access path. For example, the [HLS download service](https://hls.gsfc.nasa.gov/data-access-and-tools/) uses Earthdata Login. No Earth Engine activation, credentials or storage bindings were changed.

## Selected map layers

The sample dates below are the dates actually requested/returned during this review. They are examples, not a permanently current feed. The verification record retains initial probe results and earlier nonempty examples.

### Weather

**Air masses** — wave 1.

- ID: `GOES-East_ABI_Air_Mass`
- Sampling: ABI multispectral; kilometer scale. Cadence: 10-minute GIBS images.
- Use: Animate large-scale air masses, dry intrusions and storm environment.
- Limit: Color-enhanced atmospheric interpretation; not a surface air-temperature map.
- Sample: 2026-12-07T15:20:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=GOES-East_ABI_Air_Mass&t=2026-12-07T15%3A20%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/GOES-East_ABI_Air_Mass.json) · [Provider reference](https://www.star.nesdis.noaa.gov/GOES/conus.php?sat=G19)

**Blowing dust** — wave 1.

- ID: `GOES-East_ABI_Dust`
- Sampling: ABI multispectral; kilometer scale. Cadence: 10-minute GIBS images.
- Use: Show dust plumes crossing western Kansas and the Plains.
- Limit: Clouds can obscure dust; colors do not measure ground visibility or dust concentration.
- Sample: 2026-12-07T15:10:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=GOES-East_ABI_Dust&t=2026-12-07T15%3A10%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/GOES-East_ABI_Dust.json) · [Provider reference](https://www.star.nesdis.noaa.gov/GOES/documents/QuickGuide_Dust_RGB.pdf)

**Fire temperature RGB** — wave 1.

- ID: `GOES-East_ABI_FireTemp`
- Sampling: ABI multispectral; kilometer scale. Cadence: 10-minute GIBS images.
- Use: Show hot fire pixels in animated regional context.
- Limit: An enhanced hot-spot composite is not a wildfire perimeter or a thermometer for individual flames.
- Sample: 2026-12-07T15:10:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=GOES-East_ABI_FireTemp&t=2026-12-07T15%3A10%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/GOES-East_ABI_FireTemp.json) · [Provider reference](https://www.star.nesdis.noaa.gov/GOES/documents/QuickGuide_Fire_Temperature_RGB.pdf)

### Imagery

**Daily true color · NOAA-20** — wave 1.

- ID: `VIIRS_NOAA20_CorrectedReflectance_TrueColor`
- Sampling: 375/750 m input bands; 250 m visualization matrix. Cadence: Daily daytime swaths.
- Use: Provide explicitly dated regional landscapes, clouds, smoke and snow.
- Limit: Daily imagery combines swaths and may be cloudy or incomplete; matrix spacing is not physical sensor resolution.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_CorrectedReflectance_TrueColor&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_CorrectedReflectance_TrueColor.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)

**Daily true color · NOAA-21** — wave 2.

- ID: `VIIRS_NOAA21_CorrectedReflectance_TrueColor`
- Sampling: 375/750 m input bands; 250 m visualization matrix. Cadence: Daily daytime swaths.
- Use: Offer a second polar-orbiting view and complementary overpass coverage.
- Limit: Retain the NOAA-21 identity and date; do not silently substitute it for NOAA-20.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA21_CorrectedReflectance_TrueColor&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA21_CorrectedReflectance_TrueColor.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)

**False color · vegetation and burn contrast** — wave 1.

- ID: `VIIRS_NOAA20_CorrectedReflectance_BandsM11-I2-I1`
- Sampling: 375/750 m mixed input bands. Cadence: Daily daytime swaths.
- Use: Make vegetation, bare soil and burn contrast easier to distinguish.
- Limit: Interpretive RGB; a dark patch is not by itself a confirmed fire scar or land-use change.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_CorrectedReflectance_BandsM11-I2-I1&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_CorrectedReflectance_BandsM11-I2-I1.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)

**False color · snow and cloud contrast** — wave 1.

- ID: `VIIRS_NOAA20_CorrectedReflectance_BandsM3-I3-M11`
- Sampling: 375/750 m mixed input bands. Cadence: Daily daytime swaths.
- Use: Separate snow/ice and clouds using visible and shortwave infrared contrasts.
- Limit: Use a product-specific color key; not an independent snow-depth measurement.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_CorrectedReflectance_BandsM3-I3-M11&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_CorrectedReflectance_BandsM3-I3-M11.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)

**Landsat 8/9 landscape imagery · HLS L30** — wave 1.

- ID: `HLS_L30_Nadir_BRDF_Adjusted_Reflectance`
- Sampling: 30 m harmonized grid. Cadence: Scene-based; combined HLS revisits about 2–3 days; typical processing delay 2–3 days.
- Use: Inspect reservoir shores, field patterns, urban growth and dated landscape changes.
- Limit: Not every location has a clear observation every 2–3 days. GIBS browse imagery is rendered RGB; use original QA and bands for calculations.
- Sample: 2026-11-30T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=HLS_L30_Nadir_BRDF_Adjusted_Reflectance&t=2026-11-30T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/HLS_L30_Nadir_BRDF_Adjusted_Reflectance.json) · [Provider reference](https://hls.gsfc.nasa.gov/data-products/)

**Sentinel-2 landscape imagery · HLS S30** — wave 1.

- ID: `HLS_S30_Nadir_BRDF_Adjusted_Reflectance`
- Sampling: 30 m harmonized grid. Cadence: Scene-based; combined HLS revisits about 2–3 days; typical processing delay 2–3 days.
- Use: Complement Landsat coverage with a separate, dated Sentinel-derived stream.
- Limit: This HLS stream is 30 m; it is not native Sentinel-2 10 m imagery. Preserve cloudy and missing areas.
- Sample: 2026-12-04T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=HLS_S30_Nadir_BRDF_Adjusted_Reflectance&t=2026-12-04T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/HLS_S30_Nadir_BRDF_Adjusted_Reflectance.json) · [Provider reference](https://hls.gsfc.nasa.gov/data-products/)

**Radar landscape texture · Sentinel-1** — wave 2.

- ID: `OPERA_L2_Radiometric_Terrain_Corrected_SAR_Sentinel-1`
- Sampling: 30 m processed grid. Cadence: Scene-based; multi-day.
- Use: Show radar backscatter and changes in water, crops and surface texture, including at night.
- Limit: False-color radar is not a photograph. Compare like geometry and polarization; speckle and moisture can alter appearance.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=OPERA_L2_Radiometric_Terrain_Corrected_SAR_Sentinel-1&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/OPERA_L2_Radiometric_Terrain_Corrected_SAR_Sentinel-1.json) · [Provider reference](https://www.jpl.nasa.gov/go/opera/products/)

### Water

**Changing surface water · optical** — wave 1.

- ID: `OPERA_L3_Dynamic_Surface_Water_Extent-HLS`
- Sampling: 30 m grid. Cadence: Scene-based; daily service index, cloud dependent.
- Use: Map changing lake shorelines, reservoirs and surface-water extent.
- Limit: Water classification is not flood depth, flow, or an official flood boundary. Product record start differs among versions; read the actual granule metadata.
- Sample: 2026-12-04T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=OPERA_L3_Dynamic_Surface_Water_Extent-HLS&t=2026-12-04T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/OPERA_L3_Dynamic_Surface_Water_Extent-HLS.json) · [Provider reference](https://www.jpl.nasa.gov/go/opera/products/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/OPERA_Dynamic_Surface_Water_Extent.xml)

**Changing surface water · radar** — wave 2.

- ID: `OPERA_L3_Dynamic_Surface_Water_Extent-Sentinel-1`
- Sampling: 30 m grid. Cadence: Sentinel-1 acquisitions; daily service index.
- Use: Complement optical maps when clouds obscure lakes and flooding.
- Limit: Radar is less affected by clouds, but shadows, vegetation, rough water and urban surfaces can complicate classifications.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=OPERA_L3_Dynamic_Surface_Water_Extent-Sentinel-1&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/OPERA_L3_Dynamic_Surface_Water_Extent-Sentinel-1.json) · [Provider reference](https://www.jpl.nasa.gov/go/opera/products/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/OPERA_Dynamic_Surface_Water_Extent_S1.xml)

**Satellite flood detection · 3-day window** — wave 2.

- ID: `VIIRS_Combined_Flood_3-Day`
- Sampling: 250 m product grid. Cadence: Daily, combining a 3-day observation window.
- Use: Show regional candidate inundation and compare it with optical and radar water maps.
- Limit: Multi-day classification with cloud, shadow and terrain limits. It is not flood depth or a current official warning.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_Combined_Flood_3-Day&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_Combined_Flood_3-Day.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_Flood.xml)

**Total water storage · historical GRACE view** — wave 3.

- ID: `GRACE_Tellus_Liquid_Water_Equivalent_Thickness_Mascon_CRI`
- Sampling: Large regional mascons; map grid does not imply local resolution. Cadence: Monthly archive; this GIBS layer defaults to July 2022.
- Use: Explain large-scale total terrestrial water-storage anomalies.
- Limit: This specific imagery feed is stale for current monitoring. Total water storage includes more than groundwater; never treat it as a local aquifer or well measurement.
- Sample: 2022-07-01T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=GRACE_Tellus_Liquid_Water_Equivalent_Thickness_Mascon_CRI&t=2022-07-01T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/GRACE_Tellus_Liquid_Water_Equivalent_Thickness_Mascon_CRI.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/GRACE_Tellus_Liquid_Water_Equivalent_Thickness_Mascon_CRI.xml)

### Vegetation

**Vegetation disturbance alerts** — wave 1.

- ID: `OPERA_L3_DIST-ALERT-HLS_Color_Index`
- Sampling: 30 m grid. Cadence: Acquisition-based updates; multi-day.
- Use: Highlight persistent vegetation loss and candidate fire, storm or land-clearing changes.
- Limit: Disturbance status is an algorithm result; it does not establish the cause. Preserve confirmation and confidence classes.
- Sample: 2026-12-04T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=OPERA_L3_DIST-ALERT-HLS_Color_Index&t=2026-12-04T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/OPERA_L3_DIST-ALERT-HLS_Color_Index.json) · [Provider reference](https://www.jpl.nasa.gov/go/opera/products/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/OPERA_Vegetation_Disturbance_Status.xml)

**Annual vegetation disturbance** — wave 2.

- ID: `OPERA_L3_DIST-ANN-HLS_Color_Index`
- Sampling: 30 m grid. Cadence: Annual summary.
- Use: Compare regional disturbance patterns across years.
- Limit: The selected year is a summary period, not a current alert.
- Sample: 2025-01-01T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=OPERA_L3_DIST-ANN-HLS_Color_Index&t=2025-01-01T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/OPERA_L3_DIST-ANN-HLS_Color_Index.json) · [Provider reference](https://www.jpl.nasa.gov/go/opera/products/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/OPERA_Vegetation_Disturbance_Annual.xml)

**Vegetation greenness · rolling NDVI** — wave 1.

- ID: `VIIRS_NOAA20_NDVI_8Day`
- Sampling: 500 m grid. Cadence: Updated daily; rolling 8-day composite.
- Use: Animate crop and grassland green-up, browning and seasonal patterns.
- Limit: Each date summarizes an 8-day window; greenness alone is not crop yield or a diagnosis of drought.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_NDVI_8Day&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_NDVI_8Day.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_NDVI.xml)

**Vegetation greenness · rolling EVI** — wave 2.

- ID: `VIIRS_NOAA20_EVI_8Day`
- Sampling: 500 m grid. Cadence: Updated daily; rolling 8-day composite.
- Use: Complement NDVI in denser vegetation and compare growing-season conditions.
- Limit: A different index with different scaling; do not combine values or color ranges with NDVI.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_EVI_8Day&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_EVI_8Day.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_EVI.xml)

**Vegetation greenness · longer archive** — wave 2.

- ID: `VIIRS_NOAA20_L3_NDVI_16Day`
- Sampling: 500 m grid. Cadence: 16-day composite, phased every 8 days.
- Use: Compare seasons back to the NOAA-20 archive beginning in 2018.
- Limit: Composite dates are period labels; multiple acquisitions contribute to a value.
- Sample: 2026-11-17T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_L3_NDVI_16Day&t=2026-11-17T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_L3_NDVI_16Day.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_L3_NDVI.xml)

### Heat

**Daytime surface heat** — wave 1.

- ID: `VIIRS_NOAA20_Land_Surface_Temp_Day`
- Sampling: 750 m retrieval. Cadence: Daily clear-sky swaths.
- Use: Show hot land surfaces and regional heat patterns.
- Limit: Surface skin temperature differs from weather-station air temperature. Cloud masks leave gaps.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_Land_Surface_Temp_Day&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_Land_Surface_Temp_Day.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_Land_Surface_Temp.xml)

**Nighttime surface heat** — wave 1.

- ID: `VIIRS_NOAA20_Land_Surface_Temp_Night`
- Sampling: 750 m retrieval. Cadence: Daily clear-sky swaths.
- Use: Compare nighttime cooling and retained urban or agricultural surface heat.
- Limit: Day/night passes occur at different local times; temperature differences need acquisition-time context.
- Sample: 2026-12-07T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_Land_Surface_Temp_Night&t=2026-12-07T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_Land_Surface_Temp_Night.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_Land_Surface_Temp.xml)

### Snow and soil

**Snow cover** — wave 2.

- ID: `VIIRS_NOAA20_NDSI_Snow_Cover`
- Sampling: 375 m retrieval. Cadence: Daily daytime swaths.
- Use: Map visible snow extent following Kansas winter storms.
- Limit: The sampled tile was empty on all checked dates. Empty may reflect no mapped snow or missing/masked observations; it does not establish snow-free conditions.
- Sample: No nonempty sample in this check. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_NDSI_Snow_Cover&t=2026-12-07&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_NDSI_Snow_Cover.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_NDSI_Snow_Cover.xml)

**Near-surface soil moisture · satellite retrieval** — wave 1.

- ID: `SMAP_L3_Passive_Enhanced_Day_Soil_Moisture`
- Sampling: 9 km posting; radiometer footprint is substantially coarser. Cadence: Daily product; location revisits roughly 2–3 days.
- Use: Show broad wet/dry patterns in shallow soil across Kansas.
- Limit: Regional retrieval, not field-level moisture or groundwater. Frozen soils and other quality exclusions cause gaps.
- Sample: 2026-12-03T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=SMAP_L3_Passive_Enhanced_Day_Soil_Moisture&t=2026-12-03T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/SMAP_L3_Passive_Enhanced_Day_Soil_Moisture.json) · [Provider reference](https://nsidc.org/data/smap/data)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/SMAP_Soil_Moisture.xml)

**Root-zone soil moisture · model-assisted** — already implemented; reuse existing control.

- ID: `SMAP_L4_Analyzed_Root_Zone_Soil_Moisture`
- Sampling: 9 km analysis grid. Cadence: GIBS daily 12 UTC view of a three-hourly analysis.
- Use: Show deeper regional moisture context alongside the satellite retrieval.
- Limit: Satellite-constrained model analysis, not direct root-zone measurement. Keep separate from L3 and label the model contribution.
- Sample: 2026-12-04T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=SMAP_L4_Analyzed_Root_Zone_Soil_Moisture&t=2026-12-04T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/SMAP_L4_Analyzed_Root_Zone_Soil_Moisture.json) · [Provider reference](https://nsidc.org/data/smap/data)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/SMAP_Analyzed_Soil_Moisture.xml)

**Ground freeze/thaw state** — wave 2.

- ID: `SMAP_L3_Passive_Enhanced_Day_Freeze_Thaw`
- Sampling: 9 km posting; coarse radiometer information. Cadence: Daily product.
- Use: Visualize broad transitions in frozen and thawed land.
- Limit: Surface-state classification is not road icing or a local frost warning.
- Sample: 2026-12-04T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=SMAP_L3_Passive_Enhanced_Day_Freeze_Thaw&t=2026-12-04T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/SMAP_L3_Passive_Enhanced_Day_Freeze_Thaw.json) · [Provider reference](https://nsidc.org/data/smap/data)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/SMAP_Freeze_Thaw.xml)

### Air

**Aerosol optical depth · MAIAC** — wave 2.

- ID: `MODIS_Combined_MAIAC_L2G_AerosolOpticalDepth`
- Sampling: 1 km grid. Cadence: Daily; cloud and retrieval dependent.
- Use: Show regional aerosol loading that may relate to smoke, haze or dust.
- Limit: Column aerosol optical depth is not ground-level PM2.5 or an AQI reading. Gaps are not clean-air observations.
- Sample: 2026-12-04T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=MODIS_Combined_MAIAC_L2G_AerosolOpticalDepth&t=2026-12-04T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/MODIS_Combined_MAIAC_L2G_AerosolOpticalDepth.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_VIIRS_AOD.xml)

**Daytime nitrogen dioxide** — wave 2.

- ID: `TEMPO_L3_NO2_Vertical_Column_Troposphere`
- Sampling: 0.02° L3 grid; physical footprint varies, about 2 × 4.75 km at field center. Cadence: Subdaily daylight scans; NRT about 2–3 hours, standard about 6 hours.
- Use: Animate regional NO2 patterns near cities, power generation and transported plumes.
- Limit: Provisional column retrieval, not breathing-level exposure, AQI or an emissions attribution.
- Sample: 2026-12-06T18:29:28Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=TEMPO_L3_NO2_Vertical_Column_Troposphere&t=2026-12-06T18%3A29%3A28Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/TEMPO_L3_NO2_Vertical_Column_Troposphere.json) · [Provider reference](https://weather.ndc.nasa.gov/tempo/data-products.html)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/TEMPO_NO2_Vertical_Column_Troposphere.xml)

**Daytime formaldehyde** — wave 2.

- ID: `TEMPO_L3_Formaldehyde_Vertical_Column`
- Sampling: 0.02° L3 grid; kilometer-scale footprint. Cadence: Subdaily daylight scans.
- Use: Explore vegetation-related chemistry and broader pollution patterns.
- Limit: Provisional vertical column with cloud and retrieval-quality limits; not a local health measurement.
- Sample: 2026-12-06T18:29:28Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=TEMPO_L3_Formaldehyde_Vertical_Column&t=2026-12-06T18%3A29%3A28Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/TEMPO_L3_Formaldehyde_Vertical_Column.json) · [Provider reference](https://weather.ndc.nasa.gov/tempo/data-products.html)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/TEMPO_HCHO_Vertical_Column.xml)

**Total atmospheric ozone** — wave 2.

- ID: `TEMPO_L3_Ozone_Column_Amount`
- Sampling: 0.02° L3 grid; kilometer-scale footprint. Cadence: Subdaily daylight scans.
- Use: Show total-column ozone patterns across North America.
- Limit: Total-column ozone is not ground-level ozone pollution. Keep the distinction in the layer name and legend.
- Sample: 2026-12-06T18:29:28Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=TEMPO_L3_Ozone_Column_Amount&t=2026-12-06T18%3A29%3A28Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/TEMPO_L3_Ozone_Column_Amount.json) · [Provider reference](https://weather.ndc.nasa.gov/tempo/data-products.html)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/TEMPO_Ozone_Column.xml)

**UV aerosol index** — wave 2.

- ID: `TEMPO_L3_Ozone_UV_Aerosol_Index`
- Sampling: 0.02° L3 grid; kilometer-scale footprint. Cadence: Subdaily daylight scans.
- Use: Provide another view of absorbing aerosols such as smoke or dust.
- Limit: An index does not directly measure surface particle concentration or prove aerosol type.
- Sample: 2026-12-06T18:29:28Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=TEMPO_L3_Ozone_UV_Aerosol_Index&t=2026-12-06T18%3A29%3A28Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/TEMPO_L3_Ozone_UV_Aerosol_Index.json) · [Provider reference](https://weather.ndc.nasa.gov/tempo/data-products.html)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/TEMPO_Ozone_UV_Aerosol_Index.xml)

### Rainfall

**Satellite precipitation rate** — wave 2.

- ID: `IMERG_Precipitation_Rate_30min`
- Sampling: 0.1° grid, roughly 10 km. Cadence: 30-minute periods; Early processing roughly 4-hour delay.
- Use: Animate satellite-derived rain and snow precipitation estimates.
- Limit: A merged retrieval and interpolation product, not local radar or a rain gauge. Display the actual interval and processing run.
- Sample: 2026-12-06T18:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=IMERG_Precipitation_Rate_30min&t=2026-12-06T18%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/IMERG_Precipitation_Rate_30min.json) · [Provider reference](https://gpm.nasa.gov/resources/documents/imerg-v07-technical-documentation)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/GPM_Precipitation_Rate.xml)

**Daily precipitation context** — wave 2.

- ID: `IMERG_Precipitation_Rate`
- Sampling: 0.1° grid, roughly 10 km. Cadence: Daily visualization.
- Use: Compare daily regional precipitation patterns with vegetation and soil conditions.
- Limit: The layer is precipitation rate; do not label a rate as accumulated millimeters without the correct integration.
- Sample: 2026-12-06T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=IMERG_Precipitation_Rate&t=2026-12-06T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/IMERG_Precipitation_Rate.json) · [Provider reference](https://gpm.nasa.gov/resources/documents/imerg-v07-technical-documentation)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/GPM_Precipitation_Rate.xml)

### Night

**Nighttime lights · daily radiance** — wave 1.

- ID: `VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance`
- Sampling: 15 arc-second grid, roughly 500 m. Cadence: Daily nighttime swaths.
- Use: Show cities, illuminated development and nighttime scenes across Kansas.
- Limit: At-sensor radiance is influenced by clouds, moonlight, snow and viewing geometry. A dark pixel does not establish a power outage.
- Sample: 2026-12-07T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance&t=2026-12-07T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)
- [Provider color map](https://gibs.earthdata.nasa.gov/colormaps/v1.3/VIIRS_DayNightBand_At_Sensor_Radiance.xml)

**Nighttime lights · historical mosaic** — wave 3.

- ID: `VIIRS_Black_Marble`
- Sampling: About 500 m visualization. Cadence: Fixed 2012 and 2016 mosaics.
- Use: Provide an attractive historical night-lights backdrop and limited two-epoch comparison.
- Limit: The advertised default is 2016, not a current feed. Do not confuse this with daily Black Marble radiance.
- Sample: 2016-01-01T00:00:00Z. [View over Kansas](https://worldview.earthdata.nasa.gov/?l=VIIRS_Black_Marble&t=2016-01-01T00%3A00%3A00Z&v=-102.1%2C36.9%2C-94.5%2C40.1) · [Metadata](https://gibs.earthdata.nasa.gov/layer-metadata/v1.0/VIIRS_Black_Marble.json) · [Provider reference](https://nasa-gibs.github.io/gibs-api-docs/)

## Additional sources needing adapters or access setup

These eight sources have authoritative documentation, but their Kansas data retrieval and rendering were not tested in this review.

### Cloud phase and nighttime fog RGB

Day cloud-phase and nighttime low-cloud/fog animation. ABI kilometer-scale multispectral composite; STAR CONUS images every 5 minutes.

- Access: Public preview images; georeferencing/tiling adapter still needed for the map.
- Limit: Interpretation changes at day/night transition; high clouds can hide fog.
- Check: Official documentation and current image listing checked; no KFM map adapter tested.
- [Source](https://www.star.nesdis.noaa.gov/GOES/conus.php?sat=G19) · [Documentation](https://www.star.nesdis.noaa.gov/GOES/documents/ABIQuickGuide_DayNightCloudMicroCombo.pdf)

### GOES Geostationary Lightning Mapper

Animated flash extent, density and optical energy. Rapid GOES observations; STAR CONUS GLM image refresh 5 minutes.

- Access: Public STAR image previews; original GLM data or a georeferenced grid requires an adapter.
- Limit: Total lightning includes in-cloud events. Flash footprint and parallax do not identify an exact ground strike. KFM already has a separate lightning-density service; confirm its sensor provenance before combining.
- Check: Official current preview and product guide checked; no raw-data adapter tested.
- [Source](https://www.star.nesdis.noaa.gov/GOES/conus.php?sat=G19) · [Documentation](https://www.star.nesdis.noaa.gov/GOES/documents/GLM_Quick_Guides_May_2019.pdf)

### Landsat Collection 2 surface temperature

Detailed surface-heat maps and heat-history comparisons. Thermal information at native sensor resolution; product posted to 30 m grid.

- Access: Public STAC metadata and COG assets; download authentication/access path and server raster processing need verification.
- Limit: 30 m posting does not create 30 m thermal detail. Apply scaling, cloud and uncertainty flags; surface temperature is not air temperature.
- Check: USGS product and STAC documentation checked; asset retrieval and Kansas rendering not tested.
- [Source](https://www.usgs.gov/landsat-missions/landsat-collection-2-surface-temperature) · [Documentation](https://www.usgs.gov/landsat-missions/spatiotemporal-asset-catalog-stac)
- Endpoint: `https://landsatlook.usgs.gov/stac-server/`

### OpenET evapotranspiration

Field-scale modeled water use, monthly maps and field histories. Landsat-driven ensemble on a 30 m grid.

- Access: Free registered API with quotas; larger raster workflows may require an Earth Engine project.
- Limit: Modeled evapotranspiration is not metered pumping or direct crop water need. Verify Kansas coverage, product period, terms and QA before admission.
- Check: Current free API/account/quota requirements checked; no credentials created or API used.
- [Source](https://etdata.org/api/) · [Documentation](https://etdata.org/api/)

### ECOSTRESS plant water stress and heat

Evapotranspiration, thermal stress and variable-time surface heat. 70 m products; intermittent ISS coverage.

- Access: NASA Earthdata/AppEEARS access, QA screening and raster preparation.
- Limit: Coverage and local overpass time vary; higher-level ET products combine thermal retrievals with models and ancillary data.
- Check: JPL and NASA Collection 2 product documentation checked; Kansas granules not probed.
- [Source](https://ecostress.jpl.nasa.gov/data/) · [Documentation](https://data.nasa.gov/dataset/ecostress-gridded-evapotranspiration-instantaneous-and-daytime-l3-global-70-m-v002-b0768)

### SWOT river and lake observations

Colored river reaches, lake water levels and observation time series. Satellite passes over supported SWORD/PLD features; irregular observations.

- Access: Hydrocron returns CSV or GeoJSON by feature ID; match Kansas river/lake IDs and quality fields.
- Limit: Use Version D for Level-2 measurements; v2.0 measurements were retired December 1, 2026. Hydrocron lake geometries are approximate center points, not shoreline polygons.
- Check: Current API, fields and version retirement documentation checked; Kansas feature queries not tested.
- [Source](https://podaac.github.io/hydrocron/) · [Documentation](https://podaac.github.io/hydrocron/timeseries/)
- Endpoint: `https://soto.podaac.earthdatacloud.nasa.gov/hydrocron/v1/timeseries`

### CyAN lake cyanobacteria

Satellite-derived bloom intensity and lake histories. Sentinel-3 OLCI, 300 m; daily and 7-day composite products.

- Access: EPA CyAN REST API or NASA Ocean Color GeoTIFF products; identify supported Kansas lakes and build raster/feature adapter.
- Limit: Provisional research indicator; cannot determine toxin concentration or declare swimming/drinking safety. Small lakes and clouds limit coverage.
- Check: EPA service continuity and NASA product access documentation checked; Kansas lake availability not verified.
- [Source](https://www.epa.gov/water-research/cyanobacteria-assessment-network-application-cyan-app) · [Documentation](https://oceandata.sci.gsfc.nasa.gov/api/cyan_file_search)

### NOAA vegetation condition and health

Weekly vegetation stress, temperature condition and drought context. Global 4 km demonstration GeoTIFF archive; operational 1 km products via NOAA CLASS.

- Access: Public HTTPS GeoTIFF/NetCDF; processing and tiling adapter needed.
- Limit: Satellite-derived indices are not an official drought classification or yield measurement. Preserve composite week and provisional/final processing status.
- Check: NOAA current download documentation checked; a specific raster not downloaded.
- [Source](https://www.star.nesdis.noaa.gov/smcd/emb/vci/VH/vh_ftp.php) · [Documentation](https://www.star.nesdis.noaa.gov/smcd/emb/vci/VH/)

## Scope and reproducibility

Read-only provider requests and source-code inspection were performed. No app code, dataset admission records, private stores, accounts or deployment were changed. KFM source comparison: commit `dc8fa166470e97698c18dbb8ecfc0ea304d74b46`.

The application keeps a compact, curated layer catalog. `satellite-source-verification.json` retains response metadata, dated example URLs and initial image hashes; `tests/fixtures/satellite-library-capabilities.xml` is a reduced provider catalog snapshot used to check all 33 additional layers. Full provider imagery and the full catalog are not copied into the app. Re-running provider requests produces new evidence; the capture time of this review must not be used as a satellite observation time.

Primary starting points: [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/), [NASA HLS](https://hls.gsfc.nasa.gov/data-products/), [NASA OPERA](https://www.jpl.nasa.gov/go/opera/products/), [NOAA GOES imagery](https://www.star.nesdis.noaa.gov/GOES/conus.php?sat=G19), [NASA TEMPO](https://weather.ndc.nasa.gov/tempo/data-products.html), [NSIDC SMAP](https://nsidc.org/data/smap/data).
