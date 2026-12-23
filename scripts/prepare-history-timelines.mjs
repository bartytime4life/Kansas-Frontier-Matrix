// Builds the retained data behind /labs/treaty-lands and /labs/kansas-in-congress from saved pages of the
// site's own public archive. No network: save each page first, then pass the folder, for example
//   curl 'https://kansasfrontiermatrix.com/api/local-data/recovered-observations?collection=<id>&limit=50'
// following nextCursor with &after=, and store all rows of one collection as <folder>/<id>.json (one array).
// Usage: node scripts/prepare-history-timelines.mjs <folder> <capture date, YYYY-MM-DD>
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import polygonClipping from 'polygon-clipping';
import { HISTORY_SOURCE, readHistoryInputs, rings, simplify } from './prepare-county-history.mjs';
import { projector } from './prepare-kansas-county-map.mjs';

const split = text => (text ?? '').split(';').map(part => part.trim()).filter(Boolean);
const link = url => typeof url === 'string' && /^https?:\/\//.test(url) ? url : null;
const hashes = rows => [...new Set(rows.map(row => row.provenance.sha256))].sort();

/** Cession areas the compilation lists for Kansas, cut to a frame around the state and drawn on the county map's grid. */
export function buildTreatyLands({ records, shapes, kansas, capturedAt }) {
  const { height, project } = projector(kansas);
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const geometry of kansas) for (const ring of rings(geometry)) for (const [lon, lat] of ring) {
    box[0] = Math.min(box[0], lon); box[1] = Math.min(box[1], lat); box[2] = Math.max(box[2], lon); box[3] = Math.max(box[3], lat);
  }
  const [w, s, e, n] = box, frame = [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
  const byNumber = new Map(shapes.map(row => [row.values.cessnum, row.values.geometry_geojson]));
  const listed = records.filter(row => split(row.values.state).includes('KS'));
  const areas = listed.map(({ values: v }) => {
    const raw = byNumber.get(v.cessnum);
    if (!raw) throw Error(`No shape for area ${v.cessnum}`);
    const geometry = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const cut = polygonClipping.intersection(geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates, [frame]);
    const parts = cut.flat().map(ring => simplify(ring.map(project), 0.6).map(([x, y]) => [Math.round(x), Math.round(y)])
      .filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1])).filter(ring => ring.length >= 3);
    if (!parts.length) throw Error(`Area ${v.cessnum} does not reach Kansas`);
    const size = parts.reduce((sum, ring) => sum + Math.abs(ring.reduce((a, [x, y], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return a + x * y2 - x2 * y; }, 0) / 2), 0);
    // The same date can be listed twice for one area (two agreements signed that day); keep each distinct link once.
    const dates = new Map();
    for (let i = 1; i <= 5; i++) {
      const date = v[`cessdate${i}`];
      if (!date) continue;
      const entry = dates.get(date) ?? { date, royce: [], kappler: [] };
      for (const [key, field] of [['royce', 'royce_schedule'], ['kappler', 'kappler_treaty']]) {
        const url = link(v[`date${i}link_${field}`]);
        if (url && !entry[key].includes(url)) entry[key].push(url);
      }
      dates.set(date, entry);
    }
    return {
      number: v.cessnum, nations: split(v.schdtrb), today: split(v.presdaytrb), dates: [...dates.values()].sort((a, b) => a.date.localeCompare(b.date)),
      documents: [v.link_federal_statute, v.link_executive_order, v.link_other_treaty].map(link).filter(Boolean), reachesBeyond: split(v.state).filter(code => code !== 'KS'),
      size: Math.round(size), path: parts.map(ring => `M${ring.map(p => p.join(' ')).join('L')}Z`).join(''),
    };
  }).sort((a, b) => b.size - a.size || Number(a.number) - Number(b.number));
  return { format: 'kfm-treaty-lands-v1', capturedAt, sourceHashes: { records: hashes(records), shapes: hashes(shapes) }, held: records.length, width: 1000, height, areas };
}

/** Joins a member's back-to-back terms in one seat; the source's gap between two of their terms is a recess, not an absence. */
export function buildCongress({ members, terms, capturedAt }) {
  const people = new Map(members.map(({ values: v }) => [v.bioguide, [v.first, v.middle, v.last, v.suffix].filter(Boolean).join(' ')]));
  const seatOf = t => t.type === 'sen' ? `senate-${t.class}` : t.district > 0 ? `house-${t.district}` : t.start < '1861-01-29' ? 'delegate' : 'house-open';
  const spans = [];
  for (const { values: t } of [...terms].sort((a, b) => a.values.start.localeCompare(b.values.start))) {
    if (t.state !== 'KS' || !people.has(t.bioguide)) throw Error(`Unexpected term ${t.bioguide}`);
    const seat = seatOf(t), last = spans.findLast(row => row.id === t.bioguide);
    const gap = last ? (Date.parse(t.start) - Date.parse(last.end)) / 86400000 : Infinity;
    if (last && last.seat === seat && last.party === t.party && gap < 330) { last.end = t.end; last.terms++; }
    else spans.push({ id: t.bioguide, name: people.get(t.bioguide), seat, party: t.party, start: t.start, end: t.end, terms: 1 });
  }
  return { format: 'kfm-kansas-in-congress-v1', capturedAt, sourceHashes: hashes([...members, ...terms]), members: people.size, terms: terms.length, spans };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [folder, capturedAt] = process.argv.slice(2);
  if (!folder || !/^\d{4}-\d{2}-\d{2}$/.test(capturedAt ?? '')) throw Error('Pass the folder of saved archive rows and the capture date.');
  const read = id => JSON.parse(readFileSync(`${folder}/observations-${id}.json`, 'utf8'));
  const { versions, boundaries } = await readHistoryInputs();
  const current = new Set(versions.filter(row => row.end_date === HISTORY_SOURCE.boundaries.through && row.fips).map(row => row.version_id));
  const kansas = boundaries.features.filter(feature => current.has(feature.properties.version_id)).map(feature => feature.geometry);
  const treaty = buildTreatyLands({ records: read('usfs-ceded-land-cessions'), shapes: read('usfs-ceded-lands'), kansas, capturedAt });
  const congress = buildCongress({ members: read('congress-legislators'), terms: read('congress-terms'), capturedAt });
  writeFileSync('app/labs/treaty-lands/treaty-lands.json', JSON.stringify(treaty) + '\n');
  writeFileSync('app/labs/kansas-in-congress/congress.json', JSON.stringify(congress) + '\n');
  console.log(`${treaty.areas.length} of ${treaty.held} areas reach Kansas; ${congress.spans.length} spans for ${congress.members} members, ${congress.terms} terms.`);
}
