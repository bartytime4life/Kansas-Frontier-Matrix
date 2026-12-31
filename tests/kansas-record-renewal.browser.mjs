// Run against a built loopback candidate with a dedicated Chrome CDP tab.
// Provider result interaction uses an explicitly isolated projected fixture;
// bundled snapshot figures and report persistence use the actual application.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {STORIES} from '../app/living-welcome/stories/registry.mjs';
import {RECORD_SUPPORTING_TOOLS,recordRoute} from '../app/labs/record-catalog.mjs';
import {labsAddress} from '../app/science/labs-address.mjs';
import {BIODIVERSITY_LENSES,sourceStudyHref} from '../app/labs/source-studies.mjs';
import {projectArchivePage} from '../server/record-research.mjs';
const origin=process.env.KFM_RECORD_ORIGIN||'http://127.0.0.1:5187',cdp=process.env.KFM_CDP_ORIGIN||'http://127.0.0.1:9223',shots=process.env.KFM_WORKSPACE_SCREENSHOTS;
const tabs=await(await fetch(cdp+'/json/list')).json(),tab=tabs.find(t=>t.type==='page'&&t.url.startsWith(origin))||tabs.find(t=>t.type==='page');assert.ok(tab,'open a dedicated headless Chromium tab');
const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
let sequence=0;const pending=new Map();ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(!pending.has(m.id))return;const [resolve,reject]=pending.get(m.id);pending.delete(m.id);if(m.error)reject(Error(JSON.stringify(m.error)));else resolve(m.result);});
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(expression,label,timeout=25000){const deadline=Date.now()+timeout;while(Date.now()<deadline){try{if(await evaluate(`Boolean((${expression}))`))return;}catch{}await sleep(120);}throw Error('Timed out: '+label);}
async function navigate(path){await call('Page.navigate',{url:origin+path});await wait('document.readyState==="complete" && document.body','page ready');}
async function click(selector){await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing selector');el.scrollIntoView({block:'center',behavior:'instant'});el.click();return true})()`);}
async function button(label){await evaluate(`(()=>{const el=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!el)throw Error('missing button');el.scrollIntoView({block:'center',behavior:'instant'});el.click();return true})()`);}
async function textField(selector,value){await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('missing field');el.focus();const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);}
async function selection(selector,value){await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));return el.value})()`);}
async function size(width,height){await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600,screenWidth:width,screenHeight:height});}
async function shot(name){if(!shots)return;await mkdir(shots,{recursive:true});const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(shots,name+'.png'),Buffer.from(data.data,'base64'));}
async function noOverflow(){assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth+1'),false);}
try{
 await call('Page.enable');await size(1440,1000);await navigate('/labs');await wait(`document.querySelectorAll('.kfm-record-card').length===21 && Object.keys(document.querySelector('input[type=search]')).some(k=>k.startsWith('__reactProps$'))`,'hydrated atlas');
 const canonicalLinks=await evaluate(`[...document.querySelectorAll('.kfm-record-card a.kfm-record-open, .kfm-record-card a[data-story-lens]')].map(a=>a.getAttribute('href'))`);
 assert.deepEqual(canonicalLinks.sort(),STORIES.map(story=>labsAddress(recordRoute(story))).sort());
 const supportingLinks=await evaluate(`[...document.querySelectorAll('.kfm-record-card a[data-research-tool]')].map(a=>[a.closest('.kfm-record-card').dataset.story,a.dataset.researchTool,a.getAttribute('href')].join(' '))`);
 const expectedSupportingLinks=Object.entries(RECORD_SUPPORTING_TOOLS).flatMap(([family,tools])=>tools.map(tool=>[family,tool.id,tool.href].join(' ')));
 assert.deepEqual(supportingLinks.sort(),expectedSupportingLinks.sort());
 const biodiversityLinks=await evaluate(`[...document.querySelectorAll('.kfm-record-card a[data-biodiversity-lens]')].map(a=>a.getAttribute('href'))`);
 assert.deepEqual(biodiversityLinks.sort(),BIODIVERSITY_LENSES.map(kingdom=>sourceStudyHref('species',kingdom)).sort());
 await noOverflow();await shot('atlas-desktop');
 await textField('.kfm-research-controls input[type=search]','Inland Sea');await wait(`document.querySelectorAll('.kfm-record-card').length===1 && document.querySelector('[data-story-lens="inland-sea"]')`,'search indexes secondary perspectives');await button('Clear');await wait(`document.querySelectorAll('.kfm-record-card').length===21`,'reset filters');
 await click('.kfm-record-card[data-story="climate-stripes"] .kfm-record-open');await wait(`document.querySelector('.story-lab[data-story="climate-stripes"]') && location.search.includes('story=climate-stripes')`,'snapshot modal from canonical link');await wait(`Array.from(document.querySelectorAll('.story-lab button')).some(b=>b.textContent.trim()==='Create report')`,'actual verified snapshot and report action');
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait(`!document.querySelector('.story-lab') && location.pathname==='/science' && !location.search.includes('story=')`,'Escape returns to catalogue');
 await wait(`document.activeElement?.closest('[data-story]')?.dataset.story==='climate-stripes'`,'focus return to initiating card');
 await navigate('/labs?story=deep-time-column');await wait(`location.pathname==='/data-library' && document.querySelector('.kfm-source-context .kfm-range-marks')`,'old Deep Time placeholder opens real retained age figure');await noOverflow();await shot('deep-time-real-figure');await wait(`document.body.textContent.includes('Source temporarily unavailable')`,'offline archive leaves retained context visible');assert.equal(await evaluate(`document.querySelector('.story-waiting-sketch')!==null`),false);
 await click('a[href="/labs/source-records?study=fossil-period&period=carboniferous"]');await wait(`location.search.includes('study=fossil-period')&&document.querySelector('select[aria-label="Geological period"]')&&document.querySelector('.kfm-source-context .kfm-range-marks')`,'fossil period explorer');await selection('select[aria-label="Geological period"]','permian');
 await wait(`location.search.includes('period=permian') && document.querySelector('.kfm-source-context')?.textContent.includes('Permian')`,'period selection with real retained data');await shot('fossil-period-permian');await button('Put this in a report');await wait(`location.pathname==='/labs/reports'&&document.querySelector('.kfm-report-attachment .kfm-range-marks')`,'range figure in report');assert.ok(await evaluate(`document.querySelector('.kfm-report-attachment').textContent.includes('Permian')`));
 await navigate('/labs?story=iron-horse');await wait(`location.pathname==='/data-library' && location.search.includes('study=iron-horse')`,'legacy held story uses source desk');await wait(`document.body.textContent.includes('Source temporarily unavailable')&&document.querySelector('.kfm-source-context svg')`,'unconfigured archive fails visibly with retained rail figure');await noOverflow();
 await navigate('/labs/river-flow?period=2023&frequency=10&threshold=250&scale=linear');await wait(`Array.from(document.querySelectorAll('#applied-research-report button')).some(b=>b.textContent.trim()==='Make a report'&&!b.disabled)`,'actual selected gauge investigation ready');await evaluate(`document.querySelector('#applied-research-report').scrollIntoView({block:'center',behavior:'instant'})`);await shot('river-investigation-report-action');await button('Make a report');await wait(`location.pathname==='/labs/reports' && document.querySelector('.kfm-report-attachment')`,'real selected gauge analysis report');assert.ok(await evaluate(`document.querySelector('.kfm-report-attachment').textContent.includes('250 ft³/s')`));assert.ok(await evaluate(`Boolean(document.querySelector('.kfm-report-attachment a[href*="threshold=250"]'))`));
 await textField('.kfm-report-fields input','Kansas river record QA');await textField('.kfm-report-fields textarea','What does the selected archive actually support?');await button('Save report');await wait(`document.querySelector('[role=status]').textContent.includes('Saved in this browser')`,'report save');await noOverflow();await evaluate('window.scrollTo(0,0)');await shot('report-studio-desktop');
 await navigate('/labs/reports');await wait(`document.querySelector('.kfm-report-library')`,'local report library reload');assert.ok(await evaluate(`document.querySelector('.kfm-report-library').textContent.includes('Kansas river record QA')`));
 // A controlled response proves the UI uses the safe projection, including
 // null and zero values, rather than displaying private archive columns.
 const fixture=projectArchivePage({dataset:'recovered-observations',collection:'observations-pbdb-collections',query:{collection:'observations-pbdb-collections',after:null,limit:20},total:null,count:2,rows:[{values:{early_interval:'Test interval A',late_interval:null,max_ma:100,min_ma:90,n_occs:0,lat:38.7,lng:-99.1,protected:true}},{values:{early_interval:'Test interval B',late_interval:'Test interval B',max_ma:80,min_ma:70,n_occs:4}}],hasMore:false,nextCursor:null,generatedAt:'2026-12-06T00:00:00Z',cache:{state:'fresh',at:'2026-12-06T00:00:00Z'}},{study:'deep-time-column',after:null});
 const script=await call('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const original=window.fetch;window.fetch=function(input,init){const u=new URL(input instanceof Request?input.url:String(input),location.href);if(u.origin===location.origin&&u.pathname==='/api/research-records'&&u.searchParams.get('study')==='deep-time-column')return Promise.resolve(new Response(${JSON.stringify(JSON.stringify(fixture))},{headers:{'Content-Type':'application/json'}}));return original.call(this,input,init)}})();`});
 await navigate('/labs/source-records?study=deep-time-column');await wait(`document.querySelector('table tbody tr') && document.body.textContent.includes('Test interval A')`,'controlled projected archive rows render');assert.equal(await evaluate(`document.querySelector('.kfm-research-table table thead').textContent.includes('latitude')`),false);
 await textField('.kfm-research-controls input[type=search]','Test interval B');await wait(`document.querySelector('[aria-label^="Returned source rows"] tbody')?.rows.length===1 && document.querySelector('[aria-label^="Returned source rows"] tbody')?.textContent.includes('Test interval B')`,'within-page filter applies');await button('Add to a report');await wait(`location.pathname==='/labs/reports' && document.body.textContent.includes('Source section ready to attach')`,'source attachment passed through browser session storage');await button('Add to Kansas river record QA');await wait(`document.querySelectorAll('.kfm-report-attachment').length===2`,'combined source report');assert.ok(await evaluate(`document.querySelector('.kfm-report-evidence').textContent.includes('Deep Time & Fossils')`));await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:script.identifier});
 // Each guide's real selected-state capture is exercised against bundled
 // source data. Do not fill the user's draft library: inspect each projected
 // queued attachment in the isolated browser and leave it unsaved.
 const guideCases=[
  ['tornado-season','/labs/tornado-season?period=recent&month=5&year=2023','month',5],
  ['earthquake-catalog','/labs/earthquakes?first=2014&second=2022&mag=3.5','mag',3.5],
  ['heat-and-rain','/labs/heat-and-rain?station=USW00013985&year=2022&month=6&view=heat&units=imperial','station','USW00013985'],
  ['county-drought','/labs/county-drought?county=20055&compare=20161&from=2021&to=2023&level=3&threshold=25','threshold',25],
  ['soil-profile','/labs/soil-profile?station=03067&year=2021&month=3&depth=50&variable=temperature','depth',50],
  ['daily-air-quality','/labs/daily-air-quality?county=20017&year=2022&month=3&threshold=75','threshold',75],
  ['sunlight-and-sky','/labs/sunlight-and-sky?primary=dodge-city&comparison=wichita&year=2021&month=4','comparison','wichita'],
  ['boom-and-ghost-towns','/labs/ghost-towns?year=1870&view=events','year',1870],
  ['drought-replay-2012','/labs/drought-replay?week=2012-06-05','week','2012-06-05'],
  ['water-chemistry','/labs/water-chemistry','period','all'],
  ['newspaper-pulse','/labs/newspaper-pulse','termA','school'],
  ['kansas-then-and-now','/labs/then-now','mode','swipe'],
  ['historic-places','/labs/fort-larned#commissary','stop','commissary'],
 ];
 for(const [id,path,key,value] of guideCases){
  await navigate(path);const section=id==='historic-places'?'#applied-report-commissary':'#applied-research-report';
  await wait(`location.pathname===${JSON.stringify(path.split(/[?#]/)[0])}&&Array.from(document.querySelectorAll(${JSON.stringify(section+' button')})).some(b=>['Add selection to report','Add to a report'].includes(b.textContent.trim())&&!b.disabled&&Object.keys(b).some(k=>k.startsWith('__reactProps$')))`,id+' applied capture read',40000);
  if(id==='heat-and-rain'){await evaluate(`document.querySelector('#applied-research-report').scrollIntoView({block:'center',behavior:'instant'})`);await shot('weather-investigation-report-action');}
  await click(section+' button:nth-child(2)');await wait(`location.pathname==='/labs/reports'&&document.body.textContent.includes('Source section ready to attach')`,id+' projected report handoff');
  const attachment=await evaluate(`JSON.parse(sessionStorage.getItem('kfm-research-report-attachment-v1'))`);
  assert.equal(attachment.story,id);assert.equal(attachment.mode,'view-receipt');assert.equal(attachment.view.settings[key],value);assert.ok(attachment.sourceBindings.length);assert.ok(attachment.table?.rows.length||attachment.chart?.values.length);assert.doesNotMatch(JSON.stringify(attachment),/"latitude"|"longitude"|"geometry"|"activityId"/);
 }
 await navigate('/labs/terrain');await wait(`location.pathname==='/labs/terrain'&&document.querySelector('#applied-research-report button:disabled')`,'unloaded NEON analysis cannot create a selected report');assert.ok(await evaluate(`document.body.textContent.includes('How far does Kansas slope from west to east?')`));
 await size(390,844);await navigate('/labs');await wait(`document.querySelectorAll('.kfm-record-card').length===21`,'mobile atlas');await noOverflow();await evaluate(`document.querySelector('.kfm-record-card[data-story="climate-stripes"]').scrollIntoView({block:'start',behavior:'instant'})`);await sleep(150);await shot('atlas-mobile-data-cards');
 await navigate('/?welcome=1');await wait(`document.querySelector('.story-launcher') || document.querySelector('.story-section .kfm-record-card')`,'homepage Kansas record catalogue',40000);
 if(await evaluate(`Boolean(document.querySelector('.story-launcher'))`)){await click('.story-launcher');await wait(`document.querySelector('.story-sheet .kfm-record-card')`,'phone record sheet');await shot('welcome-mobile-record');await noOverflow();await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait(`!document.querySelector('.story-sheet')`,'phone sheet Escape');}
 console.log('Browser PASS: 34 canonical lenses, filters, verified bundled report, legacy navigation, unavailable archive, controlled source report, 14 real guided report handoffs, held NEON report, mobile atlas and welcome sheet.');
}finally{ws.close();}
