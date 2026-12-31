/** The dot nearest to a touch. */
export function nearestDot(seats, x, y) {
  let best = 0, least = Infinity;
  seats.forEach(([a, b], i) => { const far = (a - x) ** 2 + ((b - y) * 0.6) ** 2; if (far < least) { least = far; best = i; } });
  return best;
}
/** Each calendar year between two dates, and the day it starts in the picture. */
export function yearStarts(from, to) {
  const first = Number(from.slice(0, 4)), many = Number(to.slice(0, 4)) - first + 1;
  return Array.from({ length: many }, (_, i) => ({ text: String(first + i), from: i ? `${first + i}-01-01` : from }));
}
