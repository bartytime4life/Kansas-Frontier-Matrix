"use client";
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { anyText, oneOf, useKept } from '../kept-in-address';
import { STORIES, storyById } from '../living-welcome/stories/registry.mjs';
import { storyFromSearch, storyLocation } from '../labs/atlas-model.mjs';
import { RECORD_COUNTS, RECORD_FAMILIES, RECORD_GROUPS, matchesRecordFamily, recordMode, recordRoute } from '../labs/record-catalog.mjs';
import { RecordCard } from '../labs/record-cards.jsx';
import '../living-welcome/stories/stories.css';
import '../labs/record-research.css';
const StoryLab=lazy(()=>import('../living-welcome/stories/StoryLab.jsx').then(module=>({default:module.StoryLab})));
const FROM = [['all', 'Anywhere'], ['snapshot', 'Kept on this site'], ['guided', 'Labs of their own'], ['archive', 'The archive'], ['provider', 'Asked of the source']];

/** Charts and studies: one part of the Labs page. Each card opens a window over the page, and the address keeps which one. */
export default function LabCharts(){
 const [labId,setLabId]=useState(null),[reduced,setReduced]=useState(true);
 const [query,setQuery]=useKept('find','',anyText(80)),[group,setGroup]=useKept('field','All',oneOf(RECORD_GROUPS)),[availability,setAvailability]=useKept('records','all',oneOf(['snapshot','guided','archive','provider'])),[notice,setNotice]=useState('');
 const trigger=useRef(null),catalogue=useRef(null),previousLabId=useRef(null);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)'),update=()=>setReduced(media.matches);
  const readURL=()=>{const params=new URLSearchParams(window.location.search),id=storyFromSearch(window.location.search,STORIES);if(id&&recordMode(storyById(id))!=='snapshot'){window.location.replace(recordRoute(id));return;}setLabId(id);setNotice(params.has('story')&&!id?'That chart is not here any more. Choose one below.':'');};
  update();readURL();media.addEventListener('change',update);window.addEventListener('popstate',readURL);return()=>{media.removeEventListener('change',update);window.removeEventListener('popstate',readURL);};
 },[]);
 const open=useCallback((id,node)=>{const entry=storyById(id);if(!entry)return;if(recordMode(entry)!=='snapshot'){window.location.assign(recordRoute(entry));return;}if(node)trigger.current=node;window.history.pushState({...window.history.state,kfmAtlasStory:id,kfmAtlasOwned:true},'',storyLocation(window.location.href,id));setLabId(id);},[]);
 const move=useCallback(id=>{const entry=storyById(id);if(!entry)return;if(recordMode(entry)!=='snapshot'){window.location.assign(recordRoute(entry));return;}window.history.replaceState({...window.history.state,kfmAtlasStory:id},'',storyLocation(window.location.href,id));setLabId(id);},[]);
 const close=useCallback(()=>{if(window.history.state?.kfmAtlasOwned===true){window.history.back();return;}window.history.replaceState({...window.history.state,kfmAtlasStory:null,kfmAtlasOwned:false},'',storyLocation(window.location.href,null));setLabId(null);},[]);
 useLayoutEffect(()=>{const wasOpen=previousLabId.current!==null;previousLabId.current=labId;if(!wasOpen||labId!==null)return;const original=trigger.current;const visible=original?.isConnected&&original.getClientRects().length>0&&!original.closest('[hidden], [inert]');(visible?original:catalogue.current)?.focus({preventScroll:true});},[labId]);
 const story=labId?storyById(labId):null;
 const shown=RECORD_FAMILIES.filter(f=>matchesRecordFamily(f,{query,group,availability}));
 return <div className="kfm-record-index kfm-atlas-record">
   <section id="research-labs" aria-labelledby="research-title" tabIndex={-1} ref={catalogue}><h2 id="research-title">Charts and studies</h2><p>{RECORD_COUNTS.instruments} charts and studies in {RECORD_COUNTS.families} groups, from ancient Kansas to this year.</p><div className="kfm-research-controls"><label>Search by topic or source<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Water, fossils, railroads, NOAA…"/></label><label>Field<select value={group} onChange={e=>setGroup(e.target.value)}><option value="All">All fields</option>{RECORD_GROUPS.map(g=><option key={g}>{g}</option>)}</select></label><label>Where the records are<select value={availability} onChange={e=>setAvailability(e.target.value)}>{FROM.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>{(query||group!=='All'||availability!=='all')&&<button type="button" onClick={()=>{setQuery('');setGroup('All');setAvailability('all');}}>Clear</button>}</div><p className="kfm-research-status" role="status">{notice||(shown.length===RECORD_COUNTS.families?'':`${shown.length} of ${RECORD_COUNTS.families} groups`)}</p></section>
   {RECORD_GROUPS.map(g=>{const cards=shown.filter(f=>f.group===g);return cards.length>0&&<section className="story-group" key={g} aria-label={g}><h3 className="story-group-title">{g}</h3><div className="kfm-record-grid">{cards.map(f=><RecordCard key={f.id} family={f} onOpen={open}/>)}</div></section>;})}{!shown.length&&<div className="kfm-record-empty"><strong>Nothing matches.</strong><p>Try another source, field or broader topic.</p></div>}
  {story&&<Suspense fallback={<div className="kfm-story-loading" role="status">Loading this chart… <button type="button" onClick={close}>Cancel</button></div>}><StoryLab story={story} paused={false} reduced={reduced} onMove={move} onClose={close}/></Suspense>}
 </div>;
}
