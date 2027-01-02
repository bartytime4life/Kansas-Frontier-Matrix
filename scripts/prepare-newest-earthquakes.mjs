// Keeps the newest earthquake located in each county, so Search and the chat can say when the last one was.
// Run it after the county earthquake catalog changes: node scripts/prepare-newest-earthquakes.mjs
import { readFile, writeFile } from 'node:fs/promises';

/** county FIPS → [day, magnitude, place], from the rows of the public catalog. */
export function newestEarthquakes(csv) {
  const [head, ...rows] = csv.trim().split(/\r?\n/), names = head.split(','), newest = new Map();
  for (const row of rows) {
    const cells = [...row.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map(([, quoted, plain]) => quoted ?? plain), at = name => cells[names.indexOf(name)];
    if (cells.length !== names.length || !/^20\d{3}$/.test(at('fips')) || !Number.isFinite(Date.parse(at('time_utc')))) throw new Error(`A row that cannot be read: ${row}`);
    const before = newest.get(at('fips'));
    if (!before || at('time_utc') > before.time) newest.set(at('fips'), { time: at('time_utc'), row: [at('date_utc'), Number(at('magnitude')), at('place')] });
  }
  return Object.fromEntries([...newest].sort(([a], [b]) => a < b ? -1 : 1).map(([fips, { row }]) => [fips, row]));
}
export const written = data => `${JSON.stringify(data).replaceAll('],"', '],\n"')}\n`;
if (import.meta.url === `file://${process.argv[1]}`) await writeFile('app/newest-earthquakes.generated.json', written(newestEarthquakes(await readFile('public/data/kansas-county-earthquakes/v1/county_earthquakes.csv', 'utf8'))));
