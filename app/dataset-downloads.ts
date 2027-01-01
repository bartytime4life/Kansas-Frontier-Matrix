// The Data page: every file of the 17 released datasets, with what one row means and what to know before using it.
// Names, years, sources, sizes and checksums come from the released tables. Only the plain-language notes live here.
// tests/dataset-downloads.test.mjs fails when a dataset or file has no note, so a new release cannot be left off the page.
import { APPROVED_DATASETS } from "./dataset-search";
import { POPULATION_LAST } from "./kansas-county-population";
import { KANSAS_GROUNDWATER_SOURCE } from "./kansas-groundwater";
import { RIVER_FLOW_SOURCE } from "./kansas-river-flow";

export type DatasetFile = { name: string; about: string; format: "CSV" | "GeoJSON"; href: string; bytes: number; sha256: string };
export type DatasetDownload = {
  id: string; title: string; about: string; years: string; terms: Terms; know: string | null; release: string; /** One list for each folder the files are in. */ checksums: readonly string[];
  sources: { title: string; publisher: string; url: string }[]; files: DatasetFile[];
};
type Terms = { text: string; url?: string };
type Note = { years?: string; terms?: Terms; know?: string; files: Record<string, string> };

const PUBLIC_DOMAIN: Terms = { text: "Public domain. The figures come from U.S. government agencies." };

const NOTES: Record<string, Note> = {
  "county-history": {
    terms: { text: "Free for any lawful use, paid work included. Please credit the Newberry Library for the boundaries. The population counts are from the U.S. Census.", url: "https://publications.newberry.org/ahcb/downloads/states.html" },
    know: "Boundaries run from 1855 to 2000, and census counts from 1860 to 2020. Version 2 has the same lines and numbers as version 1, which wrongly said the boundaries were not for commercial use.",
    files: {
      "county_population.csv": "One row per county and census.",
      "county_versions.csv": "One row each time a county’s record changed, with dates, area and the law behind it. Credit: Newberry Library.",
      "county_boundaries.geojson": "The shape of every county in each of those periods, for mapping software. Credit: Newberry Library.",
    },
  },
  "county-population": {
    know: "1980 is the census count. Every later year is a July 1 estimate.",
    files: {
      "county_population_years.csv": "One row per county and year.",
      "county_components_years.csv": `Births, deaths and migration per county, 2021–${POPULATION_LAST}.`,
      "kansas_population_years.csv": "Kansas as a whole, one row per year.",
    },
  },
  "county-age": {
    know: "Median age starts in 2010 and is blank before that.",
    files: {
      "county_age_summary_years.csv": "One row per county and year: people under 20, 20 to 64, 65 and older, and median age.",
      "county_age_sex_years.csv": "Men and women in each five-year age group, per county and year.",
      "kansas_age_sex_years.csv": "The same age groups for Kansas as a whole.",
    },
  },
  "county-towns": {
    know: "Five places could not be matched to a county, so their county is blank.",
    files: {
      "places.csv": "One row per place: name, kind, county and location.",
      "place_population.csv": "One row per place and census.",
      "places.lpf.geojson": "The same places in the Linked Places format, for mapping software.",
    },
  },
  "county-income": {
    know: "These are modeled estimates with a 90% range, in dollars of each year. There are none for 1994 or 1996.",
    files: {
      "county_income_years.csv": "One row per county and year.",
      "kansas_income_years.csv": "Kansas as a whole, one row per year.",
    },
  },
  "county-insurance": {
    know: "These are modeled estimates, each with a 90% margin of error. Rows with code 20000 are Kansas as a whole.",
    files: { "county_insurance_years.csv": "One row per county, year, age group and income group." },
  },
  "county-jobs": {
    know: "Private employers only. Where the Census Bureau withheld a job count, the cell is blank and a range is given if there was one.",
    files: {
      "county_sector_years.csv": "One row per county, year and industry, plus a total row.",
      "sectors.csv": "What each industry code means.",
    },
  },
  "county-housing": {
    know: "Elk and Sheridan counties have no permit data. A missing row means no data, not zero homes.",
    files: { "county_permit_years.csv": "One row per county and year: buildings, homes and value, by size of building." },
  },
  "county-water": {
    years: "Gauge records as of December 17, 2026",
    know: "Watershed shapes are simplified for display, so do not use them for survey or legal lines.",
    files: {
      "watersheds.csv": "One row per watershed that touches Kansas.",
      "gauges.csv": "One row per stream gauge, with the dates it has reported.",
      "watersheds.geojson": "The watershed shapes, for mapping software.",
    },
  },
  "county-rivers": {
    years: RIVER_FLOW_SOURCE.releaseYears.join("–"),
    know: "A water year runs from October to September. Only complete years are included.",
    files: {
      "gauge_annual_flow.csv": "One row per gauge and water year: average flow in cubic feet per second.",
      "gauges.csv": "One row per gauge: name, county, drainage area and usual yearly flow.",
    },
  },
  "county-groundwater": {
    terms: { text: "Free for any use, paid work included. The federal files are public domain. Anyone who shares the state files must add: “The source of this material is the Kansas Geological Survey website at http://www.kgs.ku.edu/. All Rights Reserved.”", url: "https://www.kgs.ku.edu/General/copyright.html" },
    know: `Federal readings cover the whole state from ${KANSAS_GROUNDWATER_SOURCE.years[0]} to ${KANSAS_GROUNDWATER_SOURCE.federalLast}. After that, the two state files carry on the same wells to ${KANSAS_GROUNDWATER_SOURCE.years[1]}, mostly in the west.`,
    files: {
      "winter_levels.csv": "One row per well and winter: depth to water in feet.",
      "wells.csv": "One row per well: location, depth and the winters it was measured.",
      "state_winter_levels.csv": "The same wells after 2015, read by the state: depth to water in feet.",
      "state_wells.csv": "One row per state-read well: how closely the two records agree, and its 2011 to 2015 level.",
    },
  },
  "county-climate": {
    know: "These are NOAA’s county estimates, not readings from one weather station.",
    files: {
      "county_climate_annual.csv": "One row per county and year: temperature, rain and drought.",
      "county_climate_normals.csv": "The 1991–2020 average for each county and month.",
    },
  },
  "county-storms": {
    know: "NOAA recorded only tornadoes until 1954, and only tornadoes, thunderstorm wind and hail until 1995. Damage is in dollars of each year. The storm files are summaries, not every storm.",
    files: {
      "county_storm_summary.csv": "One row per county: storms by kind, deaths, injuries and damage.",
      "county_storm_by_decade.csv": "One row per county, decade and kind of storm.",
      "county_notable_events.csv": "Up to five of the most harmful storms in each county.",
      "fema_declarations.csv": "Federal disaster declarations, one row per declaration and area.",
    },
  },
  "county-farms": {
    know: "Only the percent of land in farms goes back to 2002. All other figures are for 2022.",
    files: { "county_farms.csv": "One row per county." },
  },
  "county-crops": {
    know: "Corn starts in 1958, and sorghum and soybeans in 1940. A blank means USDA did not publish the figure.",
    files: { "county_crop_years.csv": "One row per county, crop and year: acres, bushels and yield." },
  },
  "county-cattle": {
    know: "A blank means USDA did not publish the figure. Cattle on feed end in 2013.",
    files: { "county_cattle_years.csv": "One row per county and year: all cattle, beef cows, milk cows and cattle on feed." },
  },
  "county-earthquakes": {
    know: "Early years had fewer instruments, so small earthquakes were missed. The first one listed is from 1981.",
    files: {
      "county_earthquakes.csv": "One row per earthquake: time, place, depth and magnitude.",
      "county_earthquake_summary.csv": "One row per county, with its largest earthquake.",
      "county_earthquakes_by_year.csv": "Earthquakes per county and year. Years with none are left out.",
    },
  },
};

/** The six topics of the site, in the model's order. A dataset belongs to one of them. */
const GROUPS = [
  { id: "weather", title: "Weather", sections: ["county-climate", "county-storms"] },
  { id: "water", title: "Water", sections: ["county-rivers", "county-groundwater", "county-water"] },
  { id: "farms", title: "Farms", sections: ["county-crops", "county-cattle", "county-farms"] },
  { id: "people", title: "People", sections: ["county-population", "county-age", "county-income", "county-jobs", "county-housing", "county-insurance"] },
  { id: "ground", title: "Ground", sections: ["county-earthquakes"] },
  { id: "history", title: "History", sections: ["county-history", "county-towns"] },
] as const;

function download(section: string): DatasetDownload {
  const dataset = APPROVED_DATASETS.find(row => row.section === section), note = NOTES[section];
  if (!dataset || !note) throw new Error(`No released dataset with notes for ${section}`);
  return {
    id: section.replace("county-", ""), title: dataset.topic, about: dataset.about, years: note.years ?? dataset.years, terms: note.terms ?? PUBLIC_DOMAIN, know: note.know ?? null,
    release: dataset.source.release, checksums: [...new Set(dataset.files.map(file => file.href.replace(/[^/]+$/, "sha256sums.txt")))],
    sources: dataset.sources.map(({ title, publisher, url }) => ({ title, publisher, url })),
    files: dataset.files.map(({ href, bytes, sha256 }) => {
      const name = href.split("/").at(-1)!, about = note.files[name];
      if (!about) throw new Error(`No note for ${href}`);
      return { name, about, format: name.endsWith(".geojson") ? "GeoJSON" : "CSV", href, bytes, sha256 };
    }),
  };
}

export const DATASET_GROUPS = GROUPS.map(({ id, title, sections }) => ({ id, title, datasets: sections.map(download) }));
