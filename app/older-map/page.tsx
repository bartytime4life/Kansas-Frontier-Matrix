import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES } from "../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import type { MapPair } from "../older-map";
import pairs from "../older-map-pairs.json";
import { linkPreview } from "../share-pictures";
import explore from "../explore/explore.module.css";
import { OlderMapGame } from "./older-map-game";

const title = "Which map is older?", description = "Two old maps of the same Kansas place. Pick the older one, then slide between them to see what changed.";
const url = `${PUBLIC_SITE_ORIGIN}/older-map`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  ...linkPreview({ title, description, url, picture: "older-map", alt: "Two old maps of the same Kansas town, lettered A and B. Which one is older?" }),
};

const PAIRS = pairs as unknown as readonly MapPair[];
const COUNTY_NAMES = Object.fromEntries(COUNTY_PAGES.filter(({ slug }) => PAIRS.some(pair => pair.county === slug)).map(({ slug, name }) => [slug, name]));

export default function Page() {
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/">← Kansas map</Link><Link href="/kansas-guess">Play Kansas Guess</Link></header>
    <article className={explore.article}>
      <h1>{title}</h1>
      <p>Both maps show the same ground. Look at the roads, railroads, water and town edges, then pick the older map.</p>
    </article>
    <OlderMapGame pairs={PAIRS} countyNames={COUNTY_NAMES} url={url} />
    <article className={explore.article}>
      <h2>About the maps</h2>
      <p>These are parts of topographic maps from the U.S. Geological Survey&rsquo;s <a href="https://ngmdb.usgs.gov/topoview/">Historical Topographic Map Collection</a>. They are free to use.</p>
      <p>The year is the map&rsquo;s own date in that collection. Surveyors often worked some years before it, and some copies were printed later, so a year does not date every road or building. A thing missing from a map may have been left out rather than not yet built.</p>
      <p>Each pair was lined up and cut to the same square. Paper color was evened out, because yellowed paper would give the answer away. Older maps were often drawn at a smaller scale, so they can look coarser here.</p>
      <p>Your answers are kept in this browser only and are not sent anywhere.</p>
    </article>
  </main>;
}
