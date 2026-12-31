// The Rain Window's arithmetic: 76 harvests against the rain of any run of months. Pure functions, shared by the page and
// the tests, which check them against a second, separate calculation.
export type RainFile = Readonly<{ first: number; last: number; rain: readonly number[]; yields: Readonly<Record<Crop, readonly number[]>> }>;
export const CROPS = ["wheat", "corn"] as const;
export type Crop = typeof CROPS[number];
/** Eighteen months, from the July before the harvest year to its December, numbered 0 to 17. */
export const MONTHS = 18, MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
/** First and last month of the window, both included. */
export type Window = readonly [from: number, to: number];
export const CALENDAR_YEAR: Window = [6, 17];
export const ALL_WINDOWS: readonly Window[] = Array.from({ length: MONTHS }, (_, from) => Array.from({ length: MONTHS - from }, (_, k): Window => [from, from + k])).flat();
export const monthName = (month: number) => MONTH_NAMES[(month + 6) % 12], sameWindow = (a: Window, b: Window) => a[0] === b[0] && a[1] === b[1];

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
/** Takes out the slow change over the years, fitted as a smooth curve, and keeps the average. What is left is each year against its own time. */
export function level(values: readonly number[]): number[] {
  const n = values.length, t = values.map((_, i) => (i - (n - 1) / 2) / n), middle = mean(values), square = t.map(x => x * x), squares = mean(square), bend = square.map(x => x - squares);
  // On evenly spaced years the straight part and the curved part don't overlap, so each is found alone.
  const slope = t.reduce((sum, x, i) => sum + x * values[i], 0) / t.reduce((sum, x) => sum + x * x, 0), curve = bend.reduce((sum, x, i) => sum + x * values[i], 0) / bend.reduce((sum, x) => sum + x * x, 0);
  return values.map((value, i) => value - slope * t[i] - curve * bend[i]).map(value => value + middle - mean(values));
}
/** How closely two lists move together: 0 is no pattern, 1 a perfect line, below 0 the opposite. */
export function matchOf(a: readonly number[], b: readonly number[]) {
  const ma = mean(a), mb = mean(b); let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; } return ab / Math.sqrt(aa * bb);
}
export const rainIn = ({ first, last, rain }: RainFile, [from, to]: Window) => Array.from({ length: last - first + 1 }, (_, year) => { let sum = 0; for (let month = from; month <= to; month++) sum += rain[year * 12 + month]; return sum; });

export type Study = Readonly<{ rain: readonly number[]; harvest: readonly number[]; /** Harvests from driest to wettest. */ order: readonly number[]; match: number; usual: number; dry: number; wet: number; /** Bushels an acre between the wettest third and the driest third. */ gap: number; third: number }>;
export function study(file: RainFile, crop: Crop, window: Window): Study {
  const rain = level(rainIn(file, window)), harvest = level(file.yields[crop]), order = rain.map((_, i) => i).sort((a, b) => rain[a] - rain[b] || a - b), usual = mean(harvest), third = Math.floor(rain.length / 3);
  const dry = mean(order.slice(0, third).map(i => harvest[i])) - usual, wet = mean(order.slice(-third).map(i => harvest[i])) - usual;
  return { rain, harvest, order, match: matchOf(rain, harvest), usual, dry, wet, gap: wet - dry, third };
}

/** The best match luck finds, in either direction, when the harvests are dealt out to the wrong years and every window tried is tried again. */
export function shuffles(file: RainFile, crop: Crop, windows: readonly Window[], times: number, seed = 1866): number[] {
  const unit = (values: readonly number[]) => { const middle = mean(values), size = Math.sqrt(values.reduce((sum, value) => sum + (value - middle) ** 2, 0)); return Float64Array.from(values, value => (value - middle) / size); };
  const rains = windows.map(window => unit(level(rainIn(file, window)))), harvest = unit(level(file.yields[crop])), n = harvest.length, out: number[] = []; let state = seed >>> 0;
  const roll = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let time = 0; time < times; time++) {
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)), kept = harvest[i]; harvest[i] = harvest[j]; harvest[j] = kept; }
    let best = 0; for (const rain of rains) { let sum = 0; for (let i = 0; i < n; i++) sum += rain[i] * harvest[i]; best = Math.max(best, Math.abs(sum)); } out.push(best);
  }
  return out;
}
/** Luck reaches this far or farther only one time in 20. */
export const luckLine = (results: readonly number[]) => [...results].sort((a, b) => a - b)[Math.floor(results.length * 0.95)];

// ---- The words ----
export function windowWords([from, to]: Window) {
  const before = (month: number) => month < 6; if (from === to) return before(from) ? `the ${monthName(from)} before` : monthName(from);
  return before(to) ? `${monthName(from)} to ${monthName(to)} of the year before` : before(from) ? `the ${monthName(from)} before to ${monthName(to)}` : `${monthName(from)} to ${monthName(to)}`;
}
const bushels = (value: number) => { const rounded = Math.round(Math.abs(value)); return `${rounded} ${rounded === 1 ? "bushel" : "bushels"}`; };
export function result(found: Study, crop: Crop, window: Window, luck: number) {
  // Just past luck's reach is only a loose match. The picture must look ordered too before we call it one.
  const size = Math.abs(found.match), clear = size > luck && Math.round(size * 100) >= 45, more = found.gap >= 0 ? "more" : "fewer";
  return {
    clear, title: size <= luck ? "That rain says nothing clear" : !clear ? "That rain says little" : found.match < 0 ? `More rain, less ${crop}` : `The ${crop} follows the rain`,
    words: `With rain from ${windowWords(window)}, the wettest third of years made ${Math.round(Math.abs(found.gap)) ? `about ${bushels(found.gap)} an acre ${more} than` : "about the same as"} the driest third.`,
  };
}
export const againstUsual = (value: number) => Math.round(Math.abs(value)) ? `${bushels(value)} ${value > 0 ? "above" : "below"} usual` : "about usual";
