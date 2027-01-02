// The end of a page: at most three next steps that fit it. docs/site-navigation-20261223.md, "The end of a page".
// Every listed page is either here or in ENDS_ITSELF; tests/site-navigation.test.mjs checks that.
import { SITE_PAGES, type SitePage } from "./site-pages";

const STEPS: Readonly<Record<string, string>> = {
  "/satellites": "/kansas /labs/then-now /observatory",
  "/terrain": "/labs/terrain /kansas /labs/flint-hills-fires",
  "/explore/drought-and-water": "/labs/river-flow /labs/county-drought /datasets",
  "/explore/frontier-trails": "/labs/fort-larned /journey /explore/historic-places",
  "/explore/historic-places": "/labs/ghost-towns /explore/frontier-trails /counties",
  "/explore/hunting-and-wildlife-areas": "/satellites /labs/flint-hills-fires /counties",
  "/explore/kansas-bridges": "/records /counties /explore/historic-places",
  "/my-places": "/counties /compare /latest",
  "/records": "/counties /compare /kansas-guess",
  "/county-family-tree": "/counties /kansas-through-time /labs/treaty-lands",
  "/county-poster": "/counties /my-places /kansas-guess",
  "/labs/county-coverage": "/counties /datasets /observatory/sources",
  "/journey": "/counties /kansas-through-time /light-table",
  "/kansas-through-time": "/journey /compare /datasets",
  "/labs/treaty-lands": "/county-family-tree /field-notes /kansas-through-time",
  "/labs/kansas-in-congress": "/civic /history/people-events /counties",
  "/field-notes": "/labs/treaty-lands /older-map /sanborn",
  "/labs/black-gold": "/light-table /labs/earthquakes /counties",
  "/labs/ghost-towns": "/labs/post-offices /labs/paper-towns /counties",
  "/labs/post-offices": "/labs/paper-towns /labs/ghost-towns /kansas-through-time",
  "/labs/paper-towns": "/labs/post-offices /older-map /county-family-tree",
  "/labs/where-from-1875": "/journey /labs/ghost-towns /counties",
  "/labs/newspaper-pulse": "/data-library /history/prentis-1909 /journey",
  "/labs/fort-larned": "/explore/frontier-trails /sanborn /journey",
  "/labs/then-now": "/sanborn /older-map /satellites",
  "/history/people-events": "/history/prentis-1909 /journey /labs/kansas-in-congress",
  "/history/prentis-1909": "/history/people-events /labs/newspaper-pulse /journey",
  "/civic": "/labs/kansas-in-congress /counties /latest",
  "/kansas-guess": "/older-map /records /counties",
  "/older-map": "/kansas-guess /sanborn /kansas-through-time",
  "/sanborn": "/labs/then-now /older-map /labs/fort-larned",
  "/labs/heat-and-rain": "/labs/weather-twin /labs/soil-profile /field-lab",
  "/labs/weather-twin": "/labs/heat-and-rain /compare /kansas-through-time",
  "/labs/tornado-season": "/records /field-lab /counties",
  "/labs/county-drought": "/labs/drought-replay /labs/river-flow /compare",
  "/labs/drought-replay": "/labs/county-drought /labs/river-flow /labs/harvest-since-1866",
  "/labs/river-flow": "/labs/water-chemistry /explore/drought-and-water /field-lab",
  "/labs/water-chemistry": "/labs/river-flow /explore/drought-and-water /data-library",
  "/labs/soil-profile": "/labs/heat-and-rain /labs/county-drought /labs/sunlight-and-sky",
  "/labs/daily-air-quality": "/labs/flint-hills-fires /labs/heat-and-rain /latest",
  "/labs/sunlight-and-sky": "/labs/heat-and-rain /labs/soil-profile /farm-season",
  "/labs/earthquakes": "/field-lab /light-table /labs/black-gold",
  "/labs/terrain": "/terrain /labs/flint-hills-fires /satellites",
  "/labs/pollen-core": "/field-lab /labs/weather-twin /labs/flint-hills-fires",
  "/labs/flint-hills-fires": "/labs/daily-air-quality /terrain /counties",
  "/labs/harvest-since-1866": "/labs/harvest-history /field-lab /science/wheat-trade",
  "/labs/harvest-history": "/labs/harvest-since-1866 /labs/county-drought /science/wheat-trade",
  "/farm-season": "/labs/county-drought /science/wheat-trade /labs/heat-and-rain",
  "/science/wheat-trade": "/labs/harvest-history /farm-season /labs/county-drought",
  "/labs/reports": "/science /labs/notebook /datasets",
  "/labs/notebook": "/science /labs/reports /compare",
  "/latest": "/counties /kansas /my-places",
  "/data-library": "/datasets /knowledge /observatory/sources",
  "/earth-engine": "/satellites /observatory/sources /science/services",
  "/about": "/kansas /counties /datasets",
  "/observatory/sources": "/datasets /observatory /about",
  "/acquisition": "/observatory/sources /datasets /about",
  "/science/services": "/science /datasets /about",
  "/privacy": "/about /my-places /datasets",
};

/** Pages whose own last lines already are the next steps, and pages that fill the screen and have no end. */
export const ENDS_ITSELF: readonly string[] = ["/kansas", "/?map=expert", "/observatory", "/field-lab", "/light-table", "/counties", "/compare", "/science", "/datasets", "/knowledge"];

const found = (href: string): SitePage => {
  const page = SITE_PAGES.find(item => item.href === href);
  if (!page) throw new Error(`No public page at ${href}`);
  return page;
};
/** The next steps for an address: none when the page ends itself or is not listed. */
export function nextSteps(pathname: string | null): readonly SitePage[] {
  const path = (pathname ?? "").replace(/\/$/, "") || "/";
  return Object.hasOwn(STEPS, path) ? STEPS[path].split(" ").map(found) : [];
}
