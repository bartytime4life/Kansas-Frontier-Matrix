// For the model's "History": the year a post office first opened under the name of each town the site knows, in that
// town's own county. It reads the same Kansas rows of "US Post Offices" by Cameron Blevins and Richard W. Helbock (2021,
// CC0, https://doi.org/10.7910/DVN/NUKCNA) as the Post offices lab, with that lab's corrections: misprinted counties are
// set right, the offices around Denver are left out, and so are rows with no usable opening year
// (scripts/prepare-post-offices.mjs). A town is matched only by its own name or the office's other listed name, inside
// the same county. No match means no year: none is guessed. A year says when an office of that name opened, which can
// be later than the town itself (Leavenworth's first office was named "Leavenworth City").
// No network. Run after the list or the towns change: node scripts/prepare-town-posts.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { CORRECTED, IMPOSSIBLE, INPUT, OUTSIDE } from './prepare-post-offices.mjs';

const cells = line => { const out = []; let cell = '', quoted = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (quoted) { if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; } else if (c === '"') quoted = true; else if (c === ',') { out.push(cell); cell = ''; } else cell += c; } out.push(cell); return out; };
const [head, ...lines] = (await readFile(INPUT, 'utf8')).split(/\r?\n/).filter(Boolean), names = cells(head), rows = lines.map(line => Object.fromEntries(cells(line).map((value, i) => [names[i], value])));
for (const column of ['id', 'name', 'alt_name', 'county_as_printed', 'opened']) if (!names.includes(column)) throw new Error(`The list has no ${column} column.`);
// "GREENSBURG(H)" is the list's way to write a name spelled both ways; the other spelling is in alt_name.
const plain = text => text.toUpperCase().replace(/\(H\)/g, '').replace(/\bSAINT\b/g, 'ST').replace(/\bMOUNT\b/g, 'MT').replace(/\bFORT\b/g, 'FT').replace(/[^A-Z]/g, '');
const opened = new Map(); let undated = 0, outside = 0;
for (const row of rows) {
  if (row.county_as_printed === OUTSIDE) { outside++; continue; }
  if (!/^\d{4}$/.test(row.opened) || IMPOSSIBLE[row.id]) { undated++; continue; }
  const county = CORRECTED[row.county_as_printed] ?? row.county_as_printed;
  for (const name of new Set([row.name, row.alt_name].filter(Boolean))) { const key = `${plain(name)}|${plain(county)}`; opened.set(key, Math.min(opened.get(key) ?? Infinity, Number(row.opened))); }
}
// Only places that are towns today: cities and the Census Bureau's named places. Old forts and vanished towns are left out.
const towns = JSON.parse(await readFile('app/kansas-place-search.generated.json', 'utf8')).filter(([, kind]) => kind === 'city' || kind === 'CDP'), years = {};
for (const [name, , county] of towns) { const year = opened.get(`${plain(name)}|${plain(county)}`); if (year) years[`${name}|${county}`] = year; }
await writeFile('app/arrive/town-posts.generated.json', `${JSON.stringify({ source: { name: 'Blevins and Helbock, US Post Offices', href: 'https://doi.org/10.7910/DVN/NUKCNA', license: 'CC0 1.0' }, towns: towns.length, years })}\n`);
console.log({ rows: rows.length, outside, undated, towns: towns.length, matched: Object.keys(years).length });
