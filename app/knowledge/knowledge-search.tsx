"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { DatasetSearchEntry, DatasetSearchKind } from "../dataset-search";
import { readDatasetSearch } from "../dataset-search-read";
import { pagesFor } from "../site-pages";
import styles from "./knowledge.module.css";

const subscribeLocation = (changed: () => void) => {
  window.addEventListener("popstate", changed);
  return () => window.removeEventListener("popstate", changed);
};
const locationTerm = () => new URLSearchParams(window.location.search).get("term") ?? "";
const serverTerm = () => "";
const KIND_LABELS: Record<DatasetSearchKind, string> = { county: "County", dataset: "Dataset", topic: "County facts", place: "Place", water: "Rivers and watersheds", storm: "Storm", disaster: "Disaster declaration" };
const EXAMPLES = ["Sedgwick", "wheat Sumner", "tornado 1991", "Arkansas River", "ghost town"];
type State = "busy" | "ready" | "invalid" | "failed";

export function KansasKnowledge() {
  const term = useSyncExternalStore(subscribeLocation, locationTerm, serverTerm);
  return <KnowledgeSearch key={term} initialTerm={term} />;
}

function KnowledgeSearch({ initialTerm }: { initialTerm: string }) {
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initialTerm.slice(0, 80));
  const [request, setRequest] = useState({ term: initialTerm, offset: 0 });
  const [completed, setCompleted] = useState<{ request: typeof request; state: State } | null>(null);
  const [found, setFound] = useState<{ term: string; total: number; results: DatasetSearchEntry[] }>({ term: "", total: 0, results: [] });
  const state: State = completed?.request === request ? completed.state : "busy";
  const busy = state === "busy";
  useEffect(() => {
    const abort = new AbortController();
    readDatasetSearch(request.term, request.offset, abort.signal).then(result => {
      if (abort.signal.aborted) return;
      if (!("invalid" in result)) setFound(shown => ({ term: request.term, total: result.total, results: request.offset ? [...shown.results, ...result.results] : result.results }));
      setCompleted({ request, state: "invalid" in result ? "invalid" : "ready" });
    }).catch(() => { if (!abort.signal.aborted) setCompleted({ request, state: "failed" }); });
    return () => abort.abort();
  }, [request]);

  const search = (term: string) => {
    setQuery(term);
    // Keep the search in the address, so Back, reload and a sent link show the same results.
    window.history.replaceState(window.history.state, "", term ? `/knowledge?term=${encodeURIComponent(term)}` : "/knowledge");
    setRequest({ term, offset: 0 });
  };
  // While a later page loads, or if it fails, the results already found stay on screen.
  const shown = state === "ready" || request.offset > 0 ? found.results : [];
  const pages = pagesFor(request.term);
  const status = busy ? "Searching the datasets…"
    : state === "invalid" ? "The search is invalid. Use at most 80 characters."
    : state === "failed" ? "The search did not load. Your search is kept."
    : !found.total ? `Nothing in the approved datasets matches “${found.term}”. ${pages.length ? "The pages above may help." : "Try a county, town, river, crop or year."}`
    : !found.term ? `The ${found.total} datasets you can search`
    : `${found.total.toLocaleString("en-US")} ${found.total === 1 ? "match" : "matches"}${found.total > shown.length ? `, showing the first ${shown.length}` : ""}`;

  return <main className={`kfm-look ${styles.page}`}>
    <div className={styles.intro}><h1>Knowledge search</h1>
      <p>Search Kansas counties, towns, rivers, storms and more in the 17 public datasets approved for this site. Every result comes straight from a dataset, not from AI, and links to its source and data file. <Link href="/datasets">Download the datasets</Link></p></div>
    <form className={styles.search} role="search" action="/knowledge" onSubmit={event => { event.preventDefault(); search(query.trim()); }}>
      <label htmlFor="knowledge-term">Search the datasets</label>
      <div><input ref={searchInput} id="knowledge-term" name="term" type="search" maxLength={80} value={query} onChange={event => setQuery(event.target.value)} placeholder="County, town, river, crop or year" /><button type="submit" disabled={busy}>Search</button></div>
      <p className={styles.examples}>Try {EXAMPLES.map(example => <button key={example} type="button" onClick={() => search(example)}>{example}</button>)}</p>
    </form>
    {pages.length > 0 && <nav className={styles.pages} aria-label="Pages that match"><h2>Pages</h2><ul>{pages.map(page => <li key={page.href}><Link href={page.href}>{page.title}</Link><p>{page.about}</p></li>)}</ul></nav>}
    <section className={styles.results} aria-label="Search results" aria-busy={busy}>
      <p className={styles.release} role="status">{status}</p>
      {state === "failed" && <button type="button" onClick={() => { searchInput.current?.focus(); setRequest(current => ({ ...current })); }}>Retry search</button>}
      {shown.length > 0 && <div className={styles.cards}>{shown.map(row => <article key={row.id} className={styles.card}>
        <div className={styles.tags}><span>{KIND_LABELS[row.kind]}</span>{row.years && <span>{["county", "dataset", "topic"].includes(row.kind) ? `Dataset covers ${row.years}` : row.years}</span>}</div>
        <h2>{row.kind === "dataset" ? row.title : <Link href={row.href}>{row.title}</Link>}</h2>
        <p>{row.summary}</p><p className={styles.place}>{row.place}</p>
        <footer><span>Source: {row.sources.map((source, i) => <span key={source.url}>{i > 0 && "; "}<a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}<span aria-hidden="true"> ↗</span></a></span>)}</span>
          <details><summary>Data {row.files.length === 1 ? "file" : "files"} and checksum{row.files.length === 1 ? "" : "s"}</summary><p>{row.dataset} · {row.release}</p><ul>{row.files.map(file => <li key={file.href}><a href={file.href} download>{file.href.split("/").at(-1)}</a><small>{file.sha256}</small></li>)}</ul></details></footer>
      </article>)}</div>}
      {shown.length > 0 && state !== "failed" && found.total > shown.length && <button type="button" aria-disabled={busy} onClick={() => { if (!busy) setRequest({ term: found.term, offset: shown.length }); }}>Show more results</button>}
      {!busy && !shown.length && <nav aria-label="Other ways to explore Kansas"><p>You can also explore other sources.</p><Link href="/counties">County pages →</Link>{" · "}<Link href="/topics">Map subjects →</Link>{" · "}<Link href="/history/people-events">Historical source research →</Link><p>Map subjects and historical research have their own dates and limits, and are not part of this search.</p></nav>}
    </section>
  </main>;
}
