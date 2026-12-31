import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import * as guides from '../app/labs/guided-report-model.mjs';
import {guidedReportRoute} from '../app/labs/guided-report-route.mjs';
import {PUBLIC_LAB_SNAPSHOTS} from '../app/labs/public-snapshots.mjs';
import {loadPublicLabSnapshot} from '../app/labs/snapshot-loader.mjs';
import {flowSettings} from '../app/labs/river-flow/flow-model.mjs';
import {createFlowReport} from '../app/labs/river-flow/flow-report.mjs';
import {seasonSettings} from '../app/labs/tornado-season/season-model.mjs';
import {createSeasonReceipt} from '../app/labs/tornado-season/season-receipt.mjs';
import {catalogSettings,compareCatalog,catalogWindow,PERIODS} from '../app/labs/earthquakes/catalog-model.mjs';
import {analyseClimate,validateSnapshot} from '../app/labs/heat-and-rain/climate-model.mjs';
import {analyseDrought,validateDroughtSnapshot} from '../app/labs/county-drought/drought-model.mjs';
import {analyseSoil,validateSoilSnapshot} from '../app/labs/soil-profile/soil-model.mjs';
import {analyseAir,validateAirSnapshot} from '../app/labs/daily-air-quality/air-model.mjs';
import {analyseSunlight,validateSunlightSnapshot} from '../app/labs/sunlight-and-sky/sunlight-model.mjs';
import {compareIssues} from '../app/labs/newspaper-pulse/cohort.mjs';
import {waterRecordSelection} from '../app/labs/water-chemistry/water-model.mjs';
import {newResearchReport,researchReportJSON,researchReportHTML,researchReportMarkdown,validateReport,addReportAttachment} from '../app/labs/research-reports.mjs';
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const labJson=(id,file)=>json(`app/labs/${id}/${file}.json`);
function verified(descriptor){const raw=readFileSync('public'+descriptor.url);assert.equal(createHash('sha256').update(raw).digest('hex'),descriptor.sha256);return JSON.parse(raw);}
const manifest=id=>labJson(id,'snapshot-manifest');
const snapshot=async id=>loadPublicLabSnapshot(id,{fetcher:async path=>new Response(readFileSync('public'+path))});
const params=a=>new URL(a.labUrl,'https://kansasfrontiermatrix.com').searchParams;
const assertBound=a=>{assert.equal(a.mode,'view-receipt');assert.ok(a.sourceBindings.length);assert.ok(a.sourceBindings.every(b=>a.sourceHashes.includes(b.sha256)));assert.ok(a.labUrl.startsWith('/labs/'));assert.notEqual(a.view.description,'');assert.doesNotMatch(JSON.stringify(a),/"latitude"|"longitude"|"geometry"|"activityId"|"easting_m"|"northing_m"/);assert.deepEqual(JSON.parse(researchReportJSON(newResearchReport(a))).report.attachments[0],a);};
test('the matched-gauge report uses the applied threshold, frequency, denominator and exact source loader hash',async()=>{
 const {bundle,snapshotSha256}=await snapshot('river-memory'),settings=flowSettings({period:'2023',threshold:'250',frequency:'10',scale:'linear'});
 const actual=createFlowReport(bundle,settings).receipt,a=guides.riverGuideReport(bundle,settings,snapshotSha256);
 assertBound(a);assert.equal(a.sourceBindings[0].sha256,PUBLIC_LAB_SNAPSHOTS['river-memory'].sha256);assert.equal(params(a).get('threshold'),'250');assert.equal(params(a).get('frequency'),'10');
 assert.deepEqual(a.chart.values.map(v=>v.value),actual.results.map(v=>v.threshold.atOrAboveDays));assert.equal(a.table.rows[0][1],actual.coverage.matchedDays);assert.throws(()=>guides.riverGuideReport(bundle,settings,'1'.repeat(64)),/not been verified/);
});
test('the selected tornado month/year and earthquake magnitude threshold determine the captured counts',async()=>{
 const tornado=await snapshot('tornado-tracks'),s=seasonSettings({period:'recent',month:'5',year:'2023'}),a=guides.tornadoGuideReport(tornado.bundle,s,tornado.snapshotSha256),r=createSeasonReceipt(tornado.bundle,s,'https://kansasfrontiermatrix.com');
 assertBound(a);assert.equal(a.chart.values.length,1);assert.equal(a.chart.values[0].value,r.results.tracks);assert.equal(a.table.rows[0][2],r.results.days);assert.equal(params(a).get('year'),'2023');assert.equal(params(a).has('count'),false);
 const inDays=guides.tornadoGuideReport(tornado.bundle,seasonSettings({period:'recent',month:'5',count:'days'}),tornado.snapshotSha256);assertBound(inDays);assert.equal(inDays.chart.values[0].value,100,'a report made while counting days keeps the days');assert.equal(params(inDays).get('count'),'days');
 const quake=await snapshot('shaking-ground'),q=catalogSettings({first:'2014',second:'2022',mag:'3.5',event:'excluded-event-id'}),b=guides.earthquakeGuideReport(quake.bundle,q,quake.snapshotSha256);
 const expected=compareCatalog(quake.bundle.data.records,[PERIODS.find(p=>p.id===q.first),PERIODS.find(p=>p.id===q.second)],q.mag,catalogWindow(quake.bundle.data.sourceSnapshot.url));
 assertBound(b);assert.deepEqual(b.chart.values.map(v=>v.value),expected.map(v=>v.perYear));assert.equal(params(b).get('mag'),'3.5');assert.equal(params(b).has('event'),false);assert.doesNotMatch(JSON.stringify(b),/excluded-event-id/);
});
test('weather report captures the selected nondefault station and month with the selected native/display units',()=>{
 const m=manifest('heat-and-rain'),d=m.stations.find(s=>s.id==='USW00013985'),s={station:d.id,year:2022,month:6,view:'heat',units:'imperial',heat:33,wet:2,date:'2022-06-03'},a=analyseClimate(validateSnapshot(verified(d),d),{year:s.year,month:s.month,heatC:s.heat,wetMm:s.wet}),r=guides.climateGuideReport(a,d,s);
 assertBound(r);assert.equal(r.chart.unit,'°F');assert.equal(r.chart.values.length,30);assert.equal(r.sourceBindings[0].sha256,d.sha256);assert.equal(r.sourceBindings[1].sha256,d.source.sha256);assert.equal(params(r).get('station'),d.id);assert.deepEqual(r.chart.values.map(v=>v.value),a.days.map(v=>v.tmax.value===null?null:v.tmax.value*9/5+32));
 assert.throws(()=>guides.climateGuideReport(a,m.stations[1],s),/match the current station/);
});
test('county drought and soil summaries retain measured/expected support and the selected data bindings',()=>{
 const m=manifest('county-drought'),d=m.snapshot,s={countyId:'20055',compareId:'20161',fromYear:2021,toYear:2023,level:3,threshold:25},a=analyseDrought(validateDroughtSnapshot(verified(d),m),s),r=guides.countyDroughtGuideReport(a,d,{date:a.primary.weeks[2].date});
 assertBound(r);assert.equal(r.sourceBindings.length,4);assert.equal(params(r).get('level'),'3');assert.deepEqual(r.chart.values.map(v=>v.value),[a.primary,a.comparison].map(v=>v.valid?v.thresholdWeeks:null));assert.equal(r.table.rows[0][2],a.primary.valid);
 const sm=manifest('soil-profile'),sd=sm.stations[1],sa=analyseSoil(validateSoilSnapshot(verified(sd),sd),{year:2021,month:3,depth:50,variable:'temperature'}),sr=guides.soilGuideReport(sa,sd,sm.citation,{date:'2021-03-15',compare:true});
 assertBound(sr);assert.equal(sr.chart.unit,'°C');assert.equal(sr.sourceBindings[0].sha256,sd.sha256);assert.deepEqual(sr.chart.values.map(v=>v.value),sa.depths.map(v=>v.median));assert.equal(params(sr).get('depth'),'50');assert.match(sr.scope,/primary station/);
});
test('AQI preserves unreported days and the solar comparison uses only paired modeled observations',()=>{
 const m=manifest('daily-air-quality'),d=m.snapshot,a=analyseAir(validateAirSnapshot(verified(d),m),{countyId:'20017',year:2022,month:3,threshold:75}),r=guides.airGuideReport(a,d,'2022-03-05');
 assertBound(r);assert.deepEqual(r.chart.values.map(v=>v.value),a.days.map(v=>v.aqi));assert.equal(r.chart.values.filter(v=>v.value===null).length,a.missing);assert.equal(params(r).get('threshold'),'75');
 const sm=manifest('sunlight-and-sky'),[first,second]=sm.points,sa=analyseSunlight(validateSunlightSnapshot(verified(first),first),validateSunlightSnapshot(verified(second),second),{year:2021,month:4}),sr=guides.sunlightGuideReport(sa,{primary:first.id,comparison:second.id,year:2021,month:4,date:'2021-04-06'});
 assertBound(sr);assert.equal(sr.sourceBindings.length,4);assert.deepEqual(sr.chart.values.map(v=>v.value),sa.days.map(v=>v.primary.allSky.value===null||v.comparison.allSky.value===null?null:v.primary.allSky.value-v.comparison.allSky.value));assert.equal(sr.table.rows[0][1],sa.summary.paired.days);assert.match(sr.note,/not panel yield/);
});
test('historical guide reports capture the selected events, separate water measures and actual OCR comparison',()=>{
 let a=guides.postalGuideReport(labJson('ghost-towns','post-office-snapshot'),1870,'events');assertBound(a);assert.equal(params(a).get('year'),'1870');
 const replay=labJson('drought-replay','snapshot'),week=replay.weeks[0];a=guides.replayGuideReport(replay,week.validFrom);assertBound(a);assert.equal(a.chart.values.length,7);assert.equal(a.chart.values[0].value,replay.dailyFlow[0].value);assert.deepEqual(a.table.rows.map(v=>v[1]),week.shares);
 const water=labJson('water-chemistry','water-snapshot');a=guides.waterGuideReport(water,'earlier','numeric',null);assertBound(a);assert.equal(a.table.rows[0][1],waterRecordSelection(water,{period:'earlier',detection:'numeric'}).length);assert.equal(a.table.rows[0][3],0);
 const cohort=labJson('newspaper-pulse','reflector-cohort'),comparison=compareIssues(cohort,'snow','storm');a=guides.newspaperGuideReport(cohort,comparison,comparison.issues[1].date,false);assertBound(a);assert.deepEqual(a.chart.values.map(v=>v.value),comparison.issues.flatMap(v=>v.totals));assert.equal(a.view.settings.termA,'snow');
});
test('photographic reports bind actual image bytes without inventing measurements; safe replay paths are strictly scoped',()=>{
 const stops=labJson('fort-larned','stops'),stop=stops[2],a=guides.historicPhotoGuideReport(stop);assertBound(a);assert.equal(a.chart,null);assert.equal(a.labUrl,'/labs/fort-larned#commissary');assert.equal(a.sourceHashes[0],createHash('sha256').update(readFileSync('public/labs/fort-larned/commissary.jpg')).digest('hex'));
 const pair=labJson('then-now','pair'),b=guides.imageryGuideReport(pair,'side-by-side',35,true);assertBound(b);assert.equal(b.chart,null);assert.equal(b.view.settings.splitPercent,35);assert.ok(b.sourceHashes.includes(pair.editions[1].sourceSha256));
 const link=guidedReportRoute('river-flow',{period:'2023',first:'06892350',threshold:300,event:'ignored',url:'https://example.invalid/'});assert.equal(link,'/labs/river-flow?period=2023&first=06892350&threshold=300');
 const d=newResearchReport(a);assert.ok(researchReportHTML(d).includes(stop.sha256));assert.ok(researchReportMarkdown(d).includes(stop.sha256));assert.throws(()=>validateReport({...d,attachments:[{...a,labUrl:'//example.invalid'}]}),/Unknown report lab/);
 assert.throws(()=>validateReport({...d,attachments:[{...a,sourceBindings:[{...a.sourceBindings[0],sha256:'1'.repeat(64)}]}]}),/guided source binding/);
 assert.equal(addReportAttachment(d,b).attachments.length,2);
});
