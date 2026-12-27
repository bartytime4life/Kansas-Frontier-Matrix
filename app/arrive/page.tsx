import type { Metadata } from "next";
import { RETURNING, sceneAt } from "../arrive-model";
import { COUNTY_PAGES } from "../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import averages from "../journey/ground.generated.json";
import ground from "../light-table/ground.generated.json";
import records from "../light-table/records.generated.json";
import { Arrive } from "./arrive";

// Direct visits to "/" are answered with this page (server/opening-view.mjs); the full map stays at "/" for every other
// way in. The still picture matches the light in Kansas at the moment of the visit, so the page is never prebuilt.
export const dynamic = "force-dynamic";
const title = "Kansas Frontier Matrix", description = "See Kansas as it is right now, lit by the real sun, moon and stars. Pick your county and follow its land, people, weather and history.";
export const metadata: Metadata = {
  title, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/` },
  openGraph: { title, description, url: PUBLIC_SITE_ORIGIN, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};

const moment = () => Date.now();
export default function Page() {
  const now = moment();
  return <main>
    <script dangerouslySetInnerHTML={{ __html: RETURNING }} />
    <Arrive startedAt={now} scene={sceneAt(now)} ground={ground.small} riversHref={records.hrefs.rivers} feet={averages.counties} counties={COUNTY_PAGES.map(({ fips, name, slug }) => ({ fips, name, slug }))} />
  </main>;
}
