import { COMPARISON_PLACES } from './compare/comparison-places.mjs';
import { SCIENCE_TOOLS, SCIENCE_YEARS, scienceToolPath, safeScienceContext, scienceContextHandoff } from './science-handoff.mjs';

const period = ({ from, to }) => `${from.slice(0, 4)}–${to.slice(0, 4)}`;
const count = new Intl.NumberFormat('en-US');

/** Build the directory from the same manifests the labs actually use. */
export function nativeScienceDirectory({ climate, drought, soil, air, sunlight }) {
  const places = (records, kind) => records.map(({id,name}) => ({id,name,kind}));
  const locations = {
    weather: places(climate.stations, 'Weather station'), drought: places(drought.counties, 'Assessed county'),
    soil: places(soil.stations, 'Soil station'), air: places(air.counties, 'Reporting county'),
    sunlight: places(sunlight.points, 'Modeled query point'),
    comparison: places(COMPARISON_PLACES.filter(area => climate.stations.some(item=>item.id===area.climateId)
      && drought.counties.some(item=>item.id===area.countyId) && air.counties.some(item=>item.id===area.countyId)
      && sunlight.points.some(item=>item.id===area.sunlightId)), 'Registered area association'),
  };
  const metadata = {
    weather: { topic: 'Weather & climate', question: 'When did it get hot, freeze, or get wet?',
      coverage: `${climate.stations.length} stations · daily · ${period(climate.period)}`,
      source: 'NOAA GHCN-Daily', keywords: 'weather temperature frost rain snowfall heat precipitation station corn growing degree days gdd crop season' },
    drought: { topic: 'Water & land', question: 'How much of my county was in drought?',
      coverage: `${drought.counties.length} counties · ${count.format(drought.snapshot.weeks)} weekly assessments · ${period(drought.period)}`,
      source: 'U.S. Drought Monitor', keywords: 'water soil agriculture dry severe coverage county' },
    soil: { topic: 'Water & land', question: 'What changed below the surface?',
      coverage: `${soil.stations.length} stations · ${soil.depthsCm.length} depths · ${period(soil.period)}`,
      source: 'NOAA USCRN', keywords: 'soil irrigation moisture water sensors subsurface temperature agriculture' },
    air: { topic: 'Air & sunlight', question: 'When did reported air quality change?',
      coverage: `${air.counties.length} reporting counties · daily AQI · ${period(air.period)}`,
      source: 'EPA AirData', keywords: 'air aqi pollution smoke ozone monitor county' },
    sunlight: { topic: 'Air & sunlight', question: 'How did modeled sunlight change?',
      coverage: `${sunlight.points.length} query points · daily estimates · ${period(sunlight.period)}`,
      source: 'NASA POWER', keywords: 'sunlight solar energy radiation sky clear cloud weather' },
    comparison: { topic: 'Reports & workspaces', question: 'What differed between two years?',
      coverage: `${locations.comparison.length} registered area associations · monthly and annual · ${period(climate.period)}`,
      source: 'NOAA, USDM, EPA and NASA POWER', keywords: 'weather drought air sunlight precipitation report csv json print compare' },
  };
  return SCIENCE_TOOLS.map(tool => ({ ...tool, ...metadata[tool.id], places: locations[tool.id], href: tool.path, native: true,
    kind: tool.id === 'comparison' ? 'Report' : 'Lab' }));
}

const words = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en-US').match(/[\p{L}\p{N}]+/gu) ?? [];

const matches = (term, list) => list.some(word => word.startsWith(term));
const genericPlaceWords = new Set(['county','area','station','point','query']);

/** Search only catalog metadata and named supports, never observation rows. */
export function searchScienceDirectory(entries, query, topic) {
  const terms = words(query), results = [];
  for (const entry of entries) {
    if (topic && entry.topic !== topic) continue;
    const base = words([entry.label,entry.question,entry.topic,entry.source,entry.coverage,entry.keywords].join(' '));
    const places = (entry.places ?? []).map(place => ({place, terms:words(place.name+' '+place.id)}));
    const searchable = [...base,...places.flatMap(place=>place.terms)];
    if (!terms.every(term=>matches(term,searchable))) continue;
    const matchedPlaces = places.filter(place => terms.some(term=>!genericPlaceWords.has(term)&&matches(term,place.terms))
      && terms.every(term=>matches(term,base)||matches(term,place.terms))).map(item=>item.place);
    results.push({entry,matchedPlaces});
  }
  return results;
}

export function filterScienceDirectory(entries, query, topic) {
  return searchScienceDirectory(entries,query,topic).map(result=>result.entry);
}

const placeSelectors = {weather:'station',drought:'county',soil:'station',air:'county',sunlight:'primary',comparison:'place'};

/** Public directory UI state; only one exact listed-place selector, no free text. */
export function readDirectoryPlace(raw) {
  if (typeof raw !== 'string') return null;
  const match = /^([a-z]+):([a-zA-Z0-9-]{1,30})$/.exec(raw);
  const tool = match && SCIENCE_TOOLS.find(item=>item.id===match[1]);
  if (!tool || !safeScienceContext(tool.path+'?'+placeSelectors[tool.id]+'='+match[2])) return null;
  return { toolId: tool.id, id: match[2] };
}

/** An explicit listed-place action; no coordinates or nearest-site inference. */
export function directoryPlacePath(entry, placeId, selectedYear, context = '') {
  const tool = SCIENCE_TOOLS.find(item=>item.id===entry?.id);
  if (!tool || entry.native !== true || !entry.places?.some(place=>place.id===placeId)) throw new Error('Choose a listed science place.');
  const base = safeScienceContext(directoryEntryPath(entry,selectedYear,context));
  if (!base || new URL(base,'https://kansasfrontiermatrix.com').pathname !== tool.path) throw new Error('Unsupported science destination.');
  const params = new URL(base,'https://kansasfrontiermatrix.com').searchParams;
  params.set(placeSelectors[tool.id],placeId);
  // A new primary county may have been the old comparison county. Let the
  // existing native reader choose its distinct default, not an invalid pair.
  if (tool.id === 'drought' && params.get('compare') === placeId) params.delete('compare');
  const path = safeScienceContext(tool.path+'?'+params);
  if (!path) throw new Error('This listed place cannot be opened with these controls.');
  return path;
}

export function directoryEntryPath(entry, selectedYear, context = '') {
  if (entry.native && safeScienceContext(context)) return scienceContextHandoff(context, entry.id, selectedYear ?? undefined).href;
  return entry.native && selectedYear !== null ? scienceToolPath(entry.id, selectedYear) : entry.href;
}

/** Only directory controls are restored. Unknown values never become tool selections. */
export function readDirectorySelection(search, topics) {
  const params = new URLSearchParams(search);
  const contexts = params.getAll('context'), context = contexts.length === 1 ? safeScienceContext(contexts[0]) : null;
  const places = params.getAll('place'), place = places.length === 1 && readDirectoryPlace(places[0]) ? places[0] : null;
  return {
    query: (params.get('q') ?? '').slice(0, 120),
    topic: topics.includes(params.get('topic')) ? params.get('topic') : '',
    year: SCIENCE_YEARS.some(year => String(year) === params.get('year')) ? params.get('year') : '',
    ...(context ? { context } : {}),
    ...(place ? { place } : {}),
  };
}

export function directoryLocation(search, hash, { query, topic, year, context, place }) {
  const params = new URLSearchParams(search);
  for (const [key, value] of [['q', query.trim()], ['topic', topic], ['year', year]]) {
    if (value) params.set(key, value); else params.delete(key);
  }
  const safe = safeScienceContext(context);
  if (safe) params.set('context', safe); else params.delete('context');
  if (readDirectoryPlace(place)) params.set('place',place); else params.delete('place');
  // The list is one part of the Labs page, so its address always names it.
  params.delete('show');
  return '/science?' + new URLSearchParams([['show', 'all'], ...params]) + hash;
}
