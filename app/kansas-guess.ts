// The rules of Kansas Guess (/kansas-guess): which county each day has, how far off a guess is, and what is kept.
// The page builds the counties from the released county history; nothing here is typed by hand.
import { distanceKm } from "./growing-degree-days";

export type GuessCounty = Readonly<{
  fips: string; name: string; slug: string; center: readonly [number, number];
  /** The statewide map outline and number position, and the larger drawing used as the shape clue. */
  path: string; label: readonly [number, number]; shape: string; frame: string;
  /** Census counts, 1860 to 2020; null where the source has none. */
  people: readonly (readonly [year: number, people: number | null])[];
  created: string; largest: string | null;
}>;
export type ClueKind = "people" | "shape";
export type Puzzle = Readonly<{ fips: string; clue: ClueKind }>;

export const MAX_GUESSES = 6;
/** Misses before the other clue appears, and before the founding year and largest city do. */
export const SECOND_CLUE_AFTER = 2, LAST_CLUE_AFTER = 4;
/** Puzzle No. 1. Changing this or the order below changes every past and future answer. */
export const FIRST_DAY = "2026-12-22";
const DAY_MS = 86_400_000, SEED = 1861;

/** Every visitor gets the same puzzle on the same Kansas (Central Time) date. */
export const kansasDay = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
export const puzzleNumber = (day: string) => Math.round((Date.parse(day) - Date.parse(FIRST_DAY)) / DAY_MS) + 1;

/** A fixed shuffle, the same in every browser. */
export function puzzleOrder(fips: readonly string[]): string[] {
  const order = [...fips].sort();
  let state = SEED;
  for (let i = order.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    const j = Math.floor(state / 2 ** 32 * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Clues alternate by day. With 105 counties, an odd number, a county that comes round again brings its other clue. */
export function dailyPuzzle(order: readonly string[], number: number): Puzzle {
  const index = (((number - 1) % order.length) + order.length) % order.length;
  return { fips: order[index], clue: number % 2 ? "people" : "shape" };
}

const COMPASS = [["north", "⬆️"], ["northeast", "↗️"], ["east", "➡️"], ["southeast", "↘️"], ["south", "⬇️"], ["southwest", "↙️"], ["west", "⬅️"], ["northwest", "↖️"]] as const;
/** Which way to go, as one of eight compass bearings: 0 is north, 90 is east. */
export function bearing(guess: GuessCounty, answer: GuessCounty) {
  const [lon1, lat1] = guess.center, [lon2, lat2] = answer.center;
  const east = (lon2 - lon1) * Math.cos((lat1 + lat2) / 2 * Math.PI / 180), north = lat2 - lat1;
  return (Math.round(Math.atan2(east, north) / (Math.PI / 4)) + 8) % 8 * 45;
}
/** How far, and which way, from the middle of the guessed county to the middle of the answer. */
export function hint(guess: GuessCounty, answer: GuessCounty) {
  const [lon1, lat1] = guess.center, [lon2, lat2] = answer.center;
  const [direction, arrow] = COMPASS[bearing(guess, answer) / 45];
  return { miles: Math.round(distanceKm(lon1, lat1, lon2, lat2) / 1.609344), direction, arrow };
}

export const solved = (guesses: readonly string[], answer: string) => guesses.includes(answer);
export const finished = (guesses: readonly string[], answer: string) => solved(guesses, answer) || guesses.length >= MAX_GUESSES;

/** Guesses by puzzle number, kept in this browser only. */
export type GuessLog = Readonly<Record<string, readonly string[]>>;
export const STORAGE_KEY = "kfm-kansas-guess-v1";
export function parseLog(raw: string | null): GuessLog {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([number, guesses]) => /^\d+$/.test(number) && Array.isArray(guesses) && guesses.length <= MAX_GUESSES && guesses.every(fips => /^20\d{3}$/.test(fips))));
  } catch { return {}; }
}

/**
 * A square view box around one outline. The county drawings share a scale with the county's earlier boundaries, which were
 * sometimes far larger, so today's outline can be a small mark in one corner. Paths hold only absolute M, L and Z.
 */
export function shapeFrame(path: string) {
  const points = path.match(/-?[\d.]+/g)!.map(Number), xs = points.filter((_, i) => i % 2 === 0), ys = points.filter((_, i) => i % 2 === 1);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const size = Math.max(right - left, bottom - top) * 1.08;
  return [(left + right - size) / 2, (top + bottom - size) / 2, size, size].map(value => Math.round(value * 10) / 10).join(" ");
}

/** Finished puzzles, how many were solved, and days solved in a row up to today (or yesterday, while today is open). */
export function guessStats(log: GuessLog, order: readonly string[], today: number) {
  const answer = (number: number) => dailyPuzzle(order, number).fips;
  const won = (number: number) => solved(log[number] ?? [], answer(number));
  const done = Object.keys(log).map(Number).filter(number => finished(log[number], answer(number)));
  let streak = 0;
  for (let number = finished(log[today] ?? [], answer(today)) ? today : today - 1; won(number); number--) streak++;
  return { played: done.length, won: done.filter(won).length, streak };
}

/** The text a visitor can share. It does not name the county or any guess. */
export function shareText(number: number, guesses: readonly GuessCounty[], answer: GuessCounty, url: string) {
  const right = guesses.some(guess => guess.fips === answer.fips);
  const marks = guesses.map(guess => guess.fips === answer.fips ? "🌻" : hint(guess, answer).arrow).join("");
  return `Kansas Guess No. ${number}: ${right ? guesses.length : "X"}/${MAX_GUESSES}\n${marks}\n${url}`;
}
