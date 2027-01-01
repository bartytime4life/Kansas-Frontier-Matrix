// The well that opens the planner for each county. wells.generated.json is written by scripts/prepare-farm-wells.mjs.
import { COUNTY_PAGES, countyPage } from "../county-pages";
import table from "./wells.generated.json";

type Well = { site: string; /** How many wells here were measured long enough; 0 when none was. */ of: number; depth: (number | null)[] };
const WELLS = table.counties as unknown as Record<string, Well>;
export const WELL_YEARS = table.source.years as [number, number], WINTERS_NEEDED = table.source.long, FEDERAL_LAST = table.source.federalLast;
/** Shown until a visitor picks a county. */
const FIRST_COUNTY = "finney";

/** The county asked for, and the nearest county with a well worth drawing: usually itself. */
export function farmWell(slug: string) {
  const county = countyPage(slug) ?? countyPage(FIRST_COUNTY)!, far = ([lon, lat]: readonly [number, number]) => Math.hypot((lon - county.center[0]) * 0.78, lat - county.center[1]);
  const at = WELLS[county.fips] ? county : COUNTY_PAGES.filter(page => WELLS[page.fips]).reduce((best, page) => far(page.center) < far(best.center) ? page : best);
  return { county: { slug: county.slug, name: county.name }, at: { slug: at.slug, name: at.name }, ...WELLS[at.fips] };
}
