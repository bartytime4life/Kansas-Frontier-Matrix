import type { Metadata } from "next";
import Link from "next/link";
import explore from "../explore/explore.module.css";
import styles from "../site-navigation.module.css";
import { SITE_PAGES, SITE_SECTIONS } from "../site-pages";

export const metadata: Metadata = {
  title: "All pages · Kansas Frontier Matrix",
  description: "Every page on Kansas Frontier Matrix in one list: the map, county pages, history, games, science labs, and research and data tools.",
  alternates: { canonical: "https://kansasfrontiermatrix.com/all-pages" },
};

export default function AllPages() {
  return <main className={explore.page}>
    <header className={explore.header} style={{ maxWidth: 1112 }}><Link href="/">← Kansas map</Link><Link href="/counties">All 105 counties</Link></header>
    <div className={explore.index} style={{ maxWidth: 1112 }}>
      <h1>All pages</h1>
      <p>Everything on the site in one place: {SITE_PAGES.length} pages, plus one for each of the <Link href="/counties">105 counties</Link>.</p>
      <nav className={styles.jump} aria-label="Sections">{SITE_SECTIONS.map(section => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}</nav>
    </div>
    {SITE_SECTIONS.map(section => <section key={section.id} id={section.id} className={styles.section} aria-labelledby={`${section.id}-title`}>
      <h2 id={`${section.id}-title`}>{section.title}</h2>
      <p>{section.about}</p>
      <ul>{section.pages.map(page => <li key={page.href}><Link href={page.href} prefetch={false}>{page.title}</Link><span>{page.about}</span></li>)}</ul>
    </section>)}
  </main>;
}
