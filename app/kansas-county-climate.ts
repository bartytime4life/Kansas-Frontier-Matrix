// Climate for the county pages: NOAA nClimDiv county temperature, precipitation and drought index, 1895–2025.
// app/kansas-county-climate.generated.json is written by scripts/prepare-kansas-county-climate.mjs from
// data/kansas-county-climate-v1/, a copy of Kansas Frontier Matrix's county climate history release.
// The values are NOAA's gridded county estimates, not station readings; the pages say so.
import table from "./kansas-county-climate.generated.json";

type Monthly = { temp: number[]; high: number[]; precip: number[]; pdsi: number[] };
export type CountyClimate = {
  name: string;
  /** One value per year, KANSAS_CLIMATE_SOURCE.years[0] … years[1]. */
  temp: number[]; summer: number[]; high: number[]; precip: number[]; pdsi: number[]; pdsiMin: number[];
  /** 1991–2020 monthly means, January first. */
  normals: Monthly;
};

export const KANSAS_CLIMATE_SOURCE = table.source as typeof table.source & { years: [number, number]; baseline: [number, number]; normalsPeriod: [number, number] };
export const KANSAS_CLIMATE_DOWNLOADS = table.downloads;
export const KANSAS_CLIMATE_EXTREMES = table.extremes;
const BY_FIPS = table.counties as unknown as Record<string, CountyClimate>;
export const countyClimate = (fips: string): CountyClimate | undefined => BY_FIPS[fips];
export const CLIMATE_FIRST_YEAR = KANSAS_CLIMATE_SOURCE.years[0];
export const CLIMATE_LAST_YEAR = KANSAS_CLIMATE_SOURCE.years[1];
export const climateYears = () => Array.from({ length: CLIMATE_LAST_YEAR - CLIMATE_FIRST_YEAR + 1 }, (_, i) => CLIMATE_FIRST_YEAR + i);

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const span = (series: number[], [from, to]: readonly [number, number]) => series.slice(from - CLIMATE_FIRST_YEAR, to - CLIMATE_FIRST_YEAR + 1);
const extreme = (series: number[], pick: "max" | "min") => {
  let at = 0;
  series.forEach((value, i) => { if (pick === "max" ? value > series[at] : value < series[at]) at = i; });
  return { year: CLIMATE_FIRST_YEAR + at, value: series[at] };
};

/** The last 30 complete years, the window the pages compare with the 1901–2000 average. */
export const RECENT_PERIOD: [number, number] = [CLIMATE_LAST_YEAR - 29, CLIMATE_LAST_YEAR];

export function climateSummary(climate: CountyClimate) {
  const baseline = KANSAS_CLIMATE_SOURCE.baseline;
  const baseTemp = mean(span(climate.temp, baseline)), basePrecip = mean(span(climate.precip, baseline));
  const recentTemp = mean(span(climate.temp, RECENT_PERIOD)), recentPrecip = mean(span(climate.precip, RECENT_PERIOD));
  return {
    // Not rounded here, because every page rounds it to a tenth of a degree. Rounding twice made 1.548 into 1.6.
    baseTemp: round(baseTemp), recentTemp: round(recentTemp), warming: recentTemp - baseTemp,
    basePrecip: round(basePrecip), recentPrecip: round(recentPrecip), precipChange: round((recentPrecip / basePrecip - 1) * 100, 1),
    normalPrecip: round(climate.normals.precip.reduce((sum, value) => sum + value, 0)),
    warmest: extreme(climate.temp, "max"), coolest: extreme(climate.temp, "min"),
    hottestSummer: extreme(climate.summer, "max"),
    wettest: extreme(climate.precip, "max"), driest: extreme(climate.precip, "min"),
    worstDrought: extreme(climate.pdsiMin, "min"),
    droughtYears: climate.pdsi.filter(value => value <= -3).length,
  };
}

/** Each year's departure from the county's own 1901–2000 average: deg F for temperature, percent of average for precipitation. */
export function climateAnomalies(climate: CountyClimate) {
  const baseline = KANSAS_CLIMATE_SOURCE.baseline;
  const baseTemp = mean(span(climate.temp, baseline)), basePrecip = mean(span(climate.precip, baseline));
  return {
    temp: climate.temp.map(value => round(value - baseTemp, 1)),
    precipShare: climate.precip.map(value => Math.round((value / basePrecip) * 100)),
  };
}
