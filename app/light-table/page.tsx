import type { Metadata } from "next";
import map from "../arrive/kansas.generated.json";
import type { ArriveMap } from "../arrive-model";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { historyStories } from "../arrive/figures";
import journey from "../journey/ground.generated.json";
import files from "./ground.generated.json";
import { LightTable } from "./light-table";
import type { GroundFiles } from "./scene";
import records from "./records.generated.json";
import { FIRST_YEAR, type TableStory } from "../light-table-years";

const title = "The Light Table", description = "Pull Kansas apart in 3D: its towns, its land, the depth to water in its wells and the earthquakes beneath, each light a real record. Choose a county and watch it rise.";
const url = `${PUBLIC_SITE_ORIGIN}/light-table`;
export const metadata: Metadata = {
  title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
  openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
};
const { hrefs } = records;

const { state, small, counties, countyStep } = files, ground = { state, small, counties, countyStep } as unknown as GroundFiles;

// The site's own history stories since the play begins. The towns are the ones each story's place names.
const stories = historyStories().filter(story => story.year >= FIRST_YEAR).map(({ id, year, when, title, place, fips }): TableStory => ({ id, year, when, title, fips, towns: place.split(" · ")[0].split(/, | and /) }));

export default function Page() {
  return <main><LightTable map={map as unknown as ArriveMap} groundHref={journey.href} ground={ground} hrefs={hrefs} counts={records} feet={journey.counties} stories={stories} heading="This is Kansas. Pull it apart." /></main>;
}
