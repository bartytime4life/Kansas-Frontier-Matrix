// Income and poverty for the county pages and the time explorer: the Census Bureau's Small Area Income and Poverty
// Estimates (SAIPE). app/kansas-county-income.generated.json is written by scripts/prepare-kansas-county-income.mjs from
// data/kansas-county-income-v1/, a copy of Kansas Frontier Matrix's county income release. Every array runs
// KANSAS_INCOME_SOURCE.years[0] … years[1]; years SAIPE made no county estimates are null and stay gaps.
import table from "./kansas-county-income.generated.json";

export type IncomeMeasure = "income" | "poverty" | "child";
type Series = (number | null)[];
export type IncomeSeries = Record<IncomeMeasure | `${IncomeMeasure}Lo` | `${IncomeMeasure}Hi`, Series>;
export type CountyIncome = IncomeSeries & { rank: { income: number; poverty: number } };

export const KANSAS_INCOME_SOURCE = table.source as typeof table.source & { years: [number, number]; published: number[]; missing: number[] };
export const KANSAS_INCOME_DOWNLOADS = table.downloads;
export const INCOME_FIRST = KANSAS_INCOME_SOURCE.years[0];
export const INCOME_LAST = KANSAS_INCOME_SOURCE.years[1];
export const INCOME_COUNTIES = table.counted;
export const KANSAS_INCOME = table.kansas as unknown as IncomeSeries;
const BY_FIPS = table.counties as unknown as Record<string, CountyIncome>;
export const countyIncome = (fips: string): CountyIncome | undefined => BY_FIPS[fips];

/** A measure for a year, null outside the record or in a year with no estimate. */
export function incomeValue(series: IncomeSeries | undefined, key: keyof IncomeSeries, year: number) {
  if (!series) return null;
  const i = year - INCOME_FIRST;
  return i < 0 ? null : series[key][i] ?? null;
}

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const dollars = (value: number) => `$${WHOLE.format(value)}`;
export const percent = (value: number) => `${value.toFixed(1)}%`;
