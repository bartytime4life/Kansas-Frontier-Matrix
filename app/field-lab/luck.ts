// Dealing records out at random, in a way that comes out the same every time from the same start.
export function dice(seed: number) {
  let state = seed >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle<T extends { length: number; [at: number]: unknown }>(list: T, roll: () => number): T {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)), kept = list[i]; list[i] = list[j]; list[j] = kept; } return list;
}
export const middle = (values: readonly number[]) => { const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1; return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2; };
/** Places from smallest to largest, with ties sharing the place between them. */
export function ranks(values: readonly number[]): number[] {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]), out = new Array<number>(values.length);
  for (let i = 0; i < order.length;) { let end = i; while (end + 1 < order.length && values[order[end + 1]] === values[order[i]]) end++; for (let k = i; k <= end; k++) out[order[k]] = (i + end) / 2; i = end + 1; } return out;
}
const unit = (values: readonly number[]) => { const mean = values.reduce((a, b) => a + b, 0) / values.length, size = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0)); return values.map(value => size ? (value - mean) / size : 0); };
/** How steadily something climbs (1) or falls (-1) through the years. 0 is neither. */
export function climb(years: readonly number[], values: readonly number[]) { const a = unit(ranks(years)), b = unit(ranks(values)); return a.reduce((sum, value, i) => sum + value * b[i], 0); }

export const RUN = 5;
/** The same figure when the years are dealt out in the wrong order. Wet years and busy years come in runs, so they are dealt in
 * runs of five, which keeps luck as strong as it really is. Months hang together for longer, so the Loom asks for longer runs. */
export function wrongYears(years: readonly number[], values: readonly number[], times: number, seed = 1861, run = RUN): number[] {
  const roll = dice(seed), a = unit(ranks(years)), b = unit(ranks(values)), n = values.length, out: number[] = [];
  for (let time = 0; time < times; time++) {
    // The first run starts at a new place each time, so the cuts never fall in the same years.
    const cut = Math.floor(roll() * run), runs: number[][] = []; for (let from = cut ? cut - run : 0; from < n; from += run) { const part: number[] = []; for (let i = Math.max(0, from); i < Math.min(n, from + run); i++) part.push(b[i]); if (part.length) runs.push(part); }
    let sum = 0, at = 0; for (const part of shuffle(runs, roll)) for (const value of part) sum += a[at++] * value; out.push(Math.abs(sum));
  }
  return out;
}
/** What luck passes one time in 20. Asking about several rivers gives luck several chances, so the line moves up with each. */
export const luckReach = (results: readonly number[], asked = 1) => [...results].sort((a, b) => a - b)[Math.min(results.length - 1, Math.floor(results.length * 0.95 ** (1 / asked)))];

/** How finely to sort the grains so that the tallest heap fills about three quarters of the height, whatever the screen. */
export function heapShape(results: readonly number[], width: number, height: number) {
  let best = { bins: 80, across: Math.max(2, Math.round(width / 336)), tall: 0 };
  for (const bins of [80, 64, 50, 40]) { const most = new Array<number>(bins).fill(0); for (const value of results) most[Math.min(bins - 1, Math.floor(value * bins))]++; const deep = Math.max(...most), cell = width / bins; for (let across = 1; across <= 9; across++) { const tall = Math.ceil(deep / across) * cell / across; if (tall <= height * 0.76 && tall > best.tall && cell / across >= 1.9) best = { bins, across, tall }; } }
  return best;
}
