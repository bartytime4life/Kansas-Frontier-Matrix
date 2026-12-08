import {storyById} from '../living-welcome/stories/registry.mjs';
import {validStoryBundle} from '../living-welcome/stories/story-bundle.mjs';
import {describe,distribution,filterRecords,recordModel} from '../living-welcome/stories/record-model.mjs';
import {climateAnnualAnalysis} from '../living-welcome/stories/science-model.mjs';
import {storySnapshot} from './record-catalog.mjs';
import {recordMode,recordRoute} from './record-catalog.mjs';
import {encodeLabView} from './view-state.mjs';
import {guidedReportRoute} from './guided-report-route.mjs';
import {archiveStudy,sourceStudyHref,studySelections,LITERATURE_INDEXES,BIODIVERSITY_LENSES} from './source-studies.mjs';
import {RESEARCH_DISPLAY_CONTEXT,sourceViewSummary} from './source-records/read-model.mjs';
import {buildSourceViewFigures} from './source-analysis.mjs';
import {getStudyOverview,overviewChart} from './source-overviews.mjs';
import {escapeReportHTML as escape,reportRowsTable as rowsTable,renderReportChart as chartHTML} from './research-report-visuals.mjs';
import pollenCore from './pollen-core/pollen-core.json' with {type:'json'};
import {POLLEN_SOURCE,POLLEN_GROUPS,POLLEN_ZONES,POLLEN_COUNT_METHOD,POLLEN_AGE_LIMIT,validatePollenCoreShape,pollenSelection,pollenRows,pollenControls,pollenShare,pollenStats,pollenRound,pollenCoreHref} from './pollen-core/pollen-model.mjs';
import harvestHistory from './harvest-history/harvest-history.json' with {type:'json'};
import {HARVEST_SOURCE,HARVEST_LIMIT,HARVEST_ACCOUNTING_METHOD,harvestCrop,harvestMetric,harvestReceiptUrls,harvestReceiptHash,harvestReceiptKind,harvestReceiptTime,HARVEST_2013_URL,HARVEST_2013_CHECK_URL,validateHarvestShape,harvestComparison,harvestHistoryHref} from './harvest-history/harvest-model.mjs';
import previews from './record-previews.json' with {type:'json'};

// Browser-local, user-authored drafts. These are not KFM evidence releases.
export const REPORT_KEY='kfm-research-reports-v1';
export const REPORT_LIMIT=12;
export const REPORT_IMPORT_BYTES=2_000_000;
const MAX_BYTES=1_000_000,MAX_ATTACHMENTS=8;
const WORKING_KEY='kfm-research-report-working-v1';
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
export function guidedViewAttachment(storyId,{title,scope,note,settings,description,chart=null,table=null,sourceBindings,provider,sourceUrl,coverage,retrievedAt=null}){
 const story=storyById(storyId);
 if(recordMode(story)!=='guided'||!Array.isArray(sourceBindings)||!sourceBindings.length)throw new Error('Open a verified guided study before capturing its investigation.');
 const p=readPreview(storyId);
 const sourceHashes=[...new Set(sourceBindings.map(binding=>binding.sha256))];
 return validateAttachment({id:id(),story:storyId,title:title??story.title,mode:'view-receipt',provider:provider||p.provider,sourceUrl:sourceUrl||p.sourceUrl,coverage:coverage||p.coverage,retrievedAt,sourceHashes,sourceBindings,projectionSha256:null,scope,note:note||p.note,labUrl:guidedReportRoute(storyId,settings),chart,table,view:{time:null,settings,description:description||'The figure and summary table describe the current applied selection of the verified guide, not the card overview. Raw source rows and location details are not copied.'}});
}
export function groupedRecordCounts(rows,key){
 const counts=new Map();for(const row of rows){const v=row[key];const label=v==null||v===''?'Not supplied':String(v).slice(0,85);counts.set(label,(counts.get(label)||0)+1);}
 const items=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const head=items.slice(0,10).map(([label,value])=>({label,value}));if(items.length>10)head.push({label:'Other groups',value:items.slice(10).reduce((n,[,v])=>n+v,0)});return head;
}
export function captureRecordAttachment(studyId,reply,visibleRows,filter='',chartId=null,context='current',archivePage=null){
 const spec=archiveStudy(studyId),story=storyById(studyId);
 if(!spec||!Object.hasOwn(RESEARCH_DISPLAY_CONTEXT,context)||reply?.study!==studyId||reply.state!=='ready'||context==='retained-bibliography'&&(studyId!=='research-literature'||reply.index!=='crossref')||!Array.isArray(visibleRows)||visibleRows.length>20||visibleRows.some(row=>!reply.rows.includes(row)))throw new Error('Open a verified source page before creating a report.');
 const charts=buildSourceViewFigures(studyId,visibleRows,reply.selection),figure=charts.find(c=>c.id===chartId)||charts[0]||null,summary=sourceViewSummary(reply,visibleRows,spec,{page:archivePage,filter,chart:figure});
 const choice=studySelections(studyId)?.[reply.selection]?.label,baseTitle=story?.title||spec.title||'Research source';
 const title=studyId==='research-literature'?`Research literature · ${choice||'Selected topic'} · ${reply.provider}`:`${baseTitle}${choice?' · '+choice:''}${summary.archivePage?' · Page '+summary.archivePage:''}`;
 const settings={archivePage:summary.archivePage,returnedPositions:summary.returnedPositions,qualifiedRows:summary.qualifiedRows,displayedRows:summary.displayedRows,filter:summary.filter,figure:summary.figure,selection:choice??null,index:reply.index??null};
 return validateAttachment({id:id(),story:studyId,title,mode:'source-read',provider:reply.provider,sourceUrl:reply.sourceUrl,coverage:reply.scope,retrievedAt:reply.retrievedAt,sourceHashes:reply.sourceHashes||[],projectionSha256:reply.projectionSha256,scope:`${reply.scope} ${summary.archivePage?`Loaded archive page ${summary.archivePage}. `:''}${visibleRows.length} displayed rows of ${reply.rows.length} qualified rows and ${reply.loaded} returned positions${filter?`; within-page filter: ${text(filter,120)}`:''}. Receipt cache: ${reply.cache}. Display context: ${RESEARCH_DISPLAY_CONTEXT[context]}.`,note:reply.note||spec.note,labUrl:sourceStudyHref(studyId,reply.selection,reply.index),chart:figure,table:{columns:spec.columns.map(c=>c.label),rows:visibleRows.map(row=>spec.columns.map(c=>row[c.key]??null))},view:{time:null,settings,description:'Captured settings and rows describe this source receipt, not a reproducible live observation. The study link opens its initial page for a new read; no archive cursor or private filter is placed in the URL.'}});
}
export function sourceOverviewAttachment(studyId,selection,chartId){
 const o=getStudyOverview(studyId,selection),chart=overviewChart(o,chartId);
 if(!o||!chart)throw new Error('This retained chart is not available.');
 const spec=archiveStudy(studyId),studyTitle=storyById(studyId)?.title||spec.title||'Source record',choice=studySelections(studyId)?.[o.selection]?.label;
 return validateAttachment({id:id(),story:studyId,title:choice?studyTitle+' · '+choice:studyTitle,mode:'overview',provider:o.provider,sourceUrl:o.sourceUrl,coverage:'Retained source context · '+o.capturedAt,scope:o.scope,retrievedAt:o.retrievedAt,sourceHashes:o.sourceHashes,...(o.sourceBindings?{sourceBindings:o.sourceBindings}:{}),projectionSha256:o.overviewSha256,note:o.note,labUrl:sourceStudyHref(studyId,o.selection),chart,table:null,receipts:o.readings.map(r=>({url:r.url,capturedAt:r.capturedAt,retrievedAt:r.retrievedAt,sourceRowCount:r.sourceRowCount,selected:r.selected,cacheState:r.cacheState,safeProjectionSha256:r.safeProjectionSha256}))});
}

/** The supplementary pollen investigation stays in the existing Ice Age
 * collection. The report is bound to a checked, dated safe projection, not
 * the unrelated Neotoma page or a new live/calibrated age estimate. */
export function pollenCoreAttachment(selection){
 const core=validatePollenCoreShape(pollenCore),chosen=pollenSelection(core,selection),rows=pollenRows(core,chosen.zone),level=rows.find(r=>r.depthCm===chosen.depthCm),controls=pollenControls(core,chosen.zone),stats=pollenStats(rows),zone=POLLEN_ZONES[chosen.zone].label;
 const settings={kind:'pollen-core',...chosen,snapshotSha256:core.projectionSha256,levels:rows.length,modelAgeBp:level.modelAgeBp,denominator:level.denominator};
 const countMethod=POLLEN_COUNT_METHOD,ageLimit=POLLEN_AGE_LIMIT;let title,scope,chart,table;
 if(chosen.reportScope==='chronology'){
  title='Cheyenne Bottoms · reported dating controls';scope=`${zone}. ${controls.length} reported radiocarbon controls, ${controls.filter(c=>c.usedInModel).length} used and ${controls.filter(c=>!c.usedInModel).length} rejected in the archived NAPD 1 model. These are source-reported measurements and SD bounds, not new calibrated ages.`;
  chart={kind:'range',label:'Reported radiocarbon age ± source SD',unit:'source-reported years BP',values:controls.map(c=>({label:`${c.depthCm} cm · ${c.usedInModel?'used':'rejected'}`,value:c.ageBp-c.sdYounger,high:c.ageBp+c.sdOlder})),method:'Endpoints are reported age minus younger-side SD and plus older-side SD. Rejected controls remain shown and labelled. These are not calibrated-calendar confidence intervals.'};
  table={columns:['Depth (cm)','Thickness (cm)','Reported age (yr BP)','Older-side SD','Younger-side SD','Model use'],rows:controls.map(c=>[c.depthCm,c.thicknessCm,c.ageBp,c.sdOlder,c.sdYounger,c.usedInModel?'Used':'Rejected'])};
 }else if(chosen.reportScope==='section'){
  title='Cheyenne Bottoms · sample-level composition';scope=`${zone}: ${rows.length} measured levels, ${rows[0].depthCm}–${rows.at(-1).depthCm} cm. Per-level A+B counts range ${stats.minimumCount}–${stats.maximumCount}. Each group's median is unweighted across levels; medians are independent and need not sum to 100%. No time-weighted average or pooled pollen estimate.`;
  chart={kind:'bars',label:'Median measured-level pollen shares',unit:'% of A+B',values:stats.groups.map(g=>({label:g.label,value:pollenRound(g.median)})),method:'Independent medians of sample-level shares in the selected depth section. Each measured level contributes once, regardless of depth spacing or count. Rounded to 0.01 percentage points; not a time average or regional cover.'};
  table={columns:['Pollen group','Measured levels','Minimum (%)','Median (%)','Maximum (%)'],rows:stats.groups.map(g=>[g.label,g.n,pollenRound(g.min),pollenRound(g.median),pollenRound(g.max)])};
 }else{
  title=`Cheyenne Bottoms · ${level.depthCm} cm pollen level`;scope=`${zone}. Selected measured level ${level.depthCm} cm; ${level.denominator} A+B pollen counts; archived modeled age ${level.modelAgeBp} yr BP. The direct pollen proportions describe this single level, not time or area coverage.`;
  chart={kind:'bars',label:'Selected measured-level pollen composition',unit:'% of A+B',values:POLLEN_GROUPS.map(g=>({label:g.label,value:pollenRound(pollenShare(level,g.id))})),method:'Count divided by the explicitly defined A+B count denominator at the selected sample level. Display rounded to 0.01 percentage points; exact counts retained below.'};
  table={columns:['Pollen group','Reported count','Percent of A+B'],rows:POLLEN_GROUPS.map(g=>[g.label,level.counts[g.id],pollenRound(pollenShare(level,g.id))])};
 }
 return validateAttachment({id:id(),story:'ice-age-prairie',title,mode:'view-receipt',provider:POLLEN_SOURCE.provider,sourceUrl:POLLEN_SOURCE.rawUrl,coverage:'Retained Cheyenne Bottoms archive · 100 measured levels, 218–1919 cm',retrievedAt:core.capturedAt,sourceHashes:core.extracts.map(e=>e.sha256),sourceBindings:core.extracts.map(e=>({label:`${e.id==='raw'?'Raw counts':'Fossil 70 harmonized counts'} · inspected text extraction SHA-256`,url:e.url,sha256:e.sha256,retrievedAt:core.capturedAt})),projectionSha256:core.projectionSha256,scope:scope+' The two archived formats reconcile the selected group vectors. The extraction hashes are not raw provider byte signatures.',note:`${countMethod} ${ageLimit} ${POLLEN_SOURCE.citation} ${POLLEN_SOURCE.doi}`,labUrl:pollenCoreHref(settings),chart,table,view:{time:null,settings,description:'The link reopens these named controls for the retained projection fingerprint. If the capture changes, the lab labels the new retained context separately. The full selected level series and source receipt remain available as free downloads.'}});
}

/** The ledger compares two retained annual overviews, not a paged archive
 * preview. Carry the two exact source-year bindings and captured controls. */
export function harvestHistoryAttachment(selection){
 const snapshot=validateHarvestShape(harvestHistory),comp=harvestComparison(snapshot,selection),chosen=comp.selection,crop=harvestCrop(chosen.crop),metric=harvestMetric(chosen.metric);
 const settings={kind:'harvest-history',...chosen,snapshotSha256:snapshot.projectionSha256};
 const bindings=[comp.a,comp.b].map(row=>({label:`Kansas ${row.year} · ${harvestReceiptKind(row.receipt)} SHA-256`,url:row.receipt.url,sha256:harvestReceiptHash(row.receipt),retrievedAt:harvestReceiptTime(row.receipt,snapshot)}));
 const recovered=[comp.a,comp.b].find(row=>row.receipt.kind==='historical-publication');
 if(recovered)bindings.push({label:'2025 Kansas Farm Facts · corroborating 2013 rows SHA-256',url:recovered.receipt.corroboration.url,sha256:recovered.receipt.corroborationSha256,retrievedAt:recovered.receipt.processedAt});
 const chart={kind:'bars',label:`${crop.label} · ${metric.label}`,unit:metric.unit,values:[{label:String(chosen.yearA),value:comp.first[metric.key]},{label:String(chosen.yearB),value:comp.second[metric.key]}],method:'Two reported statewide annual estimates in native units. The zero-based bars compare the selected years only; they are not an interpolated time series.'};
 const table={columns:['Measure','Native unit',String(chosen.yearA),String(chosen.yearB),'Change B − A'],rows:[...comp.measures.map(m=>[m.label,m.unit,m.first,m.second,m.change]),['Area accounting component','bushels',null,null,comp.areaTerm],['Yield accounting component','bushels',null,null,comp.yieldTerm]]};
 return validateAttachment({id:id(),story:'harvest',title:`${crop.label} · ${chosen.yearA} vs ${chosen.yearB}`,mode:'view-receipt',provider:HARVEST_SOURCE.provider,sourceUrl:comp.b.receipt.url,coverage:`Kansas · ${snapshot.records.length} retained annual estimates, 2000–2025${snapshot.unreadYears.length?'; '+snapshot.unreadYears.join(', ')+' not retrieved':''}`,retrievedAt:recovered?.receipt.processedAt??snapshot.capturedAt,sourceHashes:bindings.map(b=>b.sha256),sourceBindings:bindings,projectionSha256:snapshot.projectionSha256,scope:`Compare the two observed harvest years ${chosen.yearA} and ${chosen.yearB} for ${crop.label}. The chart uses ${metric.label.toLowerCase()}; the table preserves all four reported measures and the two arithmetic components of the ${comp.productionChange.toLocaleString('en-US')} bushel production change. The two accounting terms reconcile to that difference, not to a causal estimate. The receipts bind inspected HTML text or transcribed publication records; timestamps are extraction processing, not harvest dates or provider raw-byte signatures.`,note:`${HARVEST_LIMIT} ${HARVEST_ACCOUNTING_METHOD}`,labUrl:harvestHistoryHref(settings),chart,table,view:{time:null,settings,description:'The link restores the selected crop, metric and two harvest years for the retained projection fingerprint. A changed capture is explicitly distinguished. The complete range and all annual source receipts remain available through free lab downloads.'}});
}
function validateAttachment(v){
 if(!object(v)||!safeId(v.id)||!bounded(v.story,80)||!bounded(v.title,150)||!['overview','view-receipt','source-read'].includes(v.mode)||!bounded(v.provider,240)||!https(v.sourceUrl)||!bounded(v.coverage,1200)||!(v.retrievedAt===null||date(v.retrievedAt))||!Array.isArray(v.sourceHashes)||v.sourceHashes.length>30||!v.sourceHashes.every(sha)||!(v.projectionSha256===null||sha(v.projectionSha256))||!bounded(v.scope,2000)||!bounded(v.note,2000))throw new Error('Invalid report source attachment.');
 const route=storyById(v.story)?recordRoute(v.story):archiveStudy(v.story)?sourceStudyHref(v.story):null;
 const choices=studySelections(v.story),alternate=choices?Object.keys(choices).some(selection=>v.labUrl===sourceStudyHref(v.story,selection)||v.story==='research-literature'&&Object.keys(LITERATURE_INDEXES).some(index=>v.labUrl===sourceStudyHref(v.story,selection,index))):false;
 const guideRoute=v.mode==='view-receipt'&&recordMode(storyById(v.story))==='guided'&&v.view?.settings?guidedReportRoute(v.story,v.view.settings):null;
 const snapshotRoute=v.mode==='view-receipt'&&storySnapshot(v.story)&&v.view? snapshotReportRoute(v.story,v.view):null;
 const isPollen=v.view?.settings?.kind==='pollen-core',pollenRoute=v.story==='ice-age-prairie'&&v.mode==='view-receipt'&&isPollen&&v.sourceUrl===POLLEN_SOURCE.rawUrl&&v.projectionSha256===v.view.settings.snapshotSha256?pollenCoreHref(v.view.settings):null;
 if(isPollen&&(!pollenRoute||v.labUrl!==pollenRoute))throw new Error('Unknown pollen report view.');
 const isHarvest=v.view?.settings?.kind==='harvest-history',harvestRoute=v.story==='harvest'&&v.mode==='view-receipt'&&isHarvest&&v.projectionSha256===v.view.settings.snapshotSha256?harvestHistoryHref(v.view.settings):null;
 if(isHarvest){
  const bindings=v.sourceBindings, years=[v.view.settings.yearA,v.view.settings.yearB];
  const historical=Array.isArray(bindings)&&bindings.slice(0,2).some(b=>b?.url===HARVEST_2013_URL);
  const count=historical?3:2;
  if(!harvestRoute||v.labUrl!==harvestRoute||!Array.isArray(bindings)||bindings.length!==count||v.sourceHashes.length!==count||
    v.sourceUrl!==bindings[1]?.url||!years.every((year,i)=>harvestReceiptUrls(year).includes(bindings[i]?.url)&&bindings[i]?.sha256===v.sourceHashes[i])||
    historical&&(bindings[2]?.url!==HARVEST_2013_CHECK_URL||bindings[2]?.sha256!==v.sourceHashes[2]))throw new Error('Unknown harvest report view.');
  if(v.projectionSha256===harvestHistory.projectionSha256){
   const rows=years.map(year=>harvestHistory.records.find(row=>row.year===year));
   if(!rows.every((row,i)=>row&&bindings[i].url===row.receipt.url&&bindings[i].sha256===harvestReceiptHash(row.receipt)))throw new Error('Unknown harvest report view.');
   const recovered=rows.find(row=>row.receipt.kind==='historical-publication');
   if(recovered&&(!historical||bindings[2].sha256!==recovered.receipt.corroborationSha256))throw new Error('Unknown harvest report view.');
  }
 }
 if(!route||typeof v.labUrl!=='string'||!alternate&&![route,guideRoute,snapshotRoute,pollenRoute,harvestRoute].filter(Boolean).includes(v.labUrl))throw new Error('Unknown report lab.');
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
 if(v.importReceipt!==undefined&&(!object(v.importReceipt)||!date(v.importReceipt.importedAt)||!date(v.importReceipt.originalCreatedAt)||!date(v.importReceipt.originalUpdatedAt)))throw new Error('Invalid report import receipt.');
 const attachments=v.attachments.map(validateAttachment);if(new Set(attachments.map(a=>a.id)).size!==attachments.length)throw new Error('Duplicate report attachment.');
 return {id:v.id,createdAt:v.createdAt,updatedAt:v.updatedAt,title:v.title,...Object.fromEntries(REPORT_FIELDS.map(([key])=>[key,v[key]])),...(v.importReceipt?{importReceipt:{importedAt:v.importReceipt.importedAt,originalCreatedAt:v.importReceipt.originalCreatedAt,originalUpdatedAt:v.importReceipt.originalUpdatedAt}}:{}),attachments};
}
function storageFor(storage){const s=storage??globalThis.localStorage;if(!s)throw new Error('Browser storage is unavailable. You can still download a draft.');return s;}
export function listResearchReports(storage){
 const raw=storageFor(storage).getItem(REPORT_KEY);if(!raw)return [];
 try{if(new TextEncoder().encode(raw).byteLength>MAX_BYTES)throw new Error();const v=JSON.parse(raw);if(v.format!==REPORT_KEY||!Array.isArray(v.reports)||v.reports.length>REPORT_LIMIT)throw new Error();const reports=v.reports.map(validateReport);if(new Set(reports.map(r=>r.id)).size!==reports.length)throw new Error();return reports;}catch{throw new Error('The saved report collection is unreadable and has not been changed. Keep your existing browser data.');}
}
function write(reports,storage){const raw=JSON.stringify({format:REPORT_KEY,reports});if(new TextEncoder().encode(raw).byteLength>MAX_BYTES)throw new Error('The report library exceeds 1 MB. Export a draft before removing an older local copy.');storageFor(storage).setItem(REPORT_KEY,raw);}
export function newResearchReport(attachment=null,title='New Kansas research report'){
 return validateReport({id:id(),createdAt:now(),updatedAt:now(),title:attachment?text(`${attachment.title} · research draft`,140):title,question:'',observations:'',interpretation:'',limitations:'',attachments:attachment?[attachment]:[]});
}
export function newBiodiversityReport(){
 return validateReport({...newResearchReport(null,'Birds, mammals & insects · Kansas indexed records'),question:'How do the annual indexed occurrence-record counts differ among birds, mammals and insects under the same Kansas state-label filter, 2020–2025?',limitations:archiveStudy('species').note+' These are three independent retained reads, each with its own retrieval time and source fingerprints. Different recording effort and reporting practices prevent a comparison of organism abundance or completeness.',attachments:BIODIVERSITY_LENSES.map(selection=>sourceOverviewAttachment('species',selection))});
}
export function startBiodiversityReport(storage){const draft=saveResearchReport(newBiodiversityReport(),storage,null);return `/labs/reports?id=${encodeURIComponent(draft.id)}`;}
/** Restore only the application's exported personal-draft format, locally.
 * A valid schema does not independently verify imported scientific claims. */
export function readResearchReportBackup(content){
 if(typeof content!=='string'||new TextEncoder().encode(content).byteLength>REPORT_IMPORT_BYTES)throw new Error('Choose a KFM report JSON backup no larger than 2 MB.');
 try{const v=JSON.parse(content);if(!object(v)||v.format!==REPORT_KEY||v.status!=='personal-draft-not-published')throw new Error();return validateReport(v.report);}catch{throw new Error('This is not a supported KFM research report backup, or its draft structure could not be verified.');}
}
export function restoreResearchReportBackup(original){
 const report=validateReport(original),stamp=now();
 // Never reuse the identifier of a file, even when it came from this browser.
 return validateReport({...report,id:id(),createdAt:stamp,updatedAt:stamp,importReceipt:{importedAt:stamp,originalCreatedAt:report.createdAt,originalUpdatedAt:report.updatedAt}});
}
export function saveResearchReport(report,storage,expectedUpdatedAt){
 const valid=validateReport(report),reports=listResearchReports(storage),prior=reports.find(r=>r.id===valid.id);
 if(expectedUpdatedAt===null&&prior)throw new Error('A saved draft already uses this identifier. Open the saved copy or import as a new draft.');
 if(expectedUpdatedAt!==undefined&&expectedUpdatedAt!==null&&prior?.updatedAt!==expectedUpdatedAt)throw new Error('This report changed in another tab. Download your unsaved draft or reopen the saved version.');
 if(!prior&&reports.length>=REPORT_LIMIT)throw new Error('Your local report library is full. Export and remove an older report first.');
 const updated={...valid,updatedAt:new Date(Math.max(Date.now(),prior?Date.parse(prior.updatedAt)+1:0)).toISOString()};write([updated,...reports.filter(r=>r.id!==updated.id)],storage);return updated;
}
export function removeResearchReport(report,storage){const reports=listResearchReports(storage),current=reports.find(r=>r.id===report.id);if(!current||current.updatedAt!==report.updatedAt)throw new Error('This saved report changed. Reopen it before removing it.');write(reports.filter(r=>r.id!==report.id),storage);}
export function addReportAttachment(report,attachment){if(report.attachments.length>=MAX_ATTACHMENTS)throw new Error('A report holds up to eight source sections.');const a=validateAttachment(attachment);if(report.attachments.some(v=>v.story===a.story&&v.mode===a.mode&&v.scope===a.scope&&v.projectionSha256===a.projectionSha256&&JSON.stringify(v.view)===JSON.stringify(a.view)&&JSON.stringify(v.chart)===JSON.stringify(a.chart)&&JSON.stringify(v.sourceHashes)===JSON.stringify(a.sourceHashes)&&JSON.stringify(v.table)===JSON.stringify(a.table)))throw new Error('This source view is already attached.');return validateReport({...report,attachments:[...report.attachments,a]});}
export function moveReportAttachment(report,attachmentId,direction){
 const valid=validateReport(report),from=valid.attachments.findIndex(a=>a.id===attachmentId);
 if(from<0||![-1,1].includes(direction))throw new Error('Unknown source section or move direction.');
 const to=from+direction;if(to<0||to>=valid.attachments.length)return valid;
 const attachments=[...valid.attachments];[attachments[from],attachments[to]]=[attachments[to],attachments[from]];return validateReport({...valid,attachments});
}
export function startResearchReport(attachment){const draft=saveResearchReport(newResearchReport(attachment),undefined,null);return `/labs/reports?id=${encodeURIComponent(draft.id)}`;}

// A single recovery slot per browser tab. It never overwrites the saved
// report library or another pending working copy without an explicit choice.
function workingStorage(storage){const s=storage??globalThis.sessionStorage;if(!s)throw new Error('Tab-local recovery storage is unavailable. Save or download the draft before leaving.');return s;}
export function readWorkingResearchReport(storage){
 const raw=workingStorage(storage).getItem(WORKING_KEY);if(!raw)return null;
 try{if(new TextEncoder().encode(raw).byteLength>REPORT_IMPORT_BYTES)throw new Error();const v=JSON.parse(raw);if(v.format!==WORKING_KEY||!date(v.capturedAt)||!(v.baseUpdatedAt===null||date(v.baseUpdatedAt)))throw new Error();return {capturedAt:v.capturedAt,baseUpdatedAt:v.baseUpdatedAt,report:validateReport(v.report)};}catch{throw new Error('The tab-local working copy is unreadable and has not been changed.');}
}
export function rememberWorkingResearchReport(report,baseline=null,storage,replaceId=null){
 const valid=validateReport(report),s=workingStorage(storage),prior=readWorkingResearchReport(s);
 if(baseline&&(!date(baseline.updatedAt)||baseline.id!==valid.id))throw new Error('The working copy does not match the saved draft.');
 if(prior&&prior.report.id!==valid.id&&prior.report.id!==replaceId)throw new Error('Another unsaved working copy is waiting in this tab. Recover or discard it before replacing it.');
 const value={format:WORKING_KEY,capturedAt:now(),baseUpdatedAt:baseline?.updatedAt??null,report:valid},raw=JSON.stringify(value);
 if(new TextEncoder().encode(raw).byteLength>REPORT_IMPORT_BYTES)throw new Error('This working copy is too large for tab recovery. Download a backup before leaving.');
 s.setItem(WORKING_KEY,raw);return value;
}
export function clearWorkingResearchReport(reportId,storage){
 const s=workingStorage(storage),prior=readWorkingResearchReport(s);if(prior&&prior.report.id===reportId)s.removeItem(WORKING_KEY);
}
export function recoverWorkingResearchReport(recovery,reports){
 const report=validateReport(recovery.report),saved=reports.find(r=>r.id===report.id);
 if(recovery.baseUpdatedAt===null&&!saved)return {draft:report,baseline:null,copied:false};
 if(saved&&saved.updatedAt===recovery.baseUpdatedAt)return {draft:report,baseline:saved,copied:false};
 const stamp=now();return {draft:validateReport({...report,id:id(),createdAt:stamp,updatedAt:stamp}),baseline:null,copied:true};
}
const PENDING_KEY='kfm-research-report-attachment-v1';
export function queueReportAttachment(attachment,storage=globalThis.sessionStorage){const valid=validateAttachment(attachment),raw=JSON.stringify(valid);if(new TextEncoder().encode(raw).byteLength>250_000)throw new Error('Source section is too large to attach. Download this view instead.');storage.setItem(PENDING_KEY,raw);return '/labs/reports?attach=1';}
export function readQueuedReportAttachment(storage=globalThis.sessionStorage){const raw=storage.getItem(PENDING_KEY);if(!raw)return null;if(new TextEncoder().encode(raw).byteLength>250_000)throw new Error('The pending source attachment is too large.');return validateAttachment(JSON.parse(raw));}
export function clearQueuedReportAttachment(storage=globalThis.sessionStorage){storage.removeItem(PENDING_KEY);}
export function reportFileName(title,ext){return (title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,72)||'kfm-research-draft')+'.'+ext;}
export function downloadReportText(filename,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=filename;try{document.body.append(a);a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}}
const paragraphs=v=>`<p class="prose">${escape(v||'Not written yet.')}</p>`;
const reportDate=v=>new Date(v).toISOString().slice(0,10);
const importedNote=r=>r.importReceipt?`Imported local draft · file receipts retained, not independently reverified. Original file draft created ${r.importReceipt.originalCreatedAt}, updated ${r.importReceipt.originalUpdatedAt}; imported ${r.importReceipt.importedAt}.`:null;
function htmlSourceSection(a,index){
 const ordinal=String(index+1).padStart(2,'0');
 const labLabel=a.mode==='source-read'?'Open study for a new read':'Open research lab';
 return `<section id="source-${index+1}" class="source-section"><div class="section-kicker">SOURCE ${ordinal} · ${escape(a.mode.replaceAll('-',' '))}</div><h2>${escape(a.title)}</h2><p class="provider"><a href="${escape(a.sourceUrl)}">${escape(a.provider)}</a> · ${escape(a.coverage)}</p><p class="receipt-time">Retrieved: ${escape(a.retrievedAt||'Not supplied')} · <a href="https://kansasfrontiermatrix.com${escape(a.labUrl)}">${labLabel}</a></p>${paragraphs(a.scope)}${a.view?`<p>${escape(a.view.description)}</p>${rowsTable(['Setting','Value'],[['Time',a.view.time],...Object.entries(a.view.settings)],'Captured view settings')}`:''}${chartHTML(a.chart)}${a.receipts?.length?'<h3>Retained query receipts</h3>'+a.receipts.map(r=>`<p><a href="${escape(r.url)}">Recorded query</a> · ${escape(r.capturedAt)} · ${escape(r.cacheState)} · ${r.selected} of ${r.sourceRowCount} positions · safe projection <code>${r.safeProjectionSha256}</code></p>`).join(''):''}${a.table?rowsTable(a.table.columns,a.table.rows,'Retained source rows'):''}${a.sourceBindings?.length?'<h3>Applied source bindings</h3>'+a.sourceBindings.map(b=>`<p><a href="${escape(b.url)}">${escape(b.label)}</a> · retrieved ${escape(b.retrievedAt||'Not supplied')} · SHA-256 <code>${b.sha256}</code></p>`).join(''):''}<p class="note">${escape(a.note)}</p><p>Source fingerprints: ${a.sourceHashes.length?a.sourceHashes.map(v=>`<code>${v}</code>`).join('<br>'):'Not supplied'}</p>${a.projectionSha256?`<p>${a.mode==='overview'?'Retained figure fingerprint':'Projected read fingerprint'}: <code>${a.projectionSha256}</code></p>`:''}</section>`;
}
export function researchReportHTML(input){
 const r=validateReport(input),imported=importedNote(r);
 const contents=[...REPORT_FIELDS.map(([key,label])=>`<li><a href="#narrative-${key}">${escape(label)}</a></li>`),...r.attachments.map((a,i)=>`<li><a href="#source-${i+1}">Source ${String(i+1).padStart(2,'0')} · ${escape(a.title)}</a></li>`)].join('');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(r.title)}</title><style>
 body{margin:0;background:#e8eff1;color:#183645;font:16px/1.6 system-ui,sans-serif}main{max-width:1000px;margin:24px auto;background:#fff}header{background:#113645;color:#fff;padding:36px 40px;border-top:7px solid #68b8b1}header small{color:#bce5df;letter-spacing:.14em;font-weight:750}h1{font-size:clamp(28px,4vw,44px);line-height:1.12;margin:14px 0;overflow-wrap:anywhere}h2{font-size:24px;color:#12374a;margin:.2em 0 .55em;line-height:1.25;overflow-wrap:anywhere}h3{font-size:17px;line-height:1.4;margin:.65em 0;overflow-wrap:anywhere}h3 small{font-size:12px;color:#49636d;font-weight:500}section,.contents{padding:24px 40px;border-bottom:1px solid #dae2e6}p{margin:.45em 0;overflow-wrap:anywhere}.prose{white-space:pre-wrap;overflow-wrap:anywhere}.summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:24px}.summary>div{border:1px solid #60838a;background:#1c4552;padding:12px;border-radius:5px;min-width:0}.summary strong{display:block;font-size:18px;color:#fff;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.summary span{font-size:12px;color:#c4dfdb}.import-note{margin-top:16px;padding:12px 14px;background:#ffedce;color:#65471f;border-left:4px solid #bd904e;font-size:13px}.contents{background:#f2f6f5}.contents ol{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 24px;margin:12px 0;padding-left:20px;font-size:14px}.contents li{overflow-wrap:anywhere}.section-kicker{font-size:11px;letter-spacing:.12em;color:#42716d;font-weight:750;text-transform:uppercase}.provider{font-weight:650;color:#315767}.receipt-time{font-size:13px;color:#526d76}.note{border-left:4px solid #bb8a45;background:#fbf7ed;padding:10px 12px;color:#674f2d}.figure-note{font-size:13px;color:#43606d;margin:9px 0;line-height:1.6}a{color:#116f83;overflow-wrap:anywhere;text-underline-offset:3px}code{font-size:11px;overflow-wrap:anywhere}.table{overflow:auto;margin:12px 0 14px}table{border-collapse:collapse;width:100%;font-size:13px}caption{text-align:left;font-size:13px;font-weight:700;color:#375966;padding:7px 0}th,td{padding:8px;text-align:left;border-bottom:1px solid #dbe5e9;vertical-align:top;overflow-wrap:anywhere}th{background:#eff6f7}figure{margin:18px 0}.report-chart{display:block;width:100%;height:auto;background:#f1f6f6;border:1px solid #d4e1e4;border-radius:5px}footer{padding:22px 40px;color:#55727a;font-size:13px}@media(max-width:600px){header,section,.contents,footer{padding:20px}main{margin:0}.summary{grid-template-columns:1fr;gap:7px}.summary>div{display:flex;justify-content:space-between;align-items:center;gap:10px}.contents ol{grid-template-columns:1fr}.table{max-width:100%}}@media print{body{background:white}main{margin:0;max-width:none}header,.summary>div,.report-chart{-webkit-print-color-adjust:exact;print-color-adjust:exact}section,.contents{break-inside:auto}h2,h3,caption{break-after:avoid}svg{break-inside:avoid}table{table-layout:fixed}thead{display:table-header-group}tr{break-inside:avoid}.table{overflow:visible}}
 </style></head><body><main><header><small>KANSAS FRONTIER MATRIX · PERSONAL DRAFT</small><h1>${escape(r.title||'Untitled research draft')}</h1><p>Not published · Not scientific or policy approval</p><div class="summary"><div><strong>${r.attachments.length}</strong><span>Attached source sections</span></div><div><strong>${escape(reportDate(r.createdAt))}</strong><span>Draft created · UTC</span></div><div><strong>${escape(reportDate(r.updatedAt))}</strong><span>Draft timestamp · UTC</span></div></div>${imported?`<p class="import-note">${escape(imported)}</p>`:''}</header><nav class="contents" aria-label="Report contents"><h2>Report contents</h2><ol>${contents}</ol></nav>${REPORT_FIELDS.map(([key,label])=>`<section id="narrative-${key}"><div class="section-kicker">RESEARCH NARRATIVE</div><h2>${escape(label)}</h2>${paragraphs(r[key])}</section>`).join('')}<section><h2>Source-linked research</h2><p>${r.attachments.length} attached source sections in the selected order. Scope and retrieval time do not establish approval or current observations. Independent figures retain their own units and exact values.</p></section>${r.attachments.map(htmlSourceSection).join('')}<footer>Created locally with KFM Research Reports. User interpretation and provider context remain separate. No data, notes or report were published.</footer></main></body></html>`;
}
export function researchReportMarkdown(input){
 const r=validateReport(input),safe=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),imported=importedNote(r);
 return [`# ${r.title||'Untitled research draft'}`,'','DRAFT · Not published or reviewed.',...(imported?[imported]:[]),...REPORT_FIELDS.flatMap(([key,label])=>['',`## ${label}`,r[key]||'Not written yet.']),...r.attachments.flatMap((a,i)=>['',`## Source ${i+1} — ${a.title}`,`${a.provider} — ${a.sourceUrl}`,`Scope: ${a.scope}`,`Coverage: ${a.coverage}`,`Retrieved: ${a.retrievedAt||'Not supplied'}`,`Limits: ${a.note}`,`Source fingerprints: ${a.sourceHashes.join(', ')||'Not supplied'}`,`Projected read fingerprint: ${a.projectionSha256||'Not applicable'}`,`Lab: https://kansasfrontiermatrix.com${a.labUrl}`,...(a.chart?a.chart.values.map(p=>`- ${p.label}: ${p.value??'Not supplied'}${a.chart.kind==='range'?'–'+p.high:''} ${a.chart.unit}`):[]),...(a.chart?.method?[a.chart.method]:[]),...(a.sourceBindings||[]).map(b=>`Applied source: ${b.label} — ${b.url} · retrieved ${b.retrievedAt||'Not supplied'} · SHA-256 ${b.sha256}`),...(a.receipts||[]).map(r=>`Query: ${r.url} · captured ${r.capturedAt} · ${r.selected}/${r.sourceRowCount} positions · projection ${r.safeProjectionSha256}`),...(a.table?['','Retained table (JSON rows):',JSON.stringify(a.table)]:[]),...(a.view?[a.view.description,JSON.stringify(a.view.settings)]:[])])].map(safe).join('\n');
}
export function researchReportJSON(input){return JSON.stringify({format:REPORT_KEY,status:'personal-draft-not-published',report:validateReport(input)},null,2);}

