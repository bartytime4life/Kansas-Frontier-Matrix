// Packs what the Field Lab's Loom weaves: for Kansas and each county, one value a year, or one a month from 2020 to 2025,
// for everything in app/field-lab/loom-things.mjs. All of it comes from files the site already publishes. A gap stays null.
import { readFile, readdir } from 'node:fs/promises';
import { ENOUGH, THINGS } from '../app/field-lab/loom-things.mjs';
import { plainGauge, readCsv } from './field-lab-tools.mjs';

const csv = async path => readCsv(await readFile(`public/data/${path}`, 'utf8'));
const packed = async (folder, start) => { const name = (await readdir(`public/${folder}`)).find(file => file.startsWith(start)); if (!name) throw new Error(`No ${folder}/${start}`); return JSON.parse(await readFile(`public/${folder}/${name}`, 'utf8')); };
const number = text => text === '' || text === undefined || text === null || !Number.isFinite(Number(text)) ? null : Number(text);
const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
export const DAYS_NEEDED = 20, MONTHS = 72, FIRST_MONTH = 2020;

export async function buildBench() {
  const places = new Map(), digits = new Map(THINGS.map(thing => [thing.id, thing.digits])), notes = new Map();
  const put = (place, id, at, value) => { if (value === null) return; if (!places.has(place)) places.set(place, new Map()); const things = places.get(place); if (!things.has(id)) things.set(id, new Map()); if (things.get(id).has(at)) throw new Error(`Two values for ${place} ${id} ${at}`); things.get(id).set(at, value); };
  const farms = await csv('kansas-county-farms/v1/county_farms.csv'), counties = farms.map(row => ({ fips: row.fips, name: row.county, area: row.district })), fipsOf = new Map(counties.map(county => [county.name, county.fips]));

  // Weather. The seasons come from NOAA's nine parts of Kansas, because the county file has whole years only.
  const months = new Map(); for (const row of await csv('kansas-weather-twin/v1/kansas_monthly_weather.csv')) months.set(`${row.area} ${row.year} ${row.month}`, row);
  const season = (area, year, list, field) => { const found = list.map(month => { const row = months.get(`${area} ${month < 1 ? year - 1 : year} ${month < 1 ? month + 12 : month}`); return row ? number(row[field]) : null; }); return found.includes(null) ? null : found; };
  for (const { fips, area } of [{ fips: '20', area: 'Kansas' }, ...counties]) {
    for (let year = 1895; year <= 2026; year++) {
      const total = list => list && list.reduce((a, b) => a + b, 0), average = list => list && mean(list);
      put(fips, 'rain-winter', year, total(season(area, year, [-2, -1, 0, 1, 2, 3, 4], 'precipitation_in'))); put(fips, 'rain-summer', year, total(season(area, year, [6, 7, 8], 'precipitation_in'))); put(fips, 'warm-winter', year, average(season(area, year, [0, 1, 2], 'mean_temperature_f')));
      if (fips === '20') { put(fips, 'rain-year', year, total(season(area, year, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'precipitation_in'))); put(fips, 'heat-summer', year, average(season(area, year, [6, 7, 8], 'mean_temperature_f'))); }
    }
    for (let at = 0; at < MONTHS; at++) { const row = months.get(`${area} ${FIRST_MONTH + Math.floor(at / 12)} ${at % 12 + 1}`); put(fips, 'm-rain', at, number(row?.precipitation_in)); put(fips, 'm-warmth', at, number(row?.mean_temperature_f)); }
  }
  for (const row of await csv('kansas-county-climate/v1/county_climate_annual.csv')) { const year = Number(row.year), index = number(row.pdsi_mean); put(row.fips, 'rain-year', year, number(row.precip_in)); put(row.fips, 'heat-summer', year, number(row.temp_summer_mean_f)); put(row.fips, 'drought', year, index === null ? null : 0 - index); }

  // Farms.
  const crop = { winter_wheat: 'wheat', wheat: 'wheat', corn: 'corn', sorghum: 'sorghum', soybeans: 'soybeans' };
  for (const row of await csv('kansas-county-crops/v1/county_crop_years.csv')) put(row.county_fips, crop[row.crop], Number(row.year), number(row.yield_bu_per_acre));
  for (const row of await csv('kansas-statewide-crops/v1/kansas_crops_since_1866.csv')) if (crop[row.crop]) put('20', crop[row.crop], Number(row.year), number(row.yield_bushels_per_acre));
  for (const row of await csv('kansas-county-cattle/v1/county_cattle_years.csv')) put(row.county_fips, 'cattle', Number(row.year), number(row.all_cattle_head));

  // Water: the one gauge and the one well with the longest record in the county. Two records are never joined.
  const flows = Map.groupBy(await csv('kansas-river-flow/v1/gauge_annual_flow.csv'), row => row.site_no), longest = new Map();
  for (const row of await csv('kansas-river-flow/v1/gauges.csv')) { const flow = flows.get(row.site_no); if (!flow || flow.length < ENOUGH) continue; const held = longest.get(row.county_fips); if (!held || flow.length > held.flow.length) longest.set(row.county_fips, { row, flow }); }
  for (const [fips, { row, flow }] of longest) { for (const year of flow) put(fips, 'river', Number(year.water_year), number(year.mean_cfs)); const { river, where } = plainGauge(row.name); notes.set(`${fips} river`, `${river} ${where}, gauge ${row.site_no}`); }
  const levels = Map.groupBy(await csv('kansas-groundwater-levels/v1/winter_levels.csv'), row => row.site_id), deepest = new Map();
  for (const row of await csv('kansas-groundwater-levels/v1/wells.csv')) { const list = levels.get(row.site_id); if (!list || list.length < ENOUGH) continue; const held = deepest.get(row.county_fips); if (!held || list.length > held.list.length) deepest.set(row.county_fips, { row, list }); }
  for (const [fips, { row, list }] of deepest) { for (const winter of list) { const depth = number(winter.depth_ft); put(fips, 'well', Number(winter.winter), depth === null ? null : 0 - depth); } notes.set(`${fips} well`, `well ${row.name || row.site_id}`); }

  // People, work and homes. Counts that only drift are turned into the change from the year before.
  const change = (id, rows, place, year, value) => { const by = new Map(rows.map(row => [`${place(row)} ${year(row)}`, value(row)])); for (const row of rows) { const now = value(row), before = by.get(`${place(row)} ${year(row) - 1}`); if (now !== null && before) put(place(row), id, year(row), (now / before - 1) * 100); } };
  const fips = row => row.county_fips, year = row => Number(row.year), state = () => '20';
  change('growth', await csv('kansas-county-population-estimates/v1/county_population_years.csv'), fips, year, row => number(row.population)); change('growth', await csv('kansas-county-population-estimates/v1/kansas_population_years.csv'), state, year, row => number(row.population));
  const ages = await csv('kansas-county-age/v1/county_age_summary_years.csv'), stateAges = [...Map.groupBy(ages, row => row.year)].map(([when, rows]) => { if (rows.length !== 105) throw new Error(`Ages for ${rows.length} counties in ${when}`); return { year: when, age_65_plus: rows.reduce((sum, row) => sum + Number(row.age_65_plus), 0) }; });
  change('older', ages, fips, year, row => number(row.age_65_plus)); change('older', stateAges, state, year, row => number(row.age_65_plus));
  change('income', await csv('kansas-county-income/v2/county_income_years.csv'), fips, year, row => number(row.median_household_income)); change('income', await csv('kansas-county-income/v2/kansas_income_years.csv'), state, year, row => number(row.median_household_income));
  change('jobs', (await csv('kansas-county-jobs/v1/county_sector_years.csv')).filter(row => row.naics === 'total'), fips, year, row => number(row.employees));
  for (const row of await csv('kansas-county-housing-permits/v1/county_permit_years.csv')) put(row.county_fips, 'homes', Number(row.year), number(row.units_total));

  // Whole-state records.
  const energy = await packed('labs-data-extension', 'energy-shift-'), series = { 'SEDS.TERCB.KS.A': 'home-energy', 'SEDS.PAPRB.KS.A': 'oil' }; for (const [code, id] of Object.entries(series)) change(id, energy.data.records.filter(row => row.seriesId === code), state, year, row => number(row.value));
  const tracks = await packed('labs-data', 'tornado-tracks-'), storms = Map.groupBy(tracks.data.records, row => row.year); for (const [when, rows] of storms) put('20', 'tornadoes', when, rows.length);

  // Month by month from 2020 to 2025, from daily records. A month needs 20 good days.
  const monthOf = date => (Number(date.slice(0, 4)) - FIRST_MONTH) * 12 + Number(date.slice(5, 7)) - 1;
  const byMonth = (place, id, dated) => { const lists = Map.groupBy(dated.filter(([, value]) => value !== null), ([date]) => monthOf(date)); for (const [at, list] of lists) if (list.length >= DAYS_NEEDED) put(place, id, at, mean(list.map(([, value]) => value))); };
  const air = await packed('science-data/daily-air-quality', 'kansas-'); for (const county of air.counties) byMonth(county.id, 'm-air', air.dates.map((date, i) => [date, county.values[i] ? number(county.values[i][0]) : null]));
  for (const [name, county] of [['dodge-city', 'Ford'], ['topeka', 'Shawnee'], ['wichita', 'Sedgwick']]) { const sun = await packed('science-data/sunlight', name); byMonth(fipsOf.get(county), 'm-sun', sun.records.map(row => [row.date, row.allSky === null || row.allSky < 0 ? null : row.allSky])); notes.set(`${fipsOf.get(county)} m-sun`, sun.point.name); }
  for (const [name, county] of [['03067', 'Logan'], ['53974', 'Riley']]) { const soil = await packed('science-data/soil-profile', name), depth = soil.depthsCm.indexOf(10), good = text => { const value = number(text); return value === null || value <= -99 ? null : value; }; for (const [id, field] of [['m-wet', 'moisture'], ['m-soil', 'temperature']]) { byMonth(fipsOf.get(county), id, soil.records.map(row => [row.date, good(row[field][depth])])); notes.set(`${fipsOf.get(county)} ${id}`, `${soil.station.name} station`); } }

  const pack = place => Object.fromEntries(THINGS.flatMap(({ id, clock }) => {
    const values = places.get(place)?.get(id); if (!values || values.size < ENOUGH) return []; const keys = [...values.keys()].sort((a, b) => a - b), first = clock === 'month' ? 0 : keys[0], last = clock === 'month' ? MONTHS - 1 : keys.at(-1), round = value => value === null ? null : Number(value.toFixed(digits.get(id))) + 0;
    return [[id, { from: first, values: Array.from({ length: last - first + 1 }, (_, i) => round(values.get(first + i) ?? null)), ...(notes.has(`${place} ${id}`) ? { at: notes.get(`${place} ${id}`) } : {}) }]];
  }));
  return Object.fromEntries([['20', { name: 'Kansas', area: '', things: pack('20') }], ...counties.map(({ fips: id, name, area }) => [id, { name: `${name} County`, area, things: pack(id) }])]);
}

/** How many census counts of Kansas towns start with each digit from 1 to 9. A count of zero has no first digit and is left out. */
export async function buildTowns() {
  const rows = (await csv('kansas-places/v1/place_population.csv')).map(row => ({ year: Number(row.year), people: Number(row.population) })).filter(row => row.people > 0), years = rows.map(row => row.year), last = Math.max(...years);
  const tally = list => { const digits = Array.from({ length: 9 }, () => 0); for (const { people } of list) digits[Number(String(people)[0]) - 1]++; return digits; };
  return { digits: tally(rows), latest: tally(rows.filter(row => row.year === last)), first: Math.min(...years), last, least: Math.min(...rows.map(row => row.people)), most: Math.max(...rows.map(row => row.people)) };
}
