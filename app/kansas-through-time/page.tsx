import type { Metadata } from "next";
import Link from "next/link";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { KANSAS_STORIES } from "../kansas-stories";
import { kansasThroughTime, THROUGH_TIME_LAST, THROUGH_TIME_LAST_WINTER, THROUGH_TIME_MAP } from "../kansas-through-time";
import explore from "../explore/explore.module.css";
import ground from "../journey/ground.generated.json";
import styles from "./through-time.module.css";
import { splitFigures } from "./later";
import { TimeExplorer } from "./time-explorer";
import { linkPreview } from "../share-pictures";

const title = "Kansas through time", description = `Play Kansas from 1855 to ${THROUGH_TIME_LAST}: county lines as they were drawn, census population and density each decade, temperature, rain and drought since 1895, river flow since 1896, groundwater levels from 1961 to ${THROUGH_TIME_LAST_WINTER}, wheat and corn harvests since 1926 and 1958, cattle since 1975, poverty estimates since 1993, yearly population change since 1980, the share of people 65 and older since 1990, private jobs since 1998, new homes permitted since 1990, the share of people under 65 without health insurance since 2008, storm records since 1950 and earthquakes since 1973, on one time slider, as a 3D model of the state or a flat map.`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/kansas-through-time` },
  ...linkPreview({ title, description, url: `${PUBLIC_SITE_ORIGIN}/kansas-through-time`, picture: "kansas-through-time", alt: "All 105 Kansas counties as one block of land, taller where 2012 was warmer than usual." }),
};

export default function Page() {
  const { now } = splitFigures(kansasThroughTime());
  return <main className={`${explore.page} ${styles.page}`}>
    <section className={styles.stage} aria-label="Time explorer">
      <TimeExplorer data={now} map={THROUGH_TIME_MAP} groundHref={ground.href} stories={KANSAS_STORIES} />
    </section>
    <article className={explore.article}>
      <p>Drag the land or the year control, or press play, to watch Kansas from the first territorial counties of 1855 to today. The county lines are the ones the law drew that year. Shade them by census population, by people per square mile, by each year&rsquo;s temperature, rain or drought against the county&rsquo;s own long-term average, by how full its rivers ran, by how far its well water fell, by acres of wheat or corn harvested, by cattle on hand, by the share of people in poverty, by how much each county grew or shrank since 1980, by the share of its people 65 and older, by paid private jobs, by new homes permitted, by the share without health insurance, by storm records or by earthquakes; every one of them stands up in 3D and shades the flat map. Or start with a <a href="#stories">Kansas story</a>, from Bleeding Kansas to the Greensburg tornado. For one guided story, take <Link href="/journey">the Kansas journey</Link>.</p>
      <h2>What you are seeing</h2>
      <p className={styles.source}>Every shade and height is a released figure. A year between two censuses shows the latest census before it, and the line above the map says which. Nothing is interpolated or simulated here. The one modelled input is the climate: NOAA builds its county temperature, precipitation and drought figures by gridding weather-station records and averaging the grid over each county, so those layers are NOAA&rsquo;s estimates, not readings from one station. River flow is measured at USGS stream gauges; a county is gray in a year when none of its gauges with a long record measured that whole year, and nothing fills the gap. The 3D view stands the same numbers on the same county lines, on ground drawn from USGS elevation. Measures with a normal rise above or sink below a gold line; counts use a square-root scale so the largest counties do not flatten the rest. A flat gray county has no figure. The movement from one year to the next is only animation: once a county comes to rest, its height is that year&rsquo;s figure. The sound works the same way, one note for each new figure, rounded to the nearest note of a five-note scale. The 3D view leaves out Kansas Territory land that is now in Colorado; the flat map shows it.</p>
      <p className={styles.source}>Census counts cover each county as it existed that year, so early numbers do not cover the same land as later ones. Counties that the legislature later dissolved or merged, and the Kansas Territory counties that are now in Colorado, are hatched; the census table has no counts for them. Land that was in no county is drawn dark with a dashed edge. Before 1861 the frame widens to take in the territory west to the Rockies. The boundary atlas ends in 2000; later years use today&rsquo;s lines.</p>
      <p className={styles.source}>Sources: county boundaries from the Newberry Library&rsquo;s <a href="https://publications.newberry.org/ahcb/">Atlas of Historical County Boundaries</a> and census counts from the <a href="https://ksdata.ku.edu/ksdata/ksah/population/">Kansas Statistical Abstract</a>, both via Kansas county history v2; storms from NOAA Storm Events via Kansas county storm history v1; earthquakes from the USGS ComCat catalog via Kansas county earthquakes v1; temperature, precipitation and the Palmer Drought Severity Index from NOAA&rsquo;s <a href="https://doi.org/10.7289/V5M32STR">nClimDiv county database</a> via Kansas county climate v1; river flow from USGS stream gauges via Kansas river flow v1; groundwater from USGS winter well measurements via Kansas groundwater levels v1; wheat and corn from USDA NASS county estimates via Kansas county crops v1; cattle from USDA NASS county estimates via Kansas county cattle v1; poverty from the Census Bureau&rsquo;s Small Area Income and Poverty Estimates via Kansas county income and poverty v2; yearly population from the Census Bureau&rsquo;s Population Estimates Program via Kansas county population estimates v1; ages from the same program via Kansas county age profiles v1; jobs from the Census Bureau&rsquo;s County Business Patterns via Kansas county jobs by industry v1; new homes from the Census Bureau&rsquo;s Building Permits Survey via Kansas county building permits v1; health insurance from the Census Bureau&rsquo;s Small Area Health Insurance Estimates via Kansas county health insurance v1. Each county page has the details and downloads: <Link href="/counties">pick a county</Link>.</p>
    </article>
  </main>;
}
