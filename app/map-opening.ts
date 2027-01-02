import type { MapKey } from "./map-keys";
import { KANSAS_DENSITY_GROUPS } from "./population-prisms";
import { STARTING_MAPS } from "./map-start";
import type { TopicId } from "./layer-workspaces";

/** The river gauges' colors, as live-context.ts draws them. */
const RIVER_KEY: MapKey = Object.freeze({
  id: "river-gauges", title: "River gauges",
  items: Object.freeze([
    Object.freeze({ label: "Rising", color: "#55e6ff", shape: "dot" as const }),
    Object.freeze({ label: "Steady", color: "#73cfa8", shape: "dot" as const }),
    Object.freeze({ label: "Falling", color: "#a5b4ff", shape: "dot" as const }),
    Object.freeze({ label: "No flow", color: "#ffb869", shape: "dot" as const }),
    Object.freeze({ label: "No reading", color: "#17343b", shape: "dot" as const, stroke: "#a4bdc2" }),
  ]),
  note: "A bigger circle means more water.",
});

const PEOPLE_KEY: MapKey = Object.freeze({
  id: "people-per-square-mile", title: "People per square mile of land",
  items: Object.freeze(KANSAS_DENSITY_GROUPS.map(group => Object.freeze({ label: group.range, color: group.color, shape: "area" as const }))),
  note: "A taller column means more people per square mile.",
});

/** The starting maps whose key and date stay in view: their name, and any key their own layers do not already carry. */
const NAMED: Partial<Record<TopicId, readonly MapKey[]>> = { weather: [], water: [RIVER_KEY], people: [PEOPLE_KEY], transport: [], history: [] };
export const startingMapName = (topic: TopicId): string | null => topic in NAMED ? STARTING_MAPS.find(map => map.topic === topic)?.name ?? null : null;
export const startingMapKeys = (topic: TopicId): readonly MapKey[] => NAMED[topic] ?? [];

const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** "Jan 1, 8:05 PM Central", or null for no time at all. */
export function centralTime(value: string | null | undefined): string | null {
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? `${clock.format(time)} Central` : null;
}

export type StartingMapTimes = Readonly<{ radar?: string | null; alerts?: string | null; gauges?: string | null }>;
/** When each thing on a starting map was seen, counted or drawn. A missing date is said, never filled in. */
export function startingMapDates(topic: TopicId, times: StartingMapTimes): readonly string[] {
  const at = (value: string | null | undefined, known: string, missing: string) => { const when = centralTime(value); return when ? `${known} ${when}` : missing; };
  if (topic === "weather") return [at(times.radar, "Radar", "Radar picture not loaded"), at(times.alerts, "Alerts checked", "Alerts not loaded")];
  if (topic === "water") return [at(times.gauges, "Readings up to", "Gauge readings not loaded")];
  if (topic === "people") return ["2020 Census count"];
  if (topic === "transport") return ["The state's current map. Its roads carry no one date."];
  if (topic === "history") return ["Roads from the 1918 state map. Former railroads carry no one date."];
  return [];
}

const percent = (value: number) => value < 1 ? "less than 1%" : `${Math.round(value)}%`;
/** What the drought map says for Kansas. `shares` are cumulative, D0 to D4; `measured` marks shares taken from the drawing itself. */
export function droughtSentence(shares: readonly number[], measured: boolean): string {
  const [dry, drought, , extreme] = shares;
  const about = measured ? "about " : "";
  const say = (text: string) => text[0].toUpperCase() + text.slice(1);
  if (drought < 0.05) return dry < 0.05 ? "No part of Kansas is in drought or unusually dry." : `No drought in Kansas. ${say(about + percent(dry))} is unusually dry.`;
  return `${say(about + percent(drought))} of Kansas is in drought${extreme >= 0.05 ? `, ${percent(extreme)} in extreme drought or worse` : ""}.`;
}
