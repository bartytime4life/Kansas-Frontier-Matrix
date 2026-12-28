"use client";

// The Field Lab: one instrument at a time, each loaded only when it is picked up.
import { lazy, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import type { DrillFiles } from "./drill";
import styles from "./field-lab.module.css";

const TOOLS = { drill: "The Drill", rain: "The Rain Window" } as const;
export type Tool = keyof typeof TOOLS;
const Drill = lazy(() => import("./drill").then(module => ({ default: module.Drill }))), RainWindow = lazy(() => import("./rain").then(module => ({ default: module.RainWindow })));

export function FieldLab({ tool: first, at, files }: { tool: Tool; at: readonly [number, number] | null; files: DrillFiles }) {
  const [tool, setTool] = useState(first), [live, setLive] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setLive(true)); return () => clearTimeout(timer); }, []);
  const take = (next: Tool) => { setTool(next); history.replaceState(null, "", next === "drill" ? location.pathname : `${location.pathname}?tool=${next}`); };
  return <div className={styles.lab}>
    <nav className={styles.bar} aria-label="Field Lab"><Link href="/science" className={styles.back}>← Science</Link>
      <div className={styles.tools} role="group" aria-label="Instruments">{(Object.keys(TOOLS) as Tool[]).map(id => <button key={id} type="button" aria-pressed={tool === id} onClick={() => take(id)}>{TOOLS[id]}</button>)}</div></nav>
    {live ? <Suspense fallback={<p className={styles.loading}>Getting the instrument ready</p>}>{tool === "drill" ? <Drill {...files} start={first === "drill" ? at : null} /> : <RainWindow />}</Suspense> : <p className={styles.loading}>Getting the instrument ready</p>}
    <noscript><p className={styles.loading}>The Field Lab needs JavaScript. The same records are on the dataset pages.</p></noscript>
  </div>;
}
