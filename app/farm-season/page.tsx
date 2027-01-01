import Link from "next/link";
import { CountyPick } from "../county-pick";
import { COUNTY_PAGES } from "../county-pages";
import { KANSAS_GROUNDWATER_DOWNLOADS, KANSAS_GROUNDWATER_SOURCE } from "../kansas-groundwater";
import { LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from "../labs/lab-frame.jsx";
import { feet } from "./feet";
import { FEDERAL_LAST, farmWell, WELL_YEARS, WINTERS_NEEDED } from "./farm-wells";
import { ForageScenario, PumpingScenario } from "./season-scenarios";
import { WellPicture } from "./well-picture";
import styles from "./farm-season.module.css";

export const metadata = {
  title: "Farm season planner · Kansas Frontier Matrix",
  alternates: { canonical: "https://kansasfrontiermatrix.com/farm-season" },
  description: "See how far down the water stands in a well in your Kansas county, then estimate what pumping costs and whether the pasture will last.",
};

const seasonalChecks = [
  {
    name: "Winter · December–February",
    description: "Review well measurements and the utility tariff before setting a pumping budget. Compare dry-matter supply with winter demand.",
    href: "https://geohydro.kgs.ku.edu/geohydro/wizard/",
    source: "KGS WIZARD well measurements",
  },
  {
    name: "Spring · March–May",
    description: "Compare historical station frost and rainfall before choosing a planting or grazing window. Check recent statewide crop progress for context.",
    href: "/labs/heat-and-rain",
    source: "KFM Heat & Rain Lab",
  },
  {
    name: "Summer · June–August",
    description: "Use local pasture observations and possible precipitation scenarios to revise the forage budget. Compare weekly county drought assessments across the recorded summers.",
    href: "/labs/county-drought",
    source: "KFM County Drought Lab",
  },
  {
    name: "Fall · September–November",
    description: "Compare harvest and winter-wheat planting progress. Recheck fall freezes and forage supply before budgeting the next season.",
    href: "https://www.nass.usda.gov/statistics_by_state/Kansas/Publications/Crop_Progress_and_Condition/index.php",
    source: "USDA Kansas Crop Progress",
  },
] as const;

const COUNTIES = [...COUNTY_PAGES].sort((a, b) => a.name.localeCompare(b.name)).map(({ slug, name }) => ({ slug, name }));

export default async function FarmSeasonPage({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const asked = (await searchParams).county, { county, at, site, of, depth } = farmWell(typeof asked === "string" ? asked : "");
  const start = depth.findIndex(value => value !== null), end = depth.findLastIndex(value => value !== null), moved = Math.round(depth[end]!) - Math.round(depth[start]!);
  return <main className={`kfm-look ${styles.page}`}>
    <div className={styles.frame}>
      <LabOpening question="How far down is the water?">
        <LabPicture note={"One well each winter. Brown is dry ground, blue is water, striped is not measured."}><WellPicture name={at.name} first={WELL_YEARS[0]} depth={depth} /></LabPicture>
        <LabSay>{at.slug !== county.slug && <>No well in {county.name} was measured long enough, so this is {at.name}, the nearest one with a record. </>}In a well in {at.name}, water stood <strong>{feet(depth[start]!)} down in {WELL_YEARS[0] + start}</strong> and <strong>{feet(depth[end]!)} down in {WELL_YEARS[0] + end}</strong>{moved === 0 ? ", almost the same" : <>. It {moved > 0 ? "fell" : "rose"} {feet(Math.abs(moved))}</>}.</LabSay>
        <LabControls><CountyPick chosen={county.slug} counties={COUNTIES} /></LabControls>
      </LabOpening>

      <LabPart title="What would pumping cost?" hint="Starts with an example"><div><PumpingScenario /></div></LabPart>
      <LabPart title="Will the pasture last?" hint="Starts with an example"><div><ForageScenario /></div></LabPart>
      <LabPart title="Kansas seasonal calendar" hint="What to check, and when">
      <section id="calendar">
        <p>Use the season to find records to check. Timing varies with location, crop, and year.</p>
        <div className={styles.calendar}>
          {seasonalChecks.map(season => <article key={season.name}>
            <h3>{season.name}</h3>
            <p>{season.description}</p>
            {season.href.startsWith("/")
              ? <Link href={season.href}>{season.source}</Link>
              : <a href={season.href}>{season.source}</a>}
          </article>)}
        </div>
      </section>
      </LabPart>
      <LabPart title="Sources and method">
      <section id="references">
        <p>The picture shows one well, read in winter (December to March), before pumping starts. {of > 0
          ? `${at.name} has ${of === 1 ? "one well" : `${of} wells`} measured in at least ${WINTERS_NEEDED} winters over those years.${of > 1 ? " They were put in order by how far their water moved, and this is the one in the middle." : ""} Where some are still measured, only those count.`
          : `No well in ${at.name} was measured in enough winters to compare, so this is the one measured most often.`} It is U.S. Geological Survey well {site}. Other wells nearby can be much deeper or shallower.</p>
        <p>Well figures: <a href={KANSAS_GROUNDWATER_SOURCE.usgs.url}>{KANSAS_GROUNDWATER_SOURCE.usgs.title}</a>, {KANSAS_GROUNDWATER_SOURCE.usgs.publisher}. After {FEDERAL_LAST}, the same well in the <a href={KANSAS_GROUNDWATER_SOURCE.state.url}>Kansas Geological Survey&rsquo;s record</a>. {KANSAS_GROUNDWATER_SOURCE.state.credit} Every reading: <a href={KANSAS_GROUNDWATER_DOWNLOADS.dataset[0].href} download>to {FEDERAL_LAST}</a> and <a href={KANSAS_GROUNDWATER_DOWNLOADS.later[0].href} download>after</a>.</p>
        <dl className={styles.sources}>
          <div>
            <dt>Well levels and water use</dt>
            <dd>WIZARD reports measurements at individual wells. WIMAS has dated water-use and rights records, with current standing available from the Kansas Division of Water Resources.</dd>
            <dd className={styles.sourceLinks}>
              <a href="https://geohydro.kgs.ku.edu/geohydro/wizard/">KGS WIZARD</a>
              <a href="https://maps.kgs.ku.edu/gh/geohydro/wimas/">KDA and KGS WIMAS</a>
              <a href="https://www.agriculture.ks.gov/divisions-programs/division-of-water-resources/water-appropriation">KDA Water Appropriation</a>
            </dd>
          </div>
          <div>
            <dt>Grassland productivity</dt>
            <dd>Grass-Cast models grid-scale production for different remaining-season precipitation scenarios. Check the map issue date and use local forage estimates for your budget.</dd>
            <dd className={styles.sourceLinks}><a href="https://www.climatehubs.usda.gov/hubs/northern-plains/tools/grass-cast-grassland-productivity-forecast">USDA Climate Hubs Grass-Cast</a></dd>
          </div>
          <div>
            <dt>Seasonal weather and frost</dt>
            <dd>NOAA outlooks show regional probabilities. KFM’s Heat &amp; Rain Lab shows dated station observations. The free Farmers’ Almanac frost chart and planting-calendar preview are publisher references and do not drive these calculations.</dd>
            <dd className={styles.sourceLinks}>
              <a href="https://www.cpc.ncep.noaa.gov/products/predictions/long_range/">NOAA CPC seasonal outlooks</a>
              <Link href="/labs/heat-and-rain">KFM Heat &amp; Rain Lab</Link>
              <a href="https://www.farmersalmanac.com/average-frost-dates#:~:text=Kansas">Farmers’ Almanac Kansas frost chart</a>
              <a href="https://www.farmersalmanac.com/calendar/gardening">Farmers’ Almanac planting preview</a>
            </dd>
          </div>
        </dl>
      </section>
      </LabPart>
      <LabEnd><Link href={`/counties/${county.slug}#county-topic-water`} prefetch={false}>Water in {county.name}</Link><Link href={`/science/wheat-trade?county=${county.slug}`} prefetch={false}>Grain in {county.name}</Link><Link href="/datasets?set=groundwater" prefetch={false}>Download the well table</Link></LabEnd>
    </div>
  </main>;
}
