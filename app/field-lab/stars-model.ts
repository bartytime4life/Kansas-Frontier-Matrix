// The Star Count's arithmetic: which stars stand inside a pattern's corners, which of them an eye can split, what a count
// says about the faintest star in view, and when the pattern is up on a dark, moonless evening.
import { horizontalPosition, sunEquatorial } from "../night-sky";
import { moonAltitude, moonIllumination } from "../moon";

const RAD = Math.PI / 180;
export type Star = Readonly<{ ra: number; dec: number; mag: number; bv: number | null }>;
export type PatternId = "orion" | "triangle";
/** The corners go around in order. They are left out of the count. */
export const PATTERNS = {
  orion: { name: "Orion", inside: "inside Orion\u2019s four corner stars", corners: [["Betelgeuse", 88.793, 7.407], ["Bellatrix", 81.283, 6.35], ["Rigel", 78.634, -8.202], ["Saiph", 86.939, -9.67]], lines: [[0, 1], [1, 2], [2, 3], [3, 0]], find: "Look for three stars in a short, straight row. That is Orion\u2019s belt. The four bright stars around it are the corners." },
  triangle: { name: "the Summer Triangle", inside: "inside the Summer Triangle", corners: [["Vega", 279.234, 38.784], ["Deneb", 310.358, 45.28], ["Altair", 297.696, 8.868]], lines: [[0, 1], [1, 2], [2, 0]], find: "Look high up for the three brightest stars. Together they make one huge triangle, wider than two spread hands." },
} as const satisfies Record<PatternId, { name: string; inside: string; corners: readonly (readonly [string, number, number])[]; lines: readonly (readonly [number, number])[]; find: string }>;

type Vec = readonly [number, number, number];
const aim = (ra: number, dec: number): Vec => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apart = (a: Star, b: Star) => Math.acos(Math.min(1, dot(aim(a.ra, a.dec), aim(b.ra, b.dec)))) / RAD;
export const starsOf = (catalog: Readonly<{ stars: readonly (number | null)[] }>): Star[] => Array.from({ length: catalog.stars.length / 4 }, (_, i) => ({ ra: catalog.stars[i * 4]!, dec: catalog.stars[i * 4 + 1]!, mag: catalog.stars[i * 4 + 2]!, bv: catalog.stars[i * 4 + 3] }));

/** Stars closer than this, in degrees, look like one to the eye. */
export const SPLIT = 4 / 60;
/** The stars inside a pattern, brightest first. Stars too close to split are joined, and their light is added. */
export function insideOf(id: PatternId, all: readonly Star[]): Star[] {
  const corners = PATTERNS[id].corners.map(([, ra, dec]) => aim(ra, dec)), middle = middleOf(id), heart = aim(...middle);
  const held = all.filter(star => { const at = aim(star.ra, star.dec); if (dot(at, heart) < 0 || corners.some(corner => dot(corner, at) > Math.cos(0.05 * RAD))) return false; const sides = corners.map((corner, i) => Math.sign(dot(cross(corner, corners[(i + 1) % corners.length]), at))); return sides.every(side => side === sides[0]); }).sort((a, b) => a.mag - b.mag);
  const out: Star[] = [], used = new Set<Star>();
  for (const star of held) {
    if (used.has(star)) continue; const near = held.filter(other => !used.has(other) && apart(star, other) < SPLIT); for (const other of near) used.add(other);
    out.push(near.length > 1 ? { ...star, mag: -2.5 * Math.log10(near.reduce((sum, other) => sum + 10 ** (-0.4 * other.mag), 0)) } : star);
  }
  return out.sort((a, b) => a.mag - b.mag);
}
/** The middle of a pattern, as right ascension and declination. */
export function middleOf(id: PatternId): [number, number] { const sum = PATTERNS[id].corners.map(([, ra, dec]) => aim(ra, dec)).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]), long = Math.hypot(...sum); return [((Math.atan2(sum[1], sum[0]) / RAD) + 360) % 360, Math.asin(sum[2] / long) / RAD]; }
/** A star's place on a flat picture with the pattern's middle at the center, in degrees: right is west, down is south. */
export function flat([ra0, dec0]: readonly [number, number], ra: number, dec: number): [number, number] | null {
  const o = (ra - ra0) * RAD, d = dec * RAD, d0 = dec0 * RAD, depth = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(o); if (depth < 0.25) return null;
  return [-(Math.cos(d) * Math.sin(o)) / depth / RAD, -(Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(o)) / depth / RAD];
}

export type Count = Readonly<{ date: string; pattern: PatternId; seen: number }>;
export const isCount = (item: unknown): item is Count => { const { date, pattern, seen } = (item ?? {}) as Partial<Count>; return typeof date === "string" && /^20\d\d-\d\d-\d\d$/.test(date) && (pattern === "orion" || pattern === "triangle") && Number.isInteger(seen) && seen! >= 0 && seen! <= 99; };
/** The catalog stops at stars of this magnitude. Larger numbers are fainter. */
export const FAINTEST = 5.5;
/** What a count says: the faintest star in view, as a range between the last star counted and the next one. */
export function limitOf(stars: readonly Star[], seen: number): Readonly<{ from: number; to: number; beyond: boolean }> {
  if (seen >= stars.length) return { from: stars.at(-1)!.mag, to: FAINTEST, beyond: true }; return { from: seen ? stars[seen - 1].mag : stars[0].mag - 1, to: stars[seen].mag, beyond: false };
}
/** The middle of several counts, rounded to a whole star. */
export const middleCount = (counts: readonly Count[]) => { const list = counts.map(item => item.seen).sort((a, b) => a - b), half = list.length / 2; return Math.round((list[Math.floor(half - 0.5)] + list[Math.ceil(half - 0.5)]) / 2); };

// ---- When to look ----
export type Window = Readonly<{ from: number; to: number; best: number; pattern: PatternId }>;
const STEP = 10 * 60_000, HOUR = 3_600_000;
/** Dark enough for the faintest stars (the sun 15 degrees down), no bright moon, and the pattern well clear of the ground. */
export function goodAt(ms: number, id: PatternId, lon: number, lat: number) {
  const sun = sunEquatorial(ms); if (horizontalPosition(sun.ra, sun.dec, ms, lon, lat).altitude > -15) return false;
  if (moonIllumination(ms).fraction > 0.12 && moonAltitude(ms, lat, lon).altitude > -1) return false;
  return horizontalPosition(...middleOf(id), ms, lon, lat).altitude >= 32;
}
/** That evening's stretch of good sky, from dusk to 11:30 at night by local time, or null. `evening` is the local day's noon. */
export function eveningOf(evening: number, id: PatternId, lon: number, lat: number): Window | null {
  let from = 0, to = 0; for (let ms = evening + 4 * HOUR; ms <= evening + 11.5 * HOUR; ms += STEP) { if (goodAt(ms, id, lon, lat)) { if (!from) from = ms; to = ms; } else if (from) break; }
  // Less than half an hour isn't worth walking out for.
  if (to - from < 3 * STEP) return null; const high = (ms: number) => horizontalPosition(...middleOf(id), ms, lon, lat).altitude; let best = from; for (let ms = from; ms <= to; ms += STEP) if (high(ms) > high(best)) best = ms; return { from, to, best, pattern: id };
}
/** The next good evening, starting tonight, for whichever pattern has one first. */
export function nextEvening(now: number, noon: number, lon: number, lat: number): Window | null {
  for (let day = 0; day < 75; day++) for (const id of ["orion", "triangle"] as const) { const found = eveningOf(noon + day * 86_400_000, id, lon, lat); if (found && found.to - now > 3 * STEP) return found; }
  return null;
}
/** How far the pattern leans at that moment: the turn, in degrees, that puts straight up at the top of the picture. */
export function leanAt(id: PatternId, ms: number, lon: number, lat: number) {
  const [ra, dec] = middleOf(id), here = horizontalPosition(ra, dec, ms, lon, lat), up = horizontalPosition(ra, Math.min(89, dec + 1), ms, lon, lat);
  const across = (((up.azimuth - here.azimuth + 540) % 360) - 180) * Math.cos(here.altitude * RAD), rise = up.altitude - here.altitude; return Math.atan2(across, rise) / RAD;
}
