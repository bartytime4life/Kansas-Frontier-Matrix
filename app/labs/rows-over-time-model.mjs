/** Where the labels under a run of dates go: years when there is more than one, months otherwise. */
export function dateMarks(dates, width) {
  const years = new Set(dates.map(date => date.slice(0, 4))).size > 1, cut = years ? 4 : 7, starts = [];
  dates.forEach((date, i) => { if (!i || date.slice(0, cut) !== dates[i - 1].slice(0, cut)) starts.push({ i, text: years ? date.slice(0, 4) : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(date.slice(5, 7)) - 1] }); });
  const every = Math.max(1, Math.ceil(starts.length / Math.max(1, Math.floor(width / 46))));
  if (starts.length === 1) return dates.flatMap((date, i) => i % Math.ceil(dates.length / 5) ? [] : [{ i, text: String(Number(date.slice(8))) }]);
  return starts.filter((_, i) => i % every === 0);
}
/** Which date is under a touch. */
export const dateUnder = (from, width, many) => Math.max(0, Math.min(many - 1, Math.floor((from / width) * many)));
/** Where the arrow keys lead. Page Up and Page Down go a long step. Null for any other key. */
export function dateAfterKey(key, at, many) {
  const far = Math.max(2, Math.round(many / 12)), to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, PageUp: at + far, PageDown: at - far, Home: 0, End: many - 1 }[key];
  return to === undefined ? null : Math.max(0, Math.min(many - 1, to));
}
