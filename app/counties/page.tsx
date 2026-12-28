import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { COUNTY_PAGES, countyPath } from "../county-pages";
import explore from "../explore/explore.module.css";
import { CountyDirectory } from "./county-directory";
import { KeptCounties } from "../my-places/kept-counties";
import { CountyAtlasMap } from "./county-atlas-map";
import { countyAtlas } from "../county-atlas";
import { KANSAS_MAP } from "../kansas-county-map";

const title = "Kansas counties", description = "All 105 Kansas counties: income, age, housing, education and poverty from the Census Bureau, each with a map of the county.";
export const metadata: Metadata = {
  title: "Counties · Kansas Frontier Matrix", description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/counties` },
  openGraph: { title, description, url: `${PUBLIC_SITE_ORIGIN}/counties`, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};

export default function Page() {
  const { counties, metrics } = countyAtlas();
  const map = { width: KANSAS_MAP.width, height: KANSAS_MAP.height, counties: KANSAS_MAP.counties };
  return <main className={`kfm-look ${explore.page}`}>
    <article className={explore.article}>
      <h1>Counties</h1>
      <p>Pick your county on the map or from the list to see its people, water, weather, farms and history.</p>
      <KeptCounties counties={COUNTY_PAGES.map(({ fips, slug, name }) => ({ fips, slug, name }))} />
    </article>
    <CountyAtlasMap counties={counties} metrics={metrics} map={map} eras={KANSAS_MAP.eras} through={KANSAS_MAP.source.boundaries.through} />
    <article className={explore.article}>
      <h2>Find a county</h2>
      <CountyDirectory counties={COUNTY_PAGES.map(county => ({ name: county.name, href: countyPath(county) }))} />
      <p><Link href="/labs/observatory">Compare two counties, or all 105, in the County Observatory →</Link> · <Link href="/records">Kansas records →</Link> · <Link href="/datasets">Download the county datasets →</Link></p>
      <h2>More to do with a county</h2>
      <ul>
        <li><Link href="/today">Today in my county</Link> shows current warnings, weather, rivers and drought.</li>
        <li><Link href="/my-places">My places</Link> keeps the counties and rivers you choose together.</li>
        <li><Link href="/kansas-through-time">Kansas through time</Link> puts every county table on one time slider, with a 3D view.</li>
        <li><Link href="/journey">The Kansas journey</Link> follows the county you pick through the state’s history in 3D.</li>
        <li><Link href="/county-family-tree">County family tree</Link> shows which older counties each one was created from.</li>
        <li><Link href="/county-poster">County posters and postcards</Link> gives you a picture of any county to print.</li>
        <li><Link href="/kansas-guess">Kansas Guess</Link> is a daily puzzle: name the county from its population line or its shape.</li>
        <li><Link href="/older-map">Which map is older?</Link> shows two old maps of one place.</li>
      </ul>
    </article>
  </main>;
}
