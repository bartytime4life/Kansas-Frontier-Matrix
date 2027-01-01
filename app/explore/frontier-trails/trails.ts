// Plain words for each trail, and where its name stands on the map. The lines come from trails.generated.json.
export type Trail = Readonly<{ id: string; cattle: boolean; counties: readonly string[]; path: string }>;
type Words = Readonly<{ name: string; brief: string; say: string; /** Named on a phone before one is chosen. */ first?: boolean; /** The towns named with it on a phone. */ towns: readonly string[]; label: Readonly<{ at: readonly [number, number] }> }>;
export const TRAILS: Readonly<Record<string, Words>> = {
  "santa-fe": { name: "Santa Fe Trail", brief: "Santa Fe", first: true, say: "Traders used it from 1821 until the railroad replaced it around 1880.", towns: ["Council Grove", "Dodge City"], label: { at: [330, 272] } },
  oregon: { name: "Oregon Trail", brief: "Oregon", say: "Emigrants crossed the northeast corner from the 1840s.", towns: ["Topeka"], label: { at: [676, 140] } },
  california: { name: "California Trail", brief: "California", say: "Emigrants crossed the northeast corner from the 1840s.", towns: ["Topeka"], label: { at: [830, 60] } },
  "pony-express": { name: "Pony Express", brief: "Pony Express", first: true, say: "Riders carried mail along it in 1860 and 1861.", towns: [], label: { at: [850, 90] } },
  chisholm: { name: "Chisholm Trail", brief: "Chisholm", first: true, say: "After the Civil War, cattle came up it from Texas to railroad towns such as Abilene and Ellsworth.", towns: ["Abilene", "Wichita"], label: { at: [418, 494] } },
  western: { name: "Western Trail", brief: "Western", first: true, say: "It took over later as the cattle route from Texas to Dodge City.", towns: ["Dodge City"], label: { at: [94, 140] } },
};

/** Where a town's name stands beside its dot, so it keeps off the lines. Without a side it stands below. */
export const TOWN_SIDE: Readonly<Record<string, "right" | "above">> = { Wichita: "right", Abilene: "right", Topeka: "above", Ellsworth: "above" };
/** Left off a phone, where its name would run into a trail's. */
export const WIDE_ONLY: ReadonlySet<string> = new Set(["Marysville", "Ellsworth"]);

/**
 * The trail nearest a point, if it is within reach. Some run side by side for miles, so every trail within `close` of the
 * nearest one is given too, in the order they came in.
 */
export function trailsNear(trails: readonly Trail[], [x, y]: readonly [number, number], reach: number, close: number): string[] {
  const far = trails.map(({ id, path }) => {
    let least = Infinity;
    for (const line of path.split("M").filter(Boolean)) {
      const points = line.split("L").map(pair => pair.trim().split(/[ ,]/).map(Number));
      points.forEach(([bx, by], i) => { const [ax, ay] = points[i ? i - 1 : 0], length = (bx - ax) ** 2 + (by - ay) ** 2, along = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0; least = Math.min(least, Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay))); });
    }
    return { id, least };
  }), nearest = Math.min(...far.map(({ least }) => least));
  return nearest > reach ? [] : far.filter(({ least }) => least - nearest <= close).map(({ id }) => id);
}
