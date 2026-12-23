'use client';
import {usePathname} from 'next/navigation';
import {useState} from 'react';
import Link from 'next/link';
import {STORIES} from '../living-welcome/stories/registry.mjs';
import {previewAttachment,readPreview,startResearchReport} from './research-reports.mjs';
import './record-research.css';

// Every dedicated research card has one consistent return/report entry point.
// The overview remains separate from a selected investigation captured inside a guide.
export default function LabReportStrip(){
 const pathname=usePathname(),story=STORIES.find(entry=>entry.href===pathname),[error,setError]=useState('');
 if(!story)return null;
 const preview=readPreview(story.id);
 const start=()=>{try{window.location.assign(startResearchReport(previewAttachment(story.id)));}catch(err){setError(err.message||'Could not create a local report.');}};
 return <nav className="kfm-lab-report-strip" aria-label="Research lab navigation"><Link href="/labs" prefetch={false}>← Research atlas</Link><span>{story.title}{preview?.contextOnly?" · separate USGS ground context":""}</span><div><a href="#applied-research-report">Report current view ↓</a>{preview&&<button type="button" onClick={start}>{preview.contextOnly?'Create regional context report':'Create lab overview report'}</button>}<Link href="/labs/reports" prefetch={false}>Report studio</Link></div>{error&&<p role="status">{error}</p>}</nav>;
}
