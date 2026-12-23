// Builds app/labs/where-from-1875/where-born.json and the public CSV from data/lab-sources/where-born-1880/.
// No network. Run after the inputs change: node scripts/prepare-where-born-1880.mjs
// Stops unless every column adds up to the state total printed elsewhere in the same census volume, and every county's
// native and foreign-born people add up to the 1880 population already held in data/county-history-v1/.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

const DIR = 'data/lab-sources/where-born-1880', OUT = 'app/labs/where-from-1875/where-born.json';
export const DOWNLOAD = 'public/data/kansas-where-born-1880/v1/where_born_1880.csv';
const CENSUS_DAY = '1880-06-01';

/** Middle of a county's largest outline, for its map label. */
function middle(path) {
  const rings = path.split('M').filter(Boolean).map(ring => { const n = ring.match(/-?[\d.]+/g).map(Number); return n.flatMap((x, i) => i % 2 ? [] : [[x, n[i + 1]]]); });
  const [best] = rings.map(ring => ring.reduce((sum, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length], cross = x * v - u * y; return [sum[0] + cross / 2, sum[1] + (x + u) * cross / 6, sum[2] + (y + v) * cross / 6]; }, [0, 0, 0])).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
  return [Math.round(best[1] / best[0]), Math.round(best[2] / best[0])];
}

export function buildWhereBorn({ birthplaces, totals, stateTotals, population, eras }) {
  const shapes = eras.filter(era => era.start <= CENSUS_DAY && era.end >= CENSUS_DAY);
  const printed = Object.fromEntries(stateTotals.map(row => [row.birthplace_code, Number(row.people)]));
  const people = {}, sums = { NATIVE: 0, FOREIGN: 0 };
  for (const row of birthplaces) {
    const value = Number(row.people), born = people[row.county] ??= {};
    if (row.birthplace_code in born || !Number.isSafeInteger(value) || value < 1) throw new Error(`WHERE_BORN_ROW ${row.county} ${row.birthplace_code}`);
    born[row.birthplace_code] = value; sums[row.birthplace_code] = (sums[row.birthplace_code] ?? 0) + value;
  }
  if (shapes.length !== totals.length) throw new Error('WHERE_BORN_COUNTY_COUNT');
  const counties = shapes.map(shape => {
    const row = totals.find(item => item.county === shape.name);
    if (!row) throw new Error(`WHERE_BORN_COUNTY ${shape.name}`);
    const native = Number(row.native_born), counted = native + Number(row.foreign_born), born = people[shape.name] ?? {};
    const known = shape.fips && population.find(item => item.fips === shape.fips && item.year === '1880');
    if (known && Number(known.population) !== counted) throw new Error(`WHERE_BORN_POPULATION ${shape.name}`);
    if (Object.values(born).reduce((a, b) => a + b, 0) > counted) throw new Error(`WHERE_BORN_OVER ${shape.name}`);
    sums.NATIVE += native; sums.FOREIGN += Number(row.foreign_born);
    return { name: shape.name, path: shape.path, at: middle(shape.path), fips: shape.fips ?? null, counted, born };
  }).sort((a, b) => a.name.localeCompare(b.name));
  for (const [code, value] of Object.entries(printed)) if (sums[code] !== value) throw new Error(`WHERE_BORN_STATE_TOTAL ${code} ${sums[code]} ${value}`);
  const places = stateTotals.filter(row => row.birthplace_code in sums && !['NATIVE', 'FOREIGN'].includes(row.birthplace_code)).map(row => ({ code: row.birthplace_code, name: row.birthplace })).sort((a, b) => sums[b.code] - sums[a.code]);
  return { places, total: Object.fromEntries(places.map(place => [place.code, sums[place.code]])), people: sums.NATIVE + sums.FOREIGN, counties };
}

export function whereBornCsv(table) {
  const quote = value => /[",]/.test(value) ? `"${value}"` : value;
  const lines = ['county_1880,fips_today,birthplace,people,county_population'];
  for (const county of table.counties) {
    for (const { code, name } of table.places) if (county.born[code]) lines.push([county.name, county.fips ?? '', quote(name), county.born[code], county.counted].join(','));
    const rest = county.counted - Object.values(county.born).reduce((a, b) => a + b, 0);
    if (rest) lines.push([county.name, county.fips ?? '', 'Anywhere else', rest, county.counted].join(','));
  }
  return `${lines.join('\n')}\n`;
}

export async function readWhereBornInputs() {
  const read = async path => parseCsv(await readFile(path, 'utf8'));
  return { birthplaces: await read(`${DIR}/birthplaces.csv`), totals: await read(`${DIR}/county_totals.csv`), stateTotals: await read(`${DIR}/state_totals.csv`),
    population: await read('data/county-history-v1/county_population.csv'), eras: JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8')).eras };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const table = buildWhereBorn(await readWhereBornInputs());
  await mkdir('public/data/kansas-where-born-1880/v1', { recursive: true });
  await writeFile(OUT, `${JSON.stringify(table)}\n`); await writeFile(DOWNLOAD, whereBornCsv(table));
  console.log(`${table.counties.length} counties, ${table.people} people, every column equals the printed state total`);
}
