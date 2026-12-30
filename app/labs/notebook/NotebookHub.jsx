'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { deleteLocalInvestigation, exportLocalInvestigation, exportLocalInvestigations, listLocalInvestigations, sourceBindingsMatch, updateLocalInvestigationNotes, validateInvestigationNotes } from '../notebook.mjs';
import { compareAddress } from '../../compare/compare-address.mjs';
import { INVESTIGATION_WORKSPACES, investigationWorkspace, investigationSourceBindings, investigationPath } from '../investigation-state.mjs';
import NotebookTransfer from '../NotebookTransfer.jsx';
import NotesEditor from '../NotesEditor.jsx';
import StarterInvestigations from '../StarterInvestigations.jsx';
import { notebookDeskHistory, readNotebookDeskState } from './desk-state.mjs';
import styles from './notebook.module.css';

const workspaceName = workspace => investigationWorkspace(workspace)?.label || 'Unknown page';
const ownDraft = (drafts, id) => Object.hasOwn(drafts, id) ? drafts[id] : null;
function investigationLink(entry) {
  try {
    return compareAddress(investigationPath(entry));
  } catch { return null; }
}
function downloadNotebook(text, filename = 'kfm-local-investigations.json') {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  try { const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

function DraftNotes({ draft, entry, removed = false, onChange, onSave, onCancel, onReload, onDownload }) {
  const conflict = !removed && (entry.notes ?? '') !== draft.expectedNotes;
  const canReload = !removed && (conflict || !!draft.error);
  return <section className={styles.draft} aria-label={`Edit research notes for ${draft.entry.title}`}>
    {removed && <p className={styles.noteConflict} role="status">This was deleted in another tab. Your notes are still here. Download them before you close this page.</p>}
    {conflict && <p className={styles.noteConflict} role="status">The saved notes changed in another tab. Yours are still here. Load the saved ones instead, or download yours.</p>}
    <NotesEditor id={`notes-draft-${draft.entry.id}`} value={draft.value} onChange={onChange} autoFocus/>
    {draft.error && <p className={styles.noteError} role="alert">{draft.error} Your draft is still here.</p>}
    <div className={styles.noteActions}><button type="button" onClick={onSave} disabled={removed}>Save notes</button><button type="button" onClick={onCancel}>Cancel editing</button>{canReload && <button type="button" onClick={onReload}>Reload saved notes</button>}{(canReload || removed) && <button type="button" onClick={onDownload}>Download draft text ↓</button>}</div>
    {canReload && <p className={styles.reloadHelp}>“Reload saved notes” replaces the text above with your last saved notes.</p>}
  </section>;
}

export default function NotebookHub() {
  const [entries, setEntries] = useState([]), [query, setQuery] = useState(''), [workspace, setWorkspace] = useState('all'), [loaded, setLoaded] = useState(false), [status, setStatus] = useState(''), [drafts, setDrafts] = useState({});
  const noteButtons = useRef(new Map()), savedHeading = useRef(null), entryLinks = useRef(new Map()), deskEdited = useRef(false);
  const [returnEntry, setReturnEntry] = useState(null);
  const returnNoteFocus = id => requestAnimationFrame(() => {
    const target = noteButtons.current.get(id);
    if (target?.isConnected && target.getClientRects().length) target.focus();
    else savedHeading.current?.focus();
  });
  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      try { setEntries(listLocalInvestigations()); }
      catch (error) { setStatus(error.message || 'This browser cannot read local notebook storage.'); }
      setLoaded(true);
    });
    const sync = event => {
      if (event.key !== null && event.key !== 'kfm-science-notebook-v1') return;
      try { setEntries(listLocalInvestigations()); }
      catch (error) { setStatus(error.message || 'This browser cannot read local notebook storage.'); }
    };
    window.addEventListener('storage', sync);
    return () => { live = false; window.removeEventListener('storage', sync); };
  }, []);
  useEffect(() => {
    let live = true;
    const restore = () => {
      if (!live || window.location.pathname !== '/labs/notebook') return;
      const view = readNotebookDeskState(window.history?.state);
      setQuery(view.query); setWorkspace(view.workspace); setReturnEntry(view.returnId ?? null);
    };
    queueMicrotask(() => { if (!deskEdited.current) restore(); });
    window.addEventListener('popstate', restore);
    return () => { live = false; window.removeEventListener('popstate', restore); };
  }, []);
  useEffect(() => {
    if (!loaded || !returnEntry) return;
    let live = true;
    requestAnimationFrame(() => {
      if (!live) return;
      setReturnEntry(null);
      const active = typeof document === 'undefined' ? null : document.activeElement;
      const link = entryLinks.current.get(returnEntry);
      // A late restore must not take focus from a visitor who already typed or
      // chose another control. A removed/filtered record returns to the desk.
      if (active && active !== document.body && active !== link) return;
      const target = link?.isConnected && link.getClientRects().length ? link : savedHeading.current;
      target?.focus({ preventScroll: true }); target?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    });
    return () => { live = false; };
  }, [loaded, entries, returnEntry, query, workspace]);
  function persistDesk(view) {
    if (window.location.pathname !== '/labs/notebook') return;
    try { window.history.replaceState(notebookDeskHistory(window.history.state, view), ''); }
    catch { /* Filtering and opening remain usable when history is unavailable. */ }
  }
  function changeDesk(patch) {
    const current = !deskEdited.current ? readNotebookDeskState(window.history?.state) : { query, workspace };
    const next = { query: current.query, workspace: current.workspace, ...patch };
    deskEdited.current = true; setReturnEntry(null);
    setQuery(next.query); setWorkspace(next.workspace); persistDesk(next);
  }
  function rememberOpen(id, event = {}) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button > 0) return;
    deskEdited.current = true; setReturnEntry(null); persistDesk({ query, workspace, returnId: id });
  }
  const refresh = () => {
    try { setEntries(listLocalInvestigations()); setLoaded(true); }
    catch (error) { setStatus(error.message || 'This browser cannot read local notebook storage.'); }
  };
  const remove = entry => {
    try { deleteLocalInvestigation(entry.id); refresh(); setStatus(`Removed “${entry.title}” from this browser. Downloaded notebook copies are unchanged.`); }
    catch (error) { setStatus(error.message || 'This could not be deleted.'); }
  };
  const exportNotebook = () => {
    try { downloadNotebook(exportLocalInvestigations()); setStatus('Notebook downloaded, with your notes and any county figures of your own. Notes you have not saved are left out.'); }
    catch (error) { setStatus(error.message || 'The notebook could not be downloaded.'); }
  };
  const exportEntry = entry => {
    try {
      downloadNotebook(exportLocalInvestigation(entry.id, { expectedEntry: entry }), 'kfm-investigation.json');
      setStatus(`Downloaded “${entry.title}” with its notes and settings${entry.privateData ? ', including its private county attachment' : ''}. Unsaved edits are excluded.`);
    } catch (error) {
      setStatus(error.message || 'This could not be downloaded.');
      refresh();
    }
  };
  const editNotes = entry => {
    try { const notes = validateInvestigationNotes(entry.notes ?? ''); setDrafts(current => ({ ...current, [entry.id]: { entry, value: notes, expectedNotes: notes, error: '' } })); }
    catch (error) { setStatus(error.message || 'These notes could not be edited.'); }
  };
  const changeDraft = (id, value) => setDrafts(current => ownDraft(current, id) ? { ...current, [id]: { ...ownDraft(current, id), value } } : current);
  const closeDraft = id => { setDrafts(current => { const next = { ...current }; delete next[id]; return next; }); setStatus('Note draft closed. No saved entry was changed.'); returnNoteFocus(id); };
  const saveNotes = id => {
    const draft = ownDraft(drafts, id); if (!draft) return;
    try {
      const updated = updateLocalInvestigationNotes(id, draft.value, { expectedNotes: draft.expectedNotes, expectedEntry: draft.entry });
      refresh(); setDrafts(current => { const next = { ...current }; delete next[id]; return next; });
      setStatus(`Notes saved for “${updated.title}”. Its settings and files were kept.`);
      returnNoteFocus(id);
    } catch (error) { setDrafts(current => ownDraft(current, id) ? { ...current, [id]: { ...ownDraft(current, id), error: error.message || 'The notes could not be saved.' } } : current); }
  };
  const reloadNotes = id => {
    try {
      const entry = listLocalInvestigations().find(item => item.id === id);
      if (!entry) throw new Error('This was deleted. Download your notes before you close them.');
      const notes = validateInvestigationNotes(entry.notes ?? '');
      setDrafts(current => ownDraft(current, id) ? { ...current, [id]: { entry, value: notes, expectedNotes: notes, error: '' } } : current);
      refresh(); setStatus(`Latest saved notes loaded for “${entry.title}”.`);
      requestAnimationFrame(() => document.getElementById(`notes-draft-${id}`)?.focus());
    } catch (error) { setDrafts(current => ownDraft(current, id) ? { ...current, [id]: { ...ownDraft(current, id), error: error.message || 'Saved notes could not be reloaded.' } } : current); }
  };
  const downloadDraft = id => {
    const draft = ownDraft(drafts, id); if (!draft) return;
    const url = URL.createObjectURL(new Blob([draft.value], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'kfm-research-note-draft.txt'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Unsaved notes for “${draft.entry.title}” downloaded as plain text. They are still open in the editor.`);
  };
  const privateCount = entries.filter(entry => entry.privateData).length;
  const changedCount = entries.filter(entry => !sourceBindingsMatch(entry.sourceBindings, investigationSourceBindings(entry))).length;
  const search = query.trim().toLocaleLowerCase('en-US');
  const shown = entries.filter(entry => (workspace === 'all' || entry.workspace === workspace) && (!search || `${entry.title} ${workspaceName(entry.workspace)} ${entry.privateData?.fileName || ''} ${entry.notes || ''}`.toLocaleLowerCase('en-US').includes(search)));
  const removedDrafts = Object.values(drafts).filter(draft => !entries.some(entry => entry.id === draft.entry.id));
  const hiddenDrafts = Object.keys(drafts).filter(id => entries.some(entry => entry.id === id) && !shown.some(entry => entry.id === id));
  const draftProps = id => ({ onChange: value => changeDraft(id, value), onSave: () => saveNotes(id), onCancel: () => closeDraft(id), onReload: () => reloadNotes(id), onDownload: () => downloadDraft(id) });
  return <div className={`kfm-paper ${styles.page}`}>
    <main className={styles.main}>
      <section className={styles.intro} aria-labelledby="notebook-title"><div><p className={styles.eyebrow}>On this device</p><h1 id="notebook-title">Notebook</h1><p>Reopen the work you saved in the labs. It stays on this device unless you download it.</p></div><div className={styles.download}><button type="button" onClick={exportNotebook} disabled={!entries.length}>Download full notebook ↓</button><span>{privateCount ? `Includes personal notes and ${privateCount} private attachment${privateCount === 1 ? '' : 's'}.` : 'Your notes and settings, in one file'}</span></div></section>
      <StarterInvestigations/>
      <section className={styles.desk} aria-labelledby="saved-title">
        <div className={styles.deskTop}><div><span>On this device</span><h2 ref={savedHeading} tabIndex={-1} id="saved-title">Saved work</h2></div><dl><div><dt>Saved / 12</dt><dd>{loaded ? entries.length : '—'}</dd></div><div><dt>Sources changed</dt><dd>{loaded ? changedCount : '—'}</dd></div><div><dt>Private attachments</dt><dd>{loaded ? privateCount : '—'}</dd></div></dl></div>
        <div className={styles.finder}><label><span>Find an entry</span><input type="search" value={query} maxLength={200} onChange={event => changeDesk({ query: event.target.value.slice(0, 200) })} placeholder="Search your names and notes…"/></label><div className={styles.filters} role="group" aria-label="Show only">{[['all', 'All'], ...INVESTIGATION_WORKSPACES.map(item => [item.id,item.id === 'county' ? 'County' : item.id === 'signal' ? 'Signal' : item.label])].map(([value, label]) => <button type="button" key={value} aria-pressed={workspace === value} onClick={() => changeDesk({ workspace: value })}>{label}</button>)}</div></div>
        {status && <p className={styles.status} role="status">{status}</p>}
        {Object.keys(drafts).length > 0 && <p className={styles.draftNotice}>Save your notes before you open something else.</p>}
        {hiddenDrafts.length > 0 && <p className={styles.draftNotice} role="status">{hiddenDrafts.length} unsaved note {hiddenDrafts.length === 1 ? 'draft is' : 'drafts are'} not shown because of your filter. <button type="button" onClick={() => changeDesk({ query: '', workspace: 'all' })}>Show what you changed</button></p>}
        {removedDrafts.length > 0 && <section className={styles.removedDrafts} aria-label="Notes left from deleted work"><h3>Your unsaved notes are still here.</h3>{removedDrafts.map(draft => <div key={draft.entry.id}><h4>{draft.entry.title}</h4><DraftNotes draft={draft} entry={draft.entry} removed {...draftProps(draft.entry.id)}/></div>)}</section>}
        {!loaded ? <p className={styles.empty} role="status">Loading your notebook…</p> : shown.length ? <><p className={styles.resultCount} role="status">{shown.length} of {entries.length} saved</p><ol className={styles.entries}>{shown.map(entry => {
          const matched = sourceBindingsMatch(entry.sourceBindings, investigationSourceBindings(entry)), href = investigationLink(entry);
          return <li key={entry.id} aria-labelledby={`investigation-title-${entry.id}`}>
            <div className={styles.entryBody}><div className={styles.entryMeta}><span>{workspaceName(entry.workspace)}</span><time dateTime={entry.createdAt}>{entry.createdAt.slice(0, 10)}</time></div><h3 id={`investigation-title-${entry.id}`}>{entry.title}</h3><p className={styles.sourceStatus} data-changed={!matched}>{matched ? 'Same records as when saved this build' : 'Sources changed · review before reopening'}{entry.privateData && <span>Private CSV attached</span>}</p>
              {ownDraft(drafts, entry.id) ? <DraftNotes draft={ownDraft(drafts, entry.id)} entry={entry} {...draftProps(entry.id)}/> : <section className={styles.fieldNotes} aria-label={`Research notes for ${entry.title}`}><div><h4>Field notes</h4><button ref={node => { if (node) noteButtons.current.set(entry.id, node); else noteButtons.current.delete(entry.id); }} type="button" onClick={() => editNotes(entry)} aria-label={`Edit research notes for ${entry.title}`}>{entry.notes ? 'Edit notes' : 'Add notes +'}</button></div>{entry.notes ? <><p className={styles.notesExcerpt}>{entry.notes.length > 240 ? `${entry.notes.slice(0, 240)}…` : entry.notes}</p>{entry.notes.length > 240 && <details><summary>Read full research notes</summary><p tabIndex={0} className={styles.fullNotes} aria-label={`Full research notes for ${entry.title}`}>{entry.notes}</p></details>}</> : <p className={styles.noNotes}>Keep what you observed, the limits and your next check with this saved analysis.</p>}</section>}
              <details><summary aria-label={`Inspect saved sources${entry.privateData ? ' and private attachment' : ''} for ${entry.title}`}>Inspect saved sources{entry.privateData ? ' + attachment' : ''}</summary><dl className={styles.sources}>{Object.entries(entry.sourceBindings).map(([id, hash]) => <div key={id}><dt>{id}</dt><dd><code>{hash}</code></dd></div>)}</dl>{entry.privateData && <p className={styles.attachment}><strong>{entry.privateData.fileName}</strong> · {entry.privateData.rows.length} county rows · {entry.privateData.columns.length} measures<br/>Your own figures stay in this browser and in the notebook you download. They are never in a link.</p>}</details>
            </div><div className={styles.entryActions}>{href ? <Link ref={node => { if (node) entryLinks.current.set(entry.id, node); else entryLinks.current.delete(entry.id); }} prefetch={false} href={href} onClick={event => rememberOpen(entry.id, event)} aria-label={`Open ${entry.title}`}>Open it →</Link> : <p>These saved settings can no longer be opened here. Keep a downloaded copy.</p>}<button type="button" aria-label={`Download ${entry.title} as a notebook file`} aria-describedby={`notebook-backup-${entry.id}`} onClick={() => exportEntry(entry)}>Download this one</button><p className={styles.backupHint} id={`notebook-backup-${entry.id}`}>One saved entry: settings{entry.notes ? ', personal notes' : ''}{entry.privateData ? ' and private CSV values' : ''}. Unsaved edits excluded.</p><button type="button" onClick={() => remove(entry)} aria-label={`Remove ${entry.title} from this browser`}>Remove local copy</button></div>
          </li>;
        })}</ol></> : <div className={styles.empty}><span aria-hidden="true">∴</span><h3>{entries.length ? 'No saved questions in this view.' : 'Your next visit can start here.'}</h3><p>{entries.length ? 'Try another search, or show everything.' : 'Open a lab or a comparison and choose “Save this in your notebook”. You can also add a notebook you downloaded, below.'}</p><div>{entries.length ? <button type="button" onClick={() => changeDesk({ query: '', workspace: 'all' })}>Show all saved research</button> : <><Link prefetch={false} href="/science">All labs →</Link><Link prefetch={false} href="/compare?what=places">Compare two counties →</Link><Link prefetch={false} href="/compare?what=records">Compare two records →</Link></>}</div></div>}
        <NotebookTransfer onChange={refresh}/>
      </section>
      <aside className={styles.note}><strong>Keep a copy you can carry.</strong><p>Your notebook lives in this browser. If you clear the browser’s data, it is gone, so download a copy to keep or to move to another device. Links you share never carry your notes or your own files.</p></aside>
    </main>
    <footer className={styles.footer}><span>Your notebook</span><Link prefetch={false} href="/science">Return to the labs ↑</Link></footer>
  </div>;
}
