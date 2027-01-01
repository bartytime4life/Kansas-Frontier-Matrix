import { COUNTY_PAGES, countyPage } from "../../county-pages";
import { KANSAS_MAP } from "../../kansas-county-map";
import { guideMapHref, landingGuide } from "../../landing-guides";
import { GuidePage, guideMetadata } from "../guide-page";
import data from "./places.generated.json";
import { PlacesOpening, type Place } from "./places-opening";

export const metadata = guideMetadata("historic-places");

const places = data.places as unknown as (Place & { at: [number, number][] })[], guide = landingGuide("historic-places")!;
const SHAPES = KANSAS_MAP.counties.map(({ fips, name, path }) => ({ fips, name, path }));
const DOTS = places.flatMap(place => place.at).map(([x, y]) => `M${x} ${y}h0`).join("");
const COUNTIES = COUNTY_PAGES.map(({ fips, slug, name, center }) => {
  // The file lists each county's places from the first listed to the newest.
  const here = places.filter(place => place.county === fips), first = here[0];
  return { fips, slug, name, count: here.length, first: first?.listed ? { name: first.name, city: first.city, year: first.listed.slice(0, 4) } : null, map: guideMapHref({ ...guide, center, zoom: 8.5 }) };
});

export default async function Page({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const { county } = await searchParams, start = typeof county === "string" && countyPage(county)?.slug || null;
  return <GuidePage slug="historic-places" opening={<PlacesOpening key={start} shapes={SHAPES} width={KANSAS_MAP.width} height={KANSAS_MAP.height} counties={COUNTIES} dots={DOTS} total={places.length} start={start} />}
    method={<p>The dots and lists are a copy of the National Park Service&rsquo;s public list from {data.retrieved}. The big map asks the Park Service each time. The Park Service keeps sensitive places off its list. The {data.leftOut} places it lists as a &ldquo;site&rdquo;, or only by a site number, are also left off the dots and the lists here, because some are archaeological. Dots are placed to about half a mile. The Park Service&rsquo;s point for {data.astray} places lies outside the county its own record names, so those are in the lists without a dot.</p>} />;
}
