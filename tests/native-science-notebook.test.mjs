import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { nativeInvestigationState, nativeInvestigationPath, nativeSourceBindings, validateNativeInvestigationState } from '../app/labs/native-investigations.mjs';
import { currentSourceBindings, investigationPath, validateInvestigationState } from '../app/labs/investigation-state.mjs';
import { saveLocalInvestigation, listLocalInvestigations, getLocalInvestigation, exportLocalInvestigations, importNotebook, previewNotebookImport, deleteLocalInvestigation, updateLocalInvestigationNotes, NOTEBOOK_STORAGE_KEY, NOTEBOOK_FORMAT_V2 } from '../app/labs/notebook.mjs';
import { createStarterNotebook } from '../app/labs/starter-investigations.mjs';
import { readCountyCSV } from '../app/labs/county-csv.mjs';

const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};
const cases={
 weather:{station:'USW00003928',year:2024,month:2,units:'imperial',heat:35,wet:2,date:'2024-02-29',view:'rain',cornFrom:'2024-04-01',cornTo:'2024-10-31',event:'wet',eventDays:3},
 drought:{countyId:'20055',compareId:'20177',fromYear:2020,toYear:2024,level:3,threshold:42.25,date:'2024-02-27',wheatA:2021,wheatB:2024},
 soil:{station:'03067',year:2024,month:2,depth:100,variable:'temperature',date:'2024-02-29'},
 air:{county:'20177',year:2024,month:2,threshold:151,date:'2024-02-29'},
 sunlight:{primary:'topeka',comparison:'wichita',year:2024,month:2,date:'2024-02-29'},
 comparison:{year:2024,compareYear:2022,place:'wichita'},
};

for(const [workspace,selection] of Object.entries(cases))test(`${workspace}: save, notes, export/import and reopen retain exact settings and fingerprints`,()=>{
 const storage=memory(),state=nativeInvestigationState(workspace,selection),bindings=nativeSourceBindings(workspace,state);
 const entry=saveLocalInvestigation({workspace,title:`Synthetic ${workspace}`,state,sourceBindings:bindings,notes:'PRIVATE-NOTE-NEVER-IN-URL'},storage);
 assert.equal(JSON.parse(storage.getItem(NOTEBOOK_STORAGE_KEY)).format,NOTEBOOK_FORMAT_V2);
 assert.deepEqual(getLocalInvestigation(entry.id,storage).state,state);assert.deepEqual(currentSourceBindings(workspace,state),bindings);
 const publicPath=nativeInvestigationPath(workspace,state),reopen=investigationPath(entry);
 assert.doesNotMatch(publicPath,/PRIVATE|notes|investigation=/);assert.doesNotMatch(reopen,/PRIVATE|notes|station=/);
 assert.equal(new URL(reopen,'https://example.test').searchParams.get('investigation'),entry.id);
 const exported=exportLocalInvestigations(storage),target=memory();assert.equal(previewNotebookImport(exported,target).additions,1);
 assert.equal(importNotebook(exported,target).added,1);assert.equal(importNotebook(exported,target).duplicates,1);
 assert.deepEqual(listLocalInvestigations(target),[entry]);
 const updated=updateLocalInvestigationNotes(entry.id,'New reasoning',{expectedEntry:entry,expectedNotes:entry.notes,storage:target});
 assert.deepEqual(updated.state,state);assert.deepEqual(updated.sourceBindings,bindings);
 assert.equal(new URL(nativeInvestigationPath(workspace,state,entry.id),'https://example.test').searchParams.get('investigation'),entry.id);
});

test('v1 entries and private county attachments survive the v2 extension and return to v1-only export without loss',async()=>{
 const storage=memory(),legacy=JSON.parse(createStarterNotebook());importNotebook(JSON.stringify(legacy),storage);
 const privateData=await readCountyCSV(new File(['FIPS,Local\n20001,0'],'private-synthetic.csv'));
 saveLocalInvestigation({workspace:'county',title:'Private attachment retained',state:{countyA:'20001',countyB:'20003',mapMetric:'csv_0'},sourceBindings:currentSourceBindings('county'),privateData,notes:'PRIVATE-COUNTY-NOTE'},storage);
 const before=listLocalInvestigations(storage),legacyWire=exportLocalInvestigations(storage);assert.equal(JSON.parse(legacyWire).format,NOTEBOOK_STORAGE_KEY);
 const state=nativeInvestigationState('soil',cases.soil),added=saveLocalInvestigation({workspace:'soil',title:'New native view',state,sourceBindings:nativeSourceBindings('soil',state)},storage);
 assert.deepEqual(listLocalInvestigations(storage).slice(1),before);
 const nativeWire=exportLocalInvestigations(storage),copy=memory();importNotebook(nativeWire,copy);
 assert.deepEqual(listLocalInvestigations(copy),listLocalInvestigations(storage));
 deleteLocalInvestigation(added.id,storage);assert.equal(JSON.parse(exportLocalInvestigations(storage)).format,NOTEBOOK_STORAGE_KEY);
 assert.deepEqual(listLocalInvestigations(storage),before);
});

test('new native types cannot be mislabeled as v1, hide private values or silently merge conflicting IDs',()=>{
 const storage=memory(),state=nativeInvestigationState('weather',cases.weather);
 const entry=saveLocalInvestigation({workspace:'weather',title:'Strict public selectors',state,sourceBindings:nativeSourceBindings('weather',state)},storage),before=storage.getItem(NOTEBOOK_STORAGE_KEY);
 const wire=JSON.parse(exportLocalInvestigations(storage));wire.format=NOTEBOOK_STORAGE_KEY;
 assert.throws(()=>importNotebook(JSON.stringify(wire),storage),/v1 or v2/);assert.equal(storage.getItem(NOTEBOOK_STORAGE_KEY),before);
 wire.format=NOTEBOOK_FORMAT_V2;wire.entries[0].state.notes='PRIVATE';assert.throws(()=>importNotebook(JSON.stringify(wire),storage),/Unsupported|Invalid/);assert.equal(storage.getItem(NOTEBOOK_STORAGE_KEY),before);
 delete wire.entries[0].state.notes;wire.entries[0].notes='Conflicting note';assert.throws(()=>importNotebook(JSON.stringify(wire),storage),/conflicts/);assert.equal(storage.getItem(NOTEBOOK_STORAGE_KEY),before);
 for(const bad of [null,123,'../bad'])assert.throws(()=>nativeInvestigationPath('weather',state,bad),/identifier/);
 assert.throws(()=>validateInvestigationState('weather',state,{privateData:{rows:[]}}),/private county/);
 assert.equal(getLocalInvestigation(entry.id,storage).notes,undefined);
});

test('malformed native settings and query text cannot be normalized into a different saved investigation',()=>{
 for(const workspace of Object.keys(cases)){
  const state=nativeInvestigationState(workspace,cases[workspace]);
  for(const patch of [{lat:'39.12345'},{token:'secret'},{year:'2026'},{url:'https://evil.example/'},{date:'2024-02-30'}]){
   const bad={...state,...patch};assert.throws(()=>validateNativeInvestigationState(workspace,bad),/Invalid|Unsupported/);
  }
  const missing={...state};delete missing[Object.keys(state)[0]];assert.throws(()=>validateNativeInvestigationState(workspace,missing),/Invalid/);
 }
 const drought=nativeInvestigationState('drought',cases.drought);
 assert.throws(()=>validateNativeInvestigationState('drought',{...drought,wheatB:drought.wheatA}),/Unsupported/);
 assert.throws(()=>validateNativeInvestigationState('drought',{...drought,from:'2025',to:'2024'}),/Unsupported/);
});

test('fingerprints name the exact selected captured display files, including deduplicated sunlight and four-source comparison',async()=>{
 const paths=['heat-and-rain','county-drought','soil-profile','daily-air-quality','sunlight-and-sky'];
 const manifests=Object.fromEntries(await Promise.all(paths.map(async path=>[path,JSON.parse(await readFile(new URL(`../app/labs/${path}/snapshot-manifest.json`,import.meta.url),'utf8'))])));
 const descriptors=paths.flatMap(path=>{const m=manifests[path];return m.snapshot?[m.snapshot]:(m.stations??m.points);});
 const known=new Set();
 for(const descriptor of descriptors){const data=await readFile(new URL('../public'+descriptor.url,import.meta.url));assert.equal(createHash('sha256').update(data).digest('hex'),descriptor.sha256);known.add(descriptor.sha256);}
 for(const [workspace,selection] of Object.entries(cases))for(const hash of Object.values(nativeSourceBindings(workspace,nativeInvestigationState(workspace,selection))))assert.equal(known.has(hash),true);
 const same={...cases.sunlight,comparison:cases.sunlight.primary};assert.equal(Object.keys(nativeSourceBindings('sunlight',nativeInvestigationState('sunlight',same))).length,1);
 assert.equal(Object.keys(nativeSourceBindings('comparison',nativeInvestigationState('comparison',cases.comparison))).length,4);
});

test('a failed v2 write and the twelve-entry cap preserve the existing notebook byte for byte',()=>{
 const storage=memory();importNotebook(createStarterNotebook(),storage);const before=storage.getItem(NOTEBOOK_STORAGE_KEY),state=nativeInvestigationState('air',cases.air);
 const input={workspace:'air',title:'New view',state,sourceBindings:nativeSourceBindings('air',state)};
 assert.throws(()=>saveLocalInvestigation(input,{getItem:()=>before,setItem(){throw Error('quota');}}),/could not save/);assert.equal(storage.getItem(NOTEBOOK_STORAGE_KEY),before);
 for(let n=3;n<12;n++)saveLocalInvestigation({...input,title:'Synthetic '+n},storage);
 const full=storage.getItem(NOTEBOOK_STORAGE_KEY);assert.throws(()=>saveLocalInvestigation(input,storage),/12 investigations/);assert.equal(storage.getItem(NOTEBOOK_STORAGE_KEY),full);
});
