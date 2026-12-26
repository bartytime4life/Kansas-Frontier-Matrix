// The journey's live chapter: the newest temperature at the airport station nearest each county, then the newest flow at
// the county's largest reporting river gauge. Every value is one instrument's own reading, with its own time; a county
// without one stays gray and low, and a source that did not answer is said to be down.
import type { FeatureCollection } from "geojson";
import type { MetarObservation } from "./aviation-weather";
import { divergingClass } from "./climate-scales";
import { clockTime, flowWords, gaugeReadings, miles, nearestObservation, skyWords, windWords } from "./county-today";
import { LOW, NO_DATA, root, type Frame, type JourneyCounty, type JourneyData } from "./journey-model";
import { toF } from "./surface-obs";

export type NowWeather = { retrievedAt: string; records: readonly MetarObservation[] };
export type NowRivers = { retrievedAt: string; data: FeatureCollection };
export type NowSource<T> = { data: T | null; failed: boolean };
export type NowLive = { weather: NowSource<NowWeather>; rivers: NowSource<NowRivers> };

/** One color for every ten degrees, from below 0 °F to 100 °F and up. */
export const HEAT_EDGES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
export const HEAT_RAMP = ["#dfe9ff", "#b9d0fb", "#8fb4f2", "#6396e3", "#4079c8", "#3a8f9e", "#5aa36c", "#a9ad4f", "#dda03f", "#e07b36", "#d14f37", "#b8324a"];
/** Cubic feet per second. */
export const RIVER_EDGES = [1, 10, 100, 1000, 10000];
export const RIVER_RAMP = ["#28506b", "#2c6f97", "#2f8fc0", "#4fb0dd", "#8bd0ef", "#d0effc"];
/** Flow where a river column stops growing. */
export const RIVER_TOP = 50000;
/** Kansas Central Time, for readings that belong to no one county. */
const CENTRAL = "20177";

const station = (record: MetarObservation) => record.name?.replace(/,.*$/, "") ?? record.station;
const degrees = (record: MetarObservation) => `${Math.round(toF(record.tempC!))}°F`;
const biggest = (county: JourneyCounty, flow: FeatureCollection) => gaugeReadings(county.gauges, flow).find(gauge => gauge.value !== null) ?? null;
export const nowPart = (t: number): "weather" | "rivers" => t < 0.5 ? "weather" : "rivers";

export function nowFrame(data: JourneyData, t: number, live: NowLive, picked: string | null, now: number): Frame {
  const part = nowPart(t), source = live[part], heights: Frame["heights"] = {}, colors: Frame["colors"] = {}, values: Frame["values"] = {};
  for (const county of data.counties) {
    const put = (height: number, color: string, value: string) => { heights[county.fips] = height; colors[county.fips] = color; values[county.fips] = value; };
    if (!source.data) put(LOW, NO_DATA, "");
    else if (part === "weather") {
      const near = nearestObservation(live.weather.data!.records, county.center);
      if (!near) { put(LOW, NO_DATA, "no station near enough"); continue; }
      const heat = toF(near.record.tempC!);
      put(Math.min(240, Math.max(LOW, (heat + 20) * 1.8)), HEAT_RAMP[divergingClass(HEAT_EDGES, heat)], degrees(near.record));
    } else {
      const gauge = biggest(county, live.rivers.data!.data);
      if (!gauge) put(LOW, NO_DATA, county.gauges.length ? "no flow reading" : "no river gauge");
      else put(root(Math.min(gauge.value!, RIVER_TOP), RIVER_TOP, 230), RIVER_RAMP[divergingClass(RIVER_EDGES, gauge.value!)], flowWords(gauge.value!));
    }
  }
  const what = part === "weather" ? "Newest temperature at the nearest airport station" : "Strongest river flow at a gauge in each county";
  return {
    key: `now-${part}-${source.data?.retrievedAt ?? "none"}`, heights, colors, values, lines: null,
    when: source.data ? clockTime(source.data.retrievedAt, picked ?? CENTRAL, now) : "",
    unit: source.data ? what : source.failed ? `No reading. The ${part === "weather" ? "weather" : "river"} source did not answer.` : "Reading the instruments…",
  };
}

export const DOWN = "did not answer, so nothing is shown. That does not mean there is nothing to report.";
/** What the card says for the chosen county, or for the whole state without one. */
export function nowWords(data: JourneyData, county: JourneyCounty | null, live: NowLive, now: number): { weather: string; rivers: string } {
  const say = <T,>(source: NowSource<T>, name: string, words: (value: T) => string) =>
    source.data ? `${words(source.data)}${source.failed ? " The latest refresh failed, so this is the last answer received." : ""}` : source.failed ? `The ${name} source ${DOWN}` : `Reading the ${name} report…`;
  return {
    weather: say(live.weather, "weather", ({ records }) => {
      if (county) {
        const near = nearestObservation(records, county.center);
        if (!near) return `No airport station near ${county.name} has reported in the past 90 minutes.`;
        const { record, km } = near, sky = skyWords(record);
        return `${degrees(record)}${sky && `, ${sky}`}. ${windWords(record)}. Read at ${clockTime(record.observedAt, county.fips, now)} at ${station(record)}, ${miles(km)} from the middle of ${county.name}.`;
      }
      const inKansas = records.filter(record => record.tempC !== null && /, KS\b/.test(record.name ?? "")).sort((a, b) => a.tempC! - b.tempC!);
      if (!inKansas.length) return "No Kansas airport station has reported in the past 90 minutes.";
      const [cold, warm] = [inKansas[0], inKansas.at(-1)!];
      return `${inKansas.length} Kansas airport ${inKansas.length === 1 ? "station has" : "stations have"} reported in the past 90 minutes, from ${degrees(cold)} at ${station(cold)} to ${degrees(warm)} at ${station(warm)}.`;
    }),
    rivers: say(live.rivers, "river", ({ data: flow }) => {
      if (county) {
        if (!county.gauges.length) return `No USGS river gauge in ${county.name} is listed as reporting flow.`;
        const gauge = biggest(county, flow);
        return gauge ? `${gauge.name}: ${flowWords(gauge.value!)}${gauge.observedAt ? `, read at ${clockTime(gauge.observedAt, county.fips, now)}` : ""}.` : `No river gauge in ${county.name} has a flow reading right now.`;
      }
      const all = data.counties.flatMap(item => biggest(item, flow) ?? []);
      if (!all.length) return "No Kansas river gauge has a flow reading right now.";
      const most = all.reduce((a, b) => b.value! > a.value! ? b : a);
      return `The most water is passing ${most.name}: ${flowWords(most.value!)}${most.observedAt ? `, read at ${clockTime(most.observedAt, CENTRAL, now)}` : ""}.`;
    }),
  };
}
