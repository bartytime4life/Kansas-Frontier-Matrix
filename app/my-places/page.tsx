import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { COUNTY_PAGES } from "../county-pages";
import { KANSAS_MAP, mapCounty } from "../kansas-county-map";
import { countyWater, readableStation } from "../kansas-watersheds";
import explore from "../explore/explore.module.css";
import { PlacesBoard, type KeepableCounty, type KeepableRiver } from "./places-board";

const title = "My places", description = "Keep a few Kansas counties and rivers and see their weather alerts, weather, drought and river flow together. Your list stays in your browser.";
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/my-places` },
  openGraph: { title, description, url: `${PUBLIC_SITE_ORIGIN}/my-places`, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};

const COUNTIES: readonly KeepableCounty[] = COUNTY_PAGES.map(({ slug, name, fips, center }) => ({ slug, name, fips, center, path: mapCounty(fips)?.path ?? "" }));
const RIVERS: readonly KeepableRiver[] = COUNTY_PAGES.flatMap(({ fips }) => (countyWater(fips)?.gauges ?? []).filter(gauge => gauge.reporting)
  .map(gauge => ({ site: gauge.site, name: readableStation(gauge.name), fips })).sort((a, b) => a.name.localeCompare(b.name)));

export default function Page() {
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/">← Kansas map</Link><Link href="/counties">All 105 counties</Link></header>
    <PlacesBoard counties={COUNTIES} rivers={RIVERS} map={{ width: KANSAS_MAP.width, height: KANSAS_MAP.height }} />
    <article className={explore.article}>
      <h2>About this page</h2>
      <p>Your list is saved in this browser only. There is no account, and the list is not sent to this site. It will not appear on your other devices, and clearing this site&rsquo;s browser data removes it.</p>
      <p>Alerts are from the <a href="https://www.weather.gov/">National Weather Service</a>. Weather is the latest report from the nearest airport station, by way of the <a href="https://aviationweather.gov/data/metar/">Aviation Weather Center</a>. Drought is the weekly <a href="https://droughtmonitor.unl.edu/">U.S. Drought Monitor</a>. River flow is from the <a href="https://waterdata.usgs.gov/">U.S. Geological Survey</a> and is provisional.</p>
      <p className={explore.caution}>This page is not a warning service. It can be late, and a source can be down. For safety decisions use <a href="https://www.weather.gov/">weather.gov</a>, a weather radio, or local officials.</p>
    </article>
  </main>;
}
