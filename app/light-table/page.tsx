import type { Metadata } from "next";
import map from "../arrive/kansas.generated.json";
import type { ArriveMap } from "../arrive-model";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import ground from "../journey/ground.generated.json";
import { LightTable } from "./light-table";
import records from "./records.generated.json";

const title = "The Light Table", description = "Pull Kansas apart in 3D: its towns, its land, the depth to water in its wells and the earthquakes beneath, each light a real record.";
const url = `${PUBLIC_SITE_ORIGIN}/light-table`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};
const hrefs = { surface: records.surface, below: records.below };

export default function Page() {
  return <main><LightTable map={map as unknown as ArriveMap} groundHref={ground.href} hrefs={hrefs} counts={records} feet={ground.counties} heading="This is Kansas. Pull it apart." /></main>;
}
