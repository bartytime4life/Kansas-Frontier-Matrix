"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { anyText, pageNumber, useKept } from "../../kept-in-address";
import { historyParagraphs, searchHistory, readHistoryText, OCR_PAGE_SIZE } from "../../history-reader-model";
import s from "../../downloads/workspace.module.css";
import h from "../../history.module.css";
import SiteFooter from '../../site-footer';
import { PageTools } from "../../page-tools";
// Hold a screen of room while the text loads, so the page below it does not jump.
const LOADING_SPACE = { minHeight: "110vh" };
export default function HistoryReader() {
  const [text, setText] = useState(""), [error, setError] = useState(""), [query, setQuery] = useKept("find", "", anyText(120)), [page, setPage] = useKept("page", 0, pageNumber, page => String(page + 1)), [attempt, setAttempt] = useState(0);
  useEffect(() => { const controller = new AbortController(); fetch("/history/prentis-1909.txt", { signal: controller.signal }).then(readHistoryText).then(value => { if (!controller.signal.aborted) setText(value); }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load the text."); }); return () => controller.abort(); }, [attempt]);
  const paragraphs = useMemo(() => historyParagraphs(text), [text]);
  const results = useMemo(() => searchHistory(paragraphs, query), [paragraphs, query]);
  const pages = Math.max(1, Math.ceil(results.length / OCR_PAGE_SIZE)), current = Math.min(page, pages - 1);
  return <main className={`kfm-look ${s.page}`}><div className={s.wrap} style={text || error ? undefined : LOADING_SPACE}><div className={h.reader}>
    <p className={s.eyebrow}>A schoolbook from 1909</p><h1>Prentis 1909 reader</h1><p>Search and read A History of Kansas, a 1909 school history by Noble L. Prentis.</p><PageTools><a href="https://archive.org/details/historyofkansas00pren_0" target="_blank" rel="noreferrer">View scanned pages ↗</a><a href="/history/prentis-1909.txt" download>Save the full text (740 KB)</a><Link href="/?topic=history" prefetch={false}>History sources and tools</Link></PageTools><p>Edited and revised by Henrietta V. Race · published by Caroline Prentis, Topeka.</p>
    <p className={s.alert} style={{ marginBottom: 20 }}>This book is from 1909 and shows the views of its time. A machine read the pages, so some words are wrong. Check anything you quote against the scanned pages.</p>
    <label>Search the complete text<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} placeholder="Search a place, person or event…" /></label>
    <output aria-live="polite">{text ? `${results.length.toLocaleString()} ${query.trim() ? "matching" : "total"} passages · page ${current + 1} of ${pages}` : error ? "Text unavailable" : "Loading the book…"}</output>
    {error && <p role="alert">{error} <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Retry loading</button></p>}
    {text && !results.length && <p>No passages match all your search words. Try fewer words or a different spelling.</p>}
    {text && <><nav aria-label="Text pages"><button type="button" disabled={!current} onClick={() => setPage(current - 1)}>Previous passages</button><button type="button" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Next passages</button></nav><article aria-label="Passages from the book">{results.slice(current * OCR_PAGE_SIZE, (current + 1) * OCR_PAGE_SIZE).map(row => <section key={row.number}><small>Passage {row.number}</small><p>{row.text}</p></section>)}</article></>}
    <details><summary>Source and preservation</summary><p>Digitized copy contributed by the Library of Congress through Internet Archive. The archive records a 1909 publication and a statement that the Library of Congress is unaware of copyright restrictions. The text was read by a scanner and is shown unchanged, mistakes included. Downloads of the original PDF are available from History &amp; archives.</p><a href="/history/prentis-1909-provenance.json" download>Download the source details</a></details>
  </div></div><SiteFooter /></main>;
}
