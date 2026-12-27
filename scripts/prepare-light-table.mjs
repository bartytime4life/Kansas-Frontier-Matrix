// Packs the records behind /light-table into two small files the browser reads:
//   surface: every Kansas place with a 2020 census count
//   below:   every well measured in the latest winter with statewide coverage, and every catalogued earthquake
// Inputs are the released tables already in this repository, and their checksums are checked first. No value is changed
// except rounding: 4 decimals of latitude and longitude (about 11 meters), tenths of a foot, hundredths of a kilometer.
// No network. Run after a release changes: node scripts/prepare-light-table.mjs
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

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
  const census = Math.max(...towns['place_population.csv'].map(row => Number(row.year))), winter = wells['validation_report.json'].full_coverage_winters[1];
  const surface = { format: 'kfm-light-table-surface-v1', census, uncounted: 0, towns: [] };
  for (const row of towns['place_population.csv']) {
    if (Number(row.year) !== census) continue;
    const at = place.get(row.place_id);
    if (!at || !has(at.latitude) || !has(at.longitude)) { surface.uncounted++; continue; }
    surface.towns.push([places(at.longitude), places(at.latitude), Number(row.population), at.name, at.gnis_id]);
  }
  const below = { format: 'kfm-light-table-below-v1', winter, years: quakes['validation_report.json'].years, wells: [], quakes: [] };
  for (const row of wells['winter_levels.csv']) {
    if (Number(row.winter) !== winter) continue;
    const at = well.get(row.site_id);
    below.wells.push([places(at.longitude), places(at.latitude), round(row.depth_ft, 1), row.site_id]);
  }
  for (const row of quakes['county_earthquakes.csv']) {
    if (!has(row.depth_km) || !has(row.magnitude)) throw new Error(`LIGHT_TABLE_QUAKE ${row.event_id}`);
    below.quakes.push([places(row.longitude), places(row.latitude), round(row.depth_km, 2), Number(row.magnitude), row.date_utc, row.event_id]);
  }
  return { surface, below };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const built = await buildLightTable(), hrefs = {};
  await mkdir(OUT, { recursive: true });
  // Named by their own contents, so browsers can keep them for good.
  for (const name of await readdir(OUT)) if (/^(surface|below)-[0-9a-f]{16}\.json$/.test(name)) await rm(`${OUT}/${name}`);
  for (const [name, value] of Object.entries(built)) {
    const text = `${JSON.stringify(value)}\n`, file = `${name}-${sha256(text).slice(0, 16)}.json`;
    await writeFile(`${OUT}/${file}`, text); hrefs[name] = `/data/light-table/${file}`; console.info(file, text.length);
  }
  const { surface, below } = built;
  await writeFile('app/light-table/records.generated.json', `${JSON.stringify({ ...hrefs, census: surface.census, winter: below.winter, years: below.years, towns: surface.towns.length, uncounted: surface.uncounted, wells: below.wells.length, quakes: below.quakes.length })}\n`);
}
