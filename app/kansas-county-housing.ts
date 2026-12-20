// New homes for the county pages and the time explorer: the Census Bureau's Building Permits Survey.
// app/kansas-county-housing.generated.json is written by scripts/prepare-kansas-county-housing.mjs from
// data/kansas-county-housing-permits-v1/, a copy of Kansas Frontier Matrix's county building permits release.
// units[], single[], small[] (two to four units), apartments[] (five or more), value[] and reported[] run HOUSING_FIRST …
// HOUSING_LAST. They are null in a year the county had no reporting permit place: no permit data, never zero.
// total is all units over the whole record; rank orders counties by it, equal totals sharing a rank (ties says how many).
import table from "./kansas-county-housing.generated.json";

export type CountyHousing = {
  units: (number | null)[]; single: (number | null)[]; small: (number | null)[]; apartments: (number | null)[];
  value: (number | null)[]; reported: (number | null)[]; total: number; rank: number; ties: number;
};

export const KANSAS_HOUSING_SOURCE = table.source as typeof table.source & { years: [number, number] };
export const KANSAS_HOUSING_DOWNLOADS = table.downloads;
export const HOUSING_FIRST = KANSAS_HOUSING_SOURCE.years[0];
export const HOUSING_LAST = KANSAS_HOUSING_SOURCE.years[1];
/** Counties with at least one reporting year; the others never had a reporting permit place. */
export const HOUSING_COUNTIES = table.counted;
/** Units summed over the counties with a reporting permit place, apartments among them, and how many counties, per year. */
export const KANSAS_HOUSING = table.kansas as { units: number[]; apartments: number[]; counties: number[] };
const BY_FIPS = table.counties as unknown as Record<string, CountyHousing>;
export const countyHousing = (fips: string): CountyHousing | undefined => BY_FIPS[fips];

/** A year's units, null where the county had no permit data or the year is outside the record. */
export function unitsIn(county: CountyHousing | undefined, year: number) {
  if (!county) return null;
  const i = year - HOUSING_FIRST;
  return i < 0 ? null : county.units[i] ?? null;
}

/** The year with the most units and how many; the earliest such year on a tie. */
export function busiestYear(county: CountyHousing) {
  let best = -1, year = HOUSING_FIRST;
  county.units.forEach((value, i) => { if (value !== null && value > best) { best = value; year = HOUSING_FIRST + i; } });
  return { year, units: Math.max(best, 0) };
}
