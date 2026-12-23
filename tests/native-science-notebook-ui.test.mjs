import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as notebook from '../app/labs/notebook.mjs';
import * as stateModel from '../app/labs/investigation-state.mjs';
import * as native from '../app/labs/native-investigations.mjs';
import * as desk from '../app/labs/notebook/desk-state.mjs';
import { componentHarness, findNode, settle } from './component-harness.mjs';

const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};
const selection={station:'USW00003928',year:2024,month:2,units:'imperial',heat:35,wet:2,date:'2024-02-29',view:'rain',cornFrom:'2024-04-01',cornTo:'2024-10-31',event:'wet',eventDays:3};
const text=node=>[node?.props?.children].flat(Infinity).map(value=>typeof value==='string'?value:value&&typeof value==='object'?text(value):'').join(' ');
const button=(tree,label)=>findNode(tree,node=>node.type==='button'&&node.props.children===label);
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
// Components and model share one realm in the app; this VM harness crosses
// realms. Normalize only the comparison arguments at that test boundary.
function storeModule(storage){return {...notebook,sameInvestigationEntry:(left,right)=>notebook.sameInvestigationEntry(JSON.parse(JSON.stringify(left)),JSON.parse(JSON.stringify(right))),listLocalInvestigations:()=>notebook.listLocalInvestigations(storage),getLocalInvestigation:id=>notebook.getLocalInvestigation(id,storage),saveLocalInvestigation:input=>notebook.saveLocalInvestigation(input,storage),deleteLocalInvestigation:id=>notebook.deleteLocalInvestigation(id,storage),exportLocalInvestigations:()=>notebook.exportLocalInvestigations(storage)};}
function browser(search=''){
 const window=new EventTarget(),changes=[],events=[];window.location=new URL('https://example.test/labs/heat-and-rain'+search);
 window.history={state:{router:'retained'},replaceState(owner,_title,path){assert.equal(owner,this.state);changes.push(path);window.location=new URL(path,window.location);}};window.history.pushState=window.history.replaceState;
 const dispatch=window.dispatchEvent.bind(window);window.dispatchEvent=event=>{events.push(event.type);return dispatch(event);};return {window,changes,events};
}
async function panel(storage,props,view=browser()){
 const h=await componentHarness('app/labs/NotebookPanel.jsx',{
  'next/link':{default:'a'},'./notebook.mjs':storeModule(storage),'./investigation-state.mjs':stateModel,'./native-investigations.mjs':native,
  './NotebookTransfer.jsx':{default:'notebook-transfer'},'./NotesEditor.jsx':{default:'notes-editor'},'./NotebookPanel.module.css':{default:{}},
 },{window:view.window,URLSearchParams,queueMicrotask,requestAnimationFrame:fn=>(fn(),1)});
 const render=(next=props)=>{const tree=h.render(h.exports.default,next);h.commit();return tree;};render();await settle();return {h,render,view};
}

test('Save stays disabled until the verified file identity matches the selected native view',async t=>{
 const view=browser(),h=await componentHarness('app/labs/NativeScienceNotebook.jsx',{
  './NotebookPanel.jsx':{default:'notebook-panel'},'./notebook.mjs':notebook,'./native-investigations.mjs':native,'./NativeScienceNotebook.module.css':{default:{}},
 },{window:view.window,Event});t.after(()=>h.dispose());
 const state=native.nativeInvestigationState('weather',selection),bindings=native.nativeSourceBindings('weather',state);
 const render=props=>{const tree=h.render(h.exports.default,{workspace:'weather',selection,ready:true,verifiedBindings:bindings,...props});h.commit();return findNode(tree,node=>node.type==='notebook-panel').props;};
 assert.equal(render({ready:false}).available,false);assert.equal(render({verifiedBindings:{...bindings,'weather-usw00003928':'a'.repeat(64)}}).available,false);
 assert.equal(render({verifiedBindings:undefined}).available,false);const valid=render();assert.equal(valid.available,true);
 const storage=memory(),p=await panel(storage,{...valid,available:false});t.after(()=>p.h.dispose());
 assert.equal(button(p.render(),'Save investigation +').props.disabled,true);button(p.render(),'Save investigation +').props.onClick();assert.deepEqual(notebook.listLocalInvestigations(storage),[]);
 p.render(valid);button(p.render(valid),'Save investigation +').props.onClick();assert.equal(notebook.listLocalInvestigations(storage).length,1);
});

test('reopening targets its own station fingerprints, retains notes, preserves router state and notifies only the native reader',async t=>{
 const storage=memory(),savedState=native.nativeInvestigationState('weather',selection),saved=notebook.saveLocalInvestigation({workspace:'weather',title:'My saved station',state:savedState,sourceBindings:native.nativeSourceBindings('weather',savedState),notes:'PRIVATE-REASONING'},storage);
 const current={...selection,station:'USW00013985',units:'metric'},view=browser('?investigation='+saved.id),seen=[];
 const wrapper=await componentHarness('app/labs/NativeScienceNotebook.jsx',{
  './NotebookPanel.jsx':{default:'notebook-panel'},'./notebook.mjs':notebook,'./native-investigations.mjs':native,'./NativeScienceNotebook.module.css':{default:{}},
 },{window:view.window,Event});t.after(()=>wrapper.dispose());
 const tree=wrapper.render(wrapper.exports.default,{workspace:'weather',selection:current,ready:false}),props=findNode(tree,node=>node.type==='notebook-panel').props;
 const onRestore=props.onRestore, p=await panel(storage,{...props,onRestore(entry){seen.push(entry);onRestore(entry);}},view);t.after(()=>p.h.dispose());
 assert.equal(seen.length,1);assert.equal(seen[0].id,saved.id);assert.equal(findNode(p.render(),node=>node.type==='notes-editor').props.value,'PRIVATE-REASONING');
 const url=view.window.location;assert.equal(url.searchParams.get('station'),selection.station);assert.equal(url.searchParams.get('units'),'imperial');assert.equal(url.searchParams.get('investigation'),saved.id);
 assert.doesNotMatch(url.href,/PRIVATE|notes/);assert.deepEqual(view.events,['kfm-climate-selection']);assert.equal(view.changes.length,1);
});

test('changed fingerprints require review, while deletion after review cannot resurrect a cached entry',async t=>{
 const storage=memory(),state=native.nativeInvestigationState('weather',selection),entry=notebook.saveLocalInvestigation({workspace:'weather',title:'Old source',state,sourceBindings:{'weather-usw00003928':'a'.repeat(64)},notes:'Keep me'},storage),restored=[];
 const props={workspace:'weather',state,sourceBindings:native.nativeSourceBindings('weather',state),onRestore:entry=>restored.push(entry),available:true};
 const p=await panel(storage,props,browser('?investigation='+entry.id));t.after(()=>p.h.dispose());
 let tree=p.render();assert.equal(restored.length,0);assert.ok(findNode(tree,node=>node.props?.['aria-label']==='Review changed sources before reopening'));
 notebook.deleteLocalInvestigation(entry.id,storage);button(tree,'Reopen with current sources').props.onClick();tree=p.render();assert.equal(restored.length,0);assert.match(text(tree),/no longer available/);
 assert.deepEqual(notebook.listLocalInvestigations(storage),[]);
});

test('a changed saved identity must be reviewed again instead of applying a newer unreviewed snapshot',async t=>{
 const storage=memory(),state=native.nativeInvestigationState('weather',selection),entry=notebook.saveLocalInvestigation({workspace:'weather',title:'Original question',state,sourceBindings:{'weather-usw00003928':'a'.repeat(64)},notes:'Original notes'},storage),restored=[];
 const props={workspace:'weather',state,sourceBindings:native.nativeSourceBindings('weather',state),onRestore:entry=>restored.push(entry),available:true};
 const p=await panel(storage,props,browser('?investigation='+entry.id));t.after(()=>p.h.dispose());
 let tree=p.render();const changed=JSON.parse(notebook.exportLocalInvestigations(storage));changed.entries[0].state.units='metric';changed.entries[0].notes='Other tab notes';
 notebook.deleteLocalInvestigation(entry.id,storage);notebook.importNotebook(JSON.stringify(changed),storage);
 button(tree,'Reopen with current sources').props.onClick();tree=p.render();assert.equal(restored.length,0);assert.match(text(tree),/changed while you were reviewing/);
 assert.equal(findNode(tree,node=>node.type==='notes-editor').props.value,'');assert.equal(notebook.getLocalInvestigation(entry.id,storage).notes,'Other tab notes');
});

test('explicit source review applies supported settings and notes without rewriting the saved fingerprints',async t=>{
 const storage=memory(),state=native.nativeInvestigationState('weather',selection),entry=notebook.saveLocalInvestigation({workspace:'weather',title:'Earlier source',state,sourceBindings:{'weather-usw00003928':'a'.repeat(64)},notes:'Keep original reasoning'},storage),before=storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),restored=[];
 const props={workspace:'weather',state,sourceBindings:native.nativeSourceBindings('weather',state),onRestore:value=>restored.push(value),available:true};
 const p=await panel(storage,props,browser('?investigation='+entry.id));t.after(()=>p.h.dispose());
 assert.equal(restored.length,0);button(p.render(),'Reopen with current sources').props.onClick();
 const tree=p.render();assert.equal(restored.length,1,text(tree));assert.deepEqual(restored[0].state,state);
 assert.equal(findNode(tree,node=>node.type==='notes-editor').props.value,'Keep original reasoning');
 assert.match(text(tree),/original saved entry is kept/);assert.equal(storage.getItem(notebook.NOTEBOOK_STORAGE_KEY),before);
});

test('a refused history update preserves the current view and draft notes and shows a recoverable error',async t=>{
 const storage=memory(),state=native.nativeInvestigationState('weather',selection),entry=notebook.saveLocalInvestigation({workspace:'weather',title:'Saved view',state,sourceBindings:native.nativeSourceBindings('weather',state),notes:'Saved notes'},storage),view=browser();
 view.window.history.replaceState=()=>{throw new Error('PRIVATE INTERNAL HISTORY ERROR');};const original=view.window.location.href;
 const h=await componentHarness('app/labs/NativeScienceNotebook.jsx',{'./NotebookPanel.jsx':{default:'notebook-panel'},'./notebook.mjs':notebook,'./native-investigations.mjs':native,'./NativeScienceNotebook.module.css':{default:{}}},{window:view.window,Event});t.after(()=>h.dispose());
 const wrapped=h.render(h.exports.default,{workspace:'weather',selection,ready:true,verifiedBindings:native.nativeSourceBindings('weather',state)}),props=findNode(wrapped,node=>node.type==='notebook-panel').props;
 const p=await panel(storage,props,view);t.after(()=>p.h.dispose());findNode(p.render(),node=>node.type==='notes-editor').props.onChange('Unsaved current reasoning');
 button(p.render(),'Reopen ↗').props.onClick();const tree=p.render();
 assert.equal(view.window.location.href,original);assert.deepEqual(view.events,[]);
 assert.equal(findNode(tree,node=>node.type==='notes-editor').props.value,'Unsaved current reasoning');
 assert.match(text(tree),/could not apply the saved settings/);assert.doesNotMatch(text(tree),/PRIVATE INTERNAL/);assert.equal(notebook.getLocalInvestigation(entry.id,storage).notes,'Saved notes');
});

test('ambiguous investigation links cannot choose one saved record implicitly',async t=>{
 const storage=memory(),state=native.nativeInvestigationState('weather',selection),entry=notebook.saveLocalInvestigation({workspace:'weather',title:'Saved view',state,sourceBindings:native.nativeSourceBindings('weather',state)},storage),restored=[];
 const p=await panel(storage,{workspace:'weather',state,sourceBindings:native.nativeSourceBindings('weather',state),onRestore:value=>restored.push(value)},browser('?investigation='+entry.id+'&investigation=other'));t.after(()=>p.h.dispose());
 assert.equal(restored.length,0);assert.match(text(p.render()),/more than one investigation/);
});

test('the actual six native readers replay every saved selector, including drought harvest years and weather units',async t=>{
 const definitions=[
  ['weather','heat-and-rain','heat-and-rain','climateSelection',selection],
  ['drought','county-drought','county-drought','droughtSelection',{countyId:'20055',compareId:'20177',fromYear:2021,toYear:2024,level:3,threshold:42.25,date:'2024-02-27',wheatA:2021,wheatB:2024}],
  ['soil','soil-profile','soil-profile','soilSelection',{station:'03067',year:2024,month:2,depth:100,variable:'temperature',date:'2024-02-29'}],
  ['air','daily-air-quality','daily-air-quality','airSelection',{county:'20177',year:2024,month:2,threshold:151,date:'2024-02-29'}],
  ['sunlight','sunlight-and-sky','sunlight-and-sky','sunlightSelection',{primary:'topeka',comparison:'wichita',year:2024,month:2,date:'2024-02-29'}],
 ];
 for(const [workspace,folder,file,reader,selected] of definitions){
  const path=`app/labs/${folder}/${file}.jsx`,imports={};
  for(const [,name] of (await readFile(path,'utf8')).matchAll(/^import\s+[^;]+?\s+from\s+['"]([^'"]+)['"];?/gm)){
   if(name==='react')continue;imports[name]=name.endsWith('.mjs')?await import(pathToFileURL(resolve(dirname(path),name)).href):{default:{}};
  }
  const h=await componentHarness(path,imports,{URLSearchParams});t.after(()=>h.dispose());const manifest=JSON.parse(await readFile(`app/labs/${folder}/snapshot-manifest.json`,'utf8'));
  const state=native.nativeInvestigationState(workspace,selected),url=new URL(native.nativeInvestigationPath(workspace,state),'https://example.test');
  const actual=h.exports[reader](manifest,url.search);
  for(const [key,value] of Object.entries(selected))assert.equal(actual[key],value,workspace+' '+key);
 }
 const {comparisonSelection}=await import('../app/science/compare/comparison-selection.mjs');
 const selected={year:2024,compareYear:2022,place:'wichita'},state=native.nativeInvestigationState('comparison',selected);
 assert.deepEqual(comparisonSelection(new URL(native.nativeInvestigationPath('comparison',state),'https://example.test').search),selected);
});

test('the notebook hub exposes native labels, correct reopen routes and editable notes without leaking notes into links',async t=>{
 const storage=memory(),state=native.nativeInvestigationState('weather',selection),entry=notebook.saveLocalInvestigation({workspace:'weather',title:'Saved heat question',state,sourceBindings:native.nativeSourceBindings('weather',state),notes:'PRIVATE-HUB-NOTE'},storage),view=browser();
 const h=await componentHarness('app/labs/notebook/NotebookHub.jsx',{
  'next/link':{default:'a'},'../notebook.mjs':storeModule(storage),'../investigation-state.mjs':stateModel,'./desk-state.mjs':desk,
  '../NotebookTransfer.jsx':{default:'notebook-transfer'},'../NotesEditor.jsx':{default:'notes-editor'},'../StarterInvestigations.jsx':{default:'starters'},'./notebook.module.css':{default:{}},
 },{window:view.window,queueMicrotask,requestAnimationFrame:fn=>(fn(),1)});t.after(()=>h.dispose());
 const render=()=>{const tree=h.render(h.exports.default,{});h.commit();return tree;};render();await settle();const tree=render();
 assert.match(text(tree),/Heat & Rain/);assert.match(text(tree),/PRIVATE-HUB-NOTE/);
 const link=findNode(tree,node=>node.props?.href?.includes('investigation='+entry.id));assert.equal(link.props.href,'/labs/heat-and-rain?investigation='+entry.id);assert.doesNotMatch(link.props.href,/PRIVATE/);
 assert.ok(findNode(tree,node=>node.type==='button'&&node.props['aria-label']==='Edit research notes for Saved heat question'));
 const item=findNode(tree,node=>node.type==='li'&&node.props['aria-labelledby']);assert.equal(item.props['aria-labelledby'],'investigation-title-'+entry.id);
 assert.ok(findNode(item,node=>node.type==='h3'&&node.props.id===item.props['aria-labelledby']&&node.props.children==='Saved heat question'));
 assert.ok(findNode(item,node=>node.type==='summary'&&node.props['aria-label']==='Inspect saved sources for Saved heat question'));
});

test('all five lab components expose Save only for the file identities that actually finished verification',async t=>{
 const definitions=[['heat-and-rain','heat-and-rain','weather','loadClimateSnapshot'],['county-drought','county-drought','drought','loadDroughtSnapshot'],['soil-profile','soil-profile','soil','loadSoilSnapshot'],['daily-air-quality','daily-air-quality','air','loadAirSnapshot'],['sunlight-and-sky','sunlight-and-sky','sunlight','loadSunlightSnapshot']];
 for(const [folder,file,workspace,loaderName] of definitions){
  const path=`app/labs/${folder}/${file}.jsx`,imports={},calls=[];
  for(const [,name] of (await readFile(path,'utf8')).matchAll(/^import\s+[^;]+?\s+from\s+['"]([^'"]+)['"];?/gm)){
   if(name==='react')continue;
   if(name==='../NativeScienceNotebook.jsx')imports[name]={default:'native-science-notebook'};
   else if(name==='./snapshot-loader.mjs')imports[name]={[loaderName]:(descriptor,options)=>{const pending=deferred();calls.push({descriptor,options,...pending});return pending.promise;}};
   else imports[name]=name.endsWith('.mjs')?await import(pathToFileURL(resolve(dirname(path),name)).href):{default:name==='next/link'?'a':{}};
  }
  const manifest=JSON.parse(await readFile(`app/labs/${folder}/snapshot-manifest.json`,'utf8')),view=browser();view.window.location=new URL('https://example.test/labs/'+folder);
  const h=await componentHarness(path,imports,{window:view.window,URLSearchParams,Event});t.after(()=>h.dispose());
  const render=(nextManifest=manifest)=>{const tree=h.render(h.exports.default,{manifest:nextManifest});h.commit();return findNode(tree,node=>node.type==='native-science-notebook').props;};
  assert.equal(render().ready,false,workspace+' pending read');assert.ok(calls.length);
  for(const call of calls){
   const descriptor=call.descriptor.snapshot??call.descriptor;let data=JSON.parse(await readFile(new URL('../public'+descriptor.url,import.meta.url),'utf8'));
   if(workspace==='weather')data=(await import('../app/labs/heat-and-rain/climate-model.mjs')).validateSnapshot(data,descriptor);
   if(workspace==='drought')data=(await import('../app/labs/county-drought/drought-model.mjs')).validateDroughtSnapshot(data,manifest);
   if(workspace==='soil')data=(await import('../app/labs/soil-profile/soil-model.mjs')).validateSoilSnapshot(data,descriptor);
   if(workspace==='air')data=(await import('../app/labs/daily-air-quality/air-model.mjs')).validateAirSnapshot(data,manifest);
   if(workspace==='sunlight')data=(await import('../app/labs/sunlight-and-sky/sunlight-model.mjs')).validateSunlightSnapshot(data,descriptor);
   call.resolve(data);
  }
  await settle();const loaded=render();assert.equal(loaded.ready,true,workspace+' verified read');
  const state=native.nativeInvestigationState(workspace,loaded.selection);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.verifiedBindings)),native.nativeSourceBindings(workspace,state));
  if(workspace==='drought'){
   const tree=h.render(h.exports.default,{manifest}),replay=findNode(tree,node=>node.type===h.exports.WinterWheatReplay);h.commit();
   replay.props.onYears(2021,2024);const updated=render();assert.equal(updated.selection.wheatA,2021);assert.equal(updated.selection.wheatB,2024);
   assert.equal(view.window.location.searchParams.get('wheatA'),'2021');assert.equal(view.window.location.searchParams.get('wheatB'),'2024');
  }
  if(['weather','soil'].includes(workspace)){
   const changed=structuredClone(manifest),id=loaded.selection.station;changed.stations.find(item=>item.id===id).sha256='a'.repeat(64);
   assert.equal(render(changed).ready,false,workspace+' same ID with changed source bytes');
  }
 }
});

test('an empty shared notebook offers the science directory and all eight workspace filters',async t=>{
 const storage=memory(),view=browser();
 const h=await componentHarness('app/labs/notebook/NotebookHub.jsx',{
  'next/link':{default:'a'},'../notebook.mjs':storeModule(storage),'../investigation-state.mjs':stateModel,'./desk-state.mjs':desk,
  '../NotebookTransfer.jsx':{default:'notebook-transfer'},'../NotesEditor.jsx':{default:'notes-editor'},'../StarterInvestigations.jsx':{default:'starters'},'./notebook.module.css':{default:{}},
 },{window:view.window,queueMicrotask,requestAnimationFrame:fn=>(fn(),1)});t.after(()=>h.dispose());
 const render=()=>{const tree=h.render(h.exports.default,{});h.commit();return tree;};render();await settle();const tree=render();
 assert.ok(findNode(tree,node=>node.props?.href==='/science'&&node.props.children==='Choose a science tool ↗'));
 assert.match(text(tree),/Explore a science tool/);assert.doesNotMatch(text(tree),/both workspaces/);
 for(const {label,id} of stateModel.INVESTIGATION_WORKSPACES){const labelText=id==='county'?'County':id==='signal'?'Signal':label;assert.ok(button(tree,labelText),label);}
});
