import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES, countyPath } from "../../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import countyMap from "../../kansas-county-map.generated.json";
import { WhereFromMap } from "./where-from-map";
import { COUNTED, DOWNLOAD, gap, MOVED, PEOPLE, WHERE_FROM } from "./where-from-model";

const title = "Where Kansans came from, 1875", description = "See which states and countries people moved to Kansas from, county by county, in the 1875 state census.";
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/where-from-1875` } };
const whole = new Intl.NumberFormat("en-US");

export default function Page() {
  const links = Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, countyPath(county)])), off = COUNTED.filter(county => gap(county) !== 0).length;
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false}>← Labs</Link><a href={DOWNLOAD} download>Download the table (CSV)</a></header>
    <article className={explore.article}>
      <p className={explore.kicker}>State census, March 1, 1875</p>
      <h1>{title}</h1>
      <p>In 1875 the state asked people where they had come to Kansas from. {whole.format(MOVED)} of the {whole.format(PEOPLE)} people in these tables named another state or country. Pick an origin, or click a county.</p>
    </article>
    <WhereFromMap width={countyMap.width} height={countyMap.height} links={links} />
    <article className={explore.article}>
      <h2>Things to look for</h2>
      <p>Illinois, Missouri and Iowa led nearly everywhere. Three counties stand out. In Marion the largest group is printed as “Other South of Europe”. In Harvey, next door, the book ties that same line to the Mennonites, who came from southern Russia. In Russell the largest group came from Pennsylvania, and in Edwards from Massachusetts.</p>
      <h2>Reading the numbers</h2>
      <p>This is where people came to Kansas from. It is not always where they were born: someone born in Ohio who had lived in Iowa could be counted under Iowa. The census recorded a state or country and not a county, so moves from one county to another cannot be mapped.</p>
      <p>Shares are of everyone in the county’s table, including people born in Kansas and those with no answer. The count was taken after the locust year of 1874. The book says many people had left for the winter and were missed.</p>
      <p>Counties are drawn as they stood in June 1875, and {WHERE_FROM.counties.length - COUNTED.length} of the {WHERE_FROM.counties.length} have no table. The figures are county totals only. No person is named.</p>
      <h2>Where this comes from</h2>
      <p>The tables were printed in the Kansas State Board of Agriculture’s <a href="https://archive.org/details/cu31924089430007">Fourth Annual Report</a> (Topeka, 1876). Claude, an AI model, copied them from page scans for this site. A <a href="https://archive.org/details/centennialediti00managoog">second scan</a> supplied five counties missing from the first.</p>
      <p>Every table was added up and compared with the book’s own counts. {COUNTED.length - off} of {COUNTED.length} agree exactly. The other {off} were read again and are kept as printed. Most are off by fewer than 30 people. The largest gap is in Ellis County, where the table is 108 people short of 940.</p>
      <p>Later state censuses, 1885 and 1895 among them, asked the same question. No printed county tables for them have been found yet.</p>
      <p>Boundaries: <a href="https://publications.newberry.org/ahcb/">Newberry Library, Atlas of Historical County Boundaries</a>, <a href="https://creativecommons.org/licenses/by-nc-sa/2.5/">CC BY-NC-SA 2.5</a>.</p>
    </article>
  </main>;
}
