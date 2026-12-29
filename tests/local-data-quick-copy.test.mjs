import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,existsSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {refreshQuickCopy,quickFile,quickReady,quickNamesReady,refreshQuickNames,quickSites,READINGS_BEHIND,READINGS_SINCE} from '../scripts/local-data/quick-copy.mjs';
import {usgsStreamflowSites,nwsAlerts} from '../scripts/local-data/water.mjs';
import {ghcnDaily} from '../scripts/local-data/weather.mjs';
import {nearBulk,NEAR_COLLECTIONS} from '../scripts/local-data/near.mjs';

const J=k=>`json_extract(feature_json,'$.${k}')`;
const SCHEMA=`CREATE TABLE kfm_sql_sources(file_id INTEGER PRIMARY KEY,source_id TEXT NOT NULL,source_url TEXT,sha256 TEXT,source_path TEXT);
 CREATE INDEX kfm_sql_sources_source_file ON kfm_sql_sources(source_id,file_id);
 CREATE TABLE kfm_environmental_features(source_id TEXT NOT NULL,feature_sha256 TEXT NOT NULL,feature_id TEXT,feature_json TEXT NOT NULL,PRIMARY KEY(source_id,feature_sha256)) WITHOUT ROWID;
 CREATE INDEX kfm_environmental_usgs_site_minute_cover ON kfm_environmental_features(${J('properties.monitoring_location_id')},substr(${J('properties.time')},1,16),${J('properties.time')},${J('properties.parameter_code')},${J('geometry')},feature_json) WHERE source_id='usgs-streamflow';`;
const LOOKUP=`CREATE TABLE kfm_usgs_streamflow_lookup(feature_sha256 TEXT PRIMARY KEY NOT NULL,feature_json TEXT NOT NULL,
  site GENERATED ALWAYS AS (${J('properties.monitoring_location_id')}) STORED,observed_at GENERATED ALWAYS AS (${J('properties.time')}) STORED,
  parameter_code GENERATED ALWAYS AS (${J('properties.parameter_code')}) STORED,geometry GENERATED ALWAYS AS (${J('geometry')}) STORED);
 CREATE INDEX kfm_usgs_streamflow_site_time ON kfm_usgs_streamflow_lookup(site,substr(observed_at,1,16),observed_at,parameter_code,geometry);
 CREATE TRIGGER lookup_insert AFTER INSERT ON kfm_environmental_features WHEN NEW.source_id='usgs-streamflow' BEGIN
  INSERT INTO kfm_usgs_streamflow_lookup(feature_sha256,feature_json) VALUES(NEW.feature_sha256,NEW.feature_json);END;`;
const reading=(site,time,code,lon=-97)=>JSON.stringify({properties:{monitoring_location_id:site,time,parameter_code:code,value:'1'},geometry:{type:'Point',coordinates:[lon,38]}});
const alert=(event,sent)=>JSON.stringify({properties:{event,sent,areaDesc:'Reno'},geometry:null});

function setup(t,{lookup=true}={}){
 const directory=mkdtempSync(join(tmpdir(),'kfm-quick-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const source=join(directory,'observations.sqlite'),db=new DatabaseSync(source);t.after(()=>{try{db.close();}catch{}});
 db.exec('PRAGMA journal_mode=WAL;'+SCHEMA+(lookup?LOOKUP:''));
 let file=0,n=0;
 const capture=(id,bodies)=>{db.exec('BEGIN');db.prepare('INSERT INTO kfm_sql_sources VALUES(?,?,?,?,?)').run(++file,id,'https://example.org','h'+file,'/p');
  for(const body of bodies)db.prepare('INSERT INTO kfm_environmental_features VALUES(?,?,?,?)').run(id,String(++n*7919%10007).padStart(6,'0'),'f'+n,body);db.exec('COMMIT');};
 capture('usgs-streamflow',[reading('USGS-07144006','2026-01-02T00:00:00+00:00','00060'),reading('USGS-07144006','2026-01-01T00:00:00+00:00','00065'),reading('USGS-07144007','2026-01-01T00:00:00+00:00','00060')]);
 capture('nws-alerts',[alert('Fog','2026-01-01T00:00:00'),alert('Wind','2026-01-02T00:00:00'),alert('Fog','2026-01-02T00:00:00')]);
 const target=quickFile(directory,'observations'),refresh=()=>refreshQuickCopy({database:'observations',source,target});
 const attached=()=>{const c=new DatabaseSync(source,{readOnly:true});t.after(()=>{try{c.close();}catch{}});c.prepare('ATTACH ? AS quick').run(target);return c;};
 const plain=()=>{const c=new DatabaseSync(source,{readOnly:true});t.after(()=>{try{c.close();}catch{}});return c;};
 return {directory,source,target,db,capture,refresh,attached,plain};
}
const ask=(dataset,db,input={})=>dataset.run(db,dataset.parse(input),{cache:new Map()});
const same=(s,dataset,input)=>{const plain=ask(dataset,s.plain(),input);if(!input.offset&&input.event!=='none')assert.ok(plain.rows.length);assert.deepEqual(ask(dataset,s.attached(),input),plain);};

test('copied river sites and alerts answer exactly as the pipeline database does, page by page',t=>{
 const s=setup(t);assert.deepEqual(s.refresh().built,['usgs-streamflow','nws-alerts']);
 assert.ok(quickSites(s.attached()));assert.ok(quickReady(s.attached(),'observations','nws-alerts'));
 for(const input of [{},{limit:'1'},{limit:'1',offset:'1'},{offset:'9'}])same(s,usgsStreamflowSites,input);
 for(const input of [{},{event:'Fog'},{area:'reno',limit:'1',offset:'1'},{event:'none'}])same(s,nwsAlerts,input);
 assert.equal(s.refresh().event,'quick_copy_current');
});

test('readings that arrive after the copy are in the very next answer; changed alerts wait for no copy',t=>{
 const s=setup(t);s.refresh();
 s.capture('usgs-streamflow',[reading('USGS-07144006','2026-01-03T00:00:00+00:00','00010',-96),reading('USGS-07144006','2025-12-31T00:00:00+00:00','00060'),reading('USGS-07144005','2026-01-03T00:00:00+00:00','00060')]);
 s.capture('nws-alerts',[alert('Tornado','2026-01-03T00:00:00')]);
 assert.ok(quickSites(s.attached()));assert.equal(quickReady(s.attached(),'observations','nws-alerts'),false);
 assert.match(s.plain().prepare('EXPLAIN QUERY PLAN '+READINGS_SINCE).all(1)[0].detail,/USING INTEGER PRIMARY KEY \(rowid>\?\)/);
 for(const input of [{},{limit:'1',offset:'1'}]){same(s,usgsStreamflowSites,input);same(s,nwsAlerts,input);}
 assert.equal(ask(usgsStreamflowSites,s.attached()).rows.find(r=>r.site==='USGS-07144006').readings,4);
 // Only the part that changed is copied again.
 assert.deepEqual(s.refresh().built,['nws-alerts']);same(s,nwsAlerts,{});same(s,usgsStreamflowSites,{});
});

test('river summaries are rebuilt after enough new readings, and when the last copied reading is gone',t=>{
 const s=setup(t);s.refresh();
 s.capture('usgs-streamflow',Array.from({length:READINGS_BEHIND},(_,i)=>reading('USGS-0714400'+i%9,new Date(1.8e12+i*6e4).toISOString(),'00060')));
 assert.deepEqual(s.refresh().built,['usgs-streamflow']);same(s,usgsStreamflowSites,{});
 s.db.exec('DELETE FROM kfm_usgs_streamflow_lookup WHERE rowid=(SELECT MAX(rowid) FROM kfm_usgs_streamflow_lookup)');
 assert.equal(quickSites(s.attached()),null);
 assert.deepEqual(s.refresh().built,['usgs-streamflow']);
});

test('without the pipeline\'s reading lookup, or a readable copy, questions read the pipeline database',t=>{
 const s=setup(t,{lookup:false});assert.deepEqual(s.refresh().built,['nws-alerts']);
 assert.equal(quickSites(s.attached()),null);same(s,usgsStreamflowSites,{});
 writeFileSync(s.target,'not a database');
 assert.deepEqual(s.refresh().built,['nws-alerts']);same(s,nwsAlerts,{});
 assert.equal(existsSync(s.target+'.partial'),false);assert.ok(statSync(s.target).size>0);
});

test('a copied map index finds the same records, and is set aside once the pipeline updates its own',t=>{
 const directory=mkdtempSync(join(tmpdir(),'kfm-quick-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const c=NEAR_COLLECTIONS.find(c=>c.database==='bulk'&&c.nameColumn),source=join(directory,'bulk.sqlite'),db=new DatabaseSync(source);t.after(()=>db.close());
 db.exec(`PRAGMA journal_mode=WAL;CREATE TABLE "${c.table}"(${c.columns.map(k=>`"${k}" ${c.keys.includes(k)?'INTEGER NOT NULL':'TEXT'}`).join(',')},PRIMARY KEY(${c.keys.join(',')}));
  CREATE TABLE kfm_sql_sources(file_id INTEGER PRIMARY KEY,source_id TEXT,source_url TEXT,sha256 TEXT,source_path TEXT);INSERT INTO kfm_sql_sources VALUES(1,'x','https://example.org','h','/p');
  CREATE VIRTUAL TABLE "${c.table}_rtree" USING rtree(id,min_lon,max_lon,min_lat,max_lat);
  CREATE TABLE kfm_spatial_index(table_name TEXT PRIMARY KEY,file_ids_json TEXT NOT NULL,max_file_id INTEGER,entries INTEGER NOT NULL,updated_at TEXT NOT NULL) WITHOUT ROWID;`);
 const add=(row,lon,lat)=>{db.prepare(`INSERT INTO "${c.table}"(file_id,row_number,"${c.nameColumn}") VALUES(1,?,?)`).run(row,'Place '+row);
  db.prepare(`INSERT INTO "${c.table}_rtree" VALUES(?,?,?,?,?)`).run((1n<<32n)|BigInt(row),lon,lon,lat,lat);};
 for(let i=1;i<=400;i++)add(i,-100+i/100,37+(i%40)/20);
 db.prepare('INSERT INTO kfm_spatial_index VALUES(?,?,1,400,?)').run(c.table,'[1]','2026-01-01');
 const target=quickFile(directory,'bulk'),refresh=()=>refreshQuickCopy({database:'bulk',source,target});
 assert.deepEqual(refresh().built,[c.table]);
 const compare=ready=>{const quick=new DatabaseSync(source,{readOnly:true}),plain=new DatabaseSync(source,{readOnly:true});
  try{quick.prepare('ATTACH ? AS quick').run(target);assert.equal(quickReady(quick,'bulk',c.table),ready);
   for(const input of [{bbox:'-99,37,-97,39'},{bbox:'-99,37,-97,39',limit:'5',offset:'7'},{bbox:'-99,37,-97,39',name:'place 2'},{bbox:'-90,37,-89,38'}])
    assert.deepEqual(ask(nearBulk,quick,{collection:c.id,...input}),ask(nearBulk,plain,{collection:c.id,...input}));
  }finally{quick.close();plain.close();}};
 compare(true);
 add(401,-98,38);db.exec(`UPDATE kfm_spatial_index SET entries=401,updated_at='2026-01-02'`);
 compare(false);assert.deepEqual(refresh().built,[c.table]);compare(true);assert.equal(refresh().event,'quick_copy_current');
 // Names arrive in pieces: a search is right before, during and after, and each file is read once.
 const names=options=>refreshQuickNames({source,target,...options});
 const ready=()=>{const q=new DatabaseSync(source,{readOnly:true});try{q.prepare('ATTACH ? AS quick').run(target);return quickNamesReady(q,c.table);}finally{q.close();}};
 names({budget:0});assert.equal(ready(),false);compare(true);
 assert.deepEqual(names({chunk:50}),{event:'quick_names_added',added:401,tablesLeft:0});assert.equal(ready(),true);compare(true);
 assert.equal(names().event,'quick_names_current');
 db.exec(`INSERT INTO kfm_sql_sources VALUES(2,'x','https://example.org/2','h2','/p2');INSERT INTO "${c.table}"(file_id,row_number,"${c.nameColumn}") VALUES(2,1,'Place 2000')`);
 db.prepare(`INSERT INTO "${c.table}_rtree" VALUES(?,?,?,?,?)`).run((2n<<32n)|1n,-98,-98,38,38);
 db.exec(`UPDATE kfm_spatial_index SET file_ids_json='[1,2]',max_file_id=2,entries=402,updated_at='2026-01-03'`);
 refresh();assert.equal(ready(),false);compare(true);
 assert.equal(names().added,1);assert.equal(ready(),true);compare(true);
 db.exec(`DELETE FROM "${c.table}" WHERE file_id=1;DELETE FROM "${c.table}_rtree" WHERE id<(2<<32);UPDATE kfm_spatial_index SET file_ids_json='[2]',entries=1,updated_at='2026-01-04'`);
 refresh();assert.equal(names().added,0);assert.equal(ready(),true);compare(true);
});

test('station values, totals and pages match one merged query over the archive and its updates, with and without the copy',t=>{
 const directory=mkdtempSync(join(tmpdir(),'kfm-quick-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const source=join(directory,'observations.sqlite'),db=new DatabaseSync(source);t.after(()=>db.close());
 const values='raw_value INTEGER NOT NULL,measurement_flag TEXT NOT NULL,quality_flag TEXT NOT NULL,source_flag TEXT NOT NULL,observation_time TEXT NOT NULL';
 db.exec(`PRAGMA journal_mode=WAL;${SCHEMA}ALTER TABLE kfm_sql_sources ADD COLUMN imported_rows INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE kfm_ghcnd_daily(file_id INTEGER NOT NULL,row_number INTEGER NOT NULL,observation_day INTEGER NOT NULL,element TEXT NOT NULL,${values},PRIMARY KEY(file_id,observation_day,element,row_number)) WITHOUT ROWID;
  CREATE INDEX kfm_ghcnd_daily_file_day ON kfm_ghcnd_daily(file_id,observation_day);
  CREATE TABLE kfm_ghcnd_daily_revisions(station_id TEXT NOT NULL,observation_day INTEGER NOT NULL,element TEXT NOT NULL,file_id INTEGER NOT NULL,row_number INTEGER NOT NULL,action TEXT NOT NULL,${values},PRIMARY KEY(station_id,observation_day,element,file_id,row_number)) WITHOUT ROWID;`);
 let seed=7;const random=n=>(seed=seed*48271%2147483647)%n,elements=['PRCP','SNOW','TMAX','TMIN'],day=(from,span)=>(from+random(span))*10000+(1+random(12))*100+1+random(28);
 const stations=['USC00140001','USC00140002','USC00140003'];
 stations.slice(0,2).forEach((station,i)=>{
  let n=0;const seen=new Set();
  // The second station's file holds a few days twice, as a delivered file may.
  for(let k=0;k<900;k++){const d=day(2019,8),e=elements[random(4)];if(seen.has(d+e)&&!i)continue;seen.add(d+e);db.prepare('INSERT INTO kfm_ghcnd_daily VALUES(?,?,?,?,?,?,?,?,?)').run(i+1,++n,d,e,random(300),'','','S','');}
  db.prepare("INSERT INTO kfm_sql_sources VALUES(?,'noaa-ghcnd',?,?,'/p',?)").run(i+1,`https://www.ncei.noaa.gov/pub/data/ghcn/daily/by_station/${station}.csv.gz`,'h'+i,n);
 });
 for(let k=0;k<500;k++)db.prepare('INSERT OR IGNORE INTO kfm_ghcnd_daily_revisions VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(stations[random(3)],day(2025,3),elements[random(4)],10+random(3),random(5),['insert','update','delete'][random(3)],1000+random(300),'','','R','');
 const reference=q=>{
  const within=q.element?` AND element IN (${q.element.map(()=>'?').join(',')})`:'',range=[+q.from.replaceAll('-',''),+q.to.replaceAll('-',''),...(q.element??[])];
  const sql=`WITH rev AS (SELECT *,ROW_NUMBER() OVER (PARTITION BY observation_day,element ORDER BY file_id DESC,row_number DESC) AS rn FROM kfm_ghcnd_daily_revisions WHERE station_id=? AND observation_day BETWEEN ? AND ?${within}),
   merged AS (SELECT observation_day,element,raw_value,row_number,0 AS updated FROM kfm_ghcnd_daily d WHERE file_id=? AND observation_day BETWEEN ? AND ?${within} AND NOT EXISTS (SELECT 1 FROM rev WHERE rev.observation_day=d.observation_day AND rev.element=d.element)
    UNION ALL SELECT observation_day,element,raw_value,0,1 FROM rev WHERE rn=1 AND action<>'delete') SELECT * FROM merged ORDER BY observation_day,element,row_number`;
  const all=db.prepare(sql).all(q.station,...range,stations.indexOf(q.station)+1,...range).map(r=>[String(r.observation_day),r.element,r.raw_value,r.updated===1]);
  return {total:all.length,rows:all.slice(q.offset,q.offset+q.limit)};
 };
 const target=quickFile(directory,'observations');assert.ok(refreshQuickCopy({database:'observations',source,target}).built.includes('noaa-ghcnd'));
 const quick=new DatabaseSync(source,{readOnly:true}),plain=new DatabaseSync(source,{readOnly:true});t.after(()=>{quick.close();plain.close();});
 quick.prepare('ATTACH ? AS quick').run(target);
 let answered=0;
 for(let k=0;k<400;k++){
  const input={station:stations[random(3)],limit:String(1+random(60)),offset:String(random(4)?random(900):0)};
  if(random(2))input.from=String(day(2018,10)).replace(/(....)(..)(..)/,'$1-$2-$3');
  if(random(2)){input.to=String(day(2018,11)).replace(/(....)(..)(..)/,'$1-$2-$3');if(input.from>input.to)delete input.from;}
  if(random(2))input.element=elements.filter(()=>random(2)).join(',')||'TMAX';
  const q=ghcnDaily.parse(input),expected=reference(q);answered+=expected.rows.length;
  for(const c of [quick,plain]){
   const got=ghcnDaily.run(c,q,{cache:new Map()});
   assert.deepEqual({total:got.total,rows:got.rows.map(r=>[r.date.replaceAll('-',''),r.element,r.raw,r.updated])},expected,JSON.stringify(input));
  }
 }
 assert.ok(answered>2000);
});
