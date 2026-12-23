// Small, deterministic, source-derived card plates. Never synthesize a signal
// for a missing source. Changes to a snapshot regenerate its plate and binding.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PUBLIC_LAB_SNAPSHOTS} from '../app/labs/public-snapshots.mjs';
import {validStoryBundle} from '../app/living-welcome/stories/story-bundle.mjs';
import {getStudyOverview,overviewChart} from '../app/labs/source-overviews.mjs';
import {GROUND_BASELINE} from '../server/terrain-baseline.mjs';
import {analyseClimate} from '../app/labs/heat-and-rain/climate-model.mjs';
import {soilReading} from '../app/labs/soil-profile/soil-model.mjs';
import {waterComparison} from '../app/labs/water-chemistry/water-model.mjs';
import {STORIES,storyById} from '../app/living-welcome/stories/registry.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const rounded=v=>Math.round(v*100)/100;
const previews={};
const years=(start,end)=>Array.from({length:end-start+1},(_,i)=>start+i);
function points(rows,labels,key,labeler=x=>String(x)){
  const by=new Map();for(const row of rows){const k=key(row);if(k!=null)by.set(k,(by.get(k)||0)+1);}
  return labels.map(label=>({label:labeler(label),value:by.get(label)||0}));
}
const mean=values=>{const v=values.filter(finite);return v.length?rounded(v.reduce((a,b)=>a+b,0)/v.length):null;};
function annual(rows,yearList,field,where=()=>true){return yearList.map(year=>({label:String(year),value:mean(rows.filter(r=>where(r)&&String(r.date).startsWith(String(year))).map(r=>r[field]))}));}
function coverage(from,to){return `${from}–${to}`;}
function boundFile(path,expected){const bytes=readFileSync(path),sha=digest(bytes);if(expected&&sha!==expected)throw new Error(`Snapshot fingerprint mismatch: ${path}`);return {data:JSON.parse(bytes),sha};}
function set(id,meta,chart){
  const story=storyById(id);if(!story)throw new Error(id);
  if(!chart.values?.length&&!chart.image)throw new Error(`No observed marks: ${id}`);
  if(chart.values?.some(point=>typeof point.label!=='string'||(!(point.value===null||finite(point.value))||chart.kind==='range'&&(!finite(point.value)||!finite(point.high)||point.high<point.value))))throw new Error(`Invalid plotted point: ${id}`);
  previews[id]={story:id,provider:meta.provider,sourceUrl:meta.sourceUrl,coverage:meta.coverage,retrievedAt:meta.retrievedAt??null,sourceHashes:meta.hashes,projectionSha256:meta.projectionSha256??null,scope:chart.scope,note:chart.note||story.limit,...(chart.contextOnly?{contextOnly:true}:{}),...(chart.method?{method:chart.method}:{}),kind:chart.kind||'bars',label:chart.label,unit:chart.unit||'',values:chart.values||[],...(chart.image?{image:chart.image}:{}),...(chart.image2?{image2:chart.image2}:{})};
}
const base={};
for(const [id,m] of Object.entries(PUBLIC_LAB_SNAPSHOTS)){
  const b=boundFile('public'+m.path,m.sha256);if(!validStoryBundle(b.data,id))throw new Error(`Invalid story ${id}`);
  base[id]={data:b.data.data,meta:{provider:b.data.sources[0].name,sourceUrl:b.data.sources[0].url,coverage:coverage(b.data.observed.from,b.data.observed.to),retrievedAt:m.retrievedAt,hashes:[b.sha]}};
}
{
 const {data:d,meta}=base['climate-stripes'],scale=d.elements.tmpc.scale;
 const lastComplete=d.years.filter((y,i)=>d.values.tmpc['20'].slice(i*12,i*12+12).length===12&&d.values.tmpc['20'].slice(i*12,i*12+12).every(finite)).at(-1),last=d.years.filter(y=>y<=lastComplete).slice(-22);
 const values=last.map(y=>{const row=d.values.tmpc['20'].slice(d.years.indexOf(y)*12,d.years.indexOf(y)*12+12);return {label:String(y),value:row.length===12&&row.every(finite)?rounded(row.reduce((a,b)=>a+b,0)/12/scale):null};});
 set('climate-stripes',meta,{kind:'stripes',label:'Annual temperature',unit:d.elements.tmpc.unit,values,scope:`Kansas statewide · ${last.length} annual positions ending ${lastComplete}; 12 reported months required.`,note:'Color encodes annual mean temperature within this displayed span, not a climate-normal anomaly. Missing years would remain uncolored. '+storyById('climate-stripes').limit});
}
{
 const {data:d,meta}=base['census-mosaic'];const rows=d.records.filter(r=>r.year===2025&&finite(r.population)).sort((a,b)=>b.population-a.population).slice(0,5);
 set('census-mosaic',meta,{label:'Largest 2025 county estimates',unit:'people',values:rows.map(r=>({label:r.name,value:r.population})),scope:'Five largest reported county population estimates in the 2025 vintage.'});
 const c=base['county-conditions'];set('county-conditions',c.meta,{label:'Median age · Sedgwick County',unit:'years',values:c.data.records.filter(r=>r.fips==='20173').sort((a,b)=>a.year-b.year).map(r=>({label:r.period,value:finite(r.medianAge)?r.medianAge:null})),scope:'Three separate five-year ACS period median-age estimates. The lab retains the source margins of error; small changes are not necessarily significant.'});
}
{
 const b=base['river-memory'],site='06887000',rows=b.data.records.filter(r=>r.siteCode===site&&finite(r.discharge)).sort((a,b)=>a.date.localeCompare(b.date));const tail=rows.slice(-16);
 set('river-memory',b.meta,{kind:'bars',label:'Recent reported daily means',unit:'ft³/s',values:tail.map(r=>({label:r.date,value:r.discharge})),scope:'Big Blue River near Manhattan · last 16 reported values in the retained snapshot; not a current forecast.'});
 set('river-flow',b.meta,{label:'Reported days by gauge',unit:'records',values:[...new Set(b.data.records.map(r=>r.siteCode))].map(id=>({label:id,value:b.data.records.filter(r=>r.siteCode===id&&finite(r.discharge)).length})),scope:'Counts of quantified daily means in each retained gauge series, not matched comparison days.'});
}
{
 const b=base['tornado-tracks'];set('tornado-tracks',b.meta,{label:'Reported tracks by decade',unit:'records',values:points(b.data.records,Array.from({length:8},(_,i)=>1950+i*10),r=>Math.floor(r.year/10)*10,x=>`${x}s`),scope:'Records starting in Kansas; the 2020s bin ends at the snapshot date and is not a full decade.'});
 set('tornado-season',b.meta,{label:'Reported tracks by month',unit:'records',values:points(b.data.records,years(1,12),r=>/^\d{4}-\d{2}/.test(r.date)?Number(r.date.slice(5,7)):null,m=>String(m).padStart(2,'0')),scope:'Calendar-month counts across all retained reported tracks; not rates or forecasts.'});
 const q=base['shaking-ground'];set('shaking-ground',q.meta,{label:'Catalogued events by year',unit:'records',values:points(q.data.records,years(2010,2026),r=>r.year),scope:'Earthquakes in the retained regional query; 2026 is partial, and detection changes over time.'});
 set('earthquake-catalog',q.meta,{label:'Recorded magnitude thresholds',unit:'records at or above',values:[1,2,3,4,5].map(v=>({label:`M ≥ ${v}`,value:q.data.records.filter(r=>finite(r.magnitude)&&r.magnitude>=v).length})),scope:'All retained regional catalog records at each inclusive threshold. Threshold cohorts overlap.'});
}
{
 const b=base['air-and-health'];const county=b.data.records.filter(r=>r.fips==='20173'&&r.year>=2010).sort((a,b)=>a.year-b.year);
 set('air-and-health',b.meta,{label:'90th percentile daily AQI',unit:'AQI',values:county.map(r=>({label:String(r.year),value:finite(r.aqi90th)?r.aqi90th:null})),scope:'Sedgwick County · source annual 90th percentile of monitored daily AQI; monitoring coverage and pollutants vary by year.'});
 const e=base['energy-shift'];const target=e.data.records.filter(r=>r.seriesId==='SEDS.BMTCB.KS.A'&&r.year>=2000).sort((a,b)=>a.year-b.year);
 set('energy-shift',e.meta,{kind:'line',label:'Biomass consumption',unit:'billion Btu',values:target.map(r=>({label:String(r.year),value:finite(r.value)?r.value:null})),scope:'One EIA Kansas SEDS consumption series, 2000 onward; not summed with other series.'});
 const bld=base['built-kansas'];set('built-kansas',bld.meta,{label:'Inventory rows by built decade',unit:'records',values:points(bld.data.records,Array.from({length:15},(_,i)=>1880+i*10),r=>finite(r.year)?Math.floor(r.year/10)*10:null,v=>`${v}s`),scope:'Present inventory rows with a source built year, 1880 onward; earlier or undated rows excluded from this plate. Not a count of unique structures.'});
}
function science(id,path,key,choose,chart){
 const manifest=read(path),entry=choose(manifest[key]);const b=boundFile('public'+entry.url,entry.sha256);
 const meta={provider:manifest.provider,sourceUrl:manifest.documentation,coverage:coverage(manifest.period.from.slice(0,4),manifest.period.to.slice(0,4)),retrievedAt:entry.source?.capturedAt??manifest.generatedAt,hashes:[b.sha]};
 set(id,meta,chart(b.data,manifest));
}
science('heat-and-rain','app/labs/heat-and-rain/snapshot-manifest.json','stations',v=>v.find(s=>s.id==='USW00003928'),d=>({label:'Reported days ≥ 32.2°C',unit:'days',values:years(2020,2025).map(year=>{const a=analyseClimate(d,{year,heatC:32.2});return {label:String(year),value:a.valid.tmax?a.hotDays:null};}),scope:'Wichita GHCN-Daily station · days with usable daily maximum ≥32.2°C in each year. Missing, flagged and inconsistent readings are excluded.'}));
science('county-drought','app/labs/county-drought/snapshot-manifest.json','snapshot',v=>v,d=>{const c=d.counties.find(c=>c.id==='20055');return {label:'Weeks with D2+ area ≥ 20%',unit:'weekly assessments',values:years(2020,2025).map(y=>({label:String(y),value:d.weeks.filter((w,i)=>w.startsWith(String(y))&&finite(c.values[i]?.[3])&&c.values[i][3]>=20).length})),scope:'Finney County · cumulative D2 or worse across ≥20% of area, by assessment year; missing assessments excluded.'};});
science('soil-profile','app/labs/soil-profile/snapshot-manifest.json','stations',v=>v.find(s=>s.id==='53974'),d=>({label:'Mean daily soil moisture · 2025',unit:'m³/m³',values:d.depthsCm.map((depth,i)=>({label:depth+' cm',value:mean(d.records.filter(r=>r.date.startsWith('2025')).map(r=>soilReading(r.moisture[i],'moisture').value))})),scope:'Manhattan 6 SSW · mean of usable daily moisture readings in 2025, independently at each measured depth. Missing and out-of-range readings excluded; coverage can differ.'}));
science('daily-air-quality','app/labs/daily-air-quality/snapshot-manifest.json','snapshot',v=>v,d=>{const c=d.counties.find(c=>c.id==='20173');return {label:'Monitored days AQI >100',unit:'days',values:years(2020,2025).map(y=>{const known=d.dates.flatMap((date,i)=>date.startsWith(String(y))&&Array.isArray(c.values[i])&&/^\d+$/.test(c.values[i][0])?[Number(c.values[i][0])]:[]);return {label:String(y),value:known.length?known.filter(x=>x>100).length:null};}),scope:'Sedgwick County · reported daily county AQI above 100 in each calendar year. Missing days are not assumed clean.'};});
science('sunlight-and-sky','app/labs/sunlight-and-sky/snapshot-manifest.json','points',v=>v.find(p=>p.id==='dodge-city'),d=>({kind:'line',label:'Mean daily all-sky energy',unit:'kWh/m²/day',values:annual(d.records,years(2020,2025),'allSky'),scope:'Dodge City query point · mean of available modeled daily horizontal solar energy. Not station observations or panel generation.'}));
function inline(id,path,meta,make){const b=boundFile(path);const values=make(b.data);set(id,{...meta,hashes:[b.sha,...(meta.hashes||[])]},values);}
inline('drought-replay-2012','app/labs/drought-replay/snapshot.json',{provider:'U.S. Geological Survey · U.S. Drought Monitor',sourceUrl:'https://droughtmonitor.unl.edu/',coverage:'2012-06–2012-09',retrievedAt:read('app/labs/drought-replay/snapshot.json').retrievedAt},d=>({kind:'bars',label:'D2+ county area',unit:'% of county',values:d.weeks.map(w=>({label:w.validFrom,value:w.shares[2]})),scope:'Finney County · each assessment’s reported D2 or worse cumulative area; not gauge flow or physical drought days.'}));
inline('water-chemistry','app/labs/water-chemistry/water-snapshot.json',{provider:'Water Quality Portal · USGS Samples',sourceUrl:'https://www.waterqualitydata.us/',coverage:'2019–2022'},d=>({label:'Median quantified nitrate',unit:'mg/L as N',values:waterComparison(d).summaries.map(p=>({label:p.label,value:p.median})),scope:'Little Arkansas River near Sedgwick · quantified dissolved nitrate results in two sampling windows. Non-detects not substituted; sample conditions differ and this is not a drinking-water assessment.'}));
inline('boom-and-ghost-towns','app/labs/ghost-towns/post-office-snapshot.json',{provider:'Blevins & Helbock · US Post Offices',sourceUrl:'https://doi.org/10.7910/DVN/NUKCNA',coverage:'Douglas County historical record'},d=>({label:'Recorded office openings',unit:'records',values:points(d.records,Array.from({length:9},(_,i)=>1850+i*10),r=>finite(r.established)?Math.floor(r.established/10)*10:null,v=>`${v}s`),scope:'Douglas County source records with an established year in the displayed decades; not settlements or population.'}));
inline('newspaper-pulse','app/labs/newspaper-pulse/reflector-cohort.json',{provider:'Library of Congress · Chronicling America',sourceUrl:'https://www.loc.gov/chronicling-america/',coverage:'January 1890 & 1900',retrievedAt:read('app/labs/newspaper-pulse/reflector-cohort.json').retrievedAt},d=>({label:'Selected issue dates',unit:'issues',values:[1890,1900].map(y=>({label:String(y),value:d.issues.filter(issue=>typeof issue.date==='string'&&issue.date.startsWith(`${y}-01-`)).length})),scope:'Count of issues in the pinned Reflector January cohort, not article or term frequencies.'}));
inline('historic-places','app/labs/fort-larned/stops.json',{provider:'Library of Congress · HABS',sourceUrl:'https://www.loc.gov/pictures/collection/hh/',coverage:'July 1965',hashes:read('app/labs/fort-larned/stops.json').map(stop=>{const sha=digest(readFileSync('public/labs/fort-larned/'+stop.id+'.jpg'));if(sha!==stop.sha256)throw new Error('Historical photo fingerprint mismatch: '+stop.id);return sha;})},d=>({kind:'photo',label:'HABS survey photograph',image:'/labs/fort-larned/barracks.jpg',scope:`Fort Larned · ${d.length} selected locations and historical survey photographs.`}));
inline('kansas-then-and-now','app/labs/then-now/pair.json',{provider:'Kansas Data Access and Support Center · KDOT',sourceUrl:'https://www.kansasgis.org/',coverage:'2021 & 2024 editions',retrievedAt:read('app/labs/then-now/pair.json').retrievedAt,hashes:read('app/labs/then-now/pair.json').editions.map(edition=>{const sha=digest(readFileSync('public'+edition.preview));if(sha!==edition.previewSha256)throw new Error('Historical imagery fingerprint mismatch: '+edition.year);return sha;})},()=>({kind:'photo',label:'Two aerial editions',image:'/labs/then-now/garden-city-2021.webp',image2:'/labs/then-now/garden-city-2024.webp',scope:'Arkansas River crossing at Garden City · aligned historical and newer editions; exact flight dates unconfirmed.'}));
// Retained, explicitly bounded archive and provider contexts replace empty cards.
for(const id of ['deep-time-column','inland-sea','ice-age-prairie','iron-horse','shifting-lines','treaty-lands','kansans','black-gold','harvest','species']){
 const o=getStudyOverview(id),c=overviewChart(o);
 set(id,{provider:o.provider,sourceUrl:o.sourceUrl,coverage:id==='species'?'2020–2025 · retained facets':o.capturedAt.slice(0,10)+' UTC · retained read',retrievedAt:o.retrievedAt,hashes:o.sourceHashes,projectionSha256:o.overviewSha256},{...c,scope:o.scope,note:o.note});
}
{
 // Real regional ground heights are useful context, not a substitute for the
 // separately sourced Konza canopy/terrain scientific dataset.
 const b=boundFile('public/data/terrain/kansas-ground-overview-v1.json',GROUND_BASELINE.sha256),g=b.data.grid;
 if(g.width!==96||g.height!==96||g.ground.length!==96*96||b.data.state!=='ready')throw new Error('Ground overview shape mismatch.');
 const values=Array.from({length:24},(_,i)=>({label:'Column '+(i*4+1),value:finite(g.ground[48*96+i*4])?rounded(g.ground[48*96+i*4]):null}));
 set('neon-terrain',{provider:'USGS · 3DEP regional ground context',sourceUrl:g.source.service,coverage:'Regional ground · Nov 2026 retrieval',retrievedAt:g.source.retrievedAt,hashes:[b.sha,g.source.sha256.replace('sha256:','')]},{kind:'line',label:'Regional west-to-east ground profile',unit:'m',values,contextOnly:true,scope:'Kansas-region USGS 3DEP ground overview: row 49, columns 1, 5, …, 93 of the retained 96 × 96 nearest-neighbor DEM. Includes the rectangular regional window; not the Konza tile, canopy or native-resolution LiDAR. Values rounded to 0.01 m.',note:'Regional context only. Per-cell vertical datum, acquisition and scientific accuracy are not verified; the separately validated NEON pilot is still required for canopy analysis.'});
}
if(STORIES.some(story=>!previews[story.id]))throw new Error('Missing verified figure for '+STORIES.filter(s=>!previews[s.id]).map(s=>s.id).join(', '));
const target='app/labs/record-previews.json',text=JSON.stringify(previews,null,2)+'\n';
if(process.argv.includes('--check')){if(readFileSync(target,'utf8')!==text)throw new Error('Record card previews are out of date.');}else writeFileSync(target,text);
console.log(`Verified and derived ${Object.keys(previews).length} record card plates.`);
