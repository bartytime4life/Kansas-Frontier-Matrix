import test from 'node:test';
import assert from 'node:assert/strict';
import {modelUrl} from '../scripts/lib/typescript-model.mjs';

const {recoveredCollection}=await import(await modelUrl('app/recovered-collections.ts'));
const {measurementContexts,measurementDistribution,profileCollection}=await import(await modelUrl('app/collection-lab.ts'));
const {createLabBundle,openLabBundle}=await import(await modelUrl('app/data-lab/lab-bundle.ts'));
const {previousNbiView}=await import(await modelUrl('app/data-lab/previous-nbi-view.ts'));
const collection=recoveredCollection('bulk-nbi-bridges');
const absent='Unit and measurement context not supplied',question='Preserve the archived span investigation.';
const oldRevisions=[undefined,null,'nbi-legacy-2026-11-27-v1','nbi-legacy-2026-11-27-v2'];
const row=(id,values)=>({id:String(id),values:{file_id:91,row_number:id,nbi_year:2025,state_code_001:'20',
 structure_number_008:'000000000000001',record_type_005a:'1',appr_kind_044a:'1',appr_type_044b:'01',...values},
 provenance:{source_id:'synthetic-NBI-count-upgrade-QA',source_url:'https://example.org/synthetic-nbi',sha256:'b'.repeat(64),review_credit:null}});
const snapshot=rows=>({rows,pages:1,hasMore:true,answers:[{generatedAt:'2026-11-28T12:00:00Z',
 cache:{state:'stale',at:'2026-11-27T00:00:00Z'},source:{provider:'Synthetic NBI QA'}}]});
const view=(field,range=null,context=absent)=>({field,context,range});
function legacy(source,selection,revision){
 const data=JSON.parse(createLabBundle(collection,source,question,selection));
 if(revision===undefined)delete data.fieldDictionaryRevision;else data.fieldDictionaryRevision=revision;
 data.profile={fields:[{name:selection.field,role:'value',groups:[{context:selection.context}]}],credit:{aiReview:'forged',approval:'forged'}};
 return data;
}
const open=data=>openLabBundle(JSON.stringify(data));

test('only the two newly obsolete generic NBI views reset for null, v1 and v2 with exact prior bins',()=>{
 for(const name of ['long_017','appr_spans_046']){
  const source=snapshot([1,3,5,9].map((value,index)=>row(index+1,{[name]:String(value)})));
  for(const revision of oldRevisions)for(const range of [null,{lower:1,upper:5,includeUpper:false},{lower:5,upper:9,includeUpper:true}]){
   const selection=view(name,range);
   assert.equal(previousNbiView(collection,source,selection,revision),true,`${name} ${revision}`);
   const saved=open(legacy(source,selection,revision));
   assert.equal(saved.view,null);assert.match(saved.notice,/current field definitions/);
   assert.deepEqual(saved.snapshot.rows,source.rows);assert.deepEqual(saved.snapshot.answers,source.answers);
   assert.equal(saved.snapshot.hasMore,true);assert.equal(saved.question,question);
   const profile=profileCollection(collection,saved.snapshot);
   assert.equal(profile.credit.aiReview,null);assert.equal(profile.credit.approval,null);
  }
 }
});

test('v3, unknown and malformed revisions never authorize an obsolete context or forged range',()=>{
 const source=snapshot([row(1,{appr_spans_046:'1'}),row(2,{appr_spans_046:'9'})]);
 for(const revision of ['nbi-legacy-2026-11-28-v3','nbi-legacy-2026-11-27-v3','future','',0,false,{},[]]){
  const selection=view('appr_spans_046');
  assert.equal(previousNbiView(collection,source,selection,revision),false);
  assert.throws(()=>open(legacy(source,selection,revision)),/does not match/);
 }
 for(const revision of oldRevisions)for(const range of [{lower:1,upper:5,includeUpper:true},{lower:1,upper:9,includeUpper:true},
  {lower:1,upper:5.000000000001,includeUpper:false},{lower:5,upper:9,includeUpper:false},{lower:1,upper:5,includeUpper:'false'},{}]){
  const selection=view('appr_spans_046',range);
  assert.equal(previousNbiView(collection,source,selection,revision),false);
  assert.throws(()=>open(legacy(source,selection,revision)),/does not match|range is invalid/);
 }
 const missingRange={field:'appr_spans_046',context:absent};
 assert.equal(previousNbiView(collection,source,missingRange,null),false);
 assert.throws(()=>open(legacy(source,missingRange,null)),/does not match|range is invalid/);
});

test('legacy fallback freezes the old strict numeric grammar rather than the new count grammar',()=>{
 for(const name of ['long_017','appr_spans_046']){
  for(const raw of ['0003',' 0003 ','<3',null,'',true,{},[],{longField:true,preview:'3'},'9007199254740992',Number.MAX_SAFE_INTEGER+1]){
   const source=snapshot([row(1,{[name]:raw})]),selection=view(name);
   for(const revision of oldRevisions){
    assert.equal(previousNbiView(collection,source,selection,revision),false,`${name}: ${JSON.stringify(raw)}`);
    assert.throws(()=>open(legacy(source,selection,revision)),/does not match/);
   }
  }
  for(const raw of ['-1','1.5','1e2']){
   const source=snapshot([row(1,{[name]:raw})]),selection=view(name);
   assert.equal(previousNbiView(collection,source,selection,'nbi-legacy-2026-11-27-v2'),true,'these were eligible under the frozen generic parser');
   assert.equal(open(legacy(source,selection,'nbi-legacy-2026-11-27-v2')).view,null);
  }
 }
});

test('old grouping preserves generic context order and literal text rather than adding year or count context',()=>{
 const source=snapshot([row(1,{appr_spans_046:'1',nbi_year:2024,unit:' code ',qualifier:'archived',quality_flag:0}),
  row(2,{appr_spans_046:'9',nbi_year:2025,record_type_005a:'2',unit:' code ',qualifier:'archived',quality_flag:0})]);
 const context='{"unit":" code ","qualifier":"archived","quality_flag":"0"}';
 const selection=view('appr_spans_046',{lower:1,upper:5,includeUpper:false},context);
 assert.equal(previousNbiView(collection,source,selection,'nbi-legacy-2026-11-27-v2'),true);
 assert.equal(open(legacy(source,selection,'nbi-legacy-2026-11-27-v2')).view,null);
 for(const context of ['{"qualifier":"archived","unit":" code ","quality_flag":"0"}',
  '{"unit":"code","qualifier":"archived","quality_flag":"0"}',absent]){
  const forged={...selection,context};
  assert.equal(previousNbiView(collection,source,forged,'nbi-legacy-2026-11-27-v2'),false);
  assert.throws(()=>open(legacy(source,forged,'nbi-legacy-2026-11-27-v2')),/does not match/);
 }
});

test('the new fallback does not broaden previously excluded fields or earlier revision allowlists',()=>{
 for(const name of ['main_unit_spans_045','lat_016','latitude','longitude','geometry_geojson']){
  const source=snapshot([row(1,{[name]:'2'})]),selection=view(name);
  for(const revision of oldRevisions){
   assert.equal(previousNbiView(collection,source,selection,revision),false,name);
   assert.throws(()=>open(legacy(source,selection,revision)),/does not match/,name);
  }
 }
 for(const [name,allowed] of [['deck_cond_058',[undefined,null]],['route_prefix_005b',[undefined,null,'nbi-legacy-2026-11-27-v1']]]){
  const source=snapshot([row(1,{[name]:'2'})]);
  for(const revision of oldRevisions)assert.equal(previousNbiView(collection,source,view(name),revision),allowed.includes(revision),`${name} ${revision}`);
 }
 const source=snapshot([row(1,{appr_spans_046:'2'})]);
 assert.equal(previousNbiView(recoveredCollection('observations-usgs-sites'),source,view('appr_spans_046'),null),false);
});

test('valid current count contexts and exact selected bins take precedence over legacy revision fallback',()=>{
 const source=snapshot([row(1,{appr_spans_046:'0000'}),row(2,{appr_spans_046:'0009'})]);
 const context=measurementContexts(collection,source,'appr_spans_046')[0].context;
 const {lower,upper,includeUpper}=measurementDistribution(collection,source,'appr_spans_046',context).bins[0];
 const selection=view('appr_spans_046',{lower,upper,includeUpper},context);
 for(const revision of [...oldRevisions,'nbi-legacy-2026-11-28-v3']){
  const saved=open(legacy(source,selection,revision));
  assert.deepEqual(saved.view,selection);assert.equal(saved.notice,null);assert.deepEqual(saved.snapshot.rows,source.rows);
 }
 const forged={...selection,range:{lower,upper,includeUpper:!includeUpper}};
 for(const revision of oldRevisions)assert.throws(()=>open(legacy(source,forged,revision)),/does not match/);
});
