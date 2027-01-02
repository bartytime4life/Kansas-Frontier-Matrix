import { STORIES, STORY_GROUPS, storyById } from '../living-welcome/stories/registry.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from './public-snapshots.mjs';
import { SOURCE_STUDIES, sourceStudyHref } from './source-studies.mjs';
import { POLLEN_CORE_ROUTE } from './pollen-core/pollen-model.mjs';
import weatherStudyPreviews from './weather-study-previews.json' with {type:'json'};
import soilPairPreviews from './soil-profile/paired-study-preview.json' with {type:'json'};
import harvestHistory from './harvest-history/harvest-history.json' with {type:'json'};
import { HARVEST_ROUTE, harvestSeries, harvestCoverage } from './harvest-history/harvest-model.mjs';

// Source identity and analytical lens are separate. Each family gets one card;
// the original IDs, dedicated labs and shared-view links all remain addressable.
const companions = Object.freeze({
  'deep-time-column': ['inland-sea'],
  'river-memory': ['river-flow', 'water-chemistry'],
  'tornado-tracks': ['tornado-season'],
  'shaking-ground': ['earthquake-catalog'],
  'air-and-health': ['daily-air-quality'],
  'county-drought': ['drought-replay-2012'],
  'shifting-lines': ['treaty-lands'],
  'iron-horse': ['built-kansas'],
  'census-mosaic': ['county-conditions'],
  'climate-stripes': ['heat-and-rain'],
  'black-gold': ['energy-shift'],
  'harvest': ['soil-profile'],
});
const childIds = new Set(Object.values(companions).flat());
// Keep the chart's full identity in the report and lab. Card captions need
// only the measured quantity and unit; station, window and capture are
// already present in the adjacent source detail.
const compactPreviewLabels=Object.freeze({
 'weather-runs':'Longest confirmed heat runs',
 'corn-gdd':'Monthly corn heat',
 'soil-station-pairs':'Monthly median difference',
});
const supportingPreview=tool=>Object.freeze({...tool,keywords:tool.search,previewLabel:compactPreviewLabels[tool.id]||tool.preview.label});
// Additional investigations belong to an existing collection, not a new
// registry card. Preserve the original source-desk addresses and counts.
export const RECORD_SUPPORTING_TOOLS=Object.freeze({
 'shifting-lines':Object.freeze([{id:'treaty-map',href:'/labs/treaty-lands',label:'Treaty map and timeline',detail:'47 areas · 55 dates, 1825–1881',keywords:'treaty treaties nations tribes native indigenous land cession reserve reservation royce shawnee osage kaw delaware potawatomi map timeline'},{id:'county-family-tree',href:'/county-family-tree',label:'County family tree',detail:'Which counties each county was created from',keywords:'county counties parent origin created split dissolved extinct ancestors genealogy tree'},{id:'paper-towns',href:'/labs/paper-towns',label:'Paper towns',detail:'224 planned or cancelled town sites · 1912 list',keywords:'paper towns ghost lost extinct vacated platted plat townsite promoters boom settlement'},{id:'post-offices',href:'/labs/post-offices',label:'Kansas post offices',detail:'4,239 offices · 1850–2000',keywords:'post office offices mail postal rural delivery towns opened closed map timeline county'}]),
 'black-gold':Object.freeze([{id:'oil-gas-map',href:'/labs/black-gold',label:'Oil and gas map by county',detail:'Yearly county totals, 1999–2025',keywords:'oil petroleum crude natural gas hugoton barrels county production map timeline'}]),
 'kansans':Object.freeze([{id:'congress-timeline',href:'/labs/kansas-in-congress',label:'Kansans in Congress timeline',detail:'150 members · every seat since the 1850s',keywords:'congress senate house representative senator delegate district party members timeline'},{id:'where-from-1875',href:'/labs/where-from-1875',label:'Where Kansans came from, 1875 and 1880',detail:'69 counties in 1875 · 104 in 1880',keywords:'migration immigration settlers origin birthplace came from born census 1875 1880 illinois ohio missouri iowa germany sweden mennonite county map'}]),
 'ice-age-prairie':Object.freeze([{id:'pollen-core',href:POLLEN_CORE_ROUTE,label:'Cheyenne Bottoms pollen core',detail:'100 measured levels · retained NOAA/NAPD counts',keywords:'pollen composition sediment depth chronology radiocarbon grass trees shrubs artemisia'}]),
 'climate-stripes':Object.freeze([
  Object.freeze({id:'weather-twin',href:'/labs/weather-twin',label:'Weather twin',detail:'The past year most like this one · monthly since 1895',keywords:'weather twin similar like analog analogue year match compare temperature rain precipitation snow drought climate region county'}),
  ...weatherStudyPreviews.map(supportingPreview),
 ]),
 'harvest':Object.freeze([
  Object.freeze({id:'harvest-since-1866',href:'/labs/harvest-since-1866',label:'Kansas crops since 1866',detail:'Wheat, corn, sorghum, soybeans · 1866–2025',keywords:'wheat corn sorghum milo soybeans harvest acres planted yield bushels history dust bowl drought 1866 timeline crops agriculture'}),
  Object.freeze({id:'harvest-history',href:HARVEST_ROUTE,label:'Kansas harvest ledger',detail:harvestCoverage(harvestHistory),keywords:'wheat corn sorghum soybeans harvest acreage production yield agriculture crops',scope:'Retained statewide annual crop estimates; the plate shows reported winter wheat production only.',preview:Object.freeze({kind:'bars',label:'Winter wheat production',unit:'bushels',values:harvestSeries(harvestHistory,'wheat','production').map(r=>({label:String(r.year),value:r.value}))})}),
  Object.freeze({id:'flint-hills-fires',href:'/labs/flint-hills-fires',label:'Flint Hills fires',detail:'Areas burned each spring · 1986–2025',keywords:'fire fires burn burned burning prescribed wildfire flint hills prairie tallgrass grassland grazing rangeland ranch chase county satellite map'}),
  ...soilPairPreviews.map(supportingPreview),
 ]),
});
const names = Object.freeze({
  'deep-time-column': 'Deep Time & Fossils', 'river-memory': 'Rivers, flow & chemistry',
  'tornado-tracks': 'Tornado record', 'shaking-ground': 'Earthquake record',
  'air-and-health': 'Air quality record', 'county-drought': 'Drought record',
  'shifting-lines': 'Boundaries & treaty history', 'iron-horse': 'Transportation & infrastructure',
  'census-mosaic': 'Counties & communities', 'climate-stripes': 'Climate & weather observations',
  'black-gold': 'Energy & resources', 'harvest': 'Agriculture & soils',
});
const labels = Object.freeze({
  'deep-time-column':'Fossil ages', 'inland-sea':'Inland Sea · Cretaceous',
  'river-memory':'River Memory · daily record', 'river-flow':'River Flow Lab · gauge comparison',
  'tornado-tracks':'Tornado Tracks · events', 'tornado-season':'Tornado Season Lab · seasonality',
  'shaking-ground':'Shaking Ground · catalogue', 'earthquake-catalog':'Earthquake Lab · thresholds',
  'air-and-health':'Annual AQI · coverage', 'daily-air-quality':'Daily Air Quality Lab',
  'county-drought':'County Drought Lab', 'drought-replay-2012':'2012 Drought Replay',
  'shifting-lines':'Shifting Lines · administrative chronology', 'treaty-lands':'Treaty Lands · source dates',
  'iron-horse':'Iron Horse · historical rail segments', 'built-kansas':'Built Kansas · bridge inventory',
  'census-mosaic':'County Pulse · population estimates', 'county-conditions':'County Conditions · ACS periods',
  'climate-stripes':'Climate Stripes · annual record', 'heat-and-rain':'Heat & Rain Lab · station observations',
  'black-gold':'Black Gold · archived reporting records', 'energy-shift':'Energy Shift · statewide annual series',
  'harvest':'Harvest · crop statistics', 'soil-profile':'Soil Profile Lab · station depths',
  'water-chemistry':'Water Chemistry · sampled nitrate',
});
const summaries = Object.freeze({
  'deep-time-column':'Read actual Kansas fossil age intervals across selected geological periods, or explore the Cretaceous and the retained collection records.',
  'ice-age-prairie':'Read archived paleoecological metadata and explore 100 measured Cheyenne Bottoms pollen levels with their reported dating controls.',
  'iron-horse':'Examine historical central-Kansas railroad segments and separately inspect the present bridge inventory.',
  'shifting-lines':'Read county administrative changes and the separately sourced historical treaty and cession statements; neither establishes title or sovereignty.',
  'treaty-lands':'Read historic cession dates, the nations named in the compilation and treaty references.',
  'kansans':'Explore recorded Kansas Congressional service and public officeholders.',
  'river-memory':'Explore daily discharge, matched gauge comparisons, and sampled nitrate records. Each retains its own site, period and unit.',
  'tornado-tracks':'Explore reported tracks and impacts; compare months and tornado days in the seasonal lab.',
  'shaking-ground':'Examine recorded earthquakes around Kansas and compare periods at different magnitude thresholds.',
  'county-drought':'Compare weekly county-area drought assessments or revisit the 2012 Finney County case study.',
  'air-and-health':'Compare annual county monitoring coverage and inspect daily reported AQI in a related lab.',
  'black-gold':'Explore archived product and reporting records alongside independently dated EIA annual energy series; do not sum the accounting views.',
  'harvest':`Compare statewide wheat, corn, sorghum and soybean harvests across ${harvestHistory.records.length} retained annual USDA estimates, explore the crop archive, and inspect measured soil profiles.`,
  'census-mosaic':'Read county population estimates and separate ACS income, poverty, education and housing periods with their uncertainty.',
  'climate-stripes':'Explore annual statewide and climate-division observations, then inspect daily temperature, frost and rainfall at three stations.',
  'species':'Explore annual GBIF plant, animal, bird, mammal and insect occurrence-record counts, with separate source receipts and no precise locations.',
});
export const RECORD_GROUPS = Object.freeze(STORY_GROUPS.filter(group=>group!=='Data to come'));
export const storySnapshot = id => Object.hasOwn(PUBLIC_LAB_SNAPSHOTS,id) ? PUBLIC_LAB_SNAPSHOTS[id] : null;
export function recordMode(story) {
  if (!story) return 'unavailable';
  if (storySnapshot(story.id)) return 'snapshot';
  if (Object.hasOwn(SOURCE_STUDIES,story.id)) return SOURCE_STUDIES[story.id].collection ? 'archive' : 'provider';
  if (story.href) return 'guided';
  return 'unavailable';
}
export function recordRoute(storyOrId) {
  const story=typeof storyOrId==='string'?storyById(storyOrId):storyOrId;
  if (!story) return '/labs';
  if (Object.hasOwn(SOURCE_STUDIES,story.id)) return sourceStudyHref(story.id);
  if (story.href) return story.href;
  return `/labs?story=${encodeURIComponent(story.id)}`;
}
export const recordLensLabel = story => labels[story.id] || story.title;
export function recordStatus(story, preview) {
  switch (recordMode(story)) {
    case 'snapshot': return {label:'Bundled snapshot', tone:'snapshot', detail:preview?.coverage || 'Verified on open'};
    case 'archive': return {label:'Archive study', tone:'archive', detail:preview?.coverage || 'Availability checked on open'};
    case 'provider': return {label:'Provider study', tone:'provider', detail:preview?.coverage || 'Availability checked on open'};
    case 'guided': return preview ? {label:preview.contextOnly?'Guided · context plate':'Guided · source data',tone:preview.contextOnly?'provider':'snapshot',detail:preview.coverage} : {label:'Guided · source check',tone:'provider',detail:'Availability checked in lab'};
    default:return {label:'Source currently unavailable',tone:'held',detail:'No published read configured'};
  }
}
export const RECORD_FAMILIES = Object.freeze(STORIES.filter(story=>!childIds.has(story.id)).map(story=>Object.freeze({
  id:story.id, story, members:Object.freeze([story,...(companions[story.id]||[]).map(storyById)]), title:names[story.id]||story.title,
  group:story.group==='Data to come'?'Living record':story.group, summary:summaries[story.id]||story.summary,tools:RECORD_SUPPORTING_TOOLS[story.id]||Object.freeze([]),
})));
export const familyForStory = id => RECORD_FAMILIES.find(family=>family.members.some(story=>story.id===id)) || null;
export function matchesRecordFamily(family,{query='',group='All',availability='all'}={}) {
  const terms=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const haystack=[family.title,family.summary,family.group,...family.members.flatMap(s=>[s.id,s.title,s.kicker,s.summary,s.keywords,...s.sources]),...(family.tools||[]).flatMap(t=>[t.label,t.detail,t.keywords])].filter(Boolean).join(' ').toLocaleLowerCase();
  return (group==='All'||family.group===group)&&terms.every(term=>haystack.includes(term))&&(availability==='all'||family.members.some(s=>recordMode(s)===availability));
}
export const RECORD_COUNTS = Object.freeze({families:RECORD_FAMILIES.length,instruments:STORIES.length,snapshots:STORIES.filter(s=>recordMode(s)==='snapshot').length,archive:STORIES.filter(s=>recordMode(s)==='archive').length,provider:STORIES.filter(s=>recordMode(s)==='provider').length,guided:STORIES.filter(s=>recordMode(s)==='guided').length});

