// Built-loopback acceptance for local report portability. Every attachment
// used below is a real bundled/retained source figure; text is a QA draft.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createServer} from 'node:http';
import {previewAttachment,sourceOverviewAttachment,newResearchReport,addReportAttachment,researchReportJSON,reportFileName} from '../app/labs/research-reports.mjs';
import {createCompletedDownloadReader} from './browser-download.mjs';

const origin=process.env.KFM_RECORD_ORIGIN||'http://127.0.0.1:5215',cdp=process.env.KFM_CDP_ORIGIN||'http://127.0.0.1:9235';
const out=resolve(process.env.KFM_WORKSPACE_SCREENSHOTS||'/tmp/kfm-report-portability-browser');await mkdir(out,{recursive:true});const downloads=join(out,'downloads');await mkdir(downloads,{recursive:true});
const climate=previewAttachment('climate-stripes'),fossils=sourceOverviewAttachment('fossil-period','permian','age'),river=previewAttachment('river-memory');
const backupDraft={...addReportAttachment(addReportAttachment(newResearchReport(climate),fossils),river),title:'Kansas portable research study',question:'What do these independent dated source contexts support?',observations:'The attached temperature, fossil ages and streamflow records retain separate units.',interpretation:'No combined measurement or causal inference is claimed.',limitations:'Each retained selection has its own source scope.'};
const backupPath=join(out,'input-report-backup.json');await writeFile(backupPath,researchReportJSON(backupDraft));
const tabs=await(await fetch(cdp+'/json/list')).json(),tab=tabs.find(t=>t.type==='page'&&t.url.startsWith(origin))||tabs.find(t=>t.type==='page');assert.ok(tab);
const ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
let seq=0,acceptDialog=false,nativeDownloads=null,previewServer=null;const pending=new Map(),dialogs=[],listeners=new Set();
ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.method==='Page.javascriptDialogOpening'){dialogs.push({type:m.params.type,message:m.params.message,accepted:acceptDialog});void call('Page.handleJavaScriptDialog',{accept:acceptDialog}).catch(()=>{});}for(const listener of listeners)listener(m);const p=pending.get(m.id);if(!p)return;pending.delete(m.id);if(m.error)p.reject(Error(JSON.stringify(m.error)));else p.resolve(m.result);});
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(expression,label,ms=30000){const deadline=Date.now()+ms;while(Date.now()<deadline){try{if(await evaluate(`Boolean((${expression}))`))return;}catch{}await sleep(100);}throw Error('Timed out: '+label);}
async function navigate(path){const url=path.startsWith('http:')?path:origin+path;await call('Page.navigate',{url});await wait(`location.href.startsWith(${JSON.stringify(url.split('#')[0])})&&document.readyState==='complete'`,'expected document');}
async function size(width,height){await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});}
async function screenshot(name){const {data}=await call('Page.captureScreenshot',{format:'png'});await writeFile(join(out,name+'.png'),Buffer.from(data,'base64'));}
async function noOverflow(){assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true,'document fits viewport');}
async function clickExpression(expression){
 const point=await evaluate(`(async()=>{const e=${expression};if(!e||e.disabled)throw Error('Missing or disabled control');e.scrollIntoView({block:'center',behavior:'instant'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;return{x,y,hit:e.contains(document.elementFromPoint(x,y))};})()`);
 assert.equal(point.hit,true,'real control receives the pointer');
 for(const type of ['mouseMoved','mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,...(type==='mouseMoved'?{}:{button:'left',clickCount:1})});
}
const click=selector=>clickExpression(`document.querySelector(${JSON.stringify(selector)})`);
const button=label=>clickExpression(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`);
async function setText(selector,value){await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing field');e.focus();const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);}
const title='Unsaved navigation recovery QA',observation="A user's unsaved observation that must survive atlas navigation.";
const titleField='.kfm-report-fields input';
const editorReady=`document.querySelector(${JSON.stringify(titleField)})&&Object.keys(document.querySelector(${JSON.stringify(titleField)})).some(k=>k.startsWith('__reactProps$'))`;
const library=`JSON.parse(localStorage.getItem('kfm-research-reports-v1')||'{"reports":[]}').reports`;

try{
 await call('Page.enable');await call('Runtime.enable');await call('DOM.enable');await size(1440,1000);await navigate('/labs/reports');await wait(editorReady,'report editor hydration');
 await setText(titleField,title);await setText('.kfm-report-fields label:nth-child(3) textarea',observation);
 await wait(`document.querySelector('.kfm-report-working-status')?.textContent.includes('retained in this tab')`,'tab-local working copy');
 acceptDialog=false;await click('[data-site-header] nav a[href="/science"]');assert.equal(await evaluate('location.pathname'),'/labs/reports');assert.equal(await evaluate(`document.querySelector(${JSON.stringify(titleField)}).value`),title);assert.ok(dialogs.some(d=>d.type==='confirm'&&!d.accepted&&d.message.includes('unsaved edits')));
 acceptDialog=true;await click('[data-site-header] nav a[href="/science"]');await wait(`location.pathname==='/science'`,'accepted atlas navigation');await navigate('/labs/reports');await wait(`document.querySelector('#report-recovery-title')&&document.querySelector('.kfm-report-recovery').textContent.includes(${JSON.stringify(title)})`,'unsaved draft recovery offered after return');
 await screenshot('report-recovery-desktop');await button('Recover working draft');await wait(`document.querySelector(${JSON.stringify(titleField)}).value===${JSON.stringify(title)}`,'recovered title');
 assert.equal(await evaluate(`document.querySelector('.kfm-report-fields label:nth-child(3) textarea').value`),observation);assert.equal(await evaluate(`${library}.length`),0);await button('Save report');await wait(`${library}.length===1&&!sessionStorage.getItem('kfm-research-report-working-v1')`,'saved recovery clears working slot');
 const originalSaved=await evaluate(`${library}[0].id`);

 // The real file input reads a downloaded-format backup without any upload.
 const {root}=await call('DOM.getDocument');const {nodeId}=await call('DOM.querySelector',{nodeId:root.nodeId,selector:'input[type=file][aria-label="Import research report JSON"]'});assert.ok(nodeId);await call('DOM.setFileInputFiles',{nodeId,files:[backupPath]});
 await wait(`document.querySelector('#report-import-title')&&document.body.textContent.includes(${JSON.stringify(backupDraft.title)})`,'local backup inspection');await button('Open imported draft');await wait(`document.querySelector(${JSON.stringify(titleField)}).value===${JSON.stringify(backupDraft.title)}&&document.querySelector('#report-editor').textContent.includes('not independently reverified')`,'imported draft separated from saved original');
 assert.equal(await evaluate(`${library}.length`),1);await button('Save report');await wait(`${library}.length===2`,'separate local imported draft saved');
 let current=await evaluate(`${library}.find(r=>r.title===${JSON.stringify(backupDraft.title)})`);assert.notEqual(current.id,backupDraft.id);assert.notEqual(current.id,originalSaved);assert.deepEqual(current.attachments,backupDraft.attachments);
 await click('[aria-label="Move source section 2 up"]');await wait(`document.querySelector('.kfm-report-attachment h3').textContent===${JSON.stringify(fossils.title)}`,'source order updated in editor');await button('Save report');await wait(`${library}.find(r=>r.id===${JSON.stringify(current.id)}).attachments[0].id===${JSON.stringify(fossils.id)}`,'source order saved');

 // An attachment arriving while the current saved draft has unsaved text
 // must save the current working narrative, not replace it with the library baseline.
 const extra=previewAttachment('county-drought');await evaluate(`sessionStorage.setItem('kfm-research-report-attachment-v1',${JSON.stringify(JSON.stringify(extra))})`);await navigate('/labs/reports?id='+current.id+'&attach=1');await wait(`document.body.textContent.includes('Source section ready to attach')&&${editorReady}`,'pending source for selected report');
 const changed='Narrative edited immediately before attaching a source.';await setText('.kfm-report-fields label:nth-child(3) textarea',changed);await wait(`document.querySelector('[role=status]').textContent.includes('Unsaved')`,'unsaved narrative before attachment');
 const beforeDialogs=dialogs.length;await button('Add to current draft');await wait(`${library}.find(r=>r.id===${JSON.stringify(current.id)}).attachments.length===4`,'current working draft attached and saved');assert.equal(dialogs.length,beforeDialogs);current=await evaluate(`${library}.find(r=>r.id===${JSON.stringify(current.id)})`);assert.equal(current.observations,changed);assert.equal(current.attachments[0].id,fossils.id);assert.equal(current.attachments.at(-1).id,extra.id);
 await size(390,844);await noOverflow();await click('.kfm-report-jump a[href="#report-sources"]');await screenshot('report-source-order-mobile');

 nativeDownloads=await createCompletedDownloadReader({call,listeners},downloads,{timeoutMs:20000});await button('JSON + source receipts');const json=JSON.parse(await nativeDownloads.read(reportFileName(current.title,'json')));assert.deepEqual(json.report.attachments,current.attachments);assert.deepEqual(json.report.importReceipt,current.importReceipt);assert.equal(json.report.observations,changed);
 await button('Download visual report · HTML');const htmlName=reportFileName(current.title,'html'),html=await nativeDownloads.read(htmlName);assert.match(html,/Imported local draft/);assert.match(html,/Report contents/);assert.ok(html.indexOf(fossils.title)<html.indexOf(climate.title));assert.match(html,/Exact plotted values/);assert.match(html,/Content-Security-Policy/);
 // Managed Chrome may prohibit file:// navigation. Serve only the exact
 // downloaded UTF-8 document in a disposable loopback preview, not a
 // modified reconstruction or a route exposed outside this test.
 const htmlBytes=Buffer.from(html,'utf8');previewServer=createServer((req,res)=>{if(req.url!=='/report.html'){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':htmlBytes.length,'Cache-Control':'no-store'});res.end(htmlBytes);});await new Promise(resolve=>previewServer.listen(0,'127.0.0.1',resolve));
 await size(1440,1000);await navigate(`http://127.0.0.1:${previewServer.address().port}/report.html`);await wait(`document.querySelector('.contents')&&document.querySelectorAll('svg.report-chart').length>=3`,'actual exported standalone HTML renders its source charts');await noOverflow();await screenshot('report-print-cover-desktop');
 await evaluate(`document.querySelector('#source-1 svg').scrollIntoView({block:'center',behavior:'instant'})`);await screenshot('report-age-figure-desktop');
 await size(390,844);await noOverflow();await evaluate(`document.querySelector('#source-1').scrollIntoView({block:'start',behavior:'instant'})`);await screenshot('report-source-mobile');
 const pdf=await call('Page.printToPDF',{printBackground:true,preferCSSPageSize:false});const bytes=Buffer.from(pdf.data,'base64');assert.equal(bytes.subarray(0,4).toString(),'%PDF');await writeFile(join(out,'report-print-proof.pdf'),bytes);
 console.log('Browser PASS: actual navigation cancel/accept and tab recovery, local JSON file import, independent save, source reordering, current-draft attachment preservation, responsive editor, exact JSON/HTML download and standalone HTML/PDF render.');
}finally{nativeDownloads?.dispose();ws.close();if(previewServer)await new Promise(resolve=>{previewServer.close(resolve);previewServer.closeAllConnections();});}
