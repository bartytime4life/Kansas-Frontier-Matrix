// The opening view: where the sun is over Kansas at a given moment, the sky that goes with it, how brightly each town
// shines, and how a visitor's words find a county. Pure functions, shared by the server, the page, the 3D scene and the tests.
import { earthFixedToLocal, equatorialToEarthFixed, equatorialVector, greenwichSiderealDegrees, sunEquatorial, transform3, type Vec3 } from "./night-sky";
import { inKansas, KANSAS_CENTRE } from "./sun-chart";
import { toF } from "./surface-obs";
import type { MetarObservation } from "./aviation-weather";

export { KANSAS_CENTRE };
export type ArriveCounty = Readonly<{ fips: string; name: string; slug: string; path: string; label: readonly number[] }>;
export type ArriveMap = Readonly<{ width: number; height: number; at: Readonly<{ lon: number; lat: number; x: number; y: number; perLon: number; perLat: number }>; counties: readonly ArriveCounty[] }>;
export type Town = readonly [name: string, kind: string, county: string, lon: number, lat: number, people: number | null];

/** Longitude and latitude to the county drawing's own units. */
export const drawn = ({ at }: Pick<ArriveMap, "at">, lon: number, lat: number): [number, number] => [at.x + (lon - at.lon) * at.perLon, at.y + (at.lat - lat) * at.perLat];

const DEGREES = 180 / Math.PI;
/** East, north and up for something at this right ascension and declination, seen from one place. */
export const towards = (ra: number, dec: number, ms: number, lon: number, lat: number): Vec3 =>
  transform3(earthFixedToLocal(lon, lat), transform3(equatorialToEarthFixed(greenwichSiderealDegrees(ms)), equatorialVector(ra, dec)));
export const altitudeOf = (direction: Vec3) => Math.asin(Math.max(-1, Math.min(1, direction[2]))) * DEGREES;
export function sunFrom(ms: number, lon: number = KANSAS_CENTRE.lon, lat: number = KANSAS_CENTRE.lat) {
  const { ra, dec } = sunEquatorial(ms), direction = towards(ra, dec, ms, lon, lat);
  return { direction, altitude: altitudeOf(direction), morning: direction[0] > 0 };
}

export const SCENES = ["night", "dawn", "morning", "day", "evening", "dusk"] as const;
export type SceneName = typeof SCENES[number];
/** Which still picture fits a moment. The 3D view then takes over with the exact light. */
export function sceneAt(ms: number): SceneName {
  const { altitude, morning } = sunFrom(ms);
  if (altitude < -7) return "night";
  if (altitude < 1.5) return morning ? "dawn" : "dusk";
  if (altitude < 14) return morning ? "morning" : "evening";
  return "day";
}

type Color = readonly [number, number, number];
export type Palette = Readonly<{ top: Color; middle: Color; horizon: Color; below: Color; sun: Color; sunlight: number; skylight: number }>;
const hex = (value: string): Color => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255) as unknown as Color;
const stop = (altitude: number, top: string, middle: string, horizon: string, below: string, sun: string, sunlight: number, skylight: number) =>
  ({ altitude, top: hex(top), middle: hex(middle), horizon: hex(horizon), below: hex(below), sun: hex(sun), sunlight, skylight });
/** Sky colors by the sun's height: prairie night, dawn pink, wheat light, open blue. The colors are mood; the height is not. */
const SKY = [
  stop(-16, "#030716", "#081230", "#1c2f5e", "#070d20", "#9fb6e8", 0, 0.3),
  stop(-9, "#081130", "#1b2a60", "#5a4f8a", "#141a3a", "#9fb6e8", 0, 0.58),
  stop(-4, "#10235a", "#4a4590", "#ee8f7c", "#5c3f63", "#ff9a76", 0, 1.25),
  stop(0.5, "#17376f", "#6a5c9c", "#ffad70", "#a06a62", "#ff9f5e", 1.7, 0.9),
  stop(7, "#184a86", "#5486b8", "#fbd596", "#c9a67c", "#ffcb8c", 3, 1.05),
  stop(18, "#0d458a", "#2a78bd", "#c4dfe8", "#c3c3a4", "#ffe6bd", 3.4, 1.3),
  stop(40, "#0b4590", "#2273bf", "#b4dcf0", "#b9cdbf", "#fff4de", 3.4, 1.6),
];
export function paletteAt(altitude: number): Palette {
  const at = Math.max(SKY[0].altitude, Math.min(SKY.at(-1)!.altitude, altitude)), i = Math.min(SKY.length - 2, Math.max(0, SKY.findLastIndex(row => row.altitude <= at)));
  const a = SKY[i], b = SKY[i + 1], mix = (at - a.altitude) / (b.altitude - a.altitude), blend = (from: number, to: number) => from + (to - from) * mix;
  const color = (key: "top" | "middle" | "horizon" | "below" | "sun") => a[key].map((value, channel) => blend(value, b[key][channel])) as unknown as Color;
  return { top: color("top"), middle: color("middle"), horizon: color("horizon"), below: color("below"), sun: color("sun"), sunlight: blend(a.sunlight, b.sunlight), skylight: blend(a.skylight, b.skylight) };
}
/** The same colors kept low, so the land and its lights are the brightest things on the screen and white words stay readable. */
export function skyAt(altitude: number) {
  const colors = paletteAt(altitude), day = Math.max(0, Math.min(1, (altitude - 2) / 14)), low = 0.36 - 0.23 * Math.max(0, Math.min(1, (altitude + 8) / 20)), deep = [0.5, 0.85, 1.5];
  const kept = (color: readonly number[]) => color.map((part, i) => part * low * (1 + (deep[i] - 1) * day));
  return { top: kept(colors.top), middle: kept(colors.middle), horizon: kept(colors.horizon), below: kept(colors.below), sun: colors.sun.map(part => part * low) };
}

/** The opening's own sky and light by the sun's height: a morning and an evening of their own, one noon and one night. The colors are mood; the height and side of the sun are not. */
type Hour = Readonly<{ altitude: number; top: Color; middle: Color; horizon: Color; floor: Color; /** Color and strength of the light from the sun or moon, and of the light from the whole sky. */ sun: Color; power: number; sky: Color; fill: number }>;
const hour = (altitude: number, top: string, middle: string, horizon: string, floor: string, sun: string, power: number, sky: string, fill: number): Hour => ({ altitude, top: hex(top), middle: hex(middle), horizon: hex(horizon), floor: hex(floor), sun: hex(sun), power, sky: hex(sky), fill });
const NIGHT = hour(-14, "#0b1534", "#182a5c", "#3a5796", "#0b1430", "#9fb8ff", 0.75, "#5b7ad0", 0.52), NOON = hour(32, "#1f5fa6", "#3879b2", "#c9e2ec", "#4a6a7c", "#fff0d2", 1.75, "#9cc4ee", 0.36);
const MORNINGS = [NIGHT, hour(-6, "#17265a", "#4a4a85", "#e2948f", "#262b52", "#e6b4c4", 0.6, "#8088d0", 0.6), hour(0, "#1f4680", "#5f6d9c", "#f7b38c", "#33476a", "#ffbe8c", 1.15, "#8a9fdc", 0.42), hour(6, "#2a639f", "#45769f", "#f7cf9c", "#3f5a70", "#ffcf92", 1.55, "#86b0e0", 0.32), NOON];
const EVENINGS = [NIGHT, hour(-6, "#1a1f55", "#54407e", "#d9707a", "#2a2450", "#d8a0c8", 0.6, "#8a7ccc", 0.6), hour(0, "#263f78", "#6d5c8c", "#ff9a5c", "#3d3a60", "#ff9c5a", 1.25, "#9088cc", 0.44), hour(6, "#2c5c96", "#5a789c", "#ffbd72", "#4a5468", "#ffb868", 1.6, "#8ea6d8", 0.33), NOON];
export function openingSky(altitude: number, morning: boolean): Hour {
  const rows = morning ? MORNINGS : EVENINGS, at = Math.max(rows[0].altitude, Math.min(rows.at(-1)!.altitude, altitude)), i = Math.min(rows.length - 2, rows.findLastIndex(row => row.altitude <= at)), a = rows[i], b = rows[i + 1], mix = (at - a.altitude) / (b.altitude - a.altitude);
  const blend = (from: number, to: number) => from + (to - from) * mix, color = (key: "top" | "middle" | "horizon" | "floor" | "sun" | "sky") => a[key].map((value, channel) => blend(value, b[key][channel])) as unknown as Color;
  return { altitude: at, top: color("top"), middle: color("middle"), horizon: color("horizon"), floor: color("floor"), sun: color("sun"), power: blend(a.power, b.power), sky: color("sky"), fill: blend(a.fill, b.fill) };
}
/** Where something in the sky stands on the opening's picture, which looks north: east is on the right, and overhead is at the top. From 0 to 1 across and down to the horizon. */
export const onSky = (direction: Vec3): readonly [x: number, y: number] => [0.5 + 0.46 * direction[0], 1 - 0.92 * direction[2]];

const between = (value: number, from: number, to: number) => { const t = Math.max(0, Math.min(1, (value - from) / (to - from))); return t * t * (3 - 2 * t); };
/** 0 in daylight, 1 once the sun is well down at the town itself, so lights come on in the east first. */
export const lightsOn = (altitude: number) => 1 - between(altitude, -6, 0.5);
/** 0 until the sky is dark enough for stars, 1 in full night. */
export const starsOut = (altitude: number) => 1 - between(altitude, -14, -5);
/** A river gauge that answered, with the flow it last measured in cubic feet per second. */
export type Gauge = Readonly<{ site: string; lon: number; lat: number; flow: number }>;
/** Gauges inside Kansas that reported a flow in the past day. A gauge with no reading is left off rather than drawn as empty. */
export function gaugesNow(features: readonly { geometry?: { coordinates?: unknown } | null; properties?: Record<string, unknown> | null }[], now: number): Gauge[] {
  return features.flatMap(({ geometry, properties }) => {
    const [lon, lat] = Array.isArray(geometry?.coordinates) ? geometry.coordinates as unknown[] : [], flow = properties?.value;
    return typeof lon === "number" && typeof lat === "number" && typeof flow === "number" && flow > 0 && properties?.unit === "ft^3/s" && now - Date.parse(String(properties.observedAt)) < 86_400_000 && inKansas(lon, lat)
      ? [{ site: String(properties.monitoringLocationId ?? ""), lon, lat, flow }] : [];
  });
}
/** Ten times the water is one step larger, from a trickle to a flood. */
export const gaugeLight = (flow: number) => 4 + 2.6 * Math.max(0, Math.min(5, Math.log10(Math.max(0.1, flow)) + 1));

const whole = (value: number) => Math.round(value);
/** "Hays Rgnl, KS, US" is said as "Hays". */
const airport = ({ name, station }: MetarObservation) => name?.replace(/[,/].*$/, "").replace(/\s+(Rgnl|Regional|Muni|Municipal|Intl|International|Arpt|Airport|Fld|Field|Co|County)\b.*$/i, "").trim() || station;
export type Reading = Readonly<{ station: string; place: string; lon: number; lat: number; degrees: number; observedAt: string }>;
/** Stations spread as evenly as they can be, starting from the middle of the state, each with its own reading. */
export function spreadReadings(records: readonly MetarObservation[], count: number): Reading[] {
  const left = records.filter(record => record.tempC !== null && inKansas(record.lon, record.lat));
  const gap = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) => Math.hypot((a.lon - b.lon) * 0.78, a.lat - b.lat), chosen: MetarObservation[] = [];
  while (left.length && chosen.length < count) {
    const score = (record: MetarObservation) => chosen.length ? Math.min(...chosen.map(other => gap(other, record))) : -gap(KANSAS_CENTRE, record);
    const next = left.reduce((best, record) => score(record) > score(best) ? record : best);
    if (chosen.length && score(next) < 0.55) break;
    chosen.push(next); left.splice(left.indexOf(next), 1);
  }
  return chosen.map(record => ({ station: record.station, place: airport(record), lon: record.lon, lat: record.lat, degrees: whole(toF(record.tempC!)), observedAt: record.observedAt }));
}

export type Choice = Readonly<{ fips: string; county: string; town: string | null }>;
const plain = (value: string) => value.toLowerCase().replace(/\bcounty\b|[^a-z0-9 ]/g, " ").replace(/\bsaint\b/g, "st").replace(/\s+/g, " ").trim();
/** Counties and towns for a few typed letters: whole names first, then names that start that way, bigger towns first. */
export function findPlaces(words: string, counties: readonly Pick<ArriveCounty, "fips" | "name">[], towns: readonly Town[], limit = 6): Choice[] {
  const wanted = plain(words);
  if (!wanted) return [];
  const byName = new Map(counties.map(county => [county.name.replace(/ County$/, ""), county]));
  const rank = (name: string) => { const text = plain(name); return text === wanted ? 0 : text.startsWith(wanted) ? 1 : text.includes(` ${wanted}`) ? 2 : 9; };
  const rows = [
    ...counties.map(county => ({ rank: rank(county.name), size: Infinity, choice: { fips: county.fips, county: county.name, town: null } as Choice })),
    ...towns.flatMap(([name, , county, , , people]) => { const own = byName.get(county); return own ? [{ rank: rank(name), size: people ?? 0, choice: { fips: own.fips, county: own.name, town: name } as Choice }] : []; }),
  ].filter(row => row.rank < 9);
  return rows.sort((a, b) => a.rank - b.rank || b.size - a.size || a.choice.county.localeCompare(b.choice.county)).slice(0, limit).map(row => row.choice);
}

const CENTRAL = "America/Chicago";
const TIME = new Intl.DateTimeFormat("en-US", { timeZone: CENTRAL, hour: "numeric", minute: "2-digit" });
export const kansasTime = (ms: number) => TIME.format(ms).replace(/\u202f/g, " ");

/** The nearest airport reading to a place, if one is within about 75 miles, as on the Today page. */
export function readingNear(records: readonly MetarObservation[], lon: number, lat: number): Reading | null {
  let best: MetarObservation | null = null, least = 120;
  for (const record of records) {
    if (record.tempC === null) continue;
    const km = Math.hypot((record.lon - lon) * Math.cos((lat * Math.PI) / 180), record.lat - lat) * 111.2;
    if (km < least) { least = km; best = record; }
  }
  return best && { station: best.station, place: airport(best), lon: best.lon, lat: best.lat, degrees: whole(toF(best.tempC!)), observedAt: best.observedAt };
}

/** What the visitor did last time, kept on this device only: the county they chose, or that they use the full map. */
export const ARRIVE_KEY = "kfm-arrive-v1";
/** The county a visitor is on the way to, for this tab only, so its page can start from the picture the opening ended on. */
export const FROM_OPENING = "kfm-from-opening";
/** The last picture the opening drew, so the county page has it on screen while its own 3D starts. */
export const OPENING_PICTURE = "kfm-from-opening-picture";
export type Remembered = Readonly<{ map?: true; county?: string }>;
export function parseRemembered(raw: string | null): Remembered {
  try {
    const value = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
    return { ...(value?.map === true ? { map: true as const } : {}), ...(typeof value?.county === "string" && /^20\d{3}$/.test(value.county) ? { county: value.county } : {}) };
  } catch { return {}; }
}
/** Runs before the page is drawn: someone who uses the full map goes straight to it. Pressing Back still returns here. */
export const RETURNING = `try{var s=localStorage,w=JSON.parse(s.getItem("${ARRIVE_KEY}")||"{}"),n=performance.getEntriesByType("navigation")[0],t=sessionStorage;if(location.pathname==="/"&&(!n||n.type!=="back_forward")&&(w&&w.map===true||s.getItem("kfm.explorer.guide.dismissed.v2")==="1"||s.getItem("kfm-map-workspaces-v1"))&&!(Date.now()-t.getItem("kfm-arrive-sent")<5e3)){t.setItem("kfm-arrive-sent",Date.now());location.replace("/")}}catch(e){}`;
