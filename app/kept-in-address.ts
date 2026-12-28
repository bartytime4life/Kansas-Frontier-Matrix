"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

// A page's filters, year and county live in its address, so Back, Reload and a sent link show the same thing.
// The address is replaced, never added to: moving a slider leaves no trail of Back steps.
const PAUSE = 400;
const waiting = new Map<string, string | null>();
let timer: ReturnType<typeof setTimeout> | undefined, page = "", listening = false;

/** The address with each named value set, or taken out when it is null or empty. Everything else stays. */
export function addressWith(href: string, values: Iterable<readonly [string, string | null]>): string {
  const url = new URL(href);
  for (const [name, value] of values) if (value) url.searchParams.set(name, value); else url.searchParams.delete(name);
  return `${url.pathname}${url.search}${url.hash}`;
}

function write() {
  clearTimeout(timer);
  // A value that belongs to a page the visitor has already left must not land in the next page's address.
  if (waiting.size && window.location.pathname === page) {
    const next = addressWith(window.location.href, waiting);
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(window.history.state, "", next);
  }
  waiting.clear();
}

/** Puts one value in the address a moment after it stops changing, or at once when the visitor clicks something. */
export function keepInAddress(name: string, value: string | null) {
  if (!listening) {
    listening = true;
    window.addEventListener("click", write, { capture: true });
    window.addEventListener("pagehide", write);
  }
  if (page !== window.location.pathname) { waiting.clear(); page = window.location.pathname; }
  waiting.set(name, value);
  clearTimeout(timer);
  timer = setTimeout(write, PAUSE);
}

export const inAddress = (name: string) => new URLSearchParams(window.location.search).get(name);

/** Like useState, but remembered in the address. `accept` turns the address's text into a value, or undefined when it is not one. */
export function useKept<T extends string | number | boolean | null>(name: string, initial: T, accept: (text: string) => T | undefined, text: (value: T) => string = String): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(initial), rules = useRef({ initial, accept, text }), opened = useRef(false);
  useEffect(() => { rules.current = { initial, accept, text }; });
  useEffect(() => {
    const own = window.location.pathname;
    const take = () => {
      if (window.location.pathname !== own) return;
      const written = inAddress(name);
      setValue((written === null ? undefined : rules.current.accept(written)) ?? rules.current.initial);
    };
    take();
    window.addEventListener("popstate", take);
    return () => window.removeEventListener("popstate", take);
  }, [name]);
  useEffect(() => {
    if (!opened.current) { opened.current = true; return; }
    keepInAddress(name, value === null || value === rules.current.initial ? null : rules.current.text(value));
  }, [name, value]);
  return [value, setValue];
}

/** For useKept: any text up to a length, a whole number in a range, or one of a list. */
export const anyText = (most: number) => (text: string) => text.slice(0, most);
export const wholeNumber = (from: number, to: number) => (text: string) => /^\d{1,6}$/.test(text) && Number(text) >= from && Number(text) <= to ? Number(text) : undefined;
export const oneOf = <T extends string>(list: readonly T[]) => (text: string) => list.find(item => item === text);
export const pageNumber = (text: string) => { const at = wholeNumber(1, 9999)(text); return at === undefined ? undefined : at - 1; };
