// Builds app/arrive/well-records.generated.json for the model's Ground topic: how many water well records the Kansas
// Geological Survey holds for each county, by the year on the record. It counts the site's own copy of those records in
// public/data/subsurface. The state began asking drillers for a record in 1975, so earlier years are left out, and so is
// the last year, which was not over when the copy was made. A county or year without records is a counted zero.
// No network. Run after the copy changes: node scripts/prepare-well-records.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

const FIRST = 1975, folder = 'public/data/subsurface', read = async name => JSON.parse(gunzipSync(await readFile(`${folder}/${name}`)));
const manifest = JSON.parse(await readFile(`${folder}/manifest.json`, 'utf8')), wells = manifest.sources.find(source => source.id === 'kgs-wwc5'), last = Number(wells.sourceTime.slice(0, 4)) - 1;
const counties = JSON.parse(await readFile('app/arrive/kansas.generated.json', 'utf8')).counties, fips = new Map(counties.map(county => [county.name.replace(' County', ''), county.fips]));
const home = new Map((await read('locator.json.gz')).filter(([id]) => id.startsWith('wwc5-')).map(([id, name]) => [id, name]));
const by = Object.fromEntries(counties.map(county => [county.fips, Array(last - FIRST + 1).fill(0)])), seen = new Set(); let undated = 0, outside = 0;
for (const { id } of manifest.tiles) for (const record of await read(`${id}.json.gz`)) {
  if (!home.has(record.id) || seen.has(record.id)) continue; seen.add(record.id);
  const own = fips.get(home.get(record.id)); if (!own) throw new Error(`WELL_COUNTY ${home.get(record.id)}`);
  const year = Number(/^\d{4}/.exec(record.sourceTime ?? '')?.[0]);
  if (!year) undated++; else if (year < FIRST || year > last) outside++; else by[own][year - FIRST]++;
}
if (seen.size !== home.size) throw new Error(`WELL_RECORDS ${seen.size} of ${home.size}`);
const source = { title: wells.title, url: 'https://www.kgs.ku.edu/Magellan/WaterWell/', copied: wells.sourceTime, sha256: wells.sha256, records: seen.size, undated, outside };
await writeFile('app/arrive/well-records.generated.json', `${JSON.stringify({ source, years: [FIRST, last], counties: by })}\n`);
console.log(source);
