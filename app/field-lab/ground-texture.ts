// The look of each kind of ground: small tiles that repeat without a seam, made once on the device. They are pictures of
// the material, not of a sample. Each pixel holds tone, height, shine and a patchy mask used where two materials are mixed.
import { GROUNDS, type Ground } from "./drill-model";

export const TILE = 256;
const mix = (a: number, b: number, t: number) => a + (b - a) * t, soft = (t: number) => t * t * (3 - 2 * t), clamp = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
const dice = (x: number, y: number, seed: number) => { let h = Math.imul(x + seed * 101, 374761393) ^ Math.imul(y + seed * 57, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (n: number, by: number) => ((n % by) + by) % by;
/** Smooth noise that repeats: `across` and `down` bumps in one tile. */
function noise(u: number, v: number, across: number, down: number, seed: number) {
  const x = u * across, y = v * down, xi = Math.floor(x), yi = Math.floor(y), fx = soft(x - xi), fy = soft(y - yi), at = (i: number, j: number) => dice(wrap(xi + i, across), wrap(yi + j, down), seed);
  return mix(mix(at(0, 0), at(1, 0), fx), mix(at(0, 1), at(1, 1), fx), fy);
}
const clouds = (u: number, v: number, size: number, seed: number) => noise(u, v, size, size, seed) * 0.5 + noise(u, v, size * 2, size * 2, seed + 1) * 0.3 + noise(u, v, size * 4, size * 4, seed + 2) * 0.2;
/** Pebbles: distance to the nearest stone's edge, and a number for that stone. */
function stones(u: number, v: number, count: number, seed: number): [edge: number, stone: number] {
  const x = u * count, y = v * count, xi = Math.floor(x), yi = Math.floor(y); let first = 9, second = 9, stone = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = wrap(xi + i, count), cy = wrap(yi + j, count), px = xi + i + 0.15 + 0.7 * dice(cx, cy, seed), py = yi + j + 0.15 + 0.7 * dice(cx, cy, seed + 9), far = Math.hypot(px - x, (py - y) * 1.25);
    if (far < first) { second = first; first = far; stone = dice(cx, cy, seed + 17); } else if (far < second) second = far;
  }
  return [second - first, stone];
}
type Look = readonly [tone: number, height: number, shine: number];
const LOOKS: Record<Ground, (u: number, v: number) => Look> = {
  soil(u, v) { const crumbs = clouds(u, v, 14, 3), [edge, stone] = stones(u, v, 26, 5), root = Math.abs(noise(u, v, 5, 9, 7) - 0.5) < 0.018 ? 1 : 0; return [0.3 + crumbs * 0.42 + (stone > 0.93 ? 0.2 : 0) + root * 0.3, crumbs * 0.6 + Math.min(edge, 0.4) * 0.9, 0.05]; },
  clay(u, v) { const smear = noise(u, v, 3, 46, 11), body = clouds(u, v, 4, 13), crack = Math.max(0, 1 - Math.abs(noise(u, v, 11, 5, 15) - 0.5) / 0.014) * clamp(noise(u, v, 5, 6, 16) * 3 - 1.5); return [0.42 + body * 0.2 + smear * 0.14 - crack * 0.12, body * 0.35 + smear * 0.2 - crack * 0.22, 0.42]; },
  sand(u, v) { const grain = dice(Math.floor(u * TILE), Math.floor(v * TILE), 19), coarse = noise(u, v, 110, 110, 21), bed = noise(u, v + 0.05 * Math.sin(u * Math.PI * 2), 2, 22, 23); return [0.3 + grain * 0.24 + coarse * 0.2 + bed * 0.14, grain * 0.3 + coarse * 0.35, grain > 0.975 ? 1 : 0.08]; },
  silt(u, v) { const grain = dice(Math.floor(u * TILE), Math.floor(v * TILE), 27), bed = noise(u, v, 2, 34, 29), body = clouds(u, v, 6, 31); return [0.4 + grain * 0.09 + bed * 0.12 + body * 0.12, body * 0.25 + grain * 0.08 + bed * 0.1, 0.1]; },
  gravel(u, v) { const [edge, stone] = stones(u, v, 11, 33), [small, pebble] = stones(u, v, 27, 35), big = edge > 0.16 && stone > 0.35, dome = big ? soft(clamp(edge * 1.5)) : soft(clamp(small * 1.4)) * 0.45; return [(big ? 0.28 + stone * 0.5 : 0.2 + pebble * 0.36) * (0.55 + dome * 0.6) + noise(u, v, 90, 90, 37) * 0.08, dome * 1.6, 0.3 * dome]; },
  sandstone(u, v) { const wave = v + 0.012 * Math.sin(u * Math.PI * 4), band = noise(u, wave, 1, 26, 39), grain = dice(Math.floor(u * TILE), Math.floor(v * TILE), 41), pit = noise(u, v, 40, 40, 43) > 0.86 ? 1 : 0; return [0.3 + band * 0.36 + grain * 0.1 - pit * 0.12, band * 0.5 + grain * 0.15 - pit * 0.4, 0.12]; },
  shale(u, v) { const wave = v + 0.006 * Math.sin(u * Math.PI * 6 + 1), sheet = noise(u, wave, 2, 76, 45), leaf = noise(u, wave, 9, 38, 47), split = sheet < 0.16 ? 1 : 0, chip = leaf > 0.78 ? 0.35 : 0; return [0.36 + sheet * 0.26 + chip * 0.3 - split * 0.28, sheet * 0.7 + chip - split * 0.8, 0.26 + chip * 0.5]; },
  limestone(u, v) {
    const body = clouds(u, v, 5, 51), seam = Math.abs(noise(u, v + 0.02 * noise(u, v, 24, 3, 53), 1, 5, 55) - 0.5) < 0.012 ? 1 : 0, pit = noise(u, v, 46, 46, 57) > 0.88 ? 1 : 0; let shell = 0;
    // Shell-shaped arcs, the kind of thing seen in cut limestone. Drawn, not recorded.
    const cells = 7, x = u * cells, y = v * cells, cx = Math.floor(x), cy = Math.floor(y);
    if (dice(cx, cy, 59) > 0.66) { const dx = x - cx - 0.5, dy = y - cy - 0.5, turn = dice(cx, cy, 61) * 6.28, r = Math.hypot(dx, dy) * (1 + 0.35 * Math.sin(Math.atan2(dy, dx) + turn)), wide = 0.16 + 0.2 * dice(cx, cy, 63); if (r < wide && Math.cos(Math.atan2(dy, dx) + turn) > -0.35) shell = Math.sin((r / wide) * 15) * 0.5 + 0.5; }
    return [0.42 + body * 0.24 + shell * 0.15 - seam * 0.3 - pit * 0.16, body * 0.4 + shell * 0.4 - seam * 0.5 - pit * 0.5, 0.2 + shell * 0.2];
  },
  gypsum(u, v) { const blade = noise(u, v, 40, 4, 65), [edge, facet] = stones(u, v, 9, 67); return [0.42 + blade * 0.24 + facet * 0.16, blade * 0.4 + Math.min(edge, 0.3), 0.55 + facet * 0.4]; },
  coal(u, v) { const [edge, facet] = stones(u, v, 12, 69), sheet = noise(u, v, 2, 40, 71); return [0.3 + facet * 0.3 + sheet * 0.14 - (edge < 0.05 ? 0.2 : 0), facet * 0.8 - (edge < 0.05 ? 0.4 : 0), 0.5 + facet * 0.5]; },
  unclear(u, v) { const body = clouds(u, v, 6, 73), hatch = Math.abs(((u * 8 + v * 8) % 1) - 0.5) < 0.07 ? 1 : 0; return [0.4 + body * 0.18 + hatch * 0.07, body * 0.3, 0.06]; },
};
/** One material's tile as RGBA bytes. */
export function groundTile(ground: Ground): Uint8Array {
  const out = new Uint8Array(TILE * TILE * 4), look = LOOKS[ground];
  for (let y = 0, at = 0; y < TILE; y++) for (let x = 0; x < TILE; x++, at += 4) {
    const u = x / TILE, v = y / TILE, [tone, height, shine] = look(u, v);
    out[at] = clamp(tone) * 255; out[at + 1] = clamp(height * 0.62) * 255; out[at + 2] = clamp(shine) * 255; out[at + 3] = clamp(clouds(u, v, 5, 81)) * 255;
  }
  return out;
}
export const groundIndex = (ground: Ground) => GROUNDS.indexOf(ground);
