import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {createDatabaseReader} from '../scripts/local-data/database-reader.mjs';
import {kansasLatest} from '../scripts/local-data/site-products.mjs';
import {RECOVERED_COLLECTIONS} from '../scripts/local-data/recovered.mjs';
import {recoveredTitle,recoveredTopics} from '../app/recovered-topics.mjs';

const model={};
new Function('exports',ts.transpileModule(await readFile('app/latest/latest-model.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(model);

function fixture(t,format='kfm-site-products-v1'){
 const dir=mkdtempSync(join(tmpdir(),'kfm-latest-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'products.sqlite'),db=new DatabaseSync(path);
 db.exec(`CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE products(position INTEGER,id TEXT PRIMARY KEY,title TEXT,topic TEXT,provider TEXT,url TEXT,cadence TEXT,note TEXT,columns_json TEXT,period TEXT,retrieved_at TEXT,edition TEXT,row_count INTEGER,stale INTEGER);
 CREATE TABLE product_rows(product_id TEXT,position INTEGER,county TEXT,row_json TEXT);
 CREATE TABLE findings(product_id TEXT,position INTEGER,label TEXT,value_json TEXT,unit TEXT,note TEXT);
 CREATE TABLE history(product_id TEXT,label TEXT,period TEXT,value REAL);`);
 db.prepare('INSERT INTO meta VALUES(?,?),(?,?)').run('format',format,'built_at','2026-01-02T12:32:00+00:00');
 const add=db.prepare('INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 add.run(0,'roads','Roads','Travel','An agency','https://example.org/','Hourly.','A note.','[{"key":"county","label":"County"},{"key":"events","label":"Events"}]','2026-01-02','2026-01-02T12:00:00Z','x',2,0);
 add.run(1,'wells','Wells','Land','Another agency','javascript:alert(1)','Daily.','','[]','2025','2026-01-01T12:00:00Z','y',0,1);
 const row=db.prepare('INSERT INTO product_rows VALUES(?,?,?,?)');row.run('roads',0,'McPherson','{"county":"McPherson","events":3}');row.run('roads',1,'Riley','{"county":"Riley","events":1}');
 db.prepare('INSERT INTO findings VALUES(?,?,?,?,?,?)').run('roads',0,'Events','4','events','');
 const past=db.prepare('INSERT INTO history VALUES(?,?,?,?)');past.run('roads','Events','2026-01-01',2);past.run('roads','Events','2026-01-02',4);
 db.close();return path;
}
const ask=(path,input)=>createDatabaseReader({databases:{products:path}})({kind:'dataset',id:'kansas-latest',input}).result;

test('the list gives every product with its findings, dates and stale mark',t=>{
 const answer=ask(fixture(t),{});
 assert.equal(answer.total,2);assert.deepEqual(answer.rows.map(r=>[r.id,r.stale,r.findings.length]),[['roads',false,1],['wells',true,0]]);
 assert.equal(answer.rows[1].url,null,'only an https source address is passed on');
 assert.equal(model.isLatestList({dataset:'kansas-latest',...answer}),true);
 assert.equal(model.isLatestList({dataset:'kansas-latest',...answer,rows:[{...answer.rows[0],findings:[{label:'x'}]}]}),false);
});

test('one product gives its table, filtered by county, with earlier numbers',t=>{
 const path=fixture(t),all=ask(path,{product:'roads'});
 assert.equal(all.total,2);assert.equal(model.isLatestTable({dataset:'kansas-latest',...all}),true);
 assert.deepEqual(ask(path,{product:'roads',county:'mcpherson'}).rows,[{county:'McPherson',events:3}]);
 assert.deepEqual(model.pastValues(all.history),{labels:['Events'],rows:[{period:'2026-01-02',values:[4]},{period:'2026-01-01',values:[2]}]});
 assert.equal(model.pastValues(all.history.slice(0,1)),null);
 assert.deepEqual([ask(path,{product:'unknown'}).total,ask(path,{product:'unknown'}).product],[0,null]);
});

test('questions are bounded and a file in another format is refused',t=>{
 for(const input of [{product:'a b'},{product:"x'--"},{county:'20'},{limit:'251'},{offset:'-1'},{sql:'1'}])assert.throws(()=>kansasLatest.parse(input),{code:'QUERY_INVALID'});
 assert.throws(()=>ask(fixture(t,'other'),{}),{code:'DATASET_NOT_READY'});
 assert.throws(()=>createDatabaseReader({databases:{}})({kind:'dataset',id:'kansas-latest',input:{}}),{code:'DATABASE_NOT_CONFIGURED'});
});

test('health reports when the summaries were built, and a PC without them keeps its other datasets',t=>{
 const entry=databases=>createDatabaseReader({databases})({kind:'health'}).datasets.find(d=>d.id==='kansas-latest');
 assert.deepEqual(entry({products:fixture(t)}),{id:'kansas-latest',ready:true,freshness:{file:null,sourceId:null,retrievedAt:'2026-01-02T12:32:00.000Z',modifiedAt:null,basis:'products'}});
 assert.equal(entry({}).reason,'DATABASE_NOT_CONFIGURED');
});

test('the figure that moved most for its size comes first, over one week, with missing days left empty',()=>{
 const days=(label,entries)=>entries.map(([period,value])=>({label,period,value})),product=id=>({id,findings:[{label:'Fires',value:1,unit:'',note:'One fire can count twice.'}]});
 const found=model.trends([product('roads'),product('fires'),product('yearly')],{
  roads:[...days('Open',[['2026-12-31',194],['2026-12-29',190],['2026-12-25',192]]),...days('Few',[['2026-12-29',1],['2026-12-30',1],['2026-12-31',2]])],
  fires:days('Fires',[['2026-12-31',29],['2026-12-28',14],['2026-12-25',18],['2026-11-01',900]]),yearly:days('Crimes',[['2024',1],['2025',90],['2026',5]])});
 assert.deepEqual(found.map(item=>item.label),['Fires','Few','Open']);
 assert.deepEqual([found[0].first,found[0].last,found[0].days[0],found[0].days.length,found[0].note],[18,29,'2026-12-25',7,'One fire can count twice.']);
 assert.deepEqual(found[0].values,[18,null,null,14,null,null,29]);
 assert.deepEqual(model.trends([product('fires')],{}),[]);
});

test('the saved figures shown when the feed is down are complete and dated',async()=>{
 const saved=JSON.parse(await readFile('app/latest/saved.generated.json','utf8'));
 assert.equal(model.isLatestList(saved),true);assert.ok(Number.isFinite(Date.parse(saved.builtAt)));
 assert.ok(model.trends(saved.rows,saved.history).length>1);
});

test('values and dates read as plain words',()=>{
 assert.deepEqual([2026,316039,0,null,true,'2026-12-05','US 54'].map(model.showValue),['2026','316,039','0','–','Yes','Dec 5, 2026','US 54']);
 assert.equal(model.showDate('2023-12 to 2026-11'),'Dec 2023 to Nov 2026');
});

test('the Library of Congress collections are named and filed under history',()=>{
 const loc=RECOVERED_COLLECTIONS.filter(c=>c.id.startsWith('observations-loc-'));
 assert.deepEqual(loc.map(c=>recoveredTitle(c.title)),['Library of Congress: items','Library of Congress: newspaper directory','Library of Congress: newspaper titles']);
 for(const c of loc)assert.deepEqual(recoveredTopics(c.id),['history','places','evidence']);
});
