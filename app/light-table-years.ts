// Kansas through the years on the Light Table: 1910 to LAST_YEAR in about a minute. Every year shows only what was counted,
// measured or recorded that year. A gap stays dark, and nothing is carried over from another year. The play slows down at
// the years of the site's own history stories, so each can be read and its place seen.
import type { Quake } from "./light-table-model";

export type TownYears = Readonly<{ format: string; years: readonly number[]; places: readonly (readonly [lon: number, lat: number, name: string, counts: readonly (number | null)[]])[] }>;
export type WellYears = Readonly<{ format: string; first: number; last: number; wells: readonly (readonly [lon: number, lat: number, site: string, start: number, tenths: readonly (number | null)[]])[] }>;
export type Years = Readonly<{ towns: TownYears; wells: WellYears }>;

/** 1910 is the first census with a count for most of these towns. */
export const FIRST_YEAR = 1910, LAST_YEAR = 2025;
/** Small earthquakes were often missed before more instruments arrived in 2014, so only these are compared over time. */
export const FAIR_MAGNITUDE = 2.5;
/** The history stories since 1910 (app/kansas-stories.ts), by the year each happened. */
export const STORY_YEARS = [1935, 1951, 1954, 1958, 2007] as const;
/** How long the play stays in a story's year. */
export const STORY_SECONDS = 4.4;
/** Seconds into the play without its stories, and the year it has reached. The end of 2025 is 2025.99. */
const PACE: readonly (readonly [number, number])[] = [[1, 1910], [9, 1960], [11.4, 1961], [18.6, 2012], [20, 2014], [27, 2019], [30, LAST_YEAR + 0.99]];
const PLAIN_SECONDS = 34;
const along = (path: readonly (readonly [number, number])[], from: 0 | 1, value: number) => {
  const to = 1 - from as 0 | 1; if (value <= path[0][from]) return path[0][to]; const i = path.findIndex(stop => stop[from] >= value); if (i < 0) return path.at(-1)![to];
  const a = path[i - 1], b = path[i]; return a[to] + ((value - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
};
/** Seconds into the play, and into the play without its stories. */
const SLOWED: readonly (readonly [number, number])[] = (() => {
  const stops: [number, number][] = [[0, 0]];
  for (const year of STORY_YEARS) { const from = along(PACE, 1, year), to = along(PACE, 1, year + 0.99), [played, plain] = stops.at(-1)!, starts = played + from - plain; stops.push([starts, from], [starts + STORY_SECONDS, to]); }
  const [played, plain] = stops.at(-1)!; return [...stops, [played + PLAIN_SECONDS - plain, PLAIN_SECONDS]];
})();
export const PLAY_SECONDS = SLOWED.at(-1)![0];
/** The same moment counted without the time spent on stories, and back. */
export const plainAt = (seconds: number) => along(SLOWED, 0, seconds);
export const playedAt = (plain: number) => along(SLOWED, 1, plain);
export const yearAt = (seconds: number) => along(PACE, 0, plainAt(seconds));
export const secondsAt = (year: number) => playedAt(along(PACE, 1, year));
/** When the play is in a story's year: where it starts and ends, in seconds. */
export const storySpan = (year: number): readonly [number, number] => { const from = secondsAt(year); return [from, from + STORY_SECONDS]; };

export type TableStory = Readonly<{ id: string; year: number; when: string; title: string; towns: readonly string[]; fips: readonly string[] }>;

export const censusOf = (towns: TownYears, year: number) => towns.years.findLastIndex(value => value <= year);
/** A well's depth in feet in one winter, or null when nobody measured it. */
export const depthIn = ([, , , start, tenths]: WellYears["wells"][number], first: number, winter: number): number | null => { const value = tenths[winter - first - start]; return value === undefined || value === null ? null : value / 10; };
/** The moment of an earthquake as a year with its fraction. */
export const momentOf = (quake: Pick<Quake, 4>) => { const [year, month, day] = quake[4].split("-").map(Number); return year + (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000 / 366; };

const number = (value: number) => value.toLocaleString("en-US");
/** What one year on the screen is showing, in words. */
export function yearWords(year: number, { towns, wells }: Years, quakes: readonly Quake[]): { words: string; note: string } {
  if (year < wells.first) { const at = censusOf(towns, year), counted = towns.places.filter(place => place[3][at] !== null).length; return { words: `${number(counted)} towns counted in the ${towns.years[at]} census`, note: "" }; }
  const measured = year <= wells.last ? wells.wells.filter(well => depthIn(well, wells.first, year) !== null).length : 0;
  if (year < 2014) return { words: `${number(measured)} wells measured in winter ${year}`, note: "Each thread reaches down to the water." };
  const shook = quakes.filter(quake => quake[3] >= FAIR_MAGNITUDE && quake[4].startsWith(`${year}-`)).length;
  return { words: `${number(shook)} earthquake${shook === 1 ? "" : "s"} of magnitude ${FAIR_MAGNITUDE} or more in ${year}`, note: year > wells.last ? `The wells stay at winter ${wells.last}, the last one on record.` : "" };
}
