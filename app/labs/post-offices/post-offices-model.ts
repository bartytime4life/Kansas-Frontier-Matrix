import table from "./post-offices.json" with { type: "json" };

/** A post office. `county` is its place in the county list, or -1. A closing year of null means the list gives none. `at` is null when its place is not known. */
export type Office = { name: string; county: number; opened: number | null; closed: number | null; at: [number, number] | null };
export const OFFICES: Office[] = (table.offices as [string, number, number, number, number?, number?][]).map(([name, county, opened, closed, x, y]) => ({ name, county, opened: opened || null, closed: closed || null, at: x === undefined ? null : [x, y!] }));
export const OUTSIDE = table.outside, UNDATED = table.undated;
export const DOWNLOAD = "/data/kansas-post-offices/v1/post_offices.csv";
export const FIRST = 1850, LAST = 2000, WAVE = 5;

/** Open at the end of the year. One that opened and closed in the same year is never counted. */
export const openIn = (office: Office, year: number) => office.opened !== null && office.opened <= year && (office.closed === null || office.closed > year);
/** Closed in this year or the four before it. */
export const justClosed = (office: Office, year: number) => office.closed !== null && office.closed <= year && office.closed > year - WAVE;
export const YEARS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);
export const OPEN = YEARS.map(year => OFFICES.filter(office => openIn(office, year)).length);
export const MOST = Math.max(...OPEN), PEAK = FIRST + OPEN.indexOf(MOST);
export const inCounty = (county: number) => OFFICES.filter(office => office.county === county);

/** Round dots as one line of drawing. Offices at the same spot share a dot. */
export const dotsPath = (offices: Office[]) => [...new Set(offices.flatMap(({ at }) => at ? [`M${at[0]} ${at[1]}h0`] : []))].join("");
export const lifeText = ({ opened, closed }: Office) => opened === null ? "Not clear" : closed === null ? `${opened}, no closing year listed` : closed === opened ? `${opened}, closed the same year` : `${opened} to ${closed}`;
/** How long the offices that closed had lasted: how many there are, and the middle one. */
export function lasted(offices: Office[]) {
  const years = offices.flatMap(({ opened, closed }) => opened !== null && closed !== null ? [closed - opened] : []).sort((a, b) => a - b);
  return { closed: years.length, middle: years.length ? years[Math.floor(years.length / 2)] : null, short: years.filter(item => item <= 5).length };
}
