// The Storm Counter's arithmetic: recorded Kansas tornadoes by decade, counting only those rated at least so strong.
import { climb, wrongYears } from "./luck";
export type StormFile = Readonly<{ first: number; last: number; ratings: readonly string[]; source: string; /** For each year, tornadoes rated 0 to 5, then those with no rating. */ years: readonly (readonly number[])[] }>;
export const LEVELS = [0, 1, 2, 3] as const, TIMES = 2000;
export type Least = typeof LEVELS[number];
export const levelName = (least: Least) => least === 0 ? "Every tornado" : `Rated ${least} or stronger`;
/** At 0 every tornado counts, with or without a rating. Above that an unrated one can't be placed, so it is left out. */
export const inYear = (year: readonly number[], least: Least) => year.reduce((sum, count, rating) => sum + (least === 0 || (rating >= least && rating < 6) ? count : 0), 0);
export type Decade = Readonly<{ from: number; name: string; years: number; whole: boolean; ratings: readonly number[] }>;
export function decades(file: StormFile): Decade[] {
  const out: Decade[] = []; for (let from = file.first; from <= file.last; from += 10) { const rows = file.years.slice(from - file.first, from - file.first + 10); out.push({ from, name: `${from}s`, years: rows.length, whole: rows.length === 10, ratings: rows[0].map((_, rating) => rows.reduce((sum, row) => sum + row[rating], 0)) }); } return out;
}
export const countIn = (decade: Decade, least: Least) => inYear(decade.ratings, least);
export const stormClimb = (file: StormFile, least: Least) => climb(file.years.map((_, i) => file.first + i), file.years.map(year => inYear(year, least)));
export const wrongStorms = (file: StormFile, least: Least, times = TIMES) => wrongYears(file.years.map((_, i) => file.first + i), file.years.map(year => inYear(year, least)), times);
export function stormWords(file: StormFile, least: Least) {
  const all = decades(file), a = countIn(all.find(decade => decade.from === 1950)!, least), b = countIn(all.find(decade => decade.from === 2000)!, least), times = b / a, n = (value: number) => value.toLocaleString("en-US");
  return { a, b, title: times >= 1.9 ? "The record says twice as many" : times > 1.15 ? "The record says more" : times >= 0.85 ? "The record says about the same" : "Now the record says fewer", words: `${n(a)} in the 1950s and ${n(b)} in the 2000s${least ? `, counting those rated ${least} or stronger` : ""}.` };
}
