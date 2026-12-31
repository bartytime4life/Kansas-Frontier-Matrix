'use client';

// How every lab opens: a question, one large picture of the records, one sentence saying what it shows, and at most two
// controls. The rest waits behind "Change what you see". Below come at most three closed parts, then the sources, then one
// small row for reports, saving and links. See docs/lab-frame.md.
import { useEffect, useRef, useState } from 'react';
import styles from './lab-frame.module.css';

export function LabOpening({ question, children, busy = false }) {
  return <header className={styles.opening} aria-busy={busy || undefined}><h1>{question}</h1>{children}</header>;
}
/** The picture keeps its height while the records load, so nothing jumps. */
export const LabPicture = ({ children, note }) => <div className={styles.picture}><div className={styles.frame}>{children}</div>{note && <p className={styles.note}>{note}</p>}</div>;
/** One sentence. A second, shorter one can say what to be careful about. */
export const LabSay = ({ children }) => <p className={styles.say} role="status">{children}</p>;
export const LabControls = ({ children }) => <div className={styles.controls}>{children}</div>;
export const LabMore = ({ children }) => <details className={styles.more}><summary>Change what you see</summary><div>{children}</div></details>;

/** Two or three ways to see the same records, as one control. */
export const LabChoice = ({ label, value, options, onChange }) => <div className={styles.choice} role="group" aria-label={label}>{options.map(([id, name]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{name}</button>)}</div>;

/** A link to anything inside a closed part opens it, also when the records arrive after the page does. */
function useOpenedByLink(filled) {
  const part = useRef(null), went = useRef('');
  useEffect(() => {
    const find = () => { const at = decodeURIComponent(window.location.hash.slice(1)), node = at && document.getElementById(at); if (!node || !part.current?.contains(node) || went.current === at) return; went.current = at; part.current.open = true; requestAnimationFrame(() => node.scrollIntoView({ block: 'start' })); };
    const again = () => { went.current = ''; find(); };
    find(); window.addEventListener('hashchange', again); return () => window.removeEventListener('hashchange', again);
  }, [filled]);
  return part;
}
export function LabPart({ title, hint, open = false, children }) {
  // Only the start is ours: later the visitor opens and closes it, and Back must not close it for them.
  const part = useOpenedByLink(Boolean(children)), [first] = useState(open);
  return <details ref={part} className={styles.part} open={first || undefined}><summary><h2>{title}</h2>{hint && <span>{hint}</span>}</summary><div className={styles.inside}>{children}</div></details>;
}
/** Something in the last row that opens, such as saving. */
export function LabEndMore({ title, children }) { const part = useOpenedByLink(Boolean(children)); return <details ref={part}><summary>{title}</summary>{children}</details>; }
export const LabEnd = ({ children }) => <footer className={`kfm-lab-tools ${styles.end}`} aria-label="Reports, saving and links">{children}</footer>;
