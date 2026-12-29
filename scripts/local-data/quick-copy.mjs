#!/usr/bin/env node
// Keeps two small copies on a solid-state drive for questions that would otherwise need thousands of
// separate reads from the pipeline's spinning disk:
//  - quick-observations.sqlite: one summary row per captured USGS streamflow site, and the captured
//    NWS alerts, with how many values each GHCN-Daily station's archived file holds for each year.
//    The site summary covers every reading, and the indexes that hold them grow an entry
//    at a time all over the disk.
//  - quick-bulk.sqlite: the map indexes (R-tree nodes) of the bulk geometry tables, and the names of
//    their records, so a name search opens only the records it returns.
// The pipeline's databases stay the authority. Each part records the state of what it was made from,
// read in the same transaction, and a question uses a part only while that state still matches. When
// it does not, or a copy is missing or damaged, the question reads the pipeline's database as before.
// Streamflow readings are only ever added, so that part never goes stale: a question takes the copied
// summaries and adds the readings that arrived since, which sit together at the end of their table.
//
//   KFM_LOCAL_DATA_DB=... KFM_LOCAL_DATA_BULK_DB=... KFM_LOCAL_DATA_QUICK_DIR=... node quick-copy.mjs refresh [observations|bulk]
import {closeSync,copyFileSync,existsSync,fsyncSync,openSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {NEAR_COLLECTIONS} from './near.mjs';

const FORMAT='1';
const SITES='usgs-streamflow',STATIONS='noaa-ghcnd';
const quote=s=>'"'+String(s).replace(/"/g,'""')+'"';
const has=(db,schema,name)=>!!db.prepare(`SELECT 1 FROM ${schema}.sqlite_master WHERE type='table' AND name=?`).get(name);
export const quickFile=(directory,database)=>directory&&['observations','bulk'].includes(database)?join(directory,`quick-${database}.sqlite`):null;

const READINGS='kfm_usgs_streamflow_lookup';
/** Rebuild the site summaries once this many readings have arrived since (about a day's worth). */
export const READINGS_BEHIND=5000;
/** Per-site summary of the readings numbered after one row and up to another. */
const siteSummary=schema=>`SELECT site,COUNT(*) AS n,MIN(observed_at) AS first,MAX(observed_at) AS last,group_concat(DISTINCT parameter_code) AS parameters,MAX(geometry) AS geometry FROM ${schema}.${READINGS}`;

// Left to choose, SQLite walks the whole site index to save a small sort: the read this copy exists to avoid.
export const READINGS_SINCE=siteSummary('main')+' NOT INDEXED WHERE rowid>? GROUP BY site';

/** The newest capture of one source. A capture's file record and its readings are written in one transaction. */
const newestCapture=(db,schema,source)=>db.prepare(`SELECT MAX(file_id) AS m FROM ${schema}.kfm_sql_sources WHERE source_id=?`).get(source).m;
/** The pipeline's own record of what one map index covers. */
const indexRecord=(db,schema,table)=>db.prepare(`SELECT file_ids_json AS files,entries,updated_at AS updated FROM ${schema}.kfm_spatial_index WHERE table_name=?`).get(table);

function partState(db,schema,database,part){
 if(part===SITES){
  if(!has(db,schema,READINGS))return null;
  const last=db.prepare(`SELECT rowid AS r,feature_sha256 AS sha FROM ${schema}.${READINGS} ORDER BY rowid DESC LIMIT 1`).get();
  return last?JSON.stringify([FORMAT,last.r,last.sha]):null;
 }
 if(database==='observations')return JSON.stringify([FORMAT,newestCapture(db,schema,part)]);
 const record=indexRecord(db,schema,part);return record?JSON.stringify([FORMAT,record.files,record.entries,record.updated]):null;
}

/** Whether the attached copy (schema `quick`) holds this part as the pipeline's database has it now. */
export function quickReady(db,database,part){
 try{
  const held=db.prepare('SELECT state FROM quick.kfm_quick_copy WHERE part=?').get(part)?.state;
  return held!==undefined&&held===partState(db,'main',database,part);
 }catch{return false;}
}

/** The last reading the copied site summaries include, or null when that reading is no longer there. */
function copiedThrough(db){
 const [format,row,sha]=JSON.parse(db.prepare('SELECT state FROM quick.kfm_quick_copy WHERE part=?').get(SITES)?.state??'[]');
 return format===FORMAT&&db.prepare(`SELECT feature_sha256 AS sha FROM main.${READINGS} WHERE rowid=?`).get(row)?.sha===sha?row:null;
}

const earliest=(a,b)=>a===null||b!==null&&b<a?b:a,latest=(a,b)=>a===null||b!==null&&b>a?b:a;
/** Every captured site's summary as of now, in site order, or null when the copy cannot answer. */
export function quickSites(db){
 try{
  const through=copiedThrough(db);if(through===null)return null;
  const sites=new Map(db.prepare('SELECT * FROM quick.usgs_streamflow_sites').all().map(r=>[r.site,r]));
  for(const r of db.prepare(READINGS_SINCE).all(through)){
   const s=sites.get(r.site);if(!s){sites.set(r.site,r);continue;}
   s.n+=r.n;s.first=earliest(s.first,r.first);s.last=latest(s.last,r.last);s.geometry=latest(s.geometry,r.geometry);
   s.parameters=[...new Set([s.parameters,r.parameters].filter(p=>p!==null).flatMap(p=>p.split(',')))].join(',')||null;
  }
  return [...sites.values()].sort((a,b)=>a.site<b.site?-1:a.site>b.site?1:0);
 }catch{return null;}
}

const NAMES_FORMAT='1',NAMES_CHUNK=20000;
const namesState=(db,table)=>{try{return db.prepare('SELECT state FROM quick.kfm_quick_names WHERE part=?').get(table)?.state??null;}catch{return null;}};
const namesWanted=(db,table)=>JSON.stringify([NAMES_FORMAT,JSON.parse(indexRecord(db,'main',table).files),null]);
/** Whether the copy holds the name of every record in the files this map table has now. */
export function quickNamesReady(db,table){try{return namesState(db,table)===namesWanted(db,table);}catch{return false;}}

/** Whether a refresh may leave a part as it is. */
function current(db,database,part){
 if(part!==SITES)return quickReady(db,database,part);
 try{const through=copiedThrough(db);return through!==null&&db.prepare(`SELECT MAX(rowid) AS r FROM main.${READINGS}`).get().r-through<READINGS_BEHIND;}catch{return false;}
}

/** Year to number of archived values for one station's file (and elements), or null when the copy cannot say. */
export function quickStationYears(db,file,elements){
 try{
  // An archived file never changes; one loaded again gets a new number. Its own row count confirms the copy is whole.
  const held=db.prepare('SELECT SUM(n) AS n FROM quick.ghcnd_years WHERE file_id=?').get(file).n;
  if(held===null||held!==db.prepare('SELECT imported_rows AS n FROM main.kfm_sql_sources WHERE file_id=?').get(file).n)return null;
  return new Map(db.prepare(`SELECT year,SUM(n) AS n FROM quick.ghcnd_years WHERE file_id=?${elements?` AND element IN (${elements.map(()=>'?').join(',')})`:''} GROUP BY year ORDER BY year`)
   .all(file,...(elements??[])).map(r=>[r.year,r.n]));
 }catch{return null;}
}

function parts(db,database){
 if(database==='observations')return [...(has(db,'main',READINGS)?[SITES]:[]),'nws-alerts',...(has(db,'main','kfm_ghcnd_daily')?[STATIONS]:[])];
 if(!has(db,'main','kfm_spatial_index'))return [];
 return db.prepare('SELECT table_name AS t FROM main.kfm_spatial_index ORDER BY table_name').all().map(r=>r.t).filter(t=>has(db,'main',t+'_rtree_node'));
}

function copyPart(db,database,part){
 if(part===SITES){db.exec(`DROP TABLE IF EXISTS quick.usgs_streamflow_sites; CREATE TABLE quick.usgs_streamflow_sites AS ${siteSummary('main')} INDEXED BY kfm_usgs_streamflow_site_time GROUP BY site`);return;}
 if(part==='nws-alerts'){db.exec("DROP TABLE IF EXISTS quick.nws_alerts; CREATE TABLE quick.nws_alerts AS SELECT feature_sha256,feature_json FROM main.kfm_environmental_features WHERE source_id='nws-alerts' ORDER BY feature_sha256");return;}
 if(part===STATIONS){db.exec('DROP TABLE IF EXISTS quick.ghcnd_years; CREATE TABLE quick.ghcnd_years(file_id INTEGER,year INTEGER,element TEXT,n INTEGER,PRIMARY KEY(file_id,year,element)) WITHOUT ROWID; INSERT INTO quick.ghcnd_years SELECT file_id,observation_day/10000,element,COUNT(*) FROM main.kfm_ghcnd_daily GROUP BY 1,2,3');return;}
 // An R-tree answers an area from its nodes alone, so its id and parent lists are not copied.
 const rtree=part+'_rtree';
 db.exec(`DROP TABLE IF EXISTS quick.${quote(rtree)}`);
 db.exec(db.prepare("SELECT sql FROM main.sqlite_master WHERE type='table' AND name=?").get(rtree).sql.replace(/^CREATE VIRTUAL TABLE\s+(?:IF NOT EXISTS\s+)?("[^"]+"|\S+)/i,`CREATE VIRTUAL TABLE quick.${quote(rtree)}`));
 db.exec(`DELETE FROM quick.${quote(rtree+'_node')}; INSERT INTO quick.${quote(rtree+'_node')} SELECT nodeno,data FROM main.${quote(rtree+'_node')} ORDER BY nodeno`);
}

/** Check a finished copy and put it in place of the last one. */
function swapIn(partial,target){
 const check=new DatabaseSync(partial);
 try{
  // An R-tree's id and parent lists are left out on purpose, so each table is checked by itself.
  for(const {name} of check.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql NOT LIKE 'CREATE VIRTUAL%'").all())
   if(check.prepare(`PRAGMA quick_check(${quote(name)})`).get().quick_check!=='ok')throw new Error('QUICK_COPY_DAMAGED');
 }finally{check.close();}
 const fd=openSync(partial,'r+');try{fsyncSync(fd);}finally{closeSync(fd);}
 renameSync(partial,target);
}

/** Add record names to the bulk copy, so a name search opens only the records it returns. Reading every
 *  name takes the pipeline's disk hours, so each run works for `budget` ms and the next one carries on. A
 *  file's records never change, so a file is read once. */
export function refreshQuickNames({source,target,budget=240000,chunk=NAMES_CHUNK}){
 const deadline=Date.now()+budget,partial=target+'.names';rmSync(partial,{force:true});
 if(!existsSync(target))return {event:'quick_names_waiting'};
 const db=new DatabaseSync(pathToFileURL(source).href+'?mode=ro',{timeout:30000});
 try{
  db.prepare('ATTACH ? AS quick').run(pathToFileURL(target).href+'?mode=ro');
  const tables=NEAR_COLLECTIONS.filter(c=>c.database==='bulk'&&c.nameColumn&&has(db,'main',c.table)&&indexRecord(db,'main',c.table)&&!quickNamesReady(db,c.table));
  db.exec('DETACH quick');
  if(!tables.length)return {event:'quick_names_current'};
  copyFileSync(target,partial);
  db.prepare('ATTACH ? AS quick').run(pathToFileURL(partial).href+'?mode=rwc');
  db.exec('PRAGMA quick.synchronous=OFF; CREATE TABLE IF NOT EXISTS quick.kfm_quick_names(part TEXT PRIMARY KEY,state TEXT NOT NULL) WITHOUT ROWID');
  let added=0,left=tables.length;
  for(const c of tables){
   const names=quote(c.table+'_names'),from=`FROM main.${quote(c.table)} WHERE file_id=? AND row_number>?`;
   const save=(files,cursor)=>db.prepare('INSERT OR REPLACE INTO quick.kfm_quick_names VALUES(?,?)').run(c.table,JSON.stringify([NAMES_FORMAT,files,cursor]));
   let [format,files,cursor]=JSON.parse(namesState(db,c.table)??'[]');
   db.exec('BEGIN');
   if(format!==NAMES_FORMAT||!has(db,'quick',c.table+'_names')){db.exec(`DROP TABLE IF EXISTS quick.${names}; CREATE TABLE quick.${names}(id INTEGER PRIMARY KEY,name TEXT)`);files=[];cursor=null;}
   const wanted=JSON.parse(indexRecord(db,'main',c.table).files);
   // Files the table no longer holds, and a half-read one that has gone.
   for(const f of [...files,...(cursor?[cursor[0]]:[])])if(!wanted.includes(f))db.prepare(`DELETE FROM quick.${names} WHERE id>=(?<<32) AND id<((?+1)<<32)`).run(f,f);
   files=files.filter(f=>wanted.includes(f));if(cursor&&!wanted.includes(cursor[0]))cursor=null;
   save(files,cursor);db.exec('COMMIT');
   while(Date.now()<deadline){
    const file=cursor?.[0]??wanted.find(f=>!files.includes(f));if(file===undefined)break;
    const after=cursor?.[1]??-1;
    db.exec('BEGIN');
    const through=db.prepare(`SELECT MAX(n) AS m FROM (SELECT row_number AS n ${from} ORDER BY row_number LIMIT ?)`).get(file,after,chunk).m;
    if(through===null){files=[...files,file].sort((a,b)=>a-b);cursor=null;}
    else{added+=Number(db.prepare(`INSERT INTO quick.${names} SELECT (file_id<<32)|row_number,${quote(c.nameColumn)} ${from} AND row_number<=? AND ${quote(c.nameColumn)} IS NOT NULL`).run(file,after,through).changes);cursor=[file,through];}
    save(files,cursor);db.exec('COMMIT');
   }
   if(namesState(db,c.table)===namesWanted(db,c.table))left--;
   if(Date.now()>=deadline)break;
  }
  db.exec('DETACH quick');
  swapIn(partial,target);
  return {event:'quick_names_added',added,tablesLeft:left};
 }finally{try{db.close();}catch{}rmSync(partial,{force:true});}
}

/** Bring one copy up to date beside its target, check it and swap it in. Parts that have not changed are
 *  taken from the previous copy; when none has, this costs a few reads and writes nothing. */
export function refreshQuickCopy({database,source,target,reuse=true}){
 const partial=target+'.partial';rmSync(partial,{force:true});
 // The pipeline's database is `main` and opened read-only; only the attached copy can be written.
 const db=new DatabaseSync(pathToFileURL(source).href+'?mode=ro',{timeout:30000}); // wait out a brief lock
 const held=reuse&&existsSync(target);
 try{
  if(held){
   db.prepare('ATTACH ? AS quick').run(pathToFileURL(target).href+'?mode=ro');
   const wanted=parts(db,database),kept=db.prepare('SELECT COUNT(*) AS n FROM quick.kfm_quick_copy').get().n;
   const done=wanted.length===kept&&wanted.every(p=>current(db,database,p));
   db.exec('DETACH quick');
   if(done)return {event:'quick_copy_current',database};
   copyFileSync(target,partial);
  }
  db.prepare('ATTACH ? AS quick').run(pathToFileURL(partial).href+'?mode=rwc');
  // One read transaction for each part: its rows and its recorded state come from the same moment.
  db.exec('PRAGMA quick.synchronous=OFF; CREATE TABLE IF NOT EXISTS quick.kfm_quick_copy(part TEXT PRIMARY KEY,state TEXT NOT NULL) WITHOUT ROWID');
  const built=[],wanted=parts(db,database);
  for(const {part} of db.prepare('SELECT part FROM quick.kfm_quick_copy').all())if(!wanted.includes(part))db.prepare('DELETE FROM quick.kfm_quick_copy WHERE part=?').run(part);
  for(const part of wanted){
   if(current(db,database,part))continue;
   db.exec('BEGIN');
   const state=partState(db,'main',database,part);
   db.prepare('DELETE FROM quick.kfm_quick_copy WHERE part=?').run(part);
   if(state!==null){copyPart(db,database,part);db.prepare('INSERT INTO quick.kfm_quick_copy VALUES(?,?)').run(part,state);built.push(part);}
   db.exec('COMMIT');
  }
  db.exec('DETACH quick');
  swapIn(partial,target);
  return {event:'quick_copy_built',database,built};
 }catch(error){
  try{db.close();}catch{}
  // A previous copy that cannot be read must not block every later refresh.
  if(held)return refreshQuickCopy({database,source,target,reuse:false});
  throw error;
 }finally{try{db.close();}catch{}rmSync(partial,{force:true});}
}

function main(mode,only){
 const {KFM_LOCAL_DATA_DB:observations,KFM_LOCAL_DATA_BULK_DB:bulk,KFM_LOCAL_DATA_QUICK_DIR:directory}=process.env;
 const jobs=Object.entries({observations,bulk}).filter(([database,source])=>source&&(!only||only===database));
 if(mode!=='refresh'||!directory||!jobs.length){console.error('Use: KFM_LOCAL_DATA_DB=... KFM_LOCAL_DATA_BULK_DB=... KFM_LOCAL_DATA_QUICK_DIR=... quick-copy.mjs refresh [observations|bulk]');return 2;}
 let code=0;
 for(const [database,source] of jobs){
  const started=Date.now();
  try{console.log(JSON.stringify({at:new Date().toISOString(),...refreshQuickCopy({database,source,target:quickFile(directory,database)}),seconds:Math.round((Date.now()-started)/1000)}));}
  catch(error){code=1;console.error(JSON.stringify({at:new Date().toISOString(),event:'quick_copy_failed',database,reason:error.message}));}
 }
 // Last, because it is slow: the copies above are already in place.
 if(!code&&bulk&&only!=='observations'){
  const started=Date.now();
  try{console.log(JSON.stringify({at:new Date().toISOString(),...refreshQuickNames({source:bulk,target:quickFile(directory,'bulk')}),seconds:Math.round((Date.now()-started)/1000)}));}
  catch(error){code=1;console.error(JSON.stringify({at:new Date().toISOString(),event:'quick_names_failed',reason:error.message}));}
 }
 return code;
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)process.exitCode=main(process.argv[2],process.argv[3]);
