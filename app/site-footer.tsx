import Link from "next/link";
import { EVERYTHING, FOOTER_GROUPS } from "./site-pages";
import styles from "./site-navigation.module.css";

/** Links under every page, so no page is a dead end. */
export default function SiteFooter() {
  // A plain box holding a named nav: several pages already have their own footer landmark.
  return <div className={styles.footer} data-site-footer>
    <nav className={styles.inner} aria-label="Site">
      {FOOTER_GROUPS.map(group => <div key={group.title}>
        <p className={styles.title}>{group.title}</p>
        <ul>{group.pages.map(page => <li key={page.href}><Link href={page.href} prefetch={false}>{page.title}</Link></li>)}</ul>
      </div>)}
      <p className={styles.all}><Link href={EVERYTHING.href} prefetch={false}>{EVERYTHING.title} <span aria-hidden="true">→</span></Link></p>
    </nav>
  </div>;
}
