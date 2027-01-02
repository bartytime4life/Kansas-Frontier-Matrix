import type { Metadata } from "next";
import { COUNTY_PAGES, countyPath } from "../../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import countyMap from "../../kansas-county-map.generated.json";
import { generalPreview } from "../../share-pictures";
import { PostOfficesMap } from "./post-offices-map";
import { DOWNLOAD, FIRST, MOST, OFFICES, OPEN, OUTSIDE, PEAK, UNDATED } from "./post-offices-model";

const whole = new Intl.NumberFormat("en-US"), open = (year: number) => whole.format(OPEN[year - FIRST]);
const title = "Kansas post offices, 1850 to 2000", description = `Watch ${whole.format(OFFICES.length)} Kansas post offices open and close, year by year, on a map of every county.`;
const url = `${PUBLIC_SITE_ORIGIN}/labs/post-offices`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url }, ...generalPreview({ title, description, url }) };

export default function Page() {
  const paths = new Map(COUNTY_PAGES.map(county => [county.fips, countyPath(county)])), placed = OFFICES.filter(office => office.at).length, nowhere = OFFICES.filter(office => office.county < 0).length;
  const closed = (from: number, to: number) => whole.format(OFFICES.filter(office => office.closed !== null && office.closed >= from && office.closed <= to).length);
  return <main className={`kfm-look ${explore.page}`}>
    <PostOfficesMap width={countyMap.width} height={countyMap.height} counties={countyMap.counties.map(({ fips, name, path }) => ({ fips, name, path, href: paths.get(fips)! }))} why={<>
      <p>Many early offices were gone in a few years. {closed(1880, 1889)} closed in the 1880s alone, but even more opened, so the number kept growing until {PEAK}.</p>
      <p>After 1900 more closed than opened. The Post Office had begun carrying mail to farms in 1896 and made it permanent in 1902. The Postal Service’s own history says that more rural routes <a href="https://about.usps.com/who/profile/history/rural-free-delivery.htm">led to fewer small post offices</a>. In Kansas the number fell from {open(1900)} in 1900 to {open(1910)} in 1910.</p>
      <p>The list does not give a reason for any single closing. A town could go on after its post office closed.</p>
    </>} sources={<>
      <h3>Reading the map</h3>
      <ul>
        <li>An office counts as open in a year if it was open when the year ended.</li>
        <li>{whole.format(OFFICES.length - placed)} of the {whole.format(OFFICES.length)} offices have no known place. They are counted, but have no dot.</li>
        <li>Places are approximate. They come from matching names with the federal place-name list, and some matches are wrong.</li>
        <li>{UNDATED} offices have no usable years. They are listed but never counted as open.</li>
        <li>An office with no closing year is counted as open through 2000, when the list ends.</li>
        <li>An office that shut for less than ten years and opened again is listed as open all along.</li>
        <li>Counties are the ones the list gives, drawn as they are today. Misprinted county names were corrected where only one county fits. {nowhere} offices fit none, and count for the state only.</li>
        <li>{OUTSIDE} offices from the years when Kansas Territory reached the Rocky Mountains are left out. They were around Denver.</li>
      </ul>
      <h3>Where this comes from</h3>
      <p>Cameron Blevins and Richard W. Helbock, <a href="https://doi.org/10.7910/DVN/NUKCNA">US Post Offices</a>, version 1 (2021), free for any use (CC0). They explain <a href="https://cblevins.github.io/us-post-offices/data-biography/">how the list was made</a>. The most offices open in any year, {whole.format(MOST)}, was counted from the list for this page.</p>
    </>} links={<>
      <a href={DOWNLOAD} download>Download the list (CSV)</a>
      <a href="/labs/ghost-towns">Douglas County, office by office</a>
      <a href="/labs/paper-towns">Paper towns</a>
    </>} />
  </main>;
}
