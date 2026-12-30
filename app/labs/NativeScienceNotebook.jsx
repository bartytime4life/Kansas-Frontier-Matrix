'use client';
import { useCallback, useMemo } from 'react';
import NotebookPanel from './NotebookPanel.jsx';
import { sourceBindingsMatch } from './notebook.mjs';
import { nativeInvestigationPath, nativeInvestigationState, nativeInvestigationWorkspace, nativeSourceBindings } from './native-investigations.mjs';
import { compareAddress } from '../compare/compare-address.mjs';
import styles from './NativeScienceNotebook.module.css';

export default function NativeScienceNotebook({ workspace, selection, ready, verifiedBindings, title }) {
  const captured = useMemo(() => {
    try { const state=nativeInvestigationState(workspace,selection); return {state,bindings:nativeSourceBindings(workspace,state)}; }
    catch { return null; }
  }, [workspace,selection]);
  const restore = useCallback(entry => {
    const path=compareAddress(nativeInvestigationPath(workspace,entry.state,entry.id));
    // Preserve router ownership. Notify the native reader; a source
    // change aborts their obsolete read and verifies the newly selected files.
    if (window.location.pathname+window.location.search === path) return;
    try { window.history.replaceState(window.history.state,'',path); }
    catch { throw new Error('The saved settings could not be opened. What you see now is unchanged. Reload the page and try again.'); }
    window.dispatchEvent(new Event(nativeInvestigationWorkspace(workspace).event));
  },[workspace]);
  return <section id="science-notebook" className={styles.section} aria-label={`${nativeInvestigationWorkspace(workspace)?.label || 'Science'} research notebook`}>
    <NotebookPanel workspace={workspace} state={captured?.state || {}} sourceBindings={captured?.bindings || {}}
      available={Boolean(ready && captured && sourceBindingsMatch(captured.bindings,verifiedBindings))} onRestore={restore} title={title}/>
    <p className={styles.compatibility}>This saves your settings and notes, not a copy of the records. Links you share never include your notes.</p>
  </section>;
}
