'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isolateModalBackground, modalFocusableElements } from '../../modal-background';
import { RECORD_COUNTS, RECORD_FAMILIES, RECORD_GROUPS, matchesRecordFamily } from '../../labs/record-catalog.mjs';
import { RecordCard } from '../../labs/record-cards.jsx';
import './stories.css';

/** The same catalogue and canonical destinations are used on welcome and atlas. */
function RecordIndex(){
 const [query,setQuery]=useState(''),[group,setGroup]=useState('All');
 const matches=RECORD_FAMILIES.filter(f=>matchesRecordFamily(f,{query,group}));
 return <div className="kfm-record-index kfm-welcome-record">
  <p className="story-section-lede">{RECORD_COUNTS.families} research collections · {RECORD_COUNTS.instruments} lab perspectives. Every perspective has a source-derived figure or archival photograph. Related tools are together; current source availability is checked when opened.</p>
  <nav className="kfm-record-index-links" aria-label="Research tools"><a href="/science?show=charts">Charts and studies</a><a href="/labs/reports">Create report</a><a href="/labs/source-records?study=research-literature">Literature</a></nav>
  <div className="kfm-record-filter"><label><span>Find a research card</span><input type="search" placeholder="Water, fossils, farms…" value={query} onChange={e=>setQuery(e.target.value)}/></label><label><span>Field</span><select value={group} onChange={e=>setGroup(e.target.value)}><option value="All">All fields</option>{RECORD_GROUPS.map(g=><option key={g}>{g}</option>)}</select></label></div>
  <p className="kfm-record-count" role="status">{matches.length} {matches.length===1?'collection':'collections'}{query||group!=='All'?` of ${RECORD_COUNTS.families}`:''}</p>
  {RECORD_GROUPS.map(g=>{const cards=matches.filter(f=>f.group===g);return cards.length>0&&<section className="story-group" key={g} aria-label={g}><h3 className="story-group-title">{g}</h3><div className="kfm-record-grid">{cards.map(f=><RecordCard key={f.id} family={f}/>)}</div></section>;})}
  {!matches.length&&<div className="kfm-record-empty"><strong>No matching research cards</strong><p>Search by title, provider, or topic.</p><button type="button" onClick={()=>{setQuery('');setGroup('All');}}>Clear filters</button></div>}
 </div>;
}
function StorySheet({onClose}){
 const dialog=useRef(null);
 useLayoutEffect(()=>{const restore=isolateModalBackground(dialog.current,document.body);dialog.current?.querySelector('h2')?.focus({preventScroll:true});return restore;},[]);
 useEffect(()=>{const keyboard=event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();onClose();return;}if(event.key!=='Tab')return;const nodes=dialog.current?modalFocusableElements(dialog.current):[];if(!nodes.length)return;if(event.shiftKey&&(document.activeElement===nodes[0]||document.activeElement===dialog.current?.querySelector('h2'))){event.preventDefault();nodes.at(-1).focus();}else if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0].focus();}};document.addEventListener('keydown',keyboard,true);return()=>document.removeEventListener('keydown',keyboard,true);},[onClose]);
 return createPortal(<div className="story-sheet" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="story-sheet-title"><header className="story-sheet-head"><div><span className="story-kicker">KANSAS FRONTIER MATRIX</span><h2 id="story-sheet-title" tabIndex={-1}>The Kansas record</h2></div><button type="button" className="story-icon-button" aria-label="Close The Kansas record" onClick={onClose}>×</button></header><RecordIndex/></div>,document.querySelector('.site-root')||document.body);
}
export default function StorySection({compact=false,onOpenChange}){
 const [sheet,setSheet]=useState(false),launcher=useRef(null),sheetOpen=sheet&&compact;
 useEffect(()=>{onOpenChange?.(sheetOpen);},[sheetOpen,onOpenChange]);
 useEffect(()=>()=>onOpenChange?.(false),[onOpenChange]);
 const closeSheet=useCallback(()=>{setSheet(false);requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));},[]);
 return <>{compact?<button type="button" ref={launcher} className="story-launcher" aria-label={`Open The Kansas record: ${RECORD_COUNTS.families} research collections`} onClick={()=>setSheet(true)}><i aria-hidden="true"/>The Kansas record</button>:<section className="story-section" aria-labelledby="story-section-title"><header className="story-section-head"><h2 id="story-section-title">The Kansas record</h2></header><RecordIndex/></section>}{sheetOpen&&<StorySheet onClose={closeSheet}/>}</>;
}
