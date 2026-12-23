import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES } from "../../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import crops from "../harvest-since-1866/crops.module.css";
import { FIRST_YEAR, LAST_FULL_YEAR, LAST_YEAR, LATEST_MONTHS, MONTHS, readView, REGIONS, regionSlug, WEATHER } from "./twin-model";
import { WeatherTwin, type Place } from "./weather-twin";

const title = "Weather twin", description = `Find the past year whose weather was most like this one in Kansas, or in your part of it, from monthly temperature and rain since ${FIRST_YEAR}.`;
const url = `${PUBLIC_SITE_ORIGIN}/labs/weather-twin`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};

const COUNTIES: Place[] = COUNTY_PAGES.map(county => ({ slug: county.slug, name: county.name, area: WEATHER.counties[county.fips] }));
const PLACES = [...REGIONS.map(regionSlug), ...COUNTIES.map(county => county.slug)];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const view = readView(await searchParams, PLACES);
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false}>← Labs</Link><a href="/labs?story=climate-stripes">Climate Stripes</a></header>
    <article className={explore.article}>
      <p className={explore.kicker}>Monthly weather since {FIRST_YEAR}</p>
      <h1>{title}</h1>
      <p>Which past year had weather most like this one? Pick a place and a year to find out. It looks back only. It is not a forecast.</p>
    </article>
    <WeatherTwin counties={COUNTIES} initial={view} />
    <article className={explore.article}>
      <h2>How the match is made</h2>
      <ul className={crops.notes}>
        <li>Two years are compared month by month: January with January, July with July. A wet spring does not match a wet fall.</li>
        <li>Each difference is measured against how much that month usually changes from year to year. That puts degrees and inches on one scale, and every month counts the same.</li>
        <li>{LATEST_MONTHS < 12 ? `${LAST_YEAR} runs only through ${MONTHS[LATEST_MONTHS - 1]} so far, so it is compared with the same months of other years, and other years are not matched to it.` : `Every year has all twelve months.`}</li>
        <li>The temperatures are the actual ones, with no adjustment for warming. Recent years are warmer overall, so a warm year often matches a recent one.</li>
        <li>There is always a closest year, even when nothing is very close. Two years with the same monthly numbers can still have had different storms, freezes and dry spells.</li>
      </ul>
      <h2>Where this comes from</h2>
      <p>NOAA National Centers for Environmental Information, <a href="https://www.ncei.noaa.gov/access/monitoring/climate-at-a-glance/divisional/mapping">U.S. Climate Divisional Database</a> (nClimDiv), files dated {`${MONTHS[Number(WEATHER.source.edition.slice(4, 6)) - 1]} ${Number(WEATHER.source.edition.slice(6))}, ${WEATHER.source.edition.slice(0, 4)}`}. The figures are averages over the whole state or region, estimated from weather stations. There were fewer stations in the early years, and NOAA may still revise recent months. Rain and snow means the water in both, with snow measured melted.</p>
      <p>NOAA divides Kansas into nine climate regions. Picking a county uses the figures for its whole region, not for the county alone. The usual range covers {FIRST_YEAR} to {LAST_FULL_YEAR}.</p>
    </article>
  </main>;
}
