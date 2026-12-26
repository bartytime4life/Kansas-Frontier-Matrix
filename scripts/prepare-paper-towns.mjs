// Builds app/labs/paper-towns/paper-towns.json and the public CSV from data/lab-sources/paper-towns-1912/ and the places release.
// No network. Run after either changes: node scripts/prepare-paper-towns.mjs
// Stops if a listed town has a population count under the same name in the same county, unless the entry is
// marked "(first site)", which means the living town of that name stands somewhere else.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

const DIR = 'data/lab-sources/paper-towns-1912', OUT = 'app/labs/paper-towns/paper-towns.json';
export const DOWNLOAD = 'public/data/kansas-paper-towns/v1/paper_towns.csv';
const MERGED = { Garfield: 'Finney' };
export const EVIDENCE = ['called-paper-town', 'planned', 'vacated'];
const MATCHES = ['found', 'unsure'], YEAR = /^\d{4}$/;
const plain = name => name.replace(/\(.*?\)/g, '').toLowerCase().replace(/\b(city|town|center|centre)\b/g, '').replace(/[^a-z]/g, '');

// Whether the post office list has an office of the town's name. Towns without a county cannot be checked.
export const officeCheck = town => !town.counties.length ? 'not-checked' : town.offices.length ? town.offices[0].match : 'none';

export function buildPaperTowns({ list, gnis, offices, places, population, counties }) {
  for (const row of offices) {
    if (!MATCHES.includes(row.match) || (row.match === 'unsure' && !row.match_note)) throw new Error(`PAPER_TOWN_OFFICE_MATCH ${row.name}`);
    if (!/^\d{3}(\d|0s)$/.test(row.opened) || (row.closed && !YEAR.test(row.closed)) || (row.closed && Number(row.closed) < parseInt(row.opened))) throw new Error(`PAPER_TOWN_OFFICE_YEARS ${row.name}`);
    if (!row.county_as_listed || !list.some(town => town.name === row.name && town.county_as_listed === row.county_as_listed)) throw new Error(`PAPER_TOWN_OFFICE_TOWN ${row.name}`);
  }
  if (new Set(offices.map(row => row.office_id)).size !== offices.length) throw new Error('PAPER_TOWN_OFFICE_DUPLICATE');
  const fips = new Map(counties.map(county => [county.name.replace(/ County$/, ''), county.fips]));
  const counted = new Map(places.map(place => [place.place_id, place]));
  const withCount = new Set(population.map(row => counted.get(row.place_id)).filter(Boolean).map(place => `${plain(place.name)}|${place.county_fips}`));
  const towns = list.map(row => {
    if (!EVIDENCE.includes(row.evidence)) throw new Error(`PAPER_TOWN_EVIDENCE ${row.name}`);
    const where = row.county_as_listed ? row.county_as_listed.split(' or ').map(name => fips.get(MERGED[name] ?? name)) : [];
    if (where.includes(undefined)) throw new Error(`PAPER_TOWN_COUNTY ${row.name} ${row.county_as_listed}`);
    const names = row.name.split(/, or | \("/).map(plain);
    if (!row.name.includes('(first site)') && names.some(name => where.some(id => withCount.has(`${name}|${id}`)))) throw new Error(`PAPER_TOWN_WAS_COUNTED ${row.name}`);
    const match = gnis.find(item => item.name === row.name && item.county_as_listed === row.county_as_listed);
    const listed = offices.filter(item => item.name === row.name && item.county_as_listed === row.county_as_listed);
    const merged = MERGED[row.county_as_listed] ? `Then in ${row.county_as_listed} County, since merged into ${MERGED[row.county_as_listed]}` : '';
    return { name: row.name, counties: where, evidence: row.evidence, year: row.year ? Number(row.year) : null,
      note: [row.note, merged].filter(Boolean).join('; '), postOffice: row.post_office_note,
      offices: listed.map(item => ({ id: item.office_id, name: item.office_name, match: item.match, opened: item.opened, closed: item.closed, note: item.match_note })), gnis: match ? { id: match.gnis_id, name: match.gnis_name, latitude: Number(match.latitude), longitude: Number(match.longitude) } : null };
  });
  if (new Set(list.map(row => `${row.name}|${row.county_as_listed}`)).size !== list.length) throw new Error('PAPER_TOWN_DUPLICATE');
  return { towns };
}

export function paperTownsCsv({ towns }, counties) {
  const name = new Map(counties.map(county => [county.fips, county.name.replace(/ County$/, '')]));
  const quote = value => /[",]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  const lines = ['name,county_today,evidence,year,note,post_office_note,post_office_check,post_offices,gnis_id,gnis_name,latitude,longitude'];
  for (const town of towns) lines.push([town.name, town.counties.map(id => name.get(id)).join(' or '), town.evidence, town.year ?? '', town.note, town.postOffice, officeCheck(town), town.offices.map(item => `${item.name} (${item.opened}-${item.closed})`).join('; '), town.gnis?.id ?? '', town.gnis?.name ?? '', town.gnis?.latitude ?? '', town.gnis?.longitude ?? ''].map(value => quote(String(value))).join(','));
  return `${lines.join('\n')}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const read = async path => parseCsv(await readFile(path, 'utf8'));
  const { counties } = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8'));
  const table = buildPaperTowns({ list: await read(`${DIR}/town_list_1912.csv`), gnis: await read(`${DIR}/gnis_matches.csv`), offices: await read(`${DIR}/post_offices.csv`), places: await read('data/kansas-places-v1/places.csv'), population: await read('data/kansas-places-v1/place_population.csv'), counties });
  await mkdir('app/labs/paper-towns', { recursive: true }); await mkdir('public/data/kansas-paper-towns/v1', { recursive: true });
  await writeFile(OUT, `${JSON.stringify(table)}\n`); await writeFile(DOWNLOAD, paperTownsCsv(table, counties));
  console.log(EVIDENCE.map(kind => `${kind} ${table.towns.filter(town => town.evidence === kind).length}`).join(', '), `, ${table.towns.filter(town => town.gnis).length} with a GNIS match, ${table.towns.filter(town => officeCheck(town) === 'found').length} with a post office, ${table.towns.filter(town => !town.counties.length).length} without a county`);
}
