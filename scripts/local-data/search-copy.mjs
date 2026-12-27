#!/usr/bin/env node
// Copies the archive's full-text indexes to a small file that can live on a solid-state drive.
// The bulk database is far larger than memory and sits on a spinning disk, where a common word's
// postings are thousands of separate reads. The indexes alone are a few GB and hold no page text
// (they are FTS5 external-content indexes), so they can be copied table by table.
// The bulk database stays the authority: the copy records the state of each text table it was made
// from, and texts.mjs uses each part only while that table is unchanged. A refresh reads only the
// tables that changed from the bulk database and never writes it.
//
//   KFM_LOCAL_DATA_BULK_DB=... KFM_LOCAL_DATA_SEARCH_DB=... node search-copy.mjs refresh
import {closeSync,existsSync,openSync,readSync,renameSync,rmSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';

export const SEARCH_COPY_FORMAT='1';
const COPIES=[
 {table:'kfm_newspaper_pages',rowid:'page_rowid',columns:'page_rowid,lccn,issue_date',feed:'newspaper-text'},
 {table:'kfm_ia_texts',rowid:'text_rowid',columns:'text_rowid,identifier,part',feed:'archive-texts'},
];
const has=(db,schema,name)=>!!db.prepare(`SELECT 1 FROM ${schema}.sqlite_master WHERE type='table' AND name=?`).get(name);

/** What the bulk text tables look like now: last row and the feed's own last change. Two seeks each. */
export function textState(db,schema='main'){
 const feeds=has(db,schema,'kfm_feed_state');
 return JSON.stringify([SEARCH_COPY_FORMAT,...COPIES.map(c=>has(db,schema,c.table)?[c.table,db.prepare(`SELECT MAX(${c.rowid}) AS m FROM ${schema}.${c.table}`).get().m,
  feeds?db.prepare(`SELECT updated_at AS u FROM ${schema}.kfm_feed_state WHERE feed=?`).get(c.feed)?.u??null:null]:[c.table,null,null])]);
}

/** The state recorded in a copy, or null when the file is absent or unusable. */
export function copiedState(path){
 if(!existsSync(path))return null;
 let db;try{db=new DatabaseSync(path,{readOnly:true});return db.prepare('SELECT state FROM kfm_search_copy').get()?.state??null;}catch{return null;}finally{db?.close();}
}

/** One table's part of a recorded state, or null: a change to the books leaves the newspapers' part as it was. */
export function tableState(state,table){
 let parsed;try{parsed=JSON.parse(state);}catch{return null;}
 const part=Array.isArray(parsed)&&parsed[0]===SEARCH_COPY_FORMAT?parsed.slice(1).find(p=>Array.isArray(p)&&p[0]===table):null;
 return part?JSON.stringify(part):null;
}

/**
 * Leaf pages of a rowid table in key order: [{page, last}], `last` being the highest rowid the leaf
 * may hold (null for the final one). Read from the file itself, whose newest pages may still be in
 * the write-ahead log, so callers may use this only as a hint about where to read first.
 */
export function leafPages(fd,pageSize,root){
 const read=page=>{const b=Buffer.alloc(pageSize);readSync(fd,b,0,pageSize,(page-1)*pageSize);return b;};
 const varint=(b,at)=>{let v=0n;for(let i=0;i<9;i++){const x=b[at+i];if(i===8)return v<<8n|BigInt(x);v=v<<7n|BigInt(x&127);if(x<128)return v;}};
 let level=[{page:root,last:null}];
 for(let depth=0;depth<12;depth++){
  // One level at a time, in disk order; every page of a level is the same kind.
  const pages=new Map();for(const {page} of [...level].sort((a,b)=>a.page-b.page))pages.set(page,read(page));
  const header=page=>page===1?100:0;
  if(level.some(({page})=>pages.get(page)[header(page)]!==5))return level;
  const next=[];
  for(const {page,last} of level){
   const b=pages.get(page),h=header(page),cells=b.readUInt16BE(h+3);
   for(let i=0;i<cells;i++){const at=b.readUInt16BE(h+12+2*i);next.push({page:b.readUInt32BE(at),last:varint(b,at+4)});}
   next.push({page:b.readUInt32BE(h+8),last});
  }
  // The children of the last interior level are leaves: do not read them one by one here.
  const first=read(next[0].page);if(first[header(next[0].page)]!==5)return next;
  level=next;
 }
 return level;
}

// A window with its gaps is several hundred MB: small enough to stay in memory until it is copied.
const WINDOW_PAGES=65536,GAP_PAGES=64;
/** Bring pages into memory in disk order, reading through small gaps rather than seeking past them. */
function readAhead(fd,pageSize,pages){
 const sorted=[...pages].sort((a,b)=>a-b),buffer=Buffer.alloc(pageSize*1024);
 for(let i=0;i<sorted.length;){
  let j=i;while(j+1<sorted.length&&sorted[j+1]-sorted[j]<=GAP_PAGES&&sorted[j+1]-sorted[i]<1024)j++;
  readSync(fd,buffer,0,(sorted[j]-sorted[i]+1)*pageSize,(sorted[i]-1)*pageSize);i=j+1;
 }
}

/** Copy one index's postings. In key order this is a seek per 4 KB page, hours on a busy spinning disk. */
function copyPostings(db,bulk,table){
 const pageSize=db.prepare('PRAGMA src.page_size').get().page_size,root=db.prepare('SELECT rootpage AS r FROM src.sqlite_master WHERE name=?').get(table).r;
 const copy=db.prepare(`INSERT INTO main.${table} SELECT * FROM src.${table} WHERE id>? AND id<=? ORDER BY id`),end=9223372036854775807n;
 const fd=openSync(bulk,'r');
 try{
  let leaves=[];try{leaves=leafPages(fd,pageSize,root);}catch{}
  let from=-9223372036854775808n;
  for(let i=0;i<leaves.length;i+=WINDOW_PAGES){
   const part=leaves.slice(i,i+WINDOW_PAGES),to=part.at(-1).last??end;
   try{readAhead(fd,pageSize,part.map(l=>l.page));}catch{}
   if(to>from){copy.run(from,to);from=to;}
  }
  // Whatever the hint missed, so the copy is complete however the file has changed.
  if(from<end)copy.run(from,end);
 }finally{closeSync(fd);}
}

/** Build the copy beside its target, check it, then swap it in. An unchanged source is left alone, and
 *  a table that has not changed is taken from the previous copy rather than the spinning disk. */
export function refreshSearchCopy({bulk,target,reuse=true}){
 const source=new DatabaseSync(bulk,{readOnly:true});let state;
 try{state=textState(source);}finally{source.close();}
 const previous=copiedState(target);
 if(previous===state)return {event:'search_copy_current'};
 const held=reuse?previous:null;
 const partial=target+'.partial';rmSync(partial,{force:true});
 const db=new DatabaseSync(partial);
 try{
  db.exec('PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA cache_size=-65536');
  db.prepare('ATTACH ? AS src').run(pathToFileURL(bulk).href+'?mode=ro');
  if(held)db.prepare('ATTACH ? AS prev').run(pathToFileURL(target).href+'?mode=ro');
  // One read transaction: every table and the recorded state come from the same moment.
  db.exec('BEGIN');
  state=textState(db,'src');
  const reused=[];
  for(const {table,columns} of COPIES){
   const fts=table+'_fts';if(!has(db,'src',fts))continue;
   const same=held&&tableState(held,table)===tableState(state,table)&&has(db,'prev',fts)&&has(db,'prev',table+'_catalog'),from=same?'prev':'src';
   if(same)reused.push(table);
   db.exec(db.prepare("SELECT sql FROM src.sqlite_master WHERE type='table' AND name=?").get(fts).sql);
   for(const part of ['idx','docsize','config'])db.exec(`DELETE FROM main.${fts}_${part}; INSERT INTO main.${fts}_${part} SELECT * FROM ${from}.${fts}_${part}`);
   db.exec(`DELETE FROM main.${fts}_data`);
   if(same)db.exec(`INSERT INTO main.${fts}_data SELECT * FROM prev.${fts}_data ORDER BY id`);else copyPostings(db,bulk,`${fts}_data`);
   db.exec(`CREATE TABLE main.${table}_catalog AS SELECT ${columns} FROM ${same?`prev.${table}_catalog`:`src.${table}`}`);
   const [pages,sizes]=[`${table}_catalog`,`${fts}_docsize`].map(t=>db.prepare(`SELECT COUNT(*) AS n FROM main.${t}`).get().n);
   if(pages!==sizes)throw new Error('SEARCH_COPY_INCOMPLETE');
  }
  db.exec('CREATE TABLE kfm_search_copy(state TEXT NOT NULL)');
  db.prepare('INSERT INTO kfm_search_copy VALUES(?)').run(state);
  db.exec('COMMIT; DETACH src;'+(held?' DETACH prev;':'')+' PRAGMA synchronous=FULL; PRAGMA user_version=1');
  if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw new Error('SEARCH_COPY_DAMAGED');
  db.close();
  renameSync(partial,target);
  return {event:'search_copy_built',reused};
 }catch(error){try{db.close();}catch{}rmSync(partial,{force:true});
  // A previous copy that cannot be read through must not block every later refresh.
  if(held)return refreshSearchCopy({bulk,target,reuse:false});
  throw error;}
}

function main(mode){
 const {KFM_LOCAL_DATA_BULK_DB:bulk,KFM_LOCAL_DATA_SEARCH_DB:target}=process.env;
 if(mode!=='refresh'||!bulk||!target){console.error('Use: KFM_LOCAL_DATA_BULK_DB=... KFM_LOCAL_DATA_SEARCH_DB=... search-copy.mjs refresh');return 2;}
 const started=Date.now();
 try{console.log(JSON.stringify({at:new Date().toISOString(),...refreshSearchCopy({bulk,target}),seconds:Math.round((Date.now()-started)/1000)}));return 0;}
 catch(error){console.error(JSON.stringify({at:new Date().toISOString(),event:'search_copy_failed',reason:error.message}));return 1;}
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)process.exitCode=main(process.argv[2]);
