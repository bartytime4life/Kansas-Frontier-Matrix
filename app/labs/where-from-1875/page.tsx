import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES, countyPath } from "../../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import countyMap from "../../kansas-county-map.generated.json";
import { OriginMaps } from "./origin-maps";
import { BORN_DOWNLOAD, SETTLED, WHERE_BORN } from "./where-born-model";
import { COUNTED, DOWNLOAD, gap, MOVED, PEOPLE, WHERE_FROM } from "./where-from-model";

const title = "Where Kansans came from, 1875 and 1880", description = "See where people in each Kansas county moved from in 1875, and where they were born in 1880.";
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/where-from-1875` } };
const whole = new Intl.NumberFormat("en-US");

export default function Page() {
  const links = Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, countyPath(county)])), off = COUNTED.filter(county => gap(county) !== 0).length;
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false} style={{ whiteSpace: "nowrap" }}>← Labs</Link><span><a href={DOWNLOAD} download>Download 1875 (CSV)</a> · <a href={BORN_DOWNLOAD} download>Download 1880 (CSV)</a></span></header>
    <article className={explore.article}>
      <p className={explore.kicker}>State census of 1875 and federal census of 1880</p>
      <h1>{title}</h1>
      <p>In 1875 the state asked people where they had come to Kansas from. {whole.format(MOVED)} of the {whole.format(PEOPLE)} people in these tables named another state or country. In 1880 the federal census asked a different question: where they were born. Switch between the two, pick a place, or click a county.</p>
    </article>
    <OriginMaps width={countyMap.width} height={countyMap.height} links={links} />
    <article className={explore.article}>
      <h2>Things to look for</h2>
      <p>In 1875 Illinois, Missouri and Iowa led nearly everywhere. Three counties stand out. In Marion the largest group is printed as “Other South of Europe”. In Harvey, next door, the book ties that same line to the Mennonites, who came from southern Russia. In Russell the largest group came from Pennsylvania, and in Edwards from Massachusetts.</p>
      <p>In 1875, almost three people had come from Illinois for every one from Ohio. In 1880, birthplaces were nearly even: {whole.format(WHERE_BORN.total.IL)} people born in Illinois and {whole.format(WHERE_BORN.total.OH)} born in Ohio. That fits families who left Ohio, lived in Illinois or another state for a time, and then moved on to Kansas. The two counts cannot prove it, because the state’s population nearly doubled in between.</p>
      <p>By 1880 people born in Russia were the largest listed group in Marion, Ellis and Rush counties, and people born in Sweden and Norway in McPherson, Saline and Riley.</p>
      <h2>Reading the numbers</h2>
      <p>The 1875 map shows where people came to Kansas from. That is not always where they were born: someone born in Ohio who had lived in Iowa could be counted under Iowa. The census recorded a state or country and not a county, so moves from one county to another cannot be mapped.</p>
      <p>The 1880 map shows where people were born. The book prints only the ten largest states and ten foreign places for each county, so a place it leaves out, such as Wisconsin or Nebraska, could be larger than the one shown. {WHERE_BORN.counties.length - SETTLED.length} counties had fewer than 200 people and are left grey.</p>
      <p>In 1875, shares are of everyone in the county’s table, including people born in Kansas and those with no answer. The count was taken after the locust year of 1874. The book says many people had left for the winter and were missed.</p>
      <p>Counties are drawn as they stood in June of each year. In 1875, {WHERE_FROM.counties.length - COUNTED.length} of the {WHERE_FROM.counties.length} have no table. The figures are county totals only. No person is named.</p>
      <h2>Where this comes from</h2>
      <p>The tables were printed in the Kansas State Board of Agriculture’s <a href="https://archive.org/details/cu31924089430007">Fourth Annual Report</a> (Topeka, 1876). Claude, an AI model, copied them from page scans for this site. A <a href="https://archive.org/details/centennialediti00managoog">second scan</a> supplied five counties missing from the first.</p>
      <p>Every table was added up and compared with the book’s own counts. {COUNTED.length - off} of {COUNTED.length} agree exactly. The other {off} were read again and are kept as printed. Most are off by fewer than 30 people. The largest gap is in Ellis County, where the table is 108 people short of 940.</p>
      <p>The 1880 figures are Table XIV of the federal census volume <a href="https://www2.census.gov/library/publications/decennial/1880/vol-01-population/1880_v1-14.pdf">Statistics of the Population of the United States</a> (1883), copied the same way. All {WHERE_BORN.counties.length} counties are there, and every column adds up to the state total printed elsewhere in the volume. The scan is poor. Three figures were settled partly by that total: people born in Missouri in Cloud and Franklin counties, and in Tennessee in Cowley.</p>
      <p>Later state censuses, 1885 and 1895 among them, asked the same question. No printed county tables for them have been found yet.</p>
      <p>Boundaries: <a href="https://publications.newberry.org/ahcb/">Newberry Library, Atlas of Historical County Boundaries</a>, <a href="https://publications.newberry.org/ahcb/downloads/states.html">free for any lawful use</a>.</p>
    </article>
  </main>;
}
