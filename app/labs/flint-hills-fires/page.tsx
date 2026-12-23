import type { Metadata } from "next";
import Link from "next/link";
import { COUNTY_PAGES, countyPath } from "../../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import { FiresMap } from "./fires-map";
import { burnedAtLeast, DOWNLOAD, FIRES, FIRST, FOLDER, HALF, LAST, WHOLE_FROM } from "./fires-model";

const title = "Flint Hills fires", description = `See which parts of the Kansas Flint Hills burned each spring, ${FIRST} to ${LAST}, and how often the same ground burns.`;
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/flint-hills-fires` } };
const million = (acres: number) => `${(acres / 1e6).toFixed(1)} million`, thousand = (acres: number) => new Intl.NumberFormat("en-US").format(Math.round(acres / 1000) * 1000);

export default function Page() {
  const links = Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, countyPath(county)]));
  return <main className={explore.page}>
    <header className={explore.header}><Link href="/labs" prefetch={false}>← Labs</Link><a href={DOWNLOAD} download>Download the table (CSV)</a></header>
    <article className={explore.article}>
      <p className={explore.kicker}>Burned ground, seen from space</p>
      <h1>{title}</h1>
      <p>Every spring, large parts of the Flint Hills burn. From {WHOLE_FROM} to {LAST}, satellites saw about {million(burnedAtLeast(1))} acres of Kansas burn at least once. About {thousand(burnedAtLeast(HALF))} acres burned in {HALF} or more of those {FIRES.springs} springs.</p>
    </article>
    <FiresMap links={links} />
    <article className={explore.article}>
      <h2>Things to look for</h2>
      <p>The brightest ground is in Chase County, southwest of Emporia. The dark branching lines are mostly creek and river valleys. The wide dark band across the north is the Kansas River valley. The bright patch between Junction City and Manhattan is Fort Riley.</p>
      <h2>Reading the numbers</h2>
      <p><strong>Do not compare years before {WHOLE_FROM} with later ones.</strong> The early records are single fires, not the whole region. In 2003 this dataset has about 144,000 acres in Kansas and Oklahoma together. <a href="https://digitalcommons.unl.edu/greatplainsresearch/1214">A Kansas State University study</a> of the same region mapped about 2.7 million acres that year. Seven years between {FIRST} and 2008 have no records at all.</p>
      <p>Treat later years as a minimum too. Fires can be missed when clouds hide the ground, or when the grass greens up before a satellite passes. The same study mapped about 3.0 million acres in 2009 and 2.2 million in 2010, where these outlines hold about 2.5 million and 1.2 million. The low years 2012 and 2013 are low in <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC6704483/">other satellite records</a> as well.</p>
      <p>The records cover spring only. They seldom say whether a fire was planned or a wildfire, and never who set it. A computer drew the outlines from {WHOLE_FROM} on, and fires under three acres are left out.</p>
      <h2>Where this comes from</h2>
      <p>U.S. Geological Survey and USDA Forest Service, <a href="https://doi.org/10.5066/P97UMU6K">Prairie Fire Assessment of Burned Areas Boundaries</a>, version 12.0. Public domain. Acres here are measured from the outlines, cut at the Kansas line, and count ground once a year. For 15 satellite images from {WHOLE_FROM} on, the outlines cover a different area than the acres listed beside them, usually more. Both figures are kept in the <a href={`${FOLDER}/source_records.csv`} download>list of source records</a>.</p>
      <p>County lines: U.S. Census Bureau, 2023. Shares are of the whole area inside each county line, including counties that lie only partly in the Flint Hills.</p>
    </article>
  </main>;
}
