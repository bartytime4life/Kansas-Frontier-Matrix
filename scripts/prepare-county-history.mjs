// Builds app/county-history.generated.json, the small table behind the History section of the county pages.
// Input: data/county-history-v2/, a copy of Kansas Frontier Matrix's first released dataset
// (monorepo data/processed/settlements-infrastructure/kansas-county-history/v2, built by
// pipelines/domains/settlements-infrastructure/kansas_county_history.py). Its checksums are checked first.
// Version 2 corrects the terms of the boundaries and nothing else. Version 1's files in public/data/county-history/v1 stay as
// released, so links to them keep working; this script never writes there.
// No network. Run after the dataset changes: node scripts/prepare-county-history.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const HISTORY_DIR = 'data/county-history-v2';
export const HISTORY_SOURCE = {
  release: 'release:settlements-infrastructure:kansas-county-history:v2',
  dataset: 'Kansas county history v2',
  monorepoPath: 'data/processed/settlements-infrastructure/kansas-county-history/v2',
  monorepoCommit: 'e0996592aa2870c8438a76c122811a51996fd691',
  boundaries: {
    title: 'Atlas of Historical County Boundaries: Kansas',
    publisher: 'Dr. William M. Scholl Center for American History and Culture, The Newberry Library',
    url: 'https://publications.newberry.org/ahcb/',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    termsUrl: 'https://publications.newberry.org/ahcb/downloads/states.html',
    through: '2000-12-31',
  },
  population: {
    title: 'Kansas Statistical Abstract population tables, from U.S. Census counts',
    publisher: 'Institute for Policy & Social Research, University of Kansas',
    url: 'https://ksdata.ku.edu/ksdata/ksah/population/',
  },
};
// SVG viewBox size for each boundary drawing. Whole-number coordinates keep the paths free of dotted number runs
// that look like network addresses to the repository's personal-context guard.
const BOX = 1200;
export const DOWNLOAD_DIR = 'public/data/county-history/v2';
export const DOWNLOAD_URL = '/data/county-history/v2';
const sha256 = text => createHash('sha256').update(text).digest('hex');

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
    raw: files,
  };
}

const csvField = value => /[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value);

/**
 * The public download files: the three released files unchanged, one population CSV and one boundary GeoJSON per
 * county, a DCAT catalogue record and a checksum list covering all of them. Returns name → text.
 */
export function buildCountyDownloads({ population, versions, boundaries, raw }) {
  const files = new Map();
  for (const name of ['county_population.csv', 'county_versions.csv', 'county_boundaries.geojson']) files.set(name, raw[name]);
  const { features, ...collection } = boundaries;
  const fipsList = [...new Set(population.map(row => row.fips))].sort();
  for (const fips of fipsList) {
    const rows = population.filter(row => row.fips === fips).sort((a, b) => Number(a.year) - Number(b.year));
    files.set(`${fips}-population.csv`, ['fips,county,year,population,source', ...rows.map(row => [row.fips, row.county, row.year, row.population, row.source].map(csvField).join(','))].join('\n') + '\n');
    const own = new Set(versions.filter(row => row.fips === fips).map(row => row.version_id));
    files.set(`${fips}-boundaries.geojson`, `${JSON.stringify({ ...collection, name: `${collection.name}_${fips}`, features: features.filter(feature => own.has(feature.properties.version_id)) })}\n`);
  }
  const source = HISTORY_SOURCE, base = 'https://kansasfrontiermatrix.com' + DOWNLOAD_URL;
  const distribution = (name, title, mediaType, license) => ({
    '@type': 'dcat:Distribution', 'dct:title': title, 'dcat:downloadURL': { '@id': `${base}/${name}` }, 'dcat:mediaType': mediaType,
    'dct:license': { '@id': license }, 'spdx:checksum': { '@type': 'spdx:Checksum', 'spdx:algorithm': 'spdx:checksumAlgorithm_sha256', 'spdx:checksumValue': sha256(files.get(name)) },
  });
  const catalog = {
    '@context': { dcat: 'http://www.w3.org/ns/dcat#', dct: 'http://purl.org/dc/terms/', spdx: 'http://spdx.org/rdf/terms#', foaf: 'http://xmlns.com/foaf/0.1/' },
    '@id': `${base}/catalog.json`, '@type': 'dcat:Dataset',
    'dct:identifier': source.release,
    'dct:title': 'Kansas county history v2: county boundaries 1855–2000 and census population 1860–2020',
    'dct:description': 'Dated boundary versions for every Kansas county from the Atlas of Historical County Boundaries, and decennial census population for the 105 current counties, checked so that each decade’s county counts add up to the state total.',
    'dct:publisher': { '@type': 'foaf:Organization', 'foaf:name': 'Kansas Frontier Matrix' },
    'dct:issued': '2026-12-28', 'dct:spatial': 'Kansas, United States', 'dct:temporal': '1855/2020',
    'dct:source': [{ '@id': source.boundaries.url }, { '@id': source.population.url }],
    'dct:rights': `Boundaries: ${source.boundaries.publisher}, free for any lawful use, commercial or not (${source.boundaries.termsUrl}); please credit the library. Population: U.S. Census counts as tabulated by ${source.population.publisher}.`,
    'dcat:landingPage': { '@id': 'https://kansasfrontiermatrix.com/counties' },
    'dcat:distribution': [
      distribution('county_population.csv', 'Census population by county, 1860–2020 (CSV)', 'text/csv', 'https://creativecommons.org/publicdomain/mark/1.0/'),
      distribution('county_versions.csv', 'County boundary versions and the laws that made them (CSV)', 'text/csv', source.boundaries.licenseUrl),
      distribution('county_boundaries.geojson', 'County boundary polygons, 1855–2000 (GeoJSON)', 'application/geo+json', source.boundaries.licenseUrl),
    ],
  };
  files.set('catalog.json', `${JSON.stringify(catalog, null, 2)}\n`);
  files.set('sha256sums.txt', [...files.keys()].sort().map(name => `${sha256(files.get(name))}  ${name}`).join('\n') + '\n');
  return files;
}

export const rings = geometry => geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();

// Douglas-Peucker on projected points; keeps the drawing small without changing its shape at thumbnail size.
// A closed ring is split at the point farthest from its start, so neither half collapses to zero length.
export function simplify(points, tolerance) {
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
  const unit = (BOX - 80) / size, offsetX = (BOX - width * unit) / 2, offsetY = (BOX - height * unit) / 2;
  return geometry => rings(geometry).map(ring => {
    const points = simplify(ring.map(([lon, lat]) => [offsetX + (lon - west) * scaleX * unit, offsetY + (north - lat) * unit]), 3.5);
    const rounded = points.map(([x, y]) => [Math.round(x), Math.round(y)])
      .filter((point, i, all) => i === 0 || point[0] !== all[i - 1][0] || point[1] !== all[i - 1][1]);
    return rounded.length < 3 ? '' : `M${rounded.map(([x, y]) => `${x} ${y}`).join('L')}Z`;
  }).join('');
}

export function buildCountyHistory({ population, versions, boundaries, checksums, raw }) {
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
  const downloads = buildCountyDownloads({ population, versions, boundaries, raw });
  const fileInfo = name => ({ href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  const counties = [...byFips.values()].sort((a, b) => a.fips.localeCompare(b.fips)).map(entry => {
    const rows = entry.versions.sort((a, b) => Number(a.version) - Number(b.version));
    if (!rows.length) throw new Error(`COUNTY_HISTORY_VERSIONS_MISSING ${entry.fips}`);
    const draw = drawer(rows.map(row => shapes.get(row.version_id)));
    return {
      fips: entry.fips,
      created: rows[0].start_date,
      downloads: { population: fileInfo(`${entry.fips}-population.csv`), boundaries: fileInfo(`${entry.fips}-boundaries.geojson`) },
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
  return {
    source: { ...HISTORY_SOURCE, checksums },
    downloads: { catalog: fileInfo('catalog.json'), checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: ['county_population.csv', 'county_versions.csv', 'county_boundaries.geojson'].map(fileInfo) },
    box: BOX, counties,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readHistoryInputs();
  const table = buildCountyHistory(inputs);
  await writeFile('app/county-history.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildCountyDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/county-history.generated.json: ${table.counties.length} counties, ${table.counties.reduce((sum, county) => sum + county.versions.length, 0)} boundary versions`);
}
