// Builds app/kansas-county-storms.generated.json, the table behind the Storm history section of the county pages,
// and the public download copies in public/data/kansas-county-storms/v1/.
// Input: data/kansas-county-storms-v1/, a copy of Kansas Frontier Matrix's county storm history release (monorepo
// data/processed/hazards/kansas-county-storms/v1, built by pipelines/domains/hazards/kansas_county_storms.py).
// Its checksums are checked first. No network. Run after the dataset changes: node scripts/prepare-kansas-county-storms.mjs
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCsv } from './prepare-county-history.mjs';

export const STORMS_DIR = 'data/kansas-county-storms-v1';
export const STORMS_FILES = ['county_storm_summary.csv', 'county_storm_by_decade.csv', 'county_notable_events.csv', 'fema_declarations.csv', 'validation_report.json'];
export const STORMS_SOURCE = {
  release: 'release:hazards:kansas-county-storms:v1',
  dataset: 'Kansas county storm history v1',
  monorepoPath: 'data/processed/hazards/kansas-county-storms/v1',
  monorepoCommit: '432155121ca9153f10ff283b83f0889ec2e152db',
  storms: { title: 'Storm Events Database', publisher: 'NOAA National Centers for Environmental Information', url: 'https://www.ncei.noaa.gov/stormevents/' },
  declarations: { title: 'OpenFEMA Disaster Declarations Summaries', publisher: 'Federal Emergency Management Agency', url: 'https://www.fema.gov/openfema-data-page/disaster-declarations-summaries-v2' },
};
// Event groups shown as their own columns; the rest are added into "Other".
export const STORM_COLUMNS = ['tornado', 'hail', 'thunderstorm_wind', 'flood', 'winter'];
export const DOWNLOAD_DIR = 'public/data/kansas-county-storms/v1';
export const DOWNLOAD_URL = '/data/kansas-county-storms/v1';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const int = value => value === '' ? null : Number(value);

export async function readStormInputs(dir = STORMS_DIR) {
  const sumsText = await readFile(resolve(dir, 'sha256sums.txt'), 'utf8');
  const raw = { 'sha256sums.txt': sumsText };
  for (const [digest, name] of sumsText.trim().split('\n').map(line => line.split(/\s+/))) {
    const bytes = await readFile(resolve(dir, name));
    if (sha256(bytes) !== digest) throw new Error(`KANSAS_STORMS_CHECKSUM_MISMATCH ${name}`);
    raw[name] = bytes.toString('utf8');
  }
  for (const name of STORMS_FILES) if (!(name in raw)) throw new Error(`KANSAS_STORMS_INPUT_MISSING ${name}`);
  return {
    summary: parseCsv(raw['county_storm_summary.csv']), decades: parseCsv(raw['county_storm_by_decade.csv']),
    notable: parseCsv(raw['county_notable_events.csv']), fema: parseCsv(raw['fema_declarations.csv']),
    report: JSON.parse(raw['validation_report.json']), raw,
  };
}

/** The released files, unchanged, with the release's own checksum list. */
export function buildStormDownloads({ raw }) {
  return new Map([...STORMS_FILES, 'sha256sums.txt'].map(name => [name, raw[name]]));
}

export function buildKansasCountyStorms(inputs) {
  const { summary, decades, notable, fema, report } = inputs;
  const counties = {};
  for (const row of summary) {
    const groups = Object.fromEntries(Object.keys(row).filter(key => key.endsWith('_events')).map(key => [key.slice(0, -7), Number(row[key])]));
    counties[row.fips] = {
      events: Number(row.events), groups,
      deaths: Number(row.deaths_direct) + Number(row.deaths_indirect),
      injuries: Number(row.injuries_direct) + Number(row.injuries_indirect),
      damageProperty: Number(row.damage_property_usd), damageCrops: Number(row.damage_crops_usd),
      strongestTornado: row.strongest_tornado ? { rating: row.strongest_tornado, date: row.strongest_tornado_date, eventId: Number(row.strongest_tornado_event_id) } : null,
      deadliestYear: int(row.deadliest_year),
      decades: [], notable: [], declarations: [],
    };
  }
  for (const row of decades) {
    const county = counties[row.fips];
    const decade = Number(row.decade);
    let entry = county.decades.at(-1);
    if (!entry || entry.decade !== decade) county.decades.push(entry = { decade, counts: Object.fromEntries([...STORM_COLUMNS, 'other'].map(key => [key, 0])), deaths: 0 });
    entry.counts[STORM_COLUMNS.includes(row.group) ? row.group : 'other'] += Number(row.events);
    entry.deaths += Number(row.deaths);
  }
  for (const row of notable) {
    counties[row.fips].notable.push({
      eventId: Number(row.event_id), date: row.date, type: row.event_type, magnitude: row.magnitude,
      deaths: Number(row.deaths), injuries: Number(row.injuries), damageProperty: int(row.damage_property_usd), damageCrops: int(row.damage_crops_usd),
    });
  }
  for (const row of fema) {
    if (!row.fips) continue;
    const list = counties[row.fips].declarations;
    if (list.some(item => item.id === row.declaration)) continue;
    list.push({ id: row.declaration, number: Number(row.disaster_number), type: row.declaration_type, date: row.declaration_date, incident: row.incident_type, title: row.title });
  }
  for (const county of Object.values(counties)) county.declarations.reverse();
  if (Object.keys(counties).length !== 105) throw new Error(`KANSAS_STORMS_COUNTY_COUNT ${Object.keys(counties).length}`);
  const downloads = buildStormDownloads(inputs);
  const fileInfo = name => ({ name, href: `${DOWNLOAD_URL}/${name}`, sha256: sha256(downloads.get(name)), bytes: Buffer.byteLength(downloads.get(name)) });
  return {
    source: { ...STORMS_SOURCE, years: report.storm_events_years, coverage: report.storm_events_coverage, checksums: Object.fromEntries(STORMS_FILES.map(name => [name, `sha256:${sha256(inputs.raw[name])}`])) },
    downloads: { checksums: `${DOWNLOAD_URL}/sha256sums.txt`, dataset: STORMS_FILES.slice(0, 4).map(fileInfo) },
    totals: { events: report.storm_events_attributed, declarations: report.fema_declarations },
    counties: Object.fromEntries(Object.entries(counties).sort(([a], [b]) => a.localeCompare(b))),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const inputs = await readStormInputs();
  const table = buildKansasCountyStorms(inputs);
  await writeFile('app/kansas-county-storms.generated.json', `${JSON.stringify(table)}\n`);
  await rm(DOWNLOAD_DIR, { recursive: true, force: true }); await mkdir(DOWNLOAD_DIR, { recursive: true });
  const downloads = buildStormDownloads(inputs);
  for (const [name, text] of downloads) await writeFile(resolve(DOWNLOAD_DIR, name), text);
  console.log(`wrote ${downloads.size} download files to ${DOWNLOAD_DIR}`);
  console.log(`wrote app/kansas-county-storms.generated.json: ${table.totals.events} events, ${table.totals.declarations} declarations`);
}
