"use client";

import { useEffect, useState } from "react";
import styles from "./counties.module.css";

// Sections open by themselves when a link leads to them, when the page is printed and when the visitor comes back to
// a page they had opened sections on. Without scripts each one still opens with a tap.
const STORE = "kfm.county-sections.v1", LIMIT = 40;
type Kept = Record<string, string[]>;
const sections = () => [...document.querySelectorAll<HTMLDetailsElement>("details[data-county-section]")];
const nameOf = (section: HTMLDetailsElement) => section.querySelector("h2, h3")?.id ?? "";
const entryKey = () => (window as unknown as { navigation?: { currentEntry?: { key?: string } | null } }).navigation?.currentEntry?.key ?? window.location.href;
const read = (): Kept => { try { return JSON.parse(sessionStorage.getItem(STORE) ?? "{}") as Kept; } catch { return {}; } };

function openFor(hash: string) {
  let id = hash.slice(1);
  try { id = decodeURIComponent(id); } catch { /* not a name this page has */ }
  const target = id ? document.getElementById(id) : null;
  for (let section = target?.closest("details"); section; section = section.parentElement?.closest("details")) section.open = true;
  return target;
}

export function CountySections() {
  const [allOpen, setAllOpen] = useState(false);
  useEffect(() => {
    let printed: HTMLDetailsElement[] = [];
    const count = () => setAllOpen(sections().every(section => section.open));
    const keep = () => {
      if (printed.length) return;
      const kept = read(), key = entryKey(), open = sections().filter(section => section.open).map(nameOf);
      delete kept[key]; kept[key] = open;
      try { sessionStorage.setItem(STORE, JSON.stringify(Object.fromEntries(Object.entries(kept).slice(-LIMIT)))); } catch { /* storage is blocked: sections start closed */ }
    };
    const returning = () => {
      const open = read()[entryKey()];
      // A step the visitor has not been on yet has nothing kept, and leaves the sections as they are.
      if (open) for (const section of sections()) section.open = open.includes(nameOf(section));
      openFor(window.location.hash);
    };
    const toggled = (event: Event) => { if (event.target instanceof HTMLDetailsElement && event.target.matches("[data-county-section]")) { count(); keep(); } };
    const clicked = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      if (link) { keep(); openFor(link.hash); }
    };
    const print = () => { /* Today is live, so it prints only when the visitor has read it. */ printed = sections().filter(section => !section.open && section.dataset.today !== "closed"); for (const section of printed) section.open = true; };
    const printEnded = () => { for (const section of printed) section.open = false; window.setTimeout(() => { printed = []; }, 0); };
    const moved = () => { openFor(window.location.hash); keep(); };
    const start = requestAnimationFrame(() => {
      const way = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      returning(); count();
      // A link from outside lands on its section once that section is open.
      if (window.location.hash && way?.type === "navigate" && window.scrollY < 4) openFor(window.location.hash)?.scrollIntoView();
    });
    document.addEventListener("toggle", toggled, true);
    document.addEventListener("click", clicked, true);
    window.addEventListener("hashchange", moved);
    window.addEventListener("popstate", returning);
    window.addEventListener("beforeprint", print);
    window.addEventListener("afterprint", printEnded);
    return () => {
      cancelAnimationFrame(start);
      document.removeEventListener("toggle", toggled, true);
      document.removeEventListener("click", clicked, true);
      window.removeEventListener("hashchange", moved);
      window.removeEventListener("popstate", returning);
      window.removeEventListener("beforeprint", print);
      window.removeEventListener("afterprint", printEnded);
    };
  }, []);
  return <button type="button" className={styles.openAll} onClick={() => { for (const section of sections()) section.open = !allOpen; }}>{allOpen ? "Close every section" : "Open every section"}</button>;
}
