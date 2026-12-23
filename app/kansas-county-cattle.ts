// Cattle for the county pages and the time explorer: NASS county estimates of cattle on hand each January 1.
// app/kansas-county-cattle.generated.json is written by scripts/prepare-kansas-county-cattle.mjs from
// data/kansas-county-cattle-v1/, a copy of Kansas Frontier Matrix's county cattle release. Every array runs
// KANSAS_CATTLE_SOURCE.years[0] … years[1]. A year NASS did not publish for the county is null and stays a gap.
import table from "./kansas-county-cattle.generated.json";

export type CattleId = "all" | "beef" | "milk" | "feed";
type YearHead = { year: number; head: number };
export type CountyCattle = Record<CattleId, (number | null)[]> & {
  first: YearHead | null; peak: YearHead | null; feedPeak: YearHead | null;
  latest: (YearHead & { rank: number; of: number }) | null;
};

export const KANSAS_CATTLE_SOURCE = table.source as typeof table.source & { years: [number, number]; feedYears: [number, number] };
export const KANSAS_CATTLE_DOWNLOADS = table.downloads;
export const CATTLE_ORDER = table.order as CattleId[];
export const CATTLE_LABELS = table.labels as Record<CattleId, string>;
export const CATTLE_FIRST = KANSAS_CATTLE_SOURCE.years[0];
export const CATTLE_LAST = KANSAS_CATTLE_SOURCE.years[1];
const BY_FIPS = table.counties as unknown as Record<string, CountyCattle>;
export const countyCattle = (fips: string): CountyCattle | undefined => BY_FIPS[fips];

/** A series' value for a year, null outside the record or where NASS did not publish. */
export function cattleValue(county: CountyCattle | undefined, id: CattleId, year: number) {
  if (!county) return null;
  const i = year - CATTLE_FIRST;
  return i < 0 ? null : county[id][i] ?? null;
}

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const head = (value: number) => `${WHOLE.format(value)} head`;
/** "3rd" */
export function ordinal(value: number) {
  const tens = value % 100, ones = value % 10;
  return `${value}${tens >= 11 && tens <= 13 ? "th" : ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th"}`;
}
