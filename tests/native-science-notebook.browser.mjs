import assert from 'node:assert/strict';
import { join } from 'node:path';
import { compareAddress } from '../app/compare/compare-address.mjs';
import { NOTEBOOK_DESK_STATE_KEY } from '../app/labs/notebook/desk-state.mjs';
import { nativeInvestigationState, nativeInvestigationPath, nativeSourceBindings } from '../app/labs/native-investigations.mjs';

// Authored for the existing isolated production-browser lane. These journeys
// use shipped captured display files and a disposable browser notebook only.
const selections={
 weather:{station:'USW00003928',year:2024,month:2,units:'imperial',heat:35,wet:2,date:'2024-02-29',view:'rain',cornFrom:'2024-04-01',cornTo:'2024-10-31',event:'wet',eventDays:3},
 drought:{countyId:'20055',compareId:'20177',fromYear:2020,toYear:2024,level:3,threshold:42.25,date:'2024-02-27',wheatA:2021,wheatB:2024},
 soil:{station:'03067',year:2024,month:2,depth:100,variable:'temperature',date:'2024-02-29'},
 air:{county:'20177',year:2024,month:2,threshold:151,date:'2024-02-29'},
 sunlight:{primary:'topeka',comparison:'wichita',year:2024,month:2,date:'2024-02-29'},
 comparison:{year:2024,compareYear:2022,place:'wichita'},
};
const storageKey='kfm-science-notebook-v1';
export async function nativeScienceNotebookBrowser(t,{scienceFollowup,origin,width,height}){
 const {p,enter,fill,capture,downloaded,downloadPath}=await scienceFollowup(t,width,height),saved=[];
 const button=(scope,label)=>`[...document.querySelectorAll(${JSON.stringify(scope+' button')})].find(e=>e.textContent.trim()===${JSON.stringify(label)})`;
 const stored=`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)}))`;
 await p.call('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__notebookCopiedLink=value;}}});`});
 try{
  await p.call('Page.navigate',{url:new URL('/labs/notebook',origin).href});
  await p.wait(`!!document.querySelector('#notebook-title')`,'the actual notebook hub loads');
  await p.evaluate(`localStorage.removeItem(${JSON.stringify(storageKey)})`);
  for(const [workspace,selection] of Object.entries(selections)){
   const state=nativeInvestigationState(workspace,selection),path=nativeInvestigationPath(workspace,state),title='CI notebook '+workspace,note='PRIVATE-NOTE-'+workspace;
   await p.call('Page.navigate',{url:new URL(path,origin).href});
   const save=button('#science-notebook','Save investigation +');
   await p.wait(`(${save})&&!(${save}).disabled`,'selected '+workspace+' source files finish verification');
   // On the Compare page saving is one of the closed parts below the answer.
   const closed=`document.querySelector('#science-notebook').closest('details:not([open])')`;
   if(await p.evaluate(`!!(${closed})`)){await enter(`(${closed}??document).querySelector('summary')`);await p.wait(`!(${closed})`,'the saving part opens');}
   await fill(`document.querySelector('#science-notebook input[type=text]')`,title);
   await fill(`document.querySelector('#science-notebook textarea')`,note);
   const formMetrics=await p.evaluate(`(()=>{
    const root=document.querySelector('#science-notebook'),label=root.querySelector('label[for="${workspace}-research-notes"]'),counter=label.nextElementSibling;
    const action=[...root.querySelectorAll('button')].find(e=>e.textContent==='Save investigation +'),local=root.querySelector('a[href="/labs/notebook"]');
    const size=e=>parseFloat(getComputedStyle(e).fontSize);
    return {counter:size(counter),guidance:size(action.parentElement.querySelector('span')),local:size(local),localHeight:local.getBoundingClientRect().height};
   })()`);
   for(const key of ['counter','guidance','local'])assert.ok(formMetrics[key]>=12,workspace+' notebook '+key+' remains readable');
   assert.ok(formMetrics.localHeight>=44,workspace+' saved-research navigation keeps its target');
   if(workspace==='weather')await capture('native-notebook-form','#science-notebook');
   await enter(save);
   await p.wait(`(${stored})?.entries.some(e=>e.workspace===${JSON.stringify(workspace)}&&e.title===${JSON.stringify(title)})`,'native Save writes '+workspace);
   const entry=await p.evaluate(`(${stored}).entries.find(e=>e.workspace===${JSON.stringify(workspace)})`);
   assert.deepEqual(entry.state,state);assert.deepEqual(entry.sourceBindings,nativeSourceBindings(workspace,state));assert.equal(entry.notes,note);saved.push(entry);
   // A fresh page has only the opaque ID. Its real component must restore the
   // native selectors and notes, not merely preserve an existing query string.
   const bare=path.split('?')[0]+'?investigation='+entry.id;
   await p.call('Page.navigate',{url:new URL(bare,origin).href});
   await p.wait(`document.querySelector('#science-notebook textarea')?.value===${JSON.stringify(note)}&&(${save})&&!(${save}).disabled`,'ID-only '+workspace+' reopen restores notes and re-verifies the target files');
   assert.equal(await p.evaluate('location.pathname+location.search'),compareAddress(nativeInvestigationPath(workspace,state,entry.id)));
   assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'),false,'the notebook fits the viewport');
   if(workspace==='weather'){
    await enter(button('main','Copy analysis link ↗'));
    await p.wait(`typeof window.__notebookCopiedLink==='string'`,'native sharing completes against the disposable clipboard fixture');
    const link=await p.evaluate('window.__notebookCopiedLink'),url=new URL(link);
    assert.equal(url.searchParams.has('investigation'),false);assert.doesNotMatch(link,/PRIVATE|notes/);assert.equal(url.searchParams.get('station'),state.station);
   }
   if(workspace==='drought'){
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('#winter-wheat-replay select')].map(e=>e.value)`),['2021','2024']);
   }
  }
  await p.call('Page.navigate',{url:new URL('/labs/notebook',origin).href});
  await p.wait(`document.querySelectorAll('[aria-label^="Open saved investigation CI notebook "]').length===6`,'the unified hub links all six saved tools');
  const first=saved[0],edit=`document.querySelector('[aria-label="Edit research notes for CI notebook weather"]')`;
  await enter(edit);
  await fill(`document.querySelector('#notes-draft-${first.id}')`,'PRIVATE-UPDATED-NOTE');
  await enter(button('[aria-label="Edit research notes for CI notebook weather"]','Save notes'));
  await p.wait(`(${stored}).entries.find(e=>e.id===${JSON.stringify(first.id)})?.notes==='PRIVATE-UPDATED-NOTE'`,'hub editing saves reasoning against the original analysis');
  const edited=await p.evaluate(`(${stored}).entries.find(e=>e.id===${JSON.stringify(first.id)})`);
  assert.deepEqual(edited.state,first.state);assert.deepEqual(edited.sourceBindings,first.sourceBindings);
  await p.wait(`document.activeElement===(${edit})`,'saved-note focus return completes before composing the desk capture');
  const deskMetrics=await p.evaluate(`(()=>{
   const size=e=>parseFloat(getComputedStyle(e).fontSize);
   return [...document.querySelectorAll('li[aria-labelledby^="investigation-title-"]')].map(item=>{
    const heading=document.getElementById(item.getAttribute('aria-labelledby')),meta=heading.previousElementSibling,summary=item.querySelector('summary[aria-label^="Inspect saved sources"]');
    return {label:size(meta.querySelector('span')),date:size(meta.querySelector('time')),sourceStatus:size(heading.nextElementSibling),summaryFont:size(summary),summaryHeight:summary.getBoundingClientRect().height,
     actions:[...item.querySelectorAll('button,a[href]')].map(e=>({name:e.getAttribute('aria-label')||e.textContent,font:size(e),height:e.getBoundingClientRect().height}))};
   });
  })()`);
  assert.equal(deskMetrics.length,6);
  for(const item of deskMetrics){
   for(const key of ['label','date','sourceStatus','summaryFont'])assert.ok(item[key]>=12,key+' remains readable');
   assert.ok(item.summaryHeight>=44,'native source disclosure keeps its reading target');
   assert.ok(item.actions.every(action=>action.height>=44&&action.font>=12),'entry actions keep readable, reachable targets');
  }
  await capture('native-notebook-hub','#saved-title');
  const inspect=`document.querySelector('li[aria-labelledby="investigation-title-${first.id}"] summary[aria-label^="Inspect saved sources"]')`;
  await enter(inspect);await p.wait(`(${inspect}).parentElement.open`,'the actual saved-source disclosure opens');
  const displayedHashes=await p.evaluate(`[...(${inspect}).parentElement.querySelectorAll('code')].map(e=>e.textContent)`);
  assert.deepEqual(displayedHashes,Object.values(first.sourceBindings),'larger source text retains every fingerprint character');
  assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'),false,'expanded fingerprints wrap within the reading viewport');
  await capture('native-notebook-sources','#investigation-title-'+first.id);
  await enter(`document.querySelector('[aria-label="Download saved investigation CI notebook weather as notebook JSON"]')`);
  const single=JSON.parse(await downloaded('kfm-investigation.json'));
  assert.equal(single.format,'kfm-science-notebook-v2');assert.deepEqual(single.entries,[edited],'one-entry backup retains only the selected saved analysis and its saved reasoning');
  assert.equal(await p.evaluate(`(${stored}).entries.length`),6,'exporting one entry cannot change the source notebook');
  await enter(button('main','Download full notebook ↓'));
  const document=JSON.parse(await downloaded('kfm-local-investigations.json'));
  assert.equal(document.format,'kfm-science-notebook-v2');assert.equal(document.entries.length,6);assert.equal(document.entries.find(e=>e.id===first.id).notes,'PRIVATE-UPDATED-NOTE');
  // Simulate a fresh browser destination, never an owner store. Use the native
  // file input and inspect the preview before the explicit additive commit.
  // SSR exposes the file input before React attaches onChange. Wait for
  // the hydrated empty destination after both reloads, not just the input.
  const freshDestination=`[...document.querySelectorAll('main dt')].some(dt=>dt.textContent.trim()==='Saved / 12' && dt.nextElementSibling?.textContent==='0') && !!document.querySelector('input[aria-label="Choose science notebook JSON to preview"]')`;
  await p.evaluate(`localStorage.removeItem(${JSON.stringify(storageKey)})`);await p.call('Page.reload');
  await p.wait(freshDestination,'the fresh notebook exposes its import control');
  {
   const {root}=await p.call('DOM.getDocument'),{nodeId}=await p.call('DOM.querySelector',{nodeId:root.nodeId,selector:'input[aria-label="Choose science notebook JSON to preview"]'});
   await p.call('DOM.setFileInputFiles',{nodeId,files:[join(downloadPath,'kfm-investigation.json')]});
   await p.wait(`!!(${button('main','Add 1 investigation to this browser')})`,'a one-entry backup uses the existing import preview');
   assert.equal(await p.evaluate(`localStorage.getItem(${JSON.stringify(storageKey)})`),null,'single-entry preview cannot write the destination');
   await enter(button('main','Add 1 investigation to this browser'));
   await p.wait(`(${stored})?.entries.length===1`,'explicit import restores only the selected saved entry');
   assert.deepEqual(await p.evaluate(`(${stored}).entries`),single.entries);
   await capture('native-notebook-single-import','#saved-title');
   await p.evaluate(`localStorage.removeItem(${JSON.stringify(storageKey)})`);await p.call('Page.reload');
   await p.wait(freshDestination,'a fresh disposable destination still accepts the original full-book backup');
  }
  const {root}=await p.call('DOM.getDocument'),{nodeId}=await p.call('DOM.querySelector',{nodeId:root.nodeId,selector:'input[aria-label="Choose science notebook JSON to preview"]'});
  await p.call('DOM.setFileInputFiles',{nodeId,files:[join(downloadPath,'kfm-local-investigations.json')]});
  await p.wait(`!!(${button('main','Add 6 investigations to this browser')})`,'the actual downloaded v2 file previews all native entries');
  assert.equal(await p.evaluate(`localStorage.getItem(${JSON.stringify(storageKey)})`),null,'preview cannot write the destination');
  await enter(button('main','Add 6 investigations to this browser'));
  await p.wait(`(${stored})?.entries.length===6`,'the explicit import restores the six entries');
  assert.deepEqual(await p.evaluate(`(${stored}).entries`),document.entries);
  await fill(`document.querySelector('input[type=search]')`,'PRIVATE-UPDATED-NOTE');
  await enter(button('[aria-label="Filter investigations by workspace"]','Heat & Rain'));
  await p.wait(`document.querySelectorAll('[aria-label^="Open saved investigation CI notebook "]').length===1`,'the notebook search and workspace filter select one investigation');
  assert.equal(await p.evaluate(`history.state[${JSON.stringify(NOTEBOOK_DESK_STATE_KEY)}]?.query`),'PRIVATE-UPDATED-NOTE');
  assert.equal(await p.evaluate('location.search'),'','private note-search text stays out of the address');
  await enter(`document.querySelector('[aria-label="Open saved investigation CI notebook weather"]')`);
  await p.wait(`document.querySelector('#science-notebook textarea')?.value==='PRIVATE-UPDATED-NOTE'`,'an imported investigation reopens with its updated reasoning');
  assert.equal(await p.evaluate('location.pathname+location.search'),nativeInvestigationPath('weather',first.state,first.id));
  await p.evaluate('history.back()');
  await p.wait(`location.pathname==='/labs/notebook'&&document.querySelector('input[type=search]')?.value==='PRIVATE-UPDATED-NOTE'`,'Back restores the local notebook search');
  await p.wait(`document.activeElement?.getAttribute('aria-label')==='Open saved investigation CI notebook weather'`,'Back returns keyboard focus to the saved investigation');
  assert.equal(await p.evaluate(`([...document.querySelectorAll('[aria-label="Filter investigations by workspace"] button')].find(e=>e.textContent==='Heat & Rain')).getAttribute('aria-pressed')`),'true');
  assert.equal(await p.evaluate('location.search'),'');
  assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'),false);
 }finally{t.diagnostic(JSON.stringify({boundary:'Disposable notebook; shipped captured files; synthetic CI only. No provider, deployment, physical-device, private-store or release acceptance.',width,height,saved:saved.map(e=>({workspace:e.workspace,id:e.id,state:e.state,sourceBindings:e.sourceBindings}))}));}
}
