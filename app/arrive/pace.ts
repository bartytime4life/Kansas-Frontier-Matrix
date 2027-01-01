// How long each year stays while the years play. Pure, so it can be tested on its own.

/** Counties may turn from dark to bright and back, so a color never changes more than three times a second. */
export const QUICKEST = 334;
const WHOLE = 22_000, SLOWEST = 900;
/** Milliseconds until the next year. A gap between two records lasts longer than one year does, as the ten years between two censuses. */
export function paceOf(years: readonly number[], at: number, calm: boolean): number {
  const own = calm ? SLOWEST : Math.min(SLOWEST, Math.max(QUICKEST, WHOLE / Math.max(1, years.length - 1)));
  return own * Math.min(3, Math.max(1, (years[at + 1] ?? years[at]) - years[at]));
}
