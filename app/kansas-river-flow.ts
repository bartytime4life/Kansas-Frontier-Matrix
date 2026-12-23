// Yearly river flow for the county pages and the time explorer: USGS mean flow for each complete water year at every
// Kansas stream gauge. app/kansas-river-flow.generated.json is written by scripts/prepare-kansas-river-flow.mjs from
// data/kansas-river-flow-v1/, a copy of Kansas Frontier Matrix's river flow release. A year a gauge did not measure
// in full is null and stays a gap; nothing is filled in.
import table from "./kansas-river-flow.generated.json";

export type FlowGauge = {
  name: string; fips: string; drainageSqMi: number | null;
  /** Median of the gauge's yearly means over 1991–2020, or null where fewer than 20 of those years are complete. */
  median: number | null;
  /** Complete water years in the release (the charts stop at RIVER_FLOW_SOURCE.years[1]). */
  years: number;
  /** One value per water year, RIVER_FLOW_SOURCE.years[0] … years[1], cubic feet per second; null where incomplete. */
  flow: (number | null)[];
};

export const RIVER_FLOW_SOURCE = table.source as typeof table.source & { years: [number, number]; releaseYears: [number, number]; normals: [number, number] };
export const RIVER_FLOW_DOWNLOADS = table.downloads;
export const RIVER_FLOW_TOTALS = table.totals;
const GAUGES = table.gauges as unknown as Record<string, FlowGauge>;
const COUNTIES = table.counties as unknown as Record<string, string[]>;
export const FLOW_FIRST_YEAR = RIVER_FLOW_SOURCE.years[0];
export const FLOW_LAST_YEAR = RIVER_FLOW_SOURCE.years[1];
export const flowYears = () => Array.from({ length: FLOW_LAST_YEAR - FLOW_FIRST_YEAR + 1 }, (_, i) => FLOW_FIRST_YEAR + i);

export type CountyFlowGauge = FlowGauge & { site: string };
/** The county's gauges with at least one complete year, longest record first. */
export const countyFlowGauges = (fips: string): CountyFlowGauge[] => (COUNTIES[fips] ?? []).map(site => ({ site, ...GAUGES[site] }));
export const flowGauge = (site: string): CountyFlowGauge | undefined => GAUGES[site] && { site, ...GAUGES[site] };

/** Each year's flow as a whole percent of the gauge's own 1991–2020 median; null where either is missing. */
export const flowShares = (gauge: FlowGauge) => gauge.flow.map(value => value === null || gauge.median === null || gauge.median === 0 ? null : Math.round((value / gauge.median) * 100));

/**
 * A county's river year: the median, across its gauges that have a 1991–2020 median and a complete year, of each
 * gauge's percent of its own median. Null where no such gauge measured the year.
 */
export function countyFlowShares(fips: string) {
  const shares = countyFlowGauges(fips).filter(gauge => gauge.median).map(flowShares);
  if (!shares.length) return null;
  return flowYears().map((_, i) => {
    const values = shares.map(series => series[i]).filter((value): value is number => value !== null).sort((a, b) => a - b);
    if (!values.length) return null;
    const mid = values.length >> 1;
    return values.length % 2 ? values[mid] : Math.round((values[mid - 1] + values[mid]) / 2);
  });
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** Mean flow over complete years in [from, to], with the number of years behind it; null when fewer than `min` years. */
export function periodMean(gauge: FlowGauge, from: number, to: number, min = 10) {
  const values = gauge.flow.filter((value, i) => value !== null && FLOW_FIRST_YEAR + i >= from && FLOW_FIRST_YEAR + i <= to) as number[];
  return values.length >= min ? { mean: mean(values), years: values.length } : null;
}

export function flowExtremes(gauge: FlowGauge) {
  let high = -1, low = -1;
  gauge.flow.forEach((value, i) => {
    if (value === null) return;
    if (high < 0 || value > gauge.flow[high]!) high = i;
    if (low < 0 || value < gauge.flow[low]!) low = i;
  });
  return high < 0 ? null : { high: { year: FLOW_FIRST_YEAR + high, value: gauge.flow[high]! }, low: { year: FLOW_FIRST_YEAR + low, value: gauge.flow[low]! } };
}

const CFS = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const SMALL = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
export const cfs = (value: number) => `${value < 10 ? SMALL.format(value) : CFS.format(value)} cubic feet per second`;
export const cfsShort = (value: number) => `${value < 10 ? SMALL.format(value) : CFS.format(value)} cfs`;
