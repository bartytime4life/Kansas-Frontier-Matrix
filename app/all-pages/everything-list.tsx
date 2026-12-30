"use client";

import Link from "next/link";
import { anyText, useKept } from "../kept-in-address";
import styles from "../site-navigation.module.css";
import { SITE_CHOICES, SITE_PAGES, pageMatches } from "../site-pages";

/** Every page, with a box that shortens the list as you type. What is typed stays in the address, as ?find=. */
export function EverythingList() {
  const [find, setFind] = useKept("find", "", anyText(60)), words = find.trim();
  const shown = SITE_PAGES.filter(page => pageMatches(page, words));
  return <>
    <form className={styles.find} role="search" onSubmit={event => event.preventDefault()}>
      <label htmlFor="find-a-page">Find a page</label>
      <input id="find-a-page" type="search" name="find" value={find} maxLength={60} autoComplete="off" placeholder="Such as drought, wheat or maps" onChange={event => setFind(event.target.value)} />
      <p role="status">{!words ? "" : shown.length ? `${shown.length} ${shown.length === 1 ? "page" : "pages"}` : "No page is called that."}{words && <> <Link href={`/knowledge?term=${encodeURIComponent(words)}`} prefetch={false}>Search places and records for “{words}”</Link></>}</p>
    </form>
    {!words && <nav className={styles.jump} aria-label="Sections">{SITE_CHOICES.map(choice => <a key={choice.id} href={`#${choice.id}`}>{choice.title}</a>)}</nav>}
    {SITE_CHOICES.map(choice => {
      const sections = choice.sections.map(section => ({ section, pages: section.pages.filter(page => shown.includes(page)) })).filter(item => item.pages.length);
      return sections.length > 0 && <section key={choice.id} id={choice.id} className={styles.section} aria-labelledby={`${choice.id}-title`}>
        <h2 id={`${choice.id}-title`}>{choice.title}</h2>
        {!words && <p>{choice.about}</p>}
        {sections.map(({ section, pages }) => <div key={section.id} id={section.id === choice.id ? undefined : section.id}>
          {choice.sections.length > 1 && <h3>{section.title}</h3>}
          <ul>{pages.map(page => <li key={page.href}><Link href={page.href} prefetch={false}>{page.title}</Link><span>{page.about}</span></li>)}</ul>
        </div>)}
      </section>;
    })}
  </>;
}
