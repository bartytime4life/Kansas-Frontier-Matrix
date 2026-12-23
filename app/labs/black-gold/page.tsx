import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES, countyPath } from "../../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import countyMap from "../../kansas-county-map.generated.json";
import { OilGasMap } from "./oil-gas-map";
import { OIL_GAS } from "./oil-gas-model";

const [first, last] = OIL_GAS.years;
const title = "Kansas oil and gas by county", description = `Play Kansas oil and natural gas production by county, ${first} to ${last}, with statewide totals since ${OIL_GAS.state.years[0]}.`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/black-gold` } };

export default function Page() {
  const paths = new Map(COUNTY_PAGES.map(county => [county.fips, countyPath(county)]));
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false}>← Labs</Link><a href="/labs/source-records?study=black-gold">Lease record table</a></header>
    <article className={explore.article}>
      <p className={explore.kicker}>Production map and timeline</p>
      <h1>{title}</h1>
      <p>Move the slider, or press play, to see where Kansas oil and natural gas came from each year from {first} to {last}. Pick a county to follow its own line.</p>
    </article>
    <OilGasMap data={OIL_GAS} width={countyMap.width} height={countyMap.height} counties={countyMap.counties.map(({ fips, name, path }) => ({ fips, name, path, href: paths.get(fips)! }))} />
    <article className={explore.article}>
      <h2>Where this comes from</h2>
      <p>The Kansas Geological Survey adds up production reported for each lease. The University of Kansas prints the county totals in its yearly <a href="https://ksdata.ku.edu/ksdata/ksah/">Kansas Statistical Abstract</a>, three years at a time. The newest year in each edition is often incomplete, so every year here is read from the last readable edition that prints it. The most recent years may still be revised.</p>
      <p>For each year, the counties were added up and compared with the printed state total. All {OIL_GAS.checks.length} tables match within 0.02%. A gray county has no production listed that year. These are amounts produced, not the number, place or condition of wells.</p>
      <p>Source: Kansas Geological Survey, through the Institute for Policy &amp; Social Research, University of Kansas. Read on {OIL_GAS.capturedAt}.</p>
    </article>
  </main>;
}
