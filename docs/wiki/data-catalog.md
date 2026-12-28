<!--
KFM_WIKI_SOURCE
page_id: Data-Catalog
title: Data catalog
status: public guide
updated: 2026-12-23
authority: orientation-only; repository evidence and adopted authority outrank this page
source_path: docs/wiki/data-catalog.md
made_from: docs/gallery/data-catalog.md
made_by: tools/docs/wiki/build_wiki_pages.py. Edit the guide it is made from, not this copy.
publication_effect: none until reviewed source is separately synchronized
-->

# Data catalog

Every dataset KFM has released, with what one row means, how big it is, and what you may do with it. All of it is
in this repository, in plain CSV and GeoJSON files. There is no account and no key.

| Dataset | Years | Rows | Commercial use |
|---|---|---:|---|
| [Climate by county](data-catalog.md#kansas-county-climate) | 1895 to 2025 | 15,015 | Yes, name the source |
| [Storms and disaster declarations](data-catalog.md#kansas-county-storms) | 1950 to 2025 | 6,997 | Yes, name the source |
| [Earthquakes](data-catalog.md#kansas-county-earthquakes) | 1981 to 2025 | 4,877 | Yes, name the source |
| [Watersheds and stream gauges](data-catalog.md#kansas-watersheds) | as of December 17, 2026 | 2,424 | Yes, name the source |
| [River flow](data-catalog.md#kansas-river-flow) | 1896 to 2026 | 12,516 | Yes, name the source |
| [Groundwater levels](data-catalog.md#kansas-groundwater-levels) | 1900 to 2026 | 126,475 | Yes, name the source |
| [Population by year](data-catalog.md#kansas-county-population-estimates) | 1980 to 2025 | 5,401 | Yes, name the source |
| [County boundaries and census counts](data-catalog.md#kansas-county-history) | 1854 to 2020 | 2,111 | Yes, name the source |
| [Age and sex](data-catalog.md#kansas-county-age) | 1990 to 2025 | 72,468 | Yes, name the source |
| [Towns and places](data-catalog.md#kansas-places) | 1900 to 2020 | 8,114 | Yes, name the source |
| [Household income and poverty](data-catalog.md#kansas-county-income) | 1993 to 2024 | 3,180 | Yes, name the source |
| [Health insurance](data-catalog.md#kansas-county-health-insurance) | 2008 to 2024 | 16,218 | Yes, name the source |
| [Jobs by industry](data-catalog.md#kansas-county-jobs) | 1998 to 2023 | 49,027 | Yes, name the source |
| [Homes permitted](data-catalog.md#kansas-county-housing-permits) | 1990 to 2025 | 3,668 | Yes, name the source |
| [Farms](data-catalog.md#kansas-county-farms) | 2002 to 2022 | 105 | Yes, name the source |
| [Crops](data-catalog.md#kansas-county-crops) | 1926 to 2025 | 31,734 | Yes, name the source |
| [Cattle](data-catalog.md#kansas-county-cattle) | 1975 to 2026 | 5,439 | Yes, name the source |

## Before you start

**Download one file.** Use the website's [dataset downloads](https://kansasfrontiermatrix.com/datasets), or follow a file
link below and use GitHub's download button. For a script, put the file's path after
`https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/`.

**Join two datasets.** County tables share the five-digit federal county code. It is called `fips` or `county_fips`, and
Kansas codes run from 20001 to 20209.

**Check a file.** Each dataset folder has a `sha256sums.txt`. From inside that folder, `sha256sum -c sha256sums.txt`
prints `OK` beside every file that is unchanged. On a Mac, use `shasum -a 256 -c sha256sums.txt`.

**Blank means blank.** An empty cell means there is no figure, most often because the agency did not publish one. It
never means zero.

> [!TIP]
> **You may use every file in paid work.** Name the source shown with it. The old county lines in
> [County boundaries and census counts](#kansas-county-history) come from the Newberry Library, which
> [allows any lawful use, commercial or not](https://publications.newberry.org/ahcb/downloads/states.html). Version 1 of
> those files carries an older, stricter license. Version 2 corrects it, and its lines and numbers are the same.

## Weather and hazards

<a id="kansas-county-climate"></a>

### Climate by county

Temperature, precipitation and drought for every county and year.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#climate-quilt"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/climate-quilt-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/climate-quilt.svg" width="100%" alt="131 years of heat and cold in 105 counties. Heat map with a row for each Kansas county and a column for each year from 1895 to 2025. 2012 was the warmest year, 4.1 °F above average. The last 30 years averaged 1.9 °F warmer than the first 30."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1895 to 2025<br><br><strong>Size</strong><br>15,015 rows, 788 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite NOAA NCEI<br><br><strong>Published by</strong><br>NOAA National Centers for Environmental Information (NCEI)</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_climate_annual.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/atmosphere/kansas-county-climate/v1/county_climate_annual.csv) | one county in one year | 13,755 | 740 KB |
| [`county_climate_normals.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/atmosphere/kansas-county-climate/v1/county_climate_normals.csv) | one county in one month, averaged over 1991 to 2020 | 1,260 | 48 KB |

**Know before you use it.** These are NOAA’s county estimates, not readings from one weather station.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/atmosphere/kansas-county-climate.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/atmosphere/kansas-county-climate-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/atmosphere/kansas-county-climate/v1/sha256sums.txt)

<a id="kansas-county-storms"></a>

### Storms and disaster declarations

Storm records, deaths, injuries and damage by county, plus federal disaster declarations.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#tornado-records"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/tornado-records-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/tornado-records.svg" width="100%" alt="4,922 tornado records since 1950, and every county has some. Map of tornado records per 1,000 square miles by Kansas county, 1950 to 2025. The most records are in Ford County with 115; the fewest in Wyandotte with 11."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1950 to 2025<br><br><strong>Size</strong><br>6,997 rows, 508 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite NOAA NCEI and FEMA (no FEMA endorsement implied)<br><br><strong>Published by</strong><br>NOAA National Centers for Environmental Information<br>Federal Emergency Management Agency (OpenFEMA)</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_storm_summary.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-storms/v1/county_storm_summary.csv) | one county, with its storms by kind, deaths, injuries and damage | 105 | 20 KB |
| [`county_storm_by_decade.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-storms/v1/county_storm_by_decade.csv) | one kind of storm in one county and decade | 4,385 | 167 KB |
| [`county_notable_events.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-storms/v1/county_notable_events.csv) | one storm; up to five of the most harmful in each county | 525 | 68 KB |
| [`fema_declarations.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-storms/v1/fema_declarations.csv) | one federal declaration in one county or area | 1,982 | 253 KB |

**Know before you use it.** NOAA recorded only tornadoes until 1954, and only tornadoes, thunderstorm wind and hail until 1995. Damage is in dollars of each year. The storm files are summaries, not a list of every storm.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/hazards/kansas-county-storms.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/hazards/kansas-county-storms-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-storms/v1/sha256sums.txt)

<a id="kansas-county-earthquakes"></a>

### Earthquakes

Every located Kansas earthquake: time, place, depth and magnitude.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#earthquakes"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/earthquakes-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/earthquakes.svg" width="100%" alt="71% of recorded Kansas earthquakes came in three years. Map of 4,602 Kansas earthquakes with columns of how many were recorded each year. 3,259 fell in 2014 to 2016. The largest was magnitude 4.9, 4 km ENE of Milan, on 2014-11-12."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1981 to 2025<br><br><strong>Size</strong><br>4,877 rows, 989 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite USGS<br><br><strong>Published by</strong><br>U.S. Geological Survey, Earthquake Hazards Program</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_earthquakes.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-earthquakes/v1/county_earthquakes.csv) | one earthquake | 4,602 | 978 KB |
| [`county_earthquake_summary.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-earthquakes/v1/county_earthquake_summary.csv) | one county, with its largest earthquake | 105 | 6 KB |
| [`county_earthquakes_by_year.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-earthquakes/v1/county_earthquakes_by_year.csv) | one county in one year; years with none are left out | 170 | 4 KB |

**Know before you use it.** Early years had fewer instruments, so small earthquakes were missed.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/hazards/kansas-county-earthquakes.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/hazards/kansas-county-earthquakes-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hazards/kansas-county-earthquakes/v1/sha256sums.txt)

## Water

<a id="kansas-watersheds"></a>

### Watersheds and stream gauges

Every small watershed that touches Kansas, the one it drains into, and the stream gauges inside it.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#watershed-network"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/watershed-network-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/watershed-network.svg" width="100%" alt="Half of Kansas drains north, half drains south. Network map of 2,057 watersheds in and around Kansas. 49% of the land drains to the Missouri River and 51% to the Arkansas River."></picture></a></td>
<td valign="top"><strong>Years</strong><br>as of December 17, 2026<br><br><strong>Size</strong><br>2,424 rows, 7.4 MB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite USGS and NRCS<br><br><strong>Published by</strong><br>U.S. Geological Survey and USDA Natural Resources Conservation Service<br>U.S. Geological Survey, National Water Information System</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`watersheds.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-watersheds/v1/watersheds.csv) | one watershed | 2,057 | 242 KB |
| [`gauges.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-watersheds/v1/gauges.csv) | one stream gauge, with the dates it has reported | 367 | 49 KB |
| [`watersheds.geojson`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-watersheds/v1/watersheds.geojson) | one watershed shape, for mapping software | map | 7.1 MB |

**Know before you use it.** Watershed shapes are simplified for display. Do not use them for survey or legal lines.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/hydrology/kansas-watersheds.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/hydrology/kansas-watersheds-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-watersheds/v1/sha256sums.txt)

<a id="kansas-river-flow"></a>

### River flow

Average yearly flow at every Kansas stream gauge with at least one complete year.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#river-years"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/river-years-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/river-years.svg" width="100%" alt="Garden City’s river has run low every year since 2002. Heat map of yearly flow at 17 long-running Kansas river gauges, 1896 to 2026. The Arkansas River at Garden City has been under half its middle year since 2002. From 1953 to 1956, 12 gauges averaged less than two thirds of their middle year."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1896 to 2026<br><br><strong>Size</strong><br>12,516 rows, 309 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite USGS<br><br><strong>Published by</strong><br>U.S. Geological Survey, National Water Information System</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`gauge_annual_flow.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-river-flow/v1/gauge_annual_flow.csv) | one gauge in one water year, in cubic feet per second | 12,164 | 283 KB |
| [`gauges.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-river-flow/v1/gauges.csv) | one gauge: name, county, drainage area and usual yearly flow | 352 | 26 KB |

**Know before you use it.** A water year runs from October to September. Only complete years are included.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/hydrology/kansas-river-flow.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/hydrology/kansas-river-flow-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-river-flow/v1/sha256sums.txt)

<a id="kansas-groundwater-levels"></a>

### Groundwater levels

Winter depth to water at every Kansas well in the federal record.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#groundwater-change"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/groundwater-change-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/groundwater-change.svg" width="100%" alt="Under western Kansas, the water table has dropped. Dot map of 597 wells coloured by change in depth to water since the 1960s. The largest drops, up to 207 feet in Stanton County, are in the southwest. 205 wells rose."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1900 to 2026<br><br><strong>Size</strong><br>126,475 rows, 5.0 MB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite USGS<br><br><strong>Published by</strong><br>U.S. Geological Survey</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`winter_levels.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-groundwater-levels/v1/winter_levels.csv) | one well in one winter: depth to water in feet | 116,898 | 4.0 MB |
| [`wells.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-groundwater-levels/v1/wells.csv) | one well: location, depth and the winters it was measured | 9,577 | 997 KB |

**Know before you use it.** Wells were measured across the whole state only from 1961 to 2015. Other winters cover fewer places.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/hydrology/kansas-groundwater-levels.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/hydrology/kansas-groundwater-levels-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/hydrology/kansas-groundwater-levels/v1/sha256sums.txt)

## People and places

<a id="kansas-county-population-estimates"></a>

### Population by year

People in each county every year, with births, deaths and moves for recent years.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#population-change"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/population-change-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/population-change.svg" width="100%" alt="77 of 105 counties have fewer people than in 1980. Map of Kansas counties coloured by population change from 1980 to 2025. 77 of 105 counties lost people. The fastest growth was in Johnson, Pottawatomie, Douglas, Miami and Finney; the largest losses were in Jewell, Osborne, Ness, Rawlins and Graham."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1980 to 2025<br><br><strong>Size</strong><br>5,401 rows, 284 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite U.S. Census Bureau<br><br><strong>Published by</strong><br>U.S. Census Bureau</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_population_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-population-estimates/v1/county_population_years.csv) | one county in one year | 4,830 | 258 KB |
| [`county_components_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-population-estimates/v1/county_components_years.csv) | births, deaths and migration for one county in one year | 525 | 24 KB |
| [`kansas_population_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-population-estimates/v1/kansas_population_years.csv) | Kansas as a whole in one year | 46 | 2 KB |

**Know before you use it.** 1980 is the census count. Every later year is a July 1 estimate.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-county-population-estimates.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-population-estimates-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-population-estimates/v1/sha256sums.txt)

<a id="kansas-county-history"></a>

### County boundaries and census counts

Every version of every county’s boundary, and each census count since 1860.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#peak-census-year"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/peak-census-year-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/peak-census-year.svg" width="100%" alt="68 of 105 counties peaked by 1930. Map of Kansas counties by the census year of peak population. 68 of 105 peaked in 1930 or earlier; 14 peaked in 2020."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1854 to 2020<br><br><strong>Size</strong><br>2,111 rows, 2.8 MB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>CC0-1.0 (county boundaries): free for any lawful use, commercial or not; please credit the Newberry Library. Census population figures carry no added terms<br><br><strong>Published by</strong><br>Dr. William M. Scholl Center for American History and Culture, The Newberry Library<br>Institute for Policy &amp; Social Research, University of Kansas; data from the U.S. Census Bureau</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_population.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-history/v2/county_population.csv) | one county in one census | 1,785 | 64 KB |
| [`county_versions.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-history/v2/county_versions.csv) | one version of a county, with dates, area and the law behind it | 326 | 65 KB |
| [`county_boundaries.geojson`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-history/v2/county_boundaries.geojson) | the shape of one county in one period, for mapping software | map | 2.6 MB |

**Know before you use it.** Free for any use, paid work included. Please credit the Newberry Library for the boundaries. Boundaries run to 2000 and census counts to 2020.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-county-history.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-history-v2.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-history/v2/sha256sums.txt)

<a id="kansas-county-age"></a>

### Age and sex

Men and women in each five-year age group, for every county and year.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#age-shift"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/age-shift-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/age-shift.svg" width="100%" alt="Kansas is getting older. Two lines of population by five-year age group. In 1990 the largest group under 40 was 30 to 34; by 2025 that generation was 65 to 69. People 65 and over rose from 13.8% to 18.9% of Kansans."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1990 to 2025<br><br><strong>Size</strong><br>72,468 rows, 2.4 MB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite U.S. Census Bureau<br><br><strong>Published by</strong><br>U.S. Census Bureau</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_age_summary_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-age/v1/county_age_summary_years.csv) | one county in one year: under 20, 20 to 64, 65 and older, and median age | 3,780 | 172 KB |
| [`county_age_sex_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-age/v1/county_age_sex_years.csv) | one five-year age group in one county and year | 68,040 | 2.2 MB |
| [`kansas_age_sex_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-age/v1/kansas_age_sex_years.csv) | one age group for Kansas as a whole in one year | 648 | 15 KB |

**Know before you use it.** Median age starts in 2010 and is blank before that.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-county-age.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-age-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-age/v1/sha256sums.txt)

<a id="kansas-places"></a>

### Towns and places

Cities, census-designated places and historical towns, with their census counts.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#towns"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/towns-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/towns.svg" width="100%" alt="461 of 739 Kansas towns have fewer than 500 people. Dot map of 739 Kansas cities and census-designated places sized by 2020 population, plus 59 historical places. 461 have fewer than 500 people; the median is 260."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1900 to 2020<br><br><strong>Size</strong><br>8,114 rows, 868 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>U.S. Census Bureau Gazetteer and USGS GNIS (public domain), plus census counts as compiled in KU IPSR Kansas Statistical Abstract table 2pop33; KU IPSR permits reproduction on condition that sources are cited; cite each source<br><br><strong>Published by</strong><br>Institute for Policy &amp; Social Research, University of Kansas; data from the U.S. Census Bureau<br>U.S. Census Bureau<br>U.S. Geological Survey, Geographic Names Information System</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`places.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-places/v1/places.csv) | one place: name, kind, county and location | 802 | 103 KB |
| [`place_population.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-places/v1/place_population.csv) | one place in one census | 7,312 | 225 KB |
| [`places.lpf.geojson`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-places/v1/places.lpf.geojson) | one place in the Linked Places format, for mapping software | map | 540 KB |

**Know before you use it.** Five places could not be matched to a county, so their county is blank.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-places.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-places-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-places/v1/sha256sums.txt)

## Work and money

<a id="kansas-county-income"></a>

### Household income and poverty

Median household income and the number of people in poverty, for every county.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#household-income"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/household-income-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/household-income.svg" width="100%" alt="Johnson County’s typical income is twice Chautauqua’s. Map of median household income by Kansas county in 2024, from $54,122 in Chautauqua County to $109,357 in Johnson County."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1993 to 2024<br><br><strong>Size</strong><br>3,180 rows, 373 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite U.S. Census Bureau SAIPE<br><br><strong>Published by</strong><br>U.S. Census Bureau</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_income_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-income/v1/county_income_years.csv) | one county in one year | 3,150 | 369 KB |
| [`kansas_income_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-income/v1/kansas_income_years.csv) | Kansas as a whole in one year | 30 | 4 KB |

**Know before you use it.** These are modeled estimates with a 90% range, in dollars of each year. There are none for 1994 or 1996.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-county-income.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-income-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-income/v1/sha256sums.txt)

<a id="kansas-county-health-insurance"></a>

### Health insurance

People under 65 with no health insurance, by county, age and income.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#uninsured"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/uninsured-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/uninsured.svg" width="100%" alt="Fewer Kansans go without health insurance than in 2010. Line chart of the uninsured share under 65. Kansas peaked at 15.8% in 2010 and was 10.1% in 2024. 105 thin lines show the counties, from 6.3% to 19.5% in 2024."></picture></a></td>
<td valign="top"><strong>Years</strong><br>2008 to 2024<br><br><strong>Size</strong><br>16,218 rows, 1.2 MB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite U.S. Census Bureau SAHIE<br><br><strong>Published by</strong><br>U.S. Census Bureau</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_insurance_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-health-insurance/v1/county_insurance_years.csv) | one age and income group in one county and year | 16,218 | 1.2 MB |

**Know before you use it.** These are modeled estimates, each with a 90% margin of error. Rows with code 20000 are Kansas as a whole.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-county-health-insurance.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-health-insurance-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-health-insurance/v1/sha256sums.txt)

<a id="kansas-county-jobs"></a>

### Jobs by industry

Private employers, jobs and payroll by industry in every county.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#jobs-by-industry"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/jobs-by-industry-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/jobs-by-industry.svg" width="100%" alt="Health care is the biggest private employer in Kansas. Horizontal bars of Kansas private-sector jobs by industry in 2023. Health care and social help leads with 197,093, then Manufacturing with 170,251."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1998 to 2023<br><br><strong>Size</strong><br>49,027 rows, 1.7 MB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite U.S. Census Bureau County Business Patterns<br><br><strong>Published by</strong><br>U.S. Census Bureau</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_sector_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-jobs/v1/county_sector_years.csv) | one industry in one county and year, plus a total row | 49,006 | 1.7 MB |
| [`sectors.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-jobs/v1/sectors.csv) | one industry code and its meaning | 21 | 1 KB |

**Know before you use it.** Private employers only. Where the Census Bureau withheld a job count, the cell is blank and a range is given if there was one.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-county-jobs.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-jobs-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-jobs/v1/sha256sums.txt)

<a id="kansas-county-housing-permits"></a>

### Homes permitted

Homes approved for building each year, by county and size of building.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#homes-permitted"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/homes-permitted-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/homes-permitted.svg" width="100%" alt="Home building never returned to its 1999 high. Stacked columns of homes permitted per year by building type. The high was 15,688 in 1999, the low 5,140 in 2010, and 10,299 in 2025."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1990 to 2025<br><br><strong>Size</strong><br>3,668 rows, 199 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite U.S. Census Bureau<br><br><strong>Published by</strong><br>U.S. Census Bureau</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_permit_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-housing-permits/v1/county_permit_years.csv) | one county in one year: buildings, homes and value | 3,668 | 199 KB |

**Know before you use it.** Elk and Sheridan counties have no permit data. A missing row means no data, not zero homes.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/settlements-infrastructure/kansas-county-housing-permits.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/settlements-infrastructure/kansas-county-housing-permits-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/settlements-infrastructure/kansas-county-housing-permits/v1/sha256sums.txt)

## Farms and land

<a id="kansas-county-farms"></a>

### Farms

Farms, acres and sales by county, and the share of land in farms.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#farm-size"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/farm-size-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/farm-size.svg" width="100%" alt="Farms average 2,194 acres in Comanche, 58 in Wyandotte. Map of average farm size by Kansas county in 2022, from 58 acres in Wyandotte County to 2,194 in Comanche County."></picture></a></td>
<td valign="top"><strong>Years</strong><br>2002 to 2022<br><br><strong>Size</strong><br>105 rows, 9 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>USDA NASS figures (U.S. Government work, public domain) as compiled in KU IPSR Kansas Statistical Abstract tables 16ag5 and 16ag6; KU IPSR permits reproduction if sources are cited; cite KU IPSR and USDA NASS<br><br><strong>Published by</strong><br>Institute for Policy &amp; Social Research, University of Kansas; data from the USDA National Agricultural Statistics Service, Census of Agriculture</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_farms.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/agriculture/kansas-county-farms/v1/county_farms.csv) | one county | 105 | 9 KB |

**Know before you use it.** Only the percent of land in farms goes back to 2002. All other figures are for 2022.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/agriculture/kansas-county-farms.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/agriculture/kansas-county-farms-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/agriculture/kansas-county-farms/v1/sha256sums.txt)

<a id="kansas-county-crops"></a>

### Crops

Acres, bushels and yields of wheat, corn, sorghum and soybeans, by county and year.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#crop-maps"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/crop-maps-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/crop-maps.svg" width="100%" alt="Four crops, four different maps of Kansas. Four small maps of harvested acres by county. Wheat fills the south-central and western counties, corn the northeast, northwest and southwest, soybeans the east, and sorghum the west and center."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1926 to 2025<br><br><strong>Size</strong><br>31,734 rows, 1.7 MB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite USDA NASS<br><br><strong>Published by</strong><br>USDA National Agricultural Statistics Service</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_crop_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/agriculture/kansas-county-crops/v1/county_crop_years.csv) | one crop in one county and year | 31,734 | 1.7 MB |

**Know before you use it.** Corn starts in 1958, and sorghum and soybeans in 1940. A blank means USDA did not publish the figure.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/agriculture/kansas-county-crops.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/agriculture/kansas-county-crops-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/agriculture/kansas-county-crops/v1/sha256sums.txt)

<a id="kansas-county-cattle"></a>

### Cattle

All cattle, beef cows, milk cows and cattle on feed in each county on January 1.

<table><tr>
<td width="56%" valign="top"><a href="kansas-in-charts.md#cattle-per-person"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/cattle-per-person-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/charts/cattle-per-person.svg" width="100%" alt="Cattle outnumber people in 92 of 105 counties. Map of cattle per person by Kansas county. 92 counties have more cattle than people. The highest is Haskell County with 110 per person."></picture></a></td>
<td valign="top"><strong>Years</strong><br>1975 to 2026<br><br><strong>Size</strong><br>5,439 rows, 194 KB<br><br><strong>Commercial use</strong><br>Yes, name the source<br><br><strong>Terms in the release record</strong><br>Public domain (U.S. Government work); cite USDA NASS<br><br><strong>Published by</strong><br>USDA National Agricultural Statistics Service</td>
</tr></table>

| File | Each row is | Rows | Size |
|---|---|---:|---:|
| [`county_cattle_years.csv`](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/agriculture/kansas-county-cattle/v1/county_cattle_years.csv) | one county in one year | 5,439 | 194 KB |

**Know before you use it.** A blank means USDA did not publish the figure. Cattle on feed end in 2013.

[Dataset card](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/domains/agriculture/kansas-county-cattle.md) · [release record](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/release/manifests/agriculture/kansas-county-cattle-v1.published.json) · [checksums](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/data/published/agriculture/kansas-county-cattle/v1/sha256sums.txt)

## How a dataset gets here

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/one-number-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/one-number.svg" width="100%" alt="How one number gets here. Five steps for one number, 2,977,220 people in Kansas in 2025. 1. An agency publishes: The U.S. Census Bureau posts its yearly county estimates. 2. KFM records it: The file’s fingerprint is saved, so a changed file is caught. 3. KFM checks it: 105 counties, 1980 to 2025: 4,830 rows, none missing. 4. KFM releases it: Released December 22, 2026, with a record of the exact bytes. 5. A page shows it: 2,977,220 people in 2025, with the source beside the number."></picture>

A release has three parts: the files, a list of their fingerprints, and a release record that names the source files, the
checks and the owner's approval. [Read how KFM works](how-it-works.md) for the whole path, or
[decision record 52](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/main/docs/adr/ADR-0052-verified-byte-release-into-data-published.md) for the exact rules.
