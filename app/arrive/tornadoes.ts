// The tornado paths of one year on the land: what the Storm Prediction Center recorded, as straight lines between the
// reported ends. A tornado with no reported end is a dot, never a line. Pure, apart from the drawing at the end.
/** West to east and north to south for each end, in tenths of the drawing's units; the F or EF rating, or -1 when it isn't known; month and day as 426 for April 26; deaths. */
export type Track = readonly [x1: number, y1: number, x2: number, y2: number, rating: number, day: number, deaths: number];
/** Weak, strong and violent, as the Weather Service groups the ratings, and the ones with no rating. */
export const TRACK_KINDS = [["#fff3b0", "Weak (F0, F1)"], ["#ff9a3c", "Strong (F2, F3)"], ["#ff3d6e", "Violent (F4, F5)"], ["#c9d1dc", "Not rated"]] as const;
/** Not a tornado: a town, drawn on the same sheet as a dot (History's towns). */
export const TOWN = 9, TOWN_DOT = "#ffd98a";
export const trackColor = (rating: number) => rating === TOWN ? TOWN_DOT : TRACK_KINDS[kindOf(rating)][0], trackWidth = (rating: number) => rating === TOWN ? 2.6 : WIDE[Math.max(0, rating)];
/** A dot is this much wider all round than a line of its rating, so it can be found. */
const DOT = 1.3;
const kindOf = (rating: number) => rating < 0 ? 3 : rating < 2 ? 0 : rating < 4 ? 1 : 2, WIDE = [2, 2, 2.8, 3.6, 4.6, 5.8];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const dayWords = (day: number) => `${MONTHS[Math.floor(day / 100) - 1]} ${day % 100}`;
export const isTracks = (value: unknown): value is Readonly<Record<string, readonly Track[]>> => typeof value === "object" && value !== null && Object.values(value).every(list => Array.isArray(list) && list.every(item => Array.isArray(item) && item.length === 7 && item.every(Number.isFinite)));
/** The year's highest rating and the tornadoes that had it, the deadliest first. Null when none was rated. */
export function strongest(tracks: readonly Track[]) {
  const top = Math.max(-1, ...tracks.map(track => track[4])); if (top < 0) return null;
  const those = tracks.filter(track => track[4] === top).sort((a, b) => b[6] - a[6] || a[5] - b[5]); return { rating: top, count: those.length, first: those[0] };
}
/** "114 tornadoes were recorded. The strongest was rated F5, on April 26." Ratings are F before 2007 and EF from then on. */
export function yearWords(year: number, tracks: readonly Track[]) {
  if (!tracks.length) return "No tornado was recorded.";
  const top = strongest(tracks), scale = year < 2007 ? "F" : "EF", many = tracks.length === 1 ? "1 tornado was recorded." : `${tracks.length} tornadoes were recorded.`;
  if (!top) return `${many} None was rated.`;
  return `${many} ${top.count === 1 ? `The strongest was rated ${scale}${top.rating}, on ${dayWords(top.first[5])}.` : `${top.count} were rated ${scale}${top.rating}, the strongest that year.`}`;
}
/** Draws the paths on a sheet laid over the state, weak ones first so a strong one is never hidden. */
export function drawTracks(sheet: HTMLCanvasElement, across: number, tracks: readonly Track[], state: Path2D) {
  const pen = sheet.getContext("2d")!, k = sheet.width / across; pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, sheet.width, sheet.height); pen.setTransform(k, 0, 0, k, 0, 0); pen.lineCap = "round"; pen.globalAlpha = 1;
  const ordered = [...tracks].sort((a, b) => a[4] - b[4]), /* A canvas strokes nothing for a line with no length, so a dot is filled as a circle of the line's width. */ line = ([x1, y1, x2, y2]: Track) => { pen.beginPath(); if (x1 === x2 && y1 === y2) { pen.arc(x1 / 10, y1 / 10, pen.lineWidth / 2 + DOT, 0, Math.PI * 2); pen.fillStyle = pen.strokeStyle; pen.fill(); return; } pen.moveTo(x1 / 10, y1 / 10); pen.lineTo(x2 / 10, y2 / 10); pen.stroke(); };
  for (const dark of [true, false]) for (const track of ordered) { const width = trackWidth(track[4]); pen.strokeStyle = dark ? "#0b1220" : trackColor(track[4]); pen.lineWidth = dark ? width + 1.6 : width; line(track); }
  pen.globalCompositeOperation = "destination-in"; pen.fill(state); pen.globalCompositeOperation = "source-over";
}
export { kindOf as trackKind };
