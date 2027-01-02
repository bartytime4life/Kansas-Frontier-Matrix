// What the Event Observatory opens on. A plain visit opens on a storm people know, loaded and paused;
// an address that asks for anything of its own opens exactly as it did when it was saved.
export type SavedDate = Readonly<{ label: string; start: string; hours: number }>;
/** The evening of May 4, 2007 in Kansas: 8 PM to 2 AM Central is 01:00 to 07:00 UTC on May 5. */
export const GREENSBURG: SavedDate = { label: "Greensburg radar · May 2007", start: "2007-05-05T01:00", hours: 6 };
/** The town the storm is named for, so the radar can be read against a place. */
export const GREENSBURG_PLACE: [number, number] = [-99.2927, 37.6028];
export const SAVED_DATES: readonly SavedDate[] = [
  { label: "Storm tracks & rotation · May 19 2024", start: "2024-05-19T22:00", hours: 6 },
  GREENSBURG,
  { label: "Plains storms · May 2024", start: "2024-05-19T21:00", hours: 6 },
  { label: "Smoke archive · June 2023", start: "2023-06-07T12:00", hours: 6 },
];
const VISIT_ONLY = /^(ref|fbclid|gclid|msclkid|utm_\w+)$/;
/** True for a bare visit. An address with a station, a panel or any other choice keeps opening on today. */
export const opensOnGreensburg = (search: string): boolean => [...new URLSearchParams(search).keys()].every(key => VISIT_ONLY.test(key));
/** The Greensburg evening, whether its six hours or any window that starts with them is loaded. */
export const isGreensburg = (start: string | null | undefined): boolean => Boolean(start?.startsWith(GREENSBURG.start));
/** The caption while nothing is on the map yet: what is opening, or plainly what went wrong. */
export function openingCaption({ start, following, failed, mapFailed }: { start: string; following: boolean; failed: boolean; mapFailed: boolean }): string {
  if (mapFailed) return "The map can’t open here";
  if (failed) return isGreensburg(start) ? "The Greensburg storm didn’t load" : "This date didn’t load";
  if (isGreensburg(start)) return "Opening the Greensburg storm, May 4, 2007…";
  return following ? "Opening today’s records…" : "Opening the saved date…";
}
