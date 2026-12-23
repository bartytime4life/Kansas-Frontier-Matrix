"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { answered, archiveHref, EMPTY_WORK, isDone, MAX_LINE, nextLine, parseLog, picture, shapes, skipLine, STORAGE_KEY, suggestPage, typeLine, workFile, type FieldNoteLog, type FieldNotePage, type LineShape, type PageWork } from "../field-notes";
import styles from "./field-notes.module.css";

// Work lives in localStorage. Where the browser blocks storage or it is full, it lasts until the page is closed.
let blocked: string | null = null;
const listeners = new Set<() => void>();
const readLog = () => { if (blocked !== null) return blocked; try { return window.localStorage.getItem(STORAGE_KEY); } catch { return null; } };
const noLog = () => null;
function writeLog(log: FieldNoteLog) {
  const raw = JSON.stringify(log);
  try { window.localStorage.setItem(STORAGE_KEY, raw); blocked = null; } catch { blocked = raw; }
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener); window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

/** The strip of the page around one line, with the line itself outlined. */
function LineView({ page, shape }: { page: FieldNotePage; shape: LineShape }) {
  const xs = shape.boundary.map(([x]) => x), ys = shape.boundary.map(([, y]) => y);
  const left = Math.max(0, Math.min(...xs) - 30), top = Math.max(0, Math.min(...ys) - 45);
  const width = Math.max(520, Math.min(page.width, Math.max(...xs) + 30) - left), height = Math.min(page.height, Math.max(...ys) + 45) - top;
  return <svg className={styles.line} viewBox={`${left} ${top} ${width} ${height}`} role="img" aria-label="The line to type, outlined on the page">
    <image href={picture(page)} width={page.width} height={page.height} />
    <polygon points={shape.boundary.map(point => point.join(",")).join(" ")} />
  </svg>;
}

function PageDesk({ page, work, onChange, onLeave }: { page: FieldNotePage; work: PageWork; onChange: (work: PageWork) => void; onLeave: () => void }) {
  const [lines, setLines] = useState<readonly LineShape[] | null>(null), [failed, setFailed] = useState(false);
  const [line, setLine] = useState(() => nextLine(page, work) ?? 0), [text, setText] = useState(work.lines[line] ?? "");
  const box = useRef<HTMLInputElement>(null), heading = useRef<HTMLHeadingElement>(null), moved = useRef(false);

  useEffect(() => {
    const stop = new AbortController();
    fetch(shapes(page), { signal: stop.signal }).then(reply => { if (!reply.ok) throw new Error(String(reply.status)); return reply.json(); }).then(setLines).catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [page]);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (moved.current) { moved.current = false; box.current?.focus(); } }, [line]);

  const go = (to: number, from: PageWork = work) => { moved.current = true; setLine(to); setText(from.lines[to] ?? ""); };
  const keep = (next: PageWork) => { onChange(next); go(nextLine(page, next, line) ?? line, next); };
  const submit = (event: FormEvent) => { event.preventDefault(); if (text.trim()) keep(typeLine(work, line, text)); };
  const add = (mark: string) => {
    const input = box.current, at = input?.selectionStart ?? text.length, end = input?.selectionEnd ?? at;
    setText((text.slice(0, at) + mark + text.slice(end)).slice(0, MAX_LINE)); input?.focus();
  };
  const done = isDone(page, work), saved = work.lines[line], skipped = work.skipped.includes(line);

  return <section className={styles.desk}>
    <h2 ref={heading} tabIndex={-1}>{page.volume}, {page.side} page</h2>
    <p>{answered(work)} of {page.lines} lines done. <a href={archiveHref(page)}>See the scan at the National Archives</a></p>
    {failed ? <p role="alert">This page could not load. Check your connection and open it again.</p>
      : !lines ? <p role="status">Loading the page…</p>
      : <form onSubmit={submit}>
        <LineView page={page} shape={lines[line]} />
        <label className={styles.type}><span>Line {line + 1} of {page.lines}{saved ? ", typed" : skipped ? ", marked as no writing" : ""}</span>
          <input ref={box} value={text} maxLength={MAX_LINE} onChange={event => setText(event.target.value)} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} /></label>
        <div className={styles.marks}>{[["°", "Add a degree sign"], ["′", "Add a minute mark"], ["½", "Add one half"], ["[?]", "Add a mark for a word you can't read"]].map(([mark, label]) => <button key={mark} type="button" aria-label={label} onClick={() => add(mark)}>{mark}</button>)}</div>
        <div className={styles.actions}>
          <button type="submit" className={styles.main} disabled={!text.trim()}>Save line</button>
          <button type="button" onClick={() => keep(skipLine(work, line))}>No writing here</button>
          <button type="button" disabled={line === 0} onClick={() => go(line - 1)}>Previous line</button>
          <button type="button" disabled={line === page.lines - 1} onClick={() => go(line + 1)}>Next line</button>
        </div>
      </form>}
    <label className={styles.check}><input type="checkbox" checked={work.sensitive} onChange={event => onChange({ ...work, sensitive: event.target.checked })} /><span> This page mentions graves, a burial ground or a village</span></label>
    {done && <p role="status" className={styles.done}>Page finished. Thank you. Save your file below, or read another page.</p>}
    <div className={styles.actions}><button type="button" onClick={onLeave}>{done ? "Choose another page" : "Stop here and choose another page"}</button></div>
    {lines && <details className={styles.whole}><summary>See the whole page</summary>
      <svg viewBox={`0 0 ${page.width} ${page.height}`} role="img" aria-label="The whole page, with the current line outlined"><image href={picture(page)} width={page.width} height={page.height} /><polygon points={lines[line].boundary.map(point => point.join(",")).join(" ")} /></svg>
    </details>}
  </section>;
}

export function FieldNotesDesk({ pages }: { pages: readonly FieldNotePage[] }) {
  const raw = useSyncExternalStore(subscribe, readLog, noLog);
  const log = useMemo(() => parseLog(raw, pages), [raw, pages]);
  const [open, setOpen] = useState<string | null>(null), [agreed, setAgreed] = useState(false);
  const page = pages.find(item => item.id === open), started = pages.filter(item => log.pages[item.id]);
  const finished = started.filter(item => isDone(item, log.pages[item.id])).length;
  // A page marked sensitive is worth sending unfinished, so that it can be held.
  const flagged = started.some(item => log.pages[item.id]?.sensitive && !isDone(item, log.pages[item.id]));
  const change = useCallback((id: string, work: PageWork) => writeLog({ ...log, pages: { ...log.pages, [id]: work } }), [log]);
  const surprise = () => { const next = suggestPage(pages, log, Math.random()); if (next) setOpen(next.id); };
  const download = () => {
    // A random label, so two files from one person are not counted as two readers.
    const reader = log.reader || crypto.randomUUID().slice(0, 8), now = new Date().toISOString();
    if (!log.reader) writeLog({ ...log, reader });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(workFile(pages, { ...log, reader }, now), null, 1)], { type: "application/json" }));
    link.download = `field-notes-${reader}-${now.slice(0, 10)}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  return <>
    {page ? <PageDesk key={page.id} page={page} work={log.pages[page.id] ?? EMPTY_WORK} onChange={work => change(page.id, work)} onLeave={() => setOpen(null)} />
      : <section className={styles.desk}>
        <h2>Choose a page</h2>
        <div className={styles.actions}><button type="button" className={styles.main} onClick={surprise}>Give me a page</button></div>
        {started.length > 0 && <><h3>Pages you started</h3><ul className={styles.pages}>{started.map(item => <li key={item.id}><button type="button" onClick={() => setOpen(item.id)}>{item.volume}, {item.side} page <small>{isDone(item, log.pages[item.id]) ? "finished" : `${answered(log.pages[item.id])} of ${item.lines} lines`}</small></button></li>)}</ul></>}
      </section>}
    <section className={styles.desk}>
      <h2>Send in your pages</h2>
      <p>{flagged ? "You marked a page that should be held. You don't have to finish it. Save the file, then email it to the address on Privacy and contact." : finished === 0 ? "Finish a page and you can save it as a file here." : `You have ${finished} finished ${finished === 1 ? "page" : "pages"}. Save the file, then email it to the address on Privacy and contact.`} <Link href="/privacy">Privacy and contact</Link></p>
      <label className={styles.type}><span>Name to credit (optional, will be public)</span><input value={log.writer} maxLength={80} autoComplete="off" onChange={event => writeLog({ ...log, writer: event.target.value })} /></label>
      <label className={styles.check}><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /><span> I typed this myself from the page, and anyone may use it freely (<a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>)</span></label>
      <div className={styles.actions}><button type="button" className={styles.main} disabled={!(finished || flagged) || !agreed} onClick={download}>Save my file</button></div>
    </section>
  </>;
}
