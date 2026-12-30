"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { nextSteps } from "./next-steps";
import { EVERYTHING, FOOTER_PAGES } from "./site-pages";
import styles from "./site-navigation.module.css";

/** The end of a page: at most three next steps that fit it, then one short row. */
export default function SiteFooter() {
  const steps = nextSteps(usePathname());
  // A plain box holding named navs: several pages already have their own footer landmark.
  return <div className={styles.footer} data-site-footer>
    {steps.length > 0 && <nav className={styles.next} aria-labelledby="site-next">
      <h2 id="site-next">Where to go next</h2>
      <ul>{steps.map(page => <li key={page.href}><Link href={page.href} prefetch={false}><b>{page.title}</b><span>{page.about}</span></Link></li>)}</ul>
    </nav>}
    <nav className={styles.row} aria-label="Site">
      {FOOTER_PAGES.map(page => <Link key={page.href} href={page.href} prefetch={false}>{page.title}</Link>)}
      <Link href={EVERYTHING.href} prefetch={false}>{EVERYTHING.title}</Link>
    </nav>
  </div>;
}
