// Writes app/county-arrival.generated.json: the one fact each Kansas county opens with, and the figure behind every
// line-up. The rule, and each time it was changed, are in docs/county-arrival.md. The order of
// FIGURES is the order of importance; do not reorder it to change who wins.
// Run: node scripts/prepare-county-facts.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { countyHeights, ringsOf, unpackHeights } from '../app/light-table-ground.ts';

export const OUT = 'app/county-arrival.generated.json';
/** A yearly figure uses the newest year that covers this many counties, and any figure needs MIN_RANKED to be ranked. */
export const MIN_COUNTIES = 70, MIN_RANKED = 40;
/** A kind of fact is crowded when more counties than this share it. */
export const CROWDED = 7;
/** The farthest place from the top or the bottom that is still worth saying. */
export const LAST_PLACE = 5;
const D = 'public/data', whole = value => Math.round(value).toLocaleString('en-US'), one = value => value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function csv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(line => Object.fromEntries(head.map((key, i) => [key, line[i]])));
}
const table = async path => csv(await readFile(path, 'utf8'));
const num = value => value === '' || value === undefined || value === null ? null : Number(value);
/** One column for the newest year in which at least MIN_COUNTIES counties have a value. */
function newest(rows, column, counties, keep = () => true) {
  const years = new Map();
  for (const row of rows) if (counties.has(row.county_fips) && keep(row) && num(row[column]) !== null) (years.get(row.year) ?? years.set(row.year, {}).get(row.year))[row.county_fips] = num(row[column]);
  const year = [...years].filter(([, values]) => Object.keys(values).length >= MIN_COUNTIES).map(([y]) => y).sort().at(-1);
  if (!year) throw new Error(`COUNTY_FACTS_NO_YEAR ${column}`);
  return { year: Number(year), values: years.get(year) };
}
const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;

/** Birthplaces in the 1880 census, abroad first, then by how many people they stand for. */
const BORN = [['German Empire', 'Germany'], ['England and Wales'], ['Ireland'], ['Sweden and Norway'], ['British America'], ['Russia'], ['Scotland'], ['Switzerland'], ['France'], ['Born in Kansas', 'Kansas'], ['Illinois'], ['Ohio'], ['Indiana'], ['Missouri'], ['Pennsylvania'], ['Iowa'], ['New York'], ['Kentucky'], ['Tennessee']];

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = value => WORDS[value] ?? whole(value);
/** "one Kansas county has", "three Kansas counties have": the counties that come before this place. */
const before = (rank, has, have, noun = 'Kansas ') => rank === 2 ? `one ${noun}county ${has}` : `${word(rank - 1)} ${noun}counties ${have}`;
const nth = (rank, has, have) => `Only ${before(rank, has, have)}`, compared = (figure, rank, has, have) => `Of ${Object.keys(figure.values).length} counties counted, ${rank === 1 ? `none ${has}` : `only ${word(rank - 1)} ${rank === 2 ? has : have}`}`;
/** Sentences for every place up to LAST_PLACE. `more` completes "has ..." and "have ...". */
const has = (first, more) => rank => rank === 1 ? first : `${nth(rank, 'has', 'have')} ${more}.`;
const is = (first, more) => rank => rank === 1 ? first : `${nth(rank, 'is', 'are')} ${more}.`;

export async function readFigures() {
  const farms = await table(`${D}/kansas-county-farms/v1/county_farms.csv`), counties = new Map(farms.map(row => [row.fips, row.county]));
  const people = await table(`${D}/kansas-county-population-estimates/v1/county_population_years.csv`), now = newest(people, 'population', counties);
  const then = Object.fromEntries(people.filter(row => row.year === '1980').map(row => [row.county_fips, num(row.population)]));
  const area = Object.fromEntries(farms.map(row => [row.fips, num(row.land_area_acres) / 640]));
  const each = make => Object.fromEntries([...counties.keys()].map(fips => [fips, make(fips)]).filter(([, value]) => value !== null && Number.isFinite(value)));
  const age = newest(await table(`${D}/kansas-county-age/v1/county_age_summary_years.csv`), 'median_age', counties);
  const ground = JSON.parse(await readFile('app/journey/ground.generated.json', 'utf8'));
  const climate = (await table(`${D}/kansas-county-climate/v1/county_climate_annual.csv`)).filter(row => +row.year >= 1991 && +row.year <= 2020);
  const normal = column => { const lists = {}; for (const row of climate) (lists[row.fips] ??= []).push(num(row[column])); return each(fips => lists[fips]?.length === 30 ? mean(lists[fips]) : null); };
  const cattle = newest(await table(`${D}/kansas-county-cattle/v1/county_cattle_years.csv`), 'all_cattle_head', counties);
  const beef = newest(await table(`${D}/kansas-county-cattle/v1/county_cattle_years.csv`), 'beef_cows_head', counties);
  const months = await table(`${D}/kansas-county-climate/v1/county_climate_normals.csv`), month = (which, column) => Object.fromEntries(months.filter(row => +row.month === which).map(row => [row.fips, num(row[column])]));
  const places = (await table(`${D}/kansas-places/v1/places.csv`)).filter(row => row.last_counted === '2020' && row.kind === 'city');
  const cropRows = await table(`${D}/kansas-county-crops/v1/county_crop_years.csv`), crop = name => newest(cropRows, 'production_bu', counties, row => row.crop === name);
  const gauges = await table(`${D}/kansas-river-flow/v1/gauges.csv`), best = column => { const out = {}; for (const row of gauges) if (num(row[column]) !== null && counties.has(row.county_fips)) out[row.county_fips] = Math.max(out[row.county_fips] ?? 0, num(row[column])); return out; };
  const bridges = Object.fromEntries(JSON.parse(await readFile('app/county-facts.generated.json', 'utf8')).counties.map(county => [county.fips, county.bridges]));
  const census = await table(`${D}/county-history/v2/county_population.csv`), count = year => Object.fromEntries(census.filter(row => row.year === String(year) && row.population !== '' && counties.has(row.fips)).map(row => [row.fips, num(row.population)]));
  const everyBorn = await table(`${D}/kansas-where-born-1880/v1/where_born_1880.csv`), born = everyBorn.filter(row => counties.has(row.fips_today));
  const moved = newest(await table(`${D}/kansas-county-population-estimates/v1/county_components_years.csv`), 'births', counties);
  const permits = await table(`${D}/kansas-county-housing-permits/v1/county_permit_years.csv`), built = {}; for (const row of permits) if (+row.year >= 2016 && counties.has(row.county_fips)) (built[row.county_fips] ??= []).push(num(row.units_total)); const lastBuilt = Math.max(...permits.map(row => +row.year));
  const work = await table(`${D}/kansas-county-jobs/v1/county_sector_years.csv`), lastWork = Math.max(...work.map(row => +row.year)), latest = work.filter(row => +row.year === lastWork && row.employees !== '' && num(row.employees) > 0);
  const allJobs = Object.fromEntries(latest.filter(row => row.naics === 'total').map(row => [row.county_fips, num(row.employees)]));
  // The Census Bureau changes counts slightly to protect employers: under 2% (its flag G) or under 5% (H). A count changed more, or withheld, stays missing.
  const jobs = naics => Object.fromEntries(latest.filter(row => row.naics === naics && (row.noise_flag === 'G' || row.noise_flag === 'H') && allJobs[row.county_fips]).map(row => [row.county_fips, (num(row.employees) / allJobs[row.county_fips]) * 100]));
  const farmRow = Object.fromEntries(farms.map(row => [row.fips, row])), monthly = Object.fromEntries([1, 7].map(which => [which, month(which, 'temp_mean_f')]));
  const yields = name => newest(cropRows, 'yield_bu_per_acre', counties, row => row.crop === name);
  const wells = await table(`${D}/kansas-groundwater-levels/v1/wells.csv`), deepest = {}; for (const row of wells) if (counties.has(row.county_fips) && num(row.well_depth_ft) !== null) deepest[row.county_fips] = Math.max(deepest[row.county_fips] ?? 0, num(row.well_depth_ft));
  const outline = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8')).counties, lay = JSON.parse(await readFile('app/light-table/ground.generated.json', 'utf8')), relief = {};
  for (const { fips, path } of outline) { const [hash, x, y, width, height] = lay.counties[fips], { low, high } = countyHeights({ x, y, step: lay.countyStep, width, height, feet: unpackHeights(await readFile(`${D}/light-table/ground/${fips}-${hash}.bin`), width, height) }, ringsOf(path)); relief[fips] = Math.round((high - low) / 10) * 10; }
  const wheat = crop('winter_wheat'), corn = crop('corn'), sorghum = crop('sorghum'), soybeans = crop('soybeans');

  const pop = { label: 'Census Bureau population estimates', file: `${D}/kansas-county-population-estimates/v1/county_population_years.csv`, section: 'county-population' };
  const farm = { label: 'USDA Census of Agriculture', file: `${D}/kansas-county-farms/v1/county_farms.csv`, section: 'county-farms' };
  const nclimdiv = { label: 'NOAA nClimDiv', file: `${D}/kansas-county-climate/v1/county_climate_annual.csv`, section: 'county-climate' };
  const nass = { label: 'USDA National Agricultural Statistics Service', section: 'county-crops', file: `${D}/kansas-county-crops/v1/county_crop_years.csv` };
  const ground3d = { label: 'USGS 3D Elevation Program', file: 'app/light-table/ground.generated.json', section: null };
  const cbp = { label: 'Census Bureau County Business Patterns', file: `${D}/kansas-county-jobs/v1/county_sector_years.csv`, section: 'county-jobs' };
  const share = (id, naics, words) => { const values = jobs(naics); return { id, kind: 'jobs', light: 'people', year: lastWork, values, show: value => `${one(value)}%`, unit: `of jobs are ${words}`, caption: `Taller means more of the jobs are ${words}.`, source: cbp,
    ends: { high: rank => `${compared({ values }, rank, 'has', 'have')} more of ${rank > 2 ? 'their' : 'its'} jobs ${words}.` } }; };
  const acre = (id, name, figure) => ({ id, kind: 'crops', light: 'crops', year: figure.year, values: figure.values, show: one, unit: `bushels of ${name} from an acre`, caption: `Taller means more ${name} from each acre.`, source: nass,
    ends: { high: rank => `${compared(figure, rank, 'got', 'got')} more ${name} from an acre in ${figure.year}.` } });
  const usgs = { label: 'USGS stream gauges', file: `${D}/kansas-river-flow/v1/gauges.csv`, section: 'county-rivers' };
  const kdot = { label: 'KDOT bridge inventory', file: 'app/county-facts.generated.json', section: 'county-bridges' };
  const bushels = value => `${one(value / 1e6)} million`;
  // The crop file has no figure for some counties each year, so these sentences say how many were compared.
  const grew = (name, figure) => ({ high: rank => `${compared(figure, rank, 'grew', 'grew')} more ${name} in ${figure.year}.` });
  return { counties, figures: [
    { id: 'people', kind: 'people', light: 'people', year: now.year, values: now.values, show: whole, unit: 'people', caption: 'Taller means more people.', source: pop,
      ends: { high: has('More people live here than in any other Kansas county.', 'more people'), low: has('Fewer people live here than in any other Kansas county.', 'fewer people') } },
    { id: 'age', kind: 'age', light: 'people', year: age.year, values: age.values, show: one, unit: 'median age', caption: 'Taller means an older population.', source: { label: 'Census Bureau population estimates', file: `${D}/kansas-county-age/v1/county_age_summary_years.csv`, section: 'county-age' },
      ends: { low: is('This is the youngest county in Kansas.', 'younger'), high: is('The people here are the oldest in Kansas.', 'older') } },
    { id: 'height', kind: 'ground', light: 'land', year: null, values: ground.counties, show: whole, unit: 'feet above the sea, on average', caption: 'Taller means higher ground.', source: { label: 'USGS 3D Elevation Program', file: 'app/journey/ground.generated.json', section: null },
      ends: { high: is('This is the highest county in Kansas.', 'higher above the sea'), low: is('This is the lowest-lying county in Kansas.', 'closer to sea level') } },
    { id: 'rain', kind: 'rain', light: 'sky', year: '1991–2020', values: normal('precip_in'), show: one, unit: 'inches of rain and snow a year', caption: 'Taller means more rain and snow.', source: nclimdiv,
      ends: { high: is('This is the wettest county in Kansas.', 'wetter'), low: is('This is the driest county in Kansas.', 'drier') } },
    { id: 'warmth', kind: 'heat', light: 'sky', year: '1991–2020', values: normal('temp_mean_f'), show: one, unit: '°F, the average over a year', caption: 'Taller means warmer.', source: nclimdiv,
      ends: { high: is('This is the warmest county in Kansas.', 'warmer'), low: is('This is the coolest county in Kansas.', 'cooler') } },
    { id: 'size', kind: 'size', light: 'land', year: 2022, values: area, show: whole, unit: 'square miles of land', caption: 'Taller means more land.', source: farm,
      ends: { high: is('This is the largest county in Kansas.', 'larger'), low: is('This is the smallest county in Kansas.', 'smaller') } },
    { id: 'room', kind: 'people', light: 'people', year: now.year, values: each(fips => now.values[fips] / area[fips]), show: one, unit: 'people per square mile', caption: 'Taller means people live closer together.', source: pop, uses: [farm.file],
      ends: { high: is('Neighbors live closer together here than anywhere else in Kansas.', 'more closely settled'), low: has('People have more room here than anywhere else in Kansas.', 'more room per person') } },
    { id: 'growth', kind: 'growth', light: 'people', year: now.year, values: each(fips => Math.max(0, (now.values[fips] / then[fips] - 1) * 100)), show: value => `${whole(value)}%`, unit: 'more people than in 1980', caption: 'Taller means more growth since 1980. Flat means none.', source: pop,
      ends: { high: has('No Kansas county has grown faster since 1980.', 'grown faster since 1980') } },
    { id: 'cattle', kind: 'livestock', light: 'crops', year: cattle.year, values: cattle.values, show: whole, unit: 'cattle', caption: 'Taller means more cattle.', source: { ...nass, file: `${D}/kansas-county-cattle/v1/county_cattle_years.csv`, section: 'county-cattle' },
      ends: { high: has('More cattle live here than in any other Kansas county.', 'more cattle') } },
    { id: 'beef', kind: 'livestock', light: 'crops', year: beef.year, values: beef.values, show: whole, unit: 'beef cows', caption: 'Taller means more beef cows.', source: { ...nass, file: `${D}/kansas-county-cattle/v1/county_cattle_years.csv`, section: 'county-cattle' },
      ends: { high: has('No Kansas county has more beef cows.', 'more beef cows') } },
    { id: 'herd', kind: 'livestock', light: 'crops', year: now.year, values: each(fips => cattle.values[fips] / now.values[fips]), show: whole, unit: 'cattle for every person', caption: 'Taller means more cattle for every person.', source: { ...nass, file: `${D}/kansas-county-cattle/v1/county_cattle_years.csv`, section: 'county-cattle' }, uses: [pop.file],
      ends: { high: has('Cattle outnumber people here more than anywhere else in Kansas.', 'more cattle for every person') } },
    { id: 'wheat', kind: 'crops', light: 'crops', year: wheat.year, values: wheat.values, show: bushels, unit: 'bushels of winter wheat', caption: 'Taller means more wheat.', source: nass,
      ends: grew('winter wheat', wheat) },
    { id: 'corn', kind: 'crops', light: 'crops', year: corn.year, values: corn.values, show: bushels, unit: 'bushels of corn', caption: 'Taller means more corn.', source: nass,
      ends: grew('corn', corn) },
    { id: 'sorghum', kind: 'crops', light: 'crops', year: sorghum.year, values: sorghum.values, show: bushels, unit: 'bushels of sorghum', caption: 'Taller means more sorghum.', source: nass,
      ends: grew('sorghum', sorghum) },
    { id: 'soybeans', kind: 'crops', light: 'crops', year: soybeans.year, values: soybeans.values, show: bushels, unit: 'bushels of soybeans', caption: 'Taller means more soybeans.', source: nass,
      ends: grew('soybeans', soybeans) },
    { id: 'farms', kind: 'farms', light: 'crops', year: 2022, values: Object.fromEntries(farms.map(row => [row.fips, num(row.farms_2022)])), show: whole, unit: 'farms', caption: 'Taller means more farms.', source: farm,
      ends: { high: has('No Kansas county has more farms.', 'more farms') } },
    { id: 'farmland', kind: 'farms', light: 'crops', year: 2022, values: Object.fromEntries(farms.map(row => [row.fips, num(row.percent_in_farms_2022)])), show: value => `${one(value)}%`, unit: 'of the land is in farms', caption: 'Taller means more of the land is farmed.', source: farm,
      ends: { high: has('No Kansas county gives more of its land to farming.', 'more of their land in farms') } },
    { id: 'july', kind: 'heat', light: 'sky', year: '1991–2020', values: month(7, 'temp_max_mean_f'), show: one, unit: '°F, the usual July afternoon', caption: 'Taller means hotter July afternoons.', source: nclimdiv,
      ends: { high: has('No Kansas county has hotter July afternoons.', 'hotter July afternoons'), low: has('No Kansas county has milder July afternoons.', 'milder July afternoons') } },
    { id: 'january', kind: 'heat', light: 'sky', year: '1991–2020', values: month(1, 'temp_mean_f'), show: one, unit: '°F, the January average', caption: 'Taller means a milder January.', source: nclimdiv,
      ends: { high: has('No Kansas county has a milder January.', 'a milder January'), low: has('No Kansas county has a colder January.', 'a colder January') } },
    { id: 'towns', kind: 'towns', light: 'people', year: 2020, values: each(fips => places.filter(row => row.county_fips === fips).length), show: whole, unit: 'cities', caption: 'Taller means more cities.', source: { label: 'Census of 2020', file: `${D}/kansas-places/v1/places.csv`, section: 'county-towns' },
      ends: { high: has('No Kansas county has more cities.', 'more cities') } },
    { id: 'relief', kind: 'ground', light: 'land', year: null, values: relief, show: whole, unit: 'feet from the lowest ground to the highest', caption: 'Taller means a bigger climb from the lowest ground to the highest.', source: ground3d,
      ends: { high: has('No Kansas county climbs farther from its lowest ground to its highest.', 'a bigger climb from lowest to highest ground'), low: is('This is the flattest county in Kansas, from lowest ground to highest.', 'flatter, from lowest ground to highest') } },
    { id: 'swing', kind: 'heat', light: 'sky', year: '1991–2020', values: each(fips => monthly[7][fips] - monthly[1][fips]), show: one, unit: '°F between January and July', caption: 'Taller means a bigger change from winter to summer.', source: nclimdiv,
      ends: { high: has('No Kansas county changes more from January to July.', 'a bigger change from January to July'), low: has('No Kansas county changes less from January to July.', 'a smaller change from January to July') } },
    { id: 'births', kind: 'growth', light: 'people', year: moved.year, values: each(fips => (moved.values[fips] / now.values[fips]) * 1000), show: one, unit: 'births for every 1,000 people', caption: 'Taller means more births for every 1,000 people.', source: { ...pop, file: `${D}/kansas-county-population-estimates/v1/county_components_years.csv` }, uses: [pop.file],
      ends: { high: rank => rank === 1 ? `No Kansas county had more births for its size in ${moved.year}.` : `In ${moved.year} only ${before(rank, 'had', 'had')} more births for ${rank === 2 ? 'its' : 'their'} size.` } },
    { id: 'homes', kind: 'growth', light: 'people', year: `2016–${lastBuilt}`, values: each(fips => built[fips]?.every(value => value !== null) ? (built[fips].reduce((sum, value) => sum + value, 0) / now.values[fips]) * 1000 : null), show: one, unit: 'new homes permitted for every 1,000 people', caption: 'Taller means more new homes for every 1,000 people.', source: { label: 'Census Bureau building permits', file: `${D}/kansas-county-housing-permits/v1/county_permit_years.csv`, section: 'county-housing' }, uses: [pop.file],
      ends: { high: rank => `Since 2016, ${rank === 1 ? 'no Kansas county has' : `only ${before(rank, 'has', 'have')}`} permitted more new homes for ${rank > 2 ? 'their' : 'its'} size.` } },
    share('factories', '31', 'in factories'), share('drilling', '21', 'in mining, oil and gas'), share('hauling', '48', 'in transport'), share('care', '62', 'in health care'), share('shops', '44', 'in stores'), share('tables', '72', 'in hotels and restaurants'),
    { id: 'farmsize', kind: 'farms', light: 'crops', year: 2022, values: each(fips => num(farmRow[fips].land_in_farms_acres_2022) / num(farmRow[fips].farms_2022)), show: whole, unit: 'acres in the average farm', caption: 'Taller means bigger farms.', source: farm,
      ends: { high: has('Farms here are bigger, on average, than anywhere else in Kansas.', 'bigger farms, on average'), low: has('Farms here are smaller, on average, than anywhere else in Kansas.', 'smaller farms, on average') } },
    { id: 'harvest', kind: 'farms', light: 'crops', year: 2022, values: each(fips => { const acres = num(farmRow[fips].harvested_acres_2022); return acres === null ? null : (acres / num(farmRow[fips].land_area_acres)) * 100; }), show: value => `${one(value)}%`, unit: 'of the land was harvested', caption: 'Taller means more of the land was harvested.', source: farm,
      ends: { high: rank => rank === 1 ? 'No Kansas county harvested more of its land in 2022.' : `In 2022 only ${before(rank, 'harvested', 'harvested')} more of ${rank === 2 ? 'its' : 'their'} land.` } },
    acre('wheat-acre', 'wheat', yields('winter_wheat')), acre('corn-acre', 'corn', yields('corn')), acre('soybeans-acre', 'soybeans', yields('soybeans')),
    { id: 'well', kind: 'wells', deep: true, light: 'water', year: null, values: deepest, show: whole, unit: 'feet, the deepest well measured here', caption: 'Taller means a deeper well.', source: { label: 'USGS groundwater wells', file: `${D}/kansas-groundwater-levels/v1/wells.csv`, section: 'county-groundwater' },
      ends: { high: has('The deepest well USGS has measured in Kansas is here.', 'a deeper measured well') } },
    { id: 'gauge', kind: 'river', deep: true, light: 'water', year: null, values: best('complete_years'), show: whole, unit: 'complete years of measuring one river', caption: 'Taller means a longer river record.', source: usgs,
      ends: { high: has('No river gauge in Kansas has a longer record than one here.', 'a longer river record') } },
    { id: 'longbridge', kind: 'bridges', deep: true, light: 'land', year: null, values: each(fips => bridges[fips].longestFt), show: whole, unit: 'feet, the longest bridge on record', caption: 'Taller means a longer bridge.', source: kdot,
      ends: { high: has('The longest bridge in the Kansas inventory is here.', 'a longer bridge') } },
    { id: 'bridges', kind: 'bridges', deep: true, light: 'land', year: null, values: each(fips => bridges[fips].records), show: whole, unit: 'bridge records', caption: 'Taller means more bridges on record.', source: kdot,
      ends: { high: has('No Kansas county has more bridges on record.', 'more bridges on record') } },
    { id: 'first', kind: 'first', deep: true, light: 'people', year: 1860, values: count(1860), show: whole, unit: 'people in 1860', caption: 'Taller means more people in 1860.', few: true, source: { label: 'Census of 1860, Kansas State Historical Society table', file: `${D}/county-history/v2/county_population.csv`, section: 'county-history' },
      ends: { high: rank => rank === 1 ? 'In 1860 this was the biggest county in Kansas.' : `In 1860 only ${before(rank, 'had', 'had')} more people.` } },
    { id: 'in1890', kind: 'first', deep: true, light: 'people', year: 1890, values: count(1890), show: whole, unit: 'people in 1890', caption: 'Taller means more people in 1890.', source: { label: 'Census of 1890, Kansas State Historical Society table', file: `${D}/county-history/v2/county_population.csv`, section: 'county-history' },
      ends: { high: rank => rank === 1 ? 'In 1890 this was the biggest county in Kansas.' : `In 1890 only ${before(rank, 'had', 'had')} more people.` } },
    ...BORN.map(([place, name = place]) => {
      // Every county's birthplaces add up to its whole population, so a place that is not listed had nobody.
      const values = {}; for (const row of born) if (num(row.county_population) >= 200) { values[row.fips_today] ??= 0; if (row.birthplace === place) values[row.fips_today] = (num(row.people) / num(row.county_population)) * 100; }
      // Counties that no longer exist cannot open a page, but they still count when a place is claimed.
      const gone = everyBorn.filter(row => !counties.has(row.fips_today) && row.birthplace === place && num(row.county_population) >= 200).map(row => (num(row.people) / num(row.county_population)) * 100);
      const people = Object.fromEntries(born.filter(row => row.birthplace === place).map(row => [row.fips_today, num(row.people)]));
      return { deep: true, kind: 'born', id: `born-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`, light: 'people', year: 1880, values, gone, people, show: value => `${one(value)}%`, unit: `of people in 1880 were born in ${name}`, caption: `Taller means more people born in ${name}.`, source: { label: 'Census of 1880, birthplaces by county', file: `${D}/kansas-where-born-1880/v1/where_born_1880.csv`, section: null, href: '/labs/where-from-1875' },
        ends: { high: rank => rank === 1 ? `In 1880, no Kansas county had a bigger share born in ${name}.` : `In 1880, only ${before(rank, 'had', 'had', '')} a bigger share born in ${name}.` } };
    }),
  ].map(figure => ({ ...figure, of: Object.keys(figure.values).length })).filter(figure => figure.few || figure.of >= MIN_RANKED), };
}

/** Place in a figure, counted from one end. Null when another county shows the same figure. */
export function placeOf(figure, fips, end) {
  const own = figure.values[fips];
  if (own === undefined) return null;
  const shown = figure.show(own), others = [...Object.entries(figure.values).filter(([other]) => other !== fips), ...(figure.gone ?? []).map(value => ['', value])];
  if (others.some(([, value]) => figure.show(value) === shown)) return null;
  return 1 + others.filter(([, value]) => end === 'high' ? value > own : value < own).length;
}

/** Every place this county holds, strongest first: first places before second ones and so on, everyday figures before the older and quieter records. */
export function rankedFacts(figures, fips) {
  const found = [];
  figures.forEach((figure, order) => { for (const end of Object.keys(figure.ends)) {
    const rank = placeOf(figure, fips, end);
    if (rank === null || rank > LAST_PLACE || (figure.people && figure.people[fips] < 50)) continue;
    // Fourth and fifth are farther down the list than any quieter second or third.
    found.push({ kind: figure.kind, figure, end, rank, weak: rank === 1 ? (figure.deep ? 2 : 0) : rank <= 3 ? (figure.deep ? 3 : 1) : figure.deep ? 5 : 4, order });
  } });
  return found.sort((x, y) => x.weak - y.weak || x.order - y.order || x.rank - y.rank);
}

/** "SF SOLOMON R AT OSBORNE, KS" is the South Fork Solomon River. Only the part before the place is a river name. */
const SHORT = { R: 'River', C: 'Creek', L: 'Little', SF: 'South Fork', NF: 'North Fork', M: 'Middle', BR: 'Branch', DES: 'des' };
export const riverName = name => name.replace(/ (NR|AT|AB|BL|NEAR|ABOVE|BELOW) .*$/, '').split(' ').map(part => SHORT[part] ?? part[0] + part.slice(1).toLowerCase()).join(' ');

const LON_KM = 111.32 * Math.cos((38.5 * Math.PI) / 180), LAT_KM = 111.32;
/** Kilometers from a place to the nearest stretch of a drawn river. */
export function awayFrom(lines, [lon, lat]) {
  let best = Infinity;
  for (const line of lines) for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], dx = (line[i][0] - ax) * LON_KM, dy = (line[i][1] - ay) * LAT_KM, px = (lon - ax) * LON_KM, py = (lat - ay) * LAT_KM, t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(px - dx * t, py - dy * t)); }
  return best;
}
/** Facts that belong to one place and rank nobody. Every one here can be shown happening on the land. */
export async function readRecords() {
  const versions = await table(`${D}/county-history/v2/county_versions.csv`), gauges = await table(`${D}/kansas-river-flow/v1/gauges.csv`), census = await table(`${D}/county-history/v2/county_population.csv`);
  const spots = Object.fromEntries((await table(`${D}/kansas-watersheds/v1/gauges.csv`)).map(row => [row.site_no, [num(row.longitude), num(row.latitude)]])), flows = {};
  for (const row of await table(`${D}/kansas-river-flow/v1/gauge_annual_flow.csv`)) (flows[row.site_no] ??= []).push([Number(row.water_year), num(row.mean_cfs)]);
  const drawn = Object.fromEntries(JSON.parse(await readFile(`public${JSON.parse(await readFile('app/light-table/records.generated.json', 'utf8')).hrefs.rivers}`, 'utf8')).rivers.map(river => [river.name, river.lines]));
  const borders = { label: 'Atlas of Historical County Boundaries, Newberry Library', file: `${D}/county-history/v2/county_versions.csv`, section: 'county-history' };
  return fips => {
    const facts = [], last = versions.filter(row => row.fips === fips && row.end_date === '2000-12-31')[0], own = versions.filter(row => row.county_id === last.county_id).sort((a, b) => a.start_date.localeCompare(b.start_date));
    const created = own[0].start_date, areas = own.length, still = areas === 1, drawnIn = created.slice(0, 4), settled = own.at(-1).start_date.slice(0, 4);
    // The longest record on a river this site draws. Creeks and rivers with no line on the map can't be shown rising and falling.
    const gauge = gauges.filter(row => row.county_fips === fips && Number(row.complete_years) >= 60 && spots[row.site_no] && drawn[riverName(row.name)] && awayFrom(drawn[riverName(row.name)], spots[row.site_no]) <= 1).sort((a, b) => b.complete_years - a.complete_years)[0];
    if (gauge) {
      const years = flows[gauge.site_no].sort((a, b) => a[0] - b[0]), high = years.reduce((a, b) => b[1] > a[1] ? b : a), low = years.reduce((a, b) => b[1] < a[1] ? b : a), dry = years.filter(([, flow]) => flow === 0).length, name = riverName(gauge.name), base = { kind: 'river', light: 'water', river: name, site: gauge.site_no, at: spots[gauge.site_no], from: years[0][0], flows: Array.from({ length: years.at(-1)[0] - years[0][0] + 1 }, (_, i) => years.find(([year]) => year === years[0][0] + i)?.[1] ?? null), year: `${gauge.first_year}–${gauge.last_year}`, source: { label: `USGS stream gauge ${gauge.site_no}`, file: `${D}/kansas-river-flow/v1/gauge_annual_flow.csv`, section: 'county-rivers' } };
      facts.push(dry ? { ...base, value: dry, show: whole(dry), unit: `whole ${dry === 1 ? 'year' : 'years'} with no flow, of ${years.length} measured`, sentence: `The ${name} ${dry === 1 ? 'once went a whole year' : `has gone ${word(dry)} whole years`} without flowing here.` }
        : { ...base, value: Math.round(high[1] / low[1]), show: whole(high[1] / low[1]), unit: `times the water, ${high[0]} against ${low[0]}`, sentence: `One year the ${name} carried ${whole(high[1] / low[1])} times the water of another.` });
    }
    const first = census.filter(row => row.fips === fips && Number(row.population) > 0).sort((a, b) => a.year - b.year)[0], people = Number(first.population);
    // Some tables carry a count from before the county was drawn as it is now. That is another county's count.
    if (people <= 1000 && created <= `${first.year}-06-01`) facts.push({ kind: 'first', light: 'people', value: people, show: whole(people), unit: `${people === 1 ? 'person' : 'people'} in ${first.year}`, year: Number(first.year), sentence: `The first census of this county, in ${first.year}, counted ${word(people)} people.`, source: { label: `Census of ${first.year}, Kansas State Historical Society table`, file: `${D}/county-history/v2/county_population.csv`, section: 'county-history' } });
    const borderFact = { kind: 'borders', light: 'land', source: borders };
    facts.push(still ? { ...borderFact, value: Number(drawnIn), show: drawnIn, unit: 'the year these borders were drawn', year: Number(drawnIn), sentence: `These borders were drawn in ${drawnIn} and have never moved.` }
      : { ...borderFact, changes: own.map(row => { const [year, month, day] = row.start_date.split('-').map(Number); return Math.round((year + (month - 1) / 12 + (day - 1) / 372) * 100) / 100; }), value: areas - 1, show: String(areas - 1), unit: `${areas === 2 ? 'change' : 'changes'} on record, ${drawnIn} to ${settled}`, year: Number(settled), sentence: `This county changed ${areas === 2 ? 'once' : areas === 3 ? 'twice' : `${word(areas - 1)} times`} before its borders settled in ${settled}.` });
    return facts;
  };
}

/** Shares the kinds of fact out. Every county starts with its strongest place, or its own record if it holds none. Then,
 * while a kind is crowded, the county that gives up least moves to a kind at least two counties smaller. A county that
 * is first in Kansas at something everyday never moves. `choices` holds each county's facts, strongest first. */
export function shareOut(choices) {
  const picked = Object.fromEntries(Object.entries(choices).map(([id, list]) => [id, list[0]])), size = kind => Object.values(picked).filter(choice => choice.kind === kind).length;
  const said = () => new Set(Object.values(picked).map(choice => choice.says));
  // Two counties never open with the same sentence.
  for (const [id, list] of Object.entries(choices)) { const same = Object.entries(picked).some(([other, choice]) => other < id && choice.says === picked[id].says); if (same) picked[id] = list.find(choice => !said().has(choice.says)) ?? picked[id]; }
  for (;;) {
    const moves = [], taken = said();
    for (const [id, list] of Object.entries(choices)) { const from = picked[id], many = size(from.kind); if (from.weak === 0 || many <= CROWDED) continue;
      for (const to of list) { const gain = many - size(to.kind); if (to.kind !== from.kind && gain >= 2 && !taken.has(to.says)) moves.push({ id, to, many, lost: to.weak - from.weak, gain }); } }
    if (!moves.length) return picked;
    const best = moves.sort((a, b) => b.many - a.many || a.lost - b.lost || b.gain - a.gain || a.to.order - b.to.order || a.id.localeCompare(b.id))[0]; picked[best.id] = best.to;
  }
}

export async function chooseFacts() {
  const { counties, figures } = await readFigures(), records = await readRecords(), choices = {}, facts = {}, used = new Set();
  for (const fips of counties.keys()) choices[fips] = [...rankedFacts(figures, fips).map(place => ({ ...place, says: place.figure.ends[place.end](place.rank) })), ...records(fips).map((fact, i) => ({ kind: fact.kind === 'first' ? 'first census' : fact.kind, fact, says: fact.sentence, weak: 3, order: 1000 + i }))].sort((a, b) => a.weak - b.weak || a.order - b.order);
  for (const [fips, { fact, figure, end, rank }] of Object.entries(shareOut(choices))) {
    const name = counties.get(fips); if (fact) { facts[fips] = { name, ...fact }; continue; }
    const value = figure.values[fips]; used.add(figure.id);
    facts[fips] = { name, kind: 'rank', figure: figure.id, group: figure.kind, light: figure.light, value, show: figure.show(value), unit: figure.unit, year: figure.year, rank, end, of: figure.of, sentence: figure.ends[end](rank), source: figure.source };
  }
  return { counties: [...counties.keys()], facts, figures: figures.filter(figure => used.has(figure.id)) };
}

/** `gone` holds counties that no longer exist but were counted that year. Three decimals are finer than any figure is shown. A county without a figure stays null, never zero. */
export async function build() {
  const { counties, facts, figures } = await chooseFacts();
  return { counties, facts, figures: Object.fromEntries(figures.map(({ id, unit, year, caption, of, values, gone }) => [id, { unit, year, caption, of, ...(gone?.length ? { gone } : {}), values: counties.map(fips => values[fips] === undefined ? null : Math.round(values[fips] * 1000) / 1000) }])) };
}
/** The list anyone can read like a local would. */
export const factList = ({ facts }) => `# One fact for every Kansas county

Made by \`node scripts/prepare-county-facts.mjs\`. Do not edit by hand. The rule is in [county-arrival.md](county-arrival.md).

| County | What the page says | Figure | Year | Place | Source |
| --- | --- | --- | --- | --- | --- |
${Object.values(facts).map(fact => `| ${fact.name} | ${fact.sentence} | ${fact.show} ${fact.unit} | ${fact.year ?? 'no single year'} | ${fact.kind === 'rank' ? `${['', '1st', '2nd', '3rd', '4th', '5th'][fact.rank]} from the ${fact.end === 'high' ? 'top' : 'bottom'} of ${fact.of}` : 'its own record'} | ${fact.source.label} |`).join('\n')}
`;

if (process.argv[2] === '--try') {
  const { facts } = await chooseFacts(), said = new Map();
  for (const f of Object.values(facts)) { const words = f.sentence.split(' ').length; said.set(f.sentence, [...(said.get(f.sentence) ?? []), f.name]); if (f.kind !== 'rank' || words > 14) console.log(f.name, '|', f.sentence, '|', f.show, f.unit, words > 14 ? `*** ${words}` : ''); }
  console.log([...said].filter(([, names]) => names.length > 1));
}
else if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const made = await build();
  await writeFile(OUT, `${JSON.stringify(made)}\n`);
  await writeFile('docs/county-facts.md', factList(made));
  console.log(`${OUT}: ${Object.keys(made.facts).length} counties, ${Object.keys(made.figures).length} figures`);
}
