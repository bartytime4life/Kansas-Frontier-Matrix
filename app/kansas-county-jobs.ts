// Jobs by industry for the county pages and the time explorer: the Census Bureau's County Business Patterns.
// app/kansas-county-jobs.generated.json is written by scripts/prepare-kansas-county-jobs.mjs from
// data/kansas-county-jobs-v1/, a copy of Kansas Frontier Matrix's county jobs by industry release.
// emp[], est[] and payroll[] run JOBS_FIRST … JOBS_LAST: paid private employees in mid-March, establishments, and annual
// payroll in thousands of current dollars. emp and payroll are null where the Census Bureau withheld them; ranges holds
// the range it gave instead. first and last hold the published NAICS sectors in JOBS_FIRST and JOBS_LAST; a sector
// that is absent was not published (from 2017) or had no establishments, never a zero the Census Bureau did not give.
import table from "./kansas-county-jobs.generated.json";

export type SectorCell = { est: number; emp: number | null; payroll: number | null; range?: string };
export type CountyJobs = {
  emp: (number | null)[]; est: number[]; payroll: (number | null)[]; ranges: Record<string, string>;
  first: Record<string, SectorCell>; last: Record<string, SectorCell>; rank: number;
};

export const KANSAS_JOBS_SOURCE = table.source as typeof table.source & { years: [number, number]; withheldRangeYears: [number, number] };
export const KANSAS_JOBS_DOWNLOADS = table.downloads;
export const JOBS_FIRST = KANSAS_JOBS_SOURCE.years[0];
export const JOBS_LAST = KANSAS_JOBS_SOURCE.years[1];
export const JOBS_COUNTIES = table.counted;
export const SECTOR_NAMES = table.sectors as Record<string, string>;
/** Paid private employees summed over the counties with a published total, and how many counties that is, per year. */
export const KANSAS_JOBS = table.kansas as { emp: number[]; counties: number[] };
const BY_FIPS = table.counties as unknown as Record<string, CountyJobs>;
export const countyJobs = (fips: string): CountyJobs | undefined => BY_FIPS[fips];

/** A year's employees, null where withheld or outside the record. */
export function jobsIn(county: CountyJobs | undefined, year: number) {
  if (!county) return null;
  const i = year - JOBS_FIRST;
  return i < 0 ? null : county.emp[i] ?? null;
}

/** The latest year's published sectors, largest first; withheld sectors (no count) after them, by establishments. */
export function sectorsByJobs(cells: Record<string, SectorCell>) {
  return Object.entries(cells).map(([naics, cell]) => ({ naics, ...cell }))
    .sort((a, b) => (b.emp ?? -1) - (a.emp ?? -1) || b.est - a.est || a.naics.localeCompare(b.naics));
}

/** Annual payroll per paid employee, in dollars; null where either is withheld or there are no employees. */
export const payPerJob = (payrollThousands: number | null, employees: number | null) =>
  payrollThousands === null || !employees ? null : Math.round((payrollThousands * 1000) / employees);
