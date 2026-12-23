import data from "./weather.json" with { type: "json" };

export type By = "both" | "temp" | "precip";
type Area = { id: string; name: string; temp: number[]; precip: number[] };

export const WEATHER = data as { source: { edition: string; capturedAt: string; files: { url: string; sha256: string }[] }; first: number; months: number; areas: Area[]; counties: Record<string, string> };
export const STATE = WEATHER.areas[0], REGIONS = WEATHER.areas.slice(1);
export const FIRST_YEAR = WEATHER.first, LAST_YEAR = FIRST_YEAR + Math.floor((WEATHER.months - 1) / 12);
/** Months NOAA has published for the newest year. */
export const LATEST_MONTHS = WEATHER.months - (LAST_YEAR - FIRST_YEAR) * 12;
export const LAST_FULL_YEAR = LATEST_MONTHS === 12 ? LAST_YEAR : LAST_YEAR - 1;
const span = (last: number) => Array.from({ length: last - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
export const YEARS = span(LAST_YEAR), FULL_YEARS = span(LAST_FULL_YEAR);
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const DOWNLOAD = "/data/kansas-weather-twin/v1/kansas_monthly_weather.csv";
export const BYS: { id: By; label: string }[] = [{ id: "both", label: "Both" }, { id: "temp", label: "Temperature only" }, { id: "precip", label: "Rain and snow only" }];
/** Matches this close to the best one are named beside it, because the order between them means little. */
export const NEAR_TIE = 0.05;

export const areaById = (id: string) => WEATHER.areas.find(area => area.id === id);
export const monthsIn = (year: number) => year === LAST_YEAR ? LATEST_MONTHS : 12;
export const reading = (area: Area, measure: "temp" | "precip", year: number, month: number) => (month < monthsIn(year) ? area[measure][(year - FIRST_YEAR) * 12 + month] : undefined) ?? null;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

type Usual = { mean: number; spread: number; low: number; high: number };
const usualCache = new Map<string, Usual[]>();
/** For each month over all full years: the average, the standard deviation, and the range that holds the middle eight years in ten. */
export function usual(area: Area, measure: "temp" | "precip"): Usual[] {
  const key = `${area.id}/${measure}`;
  if (!usualCache.has(key)) usualCache.set(key, MONTHS.map((_, month) => {
    const values = FULL_YEARS.map(year => reading(area, measure, year, month)!).sort((a, b) => a - b), average = mean(values);
    const at = (share: number) => { const place = share * (values.length - 1), low = Math.floor(place); return values[low] + (values[Math.min(low + 1, values.length - 1)] - values[low]) * (place - low); };
    return { mean: average, spread: Math.sqrt(mean(values.map(value => (value - average) ** 2))), low: at(0.1), high: at(0.9) };
  }));
  return usualCache.get(key)!;
}

export type Match = { year: number; score: number };
/**
 * How far apart two years are, over their first `months` months. Each month's difference is divided by how much that
 * month usually swings from year to year, so inches and degrees, and calm and changeable months, count alike.
 * 0 is identical; the typical pair of years scores about 1.4.
 */
export function score(area: Area, a: number, b: number, by: By, months: number) {
  let sum = 0, count = 0;
  for (const measure of ["temp", "precip"] as const) {
    if (by !== "both" && by !== measure) continue;
    const swing = usual(area, measure);
    for (let month = 0; month < months; month++) { sum += ((reading(area, measure, a, month)! - reading(area, measure, b, month)!) / swing[month].spread) ** 2; count++; }
  }
  return Math.sqrt(sum / count);
}

/** Every other full year, most alike first. */
export const matches = (area: Area, year: number, by: By, months = monthsIn(year)): Match[] =>
  FULL_YEARS.filter(other => other !== year).map(other => ({ year: other, score: score(area, year, other, by, months) })).sort((a, b) => a.score - b.score || b.year - a.year);

/** Average gap between two years in an ordinary month, in °F and inches. */
export function gap(area: Area, a: number, b: number, months: number) {
  const over = (measure: "temp" | "precip") => mean(MONTHS.slice(0, months).map((_, month) => Math.abs(reading(area, measure, a, month)! - reading(area, measure, b, month)!)));
  return { temp: over("temp"), precip: over("precip") };
}

export function totals(area: Area, year: number, months: number) {
  const all = (measure: "temp" | "precip") => MONTHS.slice(0, months).map((_, month) => reading(area, measure, year, month)!);
  return { temp: mean(all("temp")), precip: all("precip").reduce((sum, value) => sum + value, 0) };
}

/**
 * Does the match say what comes next? For every full year, take its closest match over January–November and see how far
 * off that match's December was, beside simply expecting an average December of all the other years.
 */
export function decemberCheck(area: Area, by: By = "both") {
  const key = `${area.id}/${by}`;
  if (!checkCache.has(key)) checkCache.set(key, checkDecembers(area, by));
  return checkCache.get(key)!;
}
const checkCache = new Map<string, ReturnType<typeof checkDecembers>>();
function checkDecembers(area: Area, by: By) {
  const off = { twin: { temp: 0, precip: 0 }, average: { temp: 0, precip: 0 } };
  for (const year of FULL_YEARS) {
    const twin = matches(area, year, by, 11)[0].year;
    for (const measure of ["temp", "precip"] as const) {
      const actual = reading(area, measure, year, 11)!, others = (usual(area, measure)[11].mean * FULL_YEARS.length - actual) / (FULL_YEARS.length - 1);
      off.twin[measure] += Math.abs(actual - reading(area, measure, twin, 11)!) / FULL_YEARS.length;
      off.average[measure] += Math.abs(actual - others) / FULL_YEARS.length;
    }
  }
  return off;
}

/** How many other full years have a closer closest match than this one, over the same months. */
export function closerPairs(area: Area, year: number, by: By) {
  const months = monthsIn(year), best = matches(area, year, by, months)[0].score, others = FULL_YEARS.filter(other => other !== year);
  return { closer: others.filter(other => matches(area, other, by, months)[0].score < best).length, of: others.length };
}

export const regionSlug = (area: Area) => area.name.toLowerCase().replaceAll(" ", "-");
export type View = { place: string; year: number; by: By; other: number | null };
/** Reads the page address. Anything unknown falls back to the whole state and the newest year. */
export function readView(query: Record<string, string | string[] | undefined>, places: readonly string[]): View {
  const year = Number(query.year), other = Number(query.with), by = BYS.find(item => item.id === query.by)?.id ?? "both";
  const shown = YEARS.includes(year) ? year : LAST_YEAR;
  return { place: places.find(place => place === query.place) ?? "", year: shown, by, other: FULL_YEARS.includes(other) && other !== shown ? other : null };
}
export function viewQuery({ place, year, by, other }: View) {
  const query = new URLSearchParams();
  if (place) query.set("place", place);
  if (year !== LAST_YEAR) query.set("year", String(year));
  if (by !== "both") query.set("by", by);
  if (other) query.set("with", String(other));
  return query.size ? `?${query}` : "";
}
