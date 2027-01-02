// Reads the site's live feeds for one county, for the first part of its page. Nothing here is estimated: a reading is the provider's, or missing.
import type { Feature, FeatureCollection } from "geojson";
import type { MetarObservation } from "./aviation-weather";
import type { CountyAlert } from "./county-alerts";
import { countyDroughtShares, USDM_CATEGORIES, type CountyDrought, type DroughtMap } from "./drought-monitor";
import { distanceKm } from "./growing-degree-days";
import { skyCover } from "./surface-obs";

/** A county as the page needs it. Gauges are the USGS stream gauges listed as still reporting: [site number, readable name]. */
export type TodayCounty = Readonly<{ slug: string; name: string; fips: string; center: readonly [number, number]; gauges: readonly (readonly [string, string])[] }>;

export const KM_PER_MILE = 1.609344;
export const miles = (km: number) => { const value = Math.round(km / KM_PER_MILE); return value < 1 ? "less than a mile" : value === 1 ? "1 mile" : `${value} miles`; };

/** Four western counties keep Mountain Time; the rest of Kansas keeps Central. */
const MOUNTAIN = new Set(["20071", "20075", "20181", "20199"]);
export const countyTimeZone = (fips: string) => MOUNTAIN.has(fips) ? "America/Denver" : "America/Chicago";
export function clockTime(value: string | number, fips: string, now: number): string {
  const at = typeof value === "number" ? value : Date.parse(value), timeZone = countyTimeZone(fips);
  if (!Number.isFinite(at)) return "an unknown time";
  const day = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(ms);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(at);
  return day(at) === day(now) ? time : `${new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" }).format(at)}, ${time}`;
}

/** The same moment in as few words as a small button holds: "7:50 AM", "7:50 AM Sat", or "Jan 9" when it is days away. */
export function shortTime(value: string, fips: string, now: number): string {
  const at = Date.parse(value), timeZone = countyTimeZone(fips), say = (options: Intl.DateTimeFormatOptions, ms = at) => new Intl.DateTimeFormat("en-US", { timeZone, ...options }).format(ms);
  if (!Number.isFinite(at)) return "an unknown time";
  if (at - now > 6 * 86_400_000) return say({ month: "short", day: "numeric" });
  const time = say({ hour: "numeric", minute: "2-digit" });
  return say({ dateStyle: "short" }) === say({ dateStyle: "short" }, now) ? time : `${time} ${say({ weekday: "short" })}`;
}

/** When an alert starts, if it hasn't yet, and when it ends, by the county's own clock. */
export function alertTimes(alert: Pick<CountyAlert, "onset" | "ends" | "expires">, fips: string, now: number, say: (value: string, fips: string, now: number) => string = clockTime): { starts: string | null; until: string | null } {
  const until = alert.ends ?? alert.expires;
  return { starts: alert.onset && Date.parse(alert.onset) > now ? say(alert.onset, fips, now) : null, until: until ? say(until, fips, now) : null };
}

/** The growing season to show: this year's from April on, and last year's before then. `day` is YYYY-MM-DD. */
export const seasonYear = (day: string) => Number(day.slice(0, 4)) - (day.slice(5) < "04-01" ? 1 : 0);

// ---- Weather: the nearest airport station that reports a temperature ----
/** Farther than this and the page says there is no station near enough. */
export const STATION_REACH_KM = 120;
export function nearestObservation(records: readonly MetarObservation[], [lon, lat]: readonly [number, number]): { record: MetarObservation; km: number } | null {
  let best: { record: MetarObservation; km: number } | null = null;
  for (const record of records) {
    if (record.tempC === null) continue;
    const km = distanceKm(lon, lat, record.lon, record.lat);
    if (km <= STATION_REACH_KM && (!best || km < best.km)) best = { record, km };
  }
  return best;
}
const DESCRIPTOR: Record<string, string> = { MI: "shallow", PR: "partial", BC: "patchy", DR: "low drifting", BL: "blowing", FZ: "freezing" };
const PHENOMENON: Record<string, string> = { DZ: "drizzle", RA: "rain", SN: "snow", SG: "snow grains", IC: "ice crystals", PL: "sleet", GR: "hail", GS: "small hail", UP: "precipitation", BR: "mist", FG: "fog", FU: "smoke", VA: "ash", DU: "dust", SA: "sand", HZ: "haze", PY: "spray", PO: "dust whirls", SQ: "squalls", FC: "funnel cloud", SS: "sandstorm", DS: "dust storm" };
/** METAR present-weather codes in words: "-RA BR" is "light rain, mist". A code this does not know is left as reported. */
export function weatherWords(codes: string | null): string | null {
  if (!codes?.trim()) return null;
  return codes.trim().split(/\s+/).map(code => {
    const [, sign, body] = code.match(/^(\+|-|VC)?([A-Z]*)$/) ?? [];
    if (!body) return code;
    let thunder = false, shower = false;
    const before: string[] = [], what: string[] = [];
    for (const part of body.match(/../g) ?? []) {
      if (part === "TS") thunder = true;
      else if (part === "SH") shower = true;
      else if (DESCRIPTOR[part]) before.push(DESCRIPTOR[part]);
      else if (PHENOMENON[part]) what.push(PHENOMENON[part]);
      else return code;
    }
    if (body.length % 2) return code;
    const fall = [...before, what.join(" and ") + (shower ? `${what.length ? " " : ""}showers` : "")].filter(Boolean).join(" ");
    const words = thunder ? `thunderstorm${fall ? ` with ${sign === "+" ? "heavy " : sign === "-" ? "light " : ""}${fall}` : ""}` : `${sign === "+" ? "heavy " : sign === "-" ? "light " : ""}${fall}`;
    return sign === "VC" ? `${words} nearby` : words;
  }).join(", ");
}
const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const SKY: Record<string, string> = { clear: "clear sky", few: "a few clouds", scattered: "scattered clouds", broken: "mostly cloudy", overcast: "overcast", obscured: "sky hidden" };
const mph = (knots: number) => Math.round(knots * 1.150779);
export const windWords = (record: MetarObservation) => record.windKt === null ? "Wind not reported" : record.windKt === 0 ? "Calm"
  : `Wind ${record.windVariable || record.windDirDeg === null ? "variable" : `from the ${COMPASS[Math.round(record.windDirDeg / 45) % 8]}`} at ${mph(record.windKt)} mph${record.gustKt ? `, gusts to ${mph(record.gustKt)}` : ""}`;
export const skyWords = (record: MetarObservation) => [weatherWords(record.weather), SKY[skyCover(record)]].filter(Boolean).join(", ");

// ---- Rivers ----
export type GaugeReading = Readonly<{ site: string; name: string; value: number | null; observedAt: string | null; note: string | null }>;
/** The county's gauges with their latest flow, largest first; a gauge with no current value goes last with the reason USGS gives. */
export function gaugeReadings(gauges: TodayCounty["gauges"], flow: FeatureCollection): GaugeReading[] {
  const latest = new Map<string, Record<string, unknown>>(flow.features.map(feature => [String(feature.properties?.monitoringLocationId ?? ""), feature.properties ?? {}]));
  return gauges.map(([site, name]) => {
    const p = latest.get(`USGS-${site}`);
    const value = typeof p?.value === "number" && Number.isFinite(p.value) ? p.value : null;
    const qualifier = typeof p?.qualifier === "string" ? p.qualifier.toUpperCase() : "";
    const note = !p ? "no reading in the past 24 hours" : value !== null ? null : qualifier.includes("ICE") ? "no flow figure, ice at the gauge" : qualifier.includes("BACKWATER") ? "no flow figure, water backed up at the gauge" : "no flow figure reported";
    return { site, name, value, observedAt: typeof p?.observedAt === "string" ? p.observedAt : null, note };
  }).sort((a, b) => (b.value ?? -Infinity) === (a.value ?? -Infinity) ? a.name.localeCompare(b.name) : (b.value ?? -Infinity) - (a.value ?? -Infinity));
}
export const flowWords = (value: number) => value === 0 ? "no flow" : `${value.toLocaleString("en-US", { maximumFractionDigits: Math.abs(value) < 10 ? 2 : Math.abs(value) < 100 ? 1 : 0 })} cubic feet per second`;

// ---- Drought and smoke: measured over the county's own outline ----
const only = (counties: FeatureCollection, fips: string): FeatureCollection => ({ type: "FeatureCollection", features: counties.features.filter(feature => feature.properties?.geoid === fips) });
export const countyDrought = (map: Pick<DroughtMap, "data">, counties: FeatureCollection, fips: string): CountyDrought | null => countyDroughtShares(map.data, only(counties, fips))[0] ?? null;
export const share = (value: number) => value >= 99.95 ? "all" : value < 1 ? "under 1%" : `${Math.round(value)}%`;
export function droughtSentence(county: CountyDrought): string {
  if (county.worst < 0) return "No part of the county is abnormally dry or in drought.";
  const of = (value: number) => value >= 99.95 ? "all of the county" : `${share(value)} of the county`;
  if (county.worst === 0) return `Abnormally dry on ${of(county.shares[0])}. None of it is in drought.`;
  const worst = USDM_CATEGORIES[county.worst];
  return `Drought covers ${of(county.shares[1])}.${county.worst > 1 ? ` The worst is ${worst.name.toLowerCase()} (${worst.id}), on ${of(county.shares[county.worst])}.` : ""}`;
}
/** Each category's own share of the county (the monitor's shares are cumulative), with what is left over first. */
export function droughtBands(county: CountyDrought) {
  const own = county.shares.map((value, i) => Math.max(0, value - (county.shares[i + 1] ?? 0)));
  return [{ id: "none", name: "Not dry", color: "#2c3b4c", share: Math.max(0, 100 - county.shares[0]) },
    ...USDM_CATEGORIES.map((category, i) => ({ id: category.id as string, name: category.name as string, color: category.color as string, share: own[i] }))].filter(band => band.share > 0);
}
const SMOKE = ["NA", "Light", "Medium", "Heavy"] as const;
/** The densest smoke NOAA's analysts drew over the county in the feed's window, and how much of the county all of it covers. */
export function countySmoke(smoke: FeatureCollection, counties: FeatureCollection, fips: string): { density: typeof SMOKE[number]; percent: number } | null {
  const data = { type: "FeatureCollection" as const, features: smoke.features.flatMap(feature => {
    const dm = SMOKE.indexOf(feature.properties?.density);
    return dm < 0 ? [] : [{ type: "Feature", geometry: feature.geometry, properties: { dm } } as Feature];
  }) } as DroughtMap["data"];
  const county = countyDroughtShares(data, only(counties, fips))[0];
  if (!county) throw new Error("The county outline is missing.");
  return county.worst < 0 ? null : { density: SMOKE[county.worst], percent: county.shares[0] };
}

/** Counties named by an alert in force, for shading the map. */
export const namedCounties = (alerts: readonly CountyAlert[]) => new Set(alerts.flatMap(alert => alert.counties));
