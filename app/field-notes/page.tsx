import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import explore from "../explore/explore.module.css";
import type { FieldNotePage } from "../field-notes";
import pages from "../field-notes-pages.json";
import { LabEnd, LabPart } from "../labs/lab-frame.jsx";
import { FieldNotesDesk } from "./field-notes-desk";
import styles from "./field-notes.module.css";

const title = "Read the surveyors' field notes", description = "Help type out handwritten notes from the surveyors who first measured Kansas land, one line at a time.";
const url = `${PUBLIC_SITE_ORIGIN}/field-notes`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};
const PAGES = pages as unknown as readonly FieldNotePage[];

/** Clear handwriting, and read through first: no graves, burial grounds or villages. One opens the page each day, so visitors do not all type the same one. */
const OPENERS = ["153-0950r", "150-0123r", "117-0130r"];
const openerToday = () => OPENERS[Math.floor(Date.now() / 86_400_000) % OPENERS.length];
// Made again on every visit, so that the day is today's.
export const dynamic = "force-dynamic";

export default function Page() {
  return <main className={`kfm-look ${explore.page} ${explore.pictured}`}><div className={explore.frame}>
    <FieldNotesDesk pages={PAGES} today={openerToday()}>
      <LabPart title="How to type a line" hint="Six short rules"><div id="how-to" className={explore.article}>
      <ul className={styles.list}>
        <li>Type what is written, including odd spelling and short forms such as <b>lks</b>, <b>Sec</b> or <b>Var</b>. Don&rsquo;t correct or complete anything.</li>
        <li>Type only what is inside the dashed outline. If it takes in a number from the left margin, type the number, a space, then the words.</li>
        <li>Type <b>ss</b> where an old-style long s makes &ldquo;correctness&rdquo; look like &ldquo;correctnefs&rdquo;.</li>
        <li>Use <b>°</b> for degrees and <b>&prime;</b> for minutes. The buttons under the box add them.</li>
        <li>Put <b>[?]</b> for a word you can&rsquo;t read. Leave out crossed-out words.</li>
        <li>Choose &ldquo;No writing here&rdquo; if the box shows only a ruled line, a stain or part of another line.</li>
      </ul>
      </div></LabPart>
      <LabPart title="What happens to your typing"><div id="your-typing" className={explore.article}>
      <p>It stays in this browser until you save your file and send it. Two people read each page without seeing each other&rsquo;s work. Lines where they agree are used to teach a handwriting reader, and a third person settles the rest. Some pages are kept back only to count the reader&rsquo;s mistakes.</p>
      <p>No reader has been trained yet and there is no error rate to report. Both need the typed pages first.</p>
      </div></LabPart>
      <LabPart title="About the pages"><div id="about-the-pages" className={explore.article}>
      <p>From the 1850s, federal surveyors walked Kansas section by section and wrote down the creeks, trees, trails, soil and houses they passed. Computers can&rsquo;t read this handwriting well yet. Type out a page and you help fix that.</p>
        <p>There are {PAGES.length} pages to read. Most have about 40 short lines, and you can stop and come back.</p>
      <p>These are <a href="https://catalog.archives.gov/id/566714">Field Notes for Public Land Survey Township Plats</a> from the National Archives, which lists them as free of access and use restrictions. The pages were drawn at random from its Kansas volumes, then blank pages, printed forms, modern typed resurveys and pages too faint to read were set aside.</p>
      <p>A computer program outlined the lines. It did not read them, so every word typed here comes from a person.</p>
      <p>The notes are the government&rsquo;s own record of land it was taking from Native nations, and they use the words of that time. If a page mentions graves, a burial ground or a village, tick the box on that page. It is then held back for review and not published or used for training.</p>
      </div></LabPart>
      <LabEnd><Link href="/labs/treaty-lands">Treaty lands of Kansas</Link><a href="https://catalog.archives.gov/id/566714">The notes at the National Archives</a></LabEnd>
    </FieldNotesDesk>
  </div></main>;
}
