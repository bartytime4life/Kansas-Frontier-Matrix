// Farms for the county pages: 2022 Census of Agriculture county figures and the share of land in farms since 2002.
// app/kansas-county-farms.generated.json is written by scripts/prepare-kansas-county-farms.mjs from
// data/kansas-county-farms-v1/, a copy of Kansas Frontier Matrix's county farm profile release.
import table from "./kansas-county-farms.generated.json";

export type CountyFarms = {
  district: string; farms: number; landInFarms: number; harvested: number; cropSalesK: number | null; livestockSalesK: number | null;
  landArea: number; percentInFarms: [year: number, percent: number][];
};

export const KANSAS_FARMS_SOURCE = table.source;
export const KANSAS_FARMS_DOWNLOADS = table.downloads;
export const KANSAS_FARMS_STATE = table.state;
const BY_FIPS = table.counties as unknown as Record<string, CountyFarms>;
export const countyFarms = (fips: string): CountyFarms | undefined => BY_FIPS[fips];

/** Thousands of dollars as "$44.9 million" or "$1.5 billion". */
export function salesFromThousands(thousands: number) {
  const usd = thousands * 1000;
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2).replace(/0$/, "").replace(/\.0$/, "")} billion`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(1).replace(/\.0$/, "")} million`;
  return `$${new Intl.NumberFormat("en-US").format(usd)}`;
}

