// Where Kansas stands in the opening's picture. The camera never moves until a county is chosen, so the state is always
// the same drawing, only larger or smaller. The finished picture and the 3D map are both fitted to one box on the page
// (`.frame` in arrive.module.css), which is why one can take over from the other without a jump. No drawing here.
export type Vec = readonly [number, number, number];
export type FrameShape = "wide" | "tall";
/** The land is drawn this many times taller than life here, and grows to the county pages' 56 as the camera flies down. */
export const OPENING_STRETCH = 34, COUNTY_STRETCH = 56;
/** How far south and up the camera stands, how thick the block of land is, and the shape of the box it fills, width over height. A phone sees it from higher up. */
export const FRAMES = {
  wide: { at: [0, -1090, 708], thick: 26, ratio: 3.4406 },
  tall: { at: [0, -720, 1400], thick: 130, ratio: 2.074 },
} as const satisfies Record<FrameShape, { at: Vec; thick: number; ratio: number }>;
/** The cut through the ground is seen from lower down. `deep` is how tall 300 feet of ground are drawn, and a phone draws them taller. */
export const CUT_FRAMES = {
  wide: { at: [0, -1500, 620], thick: 165, deep: 150 },
  tall: { at: [0, -1180, 760], thick: 430, deep: 410 },
} as const satisfies Record<FrameShape, { at: Vec; thick: number; deep: number }>;
/** The finished picture is larger than the box, for the shadow around the land: this much on each side, as a share of the box's width and height. */
export const MARGIN = { x: 0.06, y: 0.16 } as const;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The box around these points as this camera sees them, looking at the middle of the map: slopes to the right and up from the line of sight. */
export function seenFrom(at: Vec, points: Iterable<Vec>) {
  const far = Math.hypot(...at), ahead: Vec = [-at[0] / far, -at[1] / far, -at[2] / far], flat = Math.hypot(ahead[0], ahead[1]);
  const side: Vec = [ahead[1] / flat, -ahead[0] / flat, 0], up: Vec = [side[1] * ahead[2] - side[2] * ahead[1], side[2] * ahead[0] - side[0] * ahead[2], side[0] * ahead[1] - side[1] * ahead[0]];
  let left = Infinity, rightmost = -Infinity, low = Infinity, high = -Infinity;
  for (const point of points) { const from: Vec = [point[0] - at[0], point[1] - at[1], point[2] - at[2]], depth = dot(from, ahead), x = dot(from, side) / depth, y = dot(from, up) / depth; left = Math.min(left, x); rightmost = Math.max(rightmost, x); low = Math.min(low, y); high = Math.max(high, y); }
  return { left, right: rightmost, low, high, ratio: (rightmost - left) / (high - low) };
}
