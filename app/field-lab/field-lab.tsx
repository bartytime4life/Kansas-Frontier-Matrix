"use client";

// The Field Lab: a front screen, then one instrument at a time, each loaded only when it is picked up.
import { lazy, Suspense, useEffect, useState } from "react";
import type { DrillFiles } from "./drill";
import { Front, type Instrument } from "./front";
import { isKit, labSearch, placeState, readLab } from "./lab-state.mjs";
import { middleOf, type Goal } from "./next-step";
import styles from "./field-lab.module.css";
import { SiteMenu } from "../site-menu";

const TOOLS = { drill: "The Drill", rain: "The Rain Window", microscope: "The Microscope", seismograph: "The Seismograph", river: "The River Gauge", storms: "The Storm Counter", loom: "The Loom" } as const;
/** The Field Kit: two experiments done outdoors. */
const KIT = { shadow: "The Shadow Stick", stars: "The Star Count" } as const;
type Held = ReturnType<typeof readLab>;
const Drill = lazy(() => import("./drill").then(module => ({ default: module.Drill }))), RainWindow = lazy(() => import("./rain").then(module => ({ default: module.RainWindow })));
const Microscope = lazy(() => import("./microscope").then(module => ({ default: module.Microscope }))), Seismograph = lazy(() => import("./seismograph").then(module => ({ default: module.Seismograph })));
const RiverGauge = lazy(() => import("./river").then(module => ({ default: module.RiverGauge }))), StormCounter = lazy(() => import("./storms").then(module => ({ default: module.StormCounter })));
const ShadowStick = lazy(() => import("./shadow").then(module => ({ default: module.ShadowStick }))), StarCount = lazy(() => import("./stars").then(module => ({ default: module.StarCount })));
const Loom = lazy(() => import("./loom").then(module => ({ default: module.Loom })));

export function FieldLab({ first, files }: { first: Held; files: DrillFiles }) {
  const [held, setHeld] = useState(first), [turn, setTurn] = useState(0), [live, setLive] = useState(false), [note, setNote] = useState(""), { tool } = held;
  useEffect(() => {
    const hold = (next: Held) => { setHeld(next); setTurn(old => old + 1); };
    const timer = setTimeout(() => {
      setLive(true); const saved = new URLSearchParams(location.search).get("investigation"); if (!saved) return;
      // An entry kept in the notebook on this device opens the same test again, with the answer hidden.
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
  /** Follows an answer to its next step, set up and waiting for a guess. */
  const follow = (goal: Goal) => { const middle = "county" in goal ? middleOf(files.map, goal.county) : null, search = "county" in goal ? middle ? labSearch(placeState(...middle)) : "?tool=drill" : labSearch(goal); setNote(""); history.pushState(null, "", `${location.pathname}${search}`); setHeld(readLab(search)); setTurn(turn + 1); };
  const waiting = <p className={styles.loading}>Getting the instrument ready</p>;
  const instrument = () => {
    const { state } = held; switch (tool) {
      case "drill": return <Drill key={turn} {...files} start={state?.tool === "drill" && "at" in state ? state.at : null} further={state?.tool === "drill" && "at" in state ? state.deep === "named" ? "named" : state.deep ? "deep" : state.land ? "land" : null : null} mine={state?.tool === "drill" && "mine" in state ? state.mine : null} onNext={follow} />;
      case "rain": return <RainWindow key={turn} start={state?.tool === "rain" ? state : null} onNext={follow} />;
      case "microscope": return <Microscope key={turn} start={state?.tool === "microscope" ? state : null} onNext={follow} />;
      case "seismograph": return <Seismograph key={turn} start={state?.tool === "seismograph" ? state.size : null} onNext={follow} />;
      case "river": return <RiverGauge key={turn} start={state?.tool === "river" ? state.gauge : null} onNext={follow} />;
      case "storms": return <StormCounter key={turn} onNext={follow} />;
      case "shadow": return <ShadowStick key={turn} map={files.map} ground={files.ground} onNext={follow} />;
      case "stars": return <StarCount key={turn} onNext={follow} />;
      default: return <Loom key={turn} start={state?.tool === "loom" ? "spool" in state ? "towns" : state : null} onNext={follow} />;
    }
  };
  return <div className={styles.lab}>
    <nav className={styles.bar} aria-label="Field Lab"><div className={styles.lead}><SiteMenu small />{tool && <button type="button" className={styles.back} aria-label="Back to the Field Lab" onClick={() => take(null)}>←<span> Field Lab</span></button>}</div>
      {tool && <div className={styles.tools} role="group" aria-label={isKit(tool) ? "The Field Kit" : "Instruments"}>{(Object.entries(isKit(tool) ? KIT : TOOLS) as [Instrument, string][]).map(([id, name]) => <button key={id} type="button" aria-pressed={tool === id} onClick={() => take(id)}>{name}</button>)}</div>}</nav>
    {!tool ? <Front onTake={take} /> : live ? <Suspense fallback={waiting}>{instrument()}</Suspense> : waiting}
    {note && <p className={styles.note} role="status">{note} <button type="button" onClick={() => setNote("")}>Close</button></p>}
    <noscript><p className={styles.loading}>The Field Lab needs JavaScript. The same records are on the dataset pages.</p></noscript>
  </div>;
}
