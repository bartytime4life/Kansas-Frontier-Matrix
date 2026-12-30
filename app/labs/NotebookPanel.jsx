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
        if (params.getAll('investigation').length !== 1) throw new Error('This link names more than one entry. Open the one you want from your notebook.');
        const entry = getLocalInvestigation(params.get('investigation'));
        if (!entry) throw new Error('That entry is not saved in this browser. Add the notebook that holds it below.');
        if (entry.workspace !== workspace) throw new Error('That entry belongs to another tool. Open it from your notebook.');
        const checked = { ...entry, state: validateInvestigationState(workspace, entry.state, { privateData: entry.privateData }) };
        if (!matches(checked)) { setPending(checked); return; }
        const savedNotes = validateInvestigationNotes(checked.notes ?? '');
        onRestore(checked); setNotes(savedNotes); setStatus(`Reopened “${entry.title}” with its notes and the same records.`);
      } catch (error) {
        setStatus(error.message || 'This saved work could not be opened.');
        requestAnimationFrame(() => { if (live) { feedback.current?.scrollIntoView({ block: 'center' }); feedback.current?.focus({ preventScroll: true }); } });
      }
    });
    return () => { live = false; };
  }, [workspace, sourceBindings, onRestore, matches]);
  const refresh = () => setEntries(listLocalInvestigations());
  const save = () => {
    try {
      if (!available) throw new Error('Wait for the records to load, then save.');
      const checkedState = validateInvestigationState(workspace, state, { privateData });
      const checkedNotes = validateInvestigationNotes(notes);
      const entry = saveLocalInvestigation({ workspace, title: title.trim() || suggestedTitle || `${investigationWorkspace(workspace)?.label || 'Science'} investigation`, notes: checkedNotes, state: checkedState, sourceBindings, ...(privateData ? { privateData } : {}) });
      refresh(); setTitle(''); setStatus(`Saved “${entry.title}” in this browser${privateData ? ', including your private county data' : ''}.`);
    } catch (error) { setStatus(error.message || 'This browser won’t let the site save. Download the results instead.'); }
  };
  const restore = (entry, allowChangedSources = false) => {
    try {
      const fresh = getLocalInvestigation(entry.id);
      if (!fresh || fresh.workspace !== workspace) throw new Error('That saved work is no longer here. What you see now is unchanged.');
      if (!sameInvestigationEntry(fresh,entry)) { setPending(null); refresh(); setStatus('This saved work changed in another tab. Look at it again before you open it. What you see now is unchanged.'); return; }
      const checked = { ...fresh, state: validateInvestigationState(workspace, fresh.state, { privateData: fresh.privateData }) };
      const matched = matches(checked);
      if (!matched && !allowChangedSources) { setPending(checked); setStatus(''); return; }
      const savedNotes = validateInvestigationNotes(checked.notes ?? '');
      onRestore(checked); setNotes(savedNotes); setPending(null); setStatus(matched ? `Reopened “${entry.title}” with its notes and the same records.` : `Reopened “${entry.title}” and its notes with current sources. The original saved entry is kept; results may differ.`);
    }
    catch (error) { setStatus(error.message || 'This saved work could not be opened.'); }
  };
  const remove = id => { try { deleteLocalInvestigation(id); refresh(); if (pending?.id === id) setPending(null); setStatus('Deleted from this browser.'); } catch (error) { setStatus(error.message); } };
  const exportNotebook = () => { try { downloadJSON(exportLocalInvestigations()); setStatus('Notebook downloaded. It holds your notes and any county file of your own that you added.'); } catch (error) { setStatus(error.message); } };
  const exportEntry = entry => {
    try {
      downloadJSON(exportLocalInvestigation(entry.id, { expectedEntry: entry }), 'kfm-investigation.json');
      setStatus(`Downloaded “${entry.title}” with its notes and settings${entry.privateData ? ', including its private county attachment' : ''}. Unsaved edits are excluded.`);
    } catch (error) {
      setStatus(error.message || 'This could not be downloaded.');
      try { refresh(); } catch { /* Keep the previous view and original download error. */ }
    }
  };
  const shown = entries.filter(entry => entry.workspace === workspace);
  let pendingBindings = {};
  if (pending) { try { pendingBindings = bindingsFor(pending); } catch { /* Unavailable source stays a visible mismatch. */ } }
  return <section className={styles.notebook} aria-labelledby={`${workspace}-notebook-title`}>
    <div className={styles.heading}><div><span>Your notebook</span><h2 id={`${workspace}-notebook-title`}>Save this in your notebook</h2><p>Kept in this browser only. Open it later with the same settings and notes.</p></div><Link prefetch={false} href="/labs/notebook" className={styles.local}>Everything you saved →</Link></div>
    <div className={styles.save}><label>Name<input type="text" maxLength={120} value={title} onChange={event => setTitle(event.target.value)} placeholder={suggestedTitle || 'What are you investigating?'}/></label></div>
    <NotesEditor id={`${workspace}-research-notes`} value={notes} onChange={setNotes}/>
    {privateData && <p className={styles.private}>Your uploaded county values will be included in this browser’s saved copy. They are excluded from share links.</p>}
    <div className={styles.saveAction}><span>{available ? 'Saves what you chose above, with your notes.' : 'You can save once the records have loaded. You can write notes now.'}</span><button type="button" disabled={!available} onClick={save}>Save</button></div>
    {status && <p ref={feedback} tabIndex={-1} className={styles.status} role="status">{status}</p>}
    {pending && <section ref={review} tabIndex={-1} className={styles.changed} aria-label="Review changed sources before reopening"><span>The records changed</span><h3>Open it with the newer records?</h3><p>“{pending.title}” was saved with older records, which are no longer here. The results may differ.</p><ul>{[...new Set([...Object.keys(pending.sourceBindings), ...Object.keys(pendingBindings)])].filter(id => pending.sourceBindings[id] !== pendingBindings[id]).map(id => <li key={id}>{id} · saved {pending.sourceBindings[id]?.slice(0, 12) || 'not included'} / current {pendingBindings[id]?.slice(0, 12) || 'not included'}</li>)}</ul><div><button type="button" onClick={() => restore(pending, true)}>Open with the newer records</button><button type="button" onClick={() => { setPending(null); setStatus('Nothing was deleted.'); }}>Keep current view</button></div></section>}
    {shown.length ? <ul className={styles.entries}>{shown.map(entry => <li key={entry.id}><div><strong>{entry.title}</strong><small>{entry.createdAt?.slice(0, 10)} · {matches(entry) ? 'Same records as when saved' : 'The records changed since you saved'}{entry.privateData ? ' · private data attached' : ''}</small><button type="button" className={styles.backup} aria-label={`Download ${entry.title} as a notebook file`} aria-describedby={`${workspace}-backup-${entry.id}`} onClick={() => exportEntry(entry)}>Download this one</button><p className={styles.backupHint} id={`${workspace}-backup-${entry.id}`}>One saved entry: settings{entry.notes ? ', personal notes' : ''}{entry.privateData ? ' and private CSV values' : ''}. Unsaved edits excluded.</p></div><button type="button" onClick={() => restore(entry)}>Reopen ↗</button><button type="button" className={styles.remove} aria-label={`Delete ${entry.title}`} onClick={() => remove(entry.id)}>×</button></li>)}</ul> : <p className={styles.empty}>Nothing saved from this page yet.</p>}
    <div className={styles.foot}><span>Holds up to 12. Clearing this browser’s data removes them.</span><button type="button" disabled={!entries.length} onClick={exportNotebook}>Download your notebook</button></div>
    <NotebookTransfer onChange={refresh}/>
  </section>;
}
