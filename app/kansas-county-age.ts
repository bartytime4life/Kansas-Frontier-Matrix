// County age profiles for the county pages and the time explorer: the Census Bureau's Population Estimates Program.
// app/kansas-county-age.generated.json is written by scripts/prepare-kansas-county-age.mjs from
// data/kansas-county-age-v1/, a copy of Kansas Frontier Matrix's county age profiles release.
// older[], young[], oldest[] and median[] run AGE_FIRST … AGE_LAST (July 1 each year). older and young are the percent of
// the county's people 65 and older and under 20; oldest is the count 85 and older; median is the Census Bureau's
// published median age, null before 2010. pyramid holds [men, women] per five-year group for AGE_FIRST and AGE_LAST.
import table from "./kansas-county-age.generated.json";

export type Pyramid = Record<string, [number, number][]>;
/** olderMore compares the unrounded counts (65 and older against under 20); oldestRank is shared by equal medians, oldestTies says how many share it. */
export type CountyAge = { older: number[]; young: number[]; olderMore: boolean[]; oldest: number[]; median: (number | null)[]; pyramid: Pyramid; oldestRank: number; oldestTies: number };

export const KANSAS_AGE_SOURCE = table.source as typeof table.source & { years: [number, number]; medianYears: [number, number] };
export const KANSAS_AGE_DOWNLOADS = table.downloads;
export const AGE_FIRST = KANSAS_AGE_SOURCE.years[0];
export const AGE_LAST = KANSAS_AGE_SOURCE.years[1];
export const MEDIAN_FIRST = KANSAS_AGE_SOURCE.medianYears[0];
export const AGE_GROUPS: string[] = table.ages;
export const AGE_COUNTIES = table.counted;
export const KANSAS_AGE = table.kansas as unknown as { older: number[]; young: number[]; oldest: number[]; pyramid: Pyramid };
const BY_FIPS = table.counties as unknown as Record<string, CountyAge>;
export const countyAge = (fips: string): CountyAge | undefined => BY_FIPS[fips];

/** A year's value from one of the yearly arrays, null outside the record. */
export function ageIn(values: readonly (number | null)[] | undefined, year: number) {
  if (!values) return null;
  const i = year - AGE_FIRST;
  return i < 0 ? null : values[i] ?? null;
}

/** Each group's share of the whole pyramid, in percent, as [men, women]. */
export function pyramidShares(groups: readonly [number, number][]) {
  const total = groups.reduce((sum, [men, women]) => sum + men + women, 0);
  return groups.map(([men, women]) => [(men / total) * 100, (women / total) * 100] as [number, number]);
}
