// The Kansas journey: eleven chapters, what the 3D map shows at each point of a chapter, and what each one says about the
// visitor's county. Pure functions over the released figures, shared by the page, the scene and the tests.
import { GROWTH_RAMP, RAMP } from "./chart-colors.mjs";
import { FLOW_EDGES, FLOW_RAMP, GROUNDWATER_RAMP, PDSI_RAMP, divergingClass, groundwaterClass, pdsiClass, PDSI_LABELS } from "./climate-scales";

export const DUST = [1930, 1940] as const, FLOOD = [1949, 1953] as const;
export type JourneyCounty = {
  fips: string; name: string; slug: string; path: string; label: readonly [number, number];
  feet: number; created: string; moves: number;
  census: (number | null)[]; drought: number[]; rivers: (number | null)[] | null; wells: (number | null)[] | null;
  storms: number[]; tornadoes: number; people: readonly [number, number]; growth: number[];
  /** For the live chapter: the middle of the county, and its USGS gauges listed as reporting. */
  center: readonly [number, number]; gauges: readonly (readonly [site: string, name: string])[];
};
export type JourneyData = {
  width: number; height: number; groundHref: string; counties: JourneyCounty[]; censusYears: number[];
  eras: { start: string; end: string; path: string }[];
  treaties: { path: string; dates: string[]; nations: string[] }[]; treatyDates: string[];
  wellYears: readonly [number, number]; stormDecades: number[]; stormLast: number; growthYears: readonly [number, number];
  kansas: readonly [number, number]; kansasGrowth: number;
};

export const CHAPTER_IDS = ["ground", "nations", "lines", "rush", "dust", "flood", "wells", "storms", "split", "now", "yours"] as const;
export type ChapterId = typeof CHAPTER_IDS[number];
/** Camera: degrees round from due south, degrees above the ground (below when negative), and distance as a share of the fitted view. */
export type Shot = { turn: number; tilt: number; near: number };
export type Look = { sky: string; shot: Shot; end: Shot; mode: "ground" | "columns" };
export const LOOKS: Record<ChapterId, Look> = {
  ground: { sky: "#1d3040", mode: "ground", shot: { turn: -38, tilt: 17, near: 0.86 }, end: { turn: 8, tilt: 34, near: 0.96 } },
  nations: { sky: "#33291b", mode: "ground", shot: { turn: 0, tilt: 58, near: 1 }, end: { turn: 6, tilt: 52, near: 0.96 } },
  lines: { sky: "#1b2b3a", mode: "ground", shot: { turn: 8, tilt: 62, near: 1 }, end: { turn: -8, tilt: 50, near: 0.98 } },
  rush: { sky: "#1a2f4d", mode: "columns", shot: { turn: -18, tilt: 40, near: 1 }, end: { turn: 24, tilt: 27, near: 0.96 } },
  dust: { sky: "#58371b", mode: "columns", shot: { turn: 24, tilt: 34, near: 0.98 }, end: { turn: 2, tilt: 46, near: 0.94 } },
  flood: { sky: "#12405a", mode: "columns", shot: { turn: 14, tilt: 40, near: 1 }, end: { turn: -14, tilt: 28, near: 0.94 } },
  wells: { sky: "#2b2017", mode: "columns", shot: { turn: -10, tilt: 14, near: 1 }, end: { turn: 16, tilt: -13, near: 1 } },
  storms: { sky: "#191a35", mode: "columns", shot: { turn: 30, tilt: 26, near: 0.98 }, end: { turn: -14, tilt: 34, near: 0.96 } },
  split: { sky: "#16343a", mode: "columns", shot: { turn: -24, tilt: 12, near: 1 }, end: { turn: 18, tilt: 15, near: 0.96 } },
  now: { sky: "#17405c", mode: "columns", shot: { turn: 18, tilt: 30, near: 0.98 }, end: { turn: -16, tilt: 38, near: 0.96 } },
  yours: { sky: "#1d3040", mode: "ground", shot: { turn: 10, tilt: 40, near: 1 }, end: { turn: -4, tilt: 46, near: 1 } },
};

/** What the map shows at one moment. Heights are scene units, up or down from the ground line. */
export type Frame = {
  key: string; when: string; unit: string;
  heights: Record<string, number>; colors: Record<string, string>; values: Record<string, string>;
  /** Areas named by a treaty, law or order on this date, and those named earlier. */
  treatyDate?: string; named?: string;
  /** Day whose county lines are drawn on the ground; null draws none. */
  lines: string | null;
};
export const NO_DATA = "#26323f";
/** Height of a county with nothing to show. */
export const LOW = 3;
const PEOPLE_RAMP = RAMP.people, PEOPLE_EDGES = [1000, 3000, 10000, 30000, 100000];
const STORM_RAMP = ["#33306b", "#4b45a0", "#6b62cf", "#9489ea", "#bdb2f7", "#e6defd"], STORM_EDGES = [10, 30, 60, 120, 250];
const GROWTH_EDGES = [-30, -15, -5, 5, 25, 75];
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const number = (value: number) => whole.format(value);
const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(0)}%`;
const longDate = (date: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** Equal shares of the chapter for each step, so the first and last are held as long as the others. */
export const stepAt = (t: number, count: number) => Math.min(count - 1, Math.floor(clamp(t) * count));
/** Ordinary height: twice as much stands twice as tall. Shade and the printed number tell the short ones apart. */
export const rise = (value: number, max: number, tall: number) => 2 + Math.max(0, value) / max * tall;
/** Percent of usual flow where a river column stops growing: gauges on rivers that have since dried up run far past it. */
export const FLOW_TOP = 1600;
const flowText = (share: number) => share >= 1000 ? `${number(share / 100)} times its usual flow` : `${number(share)}% of its usual flow`;

/** What the map shows for a chapter and how far through it. The live chapter comes from nowFrame (app/journey-now.ts). */
export function frameAt(data: JourneyData, id: ChapterId, t: number): Frame {
  const frame = (key: string | number, when: string, unit: string, read: (county: JourneyCounty) => [height: number, color: string, value: string], extra: Partial<Frame> = {}): Frame => {
    const heights: Frame["heights"] = {}, colors: Frame["colors"] = {}, values: Frame["values"] = {};
    for (const county of data.counties) [heights[county.fips], colors[county.fips], values[county.fips]] = read(county);
    return { key: `${id}-${key}`, when, unit, heights, colors, values, lines: null, ...extra };
  };
  const still = (county: JourneyCounty): [number, string, string] => [LOW, NO_DATA, `about ${number(county.feet)} feet up`];
  const quiet = (): [number, string, string] => [LOW, NO_DATA, ""];
  if (id === "ground") return frame("", "", "Height of the ground, stretched about 40 times", still);
  if (id === "nations") {
    const date = data.treatyDates[stepAt(t, data.treatyDates.length)];
    const nations = [...new Set(data.treaties.filter(area => area.dates.includes(date)).flatMap(area => area.nations))];
    return frame(date, longDate(date), "Gold: land named in a treaty, law or order on this date", quiet, { treatyDate: date, named: nations.join(", ") });
  }
  if (id === "lines") {
    const year = 1855 + stepAt(t, 36);
    return frame(year, String(year), "County lines at the end of the year", ({ created }) => [LOW, NO_DATA, Number(created.slice(0, 4)) <= year ? `created in ${created.slice(0, 4)}` : "not created yet"], { lines: `${year}-12-31` });
  }
  if (id === "rush") {
    const last = data.censusYears.indexOf(1930), i = stepAt(t, last + 1), year = data.censusYears[i];
    return frame(year, String(year), "Height and color: people counted in the census", ({ census }) => {
      const people = census[i];
      return people === null ? [LOW, NO_DATA, "no count"] : [rise(people, 400000, 230), PEOPLE_RAMP[divergingClass(PEOPLE_EDGES, people)], `${number(people)} people`];
    });
  }
  if (id === "dust") {
    const i = stepAt(t, DUST[1] - DUST[0] + 1);
    return frame(i, String(DUST[0] + i), "Color: drought for the year (orange is dry, blue is wet)", ({ drought }) => {
      const kind = pdsiClass(drought[i]);
      return [6, PDSI_RAMP[kind], PDSI_LABELS[kind].replace(/ \(.*/, "").toLowerCase()];
    });
  }
  if (id === "flood") {
    const i = stepAt(t, FLOOD[1] - FLOOD[0] + 1);
    return frame(i, String(FLOOD[0] + i), "River flow against a usual year (1991 to 2020)", ({ rivers }) => {
      const share = rivers?.[i] ?? null;
      return share === null ? [LOW, NO_DATA, "no gauge record"] : [rise(Math.min(share, FLOW_TOP), FLOW_TOP, 170), FLOW_RAMP[divergingClass(FLOW_EDGES, share)], flowText(share)];
    });
  }
  if (id === "wells") {
    const [first, last] = data.wellYears, i = stepAt(t, last - first + 1);
    return frame(i, `Winter ${first + i}`, "Depth: how far well water has dropped since the 1960s", ({ wells }) => {
      const change = wells?.[i] ?? null;
      return change === null ? [1, NO_DATA, "no well record"] : [Math.abs(change) < 1 ? 1 : change * 1.3, GROUNDWATER_RAMP[groundwaterClass(change)], Math.abs(change) < 1 ? "within 1 foot" : `${change < 0 ? "down" : "up"} ${number(Math.abs(change))} feet`];
    });
  }
  if (id === "storms") {
    const i = stepAt(t, data.stormDecades.length), decade = data.stormDecades[i];
    return frame(decade, decade + 9 > data.stormLast ? `${decade} to ${data.stormLast}` : `${decade}s`, "Height and color: storm records in the decade", ({ storms }) =>
      [rise(storms[i], 1000, 150), STORM_RAMP[divergingClass(STORM_EDGES, storms[i])], `${number(storms[i])} storm records`]);
  }
  const i = id === "split" ? stepAt(t, data.growthYears[1] - data.growthYears[0] + 1) : data.growthYears[1] - data.growthYears[0];
  if (id === "now") return frame("", "", "", quiet);
  if (id === "yours") return frame("", "", "", quiet, { lines: "1890-12-31" });
  return frame(i, String(data.growthYears[0] + i), "Up: more people than in 1980. Down: fewer", ({ growth }) =>
    [Math.abs(growth[i]) < 1 ? 1 : growth[i] * 1.5, GROWTH_RAMP[divergingClass(GROWTH_EDGES, growth[i])], `${signed(growth[i])} since 1980`]);
}

const highest = <T,>(rows: readonly T[], value: (row: T) => number) => rows.reduce((best, row) => value(row) > value(best) ? row : best);
/** Highest census count, the earliest year on a tie. */
export function peak(data: Pick<JourneyData, "censusYears">, county: JourneyCounty) {
  const counts = data.censusYears.map((year, i) => ({ year, people: county.census[i] })).filter((row): row is { year: number; people: number } => row.people !== null);
  return { first: counts[0], most: highest(counts, row => row.people), last: counts.at(-1)! };
}

export type Story = { id: ChapterId; when: string; title: string; text: string; link?: { href: string; label: string } };
export function chapters(data: JourneyData): Story[] {
  const high = highest(data.counties, county => county.feet), low = highest(data.counties, county => -county.feet);
  const at = (year: number) => data.counties.reduce((sum, county) => sum + (county.census[data.censusYears.indexOf(year)] ?? 0), 0);
  const early = data.counties.filter(county => peak(data, county).most.year <= 1930).length;
  const fewer = data.counties.filter(county => county.people[1] < county.people[0]).length;
  const fell = data.counties.map(county => ({ county, drop: -(county.wells?.findLast(value => value !== null) ?? 0) })), deepest = highest(fell, row => row.drop);
  return [
    { id: "ground", when: "The land", title: "Kansas is not flat. It is a ramp.", text: `The ground climbs all the way west. ${low.name} averages about ${number(low.feet)} feet above the sea. ${high.name}, on the Colorado line, averages about ${number(high.feet)}. The rivers run down it, west to east.`, link: { href: "/terrain", label: "Walk the Konza Prairie in 3D" } },
    { id: "nations", when: "1825 to 1881", title: "It was already home.", text: "The Kaw, Osage, Pawnee, Cheyenne, Arapaho, Kiowa, Comanche and others lived and hunted here. Treaties and laws then divided the land. Some set parts aside for nations pushed out of the East. Later ones took it back.", link: { href: "/labs/treaty-lands", label: "See each treaty and its text" } },
    { id: "lines", when: "1855 to 1890", title: "Then came the lines.", text: "Lawmakers drew counties on paper, often before many settlers had arrived. They moved the lines, renamed counties and erased some completely.", link: { href: "/county-family-tree", label: "Open the county family tree" } },
    { id: "rush", when: "1860 to 1930", title: "The rush filled it up.", text: `The census counted ${number(at(1860))} people in 1860 and ${number(at(1930))} in 1930. For most counties that was the top: ${early} of the 105 had their highest count ever in 1930 or before.`, link: { href: "/kansas-through-time#stories", label: "Read the stories of these years" } },
    { id: "dust", when: "1930 to 1940", title: "The rain stopped.", text: "Year after year the soil dried out. On April 14, 1935, a wall of dust crossed the state in one afternoon. At Dodge City it cut the view to almost nothing.", link: { href: "/labs/county-drought", label: "Compare droughts by county" } },
    { id: "flood", when: "1949 to 1953", title: "Then it would not stop.", text: "Between July 9 and 13, 1951, 8 to 16 inches of rain fell on soaked ground. The Kansas River crested at Topeka nearly 15 feet above flood stage, and about 85,000 people left their homes. By 1953 the rivers were low again.", link: { href: "/labs/river-flow", label: "Compare a river between years" } },
    { id: "wells", when: `${data.wellYears[0]} to ${data.wellYears[1]}`, title: "Look underneath.", text: `Farms in the west began pumping water that had collected under the plains over thousands of years. The columns hang as deep as the well water has dropped. In ${deepest.county.name} the middle well fell about ${number(deepest.drop)} feet.`, link: { href: "/explore/drought-and-water", label: "See the aquifer on the map" } },
    { id: "storms", when: `1950 to ${data.stormLast}`, title: "The sky keeps its own record.", text: "Tornadoes, hail, wind, floods and winter storms, decade by decade. Part of the rise is better record keeping: only tornadoes were logged before 1955, then hail and wind, and every kind since 1996.", link: { href: "/labs/tornado-season", label: "See when tornadoes come" } },
    { id: "split", when: `1980 to ${data.growthYears[1]}`, title: "One state, two directions.", text: `Kansas grew ${data.kansasGrowth.toFixed(0)}% after 1980, to about ${number(Math.round(data.kansas[1] / 1000) * 1000)} people. But ${fewer} of the 105 counties now have fewer people than they had then.`, link: { href: "/kansas-through-time", label: "Play every measure on one slider" } },
    { id: "now", when: "Right now", title: "And it is still going.", text: "The newest readings, straight from the instruments. First the temperature at the airport nearest each county, then the strongest flow at any river gauge in it.", link: { href: "/kansas?topic=weather", label: "Warnings on the map right now" } },
  ];
}

/** One or two sentences about the visitor's county for a chapter, or null where the chapter says nothing about one county. */
export function yourCounty(data: JourneyData, county: JourneyCounty, id: ChapterId): string | null {
  const { name } = county;
  if (id === "ground") return `${name} averages about ${number(county.feet)} feet above the sea.`;
  if (id === "lines") return `${name} was created in ${county.created.slice(0, 4)}. ${county.moves === 0 ? "Its lines have not moved since." : `Its lines have moved ${county.moves === 1 ? "once" : `${number(county.moves)} times`} since.`}`;
  if (id === "rush") {
    const { first, most, last } = peak(data, county);
    return `${name} was first counted in ${first.year}, with ${number(first.people)} ${first.people === 1 ? "person" : "people"}. ${most.year === last.year ? `Its highest count is the latest one: ${number(most.people)} in ${most.year}.` : `Its highest count was ${number(most.people)}, in ${most.year}. In ${last.year} it was ${number(last.people)}.`}`;
  }
  if (id === "dust") {
    const worst = county.drought.reduce((best, value, i) => value < county.drought[best] ? i : best, 0), kind = pdsiClass(county.drought[worst]);
    return `The worst year of the decade in ${name} was ${DUST[0] + worst}: ${PDSI_LABELS[kind].replace(/ \(.*/, "").toLowerCase()}.`;
  }
  if (id === "flood") {
    const share = county.rivers?.[1951 - FLOOD[0]] ?? null;
    return share === null ? `No river gauge in ${name} measured all of 1951.` : `At the river gauges in ${name}, 1951 brought ${flowText(share).replace("its usual flow", "the flow of a usual year now")}.`;
  }
  if (id === "wells") {
    const i = county.wells?.findLastIndex(value => value !== null) ?? -1;
    if (i < 0) return `No well in ${name} has a record long enough to compare.`;
    const change = county.wells![i]!, year = data.wellYears[0] + i;
    return Math.abs(change) < 1 ? `In ${name}, well water in ${year} stood within a foot of its 1960s level.` : `In ${name}, well water in ${year} stood ${number(Math.abs(change))} ${Math.round(Math.abs(change)) === 1 ? "foot" : "feet"} ${change < 0 ? "below" : "above"} its 1960s level.`;
  }
  if (id === "storms") return `${name} has ${number(county.tornadoes)} tornado ${county.tornadoes === 1 ? "record" : "records"} since 1950.`;
  if (id === "split") {
    const [then, now] = county.people;
    return `${name} went from ${number(then)} people in 1980 to about ${number(now)} in ${data.growthYears[1]}${then === now ? "" : `, ${now > then ? "up" : "down"} ${Math.abs(((now - then) / then) * 100).toFixed(0)}%`}.`;
  }
  return null;
}
