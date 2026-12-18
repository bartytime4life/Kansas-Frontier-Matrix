// Statewide measures for the /counties map: one value per county from tables the county pages already use.
// Built on the server; the map receives plain numbers, so no source table ships to the browser.
import { COUNTY_PAGES, countyPath } from "./county-pages";
import { countyHistory, populationSeries } from "./county-history";
import { countyStorms } from "./kansas-county-storms";
import { countyQuakes } from "./kansas-county-earthquakes";
import { countyFarms } from "./kansas-county-farms";
import { RECENT_PERIOD, climateSummary, countyClimate } from "./kansas-county-climate";

export type AtlasFormat = "count" | "percent" | "signedPercent" | "dollars" | "year" | "years" | "degreesDelta" | "inches";
export type AtlasMetric = {
  id: string; label: string; legend: string; format: AtlasFormat;
  /** Sequential: one hue, more is darker-to-lighter. Diverging: decline and growth around zero. */
  scale: "sequential" | "diverging";
  source: string;
  /** Which end of the ranking the side list shows, and what it calls it. */
  rank: { order: "high" | "low"; heading: string };
  values: Record<string, number | null>;
};
export type AtlasCounty = { fips: string; name: string; href: string };

const round1 = (value: number) => Math.round(value * 10) / 10;

export function countyAtlas(): { counties: AtlasCounty[]; metrics: AtlasMetric[] } {
  const counties = COUNTY_PAGES.map(county => ({ fips: county.fips, name: county.name, href: countyPath(county) }));
  const each = (fn: (fips: string) => number | null) => Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, fn(county.fips)]));
  const census = (fips: string) => { const history = countyHistory(fips); return history ? populationSeries(history) : null; };
  const metrics: AtlasMetric[] = [
    {
      id: "population", label: "Population", legend: "People, July 1 estimate", format: "count", scale: "sequential",
      source: "U.S. Census Bureau population estimates", rank: { order: "high", heading: "Most people" },
      values: Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, county.population.value])),
    },
    {
      id: "fromPeak", label: "Since its census peak", legend: "2020 census count against the county’s highest count", format: "signedPercent", scale: "diverging",
      source: "Kansas county history v1 (census 1860–2020)", rank: { order: "low", heading: "Farthest below their peak" },
      values: each(fips => { const series = census(fips); const last = series?.counted.at(-1); return series && last ? round1((last[1] / series.peak[1] - 1) * 100) : null; }),
    },
    {
      id: "peakYear", label: "Peak census year", legend: "Census year with the highest count", format: "year", scale: "sequential",
      source: "Kansas county history v1 (census 1860–2020)", rank: { order: "low", heading: "Earliest peaks" },
      values: each(fips => census(fips)?.peak[0] ?? null),
    },
    {
      id: "created", label: "Year created", legend: "Year the county was first created", format: "year", scale: "sequential",
      source: "Atlas of Historical County Boundaries, via Kansas county history v1", rank: { order: "low", heading: "Oldest counties" },
      values: each(fips => { const history = countyHistory(fips); return history ? Number(history.created.slice(0, 4)) : null; }),
    },
    {
      id: "tornadoes", label: "Tornado records", legend: "NOAA tornado records, 1950–2025", format: "count", scale: "sequential",
      source: "NOAA Storm Events, via Kansas county storm history v1", rank: { order: "high", heading: "Most tornado records" },
      values: each(fips => countyStorms(fips)?.groups.tornado ?? null),
    },
    {
      id: "hail", label: "Hail records", legend: "NOAA hail records, 1955–2025", format: "count", scale: "sequential",
      source: "NOAA Storm Events, via Kansas county storm history v1", rank: { order: "high", heading: "Most hail records" },
      values: each(fips => countyStorms(fips)?.groups.hail ?? null),
    },
    {
      id: "earthquakes", label: "Earthquakes", legend: "USGS earthquakes centered in the county, 1973–2025", format: "count", scale: "sequential",
      source: "USGS ComCat, via Kansas county earthquakes v1", rank: { order: "high", heading: "Most earthquakes" },
      values: each(fips => countyQuakes(fips)?.earthquakes ?? null),
    },
    {
      id: "warming", label: "Warming", legend: `${RECENT_PERIOD[0]}–${RECENT_PERIOD[1]} average temperature against the county’s 1901–2000 average`, format: "degreesDelta", scale: "sequential",
      source: "NOAA nClimDiv county estimates, via Kansas county climate v1", rank: { order: "high", heading: "Warmed the most" },
      values: each(fips => { const climate = countyClimate(fips); return climate ? round1(climateSummary(climate).warming) : null; }),
    },
    {
      id: "rain", label: "Rain and snow", legend: "Average yearly precipitation, 1991–2020", format: "inches", scale: "sequential",
      source: "NOAA nClimDiv county estimates, via Kansas county climate v1", rank: { order: "high", heading: "Wettest counties" },
      values: each(fips => { const climate = countyClimate(fips); return climate ? round1(climateSummary(climate).normalPrecip) : null; }),
    },
    {
      id: "farmShare", label: "Land in farms", legend: "Share of land in farms, 2022", format: "percent", scale: "sequential",
      source: "2022 Census of Agriculture, via Kansas county farms v1", rank: { order: "high", heading: "Most land in farms" },
      values: each(fips => { const farms = countyFarms(fips); return farms ? farms.percentInFarms.at(-1)![1] : null; }),
    },
    {
      id: "income", label: "Household income", legend: "Median household income", format: "dollars", scale: "sequential",
      source: "American Community Survey 5-year estimates", rank: { order: "high", heading: "Highest income" },
      values: Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, county.latest.medianIncome[0]])),
    },
    {
      id: "age", label: "Median age", legend: "Median age in years", format: "years", scale: "sequential",
      source: "American Community Survey 5-year estimates", rank: { order: "high", heading: "Oldest median age" },
      values: Object.fromEntries(COUNTY_PAGES.map(county => [county.fips, county.latest.medianAge[0]])),
    },
  ];
  return { counties, metrics };
}
