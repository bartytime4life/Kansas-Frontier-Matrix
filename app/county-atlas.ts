// Statewide measures for the /counties map: one value per county from tables the county pages already use.
// Built on the server; the map receives plain numbers, so no source table ships to the browser.
// The chat links its answers here with /counties?by=<id>, so an id must not change, and both must show the same figures
// (server/kansas-county-measures.mjs, checked in tests/county-atlas.test.mjs).
import { COUNTY_PAGES, countyPath } from "./county-pages";
import { countyHistory, populationSeries } from "./county-history";
import { countyStorms, KANSAS_STORMS_SOURCE } from "./kansas-county-storms";
import { countyQuakes, KANSAS_QUAKES_SOURCE } from "./kansas-county-earthquakes";
import { countyFarms } from "./kansas-county-farms";
import { KANSAS_CLIMATE_SOURCE, RECENT_PERIOD, climateSummary, countyClimate } from "./kansas-county-climate";
import { CROPS_LAST, countyCrops, cropValue, type CropId } from "./kansas-county-crops";
import { CATTLE_LAST, cattleValue, countyCattle } from "./kansas-county-cattle";
import { POPULATION_LAST, countyPopulation, populationIn } from "./kansas-county-population";

export type AtlasFormat = "count" | "percent" | "signedPercent" | "change" | "dollars" | "year" | "years" | "degrees" | "degreesDelta" | "inches" | "squareMiles";
/** The measures stand in rows, so that twenty of them can still be read at a glance. */
export const ATLAS_GROUPS = ["People and history", "Land and farms", "Weather and earthquakes"] as const;
export type AtlasGroup = typeof ATLAS_GROUPS[number];
export type AtlasMetric = {
  id: string; label: string; group: AtlasGroup; legend: string; format: AtlasFormat;
  /** Sequential: one hue, more is darker-to-lighter. Diverging: loss from a peak. Change: loss and growth around zero. */
  scale: "sequential" | "diverging" | "change";
  source: string;
  /** Which end of the ranking the side list shows, and what it calls it. */
  rank: { order: "high" | "low"; heading: string };
  values: Record<string, number | null>;
};
export type AtlasCounty = { fips: string; name: string; href: string };

// Sums of decimals come out a hair off (17.349999…), so the noise goes before the rounding.
const round1 = (value: number) => Math.round(Number((value * 10).toFixed(6))) / 10;
const ACRES_PER_SQUARE_MILE = 640;
/** Growth is counted from the last census year, as on /records. */
export const GROWTH_FROM = 2020;
const NASS = "USDA National Agricultural Statistics Service county estimates";

export function countyAtlas(): { counties: AtlasCounty[]; metrics: AtlasMetric[] } {
  const counties = COUNTY_PAGES.map(county => ({ fips: county.fips, name: county.name, href: countyPath(county) }));
  const each = (fn: (fips: string) => number | null) => Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, fn(county.fips)]));
  const census = (fips: string) => { const history = countyHistory(fips); return history ? populationSeries(history) : null; };
  const harvest = (id: string, label: string, crop: CropId, name: string): AtlasMetric => ({
    id, label, group: "Land and farms", legend: `Bushels of ${name} grown in ${CROPS_LAST}`, format: "count", scale: "sequential",
    source: `${NASS}, via Kansas county crops v1. The USDA leaves out counties with few farms or few reports, which does not mean zero`, rank: { order: "high", heading: `Most ${name}` },
    values: each(fips => cropValue(countyCrops(fips)?.crops[crop], crop, "production", CROPS_LAST)),
  });
  const metrics: AtlasMetric[] = [
    {
      id: "population", label: "Population", group: "People and history", legend: "People, July 1 estimate", format: "count", scale: "sequential",
      source: "U.S. Census Bureau population estimates", rank: { order: "high", heading: "Most people" },
      values: Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, county.population.value])),
    },
    {
      id: "growth", label: `Growth since ${GROWTH_FROM}`, group: "People and history", legend: `Change in people, July 1, ${GROWTH_FROM} to July 1, ${POPULATION_LAST}`, format: "change", scale: "change",
      source: "U.S. Census Bureau population estimates", rank: { order: "high", heading: "Fastest growing" },
      values: each(fips => { const people = countyPopulation(fips), then = populationIn(people, GROWTH_FROM), now = populationIn(people, POPULATION_LAST); return then && now !== null ? round1((now / then - 1) * 100) : null; }),
    },
    {
      id: "fromPeak", label: "Since its census peak", group: "People and history", legend: "2020 census count against the county’s highest count", format: "signedPercent", scale: "diverging",
      source: "Kansas county history v2 (census 1860–2020)", rank: { order: "low", heading: "Farthest below their peak" },
      values: each(fips => { const series = census(fips); const last = series?.counted.at(-1); return series && last ? round1((last[1] / series.peak[1] - 1) * 100) : null; }),
    },
    {
      id: "peakYear", label: "Peak census year", group: "People and history", legend: "Census year with the highest count", format: "year", scale: "sequential",
      source: "Kansas county history v2 (census 1860–2020)", rank: { order: "low", heading: "Earliest peaks" },
      values: each(fips => census(fips)?.peak[0] ?? null),
    },
    {
      id: "created", label: "Year created", group: "People and history", legend: "Year the county was first created", format: "year", scale: "sequential",
      source: "Atlas of Historical County Boundaries, via Kansas county history v2", rank: { order: "low", heading: "Oldest counties" },
      values: each(fips => { const history = countyHistory(fips); return history ? Number(history.created.slice(0, 4)) : null; }),
    },
    {
      id: "age", label: "Median age", group: "People and history", legend: "Median age in years", format: "years", scale: "sequential",
      source: "American Community Survey 5-year estimates", rank: { order: "high", heading: "Oldest median age" },
      values: Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, county.latest.medianAge[0]])),
    },
    {
      id: "income", label: "Household income", group: "People and history", legend: "Median household income", format: "dollars", scale: "sequential",
      source: "American Community Survey 5-year estimates", rank: { order: "high", heading: "Highest income" },
      values: Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, county.latest.medianIncome[0]])),
    },
    {
      id: "land", label: "Land area", group: "Land and farms", legend: "Square miles of land", format: "squareMiles", scale: "sequential",
      source: "2022 Census of Agriculture, via Kansas county farms v1", rank: { order: "high", heading: "Largest counties" },
      values: each(fips => { const farms = countyFarms(fips); return farms ? Math.round(farms.landArea / ACRES_PER_SQUARE_MILE) : null; }),
    },
    {
      id: "farmShare", label: "Land in farms", group: "Land and farms", legend: "Share of land in farms, 2022", format: "percent", scale: "sequential",
      source: "2022 Census of Agriculture, via Kansas county farms v1", rank: { order: "high", heading: "Most land in farms" },
      values: each(fips => { const farms = countyFarms(fips); return farms ? farms.percentInFarms.at(-1)![1] : null; }),
    },
    harvest("wheat", "Winter wheat", "winter_wheat", "winter wheat"),
    harvest("corn", "Corn", "corn", "corn"),
    harvest("sorghum", "Grain sorghum", "sorghum", "grain sorghum"),
    harvest("soybeans", "Soybeans", "soybeans", "soybeans"),
    {
      id: "cattle", label: "Cattle", group: "Land and farms", legend: `Cattle and calves on January 1, ${CATTLE_LAST}`, format: "count", scale: "sequential",
      source: `${NASS}, via Kansas county cattle v1`, rank: { order: "high", heading: "Most cattle" },
      values: each(fips => cattleValue(countyCattle(fips), "all", CATTLE_LAST)),
    },
    {
      id: "rain", label: "Rain and snow", group: "Weather and earthquakes", legend: "Average yearly precipitation, 1991–2020", format: "inches", scale: "sequential",
      source: "NOAA nClimDiv county estimates, via Kansas county climate v1", rank: { order: "high", heading: "Wettest counties" },
      values: each(fips => { const climate = countyClimate(fips); return climate ? round1(climateSummary(climate).normalPrecip) : null; }),
    },
    {
      id: "temperature", label: "Temperature", group: "Weather and earthquakes", legend: `Average temperature over the year, ${KANSAS_CLIMATE_SOURCE.normalsPeriod.join("–")}`, format: "degrees", scale: "sequential",
      source: "NOAA nClimDiv county estimates, via Kansas county climate v1", rank: { order: "high", heading: "Warmest counties" },
      values: each(fips => { const temp = countyClimate(fips)?.normals.temp; return temp ? round1(temp.reduce((sum, value) => sum + value, 0) / temp.length) : null; }),
    },
    {
      id: "warming", label: "Warming", group: "Weather and earthquakes", legend: `${RECENT_PERIOD[0]}–${RECENT_PERIOD[1]} average temperature against the county’s 1901–2000 average`, format: "degreesDelta", scale: "sequential",
      source: "NOAA nClimDiv county estimates, via Kansas county climate v1", rank: { order: "high", heading: "Warmed the most" },
      values: each(fips => { const climate = countyClimate(fips); return climate ? round1(climateSummary(climate).warming) : null; }),
    },
    {
      id: "tornadoes", label: "Tornado records", group: "Weather and earthquakes", legend: `NOAA tornado records, ${KANSAS_STORMS_SOURCE.years.join("–")}`, format: "count", scale: "sequential",
      source: "NOAA Storm Events, via Kansas county storm history v1", rank: { order: "high", heading: "Most tornado records" },
      values: each(fips => countyStorms(fips)?.groups.tornado ?? null),
    },
    {
      id: "hail", label: "Hail records", group: "Weather and earthquakes", legend: `NOAA hail records, 1955–${KANSAS_STORMS_SOURCE.years[1]}`, format: "count", scale: "sequential",
      source: "NOAA Storm Events, via Kansas county storm history v1", rank: { order: "high", heading: "Most hail records" },
      values: each(fips => countyStorms(fips)?.groups.hail ?? null),
    },
    {
      id: "earthquakes", label: "Earthquakes", group: "Weather and earthquakes", legend: `USGS earthquakes centered in the county, ${KANSAS_QUAKES_SOURCE.years.join("–")}`, format: "count", scale: "sequential",
      source: "USGS ComCat, via Kansas county earthquakes v1", rank: { order: "high", heading: "Most earthquakes" },
      values: each(fips => countyQuakes(fips)?.earthquakes ?? null),
    },
  ];
  return { counties, metrics };
}
