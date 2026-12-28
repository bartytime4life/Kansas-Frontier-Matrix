// Packs the records behind four of the Field Lab's instruments from files the site already publishes: pollen counts from
// Cheyenne Bottoms, earthquakes of magnitude 2.5 and up, yearly river flow, and tornadoes by year and rating.
import { readFile, readdir } from 'node:fs/promises';

const json = async path => JSON.parse(await readFile(path, 'utf8'));
/** A plain CSV reader that keeps commas inside quotes. */
export function readCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) { const at = text[i]; if (quoted) { if (at !== '"') cell += at; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else if (at === '"') quoted = true; else if (at === ',') { row.push(cell); cell = ''; } else if (at === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (at !== '\r') cell += at; }
  if (cell || row.length) { row.push(cell); rows.push(row); } const [head, ...body] = rows; return body.map(values => Object.fromEntries(head.map((name, i) => [name, values[i]])));
}
const SHORT = { R: 'River', C: 'Creek', CR: 'Creek', NR: 'near', AB: 'above', BL: 'below', AT: 'at', L: 'Little', N: 'North', NF: 'North Fork', SF: 'South Fork', LK: 'Lake', RE: 'Reservoir', HWY: 'Highway', ST: 'State', DES: 'des', AND: 'and', LA: 'La', WAKEENEY: 'WaKeeney', DESOTO: 'De Soto', MCCUNE: 'McCune' };
/** "ARKANSAS R NR COOLIDGE, KS" is the agency's shorthand; this is the same name in full. */
export function plainGauge(name) {
  const [body, state] = name.split(/,\s*(?=[A-Z]{2}$)/), words = body === body.toUpperCase() ? body.split(/\s+/).map(word => SHORT[word] ?? (word === 'KS-MO' ? 'Kansas-Missouri' : word.charAt(0) + word.slice(1).toLowerCase())).join(' ') : body;
  const full = words.replace(/State Line$/, 'state line').replace(/Hundred and Ten Mile/, 'Hundred and Ten Mile'), split = / (at|near|above|below) /.exec(full);
  return { river: split ? full.slice(0, split.index) : full, where: `${split ? full.slice(split.index + 1) : ''}${state && state !== 'KS' ? `, ${{ NE: 'Nebraska', OK: 'Oklahoma', MO: 'Missouri', CO: 'Colorado' }[state] ?? state}` : ''}` };
}
export const FIRST_GAUGE = '07139000', ENOUGH_YEARS = 30, LEAST = 2.5;
export const RATINGS = ['F/EF0', 'F/EF1', 'F/EF2', 'F/EF3', 'F/EF4', 'F/EF5', 'Unknown'];

export async function buildTools() {
  const core = await json('app/labs/pollen-core/pollen-core.json');
  const microscope = { source: { url: core.source.rawUrl, citation: core.source.citation, doi: core.source.doi, archived: core.source.archiveDate, breakCm: core.source.breakCm }, levels: core.samples.map(({ depthCm, counts, denominator }) => { const row = [counts.grass, counts.trees, counts.artemisia, counts.otherHerbs]; if (row.reduce((a, b) => a + b, 0) !== denominator) throw new Error(`The grains at ${depthCm} cm don't add up.`); return [depthCm, ...row]; }) };

  const quakes = readCsv(await readFile('public/data/kansas-county-earthquakes/v1/county_earthquakes.csv', 'utf8')).filter(row => Number(row.magnitude) >= LEAST).sort((a, b) => a.time_utc < b.time_utc ? -1 : 1);
  const counties = [...new Set(quakes.map(row => row.county))].sort();
  const seismograph = { least: LEAST, source: 'https://earthquake.usgs.gov/earthquakes/search/', release: 'Kansas county earthquakes v1', counties, quakes: quakes.map(row => [row.date_utc, Number(row.magnitude), counties.indexOf(row.county), row.event_id]) };

  const map = await json('app/arrive/kansas.generated.json'), at = new Map(readCsv(await readFile('public/data/kansas-watersheds/v1/gauges.csv', 'utf8')).map(row => [row.site_no, row])), flows = new Map();
  for (const row of readCsv(await readFile('public/data/kansas-river-flow/v1/gauge_annual_flow.csv', 'utf8'))) { if (!flows.has(row.site_no)) flows.set(row.site_no, []); flows.get(row.site_no).push([Number(row.water_year), Number(row.mean_cfs)]); }
  const gauges = [], years = {};
  for (const row of readCsv(await readFile('public/data/kansas-river-flow/v1/gauges.csv', 'utf8'))) {
    const list = flows.get(row.site_no); if (!list || list.length < ENOUGH_YEARS) continue; const spot = at.get(row.site_no); if (!spot) throw new Error(`No place for gauge ${row.site_no}`); list.sort((a, b) => a[0] - b[0]);
    const { river, where } = plainGauge(row.name); gauges.push({ id: row.site_no, river, where, county: row.county, x: Math.round(map.at.x + (Number(spot.longitude) - map.at.lon) * map.at.perLon), y: Math.round(map.at.y + (map.at.lat - Number(spot.latitude)) * map.at.perLat) }); years[row.site_no] = list;
  }
  const river = { source: 'https://waterdata.usgs.gov/', release: 'Kansas river flow v1', first: { id: FIRST_GAUGE, years: years[FIRST_GAUGE] }, gauges };

  const name = (await readdir('public/labs-data')).find(file => /^tornado-tracks-/.test(file)), tracks = await json(`public/labs-data/${name}`), perYear = new Map();
  for (const row of tracks.data.records) { if (!perYear.has(row.year)) perYear.set(row.year, RATINGS.map(() => 0)); const which = RATINGS.indexOf(row.rating); if (which < 0) throw new Error(`Unknown rating ${row.rating}`); perYear.get(row.year)[which]++; }
  const first = Math.min(...perYear.keys()), last = Math.max(...perYear.keys());
  const storms = { first, last, ratings: RATINGS, source: tracks.sources[0].url, years: Array.from({ length: last - first + 1 }, (_, i) => { const counts = perYear.get(first + i); if (!counts) throw new Error(`No tornadoes listed in ${first + i}`); return counts; }) };
  return { microscope, seismograph, river, storms, years };
}
