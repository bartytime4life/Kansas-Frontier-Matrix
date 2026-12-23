import test from 'node:test';import assert from 'node:assert/strict';
import {createResearchRecordsReader,parseRecordResearchQuery,projectArchivePage,projectRailPage,projectFossilPeriod,pbdbPeriodQuery,projectCretaceous,pbdbCretaceousQuery,projectSpecies,projectLiterature,gbifQuery,literatureQuery} from '../server/record-research.mjs';
import {SOURCE_STUDIES,RECORD_PAGE_LIMIT} from '../app/labs/source-studies.mjs';
import {validateResearchRead,verifyResearchProjection,filterResearchRows,researchRowsCsv} from '../app/labs/source-records/read-model.mjs';
const stamp='2026-12-06T22:00:00Z',hash='a'.repeat(64);
function page(study,values,{after=null,more=false,cache='fresh'}={}){const collection=SOURCE_STUDIES[study].collection;return {dataset:'recovered-observations',query:{collection,after,limit:RECORD_PAGE_LIMIT},collection,rows:values.map(v=>({values:v,provenance:{sha256:hash,source_url:'https://example.invalid/private-detail'}})),count:values.length,total:null,hasMore:more,nextCursor:more?'["file",2]':null,generatedAt:stamp,cache};}
const request=path=>new Request('https://kansasfrontiermatrix.com/api/research-records'+path);
test('bounded study request permits only registered IDs and one opaque cursor; no destinations or table fields',()=>{
 assert.deepEqual(parseRecordResearchQuery('?study=deep-time-column&after=%5B%22file%22%2C1%5D'),{study:'deep-time-column',after:'["file",1]'});
 for(const s of ['','?study=__proto__','?study=species&kingdom=other','?study=research-literature&topic=other','?study=species&kingdom=plants&kingdom=animals','?study=harvest&collection=users','?study=iron-horse&after='+encodeURIComponent('[{"table":"x"},1]'),'?study=iron-horse&url=https://example.com'])assert.equal(parseRecordResearchQuery(s),null,s);
});
test('archive projection binds collection, cursor and row count; keeps only named fields and real missing values',()=>{
 const raw=page('deep-time-column',[{max_ma:100,min_ma:90,early_interval:'Cretaceous',late_interval:null,n_occs:0,protected:true,lat:38,lng:-99,collector:'not carried',collection_no:42}],{more:true,cache:{state:'stale',at:stamp}}),result=projectArchivePage(raw,{study:'deep-time-column',after:null});
 assert.deepEqual(result.rows,[{early_interval:'Cretaceous',late_interval:null,max_ma:100,min_ma:90,n_occs:0}]);assert.equal(result.cache,'stale');assert.equal(result.cacheAt,stamp);assert.equal(result.loaded,1);assert.equal(result.nextCursor,'["file",2]');assert.match(result.projectionSha256,/^[a-f0-9]{64}$/);assert.doesNotMatch(JSON.stringify(result),/"collector"|"protected"|private-detail|collection_no|"lat"|"lng"/);assert.equal(validateResearchRead(result,'deep-time-column'),result);
 for(const change of [{collection:'other'},{count:2},{query:{collection:raw.collection,after:['other',1],limit:20}},{query:{collection:raw.collection,after:null,limit:50}},{generatedAt:'invalid'}])assert.throws(()=>projectArchivePage({...raw,...change},{study:'deep-time-column',after:null}));
 assert.throws(()=>validateResearchRead({...result,rows:[{...result.rows[0],coordinates:[1,2]}]},'deep-time-column'));
});
test('Cretaceous provider lens is a fixed Kansas interval lookup with validated age overlap and no localities',()=>{
 const u=new URL(pbdbCretaceousQuery());assert.equal(u.hostname,'paleobiodb.org');assert.equal(u.searchParams.get('state'),'Kansas');assert.equal(u.searchParams.get('interval'),'Cretaceous');assert.equal(u.searchParams.get('limit'),'20');
 const record={cc:'US',state:'Kansas',max_ma:100,min_ma:95,n_occs:0,early_interval:'Albian',formation:'Example formation',lng:-99,lat:38,collection_no:17};
 const result=projectCretaceous({records:[record]},stamp);assert.equal(result.rows.length,1);assert.equal(result.rows[0].n_occs,0);assert.equal(result.rows[0].late_interval,null);assert.doesNotMatch(JSON.stringify(result.rows),/"lat"|"lng"|collection_no/);assert.equal(validateResearchRead(result,'inland-sea'),result);assert.throws(()=>projectCretaceous({records:[{...record,state:'Colorado'}]},stamp));assert.throws(()=>projectCretaceous({records:[{...record,min_ma:null}]},stamp));assert.throws(()=>projectCretaceous({records:[{...record,max_ma:300,min_ma:280}]},stamp));assert.match(result.note,/does not prove a marine environment/);
});

test('rail queries are fixed to central Kansas, projected before delivery, and bounded to 500 offset',async()=>{
 const collection=SOURCE_STUDIES['iron-horse'].collection,bbox={west:-98.6,south:37.9,east:-97.1,north:39.3};
 const raw={dataset:'near-observations',collection,query:{collection,bbox,name:null,limit:20,offset:0},rows:[{values:{statenam:'Kansas',miles:0,in_op_by:1870,geometry_geojson:'not displayed'}},{values:{statenam:'Missouri',miles:12}}],count:2,total:2,totalCapped:false,generatedAt:stamp,cache:'fresh'};
 let seen;const reader=createResearchRecordsReader({archiveRead:async req=>{seen=new URL(req.url);return Response.json(raw);}});
 let res=await reader(request('?study=iron-horse'));assert.equal(res.status,200);assert.equal(seen.pathname,'/api/local-data/near-observations');assert.deepEqual(Object.fromEntries(seen.searchParams),{collection,bbox:'-98.6,37.9,-97.1,39.3',limit:'20',offset:'0'});
 const reply=await res.json();assert.equal(reply.loaded,2);assert.equal(reply.rows.length,1);assert.equal(reply.rows[0].miles,0);assert.equal(reply.rows[0].statenam,'Kansas');assert.doesNotMatch(JSON.stringify(reply.rows),/Missouri|geometry_geojson/);assert.equal(validateResearchRead(reply,'iron-horse'),reply);
 assert.throws(()=>projectRailPage({...raw,query:{...raw.query,bbox:{...bbox,west:-99}}},{study:'iron-horse',after:null}));
 assert.deepEqual(parseRecordResearchQuery('?study=iron-horse&after=20'),{study:'iron-horse',after:'20'});
 for(const bad of ['?study=iron-horse&collection=wrong','?study=iron-horse&bbox=-100,37,-99,39','?study=iron-horse&after=520','?study=iron-horse&after=13','?study=iron-horse&after=%5B1,2%5D'])assert.equal((await reader(request(bad))).status,400);
 const offline=createResearchRecordsReader({archiveRead:async()=>Response.json({}, {status:503})});res=await offline(request('?study=harvest'));assert.equal(res.status,503);assert.equal((await res.json()).state,'unavailable');
});
test('fossil period explorer only allows fixed Kansas period queries with matching source ages',async()=>{
 assert.deepEqual(parseRecordResearchQuery('?study=fossil-period&period=permian'),{study:'fossil-period',period:'permian'});
 for(const bad of ['?study=fossil-period&period=unknown','?study=fossil-period&period=cretaceous&period=permian','?study=fossil-period&state=MO'])assert.equal(parseRecordResearchQuery(bad),null);
 const record={cc:'US',state:'Kansas',max_ma:298.9,min_ma:290,n_occs:4,early_interval:'Asselian',lng:-96,lat:38};
 const selection={study:'fossil-period',period:'permian'},p=projectFossilPeriod({records:[record]},selection,stamp);
 assert.equal(validateResearchRead(p,'fossil-period','permian'),p);assert.equal(p.rows[0].max_ma,298.9);assert.throws(()=>projectFossilPeriod({records:[{...record,min_ma:100,max_ma:110}]},selection,stamp));
 assert.throws(()=>pbdbPeriodQuery('__proto__'));const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error('Unexpected archive')},fetcher:async url=>{assert.equal(url.searchParams.get('state'),'Kansas');assert.equal(url.searchParams.get('interval'),'Permian');return Response.json({records:[record]});},clock:()=>new Date(stamp)});
 assert.equal((await reader(request('?study=fossil-period&period=permian'))).status,200);
});
test('Inland Sea and the Cretaceous period share one exact provider projection with separate lens identities and limits',async()=>{
 let n=0,release;const hold=new Promise(resolve=>{release=resolve;});const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error()},clock:()=>new Date(stamp),fetcher:async url=>{n++;assert.equal(String(url),pbdbCretaceousQuery());await hold;return Response.json({records:[{cc:'US',state:'Kansas',max_ma:100,min_ma:95,formation:'Example formation',n_occs:0}]});}});
 const inland=reader(request('?study=inland-sea')),period=reader(request('?study=fossil-period&period=cretaceous'));release();const responses=await Promise.all([inland,period]);assert.ok(responses.every(r=>r.ok));const [a,b]=await Promise.all(responses.map(r=>r.json()));assert.equal(n,1);assert.equal(a.study,'inland-sea');assert.equal(a.selection,null);assert.equal(b.study,'fossil-period');assert.equal(b.selection,'cretaceous');assert.deepEqual(a.rows,b.rows);assert.equal(a.retrievedAt,b.retrievedAt);assert.notEqual(a.projectionSha256,b.projectionSha256);assert.match(a.note,/does not prove a marine environment/);assert.match(b.note,/not a census/);await verifyResearchProjection(validateResearchRead(a,'inland-sea'));await verifyResearchProjection(validateResearchRead(b,'fossil-period','cretaceous'));
 const reread=await(await reader(request('?study=inland-sea'))).json();assert.equal(reread.cache,'fresh');assert.equal(n,1);await verifyResearchProjection(reread);
});
test('GBIF queries are aggregate-only, with broad fixed kingdoms and honest zero versus missing facets',()=>{
 for(const k of ['plants','animals']){const u=new URL(gbifQuery(k));assert.equal(u.origin,'https://api.gbif.org');assert.equal(u.searchParams.get('limit'),'0');assert.equal(u.searchParams.get('stateProvince'),'Kansas');assert.ok(['1','6'].includes(u.searchParams.get('taxonKey')));}
 const raw={limit:0,results:[],count:8,facets:[{field:'YEAR',counts:[{name:'2024',count:8}]}]},query={kingdom:'plants'};let result=projectSpecies(raw,query,stamp);assert.equal(result.rows.length,6);assert.equal(result.rows[0].count,0);assert.equal(result.rows.find(r=>r.year===2024).count,8);assert.equal(validateResearchRead(result,'species','plants'),result);
 result=projectSpecies({...raw,count:9},query,stamp);assert.equal(result.rows[0].count,null);assert.throws(()=>projectSpecies({...raw,results:[{decimalLatitude:38}]},query,stamp));
});
test('literature lookup returns bibliography only, not arbitrary queries, abstracts or full text',()=>{
 const u=new URL(literatureQuery('prairie'));assert.equal(u.origin,'https://www.ebi.ac.uk');assert.equal(u.searchParams.get('resultType'),'lite');assert.match(u.searchParams.get('query'),/Konza Prairie/);assert.throws(()=>literatureQuery('unknown'));
 const result=projectLiterature({hitCount:20,resultList:{result:[{title:'Grassland ecology',pubYear:'2021',doi:'10.1234/example',pmid:'123',journalTitle:'Journal',abstractText:'not returned',fullText:'not returned'}]}},{topic:'prairie'},stamp);assert.equal(result.rows[0].title,'Grassland ecology');assert.doesNotMatch(JSON.stringify(result),/abstractText|fullText/);assert.equal(validateResearchRead(result,'research-literature','prairie'),result);
});
test('fixed provider reads coalesce, retain the source clock in cache, and refuse redirects',async()=>{
 let n=0,release;const fetcher=async(url,init)=>{n++;assert.equal(init.redirect,'manual');assert.equal(url.hostname,'api.gbif.org');await new Promise(resolve=>{release=resolve;});return Response.json({limit:0,results:[],count:0,facets:[{field:'YEAR',counts:[]}]});};const reader=createResearchRecordsReader({archiveRead:async()=>{throw Error('unexpected archive')},fetcher,clock:()=>new Date(stamp)});
 const a=reader(request('?study=species')),b=reader(request('?study=species'));release();const results=await Promise.all([a,b]);assert.equal(n,1);assert.ok(results.every(r=>r.ok));const cache=await(await reader(request('?study=species'))).json();assert.equal(cache.cache,'fresh');assert.equal(cache.retrievedAt,new Date(stamp).toISOString());assert.equal(n,1);
 const redirect=createResearchRecordsReader({archiveRead:async()=>{throw Error()},fetcher:async()=>new Response(null,{status:302,headers:{Location:'https://example.invalid'}})});assert.equal((await redirect(request('?study=species'))).status,503);
});
test('within-page filtering and CSV keep missing, zeros, source context and spreadsheet-safe strings',()=>{
 const r=projectArchivePage(page('harvest',[{commodity_desc:'WHEAT',value:0,year:2024},{commodity_desc:'=formula',value:null,year:2023}]),{study:'harvest',after:null});assert.equal(filterResearchRows(r.rows,'wheat 2024').length,1);const csv=researchRowsCsv(r,r.rows,SOURCE_STUDIES.harvest);assert.match(csv,/"0"/);assert.match(csv,/"'=formula"/);assert.match(csv,/Read projection SHA-256/);assert.ok(csv.includes(r.projectionSha256));
});
