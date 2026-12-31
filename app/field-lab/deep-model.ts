// The deep hole: the nearest oil or gas hole that went further down than the water well. Most of these records give a depth
// and nothing about the rock, so most of the column is plain rock with those words beside it. Pure functions.
import { capital, plainFeet, away, specials, type DrillLog, type Layer, type Rgb } from "./drill-model";
import { rockName } from "./rock-names";
import { milesBetween } from "../light-table-model";

/** What the state's record says the hole was. Never a guess: a code we do not know is "a hole", and its code is in the download. */
export const HOLE_KINDS = ["oil", "gas", "oil and gas", "dry", "injection", "other", "coal gas"] as const;
export type HoleKind = typeof HOLE_KINDS[number];
export type DeepHole = Readonly<{ id: string; lon: number; lat: number; year: number | null; depth: number; kind: HoleKind; plugged: boolean; code: string; link: string; /** Named rock, from the top down: where each begins, and where it ends when the record says so (0 when it does not). */ tops: readonly (readonly [key: string, top: number, base: number])[] }>;
export type FoundDeep = Readonly<{ hole: DeepHole; log: DrillLog; miles: number }>;

export const UNWRITTEN = "Nobody wrote down the rock here";
const BARE: Rgb = [0.36, 0.35, 0.34], GRAY = { second: null, secondColor: [0, 0, 0] as Rgb, hard: 1.6 };
/** The hole as a column. A name runs to where the record says it ends, or else to the next name, fading, because nobody wrote down where it stops. Salt and coal with both
 * ends on record are drawn as salt and coal. Every other name is plain color: a name is not a look at the rock. */
export function deepLog(hole: DeepHole): DrillLog {
  const layers: Layer[] = [], bare = (top: number, bottom: number) => { if (bottom > top + 0.05) layers.push({ ...GRAY, top, bottom, words: UNWRITTEN, ground: "unclear", color: BARE, bare: true }); };
  const tops = hole.tops.filter(([, top], i, all) => top >= 0 && top < hole.depth && (!i || top > all[i - 1][1])); let end = 0;
  tops.forEach(([key, top, base], i) => {
    const rock = rockName(key), next = tops[i + 1]?.[1] ?? hole.depth, known = base > top && base <= next, bottom = known ? base : next; bare(end, top); end = bottom;
    const drawn = known && (rock.coal || rock.salt), rare = rock.coal ? { rare: "coal" as const } : rock.salt ? { rare: "salt" as const } : {};
    layers.push({ ...GRAY, top, bottom, words: rock.name, plain: rock.plain, ground: !drawn ? "unclear" : rock.coal ? "coal" : "gypsum", color: rock.color, ...rare, ...(drawn ? {} : { bare: true }), ...(known ? {} : { open: true }) });
  });
  bare(end, hole.depth);
  return { id: hole.id, lon: hole.lon, lat: hole.lat, year: hole.year, gps: false, link: hole.link, depth: hole.depth, layers, written: tops.length };
}
/** The closest hole to a spot that is deeper than this many feet, with at least this many named rocks. Ties go to the deeper hole, then by record number. */
export function nearestDeep(holes: readonly DeepHole[], [lon, lat]: readonly [number, number], deeper: number, names = 0): FoundDeep | null {
  let best: { hole: DeepHole; miles: number } | null = null;
  for (const hole of holes) { if (hole.depth <= deeper || hole.tops.length < names) continue; const miles = milesBetween(lon, lat, hole.lon, hole.lat); if (!best || miles < best.miles - 1e-6 || (Math.abs(miles - best.miles) <= 1e-6 && (hole.depth > best.hole.depth || (hole.depth === best.hole.depth && hole.id < best.hole.id)))) best = { hole, miles }; }
  return best && { ...best, log: deepLog(best.hole) };
}

// ---- The long view ----
/** How many feet the screen holds before anyone knows the answer. It is the same for every place, so it gives nothing away. */
export const LONG_VIEW = 7000;
export const GUESS_STEP = 100;
export const guessFeet = (feet: number) => Math.max(GUESS_STEP, Math.min(LONG_VIEW, Math.round(feet / GUESS_STEP) * GUESS_STEP));

// ---- The words ----
const KIND: Record<HoleKind, string> = { oil: "an oil well", gas: "a gas well", "oil and gas": "an oil and gas well", dry: "a dry hole: they found no oil or gas worth pumping", injection: "a well for putting water or gas back underground", "coal gas": "a well that draws gas out of coal", other: "a hole drilled in the search for oil and gas" };
export const kindWords = ({ kind, plugged }: Pick<DeepHole, "kind" | "plugged">) => `${KIND[kind]}${plugged ? kind === "dry" ? ", and they plugged it" : ", now plugged" : ""}`;
export const kindName = ({ kind }: Pick<DeepHole, "kind">) => ({ oil: "Oil well", gas: "Gas well", "oil and gas": "Oil and gas well", dry: "Dry hole", injection: "Injection well", "coal gas": "Coal gas well", other: "Deep hole" })[kind];
export const times = (deep: number, shallow: number) => { const many = deep / shallow; return many >= 10 ? Math.round(many) : Math.round(many * 2) / 2; };
/** The rare layer first, by the same rule as the water well: "It went through 280 feet of salt, starting 1,100 feet down." */
export function deepSpecial(log: DrillLog) {
  const all = specials(log); if (!all.length) return ""; const { kind, index, top, bottom } = all[0], same = all.filter(item => item.kind === kind).length;
  if (kind === "coal") return same === 1 ? `This hole met coal ${plainFeet(top)} down. ` : `This hole met ${same} beds of coal, the first ${plainFeet(top)} down. `;
  return log.layers[index].open ? `This hole met ${kind} ${plainFeet(top)} down. ` : `This hole went through ${plainFeet(bottom - top)} of ${kind}, starting ${plainFeet(top)} down. `;
}
export const layerFeet = (layer: Layer) => layer.open ? `starts at ${plainFeet(layer.top)}` : `${plainFeet(layer.top).replace(/ f.*/, "")} to ${plainFeet(layer.bottom)}`;
export function deepFinding({ hole, log }: Pick<FoundDeep, "hole" | "log">, shallow: number) {
  const special = deepSpecial(log), start = special ? `${special}It` : "This hole";
  const many = times(hole.depth, shallow); return many >= 2 ? `${start} goes down ${plainFeet(hole.depth)}, ${Number.isInteger(many) ? many.toLocaleString("en-US") : many.toFixed(1)} times as deep as the water well.` : `${start} goes down ${plainFeet(hole.depth)}, a little deeper than the water well.`;
}
export const guessWords = (guess: number, depth: number) => { const off = Math.abs(guess - depth); return off < Math.max(150, depth * 0.05) ? `You guessed ${plainFeet(guess)}. That is very close.` : `You guessed ${plainFeet(guess)}, ${plainFeet(off)} too ${guess > depth ? "deep" : "shallow"}.`; };
export const deepSureness = (hole: DeepHole, miles: number) => `${capital(kindWords(hole))}${hole.year ? `, drilled in ${hole.year}` : ". The record gives no year"}. It is a different hole, ${away(miles)} from the water well. Its place is as the state recorded it, and can be approximate.`;
