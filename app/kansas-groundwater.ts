// Groundwater for the county pages and the time explorer: USGS winter depth to water at Kansas wells.
// app/kansas-groundwater.generated.json is written by scripts/prepare-kansas-groundwater.mjs from
// data/kansas-groundwater-levels-v1/, a copy of Kansas Frontier Matrix's groundwater levels release. A level change
// is a well's 1961–1970 reference depth minus a winter's depth: negative means the water table fell. A winter no
// reference well was measured is null and stays a gap. Winters after federalLast are state readings of the same wells.
import table from "./kansas-groundwater.generated.json";

export type GroundwaterRow = { site: string; name: string; ref: number; recent: number; change: number; lastWinter: number; wellDepth: number | null };
export type CountyGroundwater = {
  wells: number; firstWinter: number; lastWinter: number; referenceWells: number;
  /** County median level change per winter, KANSAS_GROUNDWATER_SOURCE.years[0] … years[1], feet; null where none measured. */
  change: (number | null)[] | null;
  /** Winters after federalLast: how many wells known from the late span were read, and their median move since it. */
  since: { wells: number[]; change: (number | null)[] } | null;
  /** Reference wells also measured in the late span, and the median of their change. */
  lateWells: number; lateChange: number | null;
  /** Up to 12 of those wells, largest fall first. */
  table: GroundwaterRow[];
  /** Of all those wells (not just the table), the one that moved furthest from its 1960s level, fall or rise. */
  largest: GroundwaterRow | null;
  /** The reference well measured in the most winters: its depth per winter, same axis as change. */
  lead: { site: string; name: string; ref: number; depth: (number | null)[] } | null;
};

export const KANSAS_GROUNDWATER_SOURCE = table.source as typeof table.source & { years: [number, number]; reference: [number, number]; lateSpan: [number, number]; releaseWinters: [number, number] };
export const KANSAS_GROUNDWATER_DOWNLOADS = table.downloads;
export const KANSAS_GROUNDWATER_TOTALS = table.totals;
const BY_FIPS = table.counties as unknown as Record<string, CountyGroundwater>;
export const countyGroundwater = (fips: string): CountyGroundwater | undefined => BY_FIPS[fips];
export const GROUNDWATER_FIRST = KANSAS_GROUNDWATER_SOURCE.years[0];
export const GROUNDWATER_LAST = KANSAS_GROUNDWATER_SOURCE.years[1];
/** The last winter the federal record covers the state. Later winters come from the Kansas Geological Survey. */
export const GROUNDWATER_FEDERAL_LAST = KANSAS_GROUNDWATER_SOURCE.federalLast;
export const groundwaterWinters = () => Array.from({ length: GROUNDWATER_LAST - GROUNDWATER_FIRST + 1 }, (_, i) => GROUNDWATER_FIRST + i);

const FEET = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** "fell 154 ft", "rose 4 ft", "held within 1 ft". */
export function levelChangeText(change: number) {
  if (Math.abs(change) < 1) return "held within 1 ft";
  return `${change < 0 ? "fell" : "rose"} ${FEET.format(Math.abs(change))} ft`;
}
export const feet = (value: number) => `${FEET.format(value)} ft`;
