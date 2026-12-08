import {recordMode, recordRoute, recordStatus, recordLensLabel} from './record-catalog.mjs';
import {getRecordPreview,RecordThumbnail,FigureMarks} from './record-figures.jsx';
import './record-research.css';

export function RecordCard({family,onOpen}) {
 const story=family.story,mode=recordMode(story),preview=getRecordPreview(story.id),status=recordStatus(story,preview);
 const activate=(event,entry)=>{if(onOpen&&recordMode(entry)==='snapshot'&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey&&!event.defaultPrevented){event.preventDefault();onOpen(entry.id,event.currentTarget);}};
 return <article className="kfm-record-card" data-story={story.id} data-mode={mode} style={{'--record-accent':story.palette[1]==='#244c3b'||story.palette[1]==='#a66012'?'#b8d6a6':story.palette[1]}}>
  <a className="kfm-record-open" href={recordRoute(story)} onClick={event=>activate(event,story)} aria-label={`Open ${family.title}. ${status.label}.`}>
   <div className="kfm-record-thumb"><RecordThumbnail preview={preview} wide={Boolean(onOpen)}/></div>
   <div className="kfm-record-copy"><div className="kfm-record-meta"><span className="kfm-record-status" data-tone={status.tone}>{status.label}</span>{status.detail&&<span>{status.detail}</span>}</div><h4>{family.title}</h4><p>{family.summary}</p><div className="kfm-record-bottom"><small>{preview?.provider||story.sources[0]}</small><span className="kfm-record-visit">{family.members.length>1?recordLensLabel(story):mode==='archive'?'Browse records':mode==='provider'?'Explore records':'Open lab'}</span></div></div>
  </a>
  {(family.members.length>1||family.tools?.length>0)&&<nav className="kfm-record-lenses" aria-label={`${family.title} research lenses`}>{family.members.slice(1).map(entry=>{const p=getRecordPreview(entry.id);return <a key={entry.id} data-story-lens={entry.id} href={recordRoute(entry)} onClick={event=>activate(event,entry)}>{p?.values.length>0&&<span className="kfm-lens-mark" aria-hidden="true"><FigureMarks chart={p} compact/></span>}<span className="kfm-lens-copy">{recordLensLabel(entry)}<small>{p?.label||"Open research lens"} · {recordStatus(entry,p).label}</small></span><span className="kfm-lens-arrow" aria-hidden="true">↗</span></a>;})}{family.tools?.map(tool=><a key={tool.id} data-research-tool={tool.id} href={tool.href} className={tool.preview?"kfm-tool-with-preview":undefined} title={tool.scope}><span className="kfm-lens-copy">{tool.label}<small>{tool.detail}</small>{tool.preview&&<small>{tool.preview.unit} · source-derived figure</small>}</span>{tool.preview&&<span className="kfm-tool-figure" aria-hidden="true"><FigureMarks chart={tool.preview} compact/></span>}<span className="kfm-lens-arrow" aria-hidden="true">↗</span></a>)}</nav>}
 </article>;
}
