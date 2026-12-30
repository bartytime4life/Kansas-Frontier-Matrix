'use client';

import { MAX_NOTE_CHARACTERS } from './notebook.mjs';
import styles from './NotesEditor.module.css';

const PROMPTS = 'Question:\n\nObservations:\n\nLimits and uncertainty:\n\nNext check:\n';

export default function NotesEditor({ id, value, onChange, autoFocus = false }) {
  return <div className={styles.editor}>
    <div className={styles.heading}><label htmlFor={id}>Notes <span>optional</span></label><span aria-live="polite">{value.length.toLocaleString('en-US')} / {MAX_NOTE_CHARACTERS.toLocaleString('en-US')}</span></div>
    <p id={`${id}-prompts`} className={styles.prompts}>Write down your question, what you saw, what is uncertain and what to check next.</p>
    <textarea id={id} value={value} maxLength={MAX_NOTE_CHARACTERS} rows={6} onChange={event => onChange(event.target.value)} autoFocus={autoFocus} aria-describedby={`${id}-prompts ${id}-privacy`} placeholder={'Question:\nObservations:\nLimits and uncertainty:\nNext check:'}/>
    <div className={styles.foot}><p id={`${id}-privacy`}>Your notes are in the notebook you download. They are never in a link you share.</p>{!value.trim() && <button type="button" onClick={() => onChange(PROMPTS)}>Start from an outline</button>}</div>
  </div>;
}
