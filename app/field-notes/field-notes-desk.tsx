"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { answered, archiveHref, EMPTY_WORK, isDone, MAX_LINE, nextLine, parseLog, picture, shapes, skipLine, STORAGE_KEY, suggestPage, typeLine, workFile, type FieldNoteLog, type FieldNotePage, type LineShape, type PageWork } from "../field-notes";
import { LabControls, LabOpening, LabPart, LabPicture, LabSay } from "../labs/lab-frame.jsx";
import { dateAfterKey } from "../labs/rows-over-time-model.mjs";
import styles from "./field-notes.module.css";

// Work lives in localStorage. Where the browser blocks storage or it is full, it lasts until the page is closed.
let blocked: string | null = null;
const listeners = new Set<() => void>();
const readLog = () => { if (blocked !== null) return blocked; try { return window.localStorage.getItem(STORAGE_KEY); } catch { return null; } };
const noLog = () => null, never = () => () => {}, yes = () => true, no = () => false;
function writeLog(log: FieldNoteLog) {
  const raw = JSON.stringify(log);
  try { window.localStorage.setItem(STORAGE_KEY, raw); blocked = null; } catch { blocked = raw; }
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener); window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

/** The part of the page around one line, with that line outlined. Touch another line, or use the arrow keys, to go to it. */
function PageView({ page, lines, line, label, onLine }: { page: FieldNotePage; lines: readonly LineShape[] | null; line: number; label: string; onLine: (line: number) => void }) {
  const box = useRef<HTMLDivElement>(null), [aspect, setAspect] = useState(1.4);
  useEffect(() => { const watch = new ResizeObserver(([entry]) => { if (entry.contentRect.height) setAspect(entry.contentRect.width / entry.contentRect.height); }); watch.observe(box.current!); return () => watch.disconnect(); }, []);
  const edge = lines?.[line].boundary ?? [[0, 0], [page.width, 300]], xs = edge.map(([x]) => x), ys = edge.map(([, y]) => y);
  // Close enough to read on a phone, and never so close that the line is cut off.
  const width = Math.min(page.width, Math.max(760, Math.max(...xs) - Math.min(...xs) + 70, aspect * 330)), height = Math.min(page.height, width / aspect);
  const left = Math.max(0, Math.min(page.width - width, (Math.min(...xs) + Math.max(...xs) - width) / 2)), top = Math.max(0, Math.min(page.height - height, (Math.min(...ys) + Math.max(...ys)) / 2 - height * .42));
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, line, page.lines); if (next === null) return; event.preventDefault(); onLine(next); };
  return <div ref={box} className={styles.view} role="slider" tabIndex={0} aria-label="The handwritten page, line by line" aria-valuemin={1} aria-valuemax={page.lines} aria-valuenow={line + 1} aria-valuetext={label} onKeyDown={keys}>
    <svg viewBox={`${left} ${top} ${width} ${height}`} aria-hidden="true">
      <image href={picture(page)} width={page.width} height={page.height} />
      {lines?.map((shape, at) => <polygon key={at} points={shape.boundary.map(point => point.join(",")).join(" ")} data-here={at === line || undefined} onClick={() => onLine(at)} />)}
    </svg>
  </div>;
}

function PageDesk({ page, work, onChange, onAnother }: { page: FieldNotePage; work: PageWork; onChange: (work: PageWork) => void; onAnother: () => void }) {
  const [lines, setLines] = useState<readonly LineShape[] | null>(null), [failed, setFailed] = useState(false);
  const [line, setLine] = useState(() => nextLine(page, work) ?? 0), [text, setText] = useState(work.lines[line] ?? "");
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const stop = new AbortController();
    fetch(shapes(page), { signal: stop.signal }).then(reply => { if (!reply.ok) throw new Error(String(reply.status)); return reply.json(); }).then(setLines).catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [page]);

  const go = (to: number, from: PageWork = work) => { setLine(to); setText(from.lines[to] ?? ""); };
  const keep = (next: PageWork) => { onChange(next); go(nextLine(page, next, line) ?? line, next); box.current?.focus({ preventScroll: true }); };
  const submit = (event: FormEvent) => { event.preventDefault(); if (text.trim()) keep(typeLine(work, line, text)); };
  const add = (mark: string) => {
    const input = box.current, at = input?.selectionStart ?? text.length, end = input?.selectionEnd ?? at;
    setText((text.slice(0, at) + mark + text.slice(end)).slice(0, MAX_LINE)); input?.focus({ preventScroll: true });
  };
  const done = isDone(page, work), saved = work.lines[line], skipped = work.skipped.includes(line), count = answered(work);

  return <>
    <LabOpening question="Can you read this line?" busy={!lines && !failed}>
      <LabPicture><PageView page={page} lines={lines} line={line} label={`Line ${line + 1} of ${page.lines}${saved ? ", typed" : skipped ? ", marked as no writing" : ""}`} onLine={go} /></LabPicture>
      <LabSay>{failed ? "This page could not load. Check your connection and open it again."
        : done ? <><strong>Page finished. Thank you.</strong> Save your file below, or read another page.</>
        : count ? <><strong>{count} of {page.lines} lines done.</strong> Type what you see in the dashed outline.</>
        : <>A surveyor wrote this while measuring Kansas land. Computers can&rsquo;t read it well yet. <strong>Type line {line + 1} of {page.lines}</strong> and you help.</>}</LabSay>
      <LabControls><form className={styles.type} onSubmit={submit}>
        <label>What the dashed line says<input ref={box} type="search" value={text} maxLength={MAX_LINE} disabled={!lines} onChange={event => setText(event.target.value)} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="done" /></label>
        <button type="submit" className={styles.main} disabled={!lines || !text.trim()}>Save line</button>
      </form></LabControls>
    </LabOpening>
    <div className={styles.desk}>
      <div className={styles.actions}>
        {[["°", "Add a degree sign"], ["′", "Add a minute mark"], ["½", "Add one half"], ["[?]", "Add a mark for a word you can't read"]].map(([mark, label]) => <button key={mark} type="button" aria-label={label} disabled={!lines} onClick={() => add(mark)}>{mark}</button>)}
        <button type="button" disabled={!lines} onClick={() => keep(skipLine(work, line))}>No writing here</button>
        <button type="button" disabled={line === 0} onClick={() => go(line - 1)}>Previous line</button>
        <button type="button" disabled={line === page.lines - 1} onClick={() => go(line + 1)}>Next line</button>
        <button type="button" onClick={onAnother}>Another page</button>
      </div>
      <label className={styles.check}><input type="checkbox" checked={work.sensitive} onChange={event => onChange({ ...work, sensitive: event.target.checked })} /><span> This page mentions graves, a burial ground or a village</span></label>
      <p className={styles.where}>{page.volume}, {page.side} page. <a href={archiveHref(page)}>See the scan at the National Archives</a></p>
    </div>
  </>;
}

/** `today` is the page a first visit opens on. Work that was begun here before comes first. */
export function FieldNotesDesk({ pages, today, children }: { pages: readonly FieldNotePage[]; today: string; children?: ReactNode }) {
  const raw = useSyncExternalStore(subscribe, readLog, noLog);
  const log = useMemo(() => parseLog(raw, pages), [raw, pages]);
  // Saved work is known only once the page runs here; then the desk starts again at the first line not yet done.
  const ready = useSyncExternalStore(never, yes, no);
  const [open, setOpen] = useState<string | null>(null), [agreed, setAgreed] = useState(false);
  const started = pages.filter(item => log.pages[item.id]);
  // A page stays open once it is being read, however much else was begun.
  const page = pages.find(item => item.id === open) ?? started.find(item => !isDone(item, log.pages[item.id])) ?? pages.find(item => item.id === today) ?? pages[0];
  const finished = started.filter(item => isDone(item, log.pages[item.id])).length;
  // A page marked sensitive is worth sending unfinished, so that it can be held.
  const flagged = started.some(item => log.pages[item.id]?.sensitive && !isDone(item, log.pages[item.id]));
  const change = useCallback((id: string, work: PageWork) => { setOpen(id); writeLog({ ...log, pages: { ...log.pages, [id]: work } }); }, [log]);
  const surprise = () => { const next = suggestPage(pages.filter(item => item.id !== page.id), log, Math.random()); if (next) setOpen(next.id); };
  const download = () => {
    // A random label, so two files from one person are not counted as two readers.
    const reader = log.reader || crypto.randomUUID().slice(0, 8), now = new Date().toISOString();
    if (!log.reader) writeLog({ ...log, reader });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(workFile(pages, { ...log, reader }, now), null, 1)], { type: "application/json" }));
    link.download = `field-notes-${reader}-${now.slice(0, 10)}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  return <>
    <PageDesk key={`${page.id} ${ready}`} page={page} work={log.pages[page.id] ?? EMPTY_WORK} onChange={work => change(page.id, work)} onAnother={surprise} />
    <LabPart title="Your pages, and sending them in" hint={started.length ? `${started.length} begun, ${finished} finished` : "Nothing typed yet"}><div id="send" className={styles.desk}>
      {started.length > 0 && <><h3>Pages you started</h3><ul className={styles.pages}>{started.map(item => <li key={item.id}><button type="button" aria-current={item.id === page.id || undefined} onClick={() => { setOpen(item.id); window.scrollTo({ top: 0 }); }}>{item.volume}, {item.side} page <small>{isDone(item, log.pages[item.id]) ? "finished" : `${answered(log.pages[item.id])} of ${item.lines} lines`}</small></button></li>)}</ul></>}
      <p>{flagged ? "You marked a page that should be held. You don't have to finish it. Save the file, then email it to the address on Privacy and contact." : finished === 0 ? "Finish a page and you can save it as a file here." : `You have ${finished} finished ${finished === 1 ? "page" : "pages"}. Save the file, then email it to the address on Privacy and contact.`} <Link href="/privacy">Privacy and contact</Link></p>
      <label className={styles.credit}><span>Name to credit (optional, will be public)</span><input value={log.writer} maxLength={80} autoComplete="off" onChange={event => writeLog({ ...log, writer: event.target.value })} /></label>
      <label className={styles.check}><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /><span> I typed this myself from the page, and anyone may use it freely (<a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>)</span></label>
      <div className={styles.actions}><button type="button" className={styles.main} disabled={!(finished || flagged) || !agreed} onClick={download}>Save my file</button></div>
    </div></LabPart>
    {children}
  </>;
}
