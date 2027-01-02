"use client";

// What the Field Kit's experiments share: the saved measurements, the list of towns, and the page to take outside.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import kansas from "../arrive/kansas.generated.json";
import { loadKit, saveKit, townOf, townsIn, type Kit } from "./kit-store";
import own from "./kit.module.css";

/** The kit as saved on this device, and a way to change it. `lost` is true when this browser won't keep it. */
export function useKit() {
  const [kit, setKit] = useState(loadKit), [lost, setLost] = useState(false);
  return { kit, lost, change: (next: Partial<Kit>) => { const all = { ...kit, ...next }; setKit(all); setLost(!saveKit(all)); } };
}
const COUNTIES = [...kansas.counties].sort((a, b) => a.name.localeCompare(b.name));
/** The county comes first, then the nearest town in it. Nothing asks the device where it is. */
export function PlaceList({ held, why, onPick, onClose }: { held: string | null; why: string; onPick: (town: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), start = townOf(held), [county, setCounty] = useState(start?.county ?? ""), [town, setTown] = useState(start?.id ?? ""), towns = county ? townsIn(county) : [];
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={own.sheet} aria-label="Where are you?" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}><form method="dialog" onSubmit={event => { event.preventDefault(); if (town) onPick(town); }}>
    <h2>Where are you?</h2><p>{why} This stays on your device.</p>
    <label>County <select value={county} onChange={event => { setCounty(event.target.value); setTown(townsIn(event.target.value)[0]?.id ?? ""); }}><option value="" disabled>Choose a county</option>{COUNTIES.map(item => <option key={item.fips} value={item.fips}>{item.name.replace(/ County$/, "")}</option>)}</select></label>
    <label>Nearest town <select value={town} disabled={!county} onChange={event => setTown(event.target.value)}>{!county && <option value="">Choose a county first</option>}{towns.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <div className={own.row}><button type="submit" className={own.use} disabled={!town}>Use this place</button><button type="button" onClick={() => dialog.current?.close()}>Close</button></div>
  </form></dialog>;
}
/** One black-and-white page for outdoors. It is only on paper: the screen never shows it. */
export function PaperSheet({ title, guess, steps, columns, ask, care }: { title: string; guess: string; steps: readonly string[]; columns: readonly string[]; ask: string; care: string }) {
  return createPortal(<section className={own.paper} aria-hidden="true">
    <p>The Field Lab, kansasfrontiermatrix.com/field-lab</p><h1>{title}</h1><p><b>My guess:</b> {guess}</p><p><b>{care}</b></p><ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
    <table><thead><tr><th>Try</th>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>{[1, 2, 3].map(row => <tr key={row}><td>{row}</td>{columns.map(column => <td key={column} />)}</tr>)}</tbody></table><p><b>Talk about it:</b> {ask}</p>
  </section>, document.body);
}
