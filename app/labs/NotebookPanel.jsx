'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { deleteLocalInvestigation, exportLocalInvestigation, exportLocalInvestigations, getLocalInvestigation, listLocalInvestigations, sameInvestigationEntry, saveLocalInvestigation, sourceBindingsMatch, validateInvestigationNotes } from './notebook.mjs';
import { currentSourceBindings, investigationWorkspace, validateInvestigationState } from './investigation-state.mjs';
import { nativeInvestigationWorkspace } from './native-investigations.mjs';
import NotebookTransfer from './NotebookTransfer.jsx';
import NotesEditor from './NotesEditor.jsx';
import styles from './NotebookPanel.module.css';

function downloadJSON(text, filename = 'kfm-local-investigations.json') {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  try { const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export default function NotebookPanel({ workspace, state, sourceBindings, onRestore, privateData, title: suggestedTitle, available = true }) {
  const [entries, setEntries] = useState([]), [title, setTitle] = useState(''), [notes, setNotes] = useState(''), [status, setStatus] = useState(''), [pending, setPending] = useState(null);
  const queryRead = useRef(false), review = useRef(null), feedback = useRef(null);
  const bindingsFor = useCallback(entry => nativeInvestigationWorkspace(workspace) ? currentSourceBindings(workspace,entry.state) : sourceBindings,[workspace,sourceBindings]);
  const matches = useCallback(entry => { try { return sourceBindingsMatch(entry.sourceBindings,bindingsFor(entry)); } catch { return false; } },[bindingsFor]);
  useEffect(() => {
    if (pending) { review.current?.scrollIntoView({ block: 'center' }); review.current?.focus({ preventScroll: true }); }
  }, [pending]);
  useEffect(() => {
    let live = true;
    queueMicrotask(() => { if (live) { try { setEntries(listLocalInvestigations()); } catch (error) { setStatus(error.message); } } });
    const sync = event => { if (event.key === null || event.key === 'kfm-science-notebook-v1') { try { setEntries(listLocalInvestigations()); } catch (error) { setStatus(error.message); } } };
    window.addEventListener('storage', sync);
    return () => { live = false; window.removeEventListener('storage', sync); };
  }, []);
  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (!live || queryRead.current || !Object.keys(sourceBindings || {}).length) return;
      queryRead.current = true;
      const params = new URLSearchParams(window.location.search);
      if (!params.has('investigation')) return;
      try {
        if (params.getAll('investigation').length !== 1) throw new Error('This link contains more than one investigation. Open the saved entry from your research notebook.');
        const entry = getLocalInvestigation(params.get('investigation'));
        if (!entry) throw new Error('That investigation is not saved in this browser. Import its notebook JSON here to reopen it.');
        if (entry.workspace !== workspace) throw new Error('That investigation belongs to the other workspace. Open it from your research notebook.');
        const checked = { ...entry, state: validateInvestigationState(workspace, entry.state, { privateData: entry.privateData }) };
        if (!matches(checked)) { setPending(checked); return; }
        const savedNotes = validateInvestigationNotes(checked.notes ?? '');
        onRestore(checked); setNotes(savedNotes); setStatus(`Reopened “${entry.title}” with matching source fingerprints and its saved notes.`);
      } catch (error) {
        setStatus(error.message || 'This saved investigation could not be restored.');
        requestAnimationFrame(() => { if (live) { feedback.current?.scrollIntoView({ block: 'center' }); feedback.current?.focus({ preventScroll: true }); } });
      }
    });
    return () => { live = false; };
  }, [workspace, sourceBindings, onRestore, matches]);
  const refresh = () => setEntries(listLocalInvestigations());
  const save = () => {
    try {
      if (!available) throw new Error('Wait for the selected source files to finish verification before saving this investigation.');
      const checkedState = validateInvestigationState(workspace, state, { privateData });
      const checkedNotes = validateInvestigationNotes(notes);
      const entry = saveLocalInvestigation({ workspace, title: title.trim() || suggestedTitle || `${investigationWorkspace(workspace)?.label || 'Science'} investigation`, notes: checkedNotes, state: checkedState, sourceBindings, ...(privateData ? { privateData } : {}) });
      refresh(); setTitle(''); setStatus(`Saved “${entry.title}” in this browser${privateData ? ', including your private county data' : ''}.`);
    } catch (error) { setStatus(error.message || 'Browser storage is unavailable. Download an analysis receipt instead.'); }
  };
  const restore = (entry, allowChangedSources = false) => {
    try {
      const fresh = getLocalInvestigation(entry.id);
      if (!fresh || fresh.workspace !== workspace) throw new Error('That investigation is no longer available in this workspace. Your current view was kept.');
      if (!sameInvestigationEntry(fresh,entry)) { setPending(null); refresh(); setStatus('This saved investigation changed while you were reviewing it. Review the latest saved entry before reopening; your current view and notes were kept.'); return; }
      const checked = { ...fresh, state: validateInvestigationState(workspace, fresh.state, { privateData: fresh.privateData }) };
      const matched = matches(checked);
      if (!matched && !allowChangedSources) { setPending(checked); setStatus(''); return; }
      const savedNotes = validateInvestigationNotes(checked.notes ?? '');
      onRestore(checked); setNotes(savedNotes); setPending(null); setStatus(matched ? `Reopened “${entry.title}” with matching source fingerprints and its saved notes.` : `Reopened “${entry.title}” and its notes with current sources. The original saved entry is kept; results may differ.`);
    }
    catch (error) { setStatus(error.message || 'This saved investigation could not be restored.'); }
  };
  const remove = id => { try { deleteLocalInvestigation(id); refresh(); if (pending?.id === id) setPending(null); setStatus('Saved investigation removed from this browser.'); } catch (error) { setStatus(error.message); } };
  const exportNotebook = () => { try { downloadJSON(exportLocalInvestigations()); setStatus('Notebook downloaded. It includes personal notes and any private county data attached to saved investigations.'); } catch (error) { setStatus(error.message); } };
  const exportEntry = entry => {
    try {
      downloadJSON(exportLocalInvestigation(entry.id, { expectedEntry: entry }), 'kfm-investigation.json');
      setStatus(`Downloaded “${entry.title}” as one notebook entry with its saved notes, settings and source fingerprints${entry.privateData ? ', including its private county attachment' : ''}. Unsaved edits are excluded.`);
    } catch (error) {
      setStatus(error.message || 'This investigation could not be downloaded.');
      try { refresh(); } catch { /* Keep the previous view and original download error. */ }
    }
  };
  const shown = entries.filter(entry => entry.workspace === workspace);
  let pendingBindings = {};
  if (pending) { try { pendingBindings = bindingsFor(pending); } catch { /* Unavailable source stays a visible mismatch. */ } }
  return <section className={styles.notebook} aria-labelledby={`${workspace}-notebook-title`}>
    <div className={styles.heading}><div><span>YOUR RESEARCH NOTEBOOK</span><h2 id={`${workspace}-notebook-title`}>Keep a question open.</h2><p>Saved on this browser only. Reopen the settings and source fingerprints that shaped your investigation.</p></div><Link prefetch={false} href="/labs/notebook" className={styles.local}>ALL SAVED RESEARCH ↗</Link></div>
    <div className={styles.save}><label>Investigation name<input type="text" maxLength={120} value={title} onChange={event => setTitle(event.target.value)} placeholder={suggestedTitle || 'What are you investigating?'}/></label></div>
    <NotesEditor id={`${workspace}-research-notes`} value={notes} onChange={setNotes}/>
    {privateData && <p className={styles.private}>Your uploaded county values will be included in this browser’s saved copy. They are excluded from share links.</p>}
    <div className={styles.saveAction}><span>{available ? 'Keep the current controls, source fingerprints and notes together.' : 'Saving becomes available after the selected source files are verified. Your notes can be drafted now.'}</span><button type="button" disabled={!available} onClick={save}>Save investigation +</button></div>
    {status && <p ref={feedback} tabIndex={-1} className={styles.status} role="status">{status}</p>}
    {pending && <section ref={review} tabIndex={-1} className={styles.changed} aria-label="Review changed sources before reopening"><span>SOURCE CHECK</span><h3>Reopen with a changed record?</h3><p>“{pending.title}” was saved with different source fingerprints. The original snapshots are not loaded here. Current sources can change the results; this check is not a scientific release approval.</p><ul>{[...new Set([...Object.keys(pending.sourceBindings), ...Object.keys(pendingBindings)])].filter(id => pending.sourceBindings[id] !== pendingBindings[id]).map(id => <li key={id}>{id} · saved {pending.sourceBindings[id]?.slice(0, 12) || 'not included'} / current {pendingBindings[id]?.slice(0, 12) || 'not included'}</li>)}</ul><div><button type="button" onClick={() => restore(pending, true)}>Reopen with current sources</button><button type="button" onClick={() => { setPending(null); setStatus('Saved investigation kept. Current settings were not changed.'); }}>Keep current view</button></div></section>}
    {shown.length ? <ul className={styles.entries}>{shown.map(entry => <li key={entry.id}><div><strong>{entry.title}</strong><small>{entry.createdAt?.slice(0, 10)} · {matches(entry) ? 'Source fingerprints match' : 'Sources changed since saving'}{entry.privateData ? ' · private data attached' : ''}</small><button type="button" className={styles.backup} aria-label={`Download saved investigation ${entry.title} as notebook JSON`} aria-describedby={`${workspace}-backup-${entry.id}`} onClick={() => exportEntry(entry)}>Download entry JSON ↓</button><p className={styles.backupHint} id={`${workspace}-backup-${entry.id}`}>One saved entry: settings, fingerprints{entry.notes ? ', personal notes' : ''}{entry.privateData ? ' and private CSV values' : ''}. Unsaved edits excluded.</p></div><button type="button" onClick={() => restore(entry)}>Reopen ↗</button><button type="button" className={styles.remove} aria-label={`Delete saved investigation ${entry.title}`} onClick={() => remove(entry.id)}>×</button></li>)}</ul> : <p className={styles.empty}>Save this view to make it the beginning of your next visit.</p>}
    <div className={styles.foot}><span>Up to 12 investigations. Clearing browser storage removes local copies.</span><button type="button" disabled={!entries.length} onClick={exportNotebook}>Download notebook JSON ↓</button></div>
    <NotebookTransfer onChange={refresh}/>
  </section>;
}
