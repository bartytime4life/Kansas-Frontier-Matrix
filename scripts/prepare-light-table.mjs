// Packs the records behind /light-table into small files the browser reads:
//   surface: every Kansas place with a 2020 census count
//   below:   every well read in the latest winter on record (the state's readings after winter 2015), and every catalogued earthquake
//   people:  every place's count at each census back to 1900, and wells: every well's winter depth since 1961, for the
//            years to play; loaded only then
//   rivers:  the named rivers of data/lab-sources/light-table-paths, as drawn there
// Inputs are the released tables already in this repository, and their checksums are checked first. No value is changed
// except rounding: 4 decimals of latitude and longitude (about 11 meters), tenths of a foot, hundredths of a kilometer.
// No network. Run after a release changes: node scripts/prepare-light-table.mjs
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';
import { readStateWells } from './prepare-kansas-groundwater.mjs';

export const OUT = 'public/data/light-table';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
async function release(dir, names) {
  const sums = new Map((await readFile(`${dir}/sha256sums.txt`, 'utf8')).trim().split('\n').map(line => line.split(/\s+/).reverse()));
  return Object.fromEntries(await Promise.all(names.map(async name => {
    const bytes = await readFile(`${dir}/${name}`);
    if (sha256(bytes) !== sums.get(name)) throw new Error(`LIGHT_TABLE_CHECKSUM ${dir}/${name}`);
    return [name, name.endsWith('.json') ? JSON.parse(bytes) : parseCsv(bytes.toString('utf8'))];
  })));
}
const places = value => Math.round(Number(value) * 1e4) / 1e4, round = (value, digits) => Math.round(Number(value) * 10 ** digits) / 10 ** digits;
/** A blank in a released table is a missing value, never zero. */
const has = value => value !== undefined && value !== '' && Number.isFinite(Number(value));

export async function buildLightTable() {
  const towns = await release('public/data/kansas-places/v1', ['places.csv', 'place_population.csv']);
  const wells = await release('data/kansas-groundwater-levels-v1', ['wells.csv', 'winter_levels.csv', 'validation_report.json']);
  const quakes = await release('data/kansas-county-earthquakes-v1', ['county_earthquakes.csv', 'validation_report.json']);
  const place = new Map(towns['places.csv'].map(row => [row.place_id, row])), well = new Map(wells['wells.csv'].map(row => [row.site_id, row]));
  const census = Math.max(...towns['place_population.csv'].map(row => Number(row.year))), state = await readStateWells(), winter = state.report.winters[1], federalLast = wells['validation_report.json'].full_coverage_winters[1];
  // After the federal record, the state's readings of the same wells.
  const levels = [...wells['winter_levels.csv'].filter(row => Number(row.winter) <= federalLast), ...state.levels];
  const surface = { format: 'kfm-light-table-surface-v1', census, uncounted: 0, towns: [] };
  for (const row of towns['place_population.csv']) {
    if (Number(row.year) !== census) continue;
    const at = place.get(row.place_id);
    if (!at || !has(at.latitude) || !has(at.longitude)) { surface.uncounted++; continue; }
    surface.towns.push([places(at.longitude), places(at.latitude), Number(row.population), at.name, at.gnis_id]);
  }
  const below = { format: 'kfm-light-table-below-v1', winter, years: quakes['validation_report.json'].years, wells: [], quakes: [] };
  for (const row of levels) {
    if (Number(row.winter) !== winter) continue;
    const at = well.get(row.site_id);
    below.wells.push([places(at.longitude), places(at.latitude), round(row.depth_ft, 1), row.site_id]);
  }
  for (const row of quakes['county_earthquakes.csv']) {
    if (!has(row.depth_km) || !has(row.magnitude)) throw new Error(`LIGHT_TABLE_QUAKE ${row.event_id}`);
    below.quakes.push([places(row.longitude), places(row.latitude), round(row.depth_km, 2), Number(row.magnitude), row.date_utc, row.event_id]);
  }
  const lines = (await release('data/lab-sources/light-table-paths', ['rivers.json']))['rivers.json'];
  const rivers = { format: 'kfm-light-table-rivers-v1', retrieved: lines.retrieved, rivers: lines.rivers.map(({ name, order, lines: parts }) => ({ name, order, lines: parts })) };
  // A place or a well missing from one year keeps a gap (null) there. Nothing is carried forward.
  const years = [...new Set(towns['place_population.csv'].map(row => Number(row.year)))].sort((a, b) => a - b), counts = new Map();
  for (const row of towns['place_population.csv']) { if (!counts.has(row.place_id)) counts.set(row.place_id, years.map(() => null)); counts.get(row.place_id)[years.indexOf(Number(row.year))] = Number(row.population); }
  const people = { format: 'kfm-light-table-people-v1', years, unplaced: years.map(() => 0), places: [] };
  for (const [id, row] of counts) {
    const at = place.get(id);
    if (!at || !has(at.latitude) || !has(at.longitude)) { row.forEach((count, i) => { if (count !== null) people.unplaced[i]++; }); continue; }
    people.places.push([places(at.longitude), places(at.latitude), at.name, row]);
  }
  const [first] = wells['validation_report.json'].full_coverage_winters, readings = new Map();
  for (const row of levels) {
    const at = Number(row.winter) - first; if (at < 0 || Number(row.winter) > winter) continue;
    if (!readings.has(row.site_id)) readings.set(row.site_id, []);
    readings.get(row.site_id)[at] = Math.round(Number(row.depth_ft) * 10);
  }
  // Depths in tenths of a foot, starting at this well's first winter.
  const history = { format: 'kfm-light-table-wells-v1', first, last: winter, wells: [...readings].map(([id, row]) => { const at = well.get(id), start = row.findIndex(value => value !== undefined); return [places(at.longitude), places(at.latitude), id, start, Array.from(row.slice(start), value => value ?? null)]; }) };
  return { surface, below, rivers, people, wells: history };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const built = await buildLightTable(), hrefs = {};
  await mkdir(OUT, { recursive: true });
  // Named by their own contents, so browsers can keep them for good.
  for (const name of await readdir(OUT)) if (/^(surface|below|rivers|people|wells)-[0-9a-f]{16}\.json$/.test(name)) await rm(`${OUT}/${name}`);
  for (const [name, value] of Object.entries(built)) {
    const text = `${JSON.stringify(value)}\n`, file = `${name}-${sha256(text).slice(0, 16)}.json`;
    await writeFile(`${OUT}/${file}`, text); hrefs[name] = `/data/light-table/${file}`; console.info(file, text.length);
  }
  const { surface, below, rivers, people, wells: winters } = built;
  await writeFile('app/light-table/records.generated.json', `${JSON.stringify({ hrefs, census: surface.census, winter: below.winter, years: below.years, towns: surface.towns.length, uncounted: surface.uncounted, wells: below.wells.length, quakes: below.quakes.length, named: rivers.rivers.length, censuses: people.years, winters: [winters.first, winters.last] })}\n`);
}
