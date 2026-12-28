// The Seismograph's arithmetic: how many recorded Kansas earthquakes reach each size.
export type Quake = readonly [date: string, size: number, county: number, id: string];
export type QuakeFile = Readonly<{ least: number; source: string; release: string; counties: readonly string[]; quakes: readonly Quake[] }>;
export const FIRST_SIZE = 3.5, NEXT_SIZE = 4, SIZES = [3, 3.5, 4, 4.5] as const;
export const reaching = (file: QuakeFile, size: number) => file.quakes.reduce((count, quake) => count + (quake[1] >= size ? 1 : 0), 0);
export const biggest = (file: QuakeFile) => file.quakes.reduce((best, quake) => quake[1] > best[1] ? quake : best);
/** "about 1 in 13", and plain words at the ends. */
export function rarity(count: number, all: number) { if (!count) return "none"; const each = all / count; return count === all ? "all of them" : each < 1.5 ? "most of them" : `about 1 in ${Math.round(each)}`; }
export const missed = (guess: number, real: number) => Math.abs(guess - real) <= Math.max(2, real * 0.12) ? "very close" : guess > real ? "more than there were" : "fewer than there were";
