// How a released figure stands on /kansas-through-time: its height, color and light. Kept apart from the drawing so the
// rules can be tested without a graphics card. Nothing here changes a figure; it only says how tall to draw it.
import type { TimeData, TimeLayerId } from "../kansas-through-time";
import type { Standing, Tone } from "./time-scene";
import { RAMP } from "../chart-colors.mjs";

type Stop = readonly [number, Tone];
/** Colors run from the usual (0) out to the most the record holds (1), and down to the least (-1). */
const HEAT: readonly Stop[] = [[-1, [0.85, 0.9, 1]], [-0.55, [0.53, 0.6, 0.76]], [-0.15, [0.26, 0.29, 0.37]], [0, [0.34, 0.27, 0.22]], [0.18, [0.6, 0.22, 0.13]], [0.5, [0.88, 0.24, 0.08]], [0.8, [0.98, 0.42, 0.1]], [1, [1, 0.62, 0.2]]];
const WET: readonly Stop[] = [[-1, [0.88, 0.68, 0.5]], [-0.5, [0.66, 0.42, 0.26]], [-0.15, [0.4, 0.28, 0.2]], [0, [0.31, 0.29, 0.27]], [0.2, [0.12, 0.3, 0.42]], [0.55, [0.16, 0.49, 0.71]], [1, [0.42, 0.78, 0.95]]];
const WHEAT: readonly Stop[] = [[0, [0.27, 0.17, 0.1]], [0.12, [0.5, 0.29, 0.11]], [0.35, [0.82, 0.5, 0.15]], [0.7, [1, 0.75, 0.33]], [1, [1, 0.92, 0.7]]];
/** Little to much of one thing, in that thing's own color. The first stop is nearly the ground, so a small count stays quiet. */
const shades = (ramp: readonly string[]): readonly Stop[] => ramp.map((hex, i) => [i / (ramp.length - 1), [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255) as unknown as Tone]);
const PEOPLE = shades(RAMP.people), CORN = shades(RAMP.corn), SHAKEN = shades(RAMP.shaken), PLAIN = shades(RAMP.plain);
/** People leaving are slate, people arriving are rose. */
const CHANGE: readonly Stop[] = [...PLAIN.slice(1).map(([at, tone]): Stop => [-at, tone]).reverse(), [0, [0.29, 0.27, 0.29]], ...PEOPLE.slice(1)];
export const NOTHING: Tone = [0.115, 0.115, 0.12];

export function toneAt(stops: readonly Stop[], at: number): Tone {
  const share = Math.max(stops[0][0], Math.min(stops.at(-1)![0], at)), i = Math.max(1, stops.findIndex(([edge]) => edge >= share)), [from, a] = stops[i - 1], [to, b] = stops[i], mix = (share - from) / (to - from);
  return [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * mix) as unknown as Tone;
}

type Rule = {
  /** Scene height of the usual line (0 when a measure has none), and height for a value. */
  usual: number; rise: (value: number, most: number) => number;
  /** Where a value sits between the least (-1), the usual (0) and the most (1). */
  share: (value: number, most: number) => number;
  colors: readonly Stop[];
  /** Scene height between the lines on the cut sides. */
  rung: number;
  /** What rising and sinking mean, in one line, and how the heights are drawn. */
  says: string; key: string;
  /** What a higher note means. Absent for storms and earthquakes, which are never played as sound. */
  higher?: string;
};
type Words = Pick<Rule, "says" | "key" | "higher">;
const against = (usual: number, perUnit: number, full: number, colors: readonly Stop[], rungUnits: number, words: Words, middle = 0): Rule => ({ usual, rise: value => usual + (value - middle) * perUnit, share: value => (value - middle) / full, colors, rung: rungUnits * perUnit, ...words });
/** Heights are on an ordinary scale from zero. Color climbs faster than height, so a small count still shows. */
const count = (says: string, colors: readonly Stop[], higher?: string): Rule => ({ usual: 0, rise: (value, most) => 4 + (Math.max(0, value) / most) * 176, share: (value, most) => Math.sqrt(Math.max(0, value) / most), colors, rung: 0, says, higher, key: "Twice the height is twice as many. Color helps the small counts show." });
const percent = (says: string, colors: readonly Stop[]): Rule => ({ usual: 0, rise: (value, most) => 4 + (value / most) * 150, share: (value, most) => value / most, colors, rung: 0, says, key: "Heights are drawn from zero." });

export const RULES: Record<TimeLayerId, Rule> = {
  temp: against(64, 15, 4.6, HEAT, 1, { says: "Warm years stand up. Cold years sink.", key: "The gold line is each county’s 1901–2000 average. Each line is 1 °F.", higher: "Warmer" }),
  rain: against(84, 0.95, 72, WET, 20, { says: "Wet years stand up. Dry years sink.", key: "The gold line is each county’s 1901–2000 average. Each line is 20% of it.", higher: "Wetter" }, 100),
  drought: against(84, 11.5, 6.5, WET, 1, { says: "Wet ground stands up. Drought sinks.", key: "The gold line is normal soil moisture. Each line is one point on the Palmer index.", higher: "Wetter ground" }),
  rivers: { usual: 50, rise: value => 50 + (Math.max(0, Math.min(400, value)) - 100) * 0.46, share: value => Math.max(-1, Math.min(1, Math.log2(Math.max(value, 0.1) / 100) / 2)), colors: WET, rung: 23, says: "Full rivers stand up. Low rivers sink.", key: "The gold line is the usual flow. Each line is half the usual flow more or less, and columns stop at 4 times.", higher: "More water" },
  groundwater: against(120, 0.72, 130, WET, 25, { says: "As the water in the wells falls, the land sinks.", key: "The gold line is the 1961–1970 level. Each line is 25 feet.", higher: "More water in the wells" }),
  growth: against(70, 0.8, 110, CHANGE, 25, { says: "Growing counties rise. Shrinking ones sink.", key: "The gold line is the 1980 census. Each line is 25%.", higher: "More people" }),
  people: count("Taller means more people.", PEOPLE, "More people"), density: count("Taller means more crowded.", PEOPLE, "More crowded"),
  storms: count("Taller means more storm records that decade.", SHAKEN), quakes: count("Taller means more earthquakes that year.", SHAKEN),
  wheat: count("Taller means more wheat.", WHEAT, "More wheat"), corn: count("Taller means more corn.", CORN, "More corn"), cattle: count("Taller means more cattle.", PLAIN, "More cattle"),
  jobs: count("Taller means more jobs.", PLAIN, "More jobs"), homes: count("Taller means more new homes.", PLAIN, "More new homes"),
  poverty: percent("Taller means more people in poverty.", PEOPLE), older: percent("Taller means a larger share of people 65 and older.", PEOPLE), uninsured: percent("Taller means more people without health insurance.", PEOPLE),
};

/** The largest figure any county has on a measure in any year; it sets the scale, so a height means the same thing in every year. */
export const mostOf = (data: TimeData, layer: TimeLayerId) => Object.values(data[layer]).reduce((most, values) => (values as (number | null)[]).reduce<number>((max, value) => Math.max(max, value ?? 0), most), 1);

/** Kansas as a whole on a measure: one entry per year, decade or census that has a figure. */
export function statewide(data: TimeData, layer: TimeLayerId): { at: number; span: number; value: number }[] {
  const run = (first: number, values: readonly (number | null)[], keep = (value: number) => Number.isFinite(value)) => values.flatMap((value, i) => value === null || !keep(value) || first + i > data.last ? [] : [{ at: first + i, span: 1, value }]);
  switch (layer) {
    case "temp": case "rain": case "drought": return run(data.climateYears[0], data.means[layer]);
    case "rivers": return run(data.flowYears[0], data.riverMedians);
    case "groundwater": return run(data.groundwaterYears[0], data.groundwaterMedians);
    case "growth": return run(data.growthYears[0], data.kansasGrowth);
    // A total of zero here means NASS published no counties that year, not that nothing was harvested.
    case "wheat": case "corn": return run(data.cropYears[0], data.totals[layer], value => value > 0);
    case "cattle": return run(data.cattleYears[0], data.totals.cattle, value => value > 0);
    case "poverty": return run(data.povertyYears[0], data.kansasPoverty);
    case "older": return run(data.olderYears[0], data.kansasOlder);
    case "uninsured": return run(data.uninsuredYears[0], data.kansasUninsured);
    case "homes": return run(data.homesYears[0], data.kansasHomes);
    case "jobs": return run(data.jobsYears[0], data.kansasJobs);
    case "quakes": return run(data.quakeYears[0], data.totals.quakes);
    case "storms": return data.stormDecades.map((at, i) => ({ at, span: Math.min(10, data.stormLast + 1 - at), value: data.totals.storms[i] }));
    default: return data.censusYears.map((at, i) => ({ at, span: Math.min(10, data.last + 1 - at), value: data.totals.people[i] }));
  }
}

/** A county with a figure stands at it. One without is a flat gray plate, never a low column. */
export function stand(layer: TimeLayerId, value: number | null | undefined, most: number): Exclude<Standing, null> {
  if (value === null || value === undefined) return { z: 3, tone: NOTHING, glow: 0 };
  const rule = RULES[layer], share = rule.share(value, most);
  return { z: Math.max(3.5, rule.rise(value, most)), tone: toneAt(rule.colors, share), glow: Math.min(1, Math.max(0, Math.abs(share) - 0.25) * (rule.usual ? 0.6 : 1.1)) };
}
