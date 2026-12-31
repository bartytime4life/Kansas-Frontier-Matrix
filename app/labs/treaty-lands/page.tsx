import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "../../crawler-discovery";
import explore from "../../explore/explore.module.css";
import countyMap from "../../kansas-county-map.generated.json";
import { TreatyMap } from "./treaty-map";
import { TREATY_LANDS } from "./treaty-model";

const title = "Treaty lands of Kansas", description = "Move through the dates of the treaties, laws and orders that divided Kansas land, 1825 to 1881, with the nations named in each and links to the treaty texts.";
export const metadata: Metadata = { title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/treaty-lands` } };

export default function Page() {
  return <main className={`kfm-look ${explore.page}`}>
    <TreatyMap data={TREATY_LANDS} counties={countyMap.counties.map(county => county.path)} table={<a href="/labs/source-records?study=treaty-lands">Every treaty record</a>} words={<>
      <p>A date does not always mark a loss. Several early treaties set land in Kansas aside for nations being moved from the East, and later ones took it back. The Shawnee, for example, were assigned their Kansas land in <a href="https://treaties.okstate.edu/treaties/treaty-with-the-shawnee-1825-0262" target="_blank" rel="noreferrer">1825</a> and ceded it in <a href="https://treaties.okstate.edu/treaties/treaty-with-the-shawnee-1854.-(0618)" target="_blank" rel="noreferrer">1854</a>. Open the treaty to see what each one did.</p>
    </>} sources={<>
      <p>The areas and dates were compiled by Charles C. Royce for the Bureau of American Ethnology in 1899 and digitized by the U.S. Forest Service. They are one federal account of these events. They are not legal boundaries, and they do not settle title or the sovereignty of any nation. Nations’ own histories tell more than these dates can.</p>
      <p>Names are kept as the sources print them, including old spellings and the Forest Service’s list of present-day nations, which may be out of date. The archive holds {TREATY_LANDS.held} areas in and around Kansas; the {TREATY_LANDS.areas.length} it lists for Kansas are shown. Today’s county lines and two cities are drawn only to help you find your place. Where areas overlap, the smaller one is on top.</p>
      <p>Source: <a href="https://catalog.data.gov/dataset/tribal-lands-ceded-to-the-united-states-feature-layer">USDA Forest Service, Tribal Lands Ceded to the United States</a>, read from this site’s archive on {TREATY_LANDS.capturedAt}.</p>
    </>} />
  </main>;
}
