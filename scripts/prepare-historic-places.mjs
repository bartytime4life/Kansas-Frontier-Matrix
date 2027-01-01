// Builds app/explore/historic-places/places.generated.json, the dots that open the Historic places page.
// Input: the National Park Service's public list of National Register points, as the site's own map reads it
// (/api/live-context?feed=nps-nrhp-places). The Park Service withholds sensitive places before we see the list. Everything
// listed as a "site", or named only by a site number, is also left out here: some of those are archaeological.
// Run: node scripts/prepare-historic-places.mjs <saved feed.json>
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { HISTORY_SOURCE, readHistoryInputs } from './prepare-county-history.mjs';
import { projector } from './prepare-kansas-county-map.mjs';

const OUT = 'app/explore/historic-places/places.generated.json';
/** Left off the picture and the lists. */
export const leftOut = ({ resourceType, name }) => resourceType === 'site' || /^Site No\b/i.test(name);

/** Whether a point is in a county's drawing, or within about a mile and a half of it: the drawing's edges are simplified. */
export function drawnIn(path, [x, y], slack = true) {
  const edges = path.split('Z').flatMap(ring => { const points = [...ring.matchAll(/(\d+) (\d+)/g)].map(point => [Number(point[1]), Number(point[2])]); return points.map((point, i) => [point, points.at(i - 1)]); });
  const inside = (px, py) => edges.reduce((within, [[ax, ay], [bx, by]]) => (ay > py) !== (by > py) && px < (bx - ax) * (py - ay) / (by - ay) + ax ? !within : within, false);
  return [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, -3], [3, -3], [-3, 3]].slice(0, slack ? 9 : 1).some(([dx, dy]) => inside(x + dx, y + dy));
}

export function historicPlaces(feed, counties, project) {
  if (feed.feed !== 'nps-nrhp-places' || !(feed.data?.features?.length > 1000)) throw new Error('This is not the full National Register list.');
  const named = new Map(counties.map(county => [county.name.replace(/ County$/, ''), county])), places = new Map(), left = new Set();
  for (const { geometry, properties: place } of feed.data.features) {
    if (leftOut(place)) { left.add(place.refnum); continue; }
    const county = named.get(place.county); if (!county) throw new Error(`No Kansas county is named ${place.county}.`);
    // A few points lie far from the county the record names. Those places stay in the list, without a dot.
    const point = project(geometry.coordinates).map(Math.round), at = drawnIn(county.path, point) ? [point] : [], known = places.get(place.refnum);
    if (known) { known.at.push(...at); continue; }
    places.set(place.refnum, { name: place.name, kind: place.resourceType, city: place.city, county: county.fips, listed: place.certified, landmark: place.landmark || undefined, record: place.recordUrl ?? undefined, at });
  }
  return { retrieved: feed.retrievedAt.slice(0, 10), leftOut: left.size, astray: [...places.values()].filter(place => !place.at.length).length, places: [...places.values()].sort((a, b) => a.county.localeCompare(b.county) || (a.listed ?? '9').localeCompare(b.listed ?? '9') || a.name.localeCompare(b.name)) };
}

/** The same drawing as app/kansas-county-map.generated.json, so a dot lands in its county. */
export async function kansasDrawing() {
  const { versions, boundaries } = await readHistoryInputs(), today = new Set(versions.filter(row => row.end_date === HISTORY_SOURCE.boundaries.through && row.fips).map(row => row.version_id));
  return projector(boundaries.features.filter(feature => today.has(feature.properties.version_id)).map(feature => feature.geometry)).project;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const map = JSON.parse(await readFile('app/kansas-county-map.generated.json', 'utf8')), made = historicPlaces(JSON.parse(await readFile(process.argv[2], 'utf8')), map.counties, await kansasDrawing());
  await writeFile(OUT, `{"retrieved":"${made.retrieved}","leftOut":${made.leftOut},"astray":${made.astray},"places":[\n${made.places.map(place => JSON.stringify(place)).join(',\n')}\n]}\n`);
  console.log(`${made.places.length} places in ${new Set(made.places.map(place => place.county)).size} counties, ${made.leftOut} left out, ${made.astray} without a true point`);
}
