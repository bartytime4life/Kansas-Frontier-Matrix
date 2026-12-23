// Builds app/labs/where-from-1875/where-from.json and the public CSV from data/lab-sources/where-from-1875/.
// No network. Run after the inputs change: node scripts/prepare-where-from-1875.mjs
// Each county's figures are added up and compared with the males and females printed beside the table and with
// the book's own population table. Differences are kept and shown. Nothing is adjusted to make them agree.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

const DIR = 'data/lab-sources/where-from-1875', OUT = 'app/labs/where-from-1875/where-from.json';
export const DOWNLOAD = 'public/data/kansas-where-from-1875/v1/where_from_1875.csv';
const MAP_DATE = '1875-06-01'; // The book uses Elk and Chautauqua, which replaced Howard County that spring.
const SCANS = { cornell: 'cu31924089430007', google: 'centennialediti00managoog' };

export function buildWhereFrom({ origins, controls, eras }) {
  const shapes = eras.filter(era => era.start <= MAP_DATE && era.end >= MAP_DATE);
  const names = [...new Map(origins.map(row => [row.origin_code, row.origin]))].map(([code, name]) => ({ code, name }));
  const seen = new Set();
  const people = {};
  for (const row of origins) {
    const key = `${row.county}|${row.origin_code}`, value = Number(row.people);
    if (seen.has(key) || !Number.isSafeInteger(value) || value < 1) throw new Error(`WHERE_FROM_ROW ${key}`);
    seen.add(key); (people[row.county] ??= {})[row.origin_code] = value;
  }
  const counties = shapes.map(shape => {
    const control = controls.find(row => row.county === shape.name);
    if (!control) return { name: shape.name, path: shape.path, counted: null };
    if (control.fips !== shape.fips) throw new Error(`WHERE_FROM_FIPS ${shape.name}`);
    const from = people[shape.name], sum = Object.values(from).reduce((a, b) => a + b, 0);
    const beside = Number(control.males) + Number(control.females), table = control.population_table_1875 ? Number(control.population_table_1875) : null;
    return { name: shape.name, path: shape.path, counted: sum, fips: shape.fips, from, beside, table,
      page: `https://archive.org/details/${SCANS[control.scan]}/page/n${Number(control.scan_page) - (control.scan === 'google' ? 1 : 0)}` };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const used = counties.filter(county => county.from);
  if (used.length !== controls.length || Object.keys(people).length !== controls.length) throw new Error('WHERE_FROM_COUNTY_MISMATCH');
  const total = {};
  for (const county of used) for (const [code, value] of Object.entries(county.from)) total[code] = (total[code] ?? 0) + value;
  names.sort((a, b) => total[b.code] - total[a.code]);
  return { origins: names, total, counties };
}

export function whereFromCsv(table) {
  const quote = value => /[",]/.test(value) ? `"${value}"` : value;
  const lines = ['county_1875,fips_today,origin,people,county_sum,males_plus_females,population_table'];
  for (const county of table.counties) for (const { code, name } of table.origins) {
    if (county.from?.[code]) lines.push([county.name, county.fips, quote(name), county.from[code], county.counted, county.beside, county.table ?? ''].join(','));
  }
  return `${lines.join('\n')}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const read = async name => parseCsv(await readFile(`${DIR}/${name}`, 'utf8'));
  const table = buildWhereFrom({ origins: await read('origins.csv'), controls: await read('county_controls.csv'), eras: JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8')).eras });
  await mkdir('app/labs/where-from-1875', { recursive: true }); await mkdir('public/data/kansas-where-from-1875/v1', { recursive: true });
  await writeFile(OUT, `${JSON.stringify(table)}\n`); await writeFile(DOWNLOAD, whereFromCsv(table));
  const used = table.counties.filter(county => county.from);
  console.log(`${used.length} counties, ${used.reduce((sum, county) => sum + county.counted, 0)} people; ${used.filter(county => county.counted === county.beside).length} match the males and females printed beside them`);
}
