import type { Metadata } from "next";
import Link from "next/link";
import explore from "../explore/explore.module.css";
import styles from "../site-navigation.module.css";
import { SITE_CHOICES, SITE_PAGES } from "../site-pages";

export const metadata: Metadata = {
  title: "All pages · Kansas Frontier Matrix",
  description: "Every page on Kansas Frontier Matrix in one list: the map, county pages, history, games, science labs, and research and data tools.",
  alternates: { canonical: "https://kansasfrontiermatrix.com/all-pages" },
};

export default function AllPages() {
  return <main className={`kfm-look ${explore.page}`}>
    <div className={explore.index} style={{ maxWidth: 1112 }}>
      <h1>All pages</h1>
      <p>Everything on the site in one place: {SITE_PAGES.length} pages, plus one for each of the <Link href="/counties">105 counties</Link>.</p>
      <nav className={styles.jump} aria-label="Sections">{SITE_CHOICES.map(choice => <a key={choice.id} href={`#${choice.id}`}>{choice.title}</a>)}</nav>
    </div>
    {SITE_CHOICES.map(choice => <section key={choice.id} id={choice.id} className={styles.section} aria-labelledby={`${choice.id}-title`}>
      <h2 id={`${choice.id}-title`}>{choice.title}</h2>
      <p>{choice.about}</p>
      {choice.sections.map(section => <div key={section.id} id={section.id === choice.id ? undefined : section.id}>
        {choice.sections.length > 1 && <h3>{section.title}</h3>}
        <ul>{section.pages.map(page => <li key={page.href}><Link href={page.href} prefetch={false}>{page.title}</Link><span>{page.about}</span></li>)}</ul>
      </div>)}
    </section>)}
  </main>;
}
