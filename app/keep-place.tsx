"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { FRAMED_PAGES } from "./site-pages";

// Back, Forward and Reload return to the same spot in a page. The browser and the router try this once, but many pages
// here fill in after they open, so the first try lands short or at the top. This keeps trying until the page is tall
// enough, and lets go the moment the visitor scrolls, taps or types.
const STORE = "kfm.scroll.v1", LIMIT = 60, PATIENCE = 5000;
type Spots = Record<string, number>;
type EntryKey = { currentEntry?: { key?: string } | null };

const entryKey = () => (window as unknown as { navigation?: EntryKey }).navigation?.currentEntry?.key ?? window.location.href;
const read = (): Spots => { try { return JSON.parse(sessionStorage.getItem(STORE) ?? "{}") as Spots; } catch { return {}; } };
const isFrame = (element: Element) => element.clientHeight > window.innerHeight * 0.6 && element.scrollHeight > element.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(element).overflowY);
/** The part of the page that scrolls: the page itself, or its own frame on the pages that have one. */
function scroller(): Element | null {
  if (!FRAMED_PAGES.includes(window.location.pathname.replace(/\/$/, ""))) return document.scrollingElement;
  return [...document.querySelectorAll("main, body > div, [data-labs-layout] > div")].find(isFrame) ?? null;
}

export function KeepPlace() {
  const path = usePathname(), shown = useRef(path), start = useRef<(() => void) | null>(null);
  useEffect(() => {
    let spots = read(), aim: number | null = null, frame = 0, timer = 0, until = 0;
    const flush = () => {
      const keys = Object.keys(spots);
      if (keys.length > LIMIT) spots = Object.fromEntries(keys.slice(-LIMIT).map(key => [key, spots[key]]));
      try { sessionStorage.setItem(STORE, JSON.stringify(spots)); } catch { /* storage is blocked: the browser's own try is all there is */ }
    };
    const letGo = () => { aim = null; cancelAnimationFrame(frame); };
    const hold = () => {
      if (aim === null) return;
      const box = scroller();
      if (box && Math.abs(box.scrollTop - aim) > 1 && box.scrollHeight - box.clientHeight >= aim - 1) box.scrollTo({ top: aim, behavior: "instant" });
      if (performance.now() > until) { aim = null; return; }
      frame = requestAnimationFrame(hold);
    };
    const begin = () => { if (aim === null) return; cancelAnimationFrame(frame); until = performance.now() + PATIENCE; hold(); };
    start.current = begin;
    const note = (event: Event) => {
      if (aim !== null) return;
      const box = scroller();
      if (!box || (event.target !== document && event.target !== box)) return;
      const key = entryKey(); delete spots[key]; spots[key] = Math.round(box.scrollTop);
      clearTimeout(timer); timer = window.setTimeout(flush, 200);
    };
    const returning = () => {
      aim = spots[entryKey()] ?? null;
      // Another page is on its way: wait for it to arrive before scrolling.
      if (window.location.pathname.replace(/\/$/, "") === (shown.current ?? "").replace(/\/$/, "")) begin();
      else until = 0;
    };
    const way = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (way && ["back_forward", "reload"].includes(way.type)) returning();
    const hands = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    document.addEventListener("scroll", note, { capture: true, passive: true });
    window.addEventListener("popstate", returning);
    window.addEventListener("pagehide", flush);
    for (const name of hands) window.addEventListener(name, letGo, { capture: true, passive: true });
    return () => {
      flush(); letGo(); clearTimeout(timer); start.current = null;
      document.removeEventListener("scroll", note, { capture: true });
      window.removeEventListener("popstate", returning);
      window.removeEventListener("pagehide", flush);
      for (const name of hands) window.removeEventListener(name, letGo, { capture: true });
    };
  }, []);
  useEffect(() => { shown.current = path; start.current?.(); }, [path]);
  return null;
}
