// Builds app/county-history.generated.json, the small table behind the History section of the county pages.
// Input: data/county-history-v1/, a copy of Kansas Frontier Matrix's first released dataset
// (monorepo data/processed/settlements-infrastructure/kansas-county-history/v1, built by
// pipelines/domains/settlements-infrastructure/kansas_county_history.py). Its checksums are checked first.
// No network. Run after the dataset changes: node scripts/prepare-county-history.mjs
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const HISTORY_DIR = 'data/county-history-v1';
export const HISTORY_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-history:v1',
  dataset: 'Kansas county history v1',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-history/v1',
  monorepoCommit: 'bacc96f6410e1aac544893546525a5222b36815f',
  boundaries: {
    title: 'Atlas of Historical County Boundaries: Kansas',
    publisher: 'Dr. William M. Scholl Center for American History and Culture, The Newberry Library',
    url: 'https://publications.newberry.org/ahcb/',
    license: 'CC BY-NC-SA 2.5',
    licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/2.5/',
    through: '2000-12-31',
  },
  population: {
    title: 'Kansas Statistical Abstract population tables, from U.S. Census counts',
    publisher: 'Institute for Policy & Social Research, University of Kansas',
    url: 'https://ksdata.ku.edu/ksdata/ksah/population/',
  },
};
const BOX = 120; // SVG viewBox size for each boundary drawing

export function parseCsv(text) {
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(values => Object.fromEntries(head.map((key, index) => [key, values[index] ?? ''])));
}

export async function readHistoryInputs(dir = HISTORY_DIR) {
  const sums = (await readFile(resolve(dir, 'sha256sums.txt'), 'utf8')).trim().split('\n').map(line => line.split(/\s+/));
  const files = {};
  for (const [digest, name] of sums) {
    const bytes = await readFile(resolve(dir, name));
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error(`COUNTY_HISTORY_CHECKSUM_MISMATCH ${name}`);
    files[name] = bytes.toString('utf8');
  }
  for (const name of ['county_population.csv', 'county_versions.csv', 'county_boundaries.geojson']) {
    if (!(name in files)) throw new Error(`COUNTY_HISTORY_INPUT_MISSING ${name}`);
  }
  return {
    population: parseCsv(files['county_population.csv']),
    versions: parseCsv(files['county_versions.csv']),
    boundaries: JSON.parse(files['county_boundaries.geojson']),
    checksums: Object.fromEntries(sums.map(([digest, name]) => [name, `sha256:${digest}`])),
  };
}

const rings = geometry => geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();

// Douglas-Peucker on projected points; keeps the drawing small without changing its shape at thumbnail size.
// A closed ring is split at the point farthest from its start, so neither half collapses to zero length.
function simplify(points, tolerance) {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1;
  let far = 0, farDistance = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const distance = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (distance > farDistance) { farDistance = distance; far = i; }
  }
  keep[far] = 1;
  const stack = [[0, far], [far, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop(); const [ax, ay] = points[first], [bx, by] = points[last];
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy) || 1;
    let worst = -1, index = -1;
    for (let i = first + 1; i < last; i++) {
      const [px, py] = points[i];
      const distance = Math.abs(dy * px - dx * py + bx * ay - by * ax) / length;
      if (distance > worst) { worst = distance; index = i; }
    }
    if (worst > tolerance) { keep[index] = 1; stack.push([first, index], [index, last]); }
  }
  return points.filter((_, i) => keep[i]);
}

function drawer(geometries) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const geometry of geometries) for (const ring of rings(geometry)) for (const [lon, lat] of ring) {
    west = Math.min(west, lon); east = Math.max(east, lon); south = Math.min(south, lat); north = Math.max(north, lat);
  }
  const scaleX = Math.cos(((south + north) / 2) * Math.PI / 180);
  const width = (east - west) * scaleX, height = north - south, size = Math.max(width, height);
  const unit = (BOX - 8) / size, offsetX = (BOX - width * unit) / 2, offsetY = (BOX - height * unit) / 2;
  return geometry => rings(geometry).map(ring => {
    const points = simplify(ring.map(([lon, lat]) => [offsetX + (lon - west) * scaleX * unit, offsetY + (north - lat) * unit]), 0.35);
    const rounded = points.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])
      .filter((point, i, all) => i === 0 || point[0] !== all[i - 1][0] || point[1] !== all[i - 1][1]);
    return rounded.length < 3 ? '' : `M${rounded.map(([x, y]) => `${x} ${y}`).join('L')}Z`;
  }).join('');
}

export function buildCountyHistory({ population, versions, boundaries, checksums }) {
  const shapes = new Map(boundaries.features.map(feature => [feature.properties.version_id, feature.geometry]));
  const byFips = new Map();
  for (const row of population) {
    const entry = byFips.get(row.fips) ?? { fips: row.fips, population: [], versions: [] };
    entry.population.push([Number(row.year), row.population === '' ? null : Number(row.population)]);
    byFips.set(row.fips, entry);
  }
  for (const row of versions) {
    if (!byFips.has(row.fips)) continue; // extinct counties and pre-county districts have no current page
    if (!shapes.has(row.version_id)) throw new Error(`COUNTY_HISTORY_SHAPE_MISSING ${row.version_id}`);
    byFips.get(row.fips).versions.push(row);
  }
  const counties = [...byFips.values()].sort((a, b) => a.fips.localeCompare(b.fips)).map(entry => {
    const rows = entry.versions.sort((a, b) => Number(a.version) - Number(b.version));
    if (!rows.length) throw new Error(`COUNTY_HISTORY_VERSIONS_MISSING ${entry.fips}`);
    const draw = drawer(rows.map(row => shapes.get(row.version_id)));
    return {
      fips: entry.fips,
      created: rows[0].start_date,
      population: entry.population.sort((a, b) => a[0] - b[0]),
      // A version whose drawing matches the one before it (a rename, a spelling change, or re-creation with the
      // same lines) did not move the boundary; the page counts only versions that did.
      versions: rows.map(row => ({
        start: row.start_date, end: row.end_date, areaSqMi: Number(row.area_sqmi), change: row.change, citation: row.citation,
        path: draw(shapes.get(row.version_id)),
      })).map((version, index, all) => ({ ...version, boundaryChanged: index > 0 && version.path !== all[index - 1].path })),
    };
  });
  if (counties.length !== 105) throw new Error(`COUNTY_HISTORY_COUNTY_COUNT ${counties.length}`);
  return { source: { ...HISTORY_SOURCE, checksums }, box: BOX, counties };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const table = buildCountyHistory(await readHistoryInputs());
  await writeFile('app/county-history.generated.json', `${JSON.stringify(table)}\n`);
  console.log(`wrote app/county-history.generated.json: ${table.counties.length} counties, ${table.counties.reduce((sum, county) => sum + county.versions.length, 0)} boundary versions`);
}
