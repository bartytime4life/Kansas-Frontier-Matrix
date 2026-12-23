import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import manifest from '../app/labs/soil-profile/snapshot-manifest.json' with {type:'json'};
import preview from '../app/labs/soil-profile/paired-study-preview.json' with {type:'json'};
import {soilPairReceipt} from '../app/labs/soil-profile/soil-model.mjs';
import {soilPairGuideReport} from '../app/labs/guided-report-model.mjs';
import {guidedReportRoute} from '../app/labs/guided-report-route.mjs';
import {newResearchReport,addReportAttachment,researchReportHTML,researchReportJSON,readResearchReportBackup} from '../app/labs/research-reports.mjs';
import {RECORD_COUNTS,RECORD_FAMILIES,matchesRecordFamily} from '../app/labs/record-catalog.mjs';
import {buildSoilPairPreview} from '../scripts/build-soil-pair-preview.mjs';
const ds=['53974','03067'].map(id=>manifest.stations.find(d=>d.id===id));
const snapshots=ds.map(d=>{const bytes=readFileSync('public'+d.url);assert.equal(bytes.length,d.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),d.sha256);return JSON.parse(bytes);});
const base={station:ds[0].id,year:2025,month:0,depth:20,variable:'moisture',date:'2025-07-15',compare:true};
const receipt=(s=base,ss=snapshots,dd=ds)=>soilPairReceipt(ss[0],dd[0],ss[1],dd[1],s,manifest.citation);
const report=(s=base,ss=snapshots,dd=ds)=>soilPairGuideReport(ss[0],dd[0],ss[1],dd[1],manifest.citation,s);

test('retained paired values independently checked with decimal arithmetic retain the actual common support',()=>{
 const r=receipt();assert.equal(r.pairedDays,329);assert.equal(r.expectedDays,365);
 assert.equal(r.primaryMedian,.462);assert.equal(r.otherMedian,.236);assert.equal(r.medianDifference,.213);
 assert.notEqual(r.medianDifference,r.primaryMedian-r.otherMedian);
 assert.deepEqual(r.months.map(m=>m.pairedDays),[21,5,31,30,31,30,30,30,30,31,29,31]);
 assert.deepEqual(r.months.map(m=>m.medianDifference),[.293,.332,.3,.306,.163,.1605,.3805,.14,.1715,-.044,.093,.202]);
 assert.equal(r.primary.original.capturedAt,'2026-11-26T22:35:58Z');assert.equal(r.other.original.capturedAt,'2026-11-26T22:36:01Z');
 assert.equal(r.reviewState,'PENDING');assert.equal(r.sourceAdmission,'PENDING');assert.equal(r.releaseState,'UNRELEASED');
});
test('signed pairing reconciles with an independent integer-token computation across years, depths, variables and station reversal',()=>{
 const med=values=>{if(!values.length)return null;values.sort((a,b)=>a-b);const i=Math.floor(values.length/2);return values.length%2?values[i]:(values[i-1]+values[i])/2;};
 for(const year of [2020,2024,2025])for(const depth of [5,20,50,100])for(const variable of ['moisture','temperature']){
  const scale=variable==='moisture'?1000:10,idx=[5,10,20,50,100].indexOf(depth),values=[];
  for(let i=0;i<snapshots[0].records.length;i++){
   const a=snapshots[0].records[i],b=snapshots[1].records[i];assert.equal(a.date,b.date);
   if(!a.date.startsWith(String(year)))continue;
   const tokens=[a[variable][idx],b[variable][idx]],ints=tokens.map(t=>Number(t.replace('.','')));
   const low=variable==='moisture'?0:-500,high=variable==='moisture'?1000:600;
   if(ints.every(v=>v>=low&&v<=high))values.push(ints[0]-ints[1]);
  }
  const selection={...base,year,depth,variable,date:year+'-07-15'},r=receipt(selection),reverse=receipt({...selection,station:ds[1].id},snapshots.toReversed(),ds.toReversed());
  assert.equal(r.pairedDays,values.length);assert.equal(r.medianDifference,values.length?med(values)/scale:null);
  assert.equal(reverse.pairedDays,r.pairedDays);assert.equal(reverse.primaryMedian,r.otherMedian);assert.equal(reverse.otherMedian,r.primaryMedian);
  assert.equal(reverse.medianDifference,r.medianDifference===null?null:r.medianDifference===0?0:-r.medianDifference);
 }
});
test('deep sparse moisture and a leap month do not invent pairs or fill null differences',()=>{
 const sparse=receipt({...base,depth:50}),a=report({...base,depth:50});assert.equal(sparse.pairedDays,8);assert.equal(sparse.medianDifference,.2065);
 assert.equal(a.chart.values.filter(v=>v.value===null).length,11);assert.equal(a.table.rows[11][2],8);
 assert.equal(a.table.rows.reduce((n,r)=>n+r[2],0),8);
 const s={...base,year:2024,month:2,depth:50,variable:'temperature',date:'2024-02-29'},r=receipt(s),b=report(s);
 assert.equal(r.expectedDays,29);assert.equal(r.pairedDays,19);assert.equal(r.medianDifference,1.3);
 assert.equal(b.chart.kind,'line');assert.equal(b.chart.values.length,29);assert.equal(b.chart.values.filter(v=>v.value===null).length,10);assert.equal(b.table.rows.length,1);
 assert.match(b.chart.label,/^Daily difference/);
});
test('reported zero and no paired reading remain distinct in receipt, report and self-contained figure',()=>{
 const ss=structuredClone(snapshots);
 for(const s of ss)for(const d of s.records)if(d.date.startsWith('2025-01'))d.moisture[2]='-99.000';
 for(const s of ss)s.records.find(d=>d.date==='2025-01-02').moisture[2]='0.000';
 const selection={...base,month:1,date:'2025-01-02'},r=receipt(selection,ss),a=report(selection,ss);
 assert.equal(r.pairedDays,1);assert.equal(r.medianDifference,0);assert.equal(a.chart.values[1].value,0);assert.equal(a.chart.values[0].value,null);
 const html=researchReportHTML(newResearchReport(a));assert.match(html,/data-mark="point"/);assert.match(html,/Not supplied/);
 assert.equal((html.match(/data-mark="point"/g)||[]).length,1);
});
test('the paired report binds both display files and selected-year originals and reopens only declared controls',()=>{
 const a=report();assert.equal(a.title,'Soil Profile · paired stations');assert.equal(a.sourceBindings.length,4);
 assert.deepEqual(a.sourceHashes,[ds[0].sha256,ds[0].sources[5].sha256,ds[1].sha256,ds[1].sources[5].sha256]);
 assert.equal(a.retrievedAt,'2026-11-26T22:36:01Z');assert.equal(a.sourceBindings[0].retrievedAt,null);assert.equal(a.sourceBindings[2].retrievedAt,null);
 const p=new URL(a.labUrl,'https://kansasfrontiermatrix.com').searchParams;
 for(const [k,v]of Object.entries({...base,compare:'1',reportStudy:'pairs',primarySnapshot:ds[0].sha256,otherSnapshot:ds[1].sha256}))assert.equal(p.get(k),String(v));
 assert.equal(a.view.settings.pairedDays,329);assert.equal(a.view.settings.expectedDays,365);assert.equal(a.view.settings.medianDailyDifference,.213);assert.equal(p.has('pairedDays'),false);assert.match(a.scope,/329\/365/);assert.match(a.scope,/Manhattan 6 SSW minus Oakley 19 SSW/);assert.match(a.note,/not the difference between station medians/);
 assert.doesNotMatch(JSON.stringify(a),/"latitude"|"longitude"|"records"|"moisture_source_token"/);
 const draft=newResearchReport(a),second=report({...base,variable:'temperature'}),combined=addReportAttachment(draft,second);
 assert.equal(combined.attachments.length,2);assert.deepEqual(readResearchReportBackup(researchReportJSON(combined)).attachments,combined.attachments);
 for(const hash of a.sourceHashes)assert.ok(researchReportHTML(draft).includes(hash));
 const link=guidedReportRoute('soil-profile',{...a.view.settings,private:'excluded',geometry:'excluded'});assert.equal(link,a.labUrl);
});
test('stale or malformed identities, missing settings and dates cannot become an exact paired capture',()=>{
 for(const patch of [{station:ds[1].id},{compare:false},{depth:30},{month:13},{year:2026},{variable:'percent'},{date:'2025-02-30'},{date:'2024-07-15'},{primarySnapshot:'a'.repeat(64)},{otherSnapshot:'bad'},{year:undefined},{variable:undefined}])assert.throws(()=>receipt({...base,...patch}));
 assert.throws(()=>receipt({...base,month:2,date:'2025-03-01'}));
 for(const patch of [{sha256:'x'},{url:'/science-data/soil-profile/foreign.json'},{bytes:0},{id:'bad'}])assert.throws(()=>receipt(base,snapshots,[{...ds[0],...patch},ds[1]]));
 assert.throws(()=>receipt(base,[snapshots[0],snapshots[0]],ds));
 assert.throws(()=>receipt(base,snapshots,[ds[0],{...ds[1],sources:ds[0].sources}]));
 const valid={...base,primarySnapshot:ds[0].sha256,otherSnapshot:ds[1].sha256};assert.equal(receipt(valid).pairedDays,329);
});
test('the additive card preview exactly reproduces the fingerprint-checked report figure without changing collection counts',()=>{
 assert.deepEqual(buildSoilPairPreview(),preview);assert.equal(preview.length,1);assert.deepEqual(preview[0].preview,report().chart);
 assert.equal(RECORD_COUNTS.instruments,34);assert.equal(RECORD_COUNTS.families,21);
 const family=RECORD_FAMILIES.find(f=>f.id==='harvest'),tool=family.tools.find(t=>t.id==='soil-station-pairs');assert.ok(tool);assert.equal(tool.href,preview[0].href);assert.deepEqual(tool.preview,preview[0].preview);
 assert.equal(matchesRecordFamily(family,{query:'Oakley paired'}),true);
});
