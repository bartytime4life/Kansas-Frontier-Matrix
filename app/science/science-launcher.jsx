"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SCIENCE_YEARS, scienceContextLabel, scienceContextHandoff } from "./science-handoff.mjs";
import { directoryEntryPath, directoryLocation, directoryPlacePath, searchScienceDirectory, readDirectorySelection, readDirectoryPlace } from "./science-directory.mjs";
import { compareAddress } from '../compare/compare-address.mjs';
import { labsAddress } from './labs-address.mjs';
import { libraryAddress } from '../data-library/library-address.mjs';
import styles from "./science.module.css";
import { Notice } from "../notice";

export function SciencePlaceChooser({ entry, matchedPlaces, query, topic = '', year, context, rememberedPlace, navigation = 0, onRemember }) {
  const scope = JSON.stringify([entry.id, query, topic, rememberedPlace ?? '', navigation]);
  const [choice, setChoice] = useState({ scope, id: null });
  // Forget the previous view before committing a new one. Returning to the
  // same query must not resurrect a choice that was never explicitly opened.
  const currentChoice = choice.scope === scope ? choice.id : null;
  if (choice.scope !== scope) setChoice({ scope, id: null });
  const remembered = readDirectoryPlace(rememberedPlace);
  const chosen = currentChoice !== null ? currentChoice : remembered?.toolId === entry.id ? remembered.id : matchedPlaces.length === 1 ? matchedPlaces[0].id : '';
  const place = entry.places.find(item => item.id === chosen);
  let href = null;
  if (place) { try { href = directoryPlacePath(entry,place.id,year,context); } catch { /* Never construct a substitute destination. */ } }
  const hint = `science-place-${entry.id}`;
  return <details className={styles.placeChooser} open={place || matchedPlaces.length ? true : undefined}>
    <summary>Open at a place</summary>
    <label>{entry.places.length} places have records<select value={place?.id ?? ''} aria-label={`Covered place for ${entry.label}`} aria-describedby={hint}
      onChange={event => setChoice({ scope, id: event.target.value })}>
      <option value="">Choose a place</option>
      {entry.places.map(item => <option key={item.id} value={item.id}>{item.name} · {item.id}</option>)}
    </select></label>
    <p id={hint}>{place ? `${place.kind}: ${place.name}.` : matchedPlaces.length > 1 ? `${matchedPlaces.length} places match. Choose one.` : 'Only places with records are listed.'}</p>
    {href && <Link href={compareAddress(href)} prefetch={false} onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && !(event.button > 0)) onRemember?.(`${entry.id}:${place.id}`); }} aria-describedby={hint} aria-label={`Open ${entry.label} at ${place.name}`}>Open {place.name} <span aria-hidden="true">→</span></Link>}
    {place && !href && <p role="status">That place cannot be opened from here. Choose another, or open the lab.</p>}
  </details>;
}

// The server renders empty controls. Only a non-default, supported choice
// can be distinguished from an untouched field before handlers attach.
function earlyFilters(query, topic, year, topics) {
  const patch = {};
  if (query) patch.query = query.slice(0, 120);
  if (topics.includes(topic)) patch.topic = topic;
  if (SCIENCE_YEARS.some(value => String(value) === year)) patch.year = year;
  return patch;
}

export default function ScienceLauncher({ entries }) {
  const [selection, setSelection] = useState({ query: "", topic: "", year: "" });
  const [navigation, setNavigation] = useState(0);
  const { query, topic, year, context = "", place = "" } = selection;
  const finder = useRef(null);
  const topicInput = useRef(null);
  const yearInput = useRef(null);
  const initialized = useRef(false);
  const topics = useMemo(() => [...new Set(entries.map(entry => entry.topic))], [entries]);
  const results = useMemo(() => searchScienceDirectory(entries, query, topic), [entries, query, topic]);
  const restore = useEffectEvent(() => {
    initialized.current = true;
    setSelection(readDirectorySelection(window.location.search, topics));
    setNavigation(value => value + 1);
  });
  const start = useEffectEvent(() => {
    if (initialized.current) return;
    const incoming = readDirectorySelection(window.location.search, topics);
    const early = earlyFilters(finder.current?.value, topicInput.current?.value, yearInput.current?.value, topics);
    if (Object.keys(early).some(key => early[key] !== incoming[key])) change(early);
    else restore();
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    // A route refresh can replace entries during Back. Keep the pending
    // traversal alive and read the latest topics when its callback runs.
    let timer = setTimeout(start, 0);
    // The browser restores form controls after popstate. Reapply the saved URL
    // once that traversal settles, including same-page section navigation.
    const restoreAfterTraversal = () => { clearTimeout(timer); timer = setTimeout(restore, 0); };
    const restoreFromCache = event => { if (event.persisted) restoreAfterTraversal(); };
    window.addEventListener("popstate", restoreAfterTraversal);
    window.addEventListener("hashchange", restoreAfterTraversal);
    window.addEventListener("pageshow", restoreFromCache);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("popstate", restoreAfterTraversal);
      window.removeEventListener("hashchange", restoreAfterTraversal);
      window.removeEventListener("pageshow", restoreFromCache);
    };
  }, []);
  function change(patch) {
    // A handler can fire before the startup timer. Keep other native edits
    // but give this event precedence, including an explicit empty selection.
    const starting = !initialized.current && typeof window !== "undefined";
    const current = starting ? readDirectorySelection(window.location.search, topics) : selection;
    if (starting) {
      const early = earlyFilters(finder.current?.value, topicInput.current?.value, yearInput.current?.value, topics);
      patch = { ...early, ...patch };
    }
    const filtersChanged = (Object.hasOwn(patch, 'query') && patch.query !== current.query)
      || (Object.hasOwn(patch, 'topic') && patch.topic !== current.topic);
    const next = { ...current, ...patch, ...(filtersChanged ? { place: '' } : {}) };
    initialized.current = true;
    setSelection(next);
    try { window.history.replaceState(window.history.state, "", directoryLocation(window.location.search, window.location.hash, next)); }
    catch { /* Filters still work when history is unavailable. */ }
  }
  function clear() {
    change({ query: "", topic: "", year: "", context: "", place: "" });
    finder.current?.focus();
  }

  return <section className={styles.directory} id="find-a-lab" aria-labelledby="science-launcher-heading">
    <h2 id="science-launcher-heading">Find a lab</h2>
    <div className={styles.filters}>
      <label>Search labs<input ref={finder} type="search" value={query} maxLength={120} onChange={event => change({ query: event.target.value.slice(0, 120) })} placeholder="Try Wichita rain, Finney drought, or NASA" aria-describedby="science-results-summary" /></label>
      <label>Topic<select ref={topicInput} value={topic} onChange={event => change({ topic: event.target.value })}><option value="">All topics</option>{topics.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Starting year<select ref={yearInput} value={year} onChange={event => change({ year: event.target.value })} aria-describedby="science-year-hint"><option value="">{context ? 'Same as before' : 'Default year'}</option>{SCIENCE_YEARS.map(option => <option key={option}>{option}</option>)}</select></label>
    </div>
    {context && <p className={`kfm-small ${styles.filterHint}`} role="status">Continuing from {scienceContextLabel(context)}. Labs with records there open at the same place and time. Clear filters to start fresh.</p>}
    <div className={styles.resultsHeader}>
      <p id="science-results-summary" role="status" aria-atomic="true"><strong>{String(results.length)} {results.length === 1 ? "result" : "results"}</strong>{topic && " · " + topic}{year && " · Starting year " + year}</p>
      {(query || topic || year || context || place) && <button type="button" onClick={clear}>Clear filters</button>}
    </div>
    {results.length ? <ul className={styles.cards}>{results.map(({entry,matchedPlaces}) => {
      const continuation = context && entry.native ? scienceContextHandoff(context, entry.id, year ? Number(year) : undefined) : null;
      return <li key={entry.id}>
      <article>
        <p className={styles.cardType}><span>{entry.kind}</span>{entry.topic}</p>
        <h3><Link href={libraryAddress(labsAddress(compareAddress(continuation?.href ?? directoryEntryPath(entry, year ? Number(year) : null))))} aria-describedby={continuation ? `science-next-${entry.id}` : undefined} prefetch={false}>{entry.label} <span aria-hidden="true">→</span></Link></h3>
        <p className={styles.cardQuestion}>{entry.question}</p>
        {continuation && <p className={`kfm-small ${styles.filterHint}`} id={`science-next-${entry.id}`}>{continuation.note}</p>}
        <p className={styles.cardEvidence}>{entry.coverage}. {entry.source}.</p>
        {!!entry.places?.length && <SciencePlaceChooser entry={entry} matchedPlaces={matchedPlaces} query={query} topic={topic} year={year ? Number(year) : null} context={context} rememberedPlace={place} navigation={navigation} onRemember={value => change({ place: value })} />}
      </article>
    </li>; })}</ul> : <Notice kind="empty" title="No labs match these filters" actions={<><button type="button" onClick={clear}>Show all labs</button><Link href="/science?show=sources" prefetch={false}>Map sources</Link><Link href="/data-library" prefetch={false}>Original records</Link></>}>Try another word, or change the topic. You can search by lab, subject, source or place.</Notice>}
    <p id="science-year-hint" className={`kfm-small ${styles.filterHint}`}>The year sets where dated labs start. The others keep their own dates. Looking for original records? <Link href="/data-library" prefetch={false}>Open the data library</Link></p>
  </section>;
}
