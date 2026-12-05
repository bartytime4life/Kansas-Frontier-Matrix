import test from 'node:test';
import assert from 'node:assert/strict';
import * as notebook from '../app/labs/notebook.mjs';
import { currentSourceBindings } from '../app/labs/investigation-state.mjs';
import { nativeInvestigationState, nativeSourceBindings } from '../app/labs/native-investigations.mjs';
import { createStarterNotebook } from '../app/labs/starter-investigations.mjs';
import { readCountyCSV } from '../app/labs/county-csv.mjs';

const memory=()=>{const values=new Map();let writes=0;return {getItem:key=>values.get(key)??null,setItem(key,value){writes++;values.set(key,value);},get writes(){return writes;}};};
const county={workspace:'county',title:'Selected county',state:{countyA:'20173',countyB:'20091',mapMetric:'medianIncome'},sourceBindings:currentSourceBindings('county')};
const native={weather:{station:'USW00003928',year:2024,month:2,units:'imperial',heat:35,wet:2,date:'2024-02-29',view:'rain',cornFrom:'2024-04-01',cornTo:'2024-10-31',event:'wet',eventDays:3},drought:{countyId:'20055',compareId:'20177',fromYear:2020,toYear:2024,level:3,threshold:42.25,date:'2024-02-27',wheatA:2021,wheatB:2024},soil:{station:'03067',year:2024,month:2,depth:100,variable:'temperature',date:'2024-02-29'},air:{county:'20177',year:2024,month:2,threshold:151,date:'2024-02-29'},sunlight:{primary:'topeka',comparison:'wichita',year:2024,month:2,date:'2024-02-29'},comparison:{year:2024,compareYear:2022,place:'wichita'}};
const entries=[...JSON.parse(createStarterNotebook()).entries.filter((entry,index,all)=>all.findIndex(item=>item.workspace===entry.workspace)===index),...Object.entries(native).map(([workspace,selection])=>{const state=nativeInvestigationState(workspace,selection);return {workspace,title:'Selected '+workspace,state,sourceBindings:nativeSourceBindings(workspace,state)};})];

for(const input of entries)test(input.workspace+': one-entry backup preserves the saved snapshot and imports through the existing notebook flow',()=>{
 const source=memory(),other=notebook.saveLocalInvestigation({...county,title:'UNRELATED-DO-NOT-EXPORT',notes:'UNRELATED-PRIVATE-NOTE'},source);
 const selected=notebook.saveLocalInvestigation({...input,notes:'Saved Δ reasoning\n<script>literal text</script>'},source),before=source.getItem(notebook.NOTEBOOK_STORAGE_KEY),writes=source.writes;
 const exported=notebook.exportLocalInvestigation(selected.id,{expectedEntry:selected,storage:source}),doc=JSON.parse(exported);
 assert.equal(doc.entries.length,1);assert.deepEqual(doc.entries,[selected]);assert.ok(Number.isFinite(Date.parse(doc.exportedAt)));
 assert.equal(doc.format,Object.hasOwn(native,input.workspace)?notebook.NOTEBOOK_FORMAT_V2:notebook.NOTEBOOK_STORAGE_KEY);
 assert.doesNotMatch(exported,/UNRELATED-DO-NOT-EXPORT|UNRELATED-PRIVATE-NOTE/);assert.ok(!doc.entries.some(entry=>entry.id===other.id));
 assert.equal(source.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);assert.equal(source.writes,writes);
 const target=memory();assert.equal(notebook.previewNotebookImport(exported,target).additions,1);assert.equal(target.writes,0);
 assert.equal(notebook.importNotebook(exported,target).added,1);assert.deepEqual(notebook.listLocalInvestigations(target),[selected]);assert.equal(notebook.importNotebook(exported,target).duplicates,1);
});

test('a county backup from a mixed v2 book retains its private zero/null values and exports a legacy-compatible envelope',async()=>{
 const storage=memory(),privateData=await readCountyCSV(new File(['FIPS,Local\n20001,0\n20003,'],'private-synthetic.csv'));
 const entry=notebook.saveLocalInvestigation({...county,state:{countyA:'20001',countyB:'20003',mapMetric:'csv_0'},privateData,notes:'PRIVATE-SELECTED-NOTE'},storage);
 const state=nativeInvestigationState('soil',native.soil);notebook.saveLocalInvestigation({workspace:'soil',title:'Unrelated native entry',state,sourceBindings:nativeSourceBindings('soil',state)},storage);
 assert.equal(JSON.parse(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY)).format,notebook.NOTEBOOK_FORMAT_V2);
 const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),wire=notebook.exportLocalInvestigation(entry.id,{expectedEntry:entry,storage}),doc=JSON.parse(wire);
 assert.equal(doc.format,notebook.NOTEBOOK_STORAGE_KEY);assert.deepEqual(doc.entries,[entry]);assert.deepEqual(doc.entries[0].privateData.rows,[{fips:'20001',csv_0:0},{fips:'20003',csv_0:null}]);
 assert.equal(notebook.previewNotebookImport(wire,memory()).privateAttachments,1);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);
});

for(const change of ['title','notes','state','sourceBindings','privateData'])test('a changed '+change+' cannot replace the record the visitor chose to back up',async()=>{
 const storage=memory(),privateData=await readCountyCSV(new File(['FIPS,Local\n20001,0'],'synthetic.csv')),entry=notebook.saveLocalInvestigation({...county,privateData,notes:'Saved note'},storage),doc=JSON.parse(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY));
 if(change==='title')doc.entries[0].title='Changed title';
 if(change==='notes')doc.entries[0].notes='Other tab notes';
 if(change==='state')doc.entries[0].state.countyB='20001';
 if(change==='sourceBindings')doc.entries[0].sourceBindings[Object.keys(entry.sourceBindings)[0]]='a'.repeat(64);
 if(change==='privateData')doc.entries[0].privateData.rows[0].csv_0=8;
 storage.setItem(notebook.NOTEBOOK_STORAGE_KEY,JSON.stringify(doc));const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),writes=storage.writes;
 assert.throws(()=>notebook.exportLocalInvestigation(entry.id,{expectedEntry:entry,storage}),/changed|review/i);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);assert.equal(storage.writes,writes);
});

test('removed records, invalid identifiers and unavailable or corrupt stores produce no replacement export or writes',()=>{
 const storage=memory(),entry=notebook.saveLocalInvestigation(county,storage);notebook.deleteLocalInvestigation(entry.id,storage);const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),writes=storage.writes;
 assert.throws(()=>notebook.exportLocalInvestigation(entry.id,{expectedEntry:entry,storage}),/no longer|not saved/i);
 for(const id of [null,[],{},'../bad',''])assert.throws(()=>notebook.exportLocalInvestigation(id,{storage}),/identifier/i);
 assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);assert.equal(storage.writes,writes);
 storage.setItem(notebook.NOTEBOOK_STORAGE_KEY,'corrupt');const corruptWrites=storage.writes;assert.throws(()=>notebook.exportLocalInvestigation(entry.id,{storage}),/unreadable/);assert.equal(storage.writes,corruptWrites);
 assert.throws(()=>notebook.exportLocalInvestigation(entry.id,{storage:{getItem(){throw Error('storage denied');},setItem(){assert.fail('Export must never write');}}}),/storage denied/);
});

test('backup preserves historical unsupported settings and old source fingerprints while import/reopening remain independently checked',()=>{
 const storage=memory(),entry=notebook.saveLocalInvestigation(county,storage),doc=JSON.parse(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY));doc.entries[0].state.mapMetric='retiredMetric';doc.entries[0].sourceBindings[Object.keys(entry.sourceBindings)[0]]='b'.repeat(64);
 storage.setItem(notebook.NOTEBOOK_STORAGE_KEY,JSON.stringify(doc));const historical=notebook.listLocalInvestigations(storage)[0],before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY);
 const wire=notebook.exportLocalInvestigation(entry.id,{expectedEntry:historical,storage});assert.deepEqual(JSON.parse(wire).entries,[historical]);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);
 assert.throws(()=>notebook.previewNotebookImport(wire,memory()),/unsupported|invalid/i);
});
