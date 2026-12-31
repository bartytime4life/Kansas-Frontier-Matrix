// The one next step at the end of each answer. It follows from what was just found: a river near the hole, the ground under
// the largest earthquake, the rain behind a river. Whatever it needs to look up is fetched only once an answer is showing.
import { milesBetween, undrawn } from "../light-table-model";
import type { ArriveMap } from "../arrive-model";
import type { labSearch } from "./lab-state.mjs";
import type { Gauge } from "./river-model";
import type { Thing } from "./loom-model";

/** Where a next step goes: a tool set up a certain way, or the Drill in a county. */
export type Goal = Parameters<typeof labSearch>[0] | Readonly<{ county: string }>;
export type NextStep = Readonly<{ words: string; to: Goal }>;
const bare = (county: string) => county.replace(/ County$/, "");

/** The river gauge nearest a place. */
export async function nearestRiver(map: Pick<ArriveMap, "at">, lon: number, lat: number): Promise<{ gauge: Gauge; miles: number }> {
  const { default: file } = await import("./river.generated.json"), gauges = file.gauges as readonly Gauge[], far = (gauge: Gauge) => milesBetween(lon, lat, ...undrawn(map, gauge.x, gauge.y));
  const gauge = gauges.reduce((best, item) => far(item) < far(best) ? item : best); return { gauge, miles: far(gauge) };
}

/** After a river: the rain that fell in its county, when the Loom holds this same gauge. Otherwise the ground beside it. */
export async function afterRiver(gauge: Gauge): Promise<NextStep> {
  // One gauge sits on the state line, with no Kansas county of its own.
  const ground: NextStep = !gauge.county ? { words: "Next: count the tornadoes", to: { tool: "storms" } } : { words: `Next: drill in ${gauge.county} County`, to: { county: gauge.county } };
  try {
    const [{ default: loom }, { hasBoth }] = await Promise.all([import("./loom.generated.json"), import("./loom-model")]), place = (loom.places as string[][]).find(item => bare(item[1]) === gauge.county); if (!place || !hasBoth(place[2], "rain-year", "river")) return ground;
    const records = await (await fetch(`${loom.folder}/${place[0]}.json`)).json() as { things: Record<string, { at?: string }> };
    return records.things.river?.at?.endsWith(`gauge ${gauge.id}`) ? { words: "Next: does rain explain this river?", to: { tool: "loom", place: place[0], a: "rain-year", b: "river" } } : ground;
  } catch { return ground; }
}

/** After a weave: the tool that looks closer at one of the two things, or the ground under that county. */
export function afterWeave(a: Thing, b: Thing, place: string, flow: Readonly<{ at?: string; values: readonly (number | null)[] }> | undefined): NextStep {
  const has = (id: string) => a.id === id || b.id === id, crop = has("wheat") ? "wheat" : has("corn") ? "corn" : null, 
    // The River Gauge holds only gauges with 30 full years or more.
    river = flow && flow.values.filter(value => value !== null).length >= 30 ? /gauge (\d{8,15})$/.exec(flow.at ?? "")?.[1] : undefined;
  if (crop) return { words: `Next: which rain makes the ${crop}?`, to: { tool: "rain", crop, from: 6, to: 17 } };
  if (has("river") && river) return { words: "Next: see that river through the years", to: { tool: "river", gauge: river } };
  if (has("tornadoes")) return { words: "Next: count the tornadoes yourself", to: { tool: "storms" } };
  return place === "Kansas" ? { words: "Next: is this pollen grass?", to: { tool: "microscope", depth: 1540, deal: 1 } } : { words: `Next: drill in ${place}`, to: { county: place } };
}

/** The middle of a county, as a longitude and latitude. */
export function middleOf(map: ArriveMap, county: string): [lon: number, lat: number] | null { const found = map.counties.find(item => bare(item.name) === bare(county)); return found ? undrawn(map, found.label[0], found.label[1]) : null; }
