'use client';
import {useState} from 'react';
import {queueReportAttachment,startResearchReport} from './research-reports.mjs';
import {historicPhotoGuideReport} from './guided-report-model.mjs';
import './record-research.css';

// Render beside each guide's existing source-export controls; do not replace
// or change its exact data CSV/receipt downloads.
export default function GuidedReportActions({ready=true,capture,id='applied-research-report',label='Capture this investigation',description='Create a draft using the current applied selection, figure or source context. Full raw data remains in the lab downloads.'}){
 const [feedback,setFeedback]=useState('');
 function act(attach){
  if(!ready)return;
  try{const section=capture();window.location.assign(attach?queueReportAttachment(section):startResearchReport(section));}
  catch(error){setFeedback(error instanceof Error?error.message:'Could not create a report in this browser.');}
 }
 return <section id={id} className="kfm-guided-report" aria-label="Capture the applied research view">
  <div className="kfm-guided-report-copy"><span>RESEARCH REPORT · YOUR SELECTION</span><strong>{label}</strong><p>{ready?description:'Read the selected verified source before capturing an investigation. The separate card overview is still available.'}</p></div>
  <div className="kfm-guided-report-buttons"><button type="button" disabled={!ready} onClick={()=>act(false)}>Create report from selection</button><button type="button" disabled={!ready} onClick={()=>act(true)}>Add selection to report</button></div>
  {feedback&&<p role="status" className="kfm-guided-report-feedback">{feedback}</p>}
 </section>;
}
export function HistoricPhotoReportActions({stop}){
 return <GuidedReportActions id={stop.id==='barracks'?'applied-research-report':'applied-report-'+stop.id} capture={()=>historicPhotoGuideReport(stop)} label="Report on this archival photograph" description="Capture this photograph’s source, survey date and exact retained file fingerprint. The report opens its historical document." />;
}
