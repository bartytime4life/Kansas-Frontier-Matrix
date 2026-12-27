// Towns as Kansas looks from space at night: one light for every hundred people, lying on the land around the town. A
// town with four times the people covers four times the ground. Nothing stands up from the land. Which light goes where
// inside a town is not a record, and every page that draws them says so.
import type { ArriveMap } from "./arrive-model";
import { lights } from "./ground-of-light";
import { countyIds, type Grid } from "./light-table-ground";

type Three = typeof import("three");
export const PEOPLE_PER_LIGHT = 100;
/** A town by its place on the map drawing. */
export type Home = Readonly<{ x: number; y: number; people: number }>;
export type CityLight = Readonly<{ town: number; order: number; x: number; y: number; force: number }>;

/** How far a town of this size spreads, in map units: about 11 km for Wichita. */
export const cityReach = (people: number) => 17 * Math.sqrt(people / 396_000);
export const lightsFor = (people: number) => people > 0 ? Math.max(1, Math.round(people / PEOPLE_PER_LIGHT)) : 0;

/** The same towns always give the same lights. The first stands at the town itself, and each next one can fall a little farther out, so a growing town spreads. */
export function spreadLights(homes: readonly Home[], inside: (x: number, y: number) => boolean): CityLight[] {
  return homes.flatMap(({ x, y, people }, town) => {
    let seed = (Math.round(x * 977) * 31 + Math.round(y * 991)) >>> 0; const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    return Array.from({ length: lightsFor(people) }, (_, order): CityLight => {
      if (!order) return { town, order, x, y, force: 1.5 };
      const reach = cityReach((order + 1) * PEOPLE_PER_LIGHT);
      for (let go = 0; go < 8; go++) { const angle = next() * Math.PI * 2, far = reach * (0.12 + 1.02 * next()), px = x + Math.cos(angle) * far, py = y + Math.sin(angle) * far; if (inside(px, py)) return { town, order, x: px, y: py, force: 0.8 + 1.1 * next() }; }
      return { town, order, x, y, force: 0.8 };
    });
  });
}
/** How large a town's own light is drawn. */
export const heartOf = (people: number) => 3 + 0.9 * Math.log10(1 + people / 500);

/** The same lights for a drawing without 3D, as path data for round-capped strokes: the hundreds in one path, and the towns themselves in four sizes. */
export function drawnLights(map: ArriveMap, homes: readonly Home[], at: (x: number, y: number) => readonly [number, number] = (x, y) => [x, y]) {
  const width = Math.ceil(map.width) + 1, height = Math.ceil(map.height) + 1, ids = countyIds({ x: 0, y: 0, step: 1, width, height }, map), hearts = ["", "", "", ""]; let hundreds = "";
  for (const { town, order, x, y } of spreadLights(homes, (px, py) => px >= 0 && py >= 0 && px < width - 1 && py < height - 1 && ids[Math.round(py) * width + Math.round(px)] > 0)) {
    const spot = `M${at(x, y).map(value => value.toFixed(1)).join(" ")}h.01`, { people } = homes[town];
    if (order) hundreds += spot; else hearts[people < 1000 ? 0 : people < 10_000 ? 1 : people < 60_000 ? 2 : 3] += spot;
  }
  return { hundreds, hearts };
}
/** Stroke widths for the four sizes of town. */
export const HEART_WIDTHS = [2, 3.2, 4.6, 6] as const;

/** The light a town throws on the ground around it, for every point of a height grid, from 0 to 1. */
export function townGlow({ width, height, step, x: gx, y: gy }: Omit<Grid, "feet">, homes: readonly Home[]): Uint8Array {
  const sum = new Float32Array(width * height);
  for (const { x, y, people } of homes) {
    if (people <= 0) continue;
    const reach = 0.8 * cityReach(people) + 1.3, force = 1.1 + Math.min(2, people / 25_000), column = (x - gx) / step, row = (y - gy) / step, far = Math.ceil((reach * 3) / step);
    for (let r = Math.max(0, Math.floor(row - far)); r <= Math.min(height - 1, row + far); r++) for (let c = Math.max(0, Math.floor(column - far)); c <= Math.min(width - 1, column + far); c++) { const away = (Math.hypot(c - column, r - row) * step) / reach; sum[r * width + c] += force * (Math.exp(-away * away) + 0.35 * Math.exp(-away * 1.2)) / 1.35; }
  }
  return Uint8Array.from(sum, value => 255 * (1 - Math.exp(-value / 6)));
}

/** The lights as one draw call. `show` sets how many people each town has, and how brightly it flares, without moving any light. */
export function cityLights({ THREE, map, homes, ground, inside, pixel, strength = 1 }: { strength?: number; THREE: Three; map: ArriveMap; homes: readonly Home[]; ground: (x: number, y: number) => number; inside: (x: number, y: number) => boolean; pixel: { value: number } }) {
  const spots = spreadLights(homes, inside), made = lights(THREE, spots.length, pixel), size = made.array("size"), tint = made.array("tint");
  spots.forEach(({ x, y }, i) => made.array("position").set([x - map.width / 2, map.height / 2 - y, ground(x, y) + 0.5], i * 3));
  const show = (people: (town: number) => number, bright: (town: number) => number = () => 1) => {
    const counts = homes.map((_, town) => people(town)), many = counts.map(lightsFor), power = homes.map((_, town) => bright(town));
    spots.forEach(({ town, order, force }, i) => { size[i] = order >= many[town] ? 0 : order ? 1.25 : heartOf(counts[town]); const on = strength * force * power[town]; tint[i * 3] = 1.5 * on; tint[i * 3 + 1] = 1.08 * on; tint[i * 3 + 2] = 0.6 * on; });
    made.points.geometry.attributes.size.needsUpdate = made.points.geometry.attributes.tint.needsUpdate = true;
  };
  show(town => homes[town].people);
  return { points: made.points, material: made.material, spots, array: made.array, show, dispose: made.dispose };
}
