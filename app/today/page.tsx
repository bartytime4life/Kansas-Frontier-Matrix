import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { COUNTY_PAGES } from "../county-pages";
import { seasonYear, type TodayCounty } from "../county-today";
import { KANSAS_MAP, mapCounty } from "../kansas-county-map";
import { countyWater, readableStation } from "../kansas-watersheds";
import { countyPreview } from "../share-pictures";
import explore from "../explore/explore.module.css";
import { TodayBoard } from "./today-board";

const title = "Today in my county", description = "Pick a Kansas county for its current weather alerts, the latest weather at the nearest airport, river flow, drought, smoke, and this season's frost dates and rain.";
type Search = Promise<Record<string, string | string[] | undefined>>;
/** A link that names a county shows that county's own picture. */
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { county } = await searchParams;
  return {
    title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/today` },
    openGraph: { title, description, url: `${PUBLIC_SITE_ORIGIN}/today`, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
    ...countyPreview(county, `${PUBLIC_SITE_ORIGIN}/today?county=${county}`, "today"),
  };
}

const COUNTIES: readonly TodayCounty[] = COUNTY_PAGES.map(county => ({
  slug: county.slug, name: county.name, fips: county.fips, center: county.center, path: mapCounty(county.fips)?.path ?? "",
  gauges: (countyWater(county.fips)?.gauges ?? []).filter(gauge => gauge.reporting).map(gauge => [gauge.site, readableStation(gauge.name)] as const),
}));

export default async function Page({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const { county } = await searchParams;
  const slug = COUNTIES.find(entry => entry.slug === county)?.slug ?? null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/">← Kansas map</Link><Link href="/counties">All 105 counties</Link></header>
    <TodayBoard counties={COUNTIES} initial={slug} year={seasonYear(today)} map={{ width: KANSAS_MAP.width, height: KANSAS_MAP.height }} />
    <article className={explore.article}>
      <h2>Where these readings come from</h2>
      <p>Alerts are from the <a href="https://www.weather.gov/">National Weather Service</a>. Weather is the latest report from the nearest airport station, by way of the <a href="https://aviationweather.gov/data/metar/">Aviation Weather Center</a>. River flow is from the <a href="https://waterdata.usgs.gov/">U.S. Geological Survey</a> and is provisional. Drought is the weekly <a href="https://droughtmonitor.unl.edu/">U.S. Drought Monitor</a>, a map for broad conditions. Smoke is drawn from satellite images by analysts at <a href="https://www.ospo.noaa.gov/products/land/hms.html">NOAA&rsquo;s Hazard Mapping System</a>. Frost dates and rain are daily readings at the nearest airport, by way of the <a href="https://mesonet.agron.iastate.edu/">Iowa Environmental Mesonet</a>.</p>
      <p>The drought and smoke shares are measured here, on the 2020 Census outline of the county. An airport or a gauge describes its own spot, and conditions elsewhere in the county can differ.</p>
      <p className={explore.caution}>This page is not a warning service. It can be late, and a source can be down. For safety decisions use <a href="https://www.weather.gov/">weather.gov</a>, a weather radio, or local officials.</p>
    </article>
  </main>;
}
