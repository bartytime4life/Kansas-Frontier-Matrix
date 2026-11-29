import assert from 'node:assert/strict';
import test from 'node:test';
import {modelUrl} from '../scripts/lib/typescript-model.mjs';

const {recoveredCollection}=await import(await modelUrl('app/recovered-collections.ts'));
const {collectionMetadata}=await import(await modelUrl('app/collection-metadata.ts'));
const {profileCollection,measurementContexts,measurementDistribution,measurementLayer,storyBrief}=
 await import(await modelUrl('app/collection-lab.ts'));
const {createLabBundle,openLabBundle}=await import(await modelUrl('app/data-lab/lab-bundle.ts'));
const {previousNbiView}=await import(await modelUrl('app/data-lab/previous-nbi-view.ts'));

const collection=recoveredCollection('bulk-nbi-bridges');
const revision='nbi-legacy-2026-11-28-v5';
const [lanesOn,lanesUnder,adt,truckShare,forecast]=[
 'traffic_lanes_on_028a','traffic_lanes_und_028b','adt_029','percent_adt_truck_109','future_adt_114',
];
const fields=[
 [lanesOn,'lanes',2],[lanesUnder,'lanes',2],[adt,'vehicles/day',6],[truckShare,'%',2],[forecast,'vehicles/day',6],
];
const row=(id,values)=>({
 id:String(id),values:{
  file_id:90,row_number:id,nbi_year:2025,record_type_005a:'1',year_adt_030:'2015',year_of_future_adt_115:'2045',
  open_closed_posted_041:'A',functional_class_026:'01',service_on_042a:'1',service_und_042b:'1',
  geometry_geojson:'{"type":"Point","coordinates":[-96,39]}',...values,
 },
 provenance:{source_id:'synthetic-traffic',source_url:'https://example.org/synthetic-traffic',sha256:'a'.repeat(64)},
});
const sample=rows=>({rows,pages:1,answers:[{
 generatedAt:'2026-11-28T12:00:00Z',cache:{at:'2026-11-28T12:00:00Z',state:'stale'},source:{provider:'Synthetic traffic QA'},
}],hasMore:false});

test('all five traffic definitions interpret padded values and preserve true zero and valid 99',()=>{
 const metadata=collectionMetadata(collection);
 assert.equal(metadata.fieldDictionaryRevision,revision);
 for(const [name,unit,digits] of fields){
  const source=sample([row(1,{[name]:'0'.repeat(digits)}),row(2,{[name]:digits===2?'99':'000540'}),
   row(3,{[name]:'1'.repeat(digits+1)}),row(4,{[name]:'8.0'}),row(5,{[name]:'-1'}),row(6,{[name]:'',unit:'unrelated'})]);
  const original=structuredClone(source);
  const field=profileCollection(collection,source).fields.find(field=>field.name===name);
  const info=metadata.fields.find(field=>field.name===name);
  assert.equal(info.unit,unit);
  assert.equal((info.countEncoding??info.codedInteger).digits,digits);
  assert.ok(info.sources.includes('fhwa-nbi-coding-guide'));
  assert.equal(field.numericCount,2);
  assert.equal(field.invalidEncoding,3);
  assert.equal(field.missing,1);
  assert.equal(field.sourceCodeCount,0);
  const [{context,count}]=measurementContexts(collection,source,name);
  assert.equal(count,2);
  assert.equal(JSON.parse(context).unit,unit);
  const expected=[0,digits===2?99:540];
  const distribution=measurementDistribution(collection,source,name,context);
  assert.deepEqual(distribution.bins.flatMap(b=>b.records.map(r=>r.value)),expected);
  const layer=measurementLayer(collection,source,name,context);
  assert.deepEqual(layer.features.map(f=>f.properties.value),expected);
  assert.deepEqual(layer.kfm.omitted,{otherContext:0,notNumeric:1,invalidEncoding:3,sourceCode:0,noUsableGeometry:0});
  assert.deepEqual(source,original);
 }
});

test('traffic year, forecast year, service and archived operating context stay field-specific',()=>{
 const values={
  [lanesOn]:'02',[lanesUnder]:'04',[adt]:'000540',[truckShare]:'07',[forecast]:'001540',
 };
 const source=sample([
  row(1,values),row(2,{...values,year_adt_030:'2016',service_und_042b:'2'}),
  row(3,{...values,year_of_future_adt_115:'2050',open_closed_posted_041:'K',functional_class_026:'02'}),
  row(4,{...values,record_type_005a:'A',year_adt_030:null,year_of_future_adt_115:null}),
 ]);
 const [recorded,...rest]=measurementContexts(collection,source,adt).map(x=>JSON.parse(x.context));
 assert.equal(recorded.year_adt_030,'2015');
 assert.equal(recorded.year_of_future_adt_115,undefined);
 assert.equal(rest[0].year_adt_030,'2016');
 assert.equal(rest[1].open_closed_posted_041,'K');
 assert.equal(rest[2].year_adt_030,null);
 const future=measurementContexts(collection,source,forecast);
 assert.deepEqual(future.map(g=>[g.count,JSON.parse(g.context).year_of_future_adt_115]),[[2,'2045'],[1,'2050'],[1,null]]);
 assert.ok(future.every(g=>JSON.parse(g.context).year_adt_030===undefined));
 assert.deepEqual(measurementContexts(collection,source,lanesOn).map(g=>g.count),[3,1]);
 assert.deepEqual(measurementContexts(collection,source,lanesUnder).map(g=>g.count),[2,1,1]);
 const truck=measurementContexts(collection,source,truckShare);
 assert.equal(JSON.parse(truck[2].context).functional_class_026,'02');
 const brief=storyBrief(collection,source,'Explore the recorded traffic years');
 assert.match(brief,/pre-closure traffic count/);
 assert.match(brief,/Source forecast for the inventory route/);
 const futureLayer=measurementLayer(collection,source,forecast,future[0].context);
 assert.equal(futureLayer.features.length,2);
 assert.equal(futureLayer.kfm.omitted.otherContext,2);
 assert.match(futureLayer.kfm.fieldDefinition.definition,/Source forecast/);
 assert.ok(futureLayer.kfm.contextDefinitions.some(f=>f.name==='year_of_future_adt_115'));
});

test('legacy traffic charts reset only from a supported revision with their original exact context and bin',()=>{
 const oldRevisions=[undefined,null,'nbi-legacy-2026-11-27-v1','nbi-legacy-2026-11-27-v2','nbi-legacy-2026-11-28-v3','nbi-legacy-2026-11-28-v4'];
 for(const [name] of fields){
  const source=sample([row(1,{[name]:'1',unit:' legacy '}),row(2,{[name]:'9',unit:' legacy '}),row(3,{[name]:'01',unit:' legacy '})]);
  const view={field:name,context:'{"unit":" legacy "}',range:{lower:5,upper:9,includeUpper:true}};
  const raw=JSON.parse(createLabBundle(collection,source,'Preserve my investigation',view));
  for(const old of oldRevisions){
   const restored=openLabBundle(JSON.stringify({...raw,fieldDictionaryRevision:old}));
   assert.equal(restored.view,null);
   assert.match(restored.notice,/current field definitions/);
   assert.equal(restored.question,'Preserve my investigation');
   assert.deepEqual(restored.snapshot.rows,source.rows);
   assert.deepEqual(restored.snapshot.answers,source.answers);
   const range={...view.range,lower:4};
   assert.throws(()=>openLabBundle(JSON.stringify({...raw,fieldDictionaryRevision:old,view:{...view,range}})),/does not match/);
  }
  for(const bad of [revision,'future',false,'']){
   assert.throws(()=>openLabBundle(JSON.stringify({...raw,fieldDictionaryRevision:bad})),/does not match/);
  }
  const [{context}]=measurementContexts(collection,source,name);
  const {lower,upper,includeUpper}=measurementDistribution(collection,source,name,context).bins[0];
  const current={field:name,context,range:{lower,upper,includeUpper}};
  assert.deepEqual(openLabBundle(createLabBundle(collection,source,'Preserve my investigation',current)).view,current);
 }
 for(const name of ['degrees_skew_034','long_017','route_prefix_005b','deck_cond_058','structure_len_mt_049']){
  const source=sample([row(1,{[name]:'2'})]);
  assert.equal(previousNbiView(collection,source,{field:name,context:'Unit and measurement context not supplied',range:null},'nbi-legacy-2026-11-28-v4'),false);
 }
});
