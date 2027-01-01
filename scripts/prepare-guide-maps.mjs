// Builds the pictures and county figures that open /explore/kansas-bridges and /explore/hunting-and-wildlife-areas, and the
// saved map that /explore/drought-and-water shows until the newest one arrives. Every record is read from the site's own
// published endpoints (/api/live-context and /api/drought-monitor), as the big map reads it. Nothing is drawn by hand.
// Run: node scripts/prepare-guide-maps.mjs <folder with kdot-bridges-state.json, kdot-bridges-local.json, kdwp-wiha-access.json, kdwp-wildlife-areas.json and drought.json>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { HISTORY_SOURCE, readHistoryInputs } from './prepare-county-history.mjs';
import { drawnIn, kansasDrawing } from './prepare-historic-places.mjs';

const ringsOf = geometry => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).flat();
const within = (rings, [x, y]) => rings.reduce((odd, ring) => ring.reduce((now, [ax, ay], i) => { const [bx, by] = ring.at(i - 1); return ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !now : now; }, odd), false);

/** Finds the county of a point on the atlas's full boundaries. A point just over the line, on a border road or river, goes to the county it touches. */
export function countyFinder(features, counties, project) {
  const shapes = features.map(({ fips, geometry }) => { const rings = ringsOf(geometry), all = rings.flat(), lons = all.map(p => p[0]), lats = all.map(p => p[1]); return { fips, rings, box: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] }; });
  return point => shapes.find(({ box, rings }) => point[0] >= box[0] && point[0] <= box[2] && point[1] >= box[1] && point[1] <= box[3] && within(rings, point))?.fips
    ?? counties.find(county => drawnIn(county.path, project(point)))?.fips ?? null;
}

/** Dots as one short path, on a sheet twice as fine as the county map. Dots on the same spot are drawn once. */
export function dotPath(points) {
  const spots = [...new Set(points.map(([x, y]) => Math.round(y * 2) * 4096 + Math.round(x * 2)))].sort((a, b) => a - b); let [x, y] = [0, 0], path = '';
  for (const spot of spots) { const nx = spot % 4096, ny = Math.floor(spot / 4096); path += `m${nx - x}${ny - y < 0 ? '' : ' '}${ny - y}h0`; [x, y] = [nx, ny]; }
  return path.replace(/^m/, 'M');
}
const sheet = (width, height, marks) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width * 2} ${height * 2}" fill="none" stroke-linecap="round">${marks}</svg>\n`;
const middle = numbers => { const order = [...numbers].sort((a, b) => a - b); return order.length ? order[Math.floor((order.length - 1) / 2)] : null; };
const day = feed => feed.retrievedAt.slice(0, 10), full = (feed, name, least) => { if (feed.feed !== name || feed.truncated || !(feed.data?.features?.length >= least)) throw new Error(`This is not the full ${name} list.`); return feed.data.features; };

export const OLD = 1950;
export function bridges(state, local, counties, find, project) {
  const all = [...full(state, 'kdot-bridges-state', 5000).map(item => ({ ...item, highway: true })), ...full(local, 'kdot-bridges-local', 18000)], byCounty = new Map(counties.map(county => [county.fips, []])); let astray = 0;
  for (const item of all) { const fips = find(item.geometry.coordinates); if (fips) byCounty.get(fips).push(item); else astray++; }
  const tell = list => {
    const built = list.map(item => item.properties.built).filter(Number.isInteger), first = list.filter(item => Number.isInteger(item.properties.built)).sort((a, b) => a.properties.built - b.properties.built || a.properties.featureId.localeCompare(b.properties.featureId))[0], long = list.filter(item => item.properties.lengthFt).sort((a, b) => b.properties.lengthFt - a.properties.lengthFt)[0];
    return { count: list.length, highway: list.filter(item => item.highway).length, old: built.filter(year => year < OLD).length, undated: list.length - built.length, middle: middle(built),
      first: first && { name: first.properties.name, year: first.properties.built }, long: long && { name: long.properties.name, feet: Math.round(long.properties.lengthFt) },
      closed: list.filter(item => item.properties.statusClass === 'closed').length, posted: list.filter(item => item.properties.statusClass === 'posted').length };
  };
  const at = list => dotPath(list.map(item => project(item.geometry.coordinates))), isOld = item => Number.isInteger(item.properties.built) && item.properties.built < OLD;
  return { figures: { retrieved: [day(state), day(local)].sort()[0], astray, kansas: tell(all), counties: Object.fromEntries([...byCounty].map(([fips, list]) => [fips, tell(list)])) },
    marks: `<path stroke="#6f93b5" stroke-width="3" d="${at(all.filter(item => !isOld(item)))}"/><path stroke="#f0c25c" stroke-width="5" d="${at(all.filter(isOld))}"/>` };
}

export function wildlife(walkIn, areas, counties, find, project) {
  const tracts = full(walkIn, 'kdwp-wiha-access', 3000), places = full(areas, 'kdwp-wildlife-areas', 200), fipsOf = new Map(counties.map(county => [county.name.replace(/ County$/, ''), county.fips]));
  const center = geometry => { const ring = geometry.type === 'Polygon' ? geometry.coordinates[0] : [...geometry.coordinates].sort((a, b) => b[0].length - a[0].length)[0][0], xs = ring.map(p => p[0]), ys = ring.map(p => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
  const figures = Object.fromEntries(counties.map(county => [county.fips, { tracts: 0, acres: 0, archery: 0, areas: [] }]));
  for (const { properties } of tracts) { const own = figures[fipsOf.get(properties.county)]; if (!own) throw new Error(`No Kansas county is named ${properties.county}.`); own.tracts++; own.acres += properties.acres ?? 0; if (properties.archeryOnly === 'Archery only') own.archery++; }
  const named = ({ properties }) => !/unnamed in source/.test(properties.name), state = new Set();
  // One area can be many pieces, and a reservoir's land can lie in two counties. Each county lists it once.
  const pieces = places.flatMap(item => item.geometry.type === 'Polygon' ? [item] : item.geometry.coordinates.map(coordinates => ({ ...item, geometry: { type: 'Polygon', coordinates } })));
  for (const item of pieces) {
    const fips = find(center(item.geometry)); if (!fips || !named(item)) continue;
    const { name, huntingAccess, accessRestrictions } = item.properties, list = figures[fips].areas, known = list.find(area => area.name === name); state.add(name);
    const rule = [huntingAccess && !/^(yes|no)$/i.test(huntingAccess) ? huntingAccess : null, accessRestrictions && !/^(yes|no)$/i.test(accessRestrictions) ? accessRestrictions : null].filter(Boolean), hunting = /^no$/i.test(huntingAccess ?? '') ? 'no' : huntingAccess ? 'yes' : null;
    if (!known) list.push({ name, hunting, rules: rule }); else { known.rules = [...new Set([...known.rules, ...rule])]; if (known.hunting !== hunting) known.hunting = 'part'; }
  }
  for (const own of Object.values(figures)) { own.acres = Math.round(own.acres); own.areas.sort((a, b) => a.name.localeCompare(b.name)); }
  const draw = ring => { let last = null, path = ''; for (const point of ring) { const at = project(point).map(value => Math.round(value * 2)); if (last && at[0] === last[0] && at[1] === last[1]) continue; path += last ? `l${at[0] - last[0]} ${at[1] - last[1]}` : `M${at[0]} ${at[1]}`; last = at; } return `${path}z`; };
  return { figures: { retrieved: [day(walkIn), day(areas)].sort()[0], tracts: tracts.length, acres: Object.values(figures).reduce((sum, own) => sum + own.acres, 0), areas: state.size, counties: figures },
    marks: `<path fill="#3fae7c" stroke="#3fae7c" stroke-width="5" stroke-linejoin="round" d="${places.flatMap(item => ringsOf(item.geometry)).map(draw).join('')}"/><path stroke="#f0c25c" stroke-width="5" d="${dotPath(tracts.map(item => project(center(item.geometry))))}"/>` };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = process.argv[2], read = async file => JSON.parse(await readFile(file, 'utf8')), map = await read('app/kansas-county-map.generated.json'), project = await kansasDrawing();
  const { versions, boundaries } = await readHistoryInputs(), today = new Map(versions.filter(row => row.end_date === HISTORY_SOURCE.boundaries.through && row.fips).map(row => [row.version_id, row.fips]));
  const find = countyFinder(boundaries.features.filter(item => today.has(item.properties.version_id)).map(item => ({ fips: today.get(item.properties.version_id), geometry: item.geometry })), map.counties, project);
  const save = async (folder, name, { figures, marks }) => { await writeFile(`app/explore/${folder}/${name}.generated.json`, `${JSON.stringify(figures)}\n`); await writeFile(`public/explore/${name}.svg`, sheet(map.width, map.height, marks)); };
  await mkdir('public/explore', { recursive: true });
  const roads = bridges(await read(`${from}/kdot-bridges-state.json`), await read(`${from}/kdot-bridges-local.json`), map.counties, find, project), land = wildlife(await read(`${from}/kdwp-wiha-access.json`), await read(`${from}/kdwp-wildlife-areas.json`), map.counties, find, project);
  await save('kansas-bridges', 'bridges', roads); await save('hunting-and-wildlife-areas', 'wildlife', land);
  const { date, data, kansas, retrievedAt, source } = await read(`${from}/drought.json`);
  await writeFile('app/explore/drought-and-water/saved.generated.json', `${JSON.stringify({ date, data, kansas, retrievedAt, source })}\n`);
  console.log(roads.figures.kansas, roads.figures.astray, land.figures.tracts, land.figures.acres, land.figures.areas, date);
}
