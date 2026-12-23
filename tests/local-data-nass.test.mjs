import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nassWheat,nassWheatSql,nassValue,NASS_WHEAT_FILTERS,NASS_WHEAT_INDEX,NASS_WHEAT_MAX_RECORDS,KANSAS_COUNTY_FIPS} from '../scripts/local-data/nass.mjs';
import {KANSAS_COUNTIES} from '../app/labs/county-model.mjs';
import {DATASETS} from '../scripts/local-data/datasets.mjs';
import {plannedIndexes} from '../scripts/local-data/indexes.mjs';
import {createGateway} from '../scripts/local-data/gateway.mjs';
import {createLocalDataService} from '../server/local-data.mjs';
import {newSecret,decodeSecret,signRequest,signResponse,RESPONSE_SIGNATURE_HEADER} from '../scripts/home-inference/signature.mjs';

// Synthetic rows using the 39-column intake schema from sql_feed_nass.py.
// No network request or owner database is part of these controls.
const COLUMNS=('source_desc sector_desc group_desc commodity_desc class_desc prodn_practice_desc util_practice_desc statisticcat_desc '
 +'unit_desc short_desc domain_desc domaincat_desc agg_level_desc state_ansi state_fips_code state_alpha state_name asd_code '
 +'asd_desc county_ansi county_code county_name region_desc zip_5 watershed_code watershed_desc congr_district_code country_code '
 +'country_name location_desc year freq_desc begin_code end_code reference_period_desc week_ending load_time value cv_pct').split(' ');

function fixture(t,{path=':memory:',index=true}={}){
 const db=new DatabaseSync(path);t.after(()=>{try{db.close();}catch{}});
 db.exec(`CREATE TABLE kfm_nass_quickstats(file_id INTEGER NOT NULL,row_number INTEGER NOT NULL,
  ${COLUMNS.map(column=>`${column} ${column==='year'?'INTEGER':'TEXT'}`).join(',')},PRIMARY KEY(file_id,row_number));
  CREATE TABLE kfm_sql_sources(file_id INTEGER PRIMARY KEY,source_id TEXT,source_url TEXT,sha256 TEXT,state TEXT,receipt_json TEXT);
  CREATE TABLE kfm_storm_event_details(event_id TEXT);`);
 const source=db.prepare('INSERT INTO kfm_sql_sources VALUES(?,?,?,?,?,?)');
 for(const [file,digest] of [[1,'a'],[2,'b']])source.run(file,'usda-nass-quickstats',`https://www.nass.usda.gov/sites/default/files/datasets/qs.crops_2026110${file}.txt.gz`,digest.repeat(64),'complete',JSON.stringify({
  retrieved_at:`2026-11-0${file}T12:30:00Z`,last_modified:`2026-11-0${file}T06:00:00Z`,file_date:`2026110${file}`,source_path:'/private/owner/capture.gz',secret:'must-not-leak',
 }));
 const insert=db.prepare(`INSERT INTO kfm_nass_quickstats(file_id,row_number,${COLUMNS.join(',')}) VALUES(${Array(COLUMNS.length+2).fill('?').join(',')})`);
 let row=0;
 const add=(changes={})=>{
  const data={...Object.fromEntries(COLUMNS.map(column=>[column,''])),...NASS_WHEAT_FILTERS,
   state_ansi:'20',county_ansi:'009',county_code:'999',county_name:'BARTON',state_name:'KANSAS',year:2023,
   statisticcat_desc:'YIELD',unit_desc:'BU / ACRE',short_desc:'WHEAT, WINTER - YIELD, MEASURED IN BU / ACRE',
   load_time:'2024-02-23 12:00:00',value:'45.5',cv_pct:'2.1',file_id:1,row_number:++row,...changes};
  insert.run(data.file_id,data.row_number,...COLUMNS.map(column=>data[column]));return data;
 };
 const complete=(changes={})=>{
  add({...changes,statisticcat_desc:'YIELD',unit_desc:'BU / ACRE',value:'45.5'});
  add({...changes,statisticcat_desc:'AREA PLANTED',unit_desc:'ACRES',value:'100,000'});
  add({...changes,statisticcat_desc:'AREA HARVESTED',unit_desc:'ACRES',value:'90,000'});
 };
 if(index)db.exec(NASS_WHEAT_INDEX.sql);
 return {db,add,complete};
}
const read=(db,input={year:'2023',county:'20009'})=>nassWheat.run(db,nassWheat.parse(input));

test('NASS query accepts an exact Kansas county and one bounded harvest year only',()=>{
 assert.deepEqual(KANSAS_COUNTY_FIPS,KANSAS_COUNTIES.map(county=>county.fips));
 assert.equal(new Set(KANSAS_COUNTY_FIPS).size,105);
 assert.deepEqual(nassWheat.parse({year:'2023',county:'20009'}),{year:2023,county:'20009'});
 assert.deepEqual(nassWheat.parse({year:'1900'}),{year:1900,county:null});
 for(const input of [{},{year:'1899'},{year:'2101'},{year:'2023.5'},{year:'2023',county:'20000'},
  {year:'2023',county:'20002'},{year:'2023',county:'20211'},{year:'2023',county:'999'},
  {year:'2023',county:'21009'},{year:'2023',county:'Barton'},{year:'2023',limit:'1'},
  {year:'2023',county:"20009' OR 1=1"},{year:'2023',from:'2020'}])assert.throws(()=>nassWheat.parse(input),{code:'QUERY_INVALID'});
});

test('NASS numeric zero and all documented nonnumeric markers keep distinct meanings',()=>{
 assert.deepEqual(nassValue('0'),{reportedText:'0',value:0,status:'reported'});
 assert.equal(nassValue(' 12,300.5 ').value,12300.5);
 const markers={'(D)':'suppressed','(S)':'insufficient_reports','(NA)':'not_available','(X)':'not_applicable','(Z)':'below_half_unit'};
 for(const [raw,status] of Object.entries(markers))assert.deepEqual(nassValue(raw),{reportedText:raw,value:null,status});
 for(const raw of [null,undefined,'','   '])assert.equal(nassValue(raw).status,'unreported');
 for(const raw of ['1,00','1e3','12 acres','-1','NaN','Infinity','(unknown)','9007199254740992']){
  assert.equal(nassValue(raw).status,'invalid',raw);assert.equal(nassValue(raw).value,null,raw);
 }
});

test('only exact comparable winter wheat series enter the county response',t=>{
 const {db,add,complete}=fixture(t);complete();
 const excluded={source_desc:'CENSUS',sector_desc:'ANIMALS & PRODUCTS',group_desc:'OTHER CROPS',commodity_desc:'CORN',class_desc:'SPRING',
  prodn_practice_desc:'IRRIGATED',util_practice_desc:'SILAGE',domain_desc:'AREA',domaincat_desc:'1 TO 99 ACRES',agg_level_desc:'STATE',
  state_fips_code:'29',state_alpha:'MO',freq_desc:'MONTHLY',reference_period_desc:'JUN',unit_desc:'TONS / ACRE',statisticcat_desc:'PRODUCTION',
  county_ansi:'999',year:2022};
 for(const [key,value] of Object.entries(excluded))add({[key]:value,value:'999999'});
 add({county_ansi:'007',county_name:'BARBER',value:'12'});
 const answer=read(db),row=answer.rows[0];
 assert.equal(answer.total,1);assert.equal(answer.selectedYear,2023);assert.equal(answer.coverage.matchedRecords,3);
 assert.equal(row.countyFips,'20009');assert.equal(row.countyName,'BARTON');assert.equal(row.year,2023);
 assert.equal(row.status,'compatible');assert.equal(row.captureStatus,'single_capture');
 assert.equal(row.yieldBuPerAcre.value,45.5);assert.equal(row.yieldBuPerAcre.unit,'BU / ACRE');
 assert.equal(row.plantedAcres.value,100000);assert.equal(row.harvestedAcres.value,90000);
 assert.equal(row.plantedAcres.unit,'ACRES');assert.equal(row.harvestedAcres.unit,'ACRES');
 assert.deepEqual(answer.filters,NASS_WHEAT_FILTERS);
 // NASS county_code is not the canonical FIPS join: the fixture intentionally
 // differs from county_ansi, which identifies Barton correctly.
 assert.equal(row.yieldBuPerAcre.records[0].reportedText,'45.5');
});

test('a complete capture identity travels with every value without private receipt fields',t=>{
 const {db,complete}=fixture(t);complete();
 const answer=read(db),record=answer.rows[0].yieldBuPerAcre.records[0];
 assert.deepEqual(record.provenance,{sourceId:'usda-nass-quickstats',sourceUrl:'https://www.nass.usda.gov/sites/default/files/datasets/qs.crops_20261101.txt.gz',
  sha256:'a'.repeat(64),retrievedAt:'2026-11-01T12:30:00Z',modifiedAt:'2026-11-01T06:00:00Z',fileDate:'2026-11-01'});
 assert.equal(record.loadTime,'2024-02-23 12:00:00');assert.equal(record.cvPct,'2.1');
 assert.ok(!JSON.stringify(answer).includes('/private/'));assert.ok(!JSON.stringify(answer).includes('must-not-leak'));
});

test('malformed receipt dates remain unknown and HTTP last-modified dates are validated',t=>{
 const {db,add}=fixture(t);add();
 db.prepare('UPDATE kfm_sql_sources SET receipt_json=? WHERE file_id=1').run(JSON.stringify({
  retrieved_at:'2026-02-30T12:00:00Z',last_modified:'Sun, 01 Nov 2026 06:00:00 GMT',file_date:'20260230',
 }));
 let source=read(db).rows[0].yieldBuPerAcre.records[0].provenance;
 assert.equal(source.retrievedAt,null);assert.equal(source.fileDate,null);assert.equal(source.modifiedAt,'2026-11-01T06:00:00.000Z');
 db.prepare('UPDATE kfm_sql_sources SET receipt_json=? WHERE file_id=1').run(JSON.stringify({
  retrieved_at:'2026-11-01T24:00:00Z',last_modified:'Mon, 01 Nov 2026 06:00:00 GMT',file_date:'20261301',
 }));
 source=read(db).rows[0].yieldBuPerAcre.records[0].provenance;
 assert.equal(source.retrievedAt,null);assert.equal(source.fileDate,null);assert.equal(source.modifiedAt,null);
});

test('an existing blank-valued source record is unreported, not an absent record',t=>{
 const {db,add}=fixture(t);add({value:null});
 const row=read(db).rows[0];
 assert.equal(row.yieldBuPerAcre.status,'unreported');assert.equal(row.yieldBuPerAcre.records.length,1);
 assert.equal(row.yieldBuPerAcre.records[0].status,'unreported');assert.equal(row.yieldBuPerAcre.records[0].reportedText,null);
 assert.equal(row.plantedAcres.status,'missing');assert.equal(row.plantedAcres.records.length,0);
 assert.equal(row.status,'incomplete');
});

test('duplicate captures and conflicting rows never choose a winner or average',t=>{
 const {db,add,complete}=fixture(t);complete();
 add({file_id:2,value:'50'});
 const row=read(db).rows[0];
 assert.equal(row.status,'duplicate');assert.equal(row.captureStatus,'mixed_captures');
 assert.equal(row.yieldBuPerAcre.status,'duplicate');assert.equal(row.yieldBuPerAcre.value,null);
 assert.deepEqual(row.yieldBuPerAcre.records.map(record=>record.value),[45.5,50]);
 assert.deepEqual(row.yieldBuPerAcre.records.map(record=>record.provenance.sha256),['a'.repeat(64),'b'.repeat(64)]);
 // Even byte-equivalent numeric candidates remain two reported records.
 db.prepare('UPDATE kfm_nass_quickstats SET value=? WHERE file_id=2').run('45.5');
 assert.equal(read(db).rows[0].yieldBuPerAcre.status,'duplicate');
});

test('metrics split across captures remain incomplete even without duplicate cells',t=>{
 const {db,add}=fixture(t);
 add();add({file_id:2,statisticcat_desc:'AREA PLANTED',unit_desc:'ACRES',value:'100'});
 add({file_id:2,statisticcat_desc:'AREA HARVESTED',unit_desc:'ACRES',value:'90'});
 const row=read(db).rows[0];
 assert.equal(row.status,'incomplete');assert.equal(row.captureStatus,'mixed_captures');
 assert.equal(row.yieldBuPerAcre.status,'reported');
});

test('statewide coverage includes all 105 counties and never fills suppression or gaps with zero',t=>{
 const {db,add}=fixture(t);add({value:'0'});
 add({statisticcat_desc:'AREA PLANTED',unit_desc:'ACRES',value:'(D)'});
 add({county_ansi:'007',county_name:'BARBER',value:'(Z)'});
 const answer=read(db,{year:'2023'}),barton=answer.rows.find(row=>row.countyFips==='20009');
 assert.equal(answer.rows.length,105);assert.equal(answer.coverage.expectedCounties,105);assert.equal(answer.coverage.countiesWithRecords,2);
 assert.equal(answer.coverage.countyStatuses.missing,103);assert.equal(answer.coverage.countyStatuses.suppressed,1);
 assert.equal(barton.yieldBuPerAcre.value,0);assert.equal(barton.plantedAcres.value,null);assert.equal(barton.plantedAcres.status,'suppressed');
 assert.equal(barton.harvestedAcres.status,'missing');assert.deepEqual(barton.harvestedAcres.records,[]);
 assert.equal(answer.coverage.metrics.yieldBuPerAcre.reported,1);assert.equal(answer.coverage.metrics.yieldBuPerAcre.below_half_unit,1);
 const empty=read(db,{year:'2024',county:'20009'}).rows[0];
 assert.equal(empty.status,'missing');assert.equal(empty.yieldBuPerAcre.value,null);assert.equal(empty.countyName,null);
});

test('readiness refuses missing or incompatible schema/index and never creates an index',t=>{
 const {db,add}=fixture(t,{index:false});add();
 assert.throws(()=>read(db),{code:'DATASET_NOT_READY'});
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name=?").get(NASS_WHEAT_INDEX.name).n,0);
 db.exec(`CREATE INDEX ${NASS_WHEAT_INDEX.name} ON kfm_nass_quickstats(year)`);
 assert.throws(()=>read(db),{code:'DATASET_NOT_READY'});
 db.exec(`DROP INDEX ${NASS_WHEAT_INDEX.name}`);
 db.exec(NASS_WHEAT_INDEX.sql.replace("class_desc='WINTER'","class_desc='SPRING'"));
 assert.throws(()=>read(db),{code:'DATASET_NOT_READY'});
 db.exec(`DROP INDEX ${NASS_WHEAT_INDEX.name}`);db.exec(NASS_WHEAT_INDEX.sql);
 db.exec('ALTER TABLE kfm_nass_quickstats RENAME COLUMN cv_pct TO old_cv');
 assert.throws(()=>read(db),{code:'DATASET_NOT_READY'});
 const empty=new DatabaseSync(':memory:');t.after(()=>empty.close());
 assert.throws(()=>read(empty),{code:'DATASET_NOT_READY'});
});

test('unattributed or unfinished captures are refused rather than published as numeric evidence',t=>{
 const {db,add}=fixture(t);add({file_id:99});
 assert.throws(()=>read(db),{code:'DATASET_NOT_READY'});
 db.exec('DELETE FROM kfm_nass_quickstats');add();
 for(const [column,value] of [['state','incomplete'],['sha256','missing'],['source_id','other']]){
  const prior=db.prepare(`SELECT ${column} AS value FROM kfm_sql_sources WHERE file_id=1`).get().value;
  db.prepare(`UPDATE kfm_sql_sources SET ${column}=? WHERE file_id=1`).run(value);
  assert.throws(()=>read(db),{code:'DATASET_NOT_READY'});
  db.prepare(`UPDATE kfm_sql_sources SET ${column}=? WHERE file_id=1`).run(prior);
 }
});

test('the dedicated partial index bounds the query and requires an explicit index plan',t=>{
 const {db,complete}=fixture(t);complete();
 assert.equal(DATASETS.get('nass-wheat'),nassWheat);
 assert.ok(!plannedIndexes().get('observations')?.has(NASS_WHEAT_INDEX.name));
 assert.deepEqual(plannedIndexes(NASS_WHEAT_INDEX.name).get('observations').get(NASS_WHEAT_INDEX.name).datasets,['nass-wheat']);
 for(const input of [{year:'2023',county:'20009'},{year:'2023'}]){
  const query=nassWheatSql(nassWheat.parse(input));
  const plan=db.prepare('EXPLAIN QUERY PLAN '+query.sql).all(...query.params).map(row=>row.detail).join('\n');
  assert.match(plan,/SEARCH n USING INDEX kfm_nass_wheat_county_year_v1 \(year=\? AND county_ansi=\?\)/);
  assert.match(plan,/SEARCH s USING INTEGER PRIMARY KEY/);
  assert.ok(!plan.includes('SCAN n'));assert.ok(!plan.includes('USE TEMP B-TREE'));
 }
});

test('an overflowing duplicate scope refuses the whole answer, never a seemingly complete slice',t=>{
 const {db,add}=fixture(t);
 for(let i=0;i<NASS_WHEAT_MAX_RECORDS+1;i++)add();
 assert.throws(()=>read(db),{code:'DATASET_NOT_READY'});
});

test('the signed gateway preserves missing-versus-unavailable and leaves the fixture unchanged',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'kfm-nass-read-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const path=join(dir,'observations.sqlite'),{db,complete}=fixture(t,{path,index:false});complete();
 const secret=newSecret(),handle=createGateway({keyId:'gw',secret,databases:{observations:path}});
 const ask=input=>{
  const route='/v1/data/nass-wheat',body=JSON.stringify(input),headers=signRequest({keyId:'gw',secret,method:'POST',path:route,body});
  const reply=handle({method:'POST',path:route,headers,body});return {status:reply.status,body:JSON.parse(reply.body)};
 };
 assert.deepEqual(ask({year:'2023',county:'20009'}),{status:503,body:{gateway:'kfm-local-data/1',error:'DATASET_NOT_READY'}});
 assert.equal(ask({year:'2023',county:'20002'}).status,400);
 db.exec(NASS_WHEAT_INDEX.sql);
 const before=db.prepare('SELECT COUNT(*) AS rows,SUM(row_number) AS identity FROM kfm_nass_quickstats').get();
 const reply=ask({year:'2023',county:'20009'});assert.equal(reply.status,200);assert.equal(reply.body.rows[0].status,'compatible');
 const missing=ask({year:'2022',county:'20009'});assert.equal(missing.status,200);assert.equal(missing.body.rows[0].status,'missing');
 assert.deepEqual(db.prepare('SELECT COUNT(*) AS rows,SUM(row_number) AS identity FROM kfm_nass_quickstats').get(),before);
});

test('a new website talking to an older gateway reports unavailable, never fabricated empty coverage',async()=>{
 const secret=decodeSecret(newSecret()),workerSecret=decodeSecret(newSecret()),now=Date.now();
 const config={origin:'https://kansasfrontiermatrix.com',keyId:'gw',secret,worker:{keyId:'worker',secret:workerSecret}};
 const relay={lastSeen:now,handler:()=>new Response(null,{status:404}),submit:async({method,path,body})=>{
  const requestHeaders=signRequest({keyId:'gw',secret,method,path,body}),bytes=Buffer.from(JSON.stringify({gateway:'kfm-local-data/1',error:'ROUTE_NOT_FOUND'})),status=404;
  return {status,bytes,requestHeaders,headers:new Headers({'content-type':'application/json',[RESPONSE_SIGNATURE_HEADER]:signResponse({secret,requestHeaders,method,path,requestBody:body,status,body:bytes})})};
 }};
 const service=createLocalDataService({config,relay,clock:()=>now});
 const reply=await service.query(new Request(config.origin+'/api/local-data/nass-wheat?year=2023&county=20009'),'nass-wheat');
 assert.equal(reply.status,503);const body=await reply.json();assert.equal(body.reasonCode,'LOCAL_DATA_UNAVAILABLE');assert.equal('rows' in body,false);
});
