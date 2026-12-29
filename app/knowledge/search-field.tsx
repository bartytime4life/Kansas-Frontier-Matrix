"use client";
import { useEffect, useRef } from "react";

/** The box itself. On an empty page it takes the keyboard, because typing is all there is to do there. */
export function SearchField({ term, most }: { term: string; most: number }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!term && !input.current?.value && !window.location.hash) input.current?.focus({ preventScroll: true }); }, [term]);
  return <input ref={input} key={term} id="knowledge-term" name="term" type="search" maxLength={most} defaultValue={term} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search" placeholder="A place, topic or page" />;
}
