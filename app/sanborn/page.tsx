import Link from "next/link";
import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import explore from "../explore/explore.module.css";
import { LabEnd, LabPart } from "../labs/lab-frame.jsx";
import { READINGS, count, type SanbornSheet } from "../sanborn";
import data from "../sanborn-garden-city.json";
import { SanbornCompare } from "./sanborn-compare";
import styles from "./sanborn.module.css";

const title = "What vanished from downtown Garden City", description = "Slide between a 1920 fire insurance map and photos from 1939 and 2023 to see which buildings are gone.";
const url = `${PUBLIC_SITE_ORIGIN}/sanborn`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};
const sheet = data as SanbornSheet, { buildings } = sheet;
const gone = buildings.filter(building => building.in2023 === "open");
const goneAfter1939 = gone.filter(building => building.in1939 === "building" || building.in1939 === "part");

export default function Page() {
  return <main className={`kfm-look ${explore.page} ${explore.pictured}`}><div className={explore.frame}>
    <SanbornCompare sheet={sheet} total={buildings.length} gone={gone.length} />
    <LabPart title="Building by building" hint="What stands in each 1920 outline"><div id="sanborn-counts" className={explore.article}>
      <p>In 1920 the Sanborn Map Company drew the buildings of downtown Garden City so insurers could judge the fire risk. Of the {buildings.length} buildings outlined here, {gone.length} have no building on their spot in 2023. On {goneAfter1939.length} of those spots a building was still standing in 1939.</p>
      <div className={styles.scroll}><table className={styles.table}>
        <thead><tr><th scope="col">In the photo</th><th scope="col">1939</th><th scope="col">2023</th></tr></thead>
        <tbody>{READINGS.map(item => <tr key={item.reading}><th scope="row">{item.label}</th><td>{count(buildings, "in1939", item.reading)}</td><td>{count(buildings, "in2023", item.reading)}</td></tr>)}</tbody>
      </table></div>
    </div></LabPart>
    <LabPart title="What this can&rsquo;t tell you"><div className={explore.article}>
      <ul className={styles.list}>
        <li>It doesn&rsquo;t say why a building is gone. Fire, demolition and moving all look the same from above.</li>
        <li>A building on the same spot may be a newer one. Only a building record can show it is the same.</li>
        <li>The 1939 photo is blurry, so small houses and sheds often can&rsquo;t be made out. Those are counted as &ldquo;can&rsquo;t tell&rdquo;.</li>
        <li>Sheds under about 14 square meters, and buildings drawn in gray, are not outlined.</li>
      </ul>
    </div></LabPart>
    <LabPart title="Sources and method"><div id="sources" className={explore.article}>
      <p>A program traced the colored buildings on the map, and an AI model compared each outline with both photos. No one has checked those readings against city records. The map was turned and scaled to match eight street corners, which land within one meter of where they are today.</p>
      <p>Blocks near a cemetery or a former boarding school are left out of comparisons like this one, so that it can&rsquo;t point to graves. That is why Garden City was used and some other towns were not.</p>
      <ul className={styles.list}>
        <li>Map: <a href="https://www.loc.gov/item/sanborn02965_006/">Sanborn Fire Insurance Map from Garden City, Finney County, Kansas</a>, March 1920, sheet 6. Library of Congress, Geography and Map Division.</li>
        <li>1939 photo: <a href="https://services.kgs.ku.edu/arcgis13/rest/services/IMAGERY_HISTORICAL_PRE_1990/Kansas_1936_to_1939/ImageServer">Kansas aerial photos, 1936 to 1939</a>, Kansas Geological Survey. Its catalog dates the Garden City photos 1939, not 1937 as in much of the state.</li>
        <li>2023 photo: <a href="https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer">National Agriculture Imagery Program</a>, July 17, 2023. USDA and USGS.</li>
      </ul>
    </div></LabPart>
    <LabEnd><Link href="/counties/finney">The Finney County page</Link><Link href="/older-map">Play the older map game</Link></LabEnd>
  </div></main>;
}
