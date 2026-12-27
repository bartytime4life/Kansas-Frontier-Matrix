// The numbers behind the ground of light: unpacking the height files, which county each point is in, how each point
// catches a low light, and how high one county runs. Pure functions, no drawing.
import type { ArriveMap } from "./arrive-model";

export type Grid = Readonly<{ x: number; y: number; step: number; width: number; height: number; feet: Uint16Array }>;
export type Ring = readonly (readonly [number, number])[];

/** The land is drawn this many times taller than life. */
export const LAND_STRETCH = 56;
/** Up close, that would turn every draw into a spike. Every raised county settles to this instead, one scale for all 105, so a flat county looks flat. */
export const COUNTY_STRETCH = 30;
const FEET_PER_METER = 3.280839895, MIDDLE_FEET = 1640;
/** Drawing units per foot of height, for a drawing whose unit is this many kilometers. */
export const unitsPerFoot = (kmPerUnit: number) => LAND_STRETCH / (kmPerUnit * 1000 * FEET_PER_METER);
/** Height on the model. 1,640 feet, about the middle of the state, sits at zero. */
export const zOf = (feet: number, perFoot: number) => (feet - MIDDLE_FEET) * perFoot;

/** The reverse of packHeights in scripts/prepare-light-table-ground.mjs. */
export function unpackHeights(bytes: Uint8Array, width: number, height: number): Uint16Array {
  const feet = new Uint16Array(width * height); let at = 0;
  for (let i = 0; i < feet.length; i++) {
    if (at >= bytes.length) throw new Error("The ground file is cut short.");
    const byte = bytes[at++];
    if (byte === 128) { feet[i] = bytes[at] | bytes[at + 1] << 8; at += 2; continue; }
    const column = i % width, left = column ? feet[i - 1] : i >= width ? feet[i - width] : 0;
    feet[i] = (column && i >= width ? left + feet[i - width] - feet[i - width - 1] : left) + (byte << 24 >> 24);
  }
  if (at !== bytes.length) throw new Error("The ground file does not match its size.");
  return feet;
}

export const ringsOf = (path: string): Ring[] => path.split("M").filter(Boolean).map(part => [...part.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(pair => [Number(pair[1]), Number(pair[2])] as const));

/** Marks every grid point inside the rings, row by row, by the even-odd rule. */
export function fill(into: Uint8Array, grid: Omit<Grid, "feet">, rings: readonly Ring[], value: number) {
  const low = Math.max(0, Math.ceil((Math.min(...rings.flatMap(ring => ring.map(point => point[1]))) - grid.y) / grid.step)), high = Math.min(grid.height - 1, Math.floor((Math.max(...rings.flatMap(ring => ring.map(point => point[1]))) - grid.y) / grid.step));
  for (let row = low; row <= high; row++) {
    const y = grid.y + row * grid.step, cuts: number[] = [];
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y) cuts.push(((bx - ax) * (y - ay)) / (by - ay) + ax); }
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c += 2) for (let column = Math.max(0, Math.ceil((cuts[c] - grid.x) / grid.step)); column <= Math.min(grid.width - 1, Math.floor((cuts[c + 1] - grid.x) / grid.step)); column++) into[row * grid.width + column] = value;
  }
}
/** Each grid point's county, as its place in the list plus one. Zero is outside Kansas. */
export function countyIds(grid: Omit<Grid, "feet">, map: Pick<ArriveMap, "counties">): Uint8Array {
  const ids = new Uint8Array(grid.width * grid.height);
  map.counties.forEach((county, i) => fill(ids, grid, ringsOf(county.path), i + 1));
  // Drawn borders don't always meet. A point left between counties, with Kansas on every side, goes to the county west of it.
  const { width, height } = grid, west = new Uint8Array(ids.length), inside = new Uint8Array(ids.length);
  for (let row = 0; row < height; row++) {
    for (let column = 0, last = 0; column < width; column++) { last = ids[row * width + column] || last; if (last) { west[row * width + column] = last; inside[row * width + column]++; } }
    for (let column = width - 1, last = 0; column >= 0; column--) { last ||= ids[row * width + column]; if (last) inside[row * width + column]++; }
  }
  for (let column = 0; column < width; column++) {
    for (let row = 0, last = 0; row < height; row++) { last ||= ids[row * width + column]; if (last) inside[row * width + column]++; }
    for (let row = height - 1, last = 0; row >= 0; row--) { last ||= ids[row * width + column]; if (last) inside[row * width + column]++; }
  }
  for (let i = 0; i < ids.length; i++) if (!ids[i] && inside[i] === 4) ids[i] = west[i];
  return ids;
}

/** How much a point faces a low light in the southeast, 0 (turned away) to about 1. Flat ground reads 0.22. */
export function lightAt(grid: Grid, column: number, row: number, perFoot: number): number {
  const { width, height, feet, step } = grid, left = Math.max(0, column - 1), right = Math.min(width - 1, column + 1), up = Math.max(0, row - 1), down = Math.min(height - 1, row + 1);
  const gx = ((feet[row * width + right] - feet[row * width + left]) * perFoot) / ((right - left) * step), gy = ((feet[down * width + column] - feet[up * width + column]) * perFoot) / ((down - up) * step);
  return Math.max(0, (-1.25 * gx - 0.9 * gy + 0.22) / Math.hypot(gx, gy, 1));
}

/** Height at any spot, between the four points around it. */
export function feetAt(grid: Grid, x: number, y: number): number {
  const px = Math.max(0, Math.min(grid.width - 1.001, (x - grid.x) / grid.step)), py = Math.max(0, Math.min(grid.height - 1.001, (y - grid.y) / grid.step)), i = Math.floor(px), j = Math.floor(py), a = px - i, b = py - j, at = j * grid.width + i;
  return (grid.feet[at] * (1 - a) + grid.feet[at + 1] * a) * (1 - b) + (grid.feet[at + grid.width] * (1 - a) + grid.feet[at + grid.width + 1] * a) * b;
}

/** The mean height of the square around every point, by running sums. */
export function around(grid: Grid, reach: number): Float32Array {
  const { width, height, feet } = grid, across = new Float32Array(width * height), out = new Float32Array(width * height), span = reach * 2 + 1;
  for (let row = 0; row < height; row++) { let sum = 0; const at = (i: number) => feet[row * width + Math.max(0, Math.min(width - 1, i))]; for (let i = -reach; i <= reach; i++) sum += at(i); for (let i = 0; i < width; i++) { across[row * width + i] = sum / span; sum += at(i + reach + 1) - at(i - reach); } }
  for (let column = 0; column < width; column++) { let sum = 0; const at = (j: number) => across[Math.max(0, Math.min(height - 1, j)) * width + column]; for (let j = -reach; j <= reach; j++) sum += at(j); for (let j = 0; j < height; j++) { out[j * width + column] = sum / span; sum += at(j + reach + 1) - at(j - reach); } }
  return out;
}

/** A county's own heights: which points are its, its lowest and highest ground, and an even number of feet between lines. */
export function countyHeights(grid: Grid, rings: readonly Ring[]) {
  const { width, height, feet, step: cell } = grid, inside = new Uint8Array(width * height); fill(inside, grid, rings, 1);
  let low = Infinity, high = -Infinity, lowest = 0, highest = 0;
  for (let i = 0; i < feet.length; i++) if (inside[i]) { if (feet[i] < low) { low = feet[i]; lowest = i; } if (feet[i] > high) { high = feet[i]; highest = i; } }
  const at = (i: number) => [grid.x + (i % width) * cell, grid.y + Math.floor(i / width) * cell] as const, lines = [10, 20, 50, 100, 200].find(value => (high - low) / value <= 8) ?? 500;
  return { inside, low, high, lowAt: at(lowest), highAt: at(highest), lines };
}
