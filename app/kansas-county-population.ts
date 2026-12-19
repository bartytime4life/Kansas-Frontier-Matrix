// Yearly population for the county pages and the time explorer: the Census Bureau's Population Estimates Program.
// app/kansas-county-population.generated.json is written by scripts/prepare-kansas-county-population.mjs from
// data/kansas-county-population-estimates-v1/, a copy of Kansas Frontier Matrix's county population estimates release.
// people[] runs KANSAS_POPULATION_SOURCE.years[0] … years[1]; the first year is the April census count, the rest July 1
// estimates. components[] runs componentYears[0] … componentYears[1], each July 1 to July 1.
import table from "./kansas-county-population.generated.json";

export type ComponentId = "births" | "deaths" | "net_international_migration" | "net_domestic_migration" | "residual" | "population_change";
export type CountyPopulation = { people: number[]; rank: number; components?: Record<ComponentId, number[]> };

export const KANSAS_POPULATION_SOURCE = table.source as typeof table.source & { years: [number, number]; componentYears: [number, number] };
export const KANSAS_POPULATION_DOWNLOADS = table.downloads;
export const POPULATION_FIRST = KANSAS_POPULATION_SOURCE.years[0];
export const POPULATION_LAST = KANSAS_POPULATION_SOURCE.years[1];
export const POPULATION_BASIS = table.basis as Record<string, string>;
export const POPULATION_COUNTIES = table.counted;
/** Kansas in each year, POPULATION_FIRST … POPULATION_LAST. */
export const KANSAS_POPULATION = table.kansas;
const BY_FIPS = table.counties as unknown as Record<string, CountyPopulation>;
export const countyPopulation = (fips: string): CountyPopulation | undefined => BY_FIPS[fips];

/** The county's figure for a year, null outside the record. */
export function populationIn(county: CountyPopulation | undefined, year: number) {
  if (!county) return null;
  const i = year - POPULATION_FIRST;
  return i < 0 ? null : county.people[i] ?? null;
}

/** Percent change from the first year (the 1980 census), to one decimal place. */
export function changeSinceFirst(people: readonly number[], index: number) {
  return Math.round(((people[index] - people[0]) / people[0]) * 1000) / 10;
}

const WHOLE = new Intl.NumberFormat("en-US");
export const people = (value: number) => `${WHOLE.format(value)} ${Math.abs(value) === 1 ? "person" : "people"}`;
/** "+1,234" or "−567" (true minus sign). */
export const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${WHOLE.format(Math.abs(value))}`;
