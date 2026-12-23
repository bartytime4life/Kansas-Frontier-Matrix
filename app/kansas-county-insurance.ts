// Health insurance for the county pages and the time explorer: the Census Bureau's Small Area Health Insurance
// Estimates (SAHIE). app/kansas-county-insurance.generated.json is written by scripts/prepare-kansas-county-insurance.mjs
// from data/kansas-county-health-insurance-v1/, a copy of Kansas Frontier Matrix's county health insurance release.
// Each series holds percent[] (share uninsured) and moe[] (its 90% margin of error), INSURANCE_FIRST … INSURANCE_LAST:
// all = everyone under 65, children = under 19, lowIncomeAdults = 18 to 64 at or below 138% of the poverty line.
// uninsured[] is the number of people under 65 without insurance. rank orders counties by the last year's under-65
// rate, 1 = the lowest share uninsured; equal rates share a rank (ties says how many).
import table from "./kansas-county-insurance.generated.json";

export type InsuranceSeries = { percent: number[]; moe: number[] };
export type CountyInsurance = { all: InsuranceSeries; children: InsuranceSeries; lowIncomeAdults: InsuranceSeries; uninsured: number[]; rank: number; ties: number };

export const KANSAS_INSURANCE_SOURCE = table.source as typeof table.source & { years: [number, number] };
export const KANSAS_INSURANCE_DOWNLOADS = table.downloads;
export const INSURANCE_FIRST = KANSAS_INSURANCE_SOURCE.years[0];
export const INSURANCE_LAST = KANSAS_INSURANCE_SOURCE.years[1];
export const INSURANCE_COUNTIES = table.counted;
export const KANSAS_INSURANCE = table.kansas as unknown as Omit<CountyInsurance, "rank" | "ties">;
const BY_FIPS = table.counties as unknown as Record<string, CountyInsurance>;
export const countyInsurance = (fips: string): CountyInsurance | undefined => BY_FIPS[fips];

/** A year's share uninsured for a series, null outside the record. */
export function uninsuredIn(place: Omit<CountyInsurance, "rank" | "ties"> | undefined, year: number, series: "all" | "children" | "lowIncomeAdults" = "all") {
  if (!place) return null;
  const i = year - INSURANCE_FIRST;
  return i < 0 || i >= place[series].percent.length ? null : place[series].percent[i];
}

/** The 90% range of a year's estimate, never below zero. */
export function likelyRange(place: Omit<CountyInsurance, "rank" | "ties">, year: number, series: "all" | "children" | "lowIncomeAdults" = "all") {
  const i = year - INSURANCE_FIRST, value = place[series].percent[i], moe = place[series].moe[i];
  return [Math.max(0, value - moe), value + moe] as const;
}
