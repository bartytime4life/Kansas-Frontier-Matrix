'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {STORIES} from '../../living-welcome/stories/registry.mjs';
import {formatRecordValue,ReportFigure} from '../record-figures.jsx';
import {SPECIES_KINGDOMS} from '../source-studies.mjs';
import {getStudyOverview} from '../source-overviews.mjs';
import {
 REPORT_FIELDS,REPORT_LIMIT,REPORT_IMPORT_BYTES,addReportAttachment,clearQueuedReportAttachment,
 downloadReportText,listResearchReports,newResearchReport,newBiodiversityReport,previewAttachment,sourceOverviewAttachment,readPreview,
 readQueuedReportAttachment,removeResearchReport,reportFileName,researchReportHTML,researchReportJSON,
 researchReportMarkdown,saveResearchReport,readResearchReportBackup,restoreResearchReportBackup,
 moveReportAttachment,readWorkingResearchReport,rememberWorkingResearchReport,
 clearWorkingResearchReport,recoverWorkingResearchReport,
} from '../research-reports.mjs';
import '../record-research.css';
import { labsAddress } from '../../science/labs-address.mjs';
import {libraryAddress} from '../../data-library/library-address.mjs';

const available=STORIES.filter(story=>readPreview(story.id)).flatMap(story=>story.id==='species'
 ?Object.entries(SPECIES_KINGDOMS).filter(([selection])=>getStudyOverview('species',selection)).map(([selection,group])=>({id:'species:'+selection,story:story.id,selection,title:story.title+' · '+group.label}))
 :[{id:story.id,story:story.id,title:story.title}]);
const dateLabel=v=>String(v||'').slice(0,10);

function SourceSection({attachment,position,total,onRemove,onMove,guardNavigation}){
 const a=attachment;
 return <article className="kfm-report-attachment" data-source-section={position+1}>
  <div className="kfm-report-section-meta"><span>SECTION {String(position+1).padStart(2,'0')} / {String(total).padStart(2,'0')}</span><small>{a.mode==='source-read'?'Captured source read':a.mode==='view-receipt'?'Captured view & scoped figure':a.receipts?'Retained source context':'Bundled source overview'}</small></div>
  <h3>{a.title}</h3><p><a href={a.sourceUrl} target="_blank" rel="noreferrer">{a.provider}</a> · {a.coverage}</p><p>{a.scope}</p>
  {a.view&&<details><summary>Captured view settings</summary><p>{a.view.description}</p><dl>{Object.entries(a.view.settings).map(([key,v])=><div key={key}><dt>{key}</dt><dd>{formatRecordValue(v)}</dd></div>)}<div><dt>Time</dt><dd>{formatRecordValue(a.view.time)}</dd></div></dl></details>}
  {a.chart&&<ReportFigure chart={a.chart}/>}
  {a.table&&<details><summary>Retained source rows ({a.table.rows.length})</summary><div className="kfm-research-table" tabIndex={0}><table><thead><tr>{a.table.columns.map((c,i)=><th scope="col" key={i}>{c}</th>)}</tr></thead><tbody>{a.table.rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{formatRecordValue(v)}</td>)}</tr>)}</tbody></table></div></details>}
  <p className="kfm-research-boundary">{a.note}</p>
  <details><summary>Source receipt</summary><p>Retrieved {a.retrievedAt||'not supplied'}</p><div className="kfm-source-receipt">{a.sourceBindings?.map(b=><p key={b.label+b.sha256}><a href={b.url} target="_blank" rel="noreferrer">{b.label}</a> · {b.retrievedAt||'Retrieval time not supplied'} · <code>{b.sha256}</code></p>)}{!a.sourceBindings&&a.sourceHashes.map(hash=><p key={hash}>Source / snapshot SHA-256: <code>{hash}</code></p>)}{a.projectionSha256&&<p>{a.mode==='overview'?'Retained overview':'Projected read'} SHA-256: <code>{a.projectionSha256}</code></p>}{a.receipts?.map(r=><p key={r.url}><a href={r.url} target="_blank" rel="noreferrer">Original bounded query</a> · {r.capturedAt} · {r.selected}/{r.sourceRowCount} positions · safe projection <code>{r.safeProjectionSha256}</code></p>)}</div></details>
  <div className="kfm-research-actions"><Link href={libraryAddress(labsAddress(a.labUrl))} prefetch={false} onClick={guardNavigation}>{a.mode==='view-receipt'&&(a.labUrl.includes('&view=')||a.sourceBindings&&a.labUrl.includes('?'))?'Reopen applied view':a.mode==='source-read'?'Open study for a new read':'Open lab'}</Link><button type="button" onClick={onRemove}>Remove section</button></div>
  <div className="kfm-report-move" aria-label={`Order source section ${position+1}`}><button type="button" aria-label={`Move source section ${position+1} up`} disabled={position===0} onClick={()=>onMove(-1)}>Move up</button><button type="button" aria-label={`Move source section ${position+1} down`} disabled={position===total-1} onClick={()=>onMove(1)}>Move down</button></div>
 </article>;
}

export default function ReportStudio(){
 const [reports,setReports]=useState([]),[draft,setDraft]=useState(null),[baseline,setBaseline]=useState(null),[status,setStatus]=useState(''),[pending,setPending]=useState(null),[sourceId,setSourceId]=useState(''),[removeConfirm,setRemoveConfirm]=useState(false);
 const [backup,setBackup]=useState(null),[recovery,setRecovery]=useState(null),[workingStatus,setWorkingStatus]=useState('');
 const titleRef=useRef(null),fileRef=useRef(null),importSequence=useRef(0),workingSequence=useRef(0);

 useEffect(()=>{
  const timer=window.setTimeout(()=>{
   let stored=[];try{stored=listResearchReports();setReports(stored);}catch(error){setStatus(error.message);}
   try{setRecovery(readWorkingResearchReport());}catch(error){setStatus(error.message);}
   const p=new URLSearchParams(window.location.search),chosen=stored.find(r=>r.id===p.get('id'));
   if(p.get('attach')==='1'){try{setPending(readQueuedReportAttachment());}catch(error){setStatus(error.message);}}
   if(chosen){setDraft(chosen);setBaseline(chosen);}else{setDraft(newResearchReport());if(p.has('id'))setStatus('This report is not saved in this browser. Start a new draft here.');}
  },0);
  return()=>window.clearTimeout(timer);
 },[]);

 const dirty=Boolean(draft&&(baseline?JSON.stringify(draft)!==JSON.stringify(baseline):draft.title!=='New Kansas research report'||draft.attachments.length>0||draft.importReceipt||REPORT_FIELDS.some(([key])=>Boolean(draft[key]))));
 const retainWorking=useCallback(()=>{
  if(!dirty||!draft||recovery)return false;
  try{rememberWorkingResearchReport(draft,baseline);return true;}catch{return false;}
 },[dirty,draft,baseline,recovery]);
 useEffect(()=>{
  const sequence=++workingSequence.current;
  if(!dirty){if(draft&&!recovery){try{clearWorkingResearchReport(draft.id);}catch{/* Preserve unreadable recovery data. */}}return;}
  if(recovery)return;
  const timer=window.setTimeout(()=>{if(sequence===workingSequence.current)setWorkingStatus(retainWorking()?'Unsaved working copy retained in this tab.':'Working-copy recovery is unavailable. Save or download before leaving.');},180);
  return()=>window.clearTimeout(timer);
 },[dirty,draft,recovery,retainWorking]);
 useEffect(()=>{
  if(!dirty)return;
  const sequence=workingSequence.current;
  const flush=()=>{if(sequence===workingSequence.current)retainWorking();};
  const guard=e=>{flush();if(sequence===workingSequence.current){e.preventDefault();e.returnValue='';}};
  window.addEventListener('beforeunload',guard);window.addEventListener('popstate',flush);window.addEventListener('pagehide',flush);
  return()=>{window.removeEventListener('beforeunload',guard);window.removeEventListener('popstate',flush);window.removeEventListener('pagehide',flush);};
 },[dirty,retainWorking]);

 // The shared menu's links leave the editor too, so they ask the same question.
 const guardRef=useRef(null);
 useEffect(()=>{guardRef.current=guardNavigation;});
 useEffect(()=>{
  const ask=event=>{if(event.target.closest?.('[data-site-header] a[href]:not([data-site-menu]),[data-site-panel] a[href]')){guardRef.current?.(event);if(event.defaultPrevented)event.stopPropagation();}};
  document.addEventListener('click',ask,true);return()=>document.removeEventListener('click',ask,true);
 },[]);

 function guardNavigation(event){
  if(!dirty||event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||event.button!=null&&event.button!==0)return;
  const kept=retainWorking();
  if(!window.confirm(kept?'This draft has unsaved edits. Leave the editor with a recoverable working copy in this tab?':'This draft has unsaved edits and a recovery copy could not be kept. Leave without saving?')){event.preventDefault();return;}
 }
 const okayToSwitch=()=>!dirty||window.confirm('This report has unsaved changes. Switch and discard those edits?');
 function clearCurrentWorking(){workingSequence.current++;if(draft&&!recovery){try{clearWorkingResearchReport(draft.id);}catch{/* Do not erase an unreadable or unrelated recovery. */}}}
 function changeDraft(next,saved=null,focusTitle=true){setDraft(next);setBaseline(saved);setRemoveConfirm(false);setSourceId('');setWorkingStatus('');if(focusTitle)titleRef.current?.focus();}
 function open(report){if(draft?.id===report.id)return;if(!okayToSwitch())return;clearCurrentWorking();changeDraft(report,report);setStatus('');window.history.replaceState(window.history.state,'',`/labs/reports?id=${encodeURIComponent(report.id)}`);}
 function fresh(){if(draft&&!okayToSwitch())return;clearCurrentWorking();changeDraft(newResearchReport());setStatus('New draft. Save it to keep it in this browser.');window.history.replaceState(window.history.state,'','/labs/reports');}
 function biodiversity(){
  if(draft&&!okayToSwitch())return;
  try{const next=newBiodiversityReport();clearCurrentWorking();changeDraft(next);setStatus('New biodiversity draft with three independently sourced retained figures. Add your observations and save to keep it.');window.history.replaceState(window.history.state,'','/labs/reports');}
  catch(error){setStatus(error.message||'Could not create the biodiversity draft. Your current report is unchanged.');}
 }
 function save(){try{const updated=saveResearchReport(draft,undefined,baseline?baseline.updatedAt:null);clearCurrentWorking();changeDraft(updated,updated,false);setReports(listResearchReports());setStatus('Saved in this browser. Download a copy to keep it elsewhere.');window.history.replaceState(window.history.state,'',`/labs/reports?id=${encodeURIComponent(updated.id)}`);}catch(error){setStatus(error.message||'Could not save. Your edits are still here; download a copy.');}}
 function remove(){if(!baseline)return;try{removeResearchReport(baseline);clearCurrentWorking();setReports(listResearchReports());changeDraft(newResearchReport());setStatus('Removed the saved local copy.');window.history.replaceState(window.history.state,'','/labs/reports');}catch(error){setStatus(error.message);}}
 function attachPending(target){
  try{
   const same=target==='current'||target!=='new'&&target.id===draft?.id;
   const next=target==='new'?newResearchReport(pending):addReportAttachment(same?draft:target,pending);
   if(!same&&draft&&dirty&&!okayToSwitch())return;
   const expected=target==='new'?null:same?(baseline?.updatedAt??null):target.updatedAt;
   const saved=saveResearchReport(next,undefined,expected);clearCurrentWorking();setReports(listResearchReports());changeDraft(saved,saved);setPending(null);
   try{clearQueuedReportAttachment();}catch{/* Saved attachment remains in the report. */}
   window.history.replaceState(window.history.state,'',`/labs/reports?id=${encodeURIComponent(saved.id)}`);setStatus('Source added to the selected report. Edit the narrative and download when ready.');
  }catch(error){setStatus(error.message);}
 }
 function addOverview(){const source=available.find(item=>item.id===sourceId);if(!source)return;try{const attachment=source.selection?sourceOverviewAttachment(source.story,source.selection):previewAttachment(source.story);setDraft(addReportAttachment(draft,attachment));setSourceId('');setStatus('Verified overview added. The figure’s own scope stays visible.');}catch(error){setStatus(error.message);}}
 function reorder(attachmentId,direction){try{setDraft(moveReportAttachment(draft,attachmentId,direction));setStatus('Source section order updated. Save to keep this version.');}catch(error){setStatus(error.message);}}
 function exportDraft(format,report=draft){try{const body=format==='html'?researchReportHTML(report):format==='md'?researchReportMarkdown(report):researchReportJSON(report),type=format==='html'?'text/html;charset=utf-8':format==='md'?'text/markdown;charset=utf-8':'application/json';downloadReportText(reportFileName(report.title,format),body,type);setStatus(`${format.toUpperCase()} draft downloaded. This includes the current unsaved edits, if any.`);}catch(error){setStatus(error.message||'Could not prepare the download.');}}
 async function readBackup(event){
  const file=event.currentTarget.files?.[0],sequence=++importSequence.current;event.currentTarget.value='';if(!file)return;
  setBackup(null);
  try{if(file.size>REPORT_IMPORT_BYTES)throw new Error('Choose a KFM report JSON backup no larger than 2 MB.');const parsed=readResearchReportBackup(await file.text());if(sequence!==importSequence.current)return;setBackup(parsed);setStatus('Backup inspected locally. Open it as a new draft; no file was uploaded.');}
  catch(error){if(sequence===importSequence.current)setStatus(error.message||'Could not read this backup.');}
 }
 function openBackup(){
  if(!backup||!okayToSwitch())return;
  try{const next=restoreResearchReportBackup(backup);clearCurrentWorking();changeDraft(next);setBackup(null);window.history.replaceState(window.history.state,'','/labs/reports');setStatus('Imported as a separate unsaved draft. Save to keep it; the original was not overwritten.');}catch(error){setStatus(error.message);}
 }
 function recover(){
  if(!recovery||!okayToSwitch())return;
  try{const stored=listResearchReports(),next=recoverWorkingResearchReport(recovery,stored);rememberWorkingResearchReport(next.draft,next.baseline,undefined,recovery.report.id);setReports(stored);changeDraft(next.draft,next.baseline);setRecovery(null);window.history.replaceState(window.history.state,'',next.baseline?`/labs/reports?id=${encodeURIComponent(next.baseline.id)}`:'/labs/reports');setStatus(next.copied?'The saved original changed. Recovered your edits as a separate unsaved draft.':'Recovered your unsaved working copy. Save when ready.');}catch(error){setStatus(error.message||'Could not recover the working copy. Download its backup instead.');}
 }
 function discardRecovery(){if(!recovery||!window.confirm('Discard this unsaved tab-local recovery copy?'))return;try{clearWorkingResearchReport(recovery.report.id);setRecovery(null);setStatus('Discarded the unsaved working copy; saved reports were not changed.');}catch(error){setStatus(error.message);}}

 return <main className="kfm-research-page kfm-report-studio"><div className="kfm-research-frame">
  <section className="kfm-research-hero"><div><span className="kfm-research-kicker">Make the research yours</span><h1>Report studio</h1><p>Frame a question, build a narrative, and attach actual source figures and observations. Save separate drafts and download a free, print-ready report with citations and limitations.</p></div><aside className="kfm-research-scope"><span>Personal · local only</span><strong>Nothing is published</strong><small>Notebooks preserve analytical settings; reports make an editorial draft. No account, payment, or data upload is required. JSON backups can be restored here.</small></aside></section>
  {recovery&&<section className="kfm-research-panel kfm-report-recovery" aria-labelledby="report-recovery-title"><h2 id="report-recovery-title">Recover unsaved work</h2><p>{recovery.report.title||'Untitled draft'} · {recovery.report.attachments.length} source sections · working copy from {dateLabel(recovery.capturedAt)}. This copy is held in this tab, not the saved library.</p><div className="kfm-research-actions"><button type="button" className="kfm-primary" onClick={recover}>Recover working draft</button><button type="button" onClick={()=>exportDraft('json',recovery.report)}>Download working backup</button><button type="button" onClick={discardRecovery}>Discard recovery copy</button></div></section>}
  {backup&&<section className="kfm-research-panel kfm-report-recovery" aria-labelledby="report-import-title"><h2 id="report-import-title">JSON backup ready</h2><p><strong>{backup.title||'Untitled research draft'}</strong> · {backup.attachments.length} source sections · file draft updated {dateLabel(backup.updatedAt)}.</p><p>Open a separate local copy. The imported narrative and source receipts are file contents, not independently reverified observations.</p><div className="kfm-research-actions"><button type="button" className="kfm-primary" onClick={openBackup}>Open imported draft</button><button type="button" onClick={()=>{setBackup(null);setStatus('Backup import canceled.');}}>Cancel import</button></div></section>}
  {pending&&<section className="kfm-research-panel"><h2>Source section ready to attach</h2><p>{pending.title} · {pending.provider}. {pending.scope}</p><div className="kfm-research-actions"><button type="button" className="kfm-primary" onClick={()=>attachPending('new')}>New report with this source</button>{draft&&(baseline||dirty)&&<button type="button" onClick={()=>attachPending('current')}>Add to current draft</button>}{reports.filter(r=>r.id!==draft?.id).map(r=><button type="button" key={r.id} onClick={()=>attachPending(r)}>Add to {r.title||'Untitled draft'}</button>)}<button type="button" onClick={()=>{try{clearQueuedReportAttachment();setPending(null);}catch(error){setStatus(error.message);}}}>Dismiss attachment</button></div></section>}
  <p className="kfm-research-status" role="status">{status||(!draft?'Loading your reports…':dirty||!baseline?'Unsaved draft / Save to keep this version.':'Saved local draft')}</p>
  {draft&&<>
   <nav className="kfm-report-jump" aria-label="Report workspace sections"><a href="#report-library">Drafts & backup</a><a href="#report-editor">Write report</a><a href="#report-sources">Source sections · {draft.attachments.length}/8</a><span>{dirty||!baseline?'Unsaved draft':'Saved locally'}</span></nav>
   <div className="kfm-report-grid">
    <aside id="report-library" className="kfm-research-panel kfm-report-library"><h2>Your drafts</h2><button type="button" onClick={fresh}>＋ New draft</button><button type="button" className="kfm-biodiversity-report-start" onClick={biodiversity}>Birds, mammals &amp; insects report</button><button type="button" onClick={()=>fileRef.current?.click()}>Import JSON backup</button><input ref={fileRef} type="file" accept="application/json,.json" aria-label="Import research report JSON" onChange={readBackup} hidden/><p>{reports.length} of {REPORT_LIMIT} local drafts. Clearing browser data removes local copies; keep a JSON backup to restore here.</p>{reports.map(r=><button type="button" key={r.id} aria-pressed={r.id===draft.id} onClick={()=>open(r)}><strong>{r.title||'Untitled research draft'}</strong><small>{dateLabel(r.updatedAt)} · {r.attachments.length} source sections</small></button>)}{baseline&&<><button type="button" onClick={()=>setRemoveConfirm(v=>!v)}>Remove saved copy</button>{removeConfirm&&<div className="kfm-research-boundary"><p>Remove this saved draft and discard any current unsaved edits? Download a copy first if needed.</p><button type="button" onClick={remove}>Confirm remove</button><button type="button" onClick={()=>setRemoveConfirm(false)}>Cancel</button></div>}</>}</aside>
    <section id="report-editor" className="kfm-research-panel" aria-label="Report editor"><div className="kfm-research-kicker">Draft · not published</div><h2>Write your investigation</h2>{draft.importReceipt&&<p className="kfm-research-boundary">Imported local draft · file receipts retained, not independently reverified. Original file updated {dateLabel(draft.importReceipt.originalUpdatedAt)}.</p>}<div className="kfm-report-fields"><label>Title<input ref={titleRef} maxLength={140} value={draft.title} onChange={e=>{setDraft({...draft,title:e.target.value});setStatus('Unsaved changes.');}}/></label>{REPORT_FIELDS.map(([key,label])=><label key={key}>{label}<textarea rows={key==='question'?3:5} maxLength={6000} placeholder={key==='question'?'What do you want to understand?':key==='observations'?'Describe what the attached source actually shows.':key==='interpretation'?'Write your own interpretation; distinguish it from observation.':'What data, time, methods or validation are missing?'} value={draft[key]} onChange={e=>{setDraft({...draft,[key]:e.target.value});setStatus('Unsaved changes.');}}/></label>)}</div><div className="kfm-research-actions"><button type="button" className="kfm-primary" onClick={save} disabled={!draft.title.trim()}>Save report</button><button type="button" onClick={()=>exportDraft('html')}>Download visual report · HTML</button><button type="button" onClick={()=>exportDraft('md')}>Markdown</button><button type="button" onClick={()=>exportDraft('json')}>JSON + source receipts</button></div>{dirty&&<p className="kfm-report-working-status">{recovery?'Resolve the previous working copy to keep another tab-local recovery. Save or download these edits before leaving.':workingStatus||'Preparing tab-local recovery…'}</p>}<p>HTML is self-contained and print-ready. Downloads include your current text. Reports are not a KFM evidence release, scientific review, or publication.</p></section>
    <aside id="report-sources" className="kfm-research-panel kfm-report-evidence" aria-label="Source sections"><h2>Source sections <small>{draft.attachments.length}/8</small></h2><p>Choose a verified overview or capture a source view from a lab. Reorder sections to fit your investigation; independent measurements retain their own units, dates and limits.</p><label className="kfm-research-controls" style={{display:'grid'}}>Add a source overview<select aria-label="Choose a source overview" value={sourceId} onChange={e=>setSourceId(e.target.value)}><option value="">Choose retained data</option>{available.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label><div className="kfm-research-actions"><button type="button" disabled={!sourceId||draft.attachments.length>=8} onClick={addOverview}>Add overview</button><Link href="/science?show=charts" prefetch={false} onClick={guardNavigation}>Capture another lab</Link></div>{draft.attachments.map((a,i)=><SourceSection key={a.id} attachment={a} position={i} total={draft.attachments.length} guardNavigation={guardNavigation} onMove={direction=>reorder(a.id,direction)} onRemove={()=>{setDraft(current=>({...current,attachments:current.attachments.filter(x=>x.id!==a.id)}));setStatus('Section removed from this draft. Save to retain the edit.');}}/>)}{!draft.attachments.length&&<p className="kfm-research-boundary">No source section is attached. You can write a draft, but do not make unsupported factual claims.</p>}</aside>
   </div>
  </>}
 </div></main>;
}
