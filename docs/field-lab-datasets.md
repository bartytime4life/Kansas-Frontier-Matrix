# Every dataset, and what tests it

Every dataset and lab on the site, with the Field Lab instrument that uses it or the reason none does. Visitors see the same list from the Loom's "Show the work".

This file is printed from `app/field-lab/every-dataset.mjs`. Change that file, then run `node scripts/prepare-field-lab-list.mjs`. A test fails when a dataset, an atlas record or a lab page is missing.

## Tested in the Field Lab

| Records | Tested by | Why, or what it adds | Where |
| --- | --- | --- | --- |
| [Well logs under Kansas](https://kansasfrontiermatrix.com/light-table) | The Drill | What drillers wrote down, layer by layer, in 245,750 holes. | `public/data/subsurface` |
| [Oil and gas holes, rock names and mines](https://kansasfrontiermatrix.com/field-lab) | The Drill | 435,713 deep holes, and 9,100 pits, quarries and old mines. No names of people, leases or companies are kept. | Other pages |
| [Kansas weather by month since 1895](https://kansasfrontiermatrix.com/labs/weather-twin) | The Rain Window, the Loom | Rain and warmth for Kansas and its nine parts. | `public/data/kansas-weather-twin`, `/labs/weather-twin`, atlas record `climate-stripes` |
| [County climate](https://kansasfrontiermatrix.com/datasets) | The Loom | Yearly rain, summer heat and the Palmer drought index in every county. | `public/data/kansas-county-climate` |
| [Kansas crops since 1866](https://kansasfrontiermatrix.com/labs/harvest-since-1866) | The Rain Window, the Loom | Bushels an acre for wheat, corn, sorghum and soybeans. | `public/data/kansas-statewide-crops`, `/labs/harvest-since-1866`, atlas record `harvest` |
| [County crops](https://kansasfrontiermatrix.com/datasets) | The Loom | Bushels an acre in every county that reported. | `public/data/kansas-county-crops` |
| [County cattle](https://kansasfrontiermatrix.com/datasets) | The Loom | All cattle and calves on January 1. | `public/data/kansas-county-cattle` |
| [Cheyenne Bottoms pollen](https://kansasfrontiermatrix.com/labs/pollen-core) | The Microscope | Pollen counts from 100 depths of old mud. | `/labs/pollen-core`, atlas record `ice-age-prairie` |
| [Earthquakes](https://kansasfrontiermatrix.com/labs/earthquakes) | The Seismograph | Not on the Loom: nearly all of them came in one burst after 2013, so years can’t be compared fairly. | `public/data/kansas-county-earthquakes`, `/labs/earthquakes`, atlas record `shaking-ground`, atlas record `earthquake-catalog` |
| [River flow by year](https://kansasfrontiermatrix.com/labs/river-flow) | The River Gauge, the Loom | The Loom uses the gauge with the longest record in each county. | `public/data/kansas-river-flow`, `/labs/river-flow`, atlas record `river-memory`, atlas record `river-flow` |
| [Tornadoes](https://kansasfrontiermatrix.com/labs/tornado-season) | The Storm Counter, the Loom | Counts and ratings only. Deaths, injuries and damage stay out. | `/labs/tornado-season`, atlas record `tornado-tracks`, atlas record `tornado-season` |
| [Winter water levels in wells](https://kansasfrontiermatrix.com/datasets) | The Loom | The well with the longest federal record in each county, to 2015. | `public/data/kansas-groundwater-levels`, `public/data/kansas-state-well-levels` |
| [People in each county by year](https://kansasfrontiermatrix.com/datasets) | The Loom | Growth from the year before, since 1980. | `public/data/kansas-county-population-estimates`, atlas record `census-mosaic` |
| [Ages](https://kansasfrontiermatrix.com/datasets) | The Loom | Growth in people 65 and older. | `public/data/kansas-county-age` |
| [Income](https://kansasfrontiermatrix.com/datasets) | The Loom | Only middle household income. The poverty figures in the same file stay out. | `public/data/kansas-county-income` |
| [Jobs](https://kansasfrontiermatrix.com/datasets) | The Loom | Growth in private jobs. | `public/data/kansas-county-jobs` |
| [New homes](https://kansasfrontiermatrix.com/datasets) | The Loom | Homes allowed by building permits. | `public/data/kansas-county-housing-permits` |
| [Energy since 1960](https://kansasfrontiermatrix.com/labs) | The Loom | Energy used at home and oil pumped, for the whole state. | atlas record `energy-shift` |
| [Daily air quality](https://kansasfrontiermatrix.com/labs/daily-air-quality) | The Loom | Averaged by month, 2020 to 2025, in ten counties with a monitor. | `public/science-data/daily-air-quality`, `/labs/daily-air-quality`, atlas record `air-and-health`, atlas record `daily-air-quality` |
| [Sunlight](https://kansasfrontiermatrix.com/labs/sunlight-and-sky) | The Loom | Averaged by month at Dodge City, Topeka and Wichita. | `public/science-data/sunlight`, `/labs/sunlight-and-sky`, atlas record `sunlight-and-sky` |
| [Soil water and warmth](https://kansasfrontiermatrix.com/labs/soil-profile) | The Loom | Two stations, in Logan and Riley counties, 10 centimeters down. | `public/science-data/soil-profile`, `/labs/soil-profile`, atlas record `soil-profile` |
| [Kansas towns and their census counts](https://kansasfrontiermatrix.com/datasets) | The Loom, as a hidden question | Ten-year counts can’t be matched year by year, but their first digits hold a surprise. | `public/data/kansas-places` |

## Too few years, or only one

| Records | Tested by | Why, or what it adds | Where |
| --- | --- | --- | --- |
| [Flint Hills fires](https://kansasfrontiermatrix.com/labs/flint-hills-fires) | Not used | Only 17 springs were mapped the same way across the whole region. The Loom needs 20. | `public/data/flint-hills-fires`, `/labs/flint-hills-fires` |
| [County farms](https://kansasfrontiermatrix.com/datasets) | Not used | Farms are counted about every five years. | `public/data/kansas-county-farms` |
| [County storms by decade](https://kansasfrontiermatrix.com/datasets) | Not used | Counts are by decade. The Storm Counter uses the tornadoes themselves. | `public/data/kansas-county-storms` |
| [Weekly county drought](https://kansasfrontiermatrix.com/labs/county-drought) | Not used | Drought changes so slowly that six years of months fooled our check too often. The Loom uses the yearly Palmer index instead. | `public/science-data/county-drought`, `/labs/county-drought`, atlas record `county-drought` |
| [The 2012 drought in one county](https://kansasfrontiermatrix.com/labs/drought-replay) | Not used | One county for one year. It is a story to watch. | `/labs/drought-replay`, atlas record `drought-replay-2012` |
| [One harvest against another](https://kansasfrontiermatrix.com/labs/harvest-history) | Not used | Explains single harvests. The yields themselves are on the Loom. | `/labs/harvest-history` |
| [County conditions](https://kansasfrontiermatrix.com/labs) | Not used | Five-year averages that overlap, with poverty among them. | atlas record `county-conditions` |
| [Water chemistry](https://kansasfrontiermatrix.com/labs/water-chemistry) | Not used | Only 28 samples, from one gauge near Wichita. | `/labs/water-chemistry`, atlas record `water-chemistry` |
| [Post offices and ghost towns](https://kansasfrontiermatrix.com/labs/ghost-towns) | Not used | Opening and closing dates in one county. | `/labs/ghost-towns`, atlas record `boom-and-ghost-towns` |
| [Newspaper words](https://kansasfrontiermatrix.com/labs/newspaper-pulse) | Not used | Two editions of one newspaper. | `/labs/newspaper-pulse`, atlas record `newspaper-pulse` |
| [Where Kansans came from, 1875 and 1880](https://kansasfrontiermatrix.com/labs/where-from-1875) | Not used | Two single counts, asked in different ways. | `public/data/kansas-where-from-1875`, `public/data/kansas-where-born-1880`, `/labs/where-from-1875` |

## Records of places, not of change

| Records | Tested by | Why, or what it adds | Where |
| --- | --- | --- | --- |
| [County boundaries and census counts](https://kansasfrontiermatrix.com/kansas-through-time) | Not used | Lines on a map, and counts ten years apart for counties whose shapes changed. | `public/data/county-history` |
| [Watersheds and gauges](https://kansasfrontiermatrix.com/datasets) | The River Gauge, for its map | Says which river a gauge is on. | `public/data/kansas-watersheds` |
| [Groundwater maps](https://kansasfrontiermatrix.com/) | Not used | Each is one picture of the water table, not a record through time. | `public/data/groundwater` |
| [The shape of the ground](https://kansasfrontiermatrix.com/labs/terrain) | The Drill, for its ground | Hills don’t change from year to year. | `public/data/terrain`, `/labs/terrain`, atlas record `neon-terrain` |
| [The Light Table](https://kansasfrontiermatrix.com/light-table) | The Drill, for its map | The same rivers, wells and ground, packed for drawing. | `public/data/light-table` |
| [The Field Lab’s own files](https://kansasfrontiermatrix.com/field-lab) | Every tool | The records above, packed small. | `public/data/field-lab` |
| [Kansas post offices](https://kansasfrontiermatrix.com/labs/post-offices) | Not used | Opening and closing years, 1850 to 2000. The years are played on its own map. | `public/data/kansas-post-offices`, `/labs/post-offices` |
| [Paper towns](https://kansasfrontiermatrix.com/labs/paper-towns) | Not used | Towns planned but never built. There is nothing to measure. | `public/data/kansas-paper-towns`, `/labs/paper-towns` |
| [Air routes and airspace](https://kansasfrontiermatrix.com/) | Not used | A map of today and a few recorded flights. | `public/data/aviation` |
| [Railroads and bridges](https://kansasfrontiermatrix.com/labs) | Not used | Lines on old maps, and a list of bridges as they stand now. | atlas record `iron-horse`, atlas record `built-kansas` |
| [Fossils](https://kansasfrontiermatrix.com/labs) | Not used | Dates in millions of years, so there are no years to match. | atlas record `deep-time-column`, atlas record `inland-sea` |
| [Fort Larned](https://kansasfrontiermatrix.com/labs/fort-larned) | Not used | A visit to one place. | `/labs/fort-larned`, atlas record `historic-places` |
| [Then and now pictures](https://kansasfrontiermatrix.com/labs/then-now) | Not used | Pictures, not numbers. | `/labs/then-now`, atlas record `kansas-then-and-now` |

## Would answer a different question

| Records | Tested by | Why, or what it adds | Where |
| --- | --- | --- | --- |
| [Daily weather at three stations](https://kansasfrontiermatrix.com/labs/heat-and-rain) | Not used | The Loom uses the monthly record instead, because it covers the whole state. | `public/science-data/daily-climate`, `/labs/heat-and-rain`, atlas record `heat-and-rain` |
| [Oil and gas by county](https://kansasfrontiermatrix.com/labs/black-gold) | Not used | Follows prices and drilling. The state’s oil total is on the Loom. | `/labs/black-gold`, atlas record `black-gold` |
| [Plant and animal sightings](https://kansasfrontiermatrix.com/labs) | Not used | Counts of reports. They grow when more people look, not when there are more animals. | atlas record `species` |
| [Kansans in Congress](https://kansasfrontiermatrix.com/labs/kansas-in-congress) | Not used | People and their terms. Nothing here to weigh against the weather. | `/labs/kansas-in-congress`, atlas record `kansans` |

## Left out on purpose

| Records | Tested by | Why, or what it adds | Where |
| --- | --- | --- | --- |
| [Treaties and Native nations’ lands](https://kansasfrontiermatrix.com/labs/treaty-lands) | Not used | Not something to play a guessing game with. Read them on their own page. | `/labs/treaty-lands`, atlas record `treaty-lands`, atlas record `shifting-lines` |
| [Health insurance](https://kansasfrontiermatrix.com/datasets) | Not used | Who goes without insurance is not a game either. The figures are on each county’s page. | `public/data/kansas-county-health-insurance` |
| [Poverty, crime, prisons, deaths and damage](https://kansasfrontiermatrix.com/latest) | Not used | These appear on other pages, with their sources. They stay out of the lab. So do burials and sacred places. | Other pages |
| [Live feeds and map layers](https://kansasfrontiermatrix.com/observatory/sources) | Not used | Read from other sites as you look, so a result couldn’t be repeated tomorrow. | Other pages |

## Labs that are tools, with no records of their own

| Records | Tested by | Why, or what it adds | Where |
| --- | --- | --- | --- |
| [Compare, county coverage, reports and notebook](https://kansasfrontiermatrix.com/science) | The notebook keeps every result | They show or keep the same records as the rows above. | `/labs/county-coverage`, `/labs/reports`, `/labs/notebook` |
