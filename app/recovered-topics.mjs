// How a recovered collection relates to the Explorer's topics, and how it is named and reached.
// Plain ESM so the welcome page and its tests can use it beside the TypeScript catalog module.

const ACRONYM=/^(?:aqs|asr|blm|cdc|eia|faa|fdic|fema|fra|frs|ghcnd|ghcndex|gnis|imls|ipeds|irs|kgs|loc|mrds|msha|narn|nasr|nass|nbi|nces|nid|nps|nrhp|nwm|osm|pbdb|prism|spc|usdm|usfs|usgs|usmin|wqp)$/;
/** "ahcb changes" -> "AHCB Changes": source acronyms upper-cased, other words capitalised. */
export const recoveredTitle=title=>title.split(' ').map(word=>ACRONYM.test(word)?word.toUpperCase():word[0].toUpperCase()+word.slice(1)).join(' ');

/** The Explorer topics a collection belongs under, from its source family.
 * Match the family after the database prefix, never a substring in a table
 * name: the ending of "occurrences" or "references" is not the NCES family. */
export function recoveredTopics(id){
  const source=id.replace(/^(?:observations|bulk)-/,'');
  if(/^usgs-earthquakes(?:-|$)/.test(source))return ['geology','disaster','science'];
  if(/^nid-dams(?:-|$)/.test(source))return ['water','engineering','disaster'];
  if(/^(?:usfs-ceded|blm-plss)(?:-|$)/.test(source))return ['land','history','people','government'];
  if(/^nps(?:-|$)/.test(source))return ['ecology','history','places','land'];
  if(/^(?:newspaper|loc|ahcb|blevins|atack|gnis|nrhp|usgs-htmc|htmc|wikidata)(?:-|$)/.test(source))return ['history','places','evidence'];
  if(/^congress(?:-|$)/.test(source))return ['government','people','history'];
  if(/^(?:prepared|environmental-(?:capture-)?features)(?:-|$)/.test(source))return ['science','ecology','evidence'];
  if(/^osm(?:-|$)/.test(source))return ['places','land','transport','evidence'];
  if(/^(?:aqs|climdiv|ghcnd|ghcndex|storm|wind|prism|spc|usdm|iem-vtec|vtec|asos|fema)(?:-|$)/.test(source))return ['weather','science','disaster'];
  if(/^(?:kgs|macrostrat|mrds|msha|usmin)(?:-|$)/.test(source))return ['geology','science','engineering'];
  if(/^(?:wqp|usgs-(?:sites|daily|series|samples|field|peaks)|nwm)(?:-|$)/.test(source))return ['water','science'];
  if(/^(?:faa|nasr)(?:-|$)/.test(source))return ['aviation','transport','engineering'];
  if(/^(?:nbi|narn|fra|nid|asr)(?:-|$)/.test(source))return ['transport','engineering'];
  if(/^(?:census|cdc|eia|fdic|imls|ipeds|irs|nces)(?:-|$)/.test(source))return ['people','government','places'];
  if(/^(?:idigbio|neotoma|pbdb|p3k14c|p3k)(?:-|$)/.test(source))return ['ecology','geology','science','history'];
  if(/^frs(?:-|$)/.test(source))return ['ecology','engineering','places'];
  if(/^nass(?:-|$)/.test(source))return ['agriculture','land'];
  return ['history','places','evidence'];
}
export const recoveredMapId=id=>`archive-records-${id}`;
/** The map URL that opens the given collections' archive layers; collections without geometry are left out. */
export const recoveredMapUrl=(ids,hasGeometry)=>`/?archive=${encodeURIComponent(ids.filter(hasGeometry).map(recoveredMapId).join(','))}&layerView=selected&panel=layers`;
export const recoveredLibraryUrl=id=>`/data-library?collection=${encodeURIComponent(id)}`;
