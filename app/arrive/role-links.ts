// A page that can show one county opens on the county the visitor chose. The county travels in the link and nowhere else.
import { labSearch, placeState } from "../field-lab/lab-state.mjs";

export type LinkCounty = Readonly<{ fips: string; slug: string; /** Its middle, once the map is here. */ middle: Readonly<{ lon: number; lat: number }> | null }>;
/** Pages that read `?county=` as the county's short name, and as its number. */
const BY_NAME = new Set(["/farm-season", "/science/wheat-trade", "/civic", "/datasets", "/journey", "/kansas-through-time", "/county-poster", "/explore/historic-places"]), BY_NUMBER = new Set(["/compare", "/labs/black-gold"]);

/** Any other page is about all of Kansas, so its link stays as it is. */
export function withCounty(href: string, county: LinkCounty | null): string {
  if (!county) return href;
  const url = new URL(href, "https://kansas.invalid"), { middle } = county;
  if (BY_NAME.has(url.pathname)) url.searchParams.set("county", county.slug);
  else if (BY_NUMBER.has(url.pathname)) { if (url.pathname === "/compare") url.searchParams.set("what", "places"); url.searchParams.set("county", county.fips); }
  else if (middle && url.pathname === "/field-lab" && url.searchParams.get("tool") === "drill") return `/field-lab${labSearch(placeState(middle.lon, middle.lat))}`;
  // The expert map: the same layers, closer in. Its commas stay readable.
  else if (middle && url.pathname === "/" && url.searchParams.has("ctx")) return `/?ctx=${url.searchParams.get("ctx")}&c=${middle.lon.toFixed(3)},${middle.lat.toFixed(3)}&z=8.5`;
  else return href;
  return url.pathname + url.search;
}
