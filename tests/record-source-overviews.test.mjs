import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import artifact from '../app/labs/source-overviews.json' with {type:'json'};
import {getStudyOverview,overviewChart} from '../app/labs/source-overviews.mjs';
import {buildStudyFigures,sourceYear,sourceNumber} from '../app/labs/source-analysis.mjs';
import {FOSSIL_PERIODS} from '../app/labs/source-studies.mjs';
import {pbdbPeriodQuery,gbifQuery} from '../server/record-research.mjs';
test('all retained source figures are bound to actual selected read receipts and exact figure fingerprints, without raw rows',()=>{
 assert.equal(artifact.format,'kfm-public-source-overviews-v1');assert.equal(Object.keys(artifact.entries).length,20);
 for(const [key,o] of Object.entries(artifact.entries)){
  const {overviewSha256,...record}=o;assert.equal(createHash('sha256').update(JSON.stringify(record)).digest('hex'),overviewSha256,key);
  assert.ok(overviewChart(o));assert.ok(o.readings.length>0);assert.ok(o.charts.every(c=>c.method&&c.values.length&&c.values.every(p=>p.value===null||Number.isFinite(p.value))));assert.ok(o.readings.every(r=>r.selected<=r.sourceRowCount&&r.sourceRowCount<=20&&Date.parse(r.retrievedAt)<=Date.parse(r.capturedAt)&&/^[a-f0-9]{64}$/.test(r.safeProjectionSha256)));
  for(const r of o.readings)assert.equal(new URL(r.url).protocol,'https:');
  assert.doesNotMatch(JSON.stringify(o),/"rows"|"lat"|"lng"|"geometry_geojson"|"collection_no"|"site_name"/);
 }
});
test('Deep Time envelopes come from four independently bounded provider samples; years are never pooled with fossil ages',()=>{
 const overview=getStudyOverview('deep-time-column'),envelope=overviewChart(overview);assert.equal(envelope.kind,'range');assert.equal(overview.readings.length,4);
 for(const [key,period] of Object.entries(FOSSIL_PERIODS)){
  const o=getStudyOverview('fossil-period',key),age=overviewChart(o),v=envelope.values.find(p=>p.label===period.label);assert.equal(o.readings[0].url,pbdbPeriodQuery(key));assert.equal(age.values.length,20);assert.equal(v.value,Math.min(...age.values.map(p=>p.value)));assert.equal(v.high,Math.max(...age.values.map(p=>p.high)));assert.ok(age.values.every(p=>p.high>=p.value&&p.high>=period.younger&&p.value<=period.older));
 }
 assert.equal(overviewChart(getStudyOverview('species','plants')).values.reduce((n,p)=>n+p.value,0),79085);
 assert.equal(overviewChart(getStudyOverview('species','animals')).values.reduce((n,p)=>n+p.value,0),4878749);
 assert.equal(getStudyOverview('species','animals').readings[0].url,gbifQuery('animals'));
});
test('pure analysis respects missing, exact zero, age order and separate age units',()=>{
 assert.equal(sourceNumber(''),null);assert.equal(sourceNumber('(D)'),null);assert.equal(sourceNumber('0'),0);assert.equal(sourceYear('30 05 1854 0:00:00'),1854);
 const f=buildStudyFigures('fossil-period',[{min_ma:10,max_ma:20,n_occs:0,early_interval:'Period'},{min_ma:null,max_ma:30,n_occs:'not supplied'},{min_ma:40,max_ma:35,n_occs:3}]);assert.deepEqual(f[0].values,[{label:'Period · 01',value:10,high:20}]);assert.equal(f.find(c=>c.id==='occurrences').values[0].value,0);
 const p=buildStudyFigures('ice-age-prairie',[{datasettype:'pollen',ageold:20,ageyoung:10,agerange_units:'Radiocarbon years BP'},{datasettype:'pollen',ageold:22,ageyoung:12,agerange_units:'Radiocarbon years BP'},{datasettype:'pollen',ageold:400,ageyoung:350,agerange_units:'Other'}]);const ages=p.find(c=>c.kind==='range');assert.equal(ages.values.length,2);assert.equal(ages.unit,'Radiocarbon years BP');
});
