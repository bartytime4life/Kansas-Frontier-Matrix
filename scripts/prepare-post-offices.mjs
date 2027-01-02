// Builds app/labs/post-offices/post-offices.json and the public CSV from data/lab-sources/post-offices/kansas_offices.csv.
// No network. Run after the list or a rule below changes: node scripts/prepare-post-offices.mjs
// Stops on a county name it does not know, so a new misprint is never guessed at.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';
import { kansasDrawing } from './prepare-historic-places.mjs';

export const INPUT = 'data/lab-sources/post-offices/kansas_offices.csv';
const OUT = 'app/labs/post-offices/post-offices.json';
export const DOWNLOAD = 'public/data/kansas-post-offices/v1/post_offices.csv';

// Misprinted or shortened counties where only one Kansas county fits.
export const CORRECTED = { 'B8368Leavenworth': 'Leavenworth', Bodgeman: 'Hodgeman', Bush: 'Rush', Cowlev: 'Cowley', Dohiphan: 'Doniphan', EIlsworth: 'Ellsworth', Finnev: 'Finney', Goye: 'Gove', Harvev: 'Harvey', 'Mi ami': 'Miami', Montgomer: 'Montgomery', 'Pottawat.': 'Pottawatomie', Pottawatamie: 'Pottawatomie', Leavenw: 'Leavenworth', Rook: 'Rooks', Shatynee: 'Shawnee', 'S:imner': 'Sumner', Simner: 'Sumner', Snlith: 'Smith' };
// Misprints that fit no county, or more than one. These offices count for the state and for no county.
export const UNKNOWN = ['Dickson', 'Station'];
// Arapahoe County, Kansas Territory, was around Denver.
export const OUTSIDE = 'Arapahoe';
// Opening years that cannot be right: a Kansas post office in 1800, and one that closes before it opens.
export const IMPOSSIBLE = { 145431: 'opened in 1800', 142476: 'closes before it opens' };

export const plainName = name => name.toLowerCase().replace(/(^|[^a-z'(])([a-z])/g, (_, before, letter) => before + letter.toUpperCase()).replace(/\bMc([a-z])/g, (_, letter) => `Mc${letter.toUpperCase()}`);
const YEAR = /^\d{4}$/, key = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');

export function buildPostOffices(list, counties, project) {
  const fips = new Map(counties.map(county => [key(county.name.replace(/ County$/, '')), county.fips]));
  const offices = [], outside = [], undated = [];
  for (const row of list) {
    if (row.county_as_printed === OUTSIDE) { outside.push(row.id); continue; }
    const county = UNKNOWN.includes(row.county_as_printed) ? null : fips.get(key(CORRECTED[row.county_as_printed] ?? row.county_as_printed));
    if (county === undefined) throw new Error(`POST_OFFICE_COUNTY ${row.id} ${row.county_as_printed}`);
    const dated = YEAR.test(row.opened) && (!row.closed || YEAR.test(row.closed)), opened = Number(row.opened), closed = row.closed ? Number(row.closed) : null;
    if (dated && !IMPOSSIBLE[row.id] && (opened < 1820 || opened > 2000 || (closed !== null && (closed < opened || closed > 2000)))) throw new Error(`POST_OFFICE_YEARS ${row.id}`);
    if (!dated || IMPOSSIBLE[row.id]) undated.push(row.id);
    offices.push({ id: row.id, name: plainName(row.name), alt: row.alt_name ? plainName(row.alt_name) : '', county, opened: dated && !IMPOSSIBLE[row.id] ? opened : null, closed: dated && !IMPOSSIBLE[row.id] ? closed : null, printed: row, at: row.latitude ? project([Number(row.longitude), Number(row.latitude)]).map(Math.round) : null });
  }
  if (new Set(list.map(row => row.id)).size !== list.length) throw new Error('POST_OFFICE_DUPLICATE');
  offices.sort((a, b) => (a.county ?? '9').localeCompare(b.county ?? '9') || (a.opened ?? 9999) - (b.opened ?? 9999) || a.name.localeCompare(b.name) || a.id - b.id);
  return { offices, outside: outside.length, undated: undated.length };
}

/** One short row for each office: name, place in the county list (-1 when not known), opened, closed (0 when none), and x, y on the map. */
export const packed = ({ offices, outside, undated }, counties) => ({ outside, undated, offices: offices.map(office => [office.name, counties.findIndex(county => county.fips === office.county), office.opened ?? 0, office.closed ?? 0, ...office.at ?? []]) });

export function postOfficesCsv({ offices }, counties) {
  const name = new Map(counties.map(county => [county.fips, county.name.replace(/ County$/, '')])), quote = value => /[",]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  return `${['source_id,name,other_name,county,county_as_printed,opened,closed,opened_as_printed,closed_as_printed,counted,gnis_id,latitude,longitude', ...offices.map(({ printed, ...office }) => [office.id, office.name, office.alt, name.get(office.county) ?? '', printed.county_as_printed, office.opened ?? '', office.closed ?? '', printed.opened, printed.closed, office.opened ? 'yes' : 'no', printed.gnis_id, printed.latitude, printed.longitude].map(value => quote(String(value))).join(','))].join('\n')}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { counties } = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8'));
  const table = buildPostOffices(parseCsv(await readFile(INPUT, 'utf8')), counties, await kansasDrawing()), small = packed(table, counties);
  await mkdir('app/labs/post-offices', { recursive: true }); await mkdir('public/data/kansas-post-offices/v1', { recursive: true });
  await writeFile(OUT, `{"outside":${small.outside},"undated":${small.undated},"offices":[\n${small.offices.map(row => JSON.stringify(row)).join(',\n')}\n]}\n`); await writeFile(DOWNLOAD, postOfficesCsv(table, counties));
  console.log(`${table.offices.length} offices, ${table.outside} outside today's Kansas, ${table.undated} without usable years, ${table.offices.filter(office => office.at).length} with a place`);
}
