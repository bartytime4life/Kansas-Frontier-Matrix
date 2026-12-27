// County outlines as points, shared by the 3D scenes.
/** "M1 2L3 4L5 6Z…" → rings of [x, y] points, as written by scripts/prepare-kansas-county-map.mjs. */
export function pathRings(path: string) {
  return path.split("M").filter(Boolean).map(part => part.replace(/Z$/, "").split("L").map(pair => pair.trim().split(/\s+/).map(Number) as [number, number]));
}
