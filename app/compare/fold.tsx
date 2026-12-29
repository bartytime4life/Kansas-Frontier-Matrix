"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import styles from "./compare.module.css";

/**
 * One closed part below the answer. What is inside is only drawn once it is opened, so a page stays short and quick.
 * `ask` opens it for the visitor (an older link, a saved entry), `keep` draws it from the start, `paper` opens it for printing.
 */
export default function Fold({ id, title, about, ask = false, keep = false, paper = false, children }:
  { id?: string; title: string; about?: string; ask?: boolean; keep?: boolean; paper?: boolean; children: ReactNode }) {
  const [chosen, setChosen] = useState<boolean | null>(null), [asked, setAsked] = useState(ask), box = useRef<HTMLDetailsElement>(null), open = chosen ?? ask;
  if (asked !== ask) { setAsked(ask); if (ask) setChosen(true); }
  // Someone who came for this part is taken to it. A part that is always drawn finds its own place.
  useEffect(() => { if (ask && !keep) box.current?.scrollIntoView({ block: "start", behavior: "instant" }); }, [ask, keep]);
  useEffect(() => {
    if (!paper) return;
    const show = () => flushSync(() => setChosen(true));
    window.addEventListener("beforeprint", show);
    return () => window.removeEventListener("beforeprint", show);
  }, [paper]);
  return <details className={styles.fold} ref={box} id={id} open={open} onToggle={event => { if (event.target === event.currentTarget) setChosen(event.currentTarget.open); }}>
    <summary><b>{title}</b>{about && <span>{about}</span>}</summary>
    {(keep || open || chosen !== null) && <div>{children}</div>}
  </details>;
}
