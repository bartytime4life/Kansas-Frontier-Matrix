import assert from 'node:assert/strict';
import test from 'node:test';
import {modelUrl} from '../scripts/lib/typescript-model.mjs';

const {recoveredCollection}=await import(await modelUrl('app/recovered-collections.ts'));
const {collectionMetadata}=await import(await modelUrl('app/collection-metadata.ts'));
const {documentedCode}=await import(await modelUrl('app/collection-field-dictionary.ts'));
const {measurementContexts,measurementDistribution,measurementLayer,profileCollection,storyBrief}=
 await import(await modelUrl('app/collection-lab.ts'));
const {createLabBundle,openLabBundle}=await import(await modelUrl('app/data-lab/lab-bundle.ts'));

const collection=recoveredCollection('bulk-nbi-bridges');
const fields=[
 {name:'degrees_skew_034',unit:'degree',meaning:/major variation/i},
 {name:'other_state_pcnt_098b',unit:'%',meaning:/full neighboring/i},
];
const row=(number,values)=>({
 id:String(number),
 values:{
  file_id:91,row_number:number,nbi_year:2025,record_type_005a:'1',other_state_code_098a:'129',
  geometry_geojson:'{"type":"Point","coordinates":[-96,39]}',...values,
 },
 provenance:{source_id:'synthetic-coded-nbi',source_url:'https://example.org/synthetic-nbi',sha256:'a'.repeat(64)},
});
const sample=rows=>({rows,pages:1,hasMore:false,answers:[{
 generatedAt:'2026-11-28T12:00:00Z',
 cache:{state:'stale',at:'2026-11-28T12:00:00Z'},
 source:{provider:'Synthetic NBI QA'},
}]});

test('eligible readings, code 99, invalid encoding and absence agree across the four measurement consumers',()=>{
 for(const {name,unit,meaning} of fields){
  const source=sample([
   ...['00','08',98,' 99 ',99,'99.0','999',-1,''].map((value,index)=>row(index+1,{[name]:value,unit:'m'})),
   row(10,{[name]:'99',nbi_year:2024}),
   row(11,{[name]:'11',geometry_geojson:null}),
  ]);
  const before=structuredClone(source);
  const field=profileCollection(collection,source).fields.find(field=>field.name===name);
  assert.equal(field.present,10);
  assert.equal(field.missing,1);
  assert.equal(field.numericCount,4);
  assert.equal(field.sourceCodeCount,3);
  assert.equal(field.invalidEncoding,3);
  const contexts=measurementContexts(collection,source,name);
  assert.equal(contexts.length,1);
  const [{context,count}]=contexts;
  assert.equal(count,4);
  assert.equal(JSON.parse(context).unit,unit);
  const bins=measurementDistribution(collection,source,name,context).bins;
  assert.deepEqual(bins.flatMap(bin=>bin.records.map(record=>record.value)).sort((a,b)=>a-b),[0,8,11,98]);
  assert.equal(field.groups[0].mean,29.25);
  const layer=measurementLayer(collection,source,name,context);
  assert.deepEqual(layer.features.map(feature=>feature.properties.value),[0,8,98]);
  assert.ok(layer.features.every(feature=>feature.properties.unit===unit));
  assert.deepEqual(layer.kfm.omitted,{otherContext:1,invalidEncoding:3,sourceCode:2,notNumeric:1,noUsableGeometry:1});
  assert.equal(layer.features.length+Object.values(layer.kfm.omitted).reduce((a,b)=>a+b,0),source.rows.length);
  const info=collectionMetadata(collection).fields.find(field=>field.name===name);
  assert.equal(info.codedInteger.digits,2);
  assert.match(info.codedInteger.nonMeasurementCodes['99'],meaning);
  assert.match(documentedCode(collection.id,name,'99'),meaning);
  assert.deepEqual(source,before);
 }
});

test('coded fields keep applicable comparison dimensions and unrelated fields can still record 99',()=>{
 const source=sample([
  row(1,{degrees_skew_034:'08',other_state_pcnt_098b:'25',main_unit_spans_045:'099'}),
  row(2,{degrees_skew_034:'09',other_state_pcnt_098b:'32',other_state_code_098a:'140'}),
  row(3,{degrees_skew_034:'10',other_state_pcnt_098b:'07',record_type_005a:'2',other_state_code_098a:null}),
  row(4,{degrees_skew_034:'11',other_state_pcnt_098b:'25',nbi_year:2024}),
 ]);
 const angle=measurementContexts(collection,source,'degrees_skew_034');
 assert.deepEqual(angle.map(group=>group.count),[2,1,1]);
 const share=measurementContexts(collection,source,'other_state_pcnt_098b');
 assert.deepEqual(share.map(group=>JSON.parse(group.context).other_state_code_098a),['129','140',null,'129']);
 const count=profileCollection(collection,source).fields.find(field=>field.name==='main_unit_spans_045');
 assert.equal(count.numericCount,1);
 assert.equal(count.groups[0].mean,99);
});

test('code-only records retain their definitions and counts in the brief and bundle',()=>{
 const source=sample([row(1,{degrees_skew_034:'99',other_state_pcnt_098b:'99'})]);
 const brief=storyBrief(collection,source,'Inspect legacy codes');
 assert.match(brief,/No eligible numeric measurements/);
 assert.match(brief,/degrees_skew_034: 1 special source codes excluded/);
 assert.match(brief,/other_state_pcnt_098b: 1 special source codes excluded/);
 assert.match(brief,/major variation across substructure units/);
 assert.match(brief,/full neighboring responsibility/);
 const bundle=JSON.parse(createLabBundle(collection,source,'Inspect legacy codes',null));
 assert.deepEqual(bundle.records,source.rows);
 assert.equal(bundle.profile.credit.aiReview,null);
 assert.deepEqual(openLabBundle(JSON.stringify(bundle)).snapshot.rows,source.rows);
});

test('legacy charts reset only for exact old contexts and bins, and current charts round trip',()=>{
 const oldContext='Unit and measurement context not supplied';
 const v4='nbi-legacy-2026-11-28-v4';
 for(const {name} of fields){
  // The old generic parser recognized 99 and 1, omitting the padded zero.
  const source=sample([row(1,{[name]:'99'}),row(2,{[name]:'1'}),row(3,{[name]:'00'})]);
  const oldView={field:name,context:oldContext,range:{lower:50,upper:99,includeUpper:true}};
  const old=JSON.parse(createLabBundle(collection,source,'Keep the original question',oldView));
  for(const revision of [null,'nbi-legacy-2026-11-27-v1','nbi-legacy-2026-11-27-v2','nbi-legacy-2026-11-28-v3']){
   const saved=openLabBundle(JSON.stringify({...old,fieldDictionaryRevision:revision}));
   assert.equal(saved.view,null);
   assert.match(saved.notice,/current field definitions/);
   assert.equal(saved.question,'Keep the original question');
   assert.deepEqual(saved.snapshot.rows,source.rows);
   assert.deepEqual(saved.snapshot.answers,source.answers);
   const forged={...old,fieldDictionaryRevision:revision,view:{...oldView,range:{...oldView.range,lower:49}}};
   assert.throws(()=>openLabBundle(JSON.stringify(forged)),/does not match/);
  }
  for(const revision of [v4,'future','',false]){
   assert.throws(()=>openLabBundle(JSON.stringify({...old,fieldDictionaryRevision:revision})),/does not match/);
  }
  const [{context}]=measurementContexts(collection,source,name);
  const [{lower,upper,includeUpper}]=measurementDistribution(collection,source,name,context).bins;
  const current={field:name,context,range:{lower,upper,includeUpper}};
  const saved=openLabBundle(createLabBundle(collection,source,'Keep the original question',current));
  assert.deepEqual(saved.view,current);
  assert.equal(saved.notice,null);
 }
});
