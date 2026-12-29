"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { assistantSurfaceForPath } from "./assistant-surfaces.mjs";
import { SITE_CHOICES, hasOwnMenu, sitePlace } from "./site-pages";
import styles from "./site-menu.module.css";

/** Pages with their own Ask KFM panel open it in place; everywhere else the chat opens on the map. */
export const ASK_EVENT = "kfm:ask";
const askHere = (path: string | null) => {
  const surface = assistantSurfaceForPath(path ?? "");
  return surface && !["archive-search", "observatory"].includes(surface.id) ? surface : null;
};

function SearchBox({ id }: { id: string }) {
  return <form className={styles.search} role="search" action="/knowledge">
    <label htmlFor={id}>Search Kansas</label>
    <input id={id} type="search" name="term" maxLength={80} autoComplete="off" placeholder="A county, town, river, crop or year" />
    <button type="submit">Search</button>
  </form>;
}

/**
 * The Menu button and the full list behind it. Before the script runs it is a plain link to All pages.
 * The list is only built when it is opened, so it adds nothing to a page's own HTML.
 */
export function SiteMenu({ small = false }: { small?: boolean }) {
  const path = usePathname(), place = sitePlace(path);
  const [open, setOpen] = useState(false), panel = useRef<HTMLDialogElement>(null), button = useRef<HTMLAnchorElement>(null);
  useEffect(() => { if (open && panel.current && !panel.current.open) panel.current.showModal(); }, [open]);
  const [from, setFrom] = useState(path);
  if (from !== path) { setFrom(path); setOpen(false); }
  const close = () => { setOpen(false); button.current?.focus({ preventScroll: true }); };
  return <>
    <a ref={button} href="/all-pages" role="button" className={small ? styles.small : styles.button} aria-haspopup="dialog" aria-expanded={open} data-site-menu
      onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); setOpen(true); }}
      onKeyDown={event => { if (event.key === " ") { event.preventDefault(); setOpen(true); } }}>
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M2 5h16M2 10h16M2 15h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>Menu
    </a>
    {open && <dialog ref={panel} className={styles.panel} aria-label="Menu" data-site-panel onClose={close}
      // The map listens for Escape and shortcut keys on the whole page.
      onKeyDown={event => event.stopPropagation()}
      onClick={event => { if ((event.target as HTMLElement).closest("a")) setOpen(false); }}>
      <div className={styles.top}>
        <p>Kansas Frontier Matrix</p>
        <button type="button" onClick={() => panel.current?.close()}>Close</button>
      </div>
      {/* On a phone the full list is long, so the five choices come first and fit without scrolling. */}
      <nav className={styles.quick} aria-label="Main">
        {SITE_CHOICES.map(choice => <Link key={choice.id} href={choice.href} prefetch={false} aria-current={place.choice === choice ? "true" : undefined}>{choice.title}</Link>)}
      </nav>
      <div className={styles.finder}><SearchBox id="site-menu-search" /><Ask className={styles.ask} /></div>
      <nav className={styles.lists} aria-label="All pages by choice">
        {SITE_CHOICES.map(choice => <div key={choice.id}>
          <h2><Link href={choice.href} prefetch={false} aria-current={place.choice === choice ? "true" : undefined}>{choice.title}</Link></h2>
          {choice.sections.map(section => <div key={section.id}>
            {choice.sections.length > 1 && <h3>{section.title}</h3>}
            <ul>{section.pages.filter(page => page.href !== choice.href).map(page => <li key={page.href}>
              <Link href={page.href} prefetch={false} aria-current={place.page === page ? "page" : undefined}>{page.title}</Link>
            </li>)}</ul>
          </div>)}
        </div>)}
      </nav>
      <p className={styles.all}><Link href="/all-pages" prefetch={false}>All pages, with what each one does</Link></p>
    </dialog>}
  </>;
}

function Ask({ className }: { className: string }) {
  const path = usePathname();
  return <a href="/assistant" className={className} onClick={event => {
    if (!askHere(path) || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    window.dispatchEvent(new Event(ASK_EVENT));
  }}>Ask KFM</a>;
}

/** The one bar at the top of every page, except the pages that open on a full-screen picture. */
export function SiteHeader() {
  const path = usePathname(), place = sitePlace(path);
  if (hasOwnMenu(path)) return null;
  const here = (path ?? "").replace(/\/$/, "");
  return <header className={styles.bar} data-site-header>
    <Link href="/kansas" prefetch={false} className={styles.brand} aria-label="Kansas Frontier Matrix, open the map"><b>KFM</b><span>Kansas Frontier Matrix</span></Link>
    <nav className={styles.choices} aria-label="Main">
      {SITE_CHOICES.map(choice => <Link key={choice.id} href={choice.href} prefetch={false} aria-current={choice.href === here ? "page" : place.choice === choice ? "true" : undefined}>{choice.title}</Link>)}
    </nav>
    {place.choice && <p className={styles.here}><span className="sr-only">You are in </span>{place.choice.title}</p>}
    <div className={styles.tools}>
      <Link href="/knowledge" prefetch={false} className={styles.find} aria-current={here === "/knowledge" ? "page" : undefined}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m13 13 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg><span>Search</span></Link>
      <Ask className={styles.askBar} />
      <SiteMenu />
    </div>
  </header>;
}
