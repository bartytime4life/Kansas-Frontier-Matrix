// Every dataset and lab on the site: the Field Lab instrument that tests it, or the plain reason none does. The Loom shows this
// list, docs/field-lab-datasets.md is printed from it (node scripts/prepare-field-lab-list.mjs), and tests/field-lab.test.mjs
// fails when a dataset, a record collection or a lab page is missing from it.
// `covers`: data:<folder in public/data>, science:<folder in public/science-data>, record:<id in the research atlas>, lab:<page>.
/** @typedef {{ name: string, page: string, covers: string, tools: string, note: string }} Entry */
/** @type {readonly (readonly [string, readonly Entry[]])[]} */
export const EVERY_DATASET = [
  ['Tested in the Field Lab', [
    { name: 'Well logs under Kansas', page: '/light-table', covers: 'data:subsurface', tools: 'The Drill', note: 'What drillers wrote down, layer by layer, in 245,750 holes.' },
    { name: 'Oil and gas holes, rock names and mines', page: '/field-lab', covers: '', tools: 'The Drill', note: '435,713 deep holes, and 9,100 pits, quarries and old mines. No names of people, leases or companies are kept.' },
    { name: 'Kansas weather by month since 1895', page: '/labs/weather-twin', covers: 'data:kansas-weather-twin lab:/labs/weather-twin record:climate-stripes', tools: 'The Rain Window, the Loom', note: 'Rain and warmth for Kansas and its nine parts.' },
    { name: 'County climate', page: '/datasets', covers: 'data:kansas-county-climate', tools: 'The Loom', note: 'Yearly rain, summer heat and the Palmer drought index in every county.' },
    { name: 'Kansas crops since 1866', page: '/labs/harvest-since-1866', covers: 'data:kansas-statewide-crops lab:/labs/harvest-since-1866 record:harvest', tools: 'The Rain Window, the Loom', note: 'Bushels an acre for wheat, corn, sorghum and soybeans.' },
    { name: 'County crops', page: '/datasets', covers: 'data:kansas-county-crops', tools: 'The Loom', note: 'Bushels an acre in every county that reported.' },
    { name: 'County cattle', page: '/datasets', covers: 'data:kansas-county-cattle', tools: 'The Loom', note: 'All cattle and calves on January 1.' },
    { name: 'Cheyenne Bottoms pollen', page: '/labs/pollen-core', covers: 'lab:/labs/pollen-core record:ice-age-prairie', tools: 'The Microscope', note: 'Pollen counts from 100 depths of old mud.' },
    { name: 'Earthquakes', page: '/labs/earthquakes', covers: 'data:kansas-county-earthquakes lab:/labs/earthquakes record:shaking-ground record:earthquake-catalog', tools: 'The Seismograph', note: 'Not on the Loom: nearly all of them came in one burst after 2013, so years can’t be compared fairly.' },
    { name: 'River flow by year', page: '/labs/river-flow', covers: 'data:kansas-river-flow lab:/labs/river-flow record:river-memory record:river-flow', tools: 'The River Gauge, the Loom', note: 'The Loom uses the gauge with the longest record in each county.' },
    { name: 'Tornadoes', page: '/labs/tornado-season', covers: 'lab:/labs/tornado-season record:tornado-tracks record:tornado-season', tools: 'The Storm Counter, the Loom', note: 'Counts and ratings only. Deaths, injuries and damage stay out.' },
    { name: 'Winter water levels in wells', page: '/datasets', covers: 'data:kansas-groundwater-levels data:kansas-state-well-levels', tools: 'The Loom', note: 'The well with the longest federal record in each county, to 2015.' },
    { name: 'People in each county by year', page: '/datasets', covers: 'data:kansas-county-population-estimates record:census-mosaic', tools: 'The Loom', note: 'Growth from the year before, since 1980.' },
    { name: 'Ages', page: '/datasets', covers: 'data:kansas-county-age', tools: 'The Loom', note: 'Growth in people 65 and older.' },
    { name: 'Income', page: '/datasets', covers: 'data:kansas-county-income', tools: 'The Loom', note: 'Only middle household income. The poverty figures in the same file stay out.' },
    { name: 'Jobs', page: '/datasets', covers: 'data:kansas-county-jobs', tools: 'The Loom', note: 'Growth in private jobs.' },
    { name: 'New homes', page: '/datasets', covers: 'data:kansas-county-housing-permits', tools: 'The Loom', note: 'Homes allowed by building permits.' },
    { name: 'Energy since 1960', page: '/labs', covers: 'record:energy-shift', tools: 'The Loom', note: 'Energy used at home and oil pumped, for the whole state.' },
    { name: 'Daily air quality', page: '/labs/daily-air-quality', covers: 'science:daily-air-quality lab:/labs/daily-air-quality record:air-and-health record:daily-air-quality', tools: 'The Loom', note: 'Averaged by month, 2020 to 2025, in ten counties with a monitor.' },
    { name: 'Sunlight', page: '/labs/sunlight-and-sky', covers: 'science:sunlight lab:/labs/sunlight-and-sky record:sunlight-and-sky', tools: 'The Loom', note: 'Averaged by month at Dodge City, Topeka and Wichita.' },
    { name: 'Soil water and warmth', page: '/labs/soil-profile', covers: 'science:soil-profile lab:/labs/soil-profile record:soil-profile', tools: 'The Loom', note: 'Two stations, in Logan and Riley counties, 10 centimeters down.' },
    { name: 'Kansas towns and their census counts', page: '/datasets', covers: 'data:kansas-places', tools: 'The Loom, as a hidden question', note: 'Ten-year counts can’t be matched year by year, but their first digits hold a surprise.' },
  ]],
  ['Too few years, or only one', [
    { name: 'Flint Hills fires', page: '/labs/flint-hills-fires', covers: 'data:flint-hills-fires lab:/labs/flint-hills-fires', tools: '', note: 'Only 17 springs were mapped the same way across the whole region. The Loom needs 20.' },
    { name: 'County farms', page: '/datasets', covers: 'data:kansas-county-farms', tools: '', note: 'Farms are counted about every five years.' },
    { name: 'County storms by decade', page: '/datasets', covers: 'data:kansas-county-storms', tools: '', note: 'Counts are by decade. The Storm Counter uses the tornadoes themselves.' },
    { name: 'Weekly county drought', page: '/labs/county-drought', covers: 'science:county-drought lab:/labs/county-drought record:county-drought', tools: '', note: 'Drought changes so slowly that six years of months fooled our check too often. The Loom uses the yearly Palmer index instead.' },
    { name: 'The 2012 drought in one county', page: '/labs/drought-replay', covers: 'lab:/labs/drought-replay record:drought-replay-2012', tools: '', note: 'One county for one year. It is a story to watch.' },
    { name: 'One harvest against another', page: '/labs/harvest-history', covers: 'lab:/labs/harvest-history', tools: '', note: 'Explains single harvests. The yields themselves are on the Loom.' },
    { name: 'County conditions', page: '/labs', covers: 'record:county-conditions', tools: '', note: 'Five-year averages that overlap, with poverty among them.' },
    { name: 'Water chemistry', page: '/labs/water-chemistry', covers: 'lab:/labs/water-chemistry record:water-chemistry', tools: '', note: 'Only 28 samples, from one gauge near Wichita.' },
    { name: 'Post offices and ghost towns', page: '/labs/ghost-towns', covers: 'lab:/labs/ghost-towns record:boom-and-ghost-towns', tools: '', note: 'Opening and closing dates in one county.' },
    { name: 'Newspaper words', page: '/labs/newspaper-pulse', covers: 'lab:/labs/newspaper-pulse record:newspaper-pulse', tools: '', note: 'Two editions of one newspaper.' },
    { name: 'Where Kansans came from, 1875 and 1880', page: '/labs/where-from-1875', covers: 'data:kansas-where-from-1875 data:kansas-where-born-1880 lab:/labs/where-from-1875', tools: '', note: 'Two single counts, asked in different ways.' },
  ]],
  ['Records of places, not of change', [
    { name: 'County boundaries and census counts', page: '/kansas-through-time', covers: 'data:county-history', tools: '', note: 'Lines on a map, and counts ten years apart for counties whose shapes changed.' },
    { name: 'Watersheds and gauges', page: '/datasets', covers: 'data:kansas-watersheds', tools: 'The River Gauge, for its map', note: 'Says which river a gauge is on.' },
    { name: 'Groundwater maps', page: '/', covers: 'data:groundwater', tools: '', note: 'Each is one picture of the water table, not a record through time.' },
    { name: 'The shape of the ground', page: '/labs/terrain', covers: 'data:terrain lab:/labs/terrain record:neon-terrain', tools: 'The Drill, for its ground', note: 'Hills don’t change from year to year.' },
    { name: 'The Light Table', page: '/light-table', covers: 'data:light-table', tools: 'The Drill, for its map', note: 'The same rivers, wells and ground, packed for drawing.' },
    { name: 'The Field Lab’s own files', page: '/field-lab', covers: 'data:field-lab', tools: 'Every tool', note: 'The records above, packed small.' },
    { name: 'Paper towns', page: '/labs/paper-towns', covers: 'data:kansas-paper-towns lab:/labs/paper-towns', tools: '', note: 'Towns planned but never built. There is nothing to measure.' },
    { name: 'Air routes and airspace', page: '/', covers: 'data:aviation', tools: '', note: 'A map of today and a few recorded flights.' },
    { name: 'Railroads and bridges', page: '/labs', covers: 'record:iron-horse record:built-kansas', tools: '', note: 'Lines on old maps, and a list of bridges as they stand now.' },
    { name: 'Fossils', page: '/labs', covers: 'record:deep-time-column record:inland-sea', tools: '', note: 'Dates in millions of years, so there are no years to match.' },
    { name: 'Fort Larned', page: '/labs/fort-larned', covers: 'lab:/labs/fort-larned record:historic-places', tools: '', note: 'A visit to one place.' },
    { name: 'Then and now pictures', page: '/labs/then-now', covers: 'lab:/labs/then-now record:kansas-then-and-now', tools: '', note: 'Pictures, not numbers.' },
  ]],
  ['Would answer a different question', [
    { name: 'Daily weather at three stations', page: '/labs/heat-and-rain', covers: 'science:daily-climate lab:/labs/heat-and-rain record:heat-and-rain', tools: '', note: 'The Loom uses the monthly record instead, because it covers the whole state.' },
    { name: 'Oil and gas by county', page: '/labs/black-gold', covers: 'lab:/labs/black-gold record:black-gold', tools: '', note: 'Follows prices and drilling. The state’s oil total is on the Loom.' },
    { name: 'Plant and animal sightings', page: '/labs', covers: 'record:species', tools: '', note: 'Counts of reports. They grow when more people look, not when there are more animals.' },
    { name: 'Kansans in Congress', page: '/labs/kansas-in-congress', covers: 'lab:/labs/kansas-in-congress record:kansans', tools: '', note: 'People and their terms. Nothing here to weigh against the weather.' },
  ]],
  ['Left out on purpose', [
    { name: 'Treaties and Native nations’ lands', page: '/labs/treaty-lands', covers: 'lab:/labs/treaty-lands record:treaty-lands record:shifting-lines', tools: '', note: 'Not something to play a guessing game with. Read them on their own page.' },
    { name: 'Health insurance', page: '/datasets', covers: 'data:kansas-county-health-insurance', tools: '', note: 'Who goes without insurance is not a game either. The figures are on each county’s page.' },
    { name: 'Poverty, crime, prisons, deaths and damage', page: '/latest', covers: '', tools: '', note: 'These appear on other pages, with their sources. They stay out of the lab. So do burials and sacred places.' },
    { name: 'Live feeds and map layers', page: '/observatory/sources', covers: '', tools: '', note: 'Read from other sites as you look, so a result couldn’t be repeated tomorrow.' },
  ]],
  ['Labs that are tools, with no records of their own', [
    { name: 'Compare, county coverage, reports and notebook', page: '/science', covers: 'lab:/labs/county-coverage lab:/labs/reports lab:/labs/notebook', tools: 'The notebook keeps every result', note: 'They show or keep the same records as the rows above.' },
  ]],
];
