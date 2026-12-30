'use client';
import {usePathname} from 'next/navigation';
import {useState} from 'react';
import {STORIES} from '../living-welcome/stories/registry.mjs';
import {previewAttachment,readPreview,startResearchReport} from './research-reports.mjs';
import styles from '../page-tools.module.css';

// A lab's own tools, in one row below its title. Every guided lab has the same report entry point.
// The overview remains separate from a selected investigation captured inside a guide.
export default function LabTools({children}){
 const pathname=usePathname(),story=STORIES.find(entry=>entry.href===pathname),[error,setError]=useState('');
 if(!story&&!children)return null;
 const preview=story&&readPreview(story.id);
 const start=()=>{try{window.location.assign(startResearchReport(previewAttachment(story.id)));}catch(err){setError(err.message||'Could not create a local report.');}};
 return <nav className={`${styles.tools} kfm-lab-tools`} aria-label="On this page">{story&&!preview&&<a href="#applied-research-report">Make a report from this view</a>}{preview&&<button type="button" onClick={start}>{preview.contextOnly?'Make a report about the region':'Make a report about this lab'}</button>}{children}{error&&<p role="status">{error}</p>}</nav>;
}
