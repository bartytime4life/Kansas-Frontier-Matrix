import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SOURCE_STUDIES } from '../app/labs/source-studies.mjs';
import { projectArchivePage, projectFossilPeriod } from '../server/record-research.mjs';

// Bounded, explicitly controlled source receipts exercise the real client,
// not the availability of a provider or a scientific release.
export async function sourceDeskContinuity(t,{browser,pageSession,origin,width,height}){
  const collection=SOURCE_STUDIES.harvest.collection,stamp='2026-12-08T02:00:00Z',next='["qa-cursor-not-for-export",2]';
  const crop=(commodity,county,year,value,unit='ACRES')=>({commodity_desc:commodity,county_name:county,year,value,unit_desc:unit,agg_level_desc:'COUNTY',statisticcat_desc:'AREA HARVESTED'});
  const page=(rows,after,hasMore)=>projectArchivePage({dataset:'recovered-observations',collection,query:{collection,after,limit:20},count:rows.length,total:null,rows:rows.map(values=>({values})),hasMore,nextCursor:hasMore?next:null,generatedAt:stamp,cache:'live'},{study:'harvest',after:after?JSON.stringify(after):null});
  const first=page([crop('CORN','BUTLER',2001,'100'),crop('WHEAT','FORD',2000,'250')],null,true);
  const second=page([crop('SORGHUM','NESS',1988,'36,000'),crop('SORGHUM','SHERIDAN',2000,'0'),crop('SORGHUM','FRANKLIN',2012,'(D)'),crop('SORGHUM',null,2002,'51','OPERATIONS'),crop('HAY','BOURBON',2001,'2.4','TONS / ACRE')],JSON.parse(next),false);
  const fossil=projectFossilPeriod({records:[{cc:'US',state:'Kansas',max_ma:350,min_ma:320,early_interval:'Carboniferous',n_occs:0}]},{study:'fossil-period',period:'carboniferous'},stamp);
  const b=await browser(t,'default'),p=await pageSession(b,width,height,{waitTimeoutMs:20000,async setup(call){
    await call('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const original=window.fetch,fixtures=${JSON.stringify({first,second,fossil})};window.__sourceDeskQA={reads:[],offline:false};window.fetch=function(input,init){const u=new URL(input instanceof Request?input.url:String(input),location.href);if(u.origin===location.origin&&u.pathname==='/api/research-records'){const study=u.searchParams.get('study'),after=u.searchParams.get('after');window.__sourceDeskQA.reads.push({study,after});const value=study==='harvest'?(after===${JSON.stringify(next)}?fixtures.second:after===null?fixtures.first:null):study==='fossil-period'?fixtures.fossil:null;const ready=value&&!window.__sourceDeskQA.offline;return Promise.resolve(Response.json(ready?value:{format:'kfm-research-records-v1',state:'unavailable',study,reason:'SOURCE_READ_UNAVAILABLE'},{status:ready?200:503}));}return original.call(this,input,init);};})()`});
  }});
  const button=label=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}&&!b.disabled)`;
  const click=async label=>{
    const target=button(label);await p.wait(`(${target})`,label+' is available');
    await p.evaluate(`(${target}).scrollIntoView({block:'center',behavior:'instant'});(${target}).focus()`);
    await p.key('Enter','Enter',13);
  };
  const field=async(selector,value)=>p.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing field');const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e instanceof HTMLSelectElement?'change':'input',{bubbles:true}));})()`);
  const filter='input[type=search]',chart='[data-source-context] select',table='[aria-label^="Returned source rows"] tbody',ready=`document.querySelector('[data-source-context="current"]')`;
  const rows=(name,n)=>`document.querySelector(${JSON.stringify(table)})?.rows.length===${n}&&document.querySelector(${JSON.stringify(table)})?.textContent.includes(${JSON.stringify(name)})`;
  const snap=async name=>{if(!process.env.KFM_WORKSPACE_SCREENSHOTS)return;await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`source-desk-${name}-${width}.png`),Buffer.from(shot.data,'base64'));};
  await p.call('Page.navigate',{url:new URL('/labs/source-records?study=harvest',origin).href});
  await p.wait(`${ready}&&${rows('CORN',2)}`,'first verified archive page');
  const documentOrigin=await p.evaluate('performance.timeOrigin');
  const originalHref=await p.evaluate('location.href');
  const historyAtFirst=(await p.call('Page.getNavigationHistory')).currentIndex;
  await field(filter,'CORN');await p.wait(rows('CORN',1),'first-page filter');await field(chart,'units');
  await click('Next page');await p.wait(`${ready}&&window.__sourceDeskQA.reads.at(-1)?.after===${JSON.stringify(next)}`,'second bounded archive page');
  await field(filter,'SORGHUM');await p.wait(rows('SORGHUM',4),'second-page filter');
  assert.equal(await p.evaluate('location.href'),originalHref,'the opaque source cursor and private filter never enter the URL');
  assert.doesNotMatch(JSON.stringify(await p.evaluate('history.state')),/qa-cursor-not-for-export|SORGHUM/);
  assert.equal((await p.call('Page.getNavigationHistory')).currentIndex,historyAtFirst+1,'a real archive page change creates its own browser history entry');
  await p.evaluate('history.back()');await p.wait(`${ready}&&${rows('CORN',1)}&&document.querySelector(${JSON.stringify(filter)}).value==='CORN'&&document.querySelector(${JSON.stringify(chart)}).value==='units'`,'browser Back restores the first page, filter and figure');
  await p.evaluate('history.forward()');await p.wait(`${ready}&&${rows('SORGHUM',4)}&&document.querySelector(${JSON.stringify(filter)}).value==='SORGHUM'`,'browser Forward restores the second page and filter');
  assert.equal(await p.evaluate('performance.timeOrigin'),documentOrigin,'paging and browser history keep the source desk document');
  // The native value chart keeps the acres and operations contexts separate.
  const valueId=await p.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(chart+' option')})).find(o=>o.textContent.includes('SORGHUM')&&o.textContent.includes('ACRES'))?.value`);assert.ok(valueId,'native crop value figure is available');
  await field(chart,valueId);await p.wait(`document.querySelector('[data-source-context] .kfm-full-figure figcaption')?.textContent.includes('ACRES')`,'unit-specific chart applied');
  assert.ok(await p.evaluate(`document.querySelector('[data-source-context] .kfm-full-figure').textContent.includes('36,000')`));
  if(width<600){assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('[data-source-context] .kfm-mobile-bars')).display`),'block');assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('[data-source-context] .kfm-horizontal-chart>svg')).display`),'none');assert.ok(await p.evaluate(`parseFloat(getComputedStyle(document.querySelector('[data-source-context] .kfm-mobile-bar-label')).fontSize)>=12`));assert.ok(await p.evaluate(`Boolean(document.querySelector('[data-source-context] .kfm-mobile-bars').textContent.includes('Not quantified')&&document.querySelector('[data-source-context] .kfm-mobile-bar-zero'))`));}
  else assert.notEqual(await p.evaluate(`getComputedStyle(document.querySelector('[data-source-context] .kfm-horizontal-chart>svg')).display`),'none');
  assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(table)}).rows[0].cells[1].textContent`),'1988','calendar years are not formatted as thousands');
  await p.evaluate(`document.querySelector('[data-source-context] .kfm-full-figure').scrollIntoView({block:'start',behavior:'instant'})`);await snap('native-values');
  await p.evaluate(`document.querySelector('.kfm-field-coverage summary').scrollIntoView({block:'start',behavior:'instant'});document.querySelector('.kfm-field-coverage summary').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('.kfm-field-coverage')?.open&&document.querySelector('.kfm-field-coverage').textContent.includes('3/4 supplied · 1 not supplied')`,'field coverage distinguishes missing fields from supplied values and codes');await snap('field-coverage');
  await field('select[aria-label="Research study"]','fossil-period');await p.wait(`${ready}&&location.search.includes('study=fossil-period')`,'different connected study');
  assert.equal(await p.evaluate('performance.timeOrigin'),documentOrigin,'study switching does not discard the investigation document');
  if(width<600){assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('[data-source-context] .kfm-mobile-ranges')).display`),'block');assert.ok(await p.evaluate(`document.querySelector('[data-source-context] .kfm-mobile-ranges').textContent.includes('Older · 350')&&document.querySelector('[data-source-context] .kfm-mobile-ranges').textContent.includes('Younger · 320')`));await p.evaluate(`document.querySelector('[data-source-context] .kfm-full-figure').scrollIntoView({block:'start',behavior:'instant'})`);await snap('age-range');}
  await p.evaluate('history.back()');await p.wait(`${ready}&&${rows('SORGHUM',4)}&&document.querySelector(${JSON.stringify(chart)}).value===${JSON.stringify(valueId)}`,'Back restores the archive page and selected value figure');
  assert.equal(await p.evaluate('location.href'),originalHref);
  await p.evaluate('window.__sourceDeskQA.offline=true');await click('Read source again');await p.wait(`document.querySelector('[data-source-context="last-successful"]')&&${rows('SORGHUM',4)}`,'refresh failure keeps the exact second-page receipt');
  assert.ok(await p.evaluate(`document.body.textContent.includes(${JSON.stringify(second.projectionSha256)})`));
  assert.equal(await p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true);
  await p.documentAfter(new URL('/labs/reports?attach=1',origin).href,()=>click('Add to a report'));await p.wait(`location.pathname==='/labs/reports'&&document.body?.textContent.includes('Source section ready to attach')`,'captured source handoff');
  const attachment=await p.evaluate(`JSON.parse(sessionStorage.getItem('kfm-research-report-attachment-v1'))`);assert.equal(attachment.projectionSha256,second.projectionSha256);assert.equal(attachment.view.settings.archivePage,2);assert.equal(attachment.view.settings.filter,'SORGHUM');assert.equal(attachment.view.settings.qualifiedRows,5);assert.equal(attachment.table.rows.length,4);assert.deepEqual(attachment.chart.values.map(v=>v.value),[36000,0,null]);assert.match(attachment.view.description,/initial page/);assert.doesNotMatch(JSON.stringify(attachment),/qa-cursor-not-for-export/);
  t.diagnostic('Verified page history, bounded study switching, exact view selection and source report handoff using controlled source receipts.');
}
