import test from 'node:test';
import assert from 'node:assert/strict';
import * as notebook from '../app/labs/notebook.mjs';
import * as model from '../app/labs/investigation-state.mjs';
import * as native from '../app/labs/native-investigations.mjs';
import * as desk from '../app/labs/notebook/desk-state.mjs';
import { readCountyCSV } from '../app/labs/county-csv.mjs';
import { componentHarness, findNode, settle } from './component-harness.mjs';

const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};
const county={workspace:'county',title:'Private selected question',state:{countyA:'20001',countyB:'20003',mapMetric:'csv_0'},sourceBindings:model.currentSourceBindings('county'),notes:'SAVED-PRIVATE-NOTES'};
const weatherState=native.nativeInvestigationState('weather',{station:'USW00003928',year:2024,month:2,units:'imperial',heat:35,wet:2,date:'2024-02-29',view:'rain',cornFrom:'2024-04-01',cornTo:'2024-10-31',event:'wet',eventDays:3});
const weather={workspace:'weather',title:'Selected station',state:weatherState,sourceBindings:native.nativeSourceBindings('weather',weatherState),notes:'SAVED-WEATHER-NOTE'};
const text=node=>[node?.props?.children].flat(Infinity).map(v=>typeof v==='string'?v:v&&typeof v==='object'?text(v):'').join(' ');
const action=(tree,entry)=>findNode(tree,n=>n.type==='button'&&n.props['aria-label']===`Download saved investigation ${entry.title} as notebook JSON`);
const normalized=value=>JSON.parse(JSON.stringify(value));
function storageModule(storage){return {...notebook,listLocalInvestigations:()=>notebook.listLocalInvestigations(storage),exportLocalInvestigations:()=>notebook.exportLocalInvestigations(storage),exportLocalInvestigation:(id,options)=>notebook.exportLocalInvestigation(id,{...options,expectedEntry:normalized(options.expectedEntry),storage})};}

async function view(t,kind,storage,{blockedDownload=false}={}){
 const blobs=new Map(),downloads=[],revoked=[],timers=[],window=new EventTarget();window.location=new URL('https://example.test/labs/notebook');window.history={state:{router:'retained'},replaceState(value){this.state=value;}};
 const objectURLs={createObjectURL(blob){const id='blob:synthetic-'+blobs.size;blobs.set(id,blob);return id;},revokeObjectURL:id=>revoked.push(id)};
 const document={createElement(type){assert.equal(type,'a');return {click(){if(blockedDownload)throw Error('Download blocked');downloads.push({filename:this.download,url:this.href});}};}};
 const imports={'next/link':{default:'a'}};const isHub=kind==='hub';
 if(isHub)Object.assign(imports,{'../notebook.mjs':storageModule(storage),'../investigation-state.mjs':model,'./desk-state.mjs':desk,'../NotebookTransfer.jsx':{default:'transfer'},'../NotesEditor.jsx':{default:'notes-editor'},'../StarterInvestigations.jsx':{default:'starters'},'./notebook.module.css':{default:{}}});
 else Object.assign(imports,{'./notebook.mjs':storageModule(storage),'./investigation-state.mjs':model,'./native-investigations.mjs':native,'./NotebookTransfer.jsx':{default:'transfer'},'./NotesEditor.jsx':{default:'notes-editor'},'./NotebookPanel.module.css':{default:{}}});
 const h=await componentHarness(isHub?'app/labs/notebook/NotebookHub.jsx':'app/labs/NotebookPanel.jsx',imports,{window,document,URL:objectURLs,Blob,URLSearchParams,queueMicrotask,setTimeout:fn=>(timers.push(fn),timers.length),requestAnimationFrame:fn=>(fn(),1)});t.after(()=>h.dispose());
 const props=isHub?{}:{workspace:'weather',state:weatherState,sourceBindings:weather.sourceBindings,onRestore(){assert.fail('Export cannot reopen or alter controls');}};
 const render=()=>{const tree=h.render(h.exports.default,props);h.commit();return tree;};render();await settle();
 return {render,downloads,revoked,blobs,timers};
}

test('a native tool downloads only the saved entry and excludes the current unsaved note editor',async t=>{
 const storage=memory(),entry=notebook.saveLocalInvestigation(weather,storage);notebook.saveLocalInvestigation({...weather,title:'UNRELATED',notes:'OTHER-ENTRY-NOTE'},storage);
 const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),v=await view(t,'panel',storage);let tree=v.render();
 findNode(tree,n=>n.type==='notes-editor').props.onChange('UNSAVED-DRAFT');tree=v.render();const button=action(tree,entry);assert.ok(button);assert.match(text(findNode(tree,n=>n.props?.id===button.props['aria-describedby'])),/personal notes.*Unsaved edits excluded/);
 button.props.onClick();assert.equal(v.downloads.length,1);assert.equal(v.downloads[0].filename,'kfm-investigation.json');
 const output=await v.blobs.get(v.downloads[0].url).text();assert.deepEqual(JSON.parse(output).entries,[entry]);assert.doesNotMatch(output,/UNSAVED-DRAFT|OTHER-ENTRY-NOTE/);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);
 assert.match(text(v.render()),/Unsaved edits are excluded/);v.timers.forEach(fn=>fn());assert.deepEqual(v.revoked,[v.downloads[0].url]);
});

test('the hub discloses and downloads one private attachment while full backup still retains the complete book',async t=>{
 const storage=memory(),privateData=await readCountyCSV(new File(['FIPS,Local\n20001,0\n20003,'],'synthetic-private.csv')),entry=notebook.saveLocalInvestigation({...county,privateData},storage);notebook.saveLocalInvestigation(weather,storage);
 const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),v=await view(t,'hub',storage);let tree=v.render();
 findNode(tree,n=>n.props?.['aria-label']===`Edit research notes for ${entry.title}`).props.onClick();tree=v.render();findNode(tree,n=>n.type?.name==='DraftNotes').props.onChange('UNSAVED-HUB-NOTE');tree=v.render();
 const button=action(tree,entry);assert.match(text(findNode(tree,n=>n.props?.id===button.props['aria-describedby'])),/personal notes\s+and private CSV values.*Unsaved edits excluded/);button.props.onClick();
 const output=await v.blobs.get(v.downloads[0].url).text();assert.equal(v.downloads[0].filename,'kfm-investigation.json');assert.deepEqual(JSON.parse(output).entries,[entry]);assert.doesNotMatch(output,/UNSAVED-HUB-NOTE|SAVED-WEATHER-NOTE/);
 assert.match(text(v.render()),/including its private county attachment/);
 findNode(v.render(),n=>n.type==='button'&&n.props.children==='Download full notebook ↓').props.onClick();assert.equal(v.downloads[1].filename,'kfm-local-investigations.json');assert.equal(JSON.parse(await v.blobs.get(v.downloads[1].url).text()).entries.length,2);
 assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);v.timers.forEach(fn=>fn());assert.equal(v.revoked.length,2);
});

for(const kind of ['panel','hub'])test(kind+': a stale displayed entry cannot download a replacement record',async t=>{
 const storage=memory(),entry=notebook.saveLocalInvestigation(weather,storage),v=await view(t,kind,storage),held=action(v.render(),entry);
 notebook.updateLocalInvestigationNotes(entry.id,'OTHER-TAB-NOTE',{storage});const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY);
 held.props.onClick();assert.equal(v.downloads.length,0);assert.equal(v.blobs.size,0);assert.match(text(v.render()),/changed in another tab.*review/i);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);
});

for(const kind of ['panel','hub'])test(kind+': removal after rendering refuses a download and cannot recreate the saved entry',async t=>{
 const storage=memory(),entry=notebook.saveLocalInvestigation(weather,storage),v=await view(t,kind,storage),held=action(v.render(),entry);notebook.deleteLocalInvestigation(entry.id,storage);const before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY);
 held.props.onClick();assert.equal(v.downloads.length,0);assert.equal(v.blobs.size,0);assert.match(text(v.render()),/no longer saved/);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);assert.equal(action(v.render(),entry),undefined);
});

for(const kind of ['panel','hub'])test(kind+': a blocked download still retires its object URL and reports failure',async t=>{
 const storage=memory(),entry=notebook.saveLocalInvestigation(weather,storage),before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),v=await view(t,kind,storage,{blockedDownload:true});
 action(v.render(),entry).props.onClick();assert.equal(v.downloads.length,0);assert.equal(v.blobs.size,1);assert.match(text(v.render()),/Download blocked/);assert.doesNotMatch(text(v.render()),/Downloaded “/);
 v.timers.forEach(fn=>fn());assert.equal(v.revoked.length,1);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);
});
