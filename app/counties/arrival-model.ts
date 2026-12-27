// The county arrival without its 3D: the seven seconds, how tall a figure stands, and where the camera is.
// The page, the 3D scene, the flat drawing and the tests all read the same numbers from here.
export type FactLight = "people" | "crops" | "water" | "sky" | "land";
export type CountyFact = Readonly<{
  name: string; kind: "rank" | "first" | "river" | "borders"; light: FactLight; value: number; show: string; unit: string; year: number | string | null;
  sentence: string; figure?: string; rank?: number; end?: "high" | "low"; of?: number; site?: string;
  source: Readonly<{ label: string; file: string; section: string | null; href?: string }>;
}>;
export type Figure = Readonly<{ unit: string; year: number | string | null; caption: string; of: number; values: readonly (number | null)[]; gone?: readonly number[] }>;

/** Seconds. The line-up runs from `wave` to `fall`; the county lifts from `lift` and is still at `end`. */
export const BEATS = { wave: 1, own: 3, ownDone: 3.75, fall: 4.35, lift: 5.05, end: 7.1 } as const;
export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const eased = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
export const brake = (t: number) => 1 - (1 - clamp(t)) ** 4;
/** Rises past its mark a little and settles, like something with weight. */
export const settle = (t: number) => { const x = clamp(t); return x === 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(x * 7.5); };

/** Height in scene units of every county, on one straight scale. Where all figures are close together the columns
 * start just below the lowest one, and `floor` is that starting figure so the page can say so. */
export function columnHeights(values: readonly (number | null)[], own: number, end: "high" | "low"): { heights: (number | null)[]; floor: number; perUnit: number; ruler: number; step: number } {
  /** A line on the columns at every round number, about six of them on the county that sets the scale. */
  const lined = (span: number, perUnit: number) => { const rough = span / 6, ten = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 5, 10].map(value => value * ten).find(value => value >= rough)!; return { step, ruler: step * perUnit }; };
  const real = values.filter((value): value is number => value !== null), low = Math.min(...real), high = Math.max(...real), mine = values[own] ?? low;
  if (low > high * 0.4) {
    const step = 10 ** Math.floor(Math.log10(high - low)), floor = Math.floor((low - (high - low) * 0.08) / step) * step, perUnit = 170 / (high - floor);
    return { heights: values.map(value => value === null ? null : (value - floor) * perUnit), floor, perUnit, ...lined(high - floor, perUnit) };
  }
  // The smallest county sets the scale when it is the subject, so its neighbors stand over it and the largest leave the sky.
  const perUnit = end === "low" && mine > 0 ? 9 / mine : 230 / high;
  return { heights: values.map(value => value === null ? null : value * perUnit), floor: 0, perUnit, ...lined(end === "low" ? mine * 12 : high, perUnit) };
}

/** When each county starts to rise: the line of light crosses from the west, and the visitor's county waits for last. */
export const riseStart = (share: number, own: boolean) => own ? BEATS.own : BEATS.wave + share * (BEATS.own - BEATS.wave - 0.35);
export const grown = (seconds: number, share: number, own: boolean) => settle((seconds - riseStart(share, own)) / (own ? BEATS.ownDone - BEATS.own : 0.75)) * (1 - eased((seconds - BEATS.fall) / 0.42));
/** The number beside the name runs up with the column, and is exact as soon as the column stops. */
export const counted = (seconds: number) => eased((seconds - BEATS.own) / (BEATS.ownDone - BEATS.own));

/** The county lifts in about two seconds: the full rise on the Light Table, played faster and starting with its border
 * already lit. It is up in the first half second, and the line of light has the rest of the time to climb it. */
export const liftTime = (seconds: number) => { const t = clamp((seconds - BEATS.lift) / (BEATS.end - BEATS.lift)); return seconds < BEATS.lift ? 1.69 : t < 0.2 ? 1.7 + 8 * t : 3.3 + 6.6 * (t - 0.2); };
/** The year on screen while the old borders play: steadily through the years they moved, then quickly to today. */
export const eraYear = (seconds: number) => { const t = (seconds - 0.9) / (BEATS.fall - 1.05); return t < 0.86 ? 1854.45 + 38.55 * clamp(t / 0.86) : 1893 + 133 * clamp((t - 0.86) / 0.14); };

/** Which counties have already arrived during this visit, and the county the opening view just flew to. */
export const ARRIVED_KEY = "kfm-arrived", FROM_OPENING_KEY = "kfm-from-opening";
/** The arrival plays once per county in a visit, never when the address points to a section, and never for someone who
 * asked for less motion or to save data. Everyone else sees the finished picture at once. Kept free of anything outside
 * itself, because the page also runs its text before the first paint. */
export function isFirstVisit(fips: string, key: string) {
  try {
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    return !location.hash && !saving && !matchMedia("(prefers-reduced-motion: reduce)").matches && !(sessionStorage.getItem(key) ?? "").includes(fips);
  } catch { return false; }
}
/** Runs before the page is drawn, so a first visit never flashes the finished picture. */
export const FIRST_VISIT = (fips: string) => `if((${isFirstVisit.toString()})("${fips}","${ARRIVED_KEY}"))document.getElementById("county-arrival").dataset.first="true"`;
