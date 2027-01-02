// For the model's "History": the year a post office first opened under the name of each town the site knows, in that
// town's own county. It reads the Kansas rows of "US Post Offices" by Cameron Blevins and Richard W. Helbock (2021, CC0,
// https://doi.org/10.7910/DVN/NUKCNA). A town is matched only by its own name or the office's other listed name, inside
// the same county. No match means no year: none is guessed. A year says when an office of that name opened, which can
// be later than the town itself (Leavenworth's first office was named "Leavenworth City").
// No network. Run with the Kansas rows (State = KS) of the published CSV: node scripts/prepare-town-posts.mjs path/to/kansas-rows.csv
import { readFile, writeFile } from 'node:fs/promises';

const path = process.argv[2]; if (!path) throw new Error('Give the CSV of Kansas rows.');
const cells = line => { const out = []; let cell = '', quoted = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (quoted) { if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; } else if (c === '"') quoted = true; else if (c === ',') { out.push(cell); cell = ''; } else cell += c; } out.push(cell); return out; };
const [head, ...lines] = (await readFile(path, 'utf8')).split(/\r?\n/).filter(Boolean), /* The published file names its columns "Name", "AltName", "County1"; a cut of it may say "name", "alt_name". Both are read. */ names = cells(head).map(name => name.trim().toLowerCase().replace(/[^a-z0-9]/g, '')), rows = lines.map(line => Object.fromEntries(cells(line).map((value, i) => [names[i], value])));
const plain = text => text.toUpperCase().replace(/\bSAINT\b/g, 'ST').replace(/\bMOUNT\b/g, 'MT').replace(/\bFORT\b/g, 'FT').replace(/[^A-Z]/g, '');
for (const column of ['name', 'altname', 'state', 'county1', 'county2', 'county3', 'established']) if (!names.includes(column)) throw new Error(`The CSV has no ${column} column.`);
const opened = new Map(); let undated = 0;
for (const row of rows) {
  if (row.state !== 'KS') throw new Error(`Not a Kansas row: ${row.name}`);
  if (!/^\d{4}$/.test(row.established)) { undated++; continue; }
  for (const name of new Set([row.name, row.altname].filter(Boolean))) for (const county of [row.county1, row.county2, row.county3].filter(Boolean)) { const key = `${plain(name)}|${plain(county)}`; opened.set(key, Math.min(opened.get(key) ?? Infinity, Number(row.established))); }
}
// Only places that are towns today: cities and the Census Bureau's named places. Old forts and vanished towns are left out.
const towns = JSON.parse(await readFile('app/kansas-place-search.generated.json', 'utf8')).filter(([, kind]) => kind === 'city' || kind === 'CDP'), years = {};
for (const [name, , county] of towns) { const year = opened.get(`${plain(name)}|${plain(county)}`); if (year) years[`${name}|${county}`] = year; }
await writeFile('app/arrive/town-posts.generated.json', `${JSON.stringify({ source: { name: 'Blevins and Helbock, US Post Offices', href: 'https://doi.org/10.7910/DVN/NUKCNA', license: 'CC0 1.0' }, towns: towns.length, years })}\n`);
console.log({ rows: rows.length, undated, towns: towns.length, matched: Object.keys(years).length });
