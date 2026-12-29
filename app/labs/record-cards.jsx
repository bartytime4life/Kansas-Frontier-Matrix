'use client';
import {useState} from 'react';
import {recordMode, recordRoute, recordStatus, recordLensLabel} from './record-catalog.mjs';
import {labsAddress} from '../science/labs-address.mjs';
import {getRecordPreview,RecordThumbnail,FigureMarks} from './record-figures.jsx';
import {BIODIVERSITY_LENSES,SPECIES_KINGDOMS,sourceStudyHref} from './source-studies.mjs';
import {getStudyOverview,overviewChart} from './source-overviews.mjs';
import {startBiodiversityReport} from './research-reports.mjs';
import './record-research.css';

export function BiodiversityLenses(){
 const [error,setError]=useState('');
 function start(){try{const href=startBiodiversityReport();window.location.assign(href);}catch(error){setError(error.message||'Could not save a local report. Open Report Studio to start an unsaved draft.');}}
 return <div className="kfm-biodiversity-lenses">
  <nav aria-label="Biodiversity group investigations">{BIODIVERSITY_LENSES.map(selection=>{
   const group=SPECIES_KINGDOMS[selection],overview=getStudyOverview('species',selection),chart=overviewChart(overview);
   return <a key={selection} data-biodiversity-lens={selection} href={sourceStudyHref('species',selection)}>
    <span className="kfm-biodiversity-lens-copy"><strong>{group.label}</strong><span>{group.question||`How do indexed ${selection} records vary by year?`}</span><small>{chart?'2020–2025 occurrence-record counts · retained '+overview.capturedAt.slice(0,10):'Read the provider for source status'}</small></span>
    {chart&&<span className="kfm-biodiversity-lens-figure"><FigureMarks chart={chart} compact/><span>{chart.values[0]?.label}–{chart.values.at(-1)?.label}</span></span>}
   </a>;
  })}</nav>
  <div className="kfm-biodiversity-starter"><button type="button" onClick={start}>Birds, mammals &amp; insects report ↗</button><small>Three retained figures with separate scales and receipts.</small></div>
  {error&&<p role="status" className="kfm-research-status">{error}</p>}
 </div>;
}

function LensArrow(){return <svg className="kfm-lens-arrow" aria-hidden="true" focusable="false" width="12" height="12" viewBox="0 0 12 12"><path d="M3 9 9 3M3 3h6v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/></svg>;}

export function RecordCard({family,onOpen}) {
 const story=family.story,mode=recordMode(story),preview=getRecordPreview(story.id),status=recordStatus(story,preview);
 const activate=(event,entry)=>{if(onOpen&&recordMode(entry)==='snapshot'&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey&&!event.defaultPrevented){event.preventDefault();onOpen(entry.id,event.currentTarget);}};
 return <article className="kfm-record-card" data-story={story.id} data-mode={mode} style={{'--record-accent':story.palette[1]==='#244c3b'||story.palette[1]==='#a66012'?'#b8d6a6':story.palette[1]}}>
  <a className="kfm-record-open" href={labsAddress(recordRoute(story))} onClick={event=>activate(event,story)} aria-label={`Open ${family.title}. ${status.label}.`}>
   <div className="kfm-record-thumb"><RecordThumbnail preview={preview} wide={Boolean(onOpen)}/></div>
   <div className="kfm-record-copy"><div className="kfm-record-meta"><span className="kfm-record-status" data-tone={status.tone}>{status.label}</span>{status.detail&&<span>{status.detail}</span>}</div><h4>{family.title}</h4><p>{family.summary}</p><div className="kfm-record-bottom"><small>{preview?.provider||story.sources[0]}</small><span className="kfm-record-visit">{family.members.length>1?recordLensLabel(story):mode==='archive'?'Browse records':mode==='provider'?'Explore records':'Open lab'}</span></div></div>
  </a>
  {story.id==='species'&&<BiodiversityLenses/>}
  {(family.members.length>1||family.tools?.length>0)&&<nav className="kfm-record-lenses" aria-label={`${family.title} research lenses`}>
   {family.members.slice(1).map(entry=>{const p=getRecordPreview(entry.id);return <a key={entry.id} data-story-lens={entry.id} href={labsAddress(recordRoute(entry))} onClick={event=>activate(event,entry)}>{p?.values.length>0&&<span className="kfm-lens-mark" aria-hidden="true"><FigureMarks chart={p} compact/></span>}<span className="kfm-lens-copy">{recordLensLabel(entry)}<small>{p?.label||"Open research lens"} · {recordStatus(entry,p).label}</small></span><LensArrow/></a>;})}
   {family.tools?.map(tool=><a key={tool.id} data-research-tool={tool.id} href={tool.href} className={tool.preview?"kfm-tool-with-preview":undefined} title={tool.scope}><span className="kfm-lens-copy">{tool.label}<small>{tool.detail}</small>{tool.preview&&<small>{tool.previewLabel||tool.preview.label} · {tool.preview.unit}</small>}</span>{tool.preview&&<span className="kfm-tool-figure" aria-hidden="true"><FigureMarks chart={tool.preview} compact/></span>}<LensArrow/></a>)}
  </nav>}
 </article>;
}
