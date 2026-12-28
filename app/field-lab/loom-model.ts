// The Loom's arithmetic. Two things from one place, matched year by year (or month by month). What drifts slowly comes out
// first, so two lines that both climb for decades don't count as linked. Then each thread runs from its place among one
// thing's highs and lows to its place among the other's.
import { luckReach, ranks, wrongYears } from "./luck";
import { apart, ENOUGH, THINGS } from "./loom-things.mjs";

export type Thing = (typeof THINGS)[number];
export type Record1 = Readonly<{ from: number; values: readonly (number | null)[]; /** Which gauge, well or station. */ at?: string }>;
export type Place = Readonly<{ name: string; area: string; things: Readonly<Record<string, Record1>> }>;
export type Guess = "together" | "opposite" | "none";
export type Thread = Readonly<{ at: number; a: number; b: number; /** What is left once the slow change, or the season, is out. */ aLeft: number; bLeft: number; /** 0 is the lowest and 1 the highest. */ aPlace: number; bPlace: number }>;
export type Weave = Readonly<{ threads: readonly Thread[]; match: number }>;
export const TIMES = 2000, LOOSE = 0.45;
export const thingOf = (id: string) => THINGS.find(thing => thing.id === id);

/** Takes out the best-fitting smooth curve (a quadratic), worked out by least squares on years scaled to -1 to 1. */
export function steady(years: readonly number[], values: readonly number[]): number[] {
  const first = years[0], half = Math.max(1, (years.at(-1)! - first) / 2), t = years.map(year => (year - first) / half - 1), sums = [0, 1, 2, 3, 4].map(power => t.reduce((sum, value) => sum + value ** power, 0));
  const rows = [0, 1, 2].map(i => [sums[i], sums[i + 1], sums[i + 2], values.reduce((sum, value, k) => sum + value * t[k] ** i, 0)]);
  for (let i = 0; i < 3; i++) { const best = [0, 1, 2].slice(i).reduce((a, b) => Math.abs(rows[b][i]) > Math.abs(rows[a][i]) ? b : a, i); [rows[i], rows[best]] = [rows[best], rows[i]]; for (let j = 0; j < 3; j++) if (j !== i) { const by = rows[j][i] / rows[i][i]; for (let k = i; k < 4; k++) rows[j][k] -= by * rows[i][k]; } }
  const [a, b, c] = rows.map((row, i) => row[3] / row[i]); return values.map((value, i) => value - (a + b * t[i] + c * t[i] ** 2));
}
/** Takes out the season: each month is set against the same month of the other years. */
export function outOfSeason(months: readonly number[], values: readonly number[]): number[] {
  const sums = new Map<number, [number, number]>(); months.forEach((month, i) => { const [sum, count] = sums.get(month % 12) ?? [0, 0]; sums.set(month % 12, [sum + values[i], count + 1]); }); return months.map((month, i) => { const [sum, count] = sums.get(month % 12)!; return values[i] - sum / count; });
}
export function weave(place: Place, a: string, b: string): Weave | null {
  const x = place.things[a], y = place.things[b], clock = thingOf(a)?.clock; if (!x || !y || clock !== thingOf(b)?.clock) return null;
  const at: number[] = [], as: number[] = [], bs: number[] = []; x.values.forEach((value, i) => { const other = y.values[x.from + i - y.from]; if (value === null || other === null || other === undefined) return; at.push(x.from + i); as.push(value); bs.push(other); }); if (at.length < ENOUGH) return null;
  // Tidied so that two equal years stay equal after the arithmetic, and share a place.
  const flat = clock === "month" ? outOfSeason : steady, tidy = (value: number) => Math.round(value * 1e8) / 1e8, aLeft = flat(at, as).map(tidy), bLeft = flat(at, bs).map(tidy), aRank = ranks(aLeft), bRank = ranks(bLeft), top = at.length - 1;
  const mean = top / 2; let both = 0, one = 0, two = 0; aRank.forEach((rank, i) => { both += (rank - mean) * (bRank[i] - mean); one += (rank - mean) ** 2; two += (bRank[i] - mean) ** 2; });
  return { threads: at.map((when, i) => ({ at: when, a: as[i], b: bs[i], aLeft: aLeft[i], bLeft: bLeft[i], aPlace: aRank[i] / top, bPlace: bRank[i] / top })), match: one && two ? both / Math.sqrt(one * two) : 0 };
}
/** How many neighbors stay together when the threads are dealt out. A drought lasts many months, so months stay in longer runs. */
export const RUNS = { year: 5, month: 12 } as const;
/** The same match with the second thing's years dealt out wrong, in runs, `TIMES` times over. */
export const wrongWeaves = ({ threads }: Weave, clock: Thing["clock"], times = TIMES) => wrongYears(threads.map(thread => thread.aLeft), threads.map(thread => thread.bLeft), times, 1861, RUNS[clock]);
export const reachFor = luckReach;
/** The things on record here that could go on the loom beside this one. */
export const partners = (place: Place, a: string) => THINGS.filter(thing => place.things[thing.id] && apart(thingOf(a)!, thing) && weave(place, a, thing.id));

/** Whether a place has enough years of both, read from the index so the map can say so before anything is fetched. */
export function hasBoth(pairs: string, a: string, b: string) {
  const [i, j] = [a, b].map(id => THINGS.findIndex(thing => thing.id === id)).sort((x, y) => x - y), at = i * THINGS.length - i * (i + 1) / 2 + j - i - 1; return (parseInt(pairs[at >> 2], 16) >> (3 - at % 4) & 1) === 1;
}
export const isRecorded = (pairs: string, a: string) => THINGS.some(thing => apart(thingOf(a)!, thing) && hasBoth(pairs, a, thing.id));
/** Why two things can't go on the loom together here, or "" when they can. */
export function whyNot(pairs: string, a: Thing, b: Thing) { return a.id === b.id ? "chosen already" : a.clock !== b.clock ? b.clock === "month" ? "by month" : "by year" : !apart(a, b) ? "same records" : !hasBoth(pairs, a.id, b.id) ? "not enough years here" : ""; }

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const when = (clock: Thing["clock"], at: number) => clock === "year" ? String(at) : `${MONTHS[at % 12]} ${2020 + Math.floor(at / 12)}`;
/** A recorded value in words. Wells and drought are kept turned over so that higher always means more; here a well reads as its depth. */
export function told(thing: Thing, value: number) { const unit = value === 1 && thing.unit === "inches" ? "inch" : thing.unit; return `${(thing.id === "well" ? 0 - value : value).toLocaleString("en-US", { minimumFractionDigits: thing.digits, maximumFractionDigits: thing.digits })}${/^(percent|°)/.test(unit) ? unit.replace("percent", "%").replace(/^%.*/, "%") : ` ${unit}`}`; }
export type Finding = Readonly<{ title: string; words: string; answer: Guess; clear: boolean; top: number; above: number }>;
/** The answer in whole years: of the third that stood highest above one thing's own trend (or season), how many had the other
 * above its own? The words say "for their time" because these are not the highest raw figures. */
export function findingOf({ threads, match }: Weave, a: Thing, b: Thing, reach: number): Finding {
  const top = Math.round(threads.length / 3), above = [...threads].sort((x, y) => y.aPlace - x.aPlace).slice(0, top).filter(thread => thread.bLeft > 0).length, clear = Math.abs(match) > reach, answer: Guess = !clear ? "none" : match > 0 ? "together" : "opposite";
  const title = !clear ? "No clear link" : `${match > 0 ? "They rise together" : "One up, the other down"}${Math.abs(match) < LOOSE ? ", loosely" : ""}`;
  return { title, answer, clear, top, above, words: `Of the ${top} ${a.clock}s with the most ${a.short} for ${a.clock === "month" ? "the season" : "their time"}, ${b.short} ${b.many ? "were above their" : "was above its"} ${a.clock === "month" ? "usual for the season" : "own trend"} in ${above === 0 ? "none" : above === top ? "every one" : `${above / top < 0.35 ? "only " : ""}${above}`}.` };
}
