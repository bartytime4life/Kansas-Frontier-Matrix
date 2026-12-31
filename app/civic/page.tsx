import type { Metadata } from "next";
import { COUNTY_PAGES, countyPage } from "../county-pages";
import { KANSAS_MAP } from "../kansas-county-map";
import CivicAtlas from "./civic-atlas";

export const metadata: Metadata = { alternates: { canonical: "https://kansasfrontiermatrix.com/civic" },
  title: "Civic atlas · Kansas Frontier Matrix",
  description: "Find who to ask in your Kansas county about voting, budgets and laws, with official government, finance, legislation, jobs and service sources.",
};

const COUNTIES = COUNTY_PAGES.map(({ fips, slug, name, center, population }) => ({ fips, slug, title: name, center, people: population.value }));
const SHAPES = KANSAS_MAP.counties.map(({ fips, name, path }) => ({ fips, name, path }));
export default async function CivicPage({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const { county } = await searchParams;
  return <CivicAtlas counties={COUNTIES} shapes={SHAPES} width={KANSAS_MAP.width} height={KANSAS_MAP.height} year={COUNTY_PAGES[0].population.year} start={typeof county === "string" && countyPage(county)?.slug || null} />;
}
