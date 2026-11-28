import test from 'node:test';
import assert from 'node:assert/strict';
import {modelUrl} from '../scripts/lib/typescript-model.mjs';
import {componentHarness,findNode} from './component-harness.mjs';

const {recoveredCollection}=await import(await modelUrl('app/recovered-collections.ts'));
const metadata=await import(await modelUrl('app/collection-metadata.ts'));
const dictionary=await import(await modelUrl('app/collection-field-dictionary.ts'));
const lab=await import(await modelUrl('app/collection-lab.ts'));
const bundle=await import(await modelUrl('app/data-lab/lab-bundle.ts'));
const collection=recoveredCollection('bulk-nbi-bridges');
const main='main_unit_spans_045',approach='appr_spans_046';
const locations=['lat_016','long_017','latitude','longitude','geometry_geojson'];
const mainContext=['nbi_year','record_type_005a','structure_kind_043a','structure_type_043b'];
const approachContext=['nbi_year','record_type_005a','appr_kind_044a','appr_type_044b'];
const row=(id,values={})=>({id:String(id),values:{file_id:91,row_number:id,nbi_year:2025,state_code_001:'20',
 structure_number_008:'000000000000001',record_type_005a:'1',structure_kind_043a:'3',structure_type_043b:'02',
 appr_kind_044a:'1',appr_type_044b:'01',main_unit_spans_045:'003',appr_spans_046:'0001',
 lat_016:'38000000',long_017:'098000000',latitude:38,longitude:-98,
 geometry_geojson:'{"type":"Point","coordinates":[-98,38]}',...values},
 provenance:{source_id:'synthetic-NBI-count-QA',source_url:'https://example.org/synthetic-nbi',sha256:'b'.repeat(64),review_credit:null}});
const snapshot=rows=>({rows,pages:1,hasMore:true,answers:[{generatedAt:'2026-11-28T12:00:00Z',
 cache:{state:'stale',at:'2026-11-27T00:00:00Z'},source:{provider:'Synthetic NBI QA'}}]});
const field=(source,name)=>lab.profileCollection(collection,source).fields.find(field=>field.name===name);

test('NBI count and coordinate definitions expose source roles, bounded policies and separate count contexts',()=>{
 const info=metadata.collectionMetadata(collection);
 assert.equal(info.fieldDictionaryRevision,'nbi-legacy-2026-11-28-v5');
 assert.equal(info.fields.filter(field=>field.definition).length,103);
 for(const [name,digits,contextFields] of [[main,3,mainContext],[approach,4,approachContext]]){
  const definition=info.fields.find(field=>field.name===name);
  assert.equal(definition.role,'value');assert.equal(definition.roleBasis,'documented');
  assert.equal(definition.unit,'spans');assert.deepEqual(definition.countEncoding,{digits});
  assert.deepEqual(definition.contextFields,contextFields);
  assert.ok(definition.sources.every(id=>info.documentation.some(document=>document.id===id)));
 }
 for(const name of locations){
  const definition=info.fields.find(field=>field.name===name);
  assert.equal(definition.role,'location',name);assert.equal(definition.roleBasis,'documented',name);
  assert.equal(definition.countEncoding,null,name);assert.ok(definition.definition,name);
 }
 assert.equal(info.fields.find(field=>field.name==='latitude').sourceField,'lat_016');
 assert.equal(info.fields.find(field=>field.name==='longitude').sourceField,'long_017');
 assert.equal(dictionary.documentedField('observations-other',main),undefined);
 assert.equal(dictionary.recordedUnit(collection.id,main,{unit:'feet',method:'anything'}),'spans');
});

test('zero, padded integers and domain endpoints have identical eligibility in all four count consumers',()=>{
 for(const [name,cases] of [[main,[[0,0],['0',0],['000',0],['001',1],[' 005 ',5],[1e2,100],[999,999],['999',999]]],
  [approach,[[0,0],['0000',0],['0012',12],[' 42 ',42],[9999,9999],['9999',9999]]]]){
  const source=snapshot(cases.map(([raw],index)=>row(index+1,{[name]:raw}))),before=structuredClone(source);
  const profile=field(source,name),contexts=lab.measurementContexts(collection,source,name);
  assert.equal(profile.numericCount,cases.length,name);assert.equal(profile.invalidEncoding,0,name);
  assert.equal(profile.groups.length,1,name);assert.equal(profile.groups[0].min,0,name);
  assert.equal(profile.groups[0].max,Math.max(...cases.map(([,value])=>value)),name);
  assert.equal(profile.groups[0].mean,cases.reduce((sum,[,value])=>sum+value/cases.length,0),name);
  assert.deepEqual(contexts,[{context:profile.groups[0].context,count:cases.length}],name);
  const distribution=lab.measurementDistribution(collection,source,name,contexts[0].context);
  assert.equal(distribution.count,cases.length,name);
  assert.deepEqual(distribution.bins.flatMap(bin=>bin.records).sort((a,b)=>Number(a.id)-Number(b.id)).map(record=>record.value),cases.map(([,value])=>value),name);
  const layer=lab.measurementLayer(collection,source,name,contexts[0].context);
  assert.deepEqual(layer.features.map(feature=>feature.properties.value),cases.map(([,value])=>value),name);
  assert.ok(layer.features.every(feature=>feature.properties.unit==='spans'),name);
  assert.deepEqual(layer.kfm.omitted,{otherContext:0,notNumeric:0,invalidEncoding:0,sourceCode:0,noUsableGeometry:0},name);
  assert.deepEqual(source,before,'interpreting source count text must not rewrite it');
 }
});

test('invalid count encodings are excluded separately from missing values and unavailable previews',()=>{
 for(const [name,overflow,paddedOverflow] of [[main,1000,'0000'],[approach,10000,'00000']]){
  const invalid=[-1,0.5,overflow,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER+1,NaN,Infinity,
   '-1','+1','1.0','1e2','0x10','1,000',paddedOverflow,String(overflow),true,{},[],{value:2}];
  const source=snapshot([row('valid',{[name]:'0'}),...invalid.map((raw,index)=>row(index+1,{[name]:raw})),
   ...[null,undefined,'',' \t '].map((raw,index)=>row('missing-'+index,{[name]:raw})),
   row('preview',{[name]:{longField:true,preview:'002'}})]),before=structuredClone(source);
  const profile=field(source,name),context=profile.groups[0].context;
  assert.equal(profile.numericCount,1,name);assert.equal(profile.invalidEncoding,invalid.length,name);
  assert.equal(profile.missing,4,name);assert.equal(profile.longFields,1,name);
  assert.deepEqual(lab.measurementContexts(collection,source,name),[{context,count:1}],name);
  assert.equal(lab.measurementDistribution(collection,source,name,context).count,1,name);
  const layer=lab.measurementLayer(collection,source,name,context);
  assert.equal(layer.features.length,1,name);assert.equal(layer.kfm.omitted.invalidEncoding,invalid.length,name);
  assert.equal(layer.kfm.omitted.notNumeric,5,name);assert.equal(layer.kfm.omitted.noUsableGeometry,0,name);
  assert.deepEqual(source,before);
 }
 const ordinary=snapshot([row(1,{structure_len_mt_049:'002'}),row(2,{structure_len_mt_049:'2'}),row(3,{structure_len_mt_049:'1e2'})]);
 const physical=field(ordinary,'structure_len_mt_049');
 assert.equal(physical.numericCount,2,'undocumented physical fields retain the existing strict numeric parser');
 assert.equal(physical.invalidEncoding,0,'count encoding is not applied to other fields');
});

test('span contexts separate archive, route relationship and the appropriate material/type without stray unit inference',()=>{
 const changes=[{}, {nbi_year:2024},{record_type_005a:'2'},{structure_kind_043a:'4'},{structure_type_043b:'03'},
  {appr_kind_044a:'2'},{appr_type_044b:'02'}, {unit:'ft',unit_of_measure:'m',parameter:'unrelated',method:'factor',qualifier:'estimated'}];
 const source=snapshot(changes.map((values,index)=>row(index+1,values)));
 for(const [name,dimensions] of [[main,mainContext],[approach,approachContext]]){
  const contexts=lab.measurementContexts(collection,source,name);
  assert.equal(contexts.length,5,name);assert.equal(contexts[0].count,4,name);
  for(const group of contexts){
   const parsed=JSON.parse(group.context);
   assert.deepEqual(Object.keys(parsed),['unit',...dimensions]);assert.equal(parsed.unit,'spans');
  }
 }
 const missing=snapshot([row(1,{nbi_year:undefined,record_type_005a:null,structure_kind_043a:{code:'3'},structure_type_043b:' '})]);
 const context=lab.measurementContexts(collection,missing,main)[0].context;
 assert.deepEqual(JSON.parse(context),{unit:'spans',nbi_year:null,record_type_005a:null,structure_kind_043a:null,structure_type_043b:null});
 assert.equal(lab.measurementDistribution(collection,missing,main,context).count,1);
});

test('count layer omissions are disjoint and retain context precedence plus source provenance',()=>{
 const source=snapshot([row('zero',{[main]:'000'}),row('geometry',{[main]:'007',geometry_geojson:null}),
  row('exponent',{[main]:'1e2'}),row('object',{[main]:{},geometry_geojson:null}),row('missing',{[main]:null}),
  row('other-valid',{[main]:'004',nbi_year:2024}),row('other-invalid',{[main]:'1.5',nbi_year:2024})]);
 const context=lab.measurementContexts(collection,source,main)[0].context;
 const layer=lab.measurementLayer(collection,source,main,context);
 assert.deepEqual(layer.kfm.omitted,{otherContext:2,notNumeric:1,invalidEncoding:2,sourceCode:0,noUsableGeometry:1});
 assert.equal(layer.features.length+Object.values(layer.kfm.omitted).reduce((a,b)=>a+b,0),source.rows.length);
 assert.equal(layer.features[0].id,'zero');assert.equal(layer.features[0].properties.value,0);
 assert.equal(layer.features[0].properties.source_sha256,'b'.repeat(64));
 assert.deepEqual(layer.kfm.contextDefinitions.map(field=>field.name).sort(),[...mainContext].sort());
 assert.equal(layer.kfm.fieldDefinition.countEncoding.digits,3);
 assert.equal(layer.kfm.reviewCredit,null);assert.equal(layer.kfm.approval,null);
});

test('packed and derived coordinates remain location metadata with no measurement summaries or layers',()=>{
 const source=snapshot([row(1),row(2,{lat_016:'00000000',long_017:'000000000',latitude:0,longitude:0})]),before=structuredClone(source);
 for(const name of locations){
  const profile=field(source,name);assert.equal(profile.role,'location',name);
  assert.equal(profile.numericCount,0,name);assert.deepEqual(profile.groups,[],name);
  assert.deepEqual(lab.measurementContexts(collection,source,name),[],name);
  assert.deepEqual(lab.measurementDistribution(collection,source,name,'Unit and measurement context not supplied'),{count:0,bins:[]},name);
  assert.throws(()=>lab.measurementLayer(collection,source,name,'anything'),/measurement field/,name);
 }
 assert.deepEqual(source,before,'no source DMS conversion or coordinate repair is performed');
});

test('brief and bundle preserve literal counts, all present coordinate definitions, receipts and honest review credit',()=>{
 const source=snapshot([row(1,{[main]:'000',[approach]:'0000'}),row(2,{[main]:'1e2',[approach]:'0007'})]);
 const before=structuredClone(source),context=lab.measurementContexts(collection,source,main)[0].context;
 const selection={field:main,context,range:{lower:0,upper:0,includeUpper:true}};
 const text=bundle.createLabBundle(collection,source,'Compare recorded spans without counting unique bridges.',selection),saved=JSON.parse(text);
 const reopened=bundle.openLabBundle(text);
 assert.deepEqual(reopened.snapshot.rows,source.rows);assert.deepEqual(reopened.snapshot.answers,source.answers);
 assert.deepEqual(reopened.view,selection);assert.equal(reopened.notice,null);
 assert.equal(saved.fieldDictionaryRevision,'nbi-legacy-2026-11-28-v5');
 assert.equal(saved.profile.credit.aiReview,null);assert.equal(saved.profile.credit.approval,null);
 for(const name of [main,approach,...locations])assert.match(saved.brief,new RegExp(`^- ${name}: `,'m'));
 assert.match(saved.brief,/1 present values excluded.*documented integer encoding/);
 assert.match(saved.brief,/not unique bridge totals|Rows are not unique bridges/);
 assert.match(saved.brief,/No AI review or approval/);assert.deepEqual(source,before);
});

test('the actual measurement picker labels and searches missing declared count context without throwing',async t=>{
 const source=snapshot([row(1,{nbi_year:null,record_type_005a:null,structure_kind_043a:null,structure_type_043b:null})]);
 const harness=await componentHarness('app/data-lab/measurement-explorer.tsx',{
  '../collection-metadata':metadata,'../collection-field-dictionary':dictionary,'../collection-lab':lab,
  './lab-bundle':bundle,'./lab.module.css':{default:{}},
 });
 t.after(()=>harness.dispose());
 const props={collection,snapshot:source,fields:[field(source,main)],busy:false,save(){},view:null,onViewChange(){}};
 let tree=harness.render(harness.exports.default,props);
 const select=()=>findNode(tree,node=>node.type==='select'&&node.props['aria-describedby']==='measurement-context-matches');
 const label=JSON.stringify(select().props.children);
 assert.match(label,/Unit: spans/);assert.match(label,/Archive year: Not supplied/);assert.match(label,/Main structure material\/design: Not supplied/);
 findNode(tree,node=>node.type==='input'&&node.props.type==='search').props.onChange({target:{value:'not supplied'}});
 tree=harness.render(harness.exports.default,props);
 assert.equal(select().props.children.length,1);assert.match(JSON.stringify(tree),/1 of 1 contexts match/);
});
