"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { FRAMED_PAGES, FULL_SCREEN_PAGES } from "./site-pages";

const here = (pathname: string | null) => (pathname ?? "").replace(/\/$/, "") || "/";

/** Shows the shared footer except where the page is full-screen or places the footer itself. */
export function FooterSlot({ children }: { children: ReactNode }) {
  const path = here(usePathname());
  return FULL_SCREEN_PAGES.includes(path) || FRAMED_PAGES.includes(path) ? null : children;
}

// The map and Research Discovery already have their own skip link or starting point.
const OWN_SKIP = [...FULL_SCREEN_PAGES];

/** First Tab stop: jumps past the page's header links to its main content. */
export function SkipLink() {
  const path = here(usePathname());
  // About is the page people read without scripts, so its link is there from the start.
  const [target, setTarget] = useState(path === "/about" ? "about-main" : "");
  useEffect(() => {
    // Wait one frame so the new page's main is in the document before looking for it.
    const frame = requestAnimationFrame(() => {
      const main = document.querySelector<HTMLElement>("main");
      if (main && !main.id) main.id = "main-content";
      setTarget(main?.id ?? "");
    });
    return () => cancelAnimationFrame(frame);
  }, [path]);
  if (OWN_SKIP.includes(path) || !target) return null;
  return <a className="skip-link" href={`#${target}`} onClick={event => {
    const main = document.getElementById(target);
    if (!main) return;
    event.preventDefault();
    // Most pages keep their header links inside main, so aim for the page heading when there is one.
    const goal = main.querySelector<HTMLElement>("h1") ?? main;
    if (!goal.hasAttribute("tabindex")) goal.setAttribute("tabindex", "-1");
    goal.focus();
  }}>Skip to content</a>;
}
