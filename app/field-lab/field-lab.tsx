"use client";

// The Field Lab: a front screen, then one instrument at a time, each loaded only when it is picked up.
import { lazy, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import type { DrillFiles } from "./drill";
import { Front, type Instrument } from "./front";
import { labSearch, readLab } from "./lab-state.mjs";
import styles from "./field-lab.module.css";

const TOOLS = { drill: "The Drill", rain: "The Rain Window" } as const;
type Held = ReturnType<typeof readLab>;
const Drill = lazy(() => import("./drill").then(module => ({ default: module.Drill }))), RainWindow = lazy(() => import("./rain").then(module => ({ default: module.RainWindow })));

export function FieldLab({ first, files }: { first: Held; files: DrillFiles }) {
  const [held, setHeld] = useState(first), [turn, setTurn] = useState(0), [live, setLive] = useState(false), [note, setNote] = useState(""), { tool } = held;
  useEffect(() => {
    const hold = (next: Held) => { setHeld(next); setTurn(old => old + 1); };
    const timer = setTimeout(() => {
      setLive(true); const saved = new URLSearchParams(location.search).get("investigation"); if (!saved) return;
      // An entry kept in the notebook on this device opens its place or months again, with the answer hidden.
      Promise.all([import("../labs/notebook.mjs"), import("../labs/investigation-state.mjs")]).then(([book, checks]) => {
        const entry = book.getLocalInvestigation(saved); if (!entry || entry.workspace !== "field-lab") { setNote("That entry is not in the notebook on this device."); return; }
        const state = checks.validateInvestigationState("field-lab", entry.state) as unknown as Parameters<typeof labSearch>[0];
        if (!book.sourceBindingsMatch(entry.sourceBindings, checks.currentSourceBindings("field-lab", state))) setNote("The records behind this entry have been updated since you kept it, so the answer may differ.");
        history.replaceState(null, "", `${location.pathname}${labSearch(state)}`); hold(readLab(labSearch(state)));
      }).catch(() => setNote("The notebook on this device could not be read."));
    });
    const back = () => hold(readLab(location.search)); addEventListener("popstate", back); return () => { clearTimeout(timer); removeEventListener("popstate", back); };
  }, []);
  const take = (next: Instrument | null) => { if (next === tool) return; setNote(""); history.pushState(null, "", next ? `${location.pathname}?tool=${next}` : location.pathname); setHeld(readLab(next ? `?tool=${next}` : "")); setTurn(turn + 1); };
  const waiting = <p className={styles.loading}>Getting the instrument ready</p>;
  return <div className={styles.lab}>
    <nav className={styles.bar} aria-label="Field Lab">{tool ? <button type="button" className={styles.back} onClick={() => take(null)}>← Field Lab</button> : <Link href="/science" className={styles.back}>← Science</Link>}
      {tool ? <div className={styles.tools} role="group" aria-label="Instruments">{(Object.keys(TOOLS) as Instrument[]).map(id => <button key={id} type="button" aria-pressed={tool === id} onClick={() => take(id)}>{TOOLS[id]}</button>)}</div> : <Link href="/all-pages" className={styles.back}>All pages</Link>}</nav>
    {!tool ? <Front onTake={take} /> : live ? <Suspense fallback={waiting}>{tool === "drill" ? <Drill key={turn} {...files} start={held.state?.tool === "drill" ? held.state.at : null} /> : <RainWindow key={turn} start={held.state?.tool === "rain" ? held.state : null} />}</Suspense> : waiting}
    {note && <p className={styles.note} role="status">{note} <button type="button" onClick={() => setNote("")}>Close</button></p>}
    <noscript><p className={styles.loading}>The Field Lab needs JavaScript. The same records are on the dataset pages.</p></noscript>
  </div>;
}
