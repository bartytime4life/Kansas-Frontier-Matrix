import { COUNTY_PAGES, countyPage } from "../county-pages";
import { KANSAS_MAP } from "../kansas-county-map";
import { guideMapHref, landingGuide } from "../landing-guides";
import type { GuideFrame } from "./county-guide";

const SHAPES = KANSAS_MAP.counties.map(({ fips, name, path }) => ({ fips, name, path }));
/** The counties, their drawing and their links for one map guide. */
export async function guideFrame(slug: string, searchParams: Promise<{ county?: string | string[] }>): Promise<GuideFrame> {
  const { county } = await searchParams, guide = landingGuide(slug)!;
  return { shapes: SHAPES, width: KANSAS_MAP.width, height: KANSAS_MAP.height, big: guideMapHref(guide), start: typeof county === "string" && countyPage(county)?.slug || null,
    counties: COUNTY_PAGES.map(({ fips, slug: page, name, center }) => ({ fips, slug: page, name, map: guideMapHref({ ...guide, center, zoom: 8.5 }) })).sort((a, b) => a.name.localeCompare(b.name)) };
}
/** "January 1, 2027" from "2027-01-01". */
export const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
