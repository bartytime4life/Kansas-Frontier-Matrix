// Builds app/kansas-county-map.generated.json: one statewide drawing of Kansas counties for the county pages'
// locator map and the /counties map, plus every dated boundary version for the "counties through time" view.
// Input: data/county-history-v1/ (Kansas county history v1; checksums checked by readHistoryInputs).
// No network. Run after the dataset changes: node scripts/prepare-kansas-county-map.mjs
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { HISTORY_SOURCE, readHistoryInputs, rings, simplify } from './prepare-county-history.mjs';

// The drawing is WIDTH units wide; the height follows from the state's shape. Whole-number coordinates keep the
// paths compact and free of dotted number runs (see prepare-county-history.mjs).
export const WIDTH = 1000;
const MARGIN = 6, TOLERANCE = 0.9;

/**
 * What an atlas version is: a county with a page today, a county the legislature later dissolved, a Kansas
 * Territory county in what is now Colorado, or an area that was not a county at all (the atlas's numbered
 * non-county areas, the 1873 disputed strip and Kansas Territory before its first counties).
 */
export function eraKind(row) {
  if (row.fips) return 'county';
  if (/_nca\d+$/.test(row.county_id) || row.county_id === 'kss_disputed' || row.county_id === 'kst') return 'noncounty';
  // Madison was a Kansas Territory county too, but it lay in present Kansas, between Lyon and Greenwood counties.
  if (row.county_id.startsWith('kst_') && row.county_id !== 'kst_madison') return 'territory';
  return 'extinct';
}

/** "HOWARD (ext)" → "Howard"; "ARAPAHOE (Ks. Terr)" → "Arapahoe"; "NCA 2" → "Non-county area 2". */
export function eraName(row) {
  if (/^NCA \d+$/.test(row.name)) return `Non-county area ${row.name.slice(4)}`;
  if (row.county_id === 'kss_disputed') return 'Disputed area';
  if (row.county_id === 'kst') return 'Kansas Territory';
  return titleCase(row.name.replace(/\s*\((?:ext|orig\.,? ext|Ks\. Terr)\)\s*$/i, ''));
}

const titleCase = name => name.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase()).replace(/^Mc([a-z])/, (_, letter) => `Mc${letter.toUpperCase()}`);

export function projector(geometries) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const geometry of geometries) for (const ring of rings(geometry)) for (const [lon, lat] of ring) {
    west = Math.min(west, lon); east = Math.max(east, lon); south = Math.min(south, lat); north = Math.max(north, lat);
  }
  const scaleX = Math.cos(((south + north) / 2) * Math.PI / 180);
  const unit = (WIDTH - 2 * MARGIN) / ((east - west) * scaleX);
  const height = Math.ceil((north - south) * unit + 2 * MARGIN);
  return { height, project: ([lon, lat]) => [MARGIN + (lon - west) * scaleX * unit, MARGIN + (north - lat) * unit] };
}

function drawRing(ring, project) {
  const rounded = simplify(ring.map(project), TOLERANCE).map(([x, y]) => [Math.round(x), Math.round(y)])
    .filter((point, i, all) => i === 0 || point[0] !== all[i - 1][0] || point[1] !== all[i - 1][1]);
  return rounded;
}

// Area-weighted centroid of the largest ring: where the county's label and marker go.
export function labelPoint(points) {
  let area = 0, x = 0, y = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[(i + 1) % points.length], cross = x0 * y1 - x1 * y0;
    area += cross; x += (x0 + x1) * cross; y += (y0 + y1) * cross;
  }
  return area === 0 ? points[0] : [Math.round(x / (3 * area)), Math.round(y / (3 * area))];
}

export function buildKansasCountyMap({ versions, boundaries, checksums }) {
  const shapes = new Map(boundaries.features.map(feature => [feature.properties.version_id, feature.geometry]));
  const current = versions.filter(row => row.end_date === HISTORY_SOURCE.boundaries.through && row.fips);
  if (current.length !== 105) throw new Error(`KANSAS_COUNTY_MAP_COUNTY_COUNT ${current.length}`);
  const { height, project } = projector(current.map(row => shapes.get(row.version_id)));
  const draw = geometry => {
    const parts = rings(geometry).map(ring => drawRing(ring, project)).filter(points => points.length >= 3);
    const xs = parts.flat().map(([x]) => x), ys = parts.flat().map(([, y]) => y);
    return { path: parts.map(points => `M${points.map(([x, y]) => `${x} ${y}`).join('L')}Z`).join(''), parts, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  };
  const counties = current.sort((a, b) => a.fips.localeCompare(b.fips)).map(row => {
    const { path, parts } = draw(shapes.get(row.version_id));
    const largest = parts.reduce((best, points) => points.length > best.length ? points : best, parts[0]);
    return { fips: row.fips, name: `${titleCase(row.name)} County`, path, label: labelPoint(largest) };
  });
  const eras = versions.slice().sort((a, b) => a.start_date.localeCompare(b.start_date) || a.county_id.localeCompare(b.county_id)).map(row => {
    if (!shapes.has(row.version_id)) throw new Error(`KANSAS_COUNTY_MAP_SHAPE_MISSING ${row.version_id}`);
    const { path, box } = draw(shapes.get(row.version_id));
    // box: the drawing's extent. Territorial counties reached the Rockies, far outside today's frame.
    return { id: row.version_id, name: eraName(row), kind: eraKind(row), fips: row.fips || null, start: row.start_date, end: row.end_date, path, box };
  });
  return {
    source: { release: HISTORY_SOURCE.release, dataset: HISTORY_SOURCE.dataset, boundaries: HISTORY_SOURCE.boundaries, checksum: checksums['county_boundaries.geojson'] },
    width: WIDTH, height, counties, eras,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const table = buildKansasCountyMap(await readHistoryInputs());
  const text = `${JSON.stringify(table)}\n`;
  await writeFile('app/kansas-county-map.generated.json', text);
  console.log(`wrote app/kansas-county-map.generated.json: ${table.counties.length} counties, ${table.eras.length} boundary versions, ${Math.round(text.length / 1024)} KB, ${table.width}x${table.height}`);
}
