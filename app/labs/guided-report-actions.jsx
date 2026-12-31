'use client';
import {useState} from 'react';
import {queueReportAttachment,startResearchReport} from './research-reports.mjs';
import {historicPhotoGuideReport} from './guided-report-model.mjs';
import './record-research.css';

// Render beside each guide's existing source-export controls; do not replace
// or change its exact data CSV/receipt downloads.
export default function GuidedReportActions({ready=true,capture,id='applied-research-report',label='Put this in a report',description='Starts a report with what you see here. The full table stays in the downloads.',small=false}){
 const [feedback,setFeedback]=useState('');
 function act(attach){
  if(!ready)return;
  try{const section=capture();window.location.assign(attach?queueReportAttachment(section):startResearchReport(section));}
  catch(error){setFeedback(error instanceof Error?error.message:'Could not create a report in this browser.');}
 }
 // In a lab's last row: the same two actions, without a card of their own.
 if(small)return <><div id={id} style={{display:'contents'}}><button type="button" disabled={!ready} onClick={()=>act(false)}>Make a report</button><button type="button" disabled={!ready} onClick={()=>act(true)}>Add to a report</button></div>{feedback&&<p role="status">{feedback}</p>}</>;
 return <section id={id} className="kfm-guided-report" aria-label={label}>
  <div className="kfm-guided-report-copy"><span>Make a report</span><strong>{label}</strong><p>{ready?description:'Load the records first, then you can make a report from them.'}</p></div>
  <div className="kfm-guided-report-buttons"><button type="button" disabled={!ready} onClick={()=>act(false)}>Start the report</button><button type="button" disabled={!ready} onClick={()=>act(true)}>Add selection to report</button></div>
  {feedback&&<p role="status" className="kfm-guided-report-feedback">{feedback}</p>}
 </section>;
}
export function HistoricPhotoReportActions({stop,small=false}){
 return <GuidedReportActions small={small} id={stop.id==='barracks'?'applied-research-report':'applied-report-'+stop.id} capture={()=>historicPhotoGuideReport(stop)} label="Report on this archival photograph" description="Adds this photograph, its survey date and its source." />;
}
