// Compares a yearly table with its next edition: which years are new, and which older figures the source changed.
// Run: node scripts/compare-years.mjs <old.csv> <new.csv>     Nothing is written.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

const YEAR = ['year', 'water_year', 'winter'];
/** Columns that say which row it is. Everything else is a figure. */
const KEYS = new Set([...YEAR, 'county_fips', 'fips', 'site_no', 'site_id', 'crop', 'age_group', 'income_group', 'naics', 'group', 'month']);

/** Both tables as rows of text. Each change is { key, year, field, from, to }; an empty cell is ''. */
export function compareYears(before, after) {
  const field = YEAR.find(name => name in (after[0] ?? {})); if (!field) throw new Error('NO_YEAR_COLUMN');
  const keys = Object.keys(after[0]).filter(name => KEYS.has(name)), index = rows => {
    const map = new Map();
    for (const row of rows) { const key = keys.map(name => row[name]).join(' '); if (map.has(key)) throw new Error(`REPEATED_ROW ${key}`); map.set(key, row); }
    return map;
  };
  const old = index(before), now = index(after), had = new Set(before.map(row => row[field])), changes = [], gone = [], late = [];
  for (const [key, row] of old) {
    const next = now.get(key); if (!next) { gone.push(key); continue; }
    for (const name of Object.keys(row)) {
      if (KEYS.has(name) || !(name in next) || row[name] === next[name]) continue;
      if (row[name] !== '' && next[name] !== '' && Number(row[name]) === Number(next[name])) continue;
      changes.push({ key, year: Number(row[field]), field: name, from: row[name], to: next[name] });
    }
  }
  for (const [key, row] of now) if (!old.has(key) && had.has(row[field])) late.push(key);
  return { added: [...new Set(after.map(row => row[field]))].filter(year => !had.has(year)).map(Number).sort((a, b) => a - b), changes, gone, late };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [before, after] = await Promise.all(process.argv.slice(2, 4).map(async path => parseCsv(await readFile(path, 'utf8'))));
  const { added, changes, gone, late } = compareYears(before, after);
  console.log(`New years: ${added.join(', ') || 'none'}`);
  console.log(`Older figures changed: ${changes.length}. Older rows gone: ${gone.length}. Older rows added: ${late.length}.`);
  const groups = Map.groupBy(changes, change => `${change.year} ${change.field}`);
  for (const [name, list] of [...groups].sort()) {
    const size = ({ from, to }) => Math.abs(Number(to) - Number(from)) || 0, most = list.reduce((best, change) => size(change) > size(best) ? change : best);
    console.log(`  ${name}: ${list.length} changed, the most at ${most.key}: ${most.from || 'blank'} to ${most.to || 'blank'}`);
  }
  for (const key of [...gone.map(key => `gone: ${key}`), ...late.map(key => `added: ${key}`)].slice(0, 20)) console.log(`  ${key}`);
}
