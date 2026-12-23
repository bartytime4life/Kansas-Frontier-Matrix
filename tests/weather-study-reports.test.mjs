import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import manifest from '../app/labs/heat-and-rain/snapshot-manifest.json' with {type:'json'};
import previews from '../app/labs/weather-study-previews.json' with {type:'json'};
import {validateSnapshot,analyseClimate,analyseCornHeat,cornHeatReceipt} from '../app/labs/heat-and-rain/climate-model.mjs';
import {analyseClimateEvents} from '../app/labs/heat-and-rain/climate-events.mjs';
import {climateEventGuideReport,cornHeatGuideReport} from '../app/labs/guided-report-model.mjs';
import {guidedReportRoute} from '../app/labs/guided-report-route.mjs';
import {newResearchReport,addReportAttachment,researchReportJSON,researchReportHTML,researchReportMarkdown,readResearchReportBackup} from '../app/labs/research-reports.mjs';
const descriptor=manifest.stations[1],bytes=readFileSync('public'+descriptor.url);
assert.equal(createHash('sha256').update(bytes).digest('hex'),descriptor.sha256);
const snapshot=validateSnapshot(JSON.parse(bytes),descriptor);
const select=patch=>({station:descriptor.id,year:2025,month:0,units:'metric',heat:32.2,wet:1,date:'2025-01-01',view:'heat',event:'heat',eventDays:2,...patch});
const events=(data,s)=>analyseClimateEvents(analyseClimate(data,{year:s.year,month:s.month,heatC:s.heat,wetMm:s.wet}),{kind:s.event,minimumDays:s.eventDays});
const raw=n=>[n,'','','W'];
function fixture(readings={}){return {...snapshot,records:snapshot.records.map(r=>({date:r.date,tmax:null,tmin:null,prcp:null,...readings[r.date]}))};}
test('actual Wichita figures reconcile to an independent raw-temperature calculation, not a second report adapter',()=>{
 const s=select(),rows=snapshot.records.filter(r=>r.date.startsWith('2025'));
 for(const row of rows)for(const key of ['tmax','tmin']){assert.equal(row[key][1],'');assert.equal(row[key][2],'');assert.ok(['W','1'].includes(row[key][3]));assert.ok(row.tmin[0]<=row.tmax[0]);}
 const expected=[];let run=[];for(const row of rows){if(row.tmax[0]>=322)run.push(row.date);else{if(run.length>=2)expected.push(run);run=[];}}if(run.length>=2)expected.push(run);expected.sort((a,b)=>b.length-a.length||a[0].localeCompare(b[0]));
 const a=climateEventGuideReport(events(snapshot,s),descriptor,s);assert.equal(expected.length,9);assert.equal(rows.filter(r=>r.tmax[0]>=322).length,52);assert.equal(expected.reduce((n,r)=>n+r.length,0),47);assert.deepEqual(a.chart.values.map(p=>p.value),expected.map(r=>r.length));assert.deepEqual(a.table.rows.map(r=>r.slice(1,4)),expected.map(r=>[r[0],r.at(-1),r.length]));assert.equal(a.chart.values[0].value,11);
 const from='2025-04-01',to='2025-10-31',window=rows.filter(r=>r.date>=from&&r.date<=to),oracle=window.map(r=>({month:r.date.slice(0,7),amount:((Math.min(300,Math.max(100,r.tmax[0]))+Math.min(300,Math.max(100,r.tmin[0])))/2-100)/10})),sum=oracle.reduce((n,r)=>n+r.amount,0);
 assert.equal(window.length,214);assert.ok(Math.abs(sum-2410)<1e-8);
 const corn=analyseCornHeat(snapshot,{year:2025,from,to}),b=cornHeatGuideReport(corn,descriptor,select({cornFrom:from,cornTo:to}));assert.equal(corn.degreeDaysC,2410);assert.equal(b.view.settings.pairedDays,214);for(const value of b.chart.values)assert.ok(Math.abs(value.value-oracle.filter(r=>r.month===value.label).reduce((n,r)=>n+r.amount,0))<1e-8);
 const imperial=cornHeatGuideReport(corn,descriptor,select({units:'imperial',cornFrom:from,cornTo:to}));assert.equal(imperial.view.settings.degreeDays,4338);assert.equal(imperial.chart.unit,'°F·days');
 assert.deepEqual(previews.map(p=>p.preview),[a.chart,b.chart]);execFileSync(process.execPath,['scripts/build-weather-study-previews.mjs','--check']);
});
test('event reports disclose the top-20 selection, full coverage and unknown boundaries without borrowing on-screen pagination',()=>{
 const readings={};for(const[i,row]of snapshot.records.filter(r=>r.date.startsWith('2025')).entries())readings[row.date]={tmax:raw(i%3===2?200:400)};
 const s=select(),model=events(fixture(readings),s),a=climateEventGuideReport(model,descriptor,s);assert.ok(model.events.length>20);assert.equal(a.table.rows.length,20);assert.equal(a.chart.values.length,20);assert.equal(a.view.settings.runCount,model.events.length);assert.equal(a.view.settings.includedRuns,20);assert.equal(a.view.settings.expectedDays,365);assert.match(a.scope,/limit 20/);assert.match(a.chart.method,/independent of the six-row/);assert.equal(a.table.rows[0][5],'Selection edge; continuation unknown');assert.equal(a.table.rows[0][6],'Qualified nonmatching day');
 const units=climateEventGuideReport(model,descriptor,{...s,units:'imperial'});assert.equal(units.table.rows[0][4],104);assert.match(units.table.columns[4],/°F/);
 assert.throws(()=>climateEventGuideReport(model,manifest.stations[0],s),/station/);assert.throws(()=>climateEventGuideReport(model,descriptor,{...s,eventDays:3}),/Apply/);assert.throws(()=>climateEventGuideReport(model,descriptor,{...s,heat:35}),/Apply/);
});
test('observed zero events, unobserved events and missing GDD remain distinct through report output',()=>{
 const s=select({month:1,date:'2025-01-01'}),missing=climateEventGuideReport(events(fixture(),s),descriptor,s),zero=climateEventGuideReport(events(fixture({'2025-01-02':{tmax:raw(200)}}),s),descriptor,s);
 assert.equal(missing.chart.values[0].value,null);assert.equal(missing.view.settings.runCount,null);assert.match(missing.scope,/unavailable, not an observed zero/);assert.equal(zero.chart.values[0].value,0);assert.equal(zero.view.settings.runCount,0);
 const corn=analyseCornHeat(fixture(),{year:2025,from:'2025-01-01',to:'2025-01-03'}),a=cornHeatGuideReport(corn,descriptor,select({cornFrom:corn.from,cornTo:corn.to}));assert.equal(a.chart.values[0].value,null);assert.equal(a.view.settings.totalStatus,'unavailable');assert.equal(a.table.rows[0][2],0);assert.equal(a.table.rows[0][3],3);assert.match(a.scope,/unavailable/);
 const complete=analyseCornHeat(fixture({'2025-01-01':{tmax:raw(0),tmin:raw(-20)}}),{year:2025,from:'2025-01-01',to:'2025-01-01'});assert.equal(cornHeatReceipt(complete,descriptor).metrics.degreeDaysC,0);assert.equal(cornHeatReceipt(complete,descriptor).metrics.status,'window-total');
});
test('corn receipt retains applied leap/cross-month dates, incomplete support and scale-only degree-day conversion',()=>{
 const from='2024-02-28',to='2024-03-01',data=fixture({'2024-02-28':{tmax:raw(300),tmin:raw(100)},'2024-02-29':{tmax:raw(300)},'2024-03-01':{tmax:raw(0),tmin:raw(-30)}}),analysis=analyseCornHeat(data,{year:2024,from,to}),s=select({year:2024,month:7,date:'2024-07-01',cornFrom:from,cornTo:to,units:'imperial'}),receipt=cornHeatReceipt(analysis,descriptor,'imperial'),a=cornHeatGuideReport(analysis,descriptor,s);
 assert.deepEqual(receipt.support,{expectedDays:3,pairedDays:2,excludedDays:1});assert.equal(receipt.metrics.degreeDaysC,10);assert.equal(receipt.metrics.degreeDaysF,18);assert.equal(receipt.metrics.status,'observed-subtotal');assert.deepEqual(a.chart.values.map(v=>v.value),[18,0]);assert.equal(a.table.rows[0][5],'Observed subtotal');assert.match(a.scope,/independent of the main weather month/);assert.match(a.scope,/observed subtotal/);assert.equal(new URL(a.labUrl,'https://kfm.test').searchParams.get('month'),null);
 assert.throws(()=>cornHeatGuideReport(analysis,descriptor,{...s,cornFrom:'2024-02-29'}),/Apply/);assert.throws(()=>cornHeatReceipt({...analysis,paired:3},descriptor),/coverage/);const altered=structuredClone(analysis);altered.monthly[0].degreeDaysC=11;assert.throws(()=>cornHeatReceipt(altered,descriptor),/monthly/);assert.throws(()=>cornHeatReceipt(analysis,{...descriptor,sha256:'a'.repeat(64)}),/snapshot/);
});
test('weather study provenance, distinct titles, replay controls and exact chart/table values survive HTML, JSON and Markdown',()=>{
 const s=select({event:'wet',eventDays:1,units:'imperial',month:6,date:'2025-06-01'}),a=climateEventGuideReport(events(snapshot,s),descriptor,s),corn=analyseCornHeat(snapshot,{year:2025,from:'2025-04-01',to:'2025-10-31'}),b=cornHeatGuideReport(corn,descriptor,select()),draft=addReportAttachment(newResearchReport(a),b),backup=researchReportJSON(draft);
 assert.notEqual(a.title,b.title);assert.equal(a.view.settings.reportStudy,'events');assert.equal(b.view.settings.reportStudy,'corn');assert.equal(new URL(a.labUrl,'https://kfm.test').searchParams.get('event'),'wet');assert.equal(new URL(a.labUrl,'https://kfm.test').searchParams.get('eventDays'),'1');assert.equal(new URL(a.labUrl,'https://kfm.test').searchParams.get('reportStudy'),'events');assert.deepEqual(readResearchReportBackup(backup).attachments,draft.attachments);
 for(const attachment of [a,b]){assert.equal(attachment.sourceBindings[0].sha256,descriptor.sha256);assert.equal(attachment.sourceBindings[1].sha256,descriptor.source.sha256);assert.equal(attachment.retrievedAt,descriptor.source.capturedAt);assert.doesNotMatch(JSON.stringify(attachment),/"latitude"|"longitude"/);}
 assert.equal(b.view.settings.degreeDays,2410);assert.equal(b.chart.unit,'°C·days');
 for(const content of [researchReportHTML(draft),researchReportMarkdown(draft),backup]){assert.ok(content.includes(descriptor.source.sha256));assert.ok(content.includes(descriptor.sha256));assert.ok(content.includes('2025-04-01'));}
 assert.equal(new URL(guidedReportRoute('heat-and-rain',{reportStudy:'anything'}),'https://kfm.test').searchParams.has('reportStudy'),false);
});
