import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import { CONGRESS } from "./congress-model";
import { CongressTimeline } from "./congress-timeline";

const title = "Kansans in Congress", description = `Every seat Kansas has held in Congress on one timeline: ${CONGRESS.members} members from the territory’s first delegate to today, by seat and party.`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/kansas-in-congress` } };

export default function Page() {
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false}>← Labs</Link><a href="/labs/source-records?study=kansans">Record table</a></header>
    <article className={explore.article}>
      <p className={explore.kicker}>Seat timeline</p>
      <h1>{title}</h1>
      <p>Each row is a seat and each bar is a member, colored by party. Move the slider to see who served in a year, or search for a name. The archive lists {CONGRESS.members} people and {CONGRESS.terms} terms since the 1850s.</p>
    </article>
    <CongressTimeline data={CONGRESS} />
    <article className={explore.article}>
      <h2>Reading the bars</h2>
      <p>The source starts a term on the day Congress first met, which in the 1800s could be nine months after the term legally began. Short gaps between bars are mostly that, not empty seats. Some end dates are only given to the year, so two members can appear to overlap. Back-to-back terms in one seat are joined into one bar, and the bars for sitting members run to the end of their current term.</p>
      <p>Congressional districts were redrawn many times, so a district number does not mean the same part of Kansas in every period. In some years the source gives no district, often because the member represented the whole state. This page covers public office only. The source’s birth dates and contact details are left out.</p>
      <p>Source: <a href="https://github.com/unitedstates/congress-legislators">unitedstates/congress-legislators</a> (public domain), read from this site’s archive on {CONGRESS.capturedAt}.</p>
    </article>
  </main>;
}
