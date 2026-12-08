import {storyById} from '../living-welcome/stories/registry.mjs';
import {validStoryBundle} from '../living-welcome/stories/story-bundle.mjs';
import {describe,distribution,filterRecords,recordModel} from '../living-welcome/stories/record-model.mjs';
import {climateAnnualAnalysis} from '../living-welcome/stories/science-model.mjs';
import {storySnapshot} from './record-catalog.mjs';
import {recordMode,recordRoute} from './record-catalog.mjs';
import {encodeLabView} from './view-state.mjs';
import {guidedReportRoute} from './guided-report-route.mjs';
import {archiveStudy,sourceStudyHref,studySelections,LITERATURE_INDEXES} from './source-studies.mjs';
import {RESEARCH_DISPLAY_CONTEXT} from './source-records/read-model.mjs';
import {buildStudyFigures} from './source-analysis.mjs';
import {getStudyOverview,overviewChart} from './source-overviews.mjs';
import previews from './record-previews.json' with {type:'json'};

// Browser-local, user-authored drafts. These are not KFM evidence releases.
export const REPORT_KEY='kfm-research-reports-v1';
export const REPORT_LIMIT=12;
const MAX_BYTES=1_000_000,MAX_ATTACHMENTS=8;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const bounded=(v,n)=>typeof v==='string'&&v.length<=n;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const scalar=v=>v===null||typeof v==='number'&&Number.isFinite(v)||bounded(v,900);
const controlValue=v=>typeof v==='boolean'||scalar(v);
const date=v=>bounded(v,40)&&Number.isFinite(Date.parse(v));
const safeId=v=>typeof v==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(v);
function https(v){try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&v.length<=2000?u.href:null;}catch{return null;}}
const text=(v,n)=>String(v??'').slice(0,n);
const now=()=>new Date().toISOString();
const id=()=>globalThis.crypto.randomUUID();
export const readPreview=story=>Object.hasOwn(previews,story)?previews[story]:null;

export function previewAttachment(storyId,view){
 if(!view){const overview=getStudyOverview(storyId);if(overview)return sourceOverviewAttachment(storyId,overview.selection,overview.primaryChartId);}
 const p=readPreview(storyId),story=storyById(storyId);
 if(!p||!story)throw new Error('No verified overview is bundled for this lab. Open its source and capture results there.');
 // Report the exact view settings separately from the fixed overview figure.
 const settings=view?Object.fromEntries(Object.entries(view.controls||{}).filter(([k,v])=>/^[a-zA-Z][\w-]{0,40}$/.test(k)&&!['constructor','prototype','selectedId'].includes(k)&&controlValue(v)).slice(0,30)):null;
 return validateAttachment({id:id(),story:storyId,title:story.title,mode:view?'view-receipt':'overview',provider:p.provider,sourceUrl:p.sourceUrl,coverage:p.coverage,retrievedAt:p.retrievedAt,sourceHashes:p.sourceHashes,projectionSha256:p.projectionSha256??null,scope:p.scope,note:p.note,labUrl:recordRoute(story),chart:p.values.length?{kind:p.kind,label:p.label,unit:p.unit,values:p.values,...(p.method?{method:p.method}:{})}:null,
  ...(view?{view:{time:scalar(view.time)?view.time:null,settings,description:'Controls were captured from the open lab. The figure is the independently labelled overview, not a recalculation of the selected view.'}}:{}),table:null});
}
// Link only to the exact public snapshot and the bounded controls captured
// in this report. Do not put individual record identifiers in the link.
function snapshotReportRoute(story,view){
 const route=recordRoute(story),manifest=storySnapshot(story);
 if(!manifest||!view?.settings)return route;
 try{const controls=Object.fromEntries(Object.entries(view.settings).filter(([k])=>k!=='selectedId')),token=encodeLabView({story,controls,time:view.time,snapshotSha256:manifest.sha256});return route+'&view='+encodeURIComponent(token);}catch{return route;}
}
/** Capture a selected view without copying map geometry, identifiers or raw personal
 * fields into the report. The exact source snapshot was verified by the lab loader. */
export function snapshotViewAttachment(storyId,bundle,view,snapshotSha256){
 const manifest=storySnapshot(storyId);
 if(!manifest||manifest.sha256!==snapshotSha256||!validStoryBundle(bundle,storyId))throw new Error('This view is not bound to the retained public snapshot.');
 const overview=previewAttachment(storyId,view),attachment={...overview,labUrl:snapshotReportRoute(storyId,overview.view)},controls=view.controls||{},d=bundle.data;
 if(d.kind==='records'){
  const model=recordModel(bundle),selected=filterRecords(model,{controls:{...(d.defaultCategory?{category:d.defaultCategory}:{}),...controls},time:view.time});
  const group=model.columns.find(c=>c.key===model.categoryField);
  const metric=model.metrics.find(c=>c.key===controls.metric)||(controls.view==='chart'?model.metrics.find(c=>c.key===model.valueField):null);
  if(metric){
   const stats=describe(selected,metric.key),bins=distribution(selected,metric.key,12),unit=metric.unit||'source units';
   const figure=bins.length?{kind:'bars',label:metric.label+' · selected distribution',unit:'record counts',values:bins.map((b,i)=>({label:b.from===b.to?String(b.from):String(b.from)+' to '+String(b.to)+(i===bins.length-1?' inclusive':' exclusive upper bound'),value:b.count})),method:'Bins use equal-width intervals in '+unit+'; the final upper bound is inclusive. Only quantified source values enter the distribution. Counts are records, not unique entities.'}:null;
   return validateAttachment({...attachment,scope:`Applied view: ${selected.length.toLocaleString('en-US')} of ${model.records.length.toLocaleString('en-US')} retained records. ${stats.count} quantified ${metric.label} values; ${stats.missing} missing. Native unit: ${unit}.`,chart:figure,
    table:{columns:['Measured field','Native unit','Selected records','Quantified','Missing','Minimum','Median','Mean','Maximum'],rows:[[metric.label,unit,stats.total,stats.count,stats.missing,stats.min,stats.median,stats.mean,stats.max]]},
    view:{...attachment.view,description:'This figure describes the selected metric and filtered records in the exact snapshot; it is a distribution summary, not a copy of map or relationship marks. The link reapplies supported controls without individual record identifiers.'}});
  }
  return validateAttachment({...attachment,scope:`Applied view: ${selected.length.toLocaleString('en-US')} of ${model.records.length.toLocaleString('en-US')} retained source records. Counts are records, not necessarily unique events or entities.`,chart:{kind:'bars',label:group?`${group.label} · selected record counts`:'Selected source records',unit:'records',values:group?groupedRecordCounts(selected,model.categoryField):[{label:'Selected',value:selected.length}]},view:{...attachment.view,description:'The figure counts records selected by the lab filters and playback cutoff. It does not combine incompatible measurements or copy geometry. The lab’s CSV retains the complete selected rows.'}});
 }
 if(storyId==='climate-stripes'){
  const element=d.elements[controls.element]?controls.element:'tmpc',area=d.areas.some(a=>a.id===controls.area)?controls.area:'20',baseline=d.baselines.includes(controls.baseline)?controls.baseline:'1901-2000';
  const analysis=climateAnnualAnalysis(bundle,{element,area,baseline,from:controls.scienceFrom??null,to:controls.scienceTo??view.time}),last=analysis.rows.slice(-30),label=d.elements[element].label;const byYear=new Map(last.map(row=>[row.year,row.value]));const low=last[0]?.year,high=last.at(-1)?.year;
  const values=last.length?Array.from({length:Math.min(30,high-low+1)},(_,i)=>high-Math.min(30,high-low+1)+1+i).map(y=>({label:String(y),value:byYear.get(y)??null})):[];
  return validateAttachment({...attachment,scope:`${d.areas.find(a=>a.id===area)?.name} · ${label}; ${analysis.count} complete years and ${analysis.incomplete} incomplete years in the selected range. Figure shows up to the last 30 calendar years with complete annual values; gaps are not filled.`,chart:values.length?{kind:'line',label:`Annual ${label}`,unit:d.elements[element].unit,values}:null,view:{...attachment.view,description:'View settings, including the baseline, are retained. The figure shows complete-year native annual values, not anomalies.'}});
 }
 return attachment;
}
/** A guide's exact applied analysis or selected historical source view.
 * Builders project only the declared safe metrics and provenance. A guide must
 * pass the verified source bindings for the applied selection, never borrow the
 * default card's fingerprint for another station, county or provider product. */
export function guidedViewAttachment(storyId,{scope,note,settings,description,chart=null,table=null,sourceBindings,provider,sourceUrl,coverage,retrievedAt=null}){
 const story=storyById(storyId);
 if(recordMode(story)!=='guided'||!Array.isArray(sourceBindings)||!sourceBindings.length)throw new Error('Open a verified guided study before capturing its investigation.');
 const p=readPreview(storyId);
 const sourceHashes=[...new Set(sourceBindings.map(binding=>binding.sha256))];
 return validateAttachment({id:id(),story:storyId,title:story.title,mode:'view-receipt',provider:provider||p.provider,sourceUrl:sourceUrl||p.sourceUrl,coverage:coverage||p.coverage,retrievedAt,sourceHashes,sourceBindings,projectionSha256:null,scope,note:note||p.note,labUrl:guidedReportRoute(storyId,settings),chart,table,view:{time:null,settings,description:description||'The figure and summary table describe the current applied selection of the verified guide, not the card overview. Raw source rows and location details are not copied.'}});
}
export function groupedRecordCounts(rows,key){
 const counts=new Map();for(const row of rows){const v=row[key];const label=v==null||v===''?'Not supplied':String(v).slice(0,85);counts.set(label,(counts.get(label)||0)+1);}
 const items=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const head=items.slice(0,10).map(([label,value])=>({label,value}));if(items.length>10)head.push({label:'Other groups',value:items.slice(10).reduce((n,[,v])=>n+v,0)});return head;
}
export function captureRecordAttachment(studyId,reply,visibleRows,filter='',chartId=null,context='current'){
 const spec=archiveStudy(studyId),story=storyById(studyId);
 if(!spec||!Object.hasOwn(RESEARCH_DISPLAY_CONTEXT,context)||reply?.study!==studyId||reply.state!=='ready'||context==='retained-bibliography'&&(studyId!=='research-literature'||reply.index!=='crossref')||!Array.isArray(visibleRows)||visibleRows.length>20||visibleRows.some(row=>!reply.rows.includes(row)))throw new Error('Open a verified source page before creating a report.');
 const charts=buildStudyFigures(studyId,visibleRows,reply.selection),figure=charts.find(c=>c.id===chartId)||charts[0]||null;
 const title=studyId==='research-literature'?`Research literature · ${studySelections(studyId)?.[reply.selection]?.label||'Selected topic'} · ${reply.provider}`:story?.title||spec.title||'Research source';
 return validateAttachment({id:id(),story:studyId,title,mode:'source-read',provider:reply.provider,sourceUrl:reply.sourceUrl,coverage:reply.scope,retrievedAt:reply.retrievedAt,sourceHashes:reply.sourceHashes||[],projectionSha256:reply.projectionSha256,scope:`${reply.scope} ${visibleRows.length} displayed rows of ${reply.loaded} returned positions${filter?`; within-page filter: ${text(filter,120)}`:''}. Receipt cache: ${reply.cache}. Display context: ${RESEARCH_DISPLAY_CONTEXT[context]}.`,note:reply.note||spec.note,labUrl:sourceStudyHref(studyId,reply.selection,reply.index),chart:figure,table:{columns:spec.columns.map(c=>c.label),rows:visibleRows.map(row=>spec.columns.map(c=>row[c.key]??null))}});
}
export function sourceOverviewAttachment(studyId,selection,chartId){
 const o=getStudyOverview(studyId,selection),chart=overviewChart(o,chartId);
 if(!o||!chart)throw new Error('This retained chart is not available.');
 const spec=archiveStudy(studyId),studyTitle=storyById(studyId)?.title||spec.title||'Source record',choice=studySelections(studyId)?.[o.selection]?.label;
 return validateAttachment({id:id(),story:studyId,title:choice?studyTitle+' · '+choice:studyTitle,mode:'overview',provider:o.provider,sourceUrl:o.sourceUrl,coverage:'Retained source context · '+o.capturedAt,scope:o.scope,retrievedAt:o.retrievedAt,sourceHashes:o.sourceHashes,projectionSha256:o.overviewSha256,note:o.note,labUrl:sourceStudyHref(studyId,o.selection),chart,table:null,receipts:o.readings.map(r=>({url:r.url,capturedAt:r.capturedAt,retrievedAt:r.retrievedAt,sourceRowCount:r.sourceRowCount,selected:r.selected,cacheState:r.cacheState,safeProjectionSha256:r.safeProjectionSha256}))});
}
function validateAttachment(v){
 if(!object(v)||!safeId(v.id)||!bounded(v.story,80)||!bounded(v.title,150)||!['overview','view-receipt','source-read'].includes(v.mode)||!bounded(v.provider,240)||!https(v.sourceUrl)||!bounded(v.coverage,1200)||!(v.retrievedAt===null||date(v.retrievedAt))||!Array.isArray(v.sourceHashes)||v.sourceHashes.length>30||!v.sourceHashes.every(sha)||!(v.projectionSha256===null||sha(v.projectionSha256))||!bounded(v.scope,2000)||!bounded(v.note,2000))throw new Error('Invalid report source attachment.');
 const route=storyById(v.story)?recordRoute(v.story):archiveStudy(v.story)?sourceStudyHref(v.story):null;
 const choices=studySelections(v.story),alternate=choices?Object.keys(choices).some(selection=>v.labUrl===sourceStudyHref(v.story,selection)||v.story==='research-literature'&&Object.keys(LITERATURE_INDEXES).some(index=>v.labUrl===sourceStudyHref(v.story,selection,index))):false;
 const guideRoute=v.mode==='view-receipt'&&recordMode(storyById(v.story))==='guided'&&v.view?.settings?guidedReportRoute(v.story,v.view.settings):null;
 const snapshotRoute=v.mode==='view-receipt'&&storySnapshot(v.story)&&v.view? snapshotReportRoute(v.story,v.view):null;
 if(!route||v.labUrl!==route&&!alternate&&v.labUrl!==guideRoute&&v.labUrl!==snapshotRoute)throw new Error('Unknown report lab.');
 if(v.chart!==null&&(!object(v.chart)||!['bars','line','stripes','range'].includes(v.chart.kind)||!bounded(v.chart.label,180)||!bounded(v.chart.unit,100)||(v.chart.method!==undefined&&!bounded(v.chart.method,1000))||!Array.isArray(v.chart.values)||v.chart.values.length>40||!v.chart.values.every(p=>object(p)&&bounded(p.label,120)&&(p.value===null||typeof p.value==='number'&&Number.isFinite(p.value))&&(v.chart.kind!=='range'||typeof p.value==='number'&&Number.isFinite(p.high)&&p.high>=p.value))))throw new Error('Invalid report figure.');
 if(v.receipts!==undefined&&(!Array.isArray(v.receipts)||v.receipts.length>8||!v.receipts.every(r=>object(r)&&https(r.url)&&date(r.capturedAt)&&date(r.retrievedAt)&&Number.isSafeInteger(r.sourceRowCount)&&r.sourceRowCount>=0&&r.sourceRowCount<=20&&Number.isSafeInteger(r.selected)&&r.selected>=0&&r.selected<=r.sourceRowCount&&bounded(r.cacheState,30)&&sha(r.safeProjectionSha256))))throw new Error('Invalid retained source receipt.');
 if(v.sourceBindings!==undefined&&(!Array.isArray(v.sourceBindings)||!v.sourceBindings.length||v.sourceBindings.length>16||!v.sourceBindings.every(b=>object(b)&&bounded(b.label,160)&&b.label.length>0&&https(b.url)&&sha(b.sha256)&&v.sourceHashes.includes(b.sha256)&&(b.retrievedAt===null||date(b.retrievedAt)))))throw new Error('Invalid guided source binding.');
 if(v.table!==null&&(!object(v.table)||!Array.isArray(v.table.columns)||v.table.columns.length>12||!v.table.columns.every(c=>bounded(c,100))||!Array.isArray(v.table.rows)||v.table.rows.length>20||!v.table.rows.every(r=>Array.isArray(r)&&r.length===v.table.columns.length&&r.every(scalar))))throw new Error('Invalid report table.');
 if(v.view!==undefined&&(!object(v.view)||!scalar(v.view.time)||!object(v.view.settings)||Object.keys(v.view.settings).length>30||!Object.entries(v.view.settings).every(([k,x])=>/^[a-zA-Z][\w-]{0,40}$/.test(k)&&!['constructor','prototype'].includes(k)&&controlValue(x))||!bounded(v.view.description,400)))throw new Error('Invalid report view.');
 return {id:v.id,story:v.story,title:v.title,mode:v.mode,provider:v.provider,sourceUrl:https(v.sourceUrl),coverage:v.coverage,retrievedAt:v.retrievedAt,sourceHashes:[...v.sourceHashes],...(v.sourceBindings?{sourceBindings:v.sourceBindings.map(b=>({label:b.label,url:https(b.url),sha256:b.sha256,retrievedAt:b.retrievedAt}))}:{}),projectionSha256:v.projectionSha256,scope:v.scope,note:v.note,labUrl:v.labUrl,chart:v.chart===null?null:{kind:v.chart.kind,label:v.chart.label,unit:v.chart.unit,...(v.chart.method?{method:v.chart.method}:{}),values:v.chart.values.map(p=>({label:p.label,value:p.value,...(v.chart.kind==='range'?{high:p.high}:{})}))},...(v.receipts?{receipts:v.receipts.map(r=>({url:https(r.url),capturedAt:r.capturedAt,retrievedAt:r.retrievedAt,cacheState:r.cacheState,sourceRowCount:r.sourceRowCount,selected:r.selected,safeProjectionSha256:r.safeProjectionSha256}))}:{}),table:v.table===null?null:{columns:[...v.table.columns],rows:v.table.rows.map(r=>[...r])},...(v.view?{view:{time:v.view.time,settings:{...v.view.settings},description:v.view.description}}:{})};
}
export const REPORT_FIELDS=Object.freeze([['question','Research question'],['observations','Observations'],['interpretation','Interpretation'],['limitations','Limitations & next checks']]);
export function validateReport(v){
 if(!object(v)||!safeId(v.id)||!date(v.createdAt)||!date(v.updatedAt)||!bounded(v.title,140)||!REPORT_FIELDS.every(([key])=>bounded(v[key],6000))||!Array.isArray(v.attachments)||v.attachments.length>MAX_ATTACHMENTS)throw new Error('Invalid research report draft.');
 const attachments=v.attachments.map(validateAttachment);if(new Set(attachments.map(a=>a.id)).size!==attachments.length)throw new Error('Duplicate report attachment.');
 return {id:v.id,createdAt:v.createdAt,updatedAt:v.updatedAt,title:v.title,...Object.fromEntries(REPORT_FIELDS.map(([key])=>[key,v[key]])),attachments};
}
function storageFor(storage){const s=storage??globalThis.localStorage;if(!s)throw new Error('Browser storage is unavailable. You can still download a draft.');return s;}
export function listResearchReports(storage){
 const raw=storageFor(storage).getItem(REPORT_KEY);if(!raw)return [];
 try{if(new TextEncoder().encode(raw).byteLength>MAX_BYTES)throw new Error();const v=JSON.parse(raw);if(v.format!==REPORT_KEY||!Array.isArray(v.reports)||v.reports.length>REPORT_LIMIT)throw new Error();const reports=v.reports.map(validateReport);if(new Set(reports.map(r=>r.id)).size!==reports.length)throw new Error();return reports;}catch{throw new Error('The saved report collection is unreadable and has not been changed. Keep your existing browser data.');}
}
function write(reports,storage){const raw=JSON.stringify({format:REPORT_KEY,reports});if(new TextEncoder().encode(raw).byteLength>MAX_BYTES)throw new Error('The report library exceeds 1 MB. Export a draft before removing an older local copy.');storageFor(storage).setItem(REPORT_KEY,raw);}
export function newResearchReport(attachment=null,title='New Kansas research report'){
 return validateReport({id:id(),createdAt:now(),updatedAt:now(),title:attachment?`${attachment.title} · research draft`:title,question:'',observations:'',interpretation:'',limitations:'',attachments:attachment?[attachment]:[]});
}
export function saveResearchReport(report,storage,expectedUpdatedAt){
 const valid=validateReport(report),reports=listResearchReports(storage),prior=reports.find(r=>r.id===valid.id);
 if(expectedUpdatedAt!==undefined&&prior?.updatedAt!==expectedUpdatedAt)throw new Error('This report changed in another tab. Download your unsaved draft or reopen the saved version.');
 if(!prior&&reports.length>=REPORT_LIMIT)throw new Error('Your local report library is full. Export and remove an older report first.');
 const updated={...valid,updatedAt:new Date(Math.max(Date.now(),prior?Date.parse(prior.updatedAt)+1:0)).toISOString()};write([updated,...reports.filter(r=>r.id!==updated.id)],storage);return updated;
}
export function removeResearchReport(report,storage){const reports=listResearchReports(storage),current=reports.find(r=>r.id===report.id);if(!current||current.updatedAt!==report.updatedAt)throw new Error('This saved report changed. Reopen it before removing it.');write(reports.filter(r=>r.id!==report.id),storage);}
export function addReportAttachment(report,attachment){if(report.attachments.length>=MAX_ATTACHMENTS)throw new Error('A report holds up to eight source sections.');const a=validateAttachment(attachment);if(report.attachments.some(v=>v.story===a.story&&v.mode===a.mode&&v.scope===a.scope&&v.projectionSha256===a.projectionSha256&&JSON.stringify(v.view)===JSON.stringify(a.view)&&JSON.stringify(v.chart)===JSON.stringify(a.chart)&&JSON.stringify(v.sourceHashes)===JSON.stringify(a.sourceHashes)&&JSON.stringify(v.table)===JSON.stringify(a.table)))throw new Error('This source view is already attached.');return validateReport({...report,attachments:[...report.attachments,a]});}
export function startResearchReport(attachment){const draft=saveResearchReport(newResearchReport(attachment));return `/labs/reports?id=${encodeURIComponent(draft.id)}`;}
const PENDING_KEY='kfm-research-report-attachment-v1';
export function queueReportAttachment(attachment,storage=globalThis.sessionStorage){const valid=validateAttachment(attachment),raw=JSON.stringify(valid);if(new TextEncoder().encode(raw).byteLength>250_000)throw new Error('Source section is too large to attach. Download this view instead.');storage.setItem(PENDING_KEY,raw);return '/labs/reports?attach=1';}
export function readQueuedReportAttachment(storage=globalThis.sessionStorage){const raw=storage.getItem(PENDING_KEY);if(!raw)return null;if(new TextEncoder().encode(raw).byteLength>250_000)throw new Error('The pending source attachment is too large.');return validateAttachment(JSON.parse(raw));}
export function clearQueuedReportAttachment(storage=globalThis.sessionStorage){storage.removeItem(PENDING_KEY);}
export function reportFileName(title,ext){return (title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,72)||'kfm-research-draft')+'.'+ext;}
export function downloadReportText(filename,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=filename;try{document.body.append(a);a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}}
const escape=v=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paragraphs=v=>`<p class="prose">${escape(v||'Not written yet.')}</p>`;
const rowsTable=(labels,rows)=>`<div class="table"><table><thead><tr>${labels.map(c=>`<th scope="col">${escape(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${escape(v??'Not supplied')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
function chartHTML(chart){
 if(!chart)return '';
 if(chart.kind==='range'){
  const values=chart.values,lo=Math.min(...values.map(p=>p.value)),hi=Math.max(...values.map(p=>p.high)),span=hi-lo||1,w=760,left=210,right=40,step=27,top=30,h=top+values.length*step+42,x=v=>left+(hi-v)/span*(w-left-right),ticks=hi===lo?[hi]:Array.from({length:5},(_,i)=>hi-(hi-lo)*i/4);
  const marks=values.map((p,i)=>{const y=top+(i+.5)*step;return `<g><title>${escape(p.label+': '+p.value+'–'+p.high+' '+chart.unit)}</title><text x="${left-10}" y="${y+4}" text-anchor="end" font-size="12" fill="#234958">${escape(p.label.slice(0,28))}</text><line x1="${x(p.high)}" x2="${x(p.value)}" y1="${y}" y2="${y}" stroke="#16899a" stroke-width="6" stroke-linecap="round"/><circle cx="${x(p.high)}" cy="${y}" r="3" fill="#a8792e"/><circle cx="${x(p.value)}" cy="${y}" r="3" fill="#16899a"/></g>`;}).join('');
  const axis=ticks.map(v=>`<g><line x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${h-40}" stroke="#d0e0e3"/><text x="${x(v)}" y="${h-22}" text-anchor="middle" font-size="11" fill="#46616f">${escape(Number(v.toPrecision(5)))}</text></g>`).join('');
  return `<figure><h3>${escape(chart.label)} <small>${escape(chart.unit)}</small></h3>${values.length?`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${escape(chart.label+' · older to younger')}" style="display:block;width:100%;background:#f1f6f6"><title>${escape(chart.label)}</title><text x="${left}" y="16" font-size="11" fill="#46616f">OLDER</text><text x="${w-right}" y="16" text-anchor="end" font-size="11" fill="#46616f">YOUNGER</text>${axis}${marks}</svg>`:''}${chart.method?paragraphs(chart.method):''}${rowsTable(['Source label','Younger / lower ('+chart.unit+')','Older / upper ('+chart.unit+')'],values.map(p=>[p.label,p.value,p.high]))}</figure>`;
 }
 const values=chart.values.filter(p=>p.value!==null).map(p=>p.value),series=chart.values;
 // Generate only numeric SVG coordinates and constant color styles. Retain
 // the exact data table for all marks; missing values do not create a mark.
 let graphic='';
 if(values.length){
  const w=720,h=210,pad=28,lo=chart.kind==='bars'?Math.min(0,...values):Math.min(...values),hi=chart.kind==='bars'?Math.max(0,...values):Math.max(...values),span=hi-lo||1,inner=w-2*pad,hei=h-2*pad,x=i=>pad+inner*(i+.5)/series.length,y=v=>pad+hei*(1-(v-lo)/span),base=y(Math.max(lo,Math.min(hi,0)));let marks='';
  if(chart.kind==='stripes')marks=series.map((p,i)=>p.value===null?'':`<rect x="${pad+inner*i/series.length}" y="${pad}" width="${inner/series.length+.1}" height="${hei}" fill="hsl(${(p.value-lo)/span<.5?212:13},${Math.abs((p.value-lo)/span-.5)*100+12}%,${85-Math.abs((p.value-lo)/span-.5)*72}%)"/>`).join('');
  else if(chart.kind==='line'){let path='',active=false;for(let i=0;i<series.length;i++){const v=series[i].value;if(v===null){active=false;continue;}path+=`${active?'L':'M'}${x(i)},${y(v)} `;active=true;}marks=`<path d="${path}" stroke="#15869a" stroke-width="3" fill="none"/>`+series.map((p,i)=>p.value===null?'':`<circle cx="${x(i)}" cy="${y(p.value)}" r="3" fill="#15869a"/>`).join('');}
  else marks=`<line x1="${pad}" x2="${w-pad}" y1="${base}" y2="${base}" stroke="#8faeba"/>`+series.map((p,i)=>p.value===null?'':`<rect x="${x(i)-inner/series.length*.34}" y="${Math.min(base,y(p.value))}" width="${inner/series.length*.68}" height="${Math.abs(base-y(p.value))}" rx="2" fill="#16899a"/>`).join('');
  graphic=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${escape(chart.label+' — '+chart.unit)}" style="display:block;width:100%;height:auto;background:#f1f6f6;border:1px solid #d4e1e4;border-radius:5px"><title>${escape(chart.label+' — '+chart.unit)}</title>${marks}<text x="${pad}" y="${h-6}" font-size="12" fill="#46616f">${escape(series[0].label.slice(0,34))}</text><text x="${w-pad}" y="${h-6}" text-anchor="end" font-size="12" fill="#46616f">${escape(series.at(-1).label.slice(0,34))}</text></svg>`;
 }
 return `<figure><h3>${escape(chart.label)} <small>${escape(chart.unit)}</small></h3>${graphic||'<p class="note">No quantified values in the selected view.</p>'}${chart.method?paragraphs(chart.method):''}${rowsTable(['Source label',chart.unit||'Value'],chart.values.map(p=>[p.label,p.value]))}</figure>`;
}

export function researchReportHTML(input){
 const r=validateReport(input);
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(r.title)}</title><style>body{margin:0;background:#edf2f4;color:#183645;font:16px/1.6 system-ui,sans-serif}main{max-width:960px;margin:24px auto;background:white}header{background:#12374a;color:#fff;padding:34px;border-top:6px solid #36a4a4}header small{color:#bce5df;letter-spacing:.12em}h1{font-size:clamp(26px,4vw,42px);line-height:1.2}h2{font-size:23px;color:#12374a}h3{font-size:17px}section{padding:22px 34px;border-bottom:1px solid #dae2e6}p{margin:.45em 0}.prose{white-space:pre-wrap;overflow-wrap:anywhere}.note{border-left:4px solid #bb8a45;padding-left:12px;color:#674f2d}a{color:#116f83;overflow-wrap:anywhere}code{font-size:11px;overflow-wrap:anywhere}.table{overflow:auto}table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:8px;text-align:left;border-bottom:1px solid #dbe5e9;vertical-align:top}th{background:#eff6f7}.bar{display:grid;grid-template-columns:minmax(70px,25%) 1fr minmax(42px,auto);gap:8px;align-items:center;font:12px system-ui;margin:6px 0}.track{height:12px;background:#e9f0f2}.track i{display:block;height:100%;background:#16899a}figure{margin:14px 0}footer{padding:22px 34px;color:#55727a;font-size:13px}@media(max-width:600px){header,section,footer{padding:20px}main{margin:0}}@media print{body{background:white}main{margin:0}section,figure{break-inside:avoid}header{-webkit-print-color-adjust:exact;print-color-adjust:exact}.track i{print-color-adjust:exact}}</style></head><body><main><header><small>KANSAS FRONTIER MATRIX · PERSONAL DRAFT</small><h1>${escape(r.title||'Untitled research draft')}</h1><p>Not published · Not scientific or policy approval · ${escape(r.updatedAt)}</p></header>${REPORT_FIELDS.map(([key,label])=>`<section><h2>${escape(label)}</h2>${paragraphs(r[key])}</section>`).join('')}<section><h2>Source-linked research</h2><p>${r.attachments.length} attached source sections. Scope and retrieval time do not establish approval or current observations.</p></section>${r.attachments.map(a=>`<section><small>${escape(a.mode.replaceAll('-',' '))}</small><h2>${escape(a.title)}</h2><p><a href="${escape(a.sourceUrl)}">${escape(a.provider)}</a> · ${escape(a.coverage)}</p><p>Retrieved: ${escape(a.retrievedAt||'Not supplied')} · <a href="https://kansasfrontiermatrix.com${escape(a.labUrl)}">Open research lab</a></p>${paragraphs(a.scope)}${a.view?`<p>${escape(a.view.description)}</p>${rowsTable(['Setting','Value'],[['Time',a.view.time],...Object.entries(a.view.settings)])}`:''}${chartHTML(a.chart)}${a.receipts?.length?'<h3>Retained query receipts</h3>'+a.receipts.map(r=>`<p><a href="${escape(r.url)}">Recorded query</a> · ${escape(r.capturedAt)} · ${escape(r.cacheState)} · ${r.selected} of ${r.sourceRowCount} positions · safe projection <code>${r.safeProjectionSha256}</code></p>`).join(''):''}${a.table?rowsTable(a.table.columns,a.table.rows):''}${a.sourceBindings?.length?'<h3>Applied source bindings</h3>'+a.sourceBindings.map(b=>`<p><a href="${escape(b.url)}">${escape(b.label)}</a> · retrieved ${escape(b.retrievedAt||'Not supplied')} · SHA-256 <code>${b.sha256}</code></p>`).join(''):''}<p class="note">${escape(a.note)}</p><p>Source fingerprints: ${a.sourceHashes.length?a.sourceHashes.map(v=>`<code>${v}</code>`).join('<br>'):'Not supplied'}</p>${a.projectionSha256?`<p>${a.mode==='overview'?'Retained figure fingerprint':'Projected read fingerprint'}: <code>${a.projectionSha256}</code></p>`:''}</section>`).join('')}<footer>Created locally with KFM Research Reports. User interpretation and provider context remain separate. No data, notes or report were published.</footer></main></body></html>`;
}
export function researchReportMarkdown(input){const r=validateReport(input);const safe=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');return [`# ${r.title||'Untitled research draft'}`,'','DRAFT · Not published or reviewed.',...REPORT_FIELDS.flatMap(([key,label])=>['',`## ${label}`,r[key]||'Not written yet.']),...r.attachments.flatMap(a=>['',`## ${a.title}`,`${a.provider} — ${a.sourceUrl}`,`Scope: ${a.scope}`,`Coverage: ${a.coverage}`,`Retrieved: ${a.retrievedAt||'Not supplied'}`,`Limits: ${a.note}`,`Source fingerprints: ${a.sourceHashes.join(', ')||'Not supplied'}`,`Projected read fingerprint: ${a.projectionSha256||'Not applicable'}`,`Lab: https://kansasfrontiermatrix.com${a.labUrl}`,...(a.chart?a.chart.values.map(p=>`- ${p.label}: ${p.value??'Not supplied'}${a.chart.kind==='range'?'–'+p.high:''} ${a.chart.unit}`):[]),...(a.chart?.method?[a.chart.method]:[]),...(a.sourceBindings||[]).map(b=>`Applied source: ${b.label} — ${b.url} · retrieved ${b.retrievedAt||'Not supplied'} · SHA-256 ${b.sha256}`),...(a.receipts||[]).map(r=>`Query: ${r.url} · captured ${r.capturedAt} · ${r.selected}/${r.sourceRowCount} positions · projection ${r.safeProjectionSha256}`),...(a.table?['','Retained table (JSON rows):',JSON.stringify(a.table)]:[]),...(a.view?[a.view.description,JSON.stringify(a.view.settings)]:[])])].map(safe).join('\n');}
export function researchReportJSON(input){return JSON.stringify({format:REPORT_KEY,status:'personal-draft-not-published',report:validateReport(input)},null,2);}
