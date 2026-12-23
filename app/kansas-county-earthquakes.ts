// Earthquakes for the county pages: USGS ComCat earthquakes located in each county, 1973-2025.
// app/kansas-county-earthquakes.generated.json is written by scripts/prepare-kansas-county-earthquakes.mjs from
// data/kansas-county-earthquakes-v1/, a copy of Kansas Frontier Matrix's county earthquake catalog release.
import table from "./kansas-county-earthquakes.generated.json";

export type Quake = { id: string; date: string; magnitude: number; magnitudeType: string; place: string };
export type CountyQuakes = {
  earthquakes: number; m25: number; m3: number; m4: number; before2014: number; since2014: number;
  firstYear: number | null; lastYear: number | null; strongest: Quake[]; years: [year: number, count: number][];
};

export const KANSAS_QUAKES_SOURCE = table.source;
export const KANSAS_QUAKES_DOWNLOADS = table.downloads;
export const KANSAS_QUAKES_TOTALS = table.totals;
const BY_FIPS = table.counties as unknown as Record<string, CountyQuakes>;
export const countyQuakes = (fips: string): CountyQuakes | undefined => BY_FIPS[fips];

const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
/** The USGS event page; ids are checked again here so a bad id never becomes a link. */
export const quakeHref = (id: string) => EVENT_ID.test(id) ? `https://earthquake.usgs.gov/earthquakes/eventpage/${id}` : undefined;

/** "M4.9" with one decimal, as USGS writes magnitudes. */
export const magnitude = (value: number) => `M${value.toFixed(1)}`;
