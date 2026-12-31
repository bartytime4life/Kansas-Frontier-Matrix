import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RECORD_SUPPORTING_TOOLS } from '../app/labs/record-catalog.mjs';
import { readResearchReportBackup, reportFileName } from '../app/labs/research-reports.mjs';
import { createCompletedDownloadReader } from './browser-download.mjs';

const tools = Object.values(RECORD_SUPPORTING_TOOLS).flat();
const cases = [
  { id:'weather-runs', action:'#applied-weather-events-report', study:'events', bindings:2, check:a=>assert.equal(a.view.settings.runCount,9) },
  { id:'corn-gdd', action:'#applied-corn-gdd-report', study:'corn', bindings:2, check:a=>{assert.equal(a.view.settings.degreeDays,2410);assert.equal(a.view.settings.pairedDays,214);} },
  { id:'soil-station-pairs', action:'#soil-paired-report-actions', study:'pairs', bindings:4, check:a=>{assert.equal(a.view.settings.pairedDays,329);assert.equal(a.view.settings.medianDailyDifference,.213);} },
  { id:'harvest-history', action:'#applied-research-report', bindings:2, check:a=>assert.deepEqual(a.chart.values,[{label:'2000',value:347800000},{label:'2025',value:346800000}]) },
];

// The integrated branch must preserve independent source scopes through one
// real user's local report, not merely render the four card links in a fixture.
export async function researchIntegrationBrowser(t,{browser,pageSession,origin,width,height}){
 const b=await browser(t,'default'),p=await pageSession(b,width,height,{waitTimeoutMs:30000}),evaluate=p.evaluate;
 const downloads=await mkdtemp(join(tmpdir(),'kfm-integrated-research-'));t.after(()=>rm(downloads,{recursive:true,force:true,maxRetries:3,retryDelay:100}));
 const native=await createCompletedDownloadReader(b,downloads,{timeoutMs:20000});t.after(()=>native.dispose());
 const title='Kansas integrated research QA',captured=[];
 const button=(label,within='')=>`[...document.querySelectorAll(${JSON.stringify((within?within+' ':'')+'button')})].find(e=>e.textContent.trim()===${JSON.stringify(label)}&&!e.disabled)`;
 // A lab's last row says it shorter than a card does.
 const adds=within=>`(${button('Add selection to report',within)}||${button('Add to a report',within)})`;
 const activate=async expression=>{await p.wait(`(${expression})`,'reachable native action');await evaluate(`(()=>{const e=${expression};e.scrollIntoView({block:'center',behavior:'instant'});e.focus();})()`);await p.key('Enter','Enter',13);};
 const shot=async(name,selector)=>{if(!process.env.KFM_WORKSPACE_SCREENSHOTS)return;await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start',behavior:'instant'})`);await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const s=await p.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`integrated-${name}-${width}.png`),Buffer.from(s.data,'base64'));};
 const atlas=async()=>{await p.call('Page.navigate',{url:new URL('/labs',origin).href});await p.wait(`document.readyState==='complete'&&document.querySelectorAll('.kfm-record-card').length===21&&document.querySelectorAll('.kfm-record-card a[data-research-tool]').length===${tools.length}`,'all 21 collections and supporting views have streamed');};
 await atlas();
 const links=await evaluate(`[...document.querySelectorAll('.kfm-record-card a[data-research-tool]')].map(a=>[a.dataset.researchTool,a.getAttribute('href')])`);
 assert.deepEqual(Object.fromEntries(links),Object.fromEntries(tools.map(t=>[t.id,t.href])));
 const captions=await evaluate(`Object.fromEntries([...document.querySelectorAll('.kfm-record-card a.kfm-tool-with-preview')].map(a=>[a.dataset.researchTool,a.querySelector('.kfm-lens-copy small:last-child').textContent]))`);
 assert.deepEqual(captions,{'weather-runs':'Longest confirmed heat runs · confirmed days','corn-gdd':'Monthly corn heat · °C·days','harvest-history':'Winter wheat production · bushels','soil-station-pairs':'Monthly median difference · m³/m³'});
 assert.ok(await evaluate(`[...document.querySelectorAll('.kfm-record-lenses a')].every(a=>a.querySelector('svg.kfm-lens-arrow[aria-hidden="true"]'))`),'clear, font-independent lens links');
 assert.equal(await evaluate(`getComputedStyle(document.querySelector('.kfm-atlas-record .kfm-record-grid')).alignItems`),'start','short cards are not stretched into empty panels');
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true);
 await shot('climate-card','.kfm-record-card[data-story="climate-stripes"]');await shot('agriculture-card','.kfm-record-card[data-story="harvest"]');
 let id;
 for(const [i,study] of cases.entries()){
  const tool=tools.find(t=>t.id===study.id),link=`document.querySelector('a[data-research-tool="${study.id}"]')`;
  if(i)await atlas();
  await p.documentAfter(new URL(tool.href,origin).href,()=>activate(link));
  await p.wait(`${adds(study.action)}&&Object.keys(${adds(study.action)}).some(k=>k.startsWith('__reactProps$'))`,study.id+' verified applied report action');
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true,study.id+' keeps document within viewport');
  await shot(study.id,study.action);
  await p.documentAfter(new URL('/labs/reports?attach=1',origin).href,()=>activate(adds(study.action)));
  await p.wait(`document.body?.textContent.includes('Source section ready to attach')`,'source handoff '+study.id);
  const attachment=await evaluate(`JSON.parse(sessionStorage.getItem('kfm-research-report-attachment-v1'))`);captured.push(attachment);
  assert.equal(attachment.sourceBindings.length,study.bindings);study.check(attachment);
  if(study.study){assert.equal(attachment.view.settings.reportStudy,study.study);assert.equal(attachment.labUrl,tool.href);assert.deepEqual(attachment.chart,tool.preview,'card and applied report use the same retained figure');}
  assert.doesNotMatch(JSON.stringify(attachment),/"latitude"|"longitude"|"geometry"/);
  if(!i){
   await activate(button('New report'));
   await p.wait(`location.search.includes('id=')&&document.querySelectorAll('.kfm-report-attachment').length===1`,'first source is saved in a real draft');
   id=await evaluate(`new URLSearchParams(location.search).get('id')`);
   await evaluate(`(()=>{const e=document.querySelector('.kfm-report-fields input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(title)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
   await p.wait(`document.querySelector('.kfm-report-fields input').value===${JSON.stringify(title)}`,'named unified draft');
   await activate(button('Save report'));await p.wait(`document.body?.textContent.includes('Saved in this browser')`,'named report saved');
  }else{
   const named=button('Add to '+title),current=button('Add to current draft');
   await activate(`(${named})||(${current})`);
   await p.wait(`new URLSearchParams(location.search).get('id')===${JSON.stringify(id)}&&document.querySelectorAll('.kfm-report-attachment').length===${i+1}`,'the same report retains all previous independent sections');
  }
 }
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true);await shot('report','#report-sources');
 const hrefs=await evaluate(`[...document.querySelectorAll('.kfm-report-attachment .kfm-research-actions a')].map(a=>a.getAttribute('href'))`);
 assert.deepEqual(hrefs,captured.map(a=>a.labUrl));
 await activate(button('Download a copy (JSON)'));const report=readResearchReportBackup(await native.read(reportFileName(title,'json')));
 assert.equal(report.id,id);assert.equal(report.title,title);assert.deepEqual(report.attachments,captured);
 assert.equal(new Set(report.attachments.map(a=>a.id)).size,cases.length);
 // Reopen the paired study from the combined report, including both prior
 // snapshot identities; it must be ready without an implicit capture switch.
 const paired=captured[2];await activate(`document.querySelector(${JSON.stringify('.kfm-report-attachment a[href="'+paired.labUrl+'"]')})`);
 await p.wait(`location.pathname==='/labs/soil-profile'&&${adds('#soil-paired-report-actions')}`,'paired report replay is verified in the actual lab');
 assert.equal(await evaluate(`new URLSearchParams(location.search).get('primarySnapshot')`),paired.view.settings.primarySnapshot);
 assert.equal(await evaluate(`new URLSearchParams(location.search).get('otherSnapshot')`),paired.view.settings.otherSnapshot);
 await p.call('Page.navigate',{url:new URL('/science?show=all',origin).href});
 await p.wait(`document.readyState==='complete'&&${JSON.stringify(tools.map(t=>t.href))}.every(h=>[...document.querySelectorAll('#find-a-lab a')].some(a=>a.getAttribute('href')===h))`,'Science lists all exact supporting study links');
 // Server-rendered links can finish loading before React attaches this control.
 // Dispatch the change only when its handler exists, as for the report actions.
 await p.wait(`(()=>{const e=document.querySelector('#find-a-lab select[aria-describedby="science-year-hint"]');return e&&Object.keys(e).some(k=>k.startsWith('__reactProps$')&&typeof e[k]?.onChange==='function');})()`,'Science year selector has its client handler');
 await evaluate(`(()=>{const e=document.querySelector('#find-a-lab select[aria-describedby="science-year-hint"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'2024');e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await p.wait(`location.search.includes('year=2024')`,'generic Science year changed');
 assert.ok(await evaluate(`${JSON.stringify(tools.map(t=>t.href))}.every(h=>[...document.querySelectorAll('#find-a-lab a')].some(a=>a.getAttribute('href')===h))`),'pinned supporting views are not rewritten by the generic year selector');
 t.diagnostic('Four actual source-bound weather, corn GDD, paired soil and harvest sections in one saved local report; exact native JSON and paired replay; all five supporting Science links retain their applied view.');
}
