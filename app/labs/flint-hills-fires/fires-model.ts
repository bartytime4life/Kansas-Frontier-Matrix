import data from "./flint-hills-fires.json" with { type: "json" };

export type FireYear = { year: number; whole: boolean; records: number; first: string; last: string; acres: number };
export type FireCounty = { fips: string; name: string; path: string; acres: number; ever: number; half: number; burned: boolean };
export type Fires = {
  width: number; height: number; springs: number; timesBurned: number[];
  towns: { name: string; at: [number, number] }[]; counties: FireCounty[]; years: FireYear[]; byCounty: Record<string, number[]>;
};

export const FIRES = data as unknown as Fires;
export const FOLDER = "/data/flint-hills-fires/v1", DOWNLOAD = `${FOLDER}/county_years.csv`;
/** From this year on the whole region was mapped. Earlier records are single fires, so years cannot be compared with them. */
export const WHOLE_FROM = FIRES.years.find(item => item.whole)!.year;
export const FIRST = FIRES.years[0].year, LAST = FIRES.years[FIRES.years.length - 1].year;
export const SPAN = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);
export const HALF = Math.ceil(FIRES.springs / 2);

export const WHOLE_COLOR = "#e3701f", PARTIAL_COLOR = "#7e90a3";
export const FREQUENCY = [
  { color: "#8b4215", label: "1–2 springs" }, { color: "#b85212", label: "3–5" }, { color: "#e3701f", label: "6–8" },
  { color: "#f9a251", label: "9–11" }, { color: "#ffdca8", label: "12 or more" },
];

export const yearRow = (year: number) => FIRES.years.find(item => item.year === year);
export const yearImage = (year: number) => yearRow(year) ? `${FOLDER}/${year}.png` : null;
export const BURNED_COUNTIES = FIRES.counties.filter(county => county.burned);
/** Acres burned in one year, for a county or for all of Kansas. Null when the dataset has no record for that year. */
export function acresIn(year: number, fips: string | null) {
  const at = FIRES.years.findIndex(item => item.year === year);
  return at < 0 ? null : fips ? FIRES.byCounty[fips][at] : FIRES.years[at].acres;
}
export const percentOf = (acres: number, county: FireCounty) => 100 * acres / county.acres;
/** Average share of the county burned per spring, over the years when the whole region was mapped. */
export const averagePercent = (county: FireCounty) =>
  percentOf(FIRES.byCounty[county.fips].filter((_, i) => FIRES.years[i].whole).reduce((sum, acres) => sum + acres, 0) / FIRES.springs, county);
export const RANKED = BURNED_COUNTIES.filter(county => county.ever > 0).map(county => ({ county, average: averagePercent(county) })).sort((a, b) => b.average - a.average);
export const burnedAtLeast = (times: number) => FIRES.timesBurned.slice(times).reduce((sum, acres) => sum + acres, 0);
/** How far down the map the middle of a county is. Outlines are made of whole points: M and L, x then y. */
export function middleOf(county: FireCounty) {
  const down = [...county.path.matchAll(/[ML](-?\d+) (-?\d+)/g)].map(point => Number(point[2]));
  return (Math.min(...down) + Math.max(...down)) / 2;
}
