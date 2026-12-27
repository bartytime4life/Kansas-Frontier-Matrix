import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES } from "../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { journeyData } from "../journey-data";
import { countyFact, countyPreview, linkPreview, sharePictures } from "../share-pictures";
import { Journey, type JourneyShare } from "./journey";
import styles from "./journey.module.css";

const title = "The Kansas journey", description = "Pick your county and travel through Kansas in 3D: the land, the treaties, the county lines, the settlement rush, the Dust Bowl, the 1951 flood, falling well water, storms and the live weather and rivers right now.";
const url = `${PUBLIC_SITE_ORIGIN}/journey`;
type Props = { searchParams: Promise<{ county?: string | string[] }> };
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { county } = await searchParams;
  return {
    title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
    ...countyPreview(county, `${url}?county=${county}`, "its journey through history") ?? linkPreview({ title, description, url, picture: "journey", alt: "Kansas in 3D, every county a column as tall as its 1930 population. Pick your county and follow it through history." }),
  };
}

/** The journey's own picture, and each county's, for whichever one the visitor follows. */
const SHARE: JourneyShare = { kansas: sharePictures("journey"), counties: Object.fromEntries(COUNTY_PAGES.map(({ fips, slug }) => [fips, { ...sharePictures(slug), fact: countyFact(fips).sentence }])) };

export default async function Page({ searchParams }: Props) {
  const { county } = await searchParams, data = journeyData();
  return <main>
    <Journey data={data} share={SHARE} url={url} initial={data.counties.find(item => item.slug === county)?.fips ?? null} />
    <section className={styles.notes} aria-labelledby="journey-sources">
      <h2 id="journey-sources">What is real here</h2>
      <p>Every height and color on the map is a published figure for that county and year. Nothing is filled in between: where a county has no figure it stays gray and low. The dust, the lightning glow and the sky are only there for mood.</p>
      <p>The &ldquo;Right now&rdquo; chapter is the one part that is not a finished record. Each temperature is the latest report from the nearest airport station within about 75 miles, so neighboring counties can share one. Each river column is the largest flow a U.S. Geological Survey gauge in that county last reported in the past day. Those columns use a square-root scale too. If a source is down, the map stays gray and says so. For safety decisions use <a href="https://www.weather.gov/">weather.gov</a>, a weather radio or local officials.</p>
      <p>The ground is measured elevation, stretched about 40 times so you can see it. The columns are not to the map&rsquo;s scale. People and storm columns use a square-root scale, so the largest counties do not flatten the rest. River columns do too, and stop growing at 16 times a usual year. Counties are drawn on today&rsquo;s outlines, and early counts cover each county as it was then.</p>
      <p>The treaty areas come from one federal account, compiled by Charles C. Royce in 1899. They are not legal boundaries and do not settle title or the sovereignty of any nation. The nations&rsquo; own histories tell more than these dates can.</p>
      <p>Sources: ground from the U.S. Geological Survey&rsquo;s 3D Elevation Program; treaty areas from the <a href="https://catalog.data.gov/dataset/tribal-lands-ceded-to-the-united-states-feature-layer">U.S. Forest Service</a>; county lines from the Newberry Library&rsquo;s <a href="https://publications.newberry.org/ahcb/">Atlas of Historical County Boundaries</a> (CC BY-NC-SA 2.5); census counts from the <a href="https://ksdata.ku.edu/ksdata/ksah/population/">Kansas Statistical Abstract</a>; drought from NOAA&rsquo;s <a href="https://doi.org/10.7289/V5M32STR">county climate database</a>; river flow and well levels from U.S. Geological Survey gauges and wells; live weather from the <a href="https://aviationweather.gov/data/metar/">Aviation Weather Center</a> and live flow from the <a href="https://waterdata.usgs.gov/">U.S. Geological Survey</a>; storms from NOAA&rsquo;s <a href="https://www.ncei.noaa.gov/stormevents/">Storm Events Database</a>; population since 1980 from the U.S. Census Bureau. The Dust Bowl account is from the <a href="https://www.weather.gov/ddc/BlackSunday1935">National Weather Service in Dodge City</a> and the flood account from the <a href="https://www.weather.gov/top/1951_flood">National Weather Service in Topeka</a>. Every table is free on <Link href="/datasets">Dataset downloads</Link>.</p>
    </section>
  </main>;
}
