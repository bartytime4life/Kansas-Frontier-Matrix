// The deep hole: the nearest oil or gas hole that went further down than the water well. Most of these records give a depth
// and nothing about the rock, so most of the column is plain rock with those words beside it. Pure functions.
import { capital, plainFeet, away, type DrillLog, type Layer, type Rgb } from "./drill-model";
import { milesBetween } from "../light-table-model";

/** What the state's record says the hole was. Never a guess: a code we do not know is "a hole", and its code is in the download. */
export const HOLE_KINDS = ["oil", "gas", "oil and gas", "dry", "injection", "other"] as const;
export type HoleKind = typeof HOLE_KINDS[number];
export type DeepHole = Readonly<{ id: string; lon: number; lat: number; year: number | null; depth: number; kind: HoleKind; plugged: boolean; code: string; link: string; /** Named rock layers and the depth where each begins, from the top down. */ tops: readonly (readonly [name: string, feet: number])[] }>;
export type FoundDeep = Readonly<{ hole: DeepHole; log: DrillLog; miles: number }>;

export const UNWRITTEN = "Nobody wrote down the rock here";
const BARE: Rgb = [0.36, 0.35, 0.34], NAMED: readonly Rgb[] = [[0.5, 0.45, 0.39], [0.4, 0.4, 0.41]];
/** The hole as a column. A named layer runs to the next name, and is still drawn as plain rock: a name is not a material. */
export function deepLog(hole: DeepHole): DrillLog {
  const bare = (top: number, bottom: number, words: string, color: Rgb): Layer => ({ top, bottom, words, ground: "unclear", second: null, color, secondColor: [0, 0, 0], hard: 1.6, bare: true });
  const tops = hole.tops.filter(([, feet], i, all) => feet >= 0 && feet < hole.depth && (!i || feet > all[i - 1][1])), first = tops[0]?.[1] ?? hole.depth, layers: Layer[] = first > 0 ? [bare(0, first, UNWRITTEN, BARE)] : [];
  tops.forEach(([name, feet], i) => layers.push(bare(feet, tops[i + 1]?.[1] ?? hole.depth, name, NAMED[i % 2])));
  return { id: hole.id, lon: hole.lon, lat: hole.lat, year: hole.year, gps: false, link: hole.link, depth: hole.depth, layers, written: tops.length };
}
/** The closest hole to a spot that is deeper than this many feet. Ties go to the deeper hole, then by record number. */
export function nearestDeep(holes: readonly DeepHole[], [lon, lat]: readonly [number, number], deeper: number): FoundDeep | null {
  let best: { hole: DeepHole; miles: number } | null = null;
  for (const hole of holes) { if (hole.depth <= deeper) continue; const miles = milesBetween(lon, lat, hole.lon, hole.lat); if (!best || miles < best.miles - 1e-6 || (Math.abs(miles - best.miles) <= 1e-6 && (hole.depth > best.hole.depth || (hole.depth === best.hole.depth && hole.id < best.hole.id)))) best = { hole, miles }; }
  return best && { ...best, log: deepLog(best.hole) };
}

// ---- The long view ----
/** How many feet the screen holds before anyone knows the answer. It is the same for every place, so it gives nothing away. */
export const LONG_VIEW = 7000;
export const GUESS_STEP = 100;
export const guessFeet = (feet: number) => Math.max(GUESS_STEP, Math.min(LONG_VIEW, Math.round(feet / GUESS_STEP) * GUESS_STEP));

// ---- The words ----
const KIND: Record<HoleKind, string> = { oil: "an oil well", gas: "a gas well", "oil and gas": "an oil and gas well", dry: "a dry hole: they found no oil or gas worth pumping", injection: "a well for putting fluid back underground", other: "a hole drilled in the search for oil and gas" };
export const kindWords = ({ kind, plugged }: Pick<DeepHole, "kind" | "plugged">) => `${KIND[kind]}${plugged ? kind === "dry" ? ", and they plugged it" : ", now plugged" : ""}`;
export const kindName = ({ kind }: Pick<DeepHole, "kind">) => ({ oil: "Oil well", gas: "Gas well", "oil and gas": "Oil and gas well", dry: "Dry hole", injection: "Injection well", other: "Deep hole" })[kind];
export const times = (deep: number, shallow: number) => { const many = deep / shallow; return many >= 10 ? Math.round(many) : Math.round(many * 2) / 2; };
export function deepFinding(hole: DeepHole, shallow: number) {
  const many = times(hole.depth, shallow); return many >= 2 ? `This hole goes down ${plainFeet(hole.depth)}, ${Number.isInteger(many) ? many.toLocaleString("en-US") : many.toFixed(1)} times as deep as the water well.` : `This hole goes down ${plainFeet(hole.depth)}, a little deeper than the water well.`;
}
export const guessWords = (guess: number, depth: number) => { const off = Math.abs(guess - depth); return off < Math.max(150, depth * 0.05) ? `You guessed ${plainFeet(guess)}. That is very close.` : `You guessed ${plainFeet(guess)}, ${plainFeet(off)} too ${guess > depth ? "deep" : "shallow"}.`; };
export const deepSureness = (hole: DeepHole, miles: number) => `${capital(kindWords(hole))}${hole.year ? `, drilled in ${hole.year}` : ". The record gives no year"}. It is a different hole, ${away(miles)} from where you touched. Its place is as the state recorded it, and can be approximate.`;
