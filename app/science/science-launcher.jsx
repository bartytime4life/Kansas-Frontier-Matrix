"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SCIENCE_YEARS, scienceContextLabel, scienceContextHandoff } from "./science-handoff.mjs";
import { directoryEntryPath, directoryLocation, filterScienceDirectory, readDirectorySelection } from "./science-directory.mjs";
import styles from "./science.module.css";

export default function ScienceLauncher({ entries }) {
  const [selection, setSelection] = useState({ query: "", topic: "", year: "" });
  const { query, topic, year, context = "" } = selection;
  const finder = useRef(null);
  const edited = useRef(false);
  const topics = useMemo(() => [...new Set(entries.map(entry => entry.topic))], [entries]);
  const results = useMemo(() => filterScienceDirectory(entries, query, topic), [entries, query, topic]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const restore = () => setSelection(readDirectorySelection(window.location.search, topics));
    // Match server markup first; do not replace input typed before hydration settles.
    const timer = setTimeout(() => { if (!edited.current) restore(); }, 0);
    window.addEventListener("popstate", restore);
    return () => { clearTimeout(timer); window.removeEventListener("popstate", restore); };
  }, [topics]);
  function change(patch) {
    // A visitor can type before URL restoration runs. Merge that first edit
    // with the validated incoming context instead of silently clearing it.
    const current = !edited.current && typeof window !== "undefined" ? readDirectorySelection(window.location.search, topics) : selection;
    const next = { ...current, ...patch };
    edited.current = true;
    setSelection(next);
    try { window.history.replaceState(window.history.state, "", directoryLocation(window.location.search, window.location.hash, next)); }
    catch { /* Filters still work when history is unavailable. */ }
  }
  function clear() {
    change({ query: "", topic: "", year: "", context: "" });
    finder.current?.focus();
  }

  return <section className={styles.directory} id="find-a-lab" aria-labelledby="science-launcher-heading">
    <h2 id="science-launcher-heading">Find a lab or report</h2>
    <p className={styles.directoryIntro}>Search a question or source, then check the coverage on each card. Looking for original records? <Link href="/data-library" prefetch={false}>Browse the archive →</Link></p>
    <div className={styles.filters}>
      <label>Search Science &amp; Labs<input ref={finder} type="search" value={query} maxLength={120} onChange={event => change({ query: event.target.value.slice(0, 120) })} placeholder="Try drought, river flow, or NASA" aria-describedby="science-results-summary" /></label>
      <label>Topic<select value={topic} onChange={event => change({ topic: event.target.value })}><option value="">All topics</option>{topics.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Starting year<select value={year} onChange={event => change({ year: event.target.value })} aria-describedby="science-year-hint"><option value="">{context ? 'From current investigation' : 'Default year'}</option>{SCIENCE_YEARS.map(option => <option key={option}>{option}</option>)}</select></label>
    </div>
    <p id="science-year-hint" className={styles.filterHint}>The year opens dated labs and year comparison at that starting point. Other workspaces keep their own time controls.</p>
    {context && <p className={styles.filterHint} role="status">Continuing from {scienceContextLabel(context)}. Native labs retain supported area and calendar selectors; coverage differs. Clear filters to start without this context.</p>}
    <div className={styles.resultsHeader}>
      <p id="science-results-summary" role="status" aria-atomic="true"><strong>{String(results.length)} {results.length === 1 ? "result" : "results"}</strong>{topic && " · " + topic}{year && " · Starting year " + year}</p>
      {(query || topic || year || context) && <button type="button" onClick={clear}>Clear filters</button>}
    </div>
    {results.length ? <ul className={styles.cards}>{results.map(entry => {
      const continuation = context && entry.native ? scienceContextHandoff(context, entry.id, year ? Number(year) : undefined) : null;
      return <li key={entry.id}>
      <article>
        <p className={styles.cardType}><span>{entry.kind}</span>{entry.topic}</p>
        <h3><Link href={continuation?.href ?? directoryEntryPath(entry, year ? Number(year) : null)} aria-describedby={continuation ? `science-next-${entry.id}` : undefined} prefetch={false}>{entry.label} <span aria-hidden="true">→</span></Link></h3>
        <p className={styles.cardQuestion}>{entry.question}</p>
        {continuation && <p className={styles.filterHint} id={`science-next-${entry.id}`}>{continuation.note}</p>}
        <dl className={styles.cardEvidence}><div><dt>Coverage</dt><dd>{entry.coverage}</dd></div><div><dt>Source</dt><dd>{entry.source}</dd></div></dl>
      </article>
    </li>; })}</ul> : <div className={styles.empty}><h3>No labs match these filters</h3><p>Try another word or change the topic. Search checks the beginning of words in titles, subjects, and source names.</p><div><button type="button" onClick={clear}>Show all labs</button><Link href="/research" prefetch={false}>Explore data sources →</Link><Link href="/data-library" prefetch={false}>Browse original records →</Link></div></div>}
  </section>;
}
