// "Weather, now": the radar pictures of the last hour, the wind the airports measured, and alerts in the shape they were
// given. Pure, so it can be tested on its own. Every picture is one that was taken: nothing here is made up in between.
import type { Feature, Geometry } from "geojson";
import { airport, drawn, kansasTime, type ArriveMap } from "../arrive-model";
import type { MetarObservation } from "../aviation-weather";
import { WHOLE_STATE, type CountyAlert } from "../county-alerts";
import { selectNoaaRadarLoopFrames } from "../noaa-radar";
import { inKansas } from "../sun-chart";

const MINUTE = 60_000, MPH = 1.150779;
/** After this long a picture is no longer "now", and after an hour it is not shown at all. */
export const RADAR_FRESH = 15 * MINUTE, RADAR_GONE = 60 * MINUTE;
/** The pictures of the last hour, oldest first, or none when the newest one is too old to show as weather. */
export function lastHour(frames: readonly string[], now: number): readonly string[] {
  const taken = frames.filter(time => Date.parse(time) <= now + 5 * MINUTE), hour = selectNoaaRadarLoopFrames(taken, 60);
  return hour.length && now - Date.parse(hour.at(-1)!) <= RADAR_GONE ? hour : [];
}
/** Milliseconds until the next picture. A longer wait between two pictures lasts longer here as well. Never faster than three a second. */
export function radarPace(times: readonly string[], at: number, calm: boolean): number {
  const own = calm ? 1000 : 480, apart = (Date.parse(times[at + 1] ?? times[at]) - Date.parse(times[at])) / (4 * MINUTE);
  return own * Math.min(3, Math.max(1, apart));
}
/** The corners of the model's own drawing in longitude and latitude. The drawing is even in both, so a radar picture of this box fits it exactly. */
export const radarBox = ({ at, width, height }: Pick<ArriveMap, "at" | "width" | "height">) => ({ west: at.lon - at.x / at.perLon, east: at.lon + (width - at.x) / at.perLon, north: at.lat + at.y / at.perLat, south: at.lat - (height - at.y) / at.perLat });

/** What one picture shows over Kansas, in words. `rain` and `any` are parts of the state, from 0 to 1. Echoes too faint for rain are not called rain. */
export function radarWords({ rain: share, any }: { rain: number; any: number }, time: string, now: number): string {
  const part = (value: number) => value > 0.99 ? "all" : `about ${Math.round(value * 100)}%`, at = `on the radar at ${kansasTime(Date.parse(time))}`;
  const seen = any <= 0 ? `No rain or snow ${at}` : share >= 0.01 ? `Rain or snow over ${part(share)} of Kansas ${at}` : any >= 0.01 ? `Faint echoes over ${part(any)} of Kansas ${at}, perhaps light snow` : `${share > 0 ? "Rain or snow in a few spots" : "Only a few faint echoes"} ${at}`;
  return now - Date.parse(time) > RADAR_FRESH ? `${seen}. Nothing newer has come in.` : `${seen}.`;
}

export type Wind = Readonly<{ station: string; place: string; lon: number; lat: number; /** Where the wind comes from, in degrees. Null when it is calm or has no steady direction. */ from: number | null; mph: number }>;
/** The wind at Kansas airports, each at least `apart` degrees from the others. The stations in `first` come first, because their names are on the land. */
export function windsNow(records: readonly MetarObservation[], first: readonly string[], apart: number): Wind[] {
  const known = records.filter(record => record.windKt !== null && inKansas(record.lon, record.lat)), chosen: MetarObservation[] = [];
  for (const record of [...known.filter(item => first.includes(item.station)), ...known.filter(item => !first.includes(item.station))]) if (chosen.every(other => Math.hypot((other.lon - record.lon) * 0.78, other.lat - record.lat) >= apart)) chosen.push(record);
  return chosen.map(windOf);
}
export const windOf = (record: MetarObservation): Wind => ({ station: record.station, place: airport(record), lon: record.lon, lat: record.lat, from: record.windKt && !record.windVariable ? record.windDirDeg : null, mph: Math.round((record.windKt ?? 0) * MPH) });
const WAYS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
/** "12 mph from the south" */
export const windWords = ({ from, mph }: Pick<Wind, "from" | "mph">) => mph < 1 ? "calm" : `${mph} mph${from === null ? "" : ` from the ${WAYS[Math.round(from / 45) % 8]}`}`;
export function strongestWind(records: readonly MetarObservation[]): Wind | null {
  const known = records.filter(record => record.windKt !== null && inKansas(record.lon, record.lat));
  return known.length ? windOf(known.reduce((best, record) => record.windKt! > best.windKt! ? record : best)) : null;
}
/** An arrow that points where the wind is going, in the drawing's own units, around its middle. Longer is stronger. Calm air is a small diamond. */
export function windArrow({ from, mph }: Pick<Wind, "from" | "mph">, scale: number, more = 0): readonly (readonly [number, number])[] {
  const size = scale, wide = more * size;
  if (from === null) { const r = 3.4 * size + wide; return [[0, -r], [r, 0], [0, r], [0, -r], [0, r], [-r, 0]]; }
  const half = (Math.min(44, 12 + mph * 0.8) / 2) * size, head = 8 * size, shaft = 1.25 * size + wide, flare = 4.6 * size + wide * 1.9, tip = half + wide * 1.6, neck = half - head - wide * 0.4, tail = -half - wide;
  // Drawn pointing down the page, as a north wind blows, then turned.
  const turn = (from * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn), at = (x: number, y: number) => [x * c - y * s, x * s + y * c] as const;
  return [at(-shaft, tail), at(shaft, tail), at(shaft, neck), at(-shaft, tail), at(shaft, neck), at(-shaft, neck), at(-flare, neck), at(flare, neck), at(0, tip)];
}

export type Warnings = Readonly<{ /** Alerts the Weather Service drew a shape for, as paths on the model's drawing. */ shapes: readonly string[]; /** Counties named by an alert that has no shape of its own. */ named: ReadonlySet<string> }>;
const pathOf = (map: Pick<ArriveMap, "at">, shape: Geometry): string => (shape.type === "Polygon" ? [shape.coordinates] : shape.type === "MultiPolygon" ? shape.coordinates : [])
  .flatMap(rings => rings).map(ring => `M${ring.map(([lon, lat]) => drawn(map, lon, lat).map(value => value.toFixed(1)).join(" ")).join("L")}Z`).join("");
/** A tornado or thunderstorm warning covers the storm's own path, so its counties are not colored whole. Anything else is known by its counties. */
export function warningsNow(map: Pick<ArriveMap, "at">, active: readonly CountyAlert[], features: readonly Feature[], counties: readonly string[]): Warnings {
  const own = new Map(features.map(feature => [String(feature.id), feature])), shapes: string[] = [], named = new Set<string>();
  for (const alert of active) {
    const shape = own.get(`${alert.id}-geometry`), path = shape ? pathOf(map, shape.geometry) : "";
    if (path) shapes.push(path); else for (const fips of alert.counties) if (fips === WHOLE_STATE) counties.forEach(all => named.add(all)); else named.add(fips);
  }
  return { shapes, named };
}
