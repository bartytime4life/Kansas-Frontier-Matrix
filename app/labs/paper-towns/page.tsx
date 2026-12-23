import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES, countyPath } from "../../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import countyMap from "../../kansas-county-map.generated.json";
import { PaperTownsMap } from "./paper-towns-map";
import { DOWNLOAD, TOWNS } from "./paper-towns-model";

const title = "Paper towns of Kansas", description = `Find ${TOWNS.length} Kansas towns that were planned or legally cancelled and never show up in the later population counts held here.`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/paper-towns` } };

export default function Page() {
  const paths = new Map(COUNTY_PAGES.map(county => [county.fips, countyPath(county)])), named = TOWNS.filter(town => town.evidence === "called-paper-town").length;
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false}>← Labs</Link><a href="/labs/ghost-towns">Boom and ghost towns</a></header>
    <article className={explore.article}>
      <p className={explore.kicker}>Lost town sites</p>
      <h1>{title}</h1>
      <p>Many Kansas towns got no further than a map or a charter. Others had a few good years. These {TOWNS.length} were planned or legally cancelled, and none has a population count in the tables this site holds.</p>
    </article>
    <PaperTownsMap width={countyMap.width} height={countyMap.height} counties={countyMap.counties.map(({ fips, name, path }) => ({ fips, name, path, href: paths.get(fips)! }))} />
    <article className={explore.article}>
      <h2>Was every one of these empty?</h2>
      <p>No. Only {named} are called paper towns, or projected towns, by the source. Some of the others were real places for a few years, such as Quindaro in Wyandotte County. What they share is that no later count was found, and that is weaker than proof that nobody lived there.</p>
      <p>The counts checked are city and town populations for 1900 to 2020. Few small places were counted on their own in 1900, so a town that lived and died before then would not appear. For five names, the notes say the 1875 state census counted a township of the same name.</p>
      <h2>Reading the list</h2>
      <ul>
        <li>Towns the source says were renamed, moved or absorbed into a living town are left out.</li>
        <li>Counties are today’s. Exact sites are mostly unknown, so towns are shown by county and not as points.</li>
        <li>A matching name on the federal place-name list may be a later place, or the old site still remembered.</li>
        <li>Post office dates appear only where the list gives them. A fuller post office check is planned.</li>
      </ul>
      <h2>Where this comes from</h2>
      <p>“Extinct Geographical Locations”, <a href="https://archive.org/details/collectionsofkan12inkans">Collections of the Kansas State Historical Society, volume XII</a> (1912), pages 471–490. The Society said its list “does not assume to be infallible”. The entries were chosen from about 2,200 and checked against the page scans by Claude, an AI model. Place names come from the USGS <a href="https://www.usgs.gov/tools/geographic-names-information-system-gnis">Geographic Names Information System</a>.</p>
      <p><a href={DOWNLOAD} download>Download the list (CSV)</a></p>
    </article>
  </main>;
}
