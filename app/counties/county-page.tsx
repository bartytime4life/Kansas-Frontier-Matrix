import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import {
  COUNTY_FACTS_SOURCES, COUNTY_PAGES, comparedWith, count, countyBridgesHref, countyMapHref,
  countyObservatoryHref, countyPage, countyPath, dollars, number, percent, populationChange, years,
} from "../county-pages";
import { LANDING_GUIDES } from "../landing-guides";
import explore from "../explore/explore.module.css";
import styles from "./counties.module.css";
import { CountyWarningPlace } from "./county-now";
import { CountyArrival } from "./county-arrival";
import { CountyHistorySection } from "./county-history";
import { CountyTownsSection } from "./county-towns";
import { CountyWaterSection } from "./county-water";
import { CountyRiversSection } from "./county-rivers";
import { CountyGroundwaterSection } from "./county-groundwater";
import { CountyStormsSection } from "./county-storms";
import { CountyFarmsSection } from "./county-farms";
import { CountyCropsSection } from "./county-crops";
import { CountyCattleSection } from "./county-cattle";
import { CountyIncomeSection } from "./county-income";
import { CountyJobsSection } from "./county-jobs";
import { CountyHousingSection } from "./county-housing";
import { CountyInsuranceSection } from "./county-insurance";
import { CountyPopulationSection } from "./county-population";
import { CountyAgeSection } from "./county-age";
import { CountyEarthquakesSection } from "./county-earthquakes";
import { CountyWellsSection } from "./county-wells";
import { CountyClimateSection } from "./county-climate";
import { countyPreview } from "../share-pictures";
import { CountyLocator } from "./county-locator";
import { CountyFold, CountyTopic } from "./county-fold";
import { topicHolds } from "./county-topics";
import { CountySections } from "./county-sections";
import { SiteMenu } from "../site-menu";
import { CountyToday } from "../today/today-board";
import { countyWater, readableStation } from "../kansas-watersheds";

const description = (name: string, period: string) =>
  `${name}, Kansas at a glance: history since its founding, census population since 1860, its towns, watersheds and stream gauges, climate since 1895, storm history since 1950, farms, earthquakes since 1973, population, household income, age, home values, rent, education and poverty from the Census Bureau (${period} survey), its bridges in the KDOT inventory, and a map of the county.`;

/** A figure and its margin of error. On a narrow screen the margin moves to the next line whole. */
const keepTogether = (figure: string) => { const at = figure.indexOf("("); return <>{figure.slice(0, at)}<b>{figure.slice(at)}</b></>; };

export function countyMetadata(slug: string): Metadata {
  const county = countyPage(slug);
  if (!county) return {};
  const url = `${PUBLIC_SITE_ORIGIN}${countyPath(county)}`, title = `${county.name}, Kansas`;
  const text = description(county.name, county.latest.period);
  return {
    title: `${title} · Kansas Frontier Matrix`, description: text, alternates: { canonical: url },
    ...countyPreview(slug, url),
  };
}

export function CountyPage({ slug }: { slug: string }) {
  const county = countyPage(slug);
  if (!county) notFound();
  const { latest, earlier, population, bridges } = county, href = countyMapHref(county);
  const [relation, share] = populationChange(population);
  const position = COUNTY_PAGES.indexOf(county);
  const before = COUNTY_PAGES[(position + COUNTY_PAGES.length - 1) % COUNTY_PAGES.length], after = COUNTY_PAGES[(position + 1) % COUNTY_PAGES.length];
  return <main className={`${explore.page} ${styles.countyPage}`}>
    <header className={styles.over}><SiteMenu small /><CountyWarningPlace /></header>
    <CountyArrival fips={county.fips} />
    <article id="county-everything" className={`kfm-look kfm-paper ${explore.article} ${styles.countyArticle}`}>
      <div className={styles.foldHead}><h2>More about {county.name}</h2><CountySections /></div>
        <section aria-labelledby="county-today" className={styles.topic}><CountyToday county={{ slug: county.slug, name: county.name, fips: county.fips, center: county.center, gauges: (countyWater(county.fips)?.gauges ?? []).filter(gauge => gauge.reporting).map(gauge => [gauge.site, readableStation(gauge.name)] as const) }} /></section>
        <CountyTopic id="weather" title="Weather" holds={topicHolds("weather", county.fips)}>
          <CountyClimateSection fips={county.fips} name={county.name} />
          <CountyStormsSection fips={county.fips} name={county.name} />
        </CountyTopic>
        <CountyTopic id="water" title="Water" holds={topicHolds("water", county.fips)}>
          <CountyWaterSection fips={county.fips} name={county.name} />
          <CountyRiversSection fips={county.fips} name={county.name} />
          <CountyGroundwaterSection fips={county.fips} name={county.name} />
        </CountyTopic>
        <CountyTopic id="farms" title="Farms" holds={topicHolds("farms", county.fips)}>
          <CountyFarmsSection fips={county.fips} name={county.name} />
          <CountyCropsSection fips={county.fips} name={county.name} />
          <CountyCattleSection fips={county.fips} name={county.name} />
        </CountyTopic>
        <CountyTopic id="people" title="People" holds={topicHolds("people", county.fips)}>
          <p>The Census Bureau estimates that <strong>{number(population.value)}</strong> people lived in {county.name} on July 1, {population.year}. That is {relation} its estimate of {number(population.baseValue)} for July 1, {population.baseYear}{share && ` (${share})`}.</p>
          <CountyPopulationSection fips={county.fips} name={county.name} />
          <CountyAgeSection fips={county.fips} name={county.name} />
          <CountyTownsSection fips={county.fips} name={county.name} />
          <CountyFold id="county-glance" title={`At a glance, ${latest.period}`} gist="Income, homes, rent and schooling">
      <p>The ± value shows the 90% margin of error for American Community Survey estimates.</p>
      <ul className={styles.facts}>
        <li><span>Median household income</span><strong>{keepTogether(dollars(latest.medianIncome))}</strong><em>in {latest.period.slice(-4)} dollars</em></li>
        <li><span>Median age</span><strong>{keepTogether(years(latest.medianAge))}</strong><em>{earlier.period} estimate {years(earlier.medianAge)}<br />{comparedWith(latest.medianAge, earlier.medianAge, latest.period)}</em></li>
        <li><span>Median home value</span><strong>{keepTogether(dollars(latest.medianHomeValue))}</strong><em>owner-occupied homes</em></li>
        <li><span>Median rent</span><strong>{keepTogether(dollars(latest.medianRent))}</strong><em>per month, with utilities</em></li>
        <li><span>Adults 25 and over with a bachelor&rsquo;s degree or higher</span><strong>{keepTogether(percent(latest.educationPct))}</strong><em>{earlier.period} estimate {percent(earlier.educationPct)}<br />{comparedWith(latest.educationPct, earlier.educationPct, latest.period)}</em></li>
        <li><span>People below the poverty line</span><strong>{keepTogether(percent(latest.povertyPct))}</strong><em>{earlier.period} estimate {percent(earlier.povertyPct)}<br />{comparedWith(latest.povertyPct, earlier.povertyPct, latest.period)}</em></li>
        <li><span>Homes lived in by their owner</span><strong>{keepTogether(percent(latest.ownerOccupiedPct))}</strong><em>of occupied homes</em></li>
        <li><span>Housing units</span><strong>{keepTogether(count(latest.housingUnits))}</strong><em>{earlier.period} estimate {count(earlier.housingUnits)}</em></li>
      </ul>
          </CountyFold>
          <CountyJobsSection fips={county.fips} name={county.name} />
          <CountyHousingSection fips={county.fips} name={county.name} />
          <CountyIncomeSection fips={county.fips} name={county.name} />
          <CountyInsuranceSection fips={county.fips} name={county.name} />
        </CountyTopic>
        <CountyTopic id="ground" title="Ground" holds={topicHolds("ground", county.fips)}>
          <CountyEarthquakesSection fips={county.fips} name={county.name} />
          <CountyWellsSection fips={county.fips} name={county.name} />
      <CountyFold id="county-bridges" title="Bridges" gist={`${number(bridges.records)} bridge records`}>
      <p>The Kansas Department of Transportation&rsquo;s bridge inventory lists <strong>{number(bridges.records)}</strong> bridge records in {county.name}: {number(bridges.state)} on state highways and {number(bridges.local)} on local roads.{bridges.oldestYear !== null && <> The oldest recorded built year is {bridges.oldestYear}.</>}{bridges.longestFt !== null && <> The longest structure is {number(bridges.longestFt)} feet.</>}</p>
      <p>{bridges.closed === 0 ? "None is recorded as closed to traffic." : `${number(bridges.closed)} ${bridges.closed === 1 ? "is" : "are"} recorded as closed to traffic.`}{bridges.register > 0 && ` ${number(bridges.register)} local-road ${bridges.register === 1 ? "bridge is" : "bridges are"} marked as on the National Register of Historic Places.`}</p>
      <p><a href={countyBridgesHref(county)}>Open the map on {county.name}&rsquo;s bridges →</a> · <Link href="/explore/kansas-bridges">About the bridge layers</Link></p>
      <p className={styles.source}>Inventory as of {COUNTY_FACTS_SOURCES.bridges.inventoryAsOf}. These are inventory records, which are not always one physical bridge each. A recorded status is the inventory&rsquo;s own attribute, not a current safety assessment or permission to enter a structure.</p>
      </CountyFold>
          <CountyFold id="county-map" title="On the map" gist={`Where ${county.name} is`}>
          <figure className={styles.where}>
            <CountyLocator fips={county.fips} name={county.name} />
            <figcaption className={styles.locatorCaption}>{county.name} in Kansas. Pick any other county to go to its page.</figcaption>
          </figure>
          <p><a href={href}>Open the expert map on {county.name} →</a></p>
          <p>These guides explain its main layers:</p>
          <ul>{LANDING_GUIDES.map(guide => <li key={guide.slug}><Link href={`/explore/${guide.slug}`}>{guide.title}</Link></li>)}</ul>
          </CountyFold>
        </CountyTopic>
        <CountyTopic id="history" title="History" holds={topicHolds("history", county.fips)}>
          <CountyHistorySection fips={county.fips} name={county.name} />
          <ul className={styles.stories}>
            <li><Link href={`/journey?county=${county.slug}`}>Follow {county.name} through Kansas history in 3D →</Link></li>
            <li><Link href={`/county-family-tree?county=${county.slug}`}>See {county.name}&rsquo;s family tree →</Link></li>
            <li><Link href="/kansas-through-time">Watch every county change through time →</Link></li>
          </ul>
        </CountyTopic>
      <CountyFold id="county-numbers" title="Sources and method" gist="How the Census figures are made and compared">
      <p className={styles.source}>The U.S. Census Bureau publishes July 1 population estimates for {population.baseYear} and {population.year}. A later release can revise earlier years, and the page gives the two estimates without saying why they differ.</p>
      <p className={styles.source}>The U.S. Census Bureau&rsquo;s American Community Survey 5-year estimates summarize {earlier.period} and {latest.period}. Dollar amounts use each period&rsquo;s final year and appear for {latest.period} only.</p>
      <p className={styles.source}>The <a href="https://www2.census.gov/programs-surveys/acs/tech_docs/statistical_testing/2025_Instructions_for_Stat_Testing_ACS.pdf">Census Bureau comparison method</a> uses both periods&rsquo; margins of error. “Difference uncertain” means the survey does not establish a change at the 90% confidence level. The education and poverty figures use margins of error derived from Census estimates.</p>
      <p className={explore.caution}>The Census estimates and the state’s bridge list come straight from their sources, and we have not checked them.</p>
      </CountyFold>
    </article>
    <nav className={`kfm-look ${styles.next}`} aria-label="What to do next">
      <ul>
        <li><Link href={countyObservatoryHref(county)}><strong>Compare it</strong><span>Set {county.name} beside another county</span></Link></li>
        <li><Link href={`/county-poster?county=${county.slug}`}><strong>Print or share it</strong><span>A poster or a postcard of {county.name}</span></Link></li>
        <li><Link href={`/kansas?place=${county.slug}`}><strong>Back to Kansas</strong><span>See {county.name} on the land with the others</span></Link></li>
      </ul>
      <p><Link href={countyPath(before)}>← {before.name}</Link> <Link href="/counties">All 105 counties</Link> <Link href={countyPath(after)}>{after.name} →</Link></p>
    </nav>
  </main>;
}
