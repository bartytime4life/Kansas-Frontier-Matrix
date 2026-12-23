// Builds app/county-family-tree.generated.json: which counties each Kansas county was created from, and where a
// dissolved county's land went. Input: data/county-history-v1/ (Newberry atlas boundaries, CC BY-NC-SA 2.5).
// The atlas names the earlier counties in words; the shares are measured here, by laying the new county's first
// boundary over the boundaries in force the day before. tests/county-family-tree.test.mjs checks that both agree.
// No network. Run after the dataset changes: node scripts/prepare-county-family-tree.mjs
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import polygonClipping from 'polygon-clipping';
import { HISTORY_SOURCE, readHistoryInputs, rings } from './prepare-county-history.mjs';
import { eraKind, eraName, labelPoint, projector } from './prepare-kansas-county-map.mjs';

// Smaller overlaps come from redrawn lines, not from land changing hands. The smallest real share is 2.5%.
const SMALLEST_SHARE = 0.005;
const EARTH_RADIUS_MILES = 3958.76, RADIANS = Math.PI / 180;

/** Square miles on a sphere: the line integral of sin(latitude) over longitude, holes taken away. */
export function squareMiles(polygons) {
  const ring = points => Math.abs(points.slice(1).reduce((sum, [lon, lat], i) => sum + (lon - points[i][0]) * RADIANS * (Math.sin(lat * RADIANS) + Math.sin(points[i][1] * RADIANS)), 0)) * EARTH_RADIUS_MILES ** 2 / 2;
  return polygons.reduce((sum, [outer, ...holes]) => sum + ring(outer) - holes.reduce((inner, hole) => inner + ring(hole), 0), 0);
}

export const shiftDay = (iso, days) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * One entry per unbroken life of a county. A county that was dissolved and created again has two, because its second
 * parents differ from its first. Washington was re-created in 1857 on entirely different land with no day between.
 */
export function countyLives(versions) {
  const byCounty = Map.groupBy(versions.filter(row => eraKind(row) !== 'noncounty'), row => row.county_id);
  const lives = [];
  for (const rows of byCounty.values()) {
    let life = null;
    for (const row of rows.toSorted((a, b) => a.start_date.localeCompare(b.start_date))) {
      if (!life || shiftDay(life.at(-1).end_date, 1) !== row.start_date || row.version_id === 'kss_washington_v2') lives.push(life = []);
      life.push(row);
    }
  }
  return lives.sort((a, b) => a[0].start_date.localeCompare(b[0].start_date) || a[0].county_id.localeCompare(b[0].county_id));
}

export function buildCountyFamilyTree({ versions, boundaries, checksums }) {
  const shapes = new Map(boundaries.features.map(({ properties, geometry }) => [properties.version_id, geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates]));
  const lives = countyLives(versions), through = HISTORY_SOURCE.boundaries.through;
  const slug = text => text.toLowerCase().replace(/[^a-z]+/g, '-');
  const today = life => life.at(-1).end_date === through;
  const idOf = life => `${slug(eraName(life.at(-1)))}${today(life) ? '' : `-${life[0].start_date.slice(0, 4)}`}`;
  const lifeOf = new Map(lives.flatMap(life => life.map(row => [row.version_id, idOf(life)])));
  const round = share => Math.round(share * 1000) / 1000;

  // Label positions use the same drawing as app/kansas-county-map.generated.json.
  const current = new Set(versions.filter(row => row.fips && row.end_date === through).map(row => row.version_id));
  const { project } = projector(boundaries.features.filter(feature => current.has(feature.properties.version_id)).map(feature => feature.geometry));
  const labelOf = polygons => labelPoint(rings({ type: 'Polygon', coordinates: polygons.toSorted((a, b) => squareMiles([b]) - squareMiles([a]))[0] })[0].map(project));

  /** What lay under `area` on one day, largest share first. */
  const under = (area, day) => {
    const total = squareMiles(area);
    return versions.filter(row => row.start_date <= day && row.end_date >= day)
      .map(row => { const overlap = polygonClipping.intersection(shapes.get(row.version_id), area); return { row, overlap, share: squareMiles(overlap) / total }; })
      .filter(part => part.share >= SMALLEST_SHARE).sort((a, b) => b.share - a.share);
  };
  const relatives = parts => parts.filter(({ row }) => lifeOf.has(row.version_id)).map(({ row, share }) => ({ id: lifeOf.get(row.version_id), version: row.version_id, name: eraName(row), share: round(share) }));

  const counties = lives.map(life => {
    const first = life[0], last = life.at(-1), born = first.start_date;
    const parts = under(shapes.get(first.version_id), shiftDay(born, -1));
    const open = parts.filter(({ row }) => !lifeOf.has(row.version_id));
    // Land in no county had sometimes been in one before. Find the last county that held at least half of it.
    let before = null;
    if (open.length) {
      const land = open.length === 1 ? open[0].overlap : polygonClipping.union(...open.map(part => part.overlap)), total = squareMiles(land);
      for (const row of versions.filter(row => lifeOf.has(row.version_id) && row.end_date < born).sort((a, b) => b.end_date.localeCompare(a.end_date))) {
        const share = squareMiles(polygonClipping.intersection(shapes.get(row.version_id), land)) / total;
        if (share >= 0.5) { before = { id: lifeOf.get(row.version_id), name: eraName(row), share: round(share), until: shiftDay(row.end_date, 1) }; break; }
      }
    }
    const labels = new Map(parts.map(part => [part.row.version_id, labelOf(part.overlap)]));
    const names = life.flatMap((row, i) => i < life.length - 1 && eraName(row) !== eraName(life[i + 1]) ? [{ name: eraName(row), until: life[i + 1].start_date }] : []);
    return {
      id: idOf(life), name: eraName(last), fips: first.fips || null, kind: eraKind(first), version: first.version_id, born, ended: today(life) ? null : shiftDay(last.end_date, 1),
      areaSqMi: Math.round(Number(first.area_sqmi)), names, parents: relatives(parts).map(parent => ({ ...parent, label: labels.get(parent.version) })),
      openLand: open.length ? { share: round(open.reduce((sum, part) => sum + part.share, 0)), before } : null,
      wentTo: today(life) ? [] : relatives(under(shapes.get(last.version_id), shiftDay(last.end_date, 1))),
      change: first.change, citation: first.citation,
    };
  });
  if (new Set(counties.map(county => county.id)).size !== counties.length) throw new Error('COUNTY_FAMILY_TREE_DUPLICATE_ID');
  if (counties.filter(county => !county.ended).length !== 105) throw new Error('COUNTY_FAMILY_TREE_COUNTY_COUNT');
  return { source: { release: HISTORY_SOURCE.release, dataset: HISTORY_SOURCE.dataset, boundaries: HISTORY_SOURCE.boundaries, checksum: checksums['county_boundaries.geojson'] }, counties };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const table = buildCountyFamilyTree(await readHistoryInputs());
  await writeFile('app/county-family-tree.generated.json', `${JSON.stringify(table)}\n`);
  console.log(`wrote app/county-family-tree.generated.json: ${table.counties.length} county lives, ${table.counties.reduce((sum, county) => sum + county.parents.length, 0)} parent links`);
}
