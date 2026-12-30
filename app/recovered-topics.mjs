// How a recovered collection relates to the Explorer's topics, and how it is named and reached.
// Plain ESM so the welcome page and its tests can use it beside the TypeScript catalog module.

/** What each source family is, in plain words. The longest matching start wins; the rest of the name follows a colon. */
const FAMILIES=Object.entries({
  'ahcb':'Old county lines','aqs daily aqi county':'Air quality index by county','aqs':'Air quality','asos':'Airport weather','atack':'Old railroads','blevins':'Post offices',
  'blm plss':'Survey grid','cdc places':'Health by','census acs':'Census survey','census decennial':'Census count',
  'climdiv':'Climate since 1895','congress':'Kansans in Congress','eia seds':'Energy use','environmental':'Environmental maps',
  'faa':'Tall structures','fdic':'Banks','fema disaster':'Disasters','fema hma':'Disaster prevention grants','fema nfip':'Flood insurance',
  'fema pa':'Disaster repair','fra':'Rail crossings','frs':'Sites on EPA’s list','ghcnd daily':'Daily weather','ghcnd':'Weather stations','ghcndex':'Weather extremes',
  'gnis':'Place names','idigbio':'Fossils in museums','iem vtec':'Weather warnings','imls museums':'Museums','imls pls':'Public libraries',
  'ipeds':'Colleges','irs eo bmf':'Nonprofit groups','kgs lease':'Oil and gas leases','kgs leases':'Oil and gas leases','kgs tops':'Rock layers in wells','kgs wells':'Oil and gas wells',
  'kgs wwc5':'Water wells','loc':'Library of Congress','macrostrat':'Rock layers','mrds':'Mineral sites','msha':'Mines','narn':'Rail lines',
  'nasr':'Airports','nass quickstats':'Farm statistics','nces ccd':'Public schools','nces edge':'Schools','nces pss':'Private schools',
  'neotoma':'Pollen and bones from the past','nid':'Dams','nps':'National parks','nrhp':'Historic places','nwm':'River model channels',
  'p3k14c':'Radiocarbon dates','pbdb':'Fossils','prepared':'Prepared','prism':'Climate maps','spc':'Tornadoes since 1950','storm event':'Storm reports',
  'usdm':'Drought','usfs ceded':'Treaty lands','usgs htmc':'Old survey maps','usgs samples':'Water samples','usgs field':'River field measurements','usgs peaks':'River peaks',
  'usgs daily':'River flow','usgs earthquakes':'Earthquakes','usgs series':'River gauge records','usgs sites':'River gauges','usmin':'Mine symbols on old maps',
  'wikidata':'Wikidata','wind':'Wind','wqp':'Water quality','nbi':'Bridges','newspaper':'Newspapers','osm':'OpenStreetMap',
}).sort((a,b)=>b[0].length-a[0].length);
/** Words in a source's own table names that a visitor could not guess. */
const WORDS={fivemin:'every five minutes',aqi:'index',plss:'',pois:'points of interest','pois a':'points of interest, areas',pofw:'places of worship',a:'(areas)',
  chron:'dating',refs:'references',rt:'routes',naics:'industry codes',sic:'older industry codes',gis:'map points',seds:'',hma:'',nfip:'',pa:'',subapplications:'requests',taxa:'species',recordsets:'collections',indices:'yearly figures',geographies:'places',adminareas:'official places',normals:'usual values',bmf:'',eo:''};
/** "ahcb changes" -> "Old county lines: changes". The source's own code stays in the collection's ID, which search also reads. */
export const recoveredTitle=title=>{
  const [start,name]=FAMILIES.find(([key])=>title===key||title.startsWith(key+' '))??['',''];
  const rest=title.slice(start.length).trim().split(' ').map(word=>Object.hasOwn(WORDS,word)?WORDS[word]:word).filter(Boolean).join(' ');
  if(!name)return rest[0].toUpperCase()+rest.slice(1);
  return !rest||name.toLowerCase().includes(rest)?name:`${name}${/(?:by|Prepared)$/.test(name)?' ':': '}${rest}`;
};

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
