'use client';

// How every lab opens: a question, one large picture of the records, one sentence saying what it shows, and at most two
// controls. The rest waits behind "Change what you see". Below come at most three closed parts, then the sources, then one
// small row for reports, saving and links. See docs/lab-frame.md.
import { useEffect, useRef, useState } from 'react';
import styles from './lab-frame.module.css';

/** `beside="square"` and `beside="photo"` do the same for a square picture and a wide photograph. `beside` is for a tall map: on a wide screen it stands whole on the left, with the words on the right. */
/** @param {{ question: string, children: any, busy?: boolean, beside?: boolean | 'square' | 'photo' }} props */
export function LabOpening({ question, children, busy = false, beside = false }) {
  return <header className={beside ? `${styles.opening} ${styles.beside} ${beside === true ? '' : styles[beside]}` : styles.opening} aria-busy={busy || undefined}><h1>{question}</h1>{children}</header>;
}
/** The picture keeps its height while the records load, so nothing jumps. `kansas` gives it the shape of the state, for a county map; 'dates' leaves room for a line of dates below.
 * @param {{ children: any, note?: any, kansas?: boolean | 'dates' }} props */
export const LabPicture = ({ children, note, kansas = false }) => <div className={styles.picture}><div className={kansas ? `${styles.frame} ${kansas === 'dates' ? styles.dated : styles.kansas}` : styles.frame}>{children}</div>{note && <p className={styles.note}>{note}</p>}</div>;
/** One sentence. A second, shorter one can say what to be careful about. */
export const LabSay = ({ children }) => <p className={styles.say} role="status">{children}</p>;
export const LabControls = ({ children }) => <div className={styles.controls}>{children}</div>;
export const LabMore = ({ children }) => <details className={styles.more}><summary>Change what you see</summary><div>{children}</div></details>;

/** Two or three ways to see the same records, as one control. */
export const LabChoice = ({ label, value, options, onChange }) => <div className={styles.choice} role="group" aria-label={label}>{options.map(([id, name]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{name}</button>)}</div>;

/** A link to anything inside a closed part opens it, also when the records arrive after the page does. */
function useOpenedByLink(asked = null) {
  const part = useRef(null), words = useRef(asked);
  useEffect(() => {
    const here = part.current; let wanted = '';
    const find = () => {
      const node = wanted && document.getElementById(wanted); if (!node || !here.contains(node)) return;
      wanted = ''; arrivals.disconnect(); here.open = true; requestAnimationFrame(() => node.scrollIntoView({ block: 'start' }));
    };
    // The address is read on arrival: a lab may rewrite it with its own choices before its records are here.
    const arrivals = new MutationObserver(find), read = () => { arrivals.disconnect(); try { wanted = decodeURIComponent(window.location.hash.slice(1)); } catch { wanted = ''; } if (wanted) { arrivals.observe(here, { childList: true, subtree: true }); find(); } };
    read(); window.addEventListener('hashchange', read); return () => { arrivals.disconnect(); window.removeEventListener('hashchange', read); };
  }, []);
  // An address that asks for something inside opens the part once, when the page arrives.
  useEffect(() => { if (words.current?.test(window.location.search)) part.current.open = true; }, []);
  return part;
}
/** @param {{ title: string, hint?: string, open?: boolean, asked?: RegExp | null, onToggle?: (open: boolean) => void, children: any }} props `asked` is what an address must hold for the part to start open. */
export function LabPart({ title, hint = '', open = false, asked = null, onToggle = undefined, children }) {
  // Only the start is ours: later the visitor opens and closes it, and Back must not close it for them.
  const part = useOpenedByLink(asked), [first] = useState(open), told = useRef(onToggle);
  // A browser opens the part by itself for a link to something inside, sometimes before the page is ready to hear it.
  useEffect(() => { if (part.current.open) told.current?.(true); }, [part]);
  return <details ref={part} className={styles.part} open={first || undefined} onToggle={onToggle && (event => { if (event.target === event.currentTarget) onToggle(event.currentTarget.open); })}><summary><h2>{title}</h2>{hint && <span>{hint}</span>}</summary><div className={styles.inside}>{children}</div></details>;
}
/** Something in the last row that opens, such as saving. */
export function LabEndMore({ title, children }) { const part = useOpenedByLink(); return <details ref={part}><summary>{title}</summary>{children}</details>; }
export const LabEnd = ({ children }) => <footer className={`kfm-lab-tools ${styles.end}`} aria-label="Reports, saving and links">{children}</footer>;
