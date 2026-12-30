// Run against a built loopback candidate with a disposable Chrome CDP tab.
// Network responses below are explicitly controlled verification fixtures.
// The retained reading cards themselves use the actual checked-in capture.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { getRetainedLiterature } from '../app/labs/literature-context.mjs';
import { SOURCE_STUDIES } from '../app/labs/source-studies.mjs';
import { projectArchivePage, projectCrossrefLiterature } from '../server/record-research.mjs';

const origin=process.env.KFM_RECORD_ORIGIN||'http://127.0.0.1:5211';
const cdp=process.env.KFM_CDP_ORIGIN||'http://127.0.0.1:9232';
const shots=process.env.KFM_WORKSPACE_SCREENSHOTS;
const retained=getRetainedLiterature('prairie'),stamp='2026-12-08T02:00:00.000Z';
const metadata=retained.rows.slice(0,2).map(row=>({type:'journal-article',title:[row.title],DOI:row.doi,'container-title':[row.journal],published:{'date-parts':[[row.year]]}}));
const current=projectCrossrefLiterature({status:'ok','message-type':'work-list',message:{'total-results':retained.total,items:metadata}},{topic:'prairie',index:'auto'},stamp);
const tampered=structuredClone(current);tampered.rows[0].title='Corrupted verification fixture';
const collection=SOURCE_STUDIES.harvest.collection;
const archive=projectArchivePage({dataset:'recovered-observations',collection,query:{collection,after:null,limit:20},rows:[{values:{commodity_desc:'WHEAT',year:2024,unit_desc:'BUSHELS',value:0}},{values:{commodity_desc:'CORN',year:2023,unit_desc:'BUSHELS',value:12}}],count:2,total:null,hasMore:true,nextCursor:'["file",2]',generatedAt:stamp,cache:'live'},{study:'harvest',after:null});
const fail=study=>({format:'kfm-research-records-v1',study,state:'unavailable',reason:study==='research-literature'?'PUBLICATION_INDEX_UNAVAILABLE':'ARCHIVE_UNAVAILABLE'});
const tabs=await(await fetch(cdp+'/json/list')).json(),tab=tabs.find(t=>t.type==='page'&&t.url.startsWith(origin))||tabs.find(t=>t.type==='page');assert.ok(tab,'open a disposable loopback Chrome tab');
const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
let sequence=0;const pending=new Map();ws.addEventListener('message',event=>{const m=JSON.parse(event.data),entry=pending.get(m.id);if(!entry)return;pending.delete(m.id);if(m.error)entry.reject(Error(JSON.stringify(m.error)));else entry.resolve(m.result);});
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(expression,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){try{if(await evaluate(`Boolean((${expression}))`))return;}catch{}await sleep(100);}throw Error('Timed out: '+label);}
async function navigate(path){await call('Page.navigate',{url:origin+path});await wait(`location.pathname===${JSON.stringify(path.startsWith("/labs/source-records")?"/data-library":path.split("?")[0])}&&document.readyState==='complete'`,'expected document');}
async function button(label){await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled);if(!b)throw Error('Missing button');b.scrollIntoView({block:'center',behavior:'instant'});b.click();return true;})()`);}
async function setInput(selector,value){await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing input');const p=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e instanceof HTMLSelectElement?'change':'input',{bubbles:true}));return true;})()`);}
async function size(width,height){await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});}
async function screenshot(name){if(!shots)return;await mkdir(shots,{recursive:true});const {data}=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(shots,name+'.png'),Buffer.from(data,'base64'));}
async function noOverflow(){assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true,'document fits the viewport');}
const view=(context,index='crossref')=>`document.querySelector('[data-source-context=${JSON.stringify(context)}][data-publication-index=${JSON.stringify(index)}]')`;
const unavailable=`document.querySelector('.kfm-source-state')?.textContent.includes('Source temporarily unavailable')`;
const setMode=mode=>evaluate(`window.__kfmLiteratureMode=${JSON.stringify(mode)}`);

try{
 await call('Page.enable');await call('Runtime.enable');
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const original=window.fetch;window.__kfmLiteratureMode='offline';window.__kfmArchiveMode='ready';const responses=${JSON.stringify({current,tampered,archive,litFail:fail('research-literature'),archiveFail:fail('harvest')})};window.fetch=function(input,init){const u=new URL(input instanceof Request?input.url:String(input),location.href);if(u.origin===location.origin&&u.pathname==='/api/research-records'){const study=u.searchParams.get('study');if(study==='research-literature'){const mode=window.__kfmLiteratureMode,selected=u.searchParams.get('topic')||'prairie',index=u.searchParams.get('index')||'auto';const valid=selected==='prairie'&&index==='auto'&&['ready','tamper'].includes(mode);return Promise.resolve(Response.json(valid?responses[mode==='ready'?'current':'tampered']:responses.litFail,{status:valid?200:503}));}if(study==='harvest'){const valid=window.__kfmArchiveMode==='ready'&&!u.searchParams.has('after');return Promise.resolve(Response.json(valid?responses.archive:responses.archiveFail,{status:valid?200:503}));}}return original.call(this,input,init);};})()`});
 await size(1440,1000);await navigate('/labs/source-records?study=research-literature&topic=prairie');
 await wait(`${unavailable}&&${view('retained-bibliography')}&&document.querySelectorAll('.kfm-reading-list li').length===${retained.rows.length}`,'real retained reading leads on a failed lookup');
 assert.equal(await evaluate(`document.querySelectorAll('.kfm-reading-list a[href^="https://doi.org/"]').length`),retained.rows.length);await noOverflow();await evaluate(`document.querySelector('[data-source-context]').scrollIntoView({block:'start',behavior:'instant'})`);await screenshot('literature-context-desktop');await evaluate(`document.querySelector('.kfm-reading-list').scrollIntoView({block:'start',behavior:'instant'})`);await screenshot('literature-retained-desktop');
 await setMode('ready');await button('Read source again');await wait(`${view('current')}&&document.querySelectorAll('.kfm-reading-list li').length===2`,'separate automatic alternate index response');
 assert.ok(await evaluate(`document.querySelector('[data-source-context]').textContent.includes('Alternate index · Crossref')`));
 await setInput('input[type=search]','Canopy');await wait(`document.querySelectorAll('.kfm-reading-list li').length===1`,'filter the loaded bibliography');
 await setMode('offline');await button('Read source again');await wait(`${unavailable}&&${view('last-successful')}&&document.querySelectorAll('.kfm-reading-list li').length===1`,'failed refresh preserves exact filtered response');
 assert.equal(await evaluate(`document.querySelector('input[type=search]').value`),'Canopy');assert.ok(await evaluate(`document.body.textContent.includes(${JSON.stringify(current.projectionSha256)})`));
 await setMode('tamper');await button('Read source again');await wait(`${view('last-successful')}&&document.querySelector('.kfm-source-state').textContent.includes('fingerprint did not match')`,'corrupted response cannot replace last verified receipt');
 assert.equal(await evaluate(`document.body.textContent.includes('Corrupted verification fixture')`),false);
 await setMode('offline');await setInput('select[aria-label="Environmental research topic"]','soils');await wait(`location.search.includes('topic=soils')&&${unavailable}&&${view('retained-bibliography')}&&document.querySelectorAll('.kfm-reading-list li').length===12`,'different topic has its own retained bibliography');
 assert.equal(await evaluate(`document.querySelector('input[type=search]').value`),'');assert.equal(await evaluate(`document.body.textContent.includes(${JSON.stringify(current.projectionSha256)})`),false);
 await setInput('select[aria-label="Publication index"]','europe-pmc');await wait(`${unavailable}&&location.search.includes('index=europe-pmc')&&!document.querySelector('[data-source-context]')`,'explicit primary never quietly substitutes Crossref');
 await button('Try Crossref instead');await wait(`${unavailable}&&location.search.includes('index=crossref')&&${view('retained-bibliography')}`,'explicit Crossref selection recovers the dated reading list');
 await size(390,844);await noOverflow();await evaluate(`document.querySelector('.kfm-reading-list').scrollIntoView({block:'start',behavior:'instant'})`);await screenshot('literature-retained-mobile');
 await evaluate(`document.querySelector('.kfm-reading-table summary').click()`);assert.equal(await evaluate(`document.querySelector('.kfm-reading-table table tbody').rows.length`),12);await noOverflow();
 await button('Create report from this view');await wait(`location.pathname==='/labs/reports'&&document.querySelector('.kfm-report-attachment')`,'retained bibliography report');
 assert.ok(await evaluate(`Boolean(document.querySelector('.kfm-report-attachment').textContent.includes('Dated retained Crossref bibliography')&&document.querySelector('.kfm-report-attachment a[href*="index=crossref"]'))`));
 await setInput('.kfm-report-fields input','QA retained reading leads');await button('Save report');await wait(`[...document.querySelectorAll('[role="status"]')].some(e=>e.textContent.includes('Saved in this browser'))`,'retained bibliography report saved locally');
 await screenshot('literature-retained-report-mobile');await noOverflow();
 await evaluate(`document.querySelector('.kfm-report-attachment a[href*="index=crossref"]').click()`);await wait(`location.pathname==='/data-library'&&location.search.includes('topic=soils')&&location.search.includes('index=crossref')&&${view('retained-bibliography')}`,'report reopens the actual captured index and topic');
 await navigate('/labs/source-records?study=harvest');await wait(`document.querySelector('[data-source-context="current"]')&&document.querySelector('[aria-label^="Returned source rows"] tbody').rows.length===2`,'controlled archive page loads');
 await evaluate(`window.__kfmArchiveMode='offline'`);await button('Read source again');await wait(`${unavailable}&&document.querySelector('[data-source-context="last-successful"]')`,'archive refresh retains the same page');
 await button('Next page');await wait(`${unavailable}&&!document.querySelector('[data-source-context]')&&[...document.querySelectorAll('button')].some(b=>b.textContent==='Previous page'&&!b.disabled)`,'failed new page exposes return navigation without borrowing the old rows');
 await button('Previous page');await wait(`${unavailable}&&document.querySelector('[data-source-context="last-successful"]')&&document.querySelector('[aria-label^="Returned source rows"] tbody').rows.length===2`,'previous page recovers its own exact receipt');
 assert.ok(await evaluate(`document.body.textContent.includes(${JSON.stringify(archive.projectionSha256)})`));await noOverflow();
 console.log('Browser PASS: real retained bibliography, alternate index, filter and refresh continuity, fingerprint failure, topic/index isolation, mobile cards and exact fields, dated report, archive page recovery. Controlled network responses; no deployment acceptance.');
}finally{ws.close();}
