// Crops for the county pages and the time explorer: NASS county estimates of the big four Kansas field crops.
// app/kansas-county-crops.generated.json is written by scripts/prepare-kansas-county-crops.mjs from
// data/kansas-county-crops-v1/, a copy of Kansas Frontier Matrix's county crops release. Each crop's arrays start at
// its own first year (KANSAS_CROPS_SOURCE.firsts) and end at KANSAS_CROPS_SOURCE.last. A year NASS did not publish
// for the county is null and stays a gap.
import table from "./kansas-county-crops.generated.json";

export type CropId = "winter_wheat" | "corn" | "sorghum" | "soybeans";
export type SpanYield = { from: number; to: number; years: number; yield: number } | null;
export type CropSeries = {
  /** Harvested acres, bushels, bushels per harvested acre and irrigated harvested acres. */
  harvested: (number | null)[]; production: (number | null)[]; yield: (number | null)[]; irrigated: (number | null)[];
  years: number; lastYear: number | null; early: SpanYield; late: SpanYield;
  lastIrrigated: { year: number; acres: number; share: number } | null;
};
export type CountyCrops = { crops: Partial<Record<CropId, CropSeries>>; latest: number; ranking: { crop: CropId; acres: number }[]; table: number[] };

export const KANSAS_CROPS_SOURCE = table.source as typeof table.source & { firsts: Record<CropId, number>; last: number };
export const KANSAS_CROPS_DOWNLOADS = table.downloads;
export const CROP_ORDER = table.order as CropId[];
export const CROP_LABELS = table.labels as Record<CropId, string>;
const BY_FIPS = table.counties as unknown as Record<string, CountyCrops>;
export const countyCrops = (fips: string): CountyCrops | undefined => BY_FIPS[fips];
export const CROPS_FIRST = Math.min(...Object.values(KANSAS_CROPS_SOURCE.firsts));
export const CROPS_LAST = KANSAS_CROPS_SOURCE.last;

/** A crop's value for a calendar year, null outside its record or where NASS did not publish. */
export function cropValue(series: CropSeries | undefined, crop: CropId, field: "harvested" | "production" | "yield" | "irrigated", year: number) {
  if (!series) return null;
  const i = year - KANSAS_CROPS_SOURCE.firsts[crop];
  return i < 0 ? null : series[field][i] ?? null;
}

/** Harvested acres per county on one axis, CROPS_FIRST … CROPS_LAST, for the time explorer. */
export function countyCropAcres(fips: string, crop: CropId): (number | null)[] | null {
  const series = BY_FIPS[fips]?.crops[crop];
  if (!series) return null;
  return Array.from({ length: CROPS_LAST - CROPS_FIRST + 1 }, (_, k) => cropValue(series, crop, "harvested", CROPS_FIRST + k));
}

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const acres = (value: number) => `${WHOLE.format(value)} acres`;
export const bushelsPerAcre = (value: number) => `${value.toFixed(1)} bu/acre`;
