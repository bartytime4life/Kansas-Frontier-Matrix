// Builds app/explore/frontier-trails/trails.generated.json, the lines that open the Frontier trails page.
// Input: data/lab-sources/light-table-paths/trails.json, the National Park Service's own alignments as the site keeps them,
// already cut at the state line. Nothing is drawn by hand. Run: node scripts/prepare-trails-map.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { drawnIn, kansasDrawing } from './prepare-historic-places.mjs';

const OUT = 'app/explore/frontier-trails/trails.generated.json';
/** The studied cattle trail to Ellsworth is a branch of the Chisholm Trail, so the two are one line to choose. */
const IDS = { 'Santa Fe National Historic Trail': 'santa-fe', 'Oregon National Historic Trail': 'oregon', 'California National Historic Trail': 'california', 'Pony Express National Historic Trail': 'pony-express', 'Chisholm Trail': 'chisholm', 'Chisholm Trail - Ellsworth Trail': 'chisholm', 'Western Trail': 'western' };
/** A trail has to run about a mile and a quarter inside a county to count there: the lines are approximate. */
const LEAST = 3;

/** The counties a trail's lines pass through, by walking each line in short steps. */
export function crossed(lines, counties) {
  const length = new Map();
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], far = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(far));
    for (let s = 0; s < steps; s++) { const point = [ax + (bx - ax) * (s + .5) / steps, ay + (by - ay) * (s + .5) / steps], county = counties.find(item => drawnIn(item.path, point, false)); if (county) length.set(county.fips, (length.get(county.fips) ?? 0) + far / steps); }
  }
  return [...length].filter(([, far]) => far >= LEAST).map(([fips]) => fips).sort();
}

/** Towns of today that help a reader find their place. */
const TOWNS = ['Topeka', 'Council Grove', 'Dodge City', 'Abilene', 'Ellsworth', 'Marysville', 'Wichita'];

export function trailsMap(source, counties, project, places) {
  const trails = new Map();
  for (const { name, official, lines } of source.trails) {
    const id = IDS[name]; if (!id) throw new Error(`No trail here is called ${name}.`);
    const item = trails.get(id) ?? { id, cattle: !official, lines: [] }; item.lines.push(...lines.map(line => line.map(project))); trails.set(id, item);
  }
  const towns = TOWNS.map(name => { const place = places.find(item => item[0] === name); if (!place) throw new Error(`No town is called ${name}.`); return { name, at: project([place[3], place[4]]).map(Math.round) }; });
  return { retrieved: source.retrieved, towns, trails: [...trails.values()].map(({ lines, ...item }) => ({ ...item, counties: crossed(lines, counties), path: lines.map(line => line.map(([x, y], i) => `${i ? 'L' : 'M'}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`).join('')).join('') })) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const map = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8')), made = trailsMap(JSON.parse(await readFile('data/lab-sources/light-table-paths/trails.json', 'utf8')), map.counties, await kansasDrawing(), JSON.parse(await readFile('app/kansas-place-search.generated.json', 'utf8')));
  await writeFile(OUT, `{"retrieved":"${made.retrieved}","towns":${JSON.stringify(made.towns)},"trails":[\n${made.trails.map(trail => JSON.stringify(trail)).join(',\n')}\n]}\n`);
  const named = new Map(map.counties.map(county => [county.fips, county.name.replace(/ County$/, '')]));
  for (const trail of made.trails) console.log(trail.id, trail.counties.length, trail.counties.map(fips => named.get(fips)).join(', '), trail.path.length);
}
