"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { anyText, pageNumber, useKept } from "../../kept-in-address";
import { historyParagraphs, searchHistory, readHistoryText, OCR_PAGE_SIZE } from "../../history-reader-model";
import { BOOK_PARTS, BOOK_PERIODS, CHAPTERS, FRONT_ENDS, isProse, partName, partNumber, partOf, partPassages } from "../../history-chapters";
import s from "../../downloads/workspace.module.css";
import h from "../../history.module.css";
import SiteFooter from '../../site-footer';
import { PageTools } from "../../page-tools";
// Hold a screen of room while the text loads, so the page below it does not jump.
const LOADING_SPACE = { minHeight: "110vh" };
// With no page in the address, the reader shows a chapter. A page counts through the whole text, or through what a search found.
const CHAPTER_VIEW = -1;
export default function HistoryReader() {
  const heading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState(""), [error, setError] = useState(""), [query, setQuery] = useKept("find", "", anyText(120)), [page, setPage] = useKept("page", CHAPTER_VIEW, pageNumber, page => String(page + 1)), [chapter, setChapter] = useKept("chapter", 1, partNumber), [attempt, setAttempt] = useState(0);
  useEffect(() => { const controller = new AbortController(); fetch("/history/prentis-1909.txt", { signal: controller.signal }).then(readHistoryText).then(value => { if (!controller.signal.aborted) setText(value); }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load the text."); }); return () => controller.abort(); }, [attempt]);
  const paragraphs = useMemo(() => historyParagraphs(text), [text]);
  const results = useMemo(() => searchHistory(paragraphs, query), [paragraphs, query]);
  const searching = Boolean(query.trim()), whole = !searching && page !== CHAPTER_VIEW, part = BOOK_PARTS[chapter - 1];
  const reading = useMemo(() => partPassages(paragraphs, part), [paragraphs, part]);
  const pages = Math.max(1, Math.ceil(results.length / OCR_PAGE_SIZE)), current = Math.max(0, Math.min(page, pages - 1));
  const shown = searching || whole ? results.slice(current * OCR_PAGE_SIZE, (current + 1) * OCR_PAGE_SIZE) : reading;
  const open = (id: number, move = false) => {
    setQuery(""); setPage(CHAPTER_VIEW); setChapter(id);
    if (move) { heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: "start" }); }
  };
  const turn = (to: number) => { setPage(to); heading.current?.focus({ preventScroll: true }); heading.current?.scrollIntoView({ block: "start" }); };
  const turner = searching || whole
    ? <nav aria-label="Text pages"><button type="button" disabled={!current} onClick={() => turn(current - 1)}>Previous passages</button><button type="button" disabled={current + 1 >= pages} onClick={() => turn(current + 1)}>Next passages</button></nav>
    : <nav aria-label="Next and previous chapter"><button type="button" disabled={chapter === 1} onClick={() => open(chapter - 1, true)}>Previous chapter</button><button type="button" disabled={chapter === BOOK_PARTS.length} onClick={() => open(chapter + 1, true)}>Next chapter</button></nav>;
  return <main className={`kfm-look ${s.page}`}><div className={s.wrap} style={text || error ? undefined : LOADING_SPACE}><div className={h.reader}>
    <p className={s.eyebrow}>A schoolbook from 1909</p><h1>Prentis 1909 reader</h1><p>Read and search A History of Kansas, a 1909 school history by Noble L. Prentis.</p>
    <p className={s.alert} style={{ marginTop: 14 }}>This book is from 1909 and shows the views of its time. A machine read the pages, so some words are wrong. Check anything you quote against the scanned pages.</p>
    <div className={h.find}>
      <label className={h.pick}>Chapter<select value={searching || whole ? "" : chapter} onChange={event => open(Number(event.target.value))}>{(searching || whole) && <option value="" disabled>Choose a chapter</option>}{BOOK_PERIODS.map(({ period, parts }) => <optgroup key={period} label={period}>{parts.map(part => <option key={part.id} value={part.id}>{partName(part)}</option>)}</optgroup>)}</select></label>
      <label>Search the complete text<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(CHAPTER_VIEW); }} placeholder="Search a place, person or event…" /></label>
    </div>
    <div className={h.book}>
      <nav className={`kfm-own ${h.chapters}`} aria-label="Chapters">{BOOK_PERIODS.map(({ period, parts }) => <section key={period}><p>{period}</p><ol aria-label={period}>{parts.map(part => <li key={part.id}><button type="button" aria-current={!searching && !whole && part.id === chapter ? "true" : undefined} onClick={() => open(part.id, true)}><span aria-hidden="true">{part.id <= CHAPTERS ? part.id : ""}</span>{part.title}</button></li>)}</ol></section>)}</nav>
      <div>
        <h2 ref={heading} tabIndex={-1}>{searching ? "Search results" : whole ? "The whole text, as scanned" : partName(part)}</h2>
        <output aria-live="polite">{text ? searching || whole ? `${results.length.toLocaleString()} ${searching ? "matching" : "total"} passages · page ${current + 1} of ${pages}` : `${chapter <= CHAPTERS ? `Chapter ${chapter} of ${CHAPTERS} · ` : ""}${reading.length.toLocaleString()} passages` : error ? "Text unavailable" : "Loading the book…"}</output>
        {error && <p role="alert">{error} <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Retry loading</button></p>}
        {text && !shown.length && <p>No passages match all your search words. Try fewer words or a different spelling.</p>}
        {text && shown.length > 0 && <><article aria-label="Passages from the book">{shown.map(row => { const home = searching ? partOf(row.number) : undefined; return <section key={row.number}><small>Passage {row.number}</small>{home && <span className="kfm-own"><button type="button" className={h.home} onClick={() => open(home.id, true)}>{partName(home)}</button></span>}<p className={isProse(row.text) ? h.prose : undefined}>{row.text}</p></section>; })}</article>{turner}</>}
      </div>
    </div>
    <PageTools><a href="https://archive.org/details/historyofkansas00pren_0" target="_blank" rel="noreferrer">View scanned pages ↗</a><a href="/history/prentis-1909.txt" download>Save the full text (740 KB)</a><Link href="/?topic=history" prefetch={false}>History sources and tools</Link></PageTools>
    <p>Edited and revised by Henrietta V. Race · published by Caroline Prentis, Topeka.</p>
    {text && <details><summary>The front pages, as scanned</summary><p>The covers, title page, preface and contents. The machine could not read the covers, so the first lines are not words.</p><article aria-label="Front pages of the book">{paragraphs.slice(0, FRONT_ENDS).map(row => <p key={row.number} className={isProse(row.text) ? h.prose : undefined}>{row.text}</p>)}</article><button type="button" onClick={() => { setQuery(""); turn(0); }}>Page through the whole text</button></details>}
    <details><summary>Source and preservation</summary><p>Digitized copy contributed by the Library of Congress through Internet Archive. The archive records a 1909 publication and a statement that the Library of Congress is unaware of copyright restrictions. The text was read by a scanner and is shown as it was read, mistakes included. Chapter names are corrected from the book’s contents page. In a chapter, page numbers and the titles printed along the top of each page are left out. They are all in the full text. Downloads of the original PDF are available from History &amp; archives.</p><a href="/history/prentis-1909-provenance.json" download>Download the source details</a></details>
  </div></div><SiteFooter /></main>;
}
