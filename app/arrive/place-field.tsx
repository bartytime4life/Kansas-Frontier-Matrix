"use client";

// The box that finds a county or a town. On the model it also offers the last county chosen in this browser.
import { useEffect, useId, useMemo, useState } from "react";
import { findPlaces, type Choice, type Town } from "../arrive-model";
import styles from "./model.module.css";

type Props = { ref?: React.RefObject<HTMLInputElement | null>; label: string; counties: readonly { fips: string; name: string; slug: string }[]; towns: readonly Town[]; last?: string | null; without?: string | null; onPick: (choice: Choice) => void };
export function PlaceField({ ref, label, counties, towns, last = null, without = null, onPick }: Props) {
  const [words, setWords] = useState(""), [at, setAt] = useState(0), [open, setOpen] = useState(false), id = useId(), before = counties.find(item => item.fips === last);
  const found = useMemo(() => (words.trim() ? findPlaces(words, counties, towns) : before ? [{ fips: before.fips, county: before.name, town: null }] : []).filter(choice => choice.fips !== without), [words, counties, towns, before, without]);
  const none = open && words.trim() !== "" && !found.length, shown = open && found.length > 0, here = Math.min(at, found.length - 1);
  const choose = (choice: Choice | undefined) => { if (choice) { setOpen(false); setWords(""); onPick(choice); } };
  // Words typed before the page was ready are kept. Sent that early, they go to the site's search.
  useEffect(() => { const early = ref?.current?.value; if (early) { setWords(early); setOpen(document.activeElement === ref?.current); } }, [ref]);
  return <form className={styles.place} role="search" action="/knowledge" onSubmit={event => { event.preventDefault(); setOpen(true); choose(found[here]); }}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13Zm5-1.500L20 20" /></svg>
    <input ref={ref} name="term" type="text" aria-label={label} placeholder={label === "Find a county or town" ? "County or town" : label} value={words} autoComplete="off" autoCapitalize="words" spellCheck={false} enterKeyHint="go"
      role="combobox" aria-expanded={shown} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={shown ? `${id}-${here}` : undefined}
      onChange={event => { setWords(event.target.value); setAt(0); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); if (found.length) setAt((here + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length); }
        else if (event.key === "Escape" && (open || words)) { event.stopPropagation(); setOpen(false); setWords(""); }
      }} />
    <ul id={`${id}-list`} role="listbox" aria-label="Matching places" hidden={!shown}>
      {found.map((choice, i) => <li key={`${choice.fips}-${choice.town}`} id={`${id}-${i}`} role="option" aria-selected={i === here} onPointerDown={event => event.preventDefault()} onClick={() => choose(choice)}>{choice.town ? <><b>{choice.town}</b> {choice.county}</> : <b>{choice.county}</b>}{!words.trim() && " Last time"}</li>)}
    </ul>
    <p role="status" className={none ? styles.none : styles.hidden}>{none ? "No Kansas county or town by that name." : ""}</p>
  </form>;
}
