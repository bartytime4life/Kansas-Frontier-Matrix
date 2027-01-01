// "Kansas through time": the released county tables lined up on one time axis for the time-explorer page.
// Built on the server; the page receives plain arrays, so no source table ships to the browser.
// Every value here is a released figure. Nothing is interpolated between census years. The climate layers are NOAA's
// own gridded county estimates (nClimDiv), shown as departures from each county's 1901–2000 average and labelled so.
// The rivers layer is USGS gauge flow, each gauge against its own 1991–2020 median; a county with no such gauge, or
// none that measured the whole year, has no value and stays gray.
import { COUNTY_PAGES, countyPath } from "./county-pages";
import { countyHistory } from "./county-history";
import { countyStorms, KANSAS_STORMS_SOURCE } from "./kansas-county-storms";
import { countyQuakes, KANSAS_QUAKES_SOURCE } from "./kansas-county-earthquakes";
import { KANSAS_MAP } from "./kansas-county-map";
import { KANSAS_CLIMATE_SOURCE, climateAnomalies, countyClimate } from "./kansas-county-climate";
import { RIVER_FLOW_SOURCE, countyFlowShares } from "./kansas-river-flow";
import { KANSAS_GROUNDWATER_SOURCE, countyGroundwater } from "./kansas-groundwater";
import { CROPS_FIRST, CROPS_LAST, countyCropAcres } from "./kansas-county-crops";
import { CATTLE_FIRST, CATTLE_LAST, countyCattle } from "./kansas-county-cattle";
import { INCOME_FIRST, INCOME_LAST, KANSAS_INCOME, countyIncome } from "./kansas-county-income";
import { KANSAS_POPULATION, POPULATION_FIRST, POPULATION_LAST, changeSinceFirst, countyPopulation } from "./kansas-county-population";
import { AGE_FIRST, AGE_LAST, KANSAS_AGE, countyAge } from "./kansas-county-age";
import { JOBS_FIRST, JOBS_LAST, KANSAS_JOBS, countyJobs } from "./kansas-county-jobs";
import { HOUSING_FIRST, HOUSING_LAST, KANSAS_HOUSING, countyHousing } from "./kansas-county-housing";
import { INSURANCE_FIRST, INSURANCE_LAST, KANSAS_INSURANCE, countyInsurance } from "./kansas-county-insurance";

export type TimeLayerId = "people" | "density" | "storms" | "quakes" | "temp" | "rain" | "drought" | "rivers" | "groundwater" | "wheat" | "corn" | "cattle" | "poverty" | "growth" | "older" | "jobs" | "homes" | "uninsured";
export type TimeCounty = { fips: string; name: string; href: string };
export type TimeData = {
  first: number; last: number;
  censusYears: number[];
  stormDecades: number[];
  /** The last year of storm records; the last decade is counted to here. */
  stormLast: number;
  quakeYears: [number, number];
  counties: TimeCounty[];
  /** Census count per county, aligned with censusYears; null where the county had no count. */
  people: Record<string, (number | null)[]>;
  /** People per square mile on the boundary in force on census day; null where either is missing. */
  density: Record<string, (number | null)[]>;
  /** NOAA records per county per decade, aligned with stormDecades. */
  storms: Record<string, number[]>;
  /** USGS earthquakes per county per year, quakeYears[0] … quakeYears[1]. */
  quakes: Record<string, number[]>;
  /** NOAA nClimDiv years, first … last, and each county's 1901–2000 reference period. */
  climateYears: [number, number];
  climateBaseline: [number, number];
  /** Degrees F above (+) or below (−) the county's 1901–2000 average, one per year. */
  temp: Record<string, number[]>;
  /** Precipitation as a percent of the county's 1901–2000 average, one per year. */
  rain: Record<string, number[]>;
  /** Annual mean Palmer Drought Severity Index, one per year. */
  drought: Record<string, number[]>;
  /** USGS water years with river flow, first … last, and the period each gauge's median comes from. */
  flowYears: [number, number];
  flowNormals: [number, number];
  /**
   * Per county with a gauge that has a 1991–2020 median: the median across those gauges of each one's yearly flow as
   * a percent of its own median, one per water year; null where none measured the whole year.
   */
  rivers: Record<string, (number | null)[]>;
  /** Winters with statewide well coverage, first … last, and the reference period each well is compared with. */
  groundwaterYears: [number, number];
  groundwaterReference: [number, number];
  /** The last winter of the federal record. Later winters are state readings of the same wells. */
  groundwaterFederalLast: number;
  /** Per county with a reference well: the median well's water-table change in feet (negative = fell), per winter; null where none measured. */
  groundwater: Record<string, (number | null)[]>;
  /** NASS crop years, first … last, and harvested acres per county per year; null where NASS did not publish the county. */
  cropYears: [number, number];
  wheat: Record<string, (number | null)[]>;
  corn: Record<string, (number | null)[]>;
  /** NASS cattle years, first … last, and all cattle on hand each January 1 per county; null where NASS did not publish the county. */
  cattleYears: [number, number];
  cattle: Record<string, (number | null)[]>;
  /** Census SAIPE years, first … last, and the estimated percent of people in poverty per county; null in years with no county estimate (1994, 1996). */
  povertyYears: [number, number];
  poverty: Record<string, (number | null)[]>;
  /** The same estimate for Kansas as a whole, one per year. */
  kansasPoverty: (number | null)[];
  /** Census population years, first (the April census) … last (July 1 estimates), and each county's percent change from the first. */
  growthYears: [number, number];
  growth: Record<string, number[]>;
  /** Kansas's percent change from the first year, one per year. */
  kansasGrowth: number[];
  /** Census age estimate years, first … last (July 1), and the percent of each county's people 65 and older. */
  olderYears: [number, number];
  older: Record<string, number[]>;
  /** The same share for Kansas as a whole, one per year. */
  kansasOlder: number[];
  /** Whether a county had more people 65 and older than under 20, from the unrounded counts, one per year. */
  olderMore: Record<string, boolean[]>;
  /** County Business Patterns years, first … last (mid-March), and each county's paid private employees; null where withheld. */
  jobsYears: [number, number];
  jobs: Record<string, (number | null)[]>;
  /** Employees summed over the counties with a published total, and how many counties that is, one per year. */
  kansasJobs: number[];
  kansasJobsCounties: number[];
  /** Building Permits Survey years, and each county's new housing units permitted; null with no reporting permit place. */
  homesYears: [number, number];
  homes: Record<string, (number | null)[]>;
  /** Units summed over the counties with a reporting permit place, and how many counties that is, one per year. */
  kansasHomes: number[];
  kansasHomesCounties: number[];
  /** SAHIE years, and each county's estimated percent of people under 65 without health insurance. */
  uninsuredYears: [number, number];
  uninsured: Record<string, (number | null)[]>;
  kansasUninsured: number[];
  /** Totals over the counties with a figure; crop totals leave out NASS's combined-county rows, so they are not state totals. */
  totals: { people: number[]; storms: number[]; quakes: number[]; wheat: number[]; corn: number[]; cattle: number[] };
  /** The counties' yearly temperatures added up, in hundredths of a degree and never rounded: what the years are ranked by. */
  heat: number[];
  /** Unweighted means across the 105 counties, one per climate year. */
  means: { temp: number[]; rain: number[]; drought: number[] };
  /** Median across the counties with a value, one per water year; null where no county has one. */
  riverMedians: (number | null)[];
  /** Median across the counties with a value, one per winter; null where no county has one. */
  groundwaterMedians: (number | null)[];
};

/**
 * Where the slider ends: the newest year any whole-year table covers, so one table can move on before the others. Each
 * measure still ends at its own last year. Cattle and wells are counted in January, so they never open a year alone.
 */
export const THROUGH_TIME_LAST = Math.max(KANSAS_CLIMATE_SOURCE.years[1], KANSAS_STORMS_SOURCE.years[1], KANSAS_QUAKES_SOURCE.years[1], RIVER_FLOW_SOURCE.years[1], CROPS_LAST);
/** The last winter the slider can show. */
export const THROUGH_TIME_LAST_WINTER = Math.min(KANSAS_GROUNDWATER_SOURCE.years[1], THROUGH_TIME_LAST);

// Census day: June 1 through 1900, April 15 in 1910, January 1 in 1920, then April 1. The boundary in force that day is the one the
// census counted; a month either way only matters for a handful of 1870s and 1880s changes.
const censusDay = (year: number) => year === 1910 ? "1910-04-15" : year === 1920 ? "1920-01-01" : year <= 1900 ? `${year}-06-01` : `${year}-04-01`;

export function kansasThroughTime(): TimeData {
  const counties = COUNTY_PAGES.map(county => ({ fips: county.fips, name: county.name, href: countyPath(county) }));
  const censusYears = countyHistory(counties[0].fips)!.population.map(([year]) => year);
  const temp: TimeData["temp"] = {}, rain: TimeData["rain"] = {}, drought: TimeData["drought"] = {};
  const rivers: TimeData["rivers"] = {}, groundwater: TimeData["groundwater"] = {}, wheat: TimeData["wheat"] = {}, corn: TimeData["corn"] = {}, cattle: TimeData["cattle"] = {}, poverty: TimeData["poverty"] = {}, growth: TimeData["growth"] = {}, older: TimeData["older"] = {}, olderMore: TimeData["olderMore"] = {}, jobs: TimeData["jobs"] = {}, homes: TimeData["homes"] = {}, uninsured: TimeData["uninsured"] = {};
  const people: TimeData["people"] = {}, density: TimeData["density"] = {}, storms: TimeData["storms"] = {}, quakes: TimeData["quakes"] = {};
  const [stormFirst, stormLast] = KANSAS_STORMS_SOURCE.years as [number, number];
  const stormDecades = Array.from({ length: Math.floor(stormLast / 10) - Math.floor(stormFirst / 10) + 1 }, (_, i) => Math.floor(stormFirst / 10) * 10 + i * 10);
  const quakeYears = KANSAS_QUAKES_SOURCE.years as [number, number];
  for (const { fips } of counties) {
    const history = countyHistory(fips);
    const counts = censusYears.map(year => history?.population.find(([census]) => census === year)?.[1] ?? null);
    people[fips] = counts;
    density[fips] = counts.map((count, i) => {
      const day = censusDay(censusYears[i]);
      const version = history?.versions.find(item => item.start <= day && item.end >= day) ?? (day > "2000-12-31" ? history?.versions.at(-1) : undefined);
      return count === null || !version || !(version.areaSqMi > 0) ? null : Math.round((count / version.areaSqMi) * 10) / 10;
    });
    const decades = new Map((countyStorms(fips)?.decades ?? []).map(row => [row.decade, Object.values(row.counts).reduce((sum, value) => sum + value, 0)]));
    storms[fips] = stormDecades.map(decade => decades.get(decade) ?? 0);
    const years = new Map(countyQuakes(fips)?.years ?? []);
    quakes[fips] = Array.from({ length: quakeYears[1] - quakeYears[0] + 1 }, (_, i) => years.get(quakeYears[0] + i) ?? 0);
    const climate = countyClimate(fips);
    if (climate) {
      const anomalies = climateAnomalies(climate);
      temp[fips] = anomalies.temp; rain[fips] = anomalies.precipShare; drought[fips] = climate.pdsi.map(value => Math.round(value * 10) / 10);
    }
    const flow = countyFlowShares(fips);
    if (flow) rivers[fips] = flow;
    const wells = countyGroundwater(fips)?.change;
    if (wells) groundwater[fips] = wells;
    const wheatAcres = countyCropAcres(fips, "winter_wheat"), cornAcres = countyCropAcres(fips, "corn");
    if (wheatAcres) wheat[fips] = wheatAcres;
    if (cornAcres) corn[fips] = cornAcres;
    const herd = countyCattle(fips)?.all;
    if (herd) cattle[fips] = herd;
    const income = countyIncome(fips)?.poverty;
    if (income) poverty[fips] = income;
    const yearly = countyPopulation(fips)?.people;
    if (yearly) growth[fips] = yearly.map((_, i) => changeSinceFirst(yearly, i));
    const ages = countyAge(fips);
    if (ages) { older[fips] = ages.older; olderMore[fips] = ages.olderMore; }
    const work = countyJobs(fips)?.emp;
    if (work) jobs[fips] = work;
    const permits = countyHousing(fips)?.units;
    if (permits) homes[fips] = permits;
    const insurance = countyInsurance(fips)?.all.percent;
    if (insurance) uninsured[fips] = insurance;
  }
  const climateYears = KANSAS_CLIMATE_SOURCE.years;
  const average = (table: Record<string, number[]>, digits: number) => Array.from({ length: climateYears[1] - climateYears[0] + 1 }, (_, i) => {
    const values = Object.values(table).map(row => row[i]);
    return Math.round((values.reduce((total, value) => total + value, 0) / values.length) * 10 ** digits) / 10 ** digits;
  });
  const medianOf = (row: (number | null)[], digits: number) => {
    const values = row.filter((value): value is number => value !== null).sort((a, b) => a - b);
    if (!values.length) return null;
    const mid = values.length >> 1;
    return values.length % 2 ? values[mid] : Math.round(((values[mid - 1] + values[mid]) / 2) * 10 ** digits) / 10 ** digits;
  };
  const middle = (table: Record<string, (number | null)[]>, length: number, digits: number) => Array.from({ length }, (_, i) => medianOf(Object.values(table).map(row => row[i]), digits));
  const flowYears = RIVER_FLOW_SOURCE.years;
  const riverMedians = middle(rivers, flowYears[1] - flowYears[0] + 1, 0);
  // The slider ends with the last whole year, so a winter after it waits. Fewer counties have a figure once the federal
  // record ends, so a plain median would jump with them: later winters add the counties' median move to the late span's.
  const { federalLast } = KANSAS_GROUNDWATER_SOURCE, groundwaterYears: [number, number] = [KANSAS_GROUNDWATER_SOURCE.years[0], THROUGH_TIME_LAST_WINTER];
  for (const fips of Object.keys(groundwater)) groundwater[fips] = groundwater[fips].slice(0, groundwaterYears[1] - groundwaterYears[0] + 1);
  const federal = middle(groundwater, federalLast - groundwaterYears[0] + 1, 1), late = medianOf(federal.slice(KANSAS_GROUNDWATER_SOURCE.lateSpan[0] - groundwaterYears[0]), 1);
  const moves = middle(Object.fromEntries(Object.keys(groundwater).flatMap(fips => { const own = countyGroundwater(fips)!; return own.since ? [[fips, own.since.change.map((move, i) => own.change![federalLast - groundwaterYears[0] + 1 + i] === null ? null : move)]] : []; })), groundwaterYears[1] - federalLast, 1);
  const groundwaterMedians = [...federal, ...moves.map(move => move === null || late === null ? null : Math.round((late + move) * 10) / 10)];
  const sum = (table: Record<string, (number | null)[]>, length: number) => Array.from({ length }, (_, i) => Object.values(table).reduce<number>((total, row) => total + (row[i] ?? 0), 0));
  return {
    first: 1855, last: THROUGH_TIME_LAST,
    censusYears, stormDecades, stormLast, quakeYears, counties, people, density, storms, quakes,
    climateYears, climateBaseline: KANSAS_CLIMATE_SOURCE.baseline, temp, rain, drought,
    flowYears, flowNormals: RIVER_FLOW_SOURCE.normals, rivers, riverMedians,
    groundwaterYears, groundwaterFederalLast: federalLast, groundwaterReference: KANSAS_GROUNDWATER_SOURCE.reference, groundwater, groundwaterMedians,
    cropYears: [CROPS_FIRST, CROPS_LAST], wheat, corn,
    cattleYears: [CATTLE_FIRST, CATTLE_LAST], cattle,
    povertyYears: [INCOME_FIRST, INCOME_LAST], poverty, kansasPoverty: KANSAS_INCOME.poverty,
    growthYears: [POPULATION_FIRST, POPULATION_LAST], growth, kansasGrowth: KANSAS_POPULATION.map((_, i) => changeSinceFirst(KANSAS_POPULATION, i)),
    olderYears: [AGE_FIRST, AGE_LAST], older, olderMore, kansasOlder: KANSAS_AGE.older,
    jobsYears: [JOBS_FIRST, JOBS_LAST], jobs, kansasJobs: KANSAS_JOBS.emp, kansasJobsCounties: KANSAS_JOBS.counties,
    homesYears: [HOUSING_FIRST, HOUSING_LAST], homes, kansasHomes: KANSAS_HOUSING.units, kansasHomesCounties: KANSAS_HOUSING.counties,
    uninsuredYears: [INSURANCE_FIRST, INSURANCE_LAST], uninsured, kansasUninsured: KANSAS_INSURANCE.all.percent,
    totals: { people: sum(people, censusYears.length), storms: sum(storms, stormDecades.length), quakes: sum(quakes, quakeYears[1] - quakeYears[0] + 1), wheat: sum(wheat, CROPS_LAST - CROPS_FIRST + 1), corn: sum(corn, CROPS_LAST - CROPS_FIRST + 1), cattle: sum(cattle, CATTLE_LAST - CATTLE_FIRST + 1) },
    heat: Array.from({ length: climateYears[1] - climateYears[0] + 1 }, (_, i) => counties.reduce((total, { fips }) => total + Math.round((countyClimate(fips)?.temp[i] ?? 0) * 100), 0)),
    means: { temp: average(temp, 2), rain: average(rain, 1), drought: average(drought, 2) },
  };
}

export const THROUGH_TIME_MAP = { width: KANSAS_MAP.width, height: KANSAS_MAP.height, counties: KANSAS_MAP.counties, eras: KANSAS_MAP.eras, through: KANSAS_MAP.source.boundaries.through };
