// The county arrival without its 3D: the seven seconds, how tall a figure stands, and where the camera is.
// The page, the 3D scene, the flat drawing and the tests all read the same numbers from here.
import { FROM_OPENING, OPENING_PICTURE } from "../arrive-model";

export type FactLight = "people" | "crops" | "water" | "sky" | "land";
export type CountyFact = Readonly<{
  name: string; kind: "rank" | "first" | "river" | "borders"; light: FactLight; value: number; show: string; unit: string; year: number | string | null;
  sentence: string; figure?: string; group?: string; rank?: number; end?: "high" | "low"; of?: number;
  /** For a river: its gauge, where it stands as longitude and latitude, and the mean flow of every year from `from`, null where the year wasn't measured in full. */
  site?: string; river?: string; at?: readonly number[]; from?: number; /** For redrawn borders: when the county was made, and then every change, in years. */ changes?: readonly number[]; flows?: readonly (number | null)[];
  source: Readonly<{ label: string; file: string; section: string | null; href?: string }>;
}>;
export type Figure = Readonly<{ unit: string; year: number | string | null; caption: string; of: number; values: readonly (number | null)[]; gone?: readonly number[] }>;

/** Seconds. The line-up runs from `wave` to `fall`; the county lifts from `lift` and is still at `end`. */
export const BEATS = { wave: 1, own: 3, held: 3.6, ownDone: 3.75, fall: 4.35, lift: 5.05, end: 7.1 } as const;
export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const eased = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
export const brake = (t: number) => 1 - (1 - clamp(t)) ** 4;
/** Rises past its mark a little and settles, like something with weight. */
export const settle = (t: number) => { const x = clamp(t); return x === 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(x * 7.5); };

/** Height in scene units of every county, on one straight scale. Where all figures are close together the columns
 * start just below the lowest one, and `floor` is that starting figure so the page can say so. */
export function columnHeights(values: readonly (number | null)[], own: number, end: "high" | "low"): { heights: (number | null)[]; floor: number; perUnit: number } {
  const real = values.filter((value): value is number => value !== null), low = Math.min(...real), high = Math.max(...real), mine = values[own] ?? low;
  if (low > high * 0.4) {
    const step = 10 ** Math.floor(Math.log10(high - low)), floor = Math.floor((low - (high - low) * 0.08) / step) * step, perUnit = 170 / (high - floor);
    return { heights: values.map(value => value === null ? null : (value - floor) * perUnit), floor, perUnit };
  }
  // The smallest county sets the scale when it is the subject, so its neighbors stand over it and the largest leave the sky.
  const perUnit = end === "low" && mine > 0 ? 9 / mine : 230 / high;
  return { heights: values.map(value => value === null ? null : value * perUnit), floor: 0, perUnit };
}

/** When each county starts to rise: the line of light crosses from the west, and the visitor's county waits for last. */
export const riseStart = (share: number, own: boolean) => own ? BEATS.own : BEATS.wave + share * (BEATS.own - BEATS.wave - 0.35);
export const grown = (seconds: number, share: number, own: boolean) => settle((seconds - riseStart(share, own)) / (own ? BEATS.ownDone - BEATS.own : 0.75)) * (1 - eased((seconds - BEATS.fall) / 0.42));
/** The number beside the name runs up with the column, and is exact as soon as the column stops. */
export const counted = (seconds: number) => eased((seconds - BEATS.own) / (BEATS.ownDone - BEATS.own));

/** The county lifts in about two seconds: the full rise on the Light Table, played faster and starting with its border
 * already lit. It is up in the first half second, and the line of light has the rest of the time to climb it. */
export const liftTime = (seconds: number) => { const t = clamp((seconds - BEATS.lift) / (BEATS.end - BEATS.lift)); return seconds < BEATS.lift ? 1.69 : t < 0.2 ? 1.7 + 8 * t : 3.3 + 6.6 * (t - 0.2); };
/** The year on screen while the old borders play: steadily through the years they moved, then quickly to today. For a
 * county that was redrawn, those are the years of its own changes. */
export const eraYear = (seconds: number, { changes }: Pick<CountyFact, "changes"> = {}) => { const [from, to] = changes ? [changes[0] - 0.4, changes.at(-1)! + 1] : [1854.45, 1893], t = (seconds - 0.9) / (BEATS.fall - 1.05); return t < 0.86 ? from + (to - from) * clamp(t / 0.86) : to + (2026 - to) * clamp((t - 0.86) / 0.14); };
/** How many times the county had been redrawn by then, as words. */
export const redrawnBy = (year: number, changes: readonly number[] = []) => { const done = changes.slice(1).filter(change => change <= year).length; return done ? `${done} ${done === 1 ? "change" : "changes"}` : ""; };

/** How much of a first census has been counted: one by one at first, then faster. */
export const counting = (seconds: number) => clamp((seconds - BEATS.wave) / (BEATS.held - BEATS.wave)) ** 1.6;
/** Writes another county's figure the way this county's own is written: the same decimals, unit sign and scale. */
export function shownLike(show: string, value: number) {
  const digits = show.split(".")[1]?.match(/^\d+/)?.[0].length ?? 0, tail = show.replace(/^-?[\d.,]+/, "");
  return (/million/.test(tail) ? value / 1e6 : value).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + tail;
}

/** One moment of a river's record: every measured year in turn, then the leanest year, then the fullest beside it. A
 * river that has run dry ends on a dry year instead. `share` is that year's water against the fullest year. */
export function riverMoment(seconds: number, { flows = [], from = 0 }: Pick<CountyFact, "flows" | "from">): { year: number; share: number; known: boolean; note: string } {
  const real = flows.filter((flow): flow is number => flow !== null), high = Math.max(...real), low = Math.min(...real), fullest = flows.indexOf(high), leanest = flows.indexOf(low);
  const [then, last] = low === 0 ? [fullest, leanest] : [leanest, fullest], words = (i: number) => i === fullest ? "the fullest year" : low === 0 ? "no water all year" : "the leanest year", part = (i: number) => (flows[i] ?? 0) / high;
  const run = (seconds - 0.8) / 2.1;
  if (run < 1) { const at = clamp(run) * (flows.length - 1), i = Math.floor(at), next = Math.min(flows.length - 1, i + 1), t = eased(at - i), missing = flows[i] === null || flows[next] === null;
    // No water is drawn on the way into or out of a year nobody measured: the gauge says nothing about it.
    return { year: from + Math.round(at), share: missing ? part(Math.round(at)) : part(i) + (part(next) - part(i)) * t, known: flows[Math.round(at)] !== null, note: flows[Math.round(at)] === null ? "not measured" : "" }; }
  const t = eased((seconds - 3.4) / 0.4), start = eased((run - 1) * 8), end = flows.length - 1, first = part(end) + (part(then) - part(end)) * start;
  return t > 0.5 ? { year: from + last, share: part(then) + (part(last) - part(then)) * t, known: true, note: words(last) } : { year: from + then, share: t ? part(then) + (part(last) - part(then)) * t : first, known: true, note: words(then) };
}

/** Which counties have already arrived during this visit, and the county the opening view just flew to. */
export const ARRIVED_KEY = "kfm-arrived";
/** The arrival plays once per county in a visit, never when the address points to a section, and never for someone who
 * asked for less motion or to save data. Everyone else sees the finished picture at once. Kept free of anything outside
 * itself, because the page also runs its text before the first paint. */
export function isFirstVisit(fips: string, key: string) {
  try {
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    return !location.hash && !saving && !matchMedia("(prefers-reduced-motion: reduce)").matches && !(sessionStorage.getItem(key) ?? "").includes(fips);
  } catch { return false; }
}
/** The opening's last picture, when it was of this county. */
export function openingPicture(fips: string, from: string, picture: string) { try { return sessionStorage.getItem(from) === fips ? sessionStorage.getItem(picture) || null : null; } catch { return null; } }
/** Runs before the page is drawn, so a first visit never flashes the finished picture. */
export const FIRST_VISIT = (fips: string) => `(function(){var e=document.getElementById("county-arrival"),p;if(!(${isFirstVisit.toString()})("${fips}","${ARRIVED_KEY}"))return;e.dataset.first="true";p=(${openingPicture.toString()})("${fips}","${FROM_OPENING}","${OPENING_PICTURE}");if(p){e.dataset.opening="true";e.style.setProperty("--start","url("+p+")")}})()`;
