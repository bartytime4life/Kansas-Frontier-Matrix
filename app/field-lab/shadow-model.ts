// The Shadow Stick's arithmetic: how high the sun stood, from a stick and its shadow; how far north that puts the
// visitor; how far off it could be; and the size of the Earth from two shadows. Checked a second way in the tests.
import { solarParameters, sunEvent } from "../sun-chart";

const RAD = Math.PI / 180;
/** A meter stick, in inches. Every length here is in inches. */
export const METER = 39.37;
/** What a careful hand can still get wrong: a quarter inch in the reading, a quarter of the soft edge, and a stick leaning one degree. */
export const SLIP = 0.25, LEAN = 1;
export type Try = Readonly<{ /** The day, as 2027-01-02. */ date: string; stick: number; shadow: number; /** The town's id. */ town: string }>;

const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`), julian = (ms: number) => ms / 86_400_000 + 2_440_587.5;
/** The moment the sun is highest, when the shadow is shortest. */
export const solarNoon = (date: string, lon: number) => sunEvent(dayOf(date), 38.5, lon, "noon")!;
/** How far north of the equator the sun stands at that moment, in degrees. */
export const sunNorth = (date: string, lon: number) => solarParameters(julian(solarNoon(date, lon))).declination;
/** How high the sun looks, in degrees, from a stick and its shadow. */
export const sunHeight = (stick: number, shadow: number) => Math.atan2(stick, shadow) / RAD;
/** Air bends sunlight, so the sun looks a little higher than it is: about 2 minutes of arc on a winter noon (Bennett's formula). */
const lifted = (seen: number) => 1 / 60 / Math.tan((seen + 7.31 / (seen + 4.4)) * RAD);

/** How far north a shadow puts the visitor, in degrees. */
export const latitudeFrom = ({ date, stick, shadow }: Omit<Try, "town">, lon: number) => { const seen = sunHeight(stick, shadow); return 90 - (seen - lifted(seen)) + sunNorth(date, lon); };
/** The shadow a stick should have at a place, for the worked example and the drawing. */
export function shadowAt(lat: number, lon: number, date: string, stick: number) { const real = 90 - lat + sunNorth(date, lon); let seen = real; for (let i = 0; i < 4; i++) seen = real + lifted(seen); return stick / Math.tan(seen * RAD); }
/** The sun is a disk half a degree wide, so a shadow's edge is soft. This is how wide the soft part is. */
export const softEdge = (stick: number, shadow: number) => stick / Math.sin(sunHeight(stick, shadow) * RAD) ** 2 * 0.533 * RAD;
/** How far off one try could be, in degrees north or south. */
export function slack({ stick, shadow }: Pick<Try, "stick" | "shadow">) {
  const inches = Math.hypot(SLIP, softEdge(stick, shadow) / 4, stick * Math.sin(LEAN * RAD)); return inches * Math.sin(sunHeight(stick, shadow) * RAD) ** 2 / stick / RAD;
}
/** Miles in one degree north, near this latitude. The Earth is a little flat, so it changes slightly. */
export const milesPerDegree = (lat: number) => (111_132.954 - 559.822 * Math.cos(2 * lat * RAD) + 1.175 * Math.cos(4 * lat * RAD)) / 1609.344;

export type Reading = Readonly<{ lat: number; /** Degrees it could be off, either way. */ off: number; each: readonly number[] }>;
/** Several tries together: their middle value, and a band that narrows as tries are added. Every try counts the same. */
export function together(tries: readonly Try[], lonOf: (town: string) => number): Reading {
  const each = tries.map(item => latitudeFrom(item, lonOf(item.town))), lat = each.reduce((a, b) => a + b, 0) / each.length;
  // If the tries disagree by more than careful hands should, the band widens to match them.
  const hands = Math.hypot(...tries.map(slack)) / tries.length, spread = each.length > 1 ? Math.sqrt(each.reduce((sum, value) => sum + (value - lat) ** 2, 0) / (each.length - 1) / each.length) : 0;
  return { lat, off: Math.max(hands, spread), each };
}

export type Earth = Readonly<{ /** Degrees between the two places, from the shadows alone. */ angle: number; off: number; /** Miles north to south between them. */ miles: number; around: number | null; low: number | null; high: number | null }>;
/** The real distance around the Earth through the poles, in miles (WGS 84). */
export const AROUND = 24_860;
/** Two shadows and the miles between them give the whole circle. When the two places are too close to tell apart, it says nothing. */
export function earthFrom(a: Reading, b: Reading, latA: number, latB: number): Earth {
  const north = latA >= latB ? 1 : -1, angle = (a.lat - b.lat) * north, off = Math.hypot(a.off, b.off), miles = Math.abs(latA - latB) * milesPerDegree((latA + latB) / 2), clear = angle > off * 1.5;
  return { angle, off, miles, around: clear ? 360 / angle * miles : null, low: clear ? 360 / (angle + off) * miles : null, high: clear ? 360 / (angle - off) * miles : null };
}

/** A measurement to send to somebody else. It goes after the # in the link, which browsers do not send to the site. */
export const sendMark = ({ date, stick, shadow, town }: Try) => `#with=${date},${town},${Number(stick.toFixed(2))},${Number(shadow.toFixed(2))}`;
export function readMark(hash: string, knows: (town: string) => boolean): Try | null {
  const found = /^#with=(\d{4}-\d\d-\d\d),(\d{1,10}),(\d{1,3}(?:\.\d{1,2})?),(\d{1,4}(?:\.\d{1,2})?)$/.exec(hash); if (!found) return null;
  const item = { date: found[1], town: found[2], stick: Number(found[3]), shadow: Number(found[4]) }; return knows(item.town) && isTry(item) ? item : null;
}
export const isTry = (item: unknown): item is Try => {
  const { date, stick, shadow, town } = (item ?? {}) as Partial<Try>;
  return typeof date === "string" && /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(dayOf(date)) && typeof town === "string" && /^\d{1,10}$/.test(town) && typeof stick === "number" && stick >= 6 && stick <= 240 && typeof shadow === "number" && shadow >= 0.5 && shadow <= 2000;
};
