"use client";

// One year slider for every released county table: the map redraws the county lines in force that year (Newberry
// atlas, to 2000) and shades them by the chosen measure; the strip under it is the statewide total through time.
// Nothing is interpolated: a year between censuses shows the latest census before it, and is labelled that way.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { inAddress, keepInAddress, wholeNumber } from "../kept-in-address";
import type { TimeData, TimeLayerId } from "../kansas-through-time";
import type { MapCounty, MapEra } from "../kansas-county-map";
import { ERA_KIND_LABELS, eraViewBox } from "../kansas-county-map-view";
import { GROWTH_RAMP, RAMP as SHADES } from "../chart-colors.mjs";
import { FLOW_EDGES, FLOW_RAMP, GROUNDWATER_EDGES, GROUNDWATER_LABELS, GROUNDWATER_RAMP, PDSI_EDGES, PDSI_LABELS, PDSI_RAMP, RAIN_EDGES, RAIN_LABELS, RAIN_RAMP, TEMP_EDGES, TEMP_LABELS, TEMP_RAMP, degreesDelta, divergingClass, groundwaterClass, pdsiClass, pdsiText } from "../climate-scales";
import type { KansasStory } from "../kansas-stories";
import { comesLater, LATER_HREF, type LaterFigures } from "./later";
import { KansasStories } from "./stories";
import { openingYear, TimeStage } from "./time-stage";
import styles from "./through-time.module.css";

export type TimeMap = { width: number; height: number; counties: MapCounty[]; eras: MapEra[]; through: string };

/** Layers about people. The others name their own, so that a color always means the same thing. */
export const RAMP = SHADES.people;
export const NO_COUNT = "#1c2733";

type Layer = {
  id: TimeLayerId; label: string; unit: string; edges: readonly number[]; from: number; to: (data: TimeData) => number; note: string;
  /** Diverging layers bring their own colors and class names. */
  ramp?: readonly string[]; labels?: readonly string[];
  /** A class rule other than divergingClass, for scales whose classes close on the other side of an edge. */
  classify?: (value: number) => number;
};

const CLIMATE_LAYERS = new Set<TimeLayerId>(["temp", "rain", "drought"]);
export const isClimate = (layer: TimeLayerId) => CLIMATE_LAYERS.has(layer);
/** Layers measured against a normal: drawn on a diverging scale, with a strip of yearly bars above and below it. */
export const isDiverging = (layer: TimeLayerId) => isClimate(layer) || layer === "rivers" || layer === "groundwater" || layer === "growth";
const GROWTH_EDGES = [-30, -15, -5, 5, 25, 75] as const;
const GROWTH_LABELS = ["Lost 30% or more", "Lost 15–30%", "Lost 5–15%", "Within 5%", "Grew 5–25%", "Grew 25–75%", "Grew 75% or more"] as const;
const RIVER_LABELS = ["Under 25% of its median", "25–50%", "50–80%", "80–125%", "125–200%", "200–400%", "400% or more"] as const;

export const LAYERS: Layer[] = [
  { id: "people", label: "People", unit: "people counted", edges: [1000, 3000, 10000, 30000, 100000], from: 1860, to: data => data.censusYears.at(-1)!, note: "Census counts, 1860–2020, for each county as it existed that year." },
  { id: "density", label: "People per square mile", unit: "people per square mile", edges: [2, 6, 18, 50, 150], from: 1860, to: data => data.censusYears.at(-1)!, note: "Census count divided by the area of the boundary in force on census day." },
  { id: "storms", label: "Storm records", unit: "NOAA records that decade", edges: [10, 30, 60, 120, 250], ramp: SHADES.shaken, from: 1950, to: data => data.stormLast, note: "NOAA Storm Events records by decade. Only tornadoes were recorded in 1950–54, then tornado, hail and wind until 1995." },
  { id: "quakes", label: "Earthquakes", unit: "earthquakes that year", edges: [1, 3, 10, 30, 100], ramp: SHADES.shaken, from: 1973, to: data => data.quakeYears[1], note: "USGS earthquakes centered in the county. Few small Kansas earthquakes were located before 2014." },
  { id: "temp", label: "Temperature", unit: "against each county’s 1901–2000 average", edges: TEMP_EDGES, ramp: TEMP_RAMP, labels: TEMP_LABELS, from: 1895, to: data => data.climateYears[1], note: "The year’s average temperature against the county’s own 1901–2000 average. NOAA nClimDiv county estimates: station records gridded and averaged over each county, not single thermometer readings." },
  { id: "rain", label: "Rain and snow", unit: "of each county’s 1901–2000 average", edges: RAIN_EDGES, ramp: RAIN_RAMP, labels: RAIN_LABELS, from: 1895, to: data => data.climateYears[1], note: "The year’s precipitation as a share of the county’s own 1901–2000 average. NOAA nClimDiv county estimates." },
  { id: "drought", label: "Drought", unit: "Palmer Drought Severity Index, year average", edges: PDSI_EDGES, ramp: PDSI_RAMP, labels: PDSI_LABELS, classify: pdsiClass, from: 1895, to: data => data.climateYears[1], note: "The year’s average Palmer Drought Severity Index, NOAA’s measure of soil moisture against the county’s normal. NOAA nClimDiv county estimates." },
  { id: "rivers", label: "Rivers", unit: "of each gauge’s 1991–2020 median flow", edges: FLOW_EDGES, ramp: FLOW_RAMP, labels: RIVER_LABELS, from: 1896, to: data => data.flowYears[1], note: "The water year’s mean flow at the county’s USGS stream gauges, each as a share of that gauge’s own 1991–2020 median (the middle gauge where a county has several). Dark, unshaded counties had no gauge with a long enough record measuring that whole year. A river carries water from upstream, and dams, irrigation and groundwater pumping change it, so this is the rivers, not the rain." },
  { id: "wheat", label: "Wheat", unit: "acres of winter wheat harvested", edges: [20000, 50000, 100000, 150000, 250000], ramp: SHADES.wheat, from: 1926, to: data => data.cropYears[1], note: "USDA NASS county estimates of winter wheat harvested. Dark, unshaded counties are years NASS did not publish separately (it folds them into a combined district row), not zero; NASS has no county estimates for 2024." },
  { id: "corn", label: "Corn", unit: "acres of corn harvested for grain", edges: [2000, 10000, 25000, 50000, 100000], ramp: SHADES.corn, from: 1958, to: data => data.cropYears[1], note: "USDA NASS county estimates of corn harvested for grain. Dark, unshaded counties are years NASS did not publish separately, not zero. Much of the corn in the west is irrigated from the High Plains aquifer; compare the Groundwater layer." },
  { id: "cattle", label: "Cattle", unit: "cattle and calves on hand January 1", edges: [10000, 25000, 50000, 100000, 200000], ramp: SHADES.plain, from: 1975, to: data => Math.min(data.cattleYears[1], data.last), note: "USDA NASS county estimates of all cattle and calves on hand each January 1, feedlot cattle included. Dark, unshaded counties are years NASS did not publish separately, not zero. The southwest's big numbers are its feedlots, which grew beside the irrigated corn and sorghum that feed them." },
  { id: "poverty", label: "Poverty", unit: "of people in poverty (estimate)", edges: [8, 10, 12, 14, 17], from: 1993, to: data => data.povertyYears[1], note: "The Census Bureau's Small Area Income and Poverty Estimates: the share of each county's people living below the poverty line. These are model estimates with a 90% range, not counts; small counties' ranges are wide. Dark, unshaded counties in 1994 and 1996 are years with no county estimates, not zero. Counties with a university read higher, because poverty counts students living off campus." },
  { id: "growth", label: "Growth since 1980", unit: "people since the 1980 census", edges: GROWTH_EDGES, ramp: GROWTH_RAMP, labels: GROWTH_LABELS, from: 1980, to: data => Math.min(data.growthYears[1], data.last), note: "Each county's population against its own 1980 census count: the Census Bureau's July 1 estimate for each later year (intercensal to 2019, the Census Bureau’s newest estimates after). Estimates, not counts, and a small county's estimate can move by more than its real change in one year. Slate shows population loss, gray shows little change and rose shows growth." },
  { id: "older", label: "Age 65 and older", unit: "of people 65 or older (estimate)", edges: [12, 15, 18, 21, 25], from: 1990, to: data => Math.min(data.olderYears[1], data.last), note: "The share of each county's people who were 65 or older on July 1, from the Census Bureau's age estimates (intercensal to 2019, the Census Bureau’s newest estimates after). Estimates, not counts. A county shades lighter as its older share grows, which can mean more older people or fewer young ones; the county pages show both." },
  { id: "homes", label: "New homes", unit: "new homes permitted", edges: [10, 50, 200, 1000, 3000], ramp: SHADES.plain, from: 1990, to: data => Math.min(data.homesYears[1], data.last), note: "New housing units authorized by building permits each year, from the Census Bureau's Building Permits Survey, with its estimates for permit offices that did not answer. Only places that issue permits report, and much of rural Kansas has none, so a county's count is the homes permitted in its permit places. Dark, unshaded counties had no reporting permit place that year, which is not the same as no building. A permit is permission to build, not a finished home." },
  { id: "uninsured", label: "Uninsured", unit: "of people under 65 uninsured (estimate)", edges: [6, 8, 10, 12, 15], from: 2008, to: data => data.uninsuredYears[1], note: "The Census Bureau's Small Area Health Insurance Estimates: the share of each county's people under 65 with no health insurance when surveyed. These are model estimates with a 90% range, not counts; small counties' ranges are wide. People 65 and older are not estimated, because nearly all have Medicare." },
  { id: "jobs", label: "Jobs", unit: "paid private employees in mid-March", edges: [500, 1500, 5000, 15000, 50000], ramp: SHADES.plain, from: 1998, to: data => Math.min(data.jobsYears[1], data.last), note: "Paid employees at private businesses in the week of March 12, from the Census Bureau's County Business Patterns. No self-employed, no government workers and almost no farm work, so farming counties look smaller than their real work. Dark, unshaded counties are years the Census Bureau withheld the county total to protect a business, not zero. Since 2007 it adds a little noise to every count." },
  { id: "groundwater", label: "Groundwater", unit: "from each well’s 1961–1970 level", edges: GROUNDWATER_EDGES, ramp: GROUNDWATER_RAMP, labels: GROUNDWATER_LABELS, classify: groundwaterClass, from: 1961, to: data => data.groundwaterYears[1], note: "How far the water table in the county’s wells stood below or above each well’s own 1961–1970 winter level (the middle well where a county has several), measured each winter before irrigation pumping starts. Dark, unshaded counties had no well with a 1961–1970 level measured that winter. Most western wells reach the High Plains (Ogallala) aquifer. The federal record ends with winter 2015. Later winters are Kansas Geological Survey readings of the same wells, and a county needs at least three, so fewer counties are shaded. A step between 2015 and 2016 comes from that change, not from the water." },
];

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const tenth = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** The value a county shows in a year, and the period it comes from; null when the layer has nothing for that year. */
export function valueAt(data: TimeData, layer: TimeLayerId, fips: string, year: number): { value: number | null; period: string } | null {
  if (layer === "temp" || layer === "rain" || layer === "drought") {
    const index = year - data.climateYears[0];
    if (index < 0 || year > data.climateYears[1]) return null;
    return { value: data[layer][fips]?.[index] ?? null, period: String(year) };
  }
  if (layer === "rivers") {
    const index = year - data.flowYears[0];
    if (index < 0 || year > data.flowYears[1]) return null;
    return { value: data.rivers[fips]?.[index] ?? null, period: `water year ${year}` };
  }
  if (layer === "groundwater") {
    const index = year - data.groundwaterYears[0];
    if (index < 0 || year > data.groundwaterYears[1]) return null;
    return { value: data.groundwater[fips]?.[index] ?? null, period: `winter ${year}` };
  }
  if (layer === "wheat" || layer === "corn") {
    const index = year - data.cropYears[0];
    if (year < (layer === "corn" ? 1958 : data.cropYears[0]) || year > data.cropYears[1]) return null;
    return { value: data[layer][fips]?.[index] ?? null, period: String(year) };
  }
  if (layer === "cattle") {
    if (year < data.cattleYears[0] || year > data.cattleYears[1]) return null;
    return { value: data.cattle[fips]?.[year - data.cattleYears[0]] ?? null, period: `January 1, ${year}` };
  }
  if (layer === "growth") {
    if (year < data.growthYears[0] || year > data.growthYears[1]) return null;
    return { value: data.growth[fips]?.[year - data.growthYears[0]] ?? null, period: year === data.growthYears[0] ? `${year} census` : `July 1, ${year} estimate` };
  }
  if (layer === "uninsured") {
    if (year < data.uninsuredYears[0] || year > data.uninsuredYears[1]) return null;
    return { value: data.uninsured[fips]?.[year - data.uninsuredYears[0]] ?? null, period: String(year) };
  }
  if (layer === "homes") {
    if (year < data.homesYears[0] || year > data.homesYears[1]) return null;
    return { value: data.homes[fips]?.[year - data.homesYears[0]] ?? null, period: String(year) };
  }
  if (layer === "jobs") {
    if (year < data.jobsYears[0] || year > data.jobsYears[1]) return null;
    return { value: data.jobs[fips]?.[year - data.jobsYears[0]] ?? null, period: `March ${year}` };
  }
  if (layer === "older") {
    if (year < data.olderYears[0] || year > data.olderYears[1]) return null;
    return { value: data.older[fips]?.[year - data.olderYears[0]] ?? null, period: `July 1, ${year} estimate` };
  }
  if (layer === "poverty") {
    if (year < data.povertyYears[0] || year > data.povertyYears[1]) return null;
    return { value: data.poverty[fips]?.[year - data.povertyYears[0]] ?? null, period: String(year) };
  }
  if (layer === "people" || layer === "density") {
    let index = -1;
    data.censusYears.forEach((census, i) => { if (census <= year) index = i; });
    if (index < 0) return null;
    return { value: data[layer][fips]?.[index] ?? null, period: `${data.censusYears[index]} census` };
  }
  if (layer === "storms") {
    const index = data.stormDecades.indexOf(Math.floor(year / 10) * 10);
    if (index < 0 || year > data.last) return null;
    return { value: data.storms[fips]?.[index] ?? 0, period: `${data.stormDecades[index]}s` };
  }
  const index = year - data.quakeYears[0];
  if (index < 0 || year > data.quakeYears[1]) return null;
  return { value: data.quakes[fips]?.[index] ?? 0, period: String(year) };
}

export const classOf = divergingClass;

/** The fill for a value on a layer's own scale; the sequential ramp unless the layer brings its own. */
export const shadeOf = (layer: Layer, value: number | null | undefined) => value === null || value === undefined ? NO_COUNT : (layer.ramp ?? RAMP)[layer.classify ? layer.classify(value) : classOf(layer.edges, value)];

/** Class labels. Counts get closed ranges ("0", "1–2", "3–9"); density shares its edges. */
export function legendLabels(layer: TimeLayerId, edges: readonly number[]) {
  const counts = layer !== "density" && layer !== "poverty" && layer !== "older" && layer !== "uninsured";
  const range = (from: number, to: number) => from === to ? format(layer, from) : `${format(layer, from)} – ${format(layer, to)}`;
  return [
    counts ? range(0, edges[0] - 1) : `Under ${format(layer, edges[0])}`,
    ...edges.slice(0, -1).map((edge, i) => counts ? range(edge, edges[i + 1] - 1) : `${format(layer, edge)} – ${format(layer, edges[i + 1])}`),
    `${format(layer, edges.at(-1)!)} or more`,
  ];
}

export const format = (layer: TimeLayerId, value: number | null) => value === null ? (layer === "homes" ? "No permit data" : layer === "jobs" ? "Withheld" : layer === "rivers" ? "No gauge record" : layer === "groundwater" ? "No reference well" : layer === "wheat" || layer === "corn" || layer === "cattle" ? "Not published" : layer === "poverty" || layer === "older" || layer === "uninsured" ? "No estimate" : "No count")
  : layer === "groundwater" ? (Math.abs(value) < 1 ? "within 1 ft" : `${value < 0 ? "fell" : "rose"} ${whole.format(Math.abs(value))} ft`)
  : layer === "temp" ? degreesDelta(value) : layer === "rain" || layer === "rivers" ? `${whole.format(value)}%` : layer === "drought" ? pdsiText(value)
  : layer === "poverty" || layer === "older" || layer === "uninsured" ? `${value.toFixed(1)}%` : layer === "growth" ? `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%` : layer === "density" ? tenth.format(value) : whole.format(value);

/** Boundary versions in force at the end of a year; after the atlas ends (2000), today's lines. */
export function linesFor(map: TimeMap, year: number) {
  if (year > Number(map.through.slice(0, 4))) return map.counties.map((county): MapEra => ({ id: county.fips, name: county.name.replace(/ County$/, ""), kind: "county", fips: county.fips, path: county.path, start: "", end: "", box: [0, 0, 0, 0] }));
  const day = `${year}-12-31`;
  return map.eras.filter(era => era.start <= day && era.end >= day);
}

/** A county's figure as the end of a sentence that starts with its name. */
export function tellValue(layer: Layer, value: number) {
  if (layer.id === "temp") return Math.abs(value) < 0.05 ? "right at its average" : `${tenth.format(Math.abs(value))} °F ${value > 0 ? "warmer" : "colder"} than its average`;
  if (layer.id === "rain") return `${whole.format(value)}% of its average rain and snow`;
  if (layer.id === "drought") return `${format("drought", value)} on the drought index`;
  if (layer.id === "rivers") return `${whole.format(value)}% of its usual river flow`;
  if (layer.id === "groundwater") return Math.abs(value) < 1 ? "well water within 1 foot of the 1960s" : `well water ${value < 0 ? "fell" : "rose"} ${whole.format(Math.abs(value))} feet from the 1960s`;
  if (layer.id === "growth") return `${format("growth", value)} people since 1980`;
  return `${format(layer.id, value)} ${layer.unit}`;
}

export function TimeExplorer({ data: opening, map, groundHref, stories }: { data: TimeData; map: TimeMap; groundHref: string; stories: readonly KansasStory[] }) {
  // Most tables follow after the first picture. A measure that is not here yet waits for its figures rather than showing gray counties.
  const [later, setLater] = useState<LaterFigures | null>(null), [waiting, setWaiting] = useState<TimeLayerId | null>(null), [missing, setMissing] = useState(false);
  const data = useMemo(() => later ? { ...opening, ...later } : opening, [opening, later]), here = Object.keys(data.wheat).length > 0, asked = useRef<Promise<void> | null>(null);
  const fetchLater = useCallback(() => {
    asked.current ??= fetch(LATER_HREF).then(async response => {
      if (!response.ok) throw new Error(`figures ${response.status}`);
      setLater(await response.json() as LaterFigures); setMissing(false);
    }).catch(() => { asked.current = null; setMissing(true); });
    return asked.current;
  }, []);
  useEffect(() => {
    const start = () => { void fetchLater(); };
    if (document.readyState === "complete") start(); else addEventListener("load", start, { once: true });
    return () => removeEventListener("load", start);
  }, [fetchLater]);
  // The page opens on the warmest year, with the coldest one left for the visitor to find, until 2026 is in the record.
  const [year, setYear] = useState(() => openingYear(data));
  const [layerId, setLayerId] = useState<TimeLayerId>("temp");
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<"map" | "3d">("3d");
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [storyId, setStoryId] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const layer = LAYERS.find(item => item.id === layerId)!;
  const names = useMemo(() => new Map(data.counties.map(county => [county.fips, county])), [data]);

  useEffect(() => {
    if (!playing) return;
    const end = data.last;
    const timer = setInterval(() => setYear(current => {
      if (current >= end) { setPlaying(false); return current; }
      return current + 1;
    }), 140);
    return () => clearInterval(timer);
  }, [playing, data.last]);
  // A link can bring its own county, year and measure: /kansas-through-time?county=riley&year=1934&show=rain
  const linked = useRef(false);
  useEffect(() => {
    const slug = inAddress("county"), own = slug && opening.counties.find(county => county.href.endsWith(`/${slug}`));
    const at = wholeNumber(opening.first, opening.last)(inAddress("year") ?? ""), show = LAYERS.find(item => item.id === inAddress("show"))?.id;
    /* eslint-disable react-hooks/set-state-in-effect -- the address is only known in the browser */
    if (own) setPicked(own.fips);
    if (at !== undefined) setYear(at);
    if (show && comesLater(show)) setWaiting(show); else if (show) setLayerId(show);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [opening]);
  const shown = waiting ?? layerId, county = picked ? names.get(picked)?.href.split("/").at(-1) ?? null : null;
  useEffect(() => {
    if (!linked.current) { linked.current = true; return; }
    if (playing) return;
    keepInAddress("county", county);
    // The year the page opens on moves with the record, so an address that says anything says its year too.
    keepInAddress("year", year === openingYear(opening) && !county && shown === "temp" ? null : String(year));
    keepInAddress("show", shown === "temp" ? null : shown);
  }, [county, year, shown, playing, opening]);

  // A story stays marked only while the picture still shows its year and layer; moving either one drops it.
  const story = stories.find(item => item.id === storyId && item.year === year && item.layer === layerId && !playing) ?? null;
  const showStory = (next: KansasStory) => {
    setPlaying(false); setWaiting(null); setYear(next.year); setLayerId(next.layer); setStoryId(next.id);
    top.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const chooseLayer = (id: TimeLayerId) => {
    if (comesLater(id) && !here) { setWaiting(id); setMissing(false); void fetchLater(); return; }
    const next = LAYERS.find(item => item.id === id)!;
    setWaiting(null); setLayerId(id);
    if (year < next.from || year > next.to(data)) setYear(id === "quakes" ? 2015 : id === "rivers" ? 1951 : id === "groundwater" ? next.to(data) : isClimate(id) ? 1934 : year > next.to(data) ? next.to(data) : next.from);
  };
  useEffect(() => {
    if (here && waiting) chooseLayer(waiting); // eslint-disable-line react-hooks/set-state-in-effect -- the measure the visitor asked for has just arrived
  });
  const moveTo = useCallback((next: number) => { setPlaying(false); setYear(next); }, []);
  const read = useCallback((fips: string, at: number) => valueAt(data, layerId, fips, at), [data, layerId]);
  const write = useCallback((value: number | null) => format(layerId, value), [layerId]);

  const lines = useMemo(() => linesFor(map, year), [map, year]);
  const shades = new Map<string, string>(), values = new Map<string, ReturnType<typeof valueAt>>();
  for (const line of lines) {
    if (!line.fips) continue;
    const reading = valueAt(data, layerId, line.fips, year);
    values.set(line.fips, reading);
    shades.set(line.fips, shadeOf(layer, reading?.value));
  }
  const period = values.values().next().value?.period ?? null;
  const counted = [...values.values()].filter(reading => reading && reading.value !== null).length;
  const total = [...values.values()].reduce((sum, reading) => sum + (reading?.value ?? 0), 0);
  const hovered = hover ? lines.find(line => line.id === hover.id) : undefined;
  const hoveredReading = hovered?.fips ? values.get(hovered.fips) : undefined;

  const move = (id: string) => (event: PointerEvent<SVGPathElement>) => {
    const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
    setHover({ id, x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  };
  const legend = layer.labels ?? legendLabels(layerId, layer.edges);
  const climate = isClimate(layerId);
  const mean = climate && year >= data.climateYears[0] && year <= data.climateYears[1] ? data.means[layerId as "temp" | "rain" | "drought"][year - data.climateYears[0]]
    : layerId === "rivers" && year >= data.flowYears[0] && year <= data.flowYears[1] ? data.riverMedians[year - data.flowYears[0]]
    : layerId === "groundwater" && year >= data.groundwaterYears[0] && year <= data.groundwaterYears[1] ? data.groundwaterMedians[year - data.groundwaterYears[0]] : null;
  const olderThanYoung = layerId === "older" && year >= data.olderYears[0] && year <= data.olderYears[1] ? Object.keys(data.olderMore).filter(fips => data.olderMore[fips][year - data.olderYears[0]]).length : 0;
  const shrinking = layerId === "growth" ? [...values.values()].filter(reading => reading && reading.value !== null && reading.value < 0).length : 0;

  return <><div ref={top} className={styles.top}>
    <TimeStage data={data} map={map} groundHref={groundHref} year={year} layerId={layerId} playing={playing} view={view} title={layer.label} notice={waiting ? missing ? `Could not load the ${LAYERS.find(item => item.id === waiting)!.label.toLowerCase()} figures. Choose it again to retry.` : `Getting the ${LAYERS.find(item => item.id === waiting)!.label.toLowerCase()} figures…` : null} picked={picked} stories={stories} story={story}
      read={read} write={write} tell={value => tellValue(layer, value)} lines={lines}
      onYear={moveTo} onLayer={chooseLayer} onView={setView} onPick={setPicked} onStory={next => { if (next) showStory(next); else setStoryId(null); }}
      onPlay={() => { if (!playing && year >= layer.to(data)) setYear(layer.from); setPlaying(!playing); }}
      measures={<div className={styles.chips} role="group" aria-label="Measure">
        {LAYERS.map(item => <button key={item.id} type="button" aria-pressed={item.id === layerId} onClick={() => chooseLayer(item.id)}>{item.label}<small>{item.from}–{item.to(data)}</small></button>)}
      </div>}>
    <div className={styles.mapWrap}>
      <a className="skip-link" href="#after-time-map">Skip the county map</a>
      <svg className={styles.map} viewBox={eraViewBox(map.width, map.height, lines)} role="group" aria-label={`Kansas counties at the end of ${year}, shaded by ${layer.label.toLowerCase()}`} onPointerLeave={() => setHover(null)}>
        <defs>
          <pattern id="gone-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#2a2420" /><line x1="0" y1="0" x2="0" y2="8" stroke="#e76624" strokeWidth="2" opacity="0.6" />
          </pattern>
        </defs>
        {map.counties.map(county => <path key={county.fips} d={county.path} className={styles.ghost} />)}
        {lines.map(line => {
          const county = line.fips ? names.get(line.fips) : undefined;
          const shape = <path d={line.path} fill={line.fips ? shades.get(line.fips) : line.kind === "noncounty" ? "#26313d" : "url(#gone-hatch)"} className={`${hover?.id === line.id ? styles.countyActive : styles.county}${line.kind === "noncounty" ? ` ${styles.noCounty}` : ""}`} onPointerMove={move(line.id)} />;
          return county ? <a key={line.id} href={county.href} aria-label={`${county.name}: ${format(layerId, values.get(line.fips!)?.value ?? null)}`}>{shape}</a> : <g key={line.id}>{shape}</g>;
        })}
        {story && lines.filter(line => line.fips && story.counties.includes(line.fips)).map(line => <path key={`story-${line.id}`} d={line.path} className={styles.storyCounty} />)}
      </svg>
      <span id="after-time-map" tabIndex={-1} />
      {hovered && hover && <div className={styles.tip} style={{ left: hover.x, top: hover.y }}>
        <strong>{hovered.fips ? names.get(hovered.fips)?.name ?? hovered.name : hovered.kind === "noncounty" ? hovered.name : `${hovered.name} County`}</strong>
        {hovered.fips ? <b>{hoveredReading ? format(layerId, hoveredReading.value) : "–"}</b> : null}
        <span>{hovered.fips ? hoveredReading ? `${layer.unit} · ${hoveredReading.period}` : `no ${layer.label.toLowerCase()} figures for ${year}` : `${ERA_KIND_LABELS[hovered.kind]}. The census table has no counts for it.`}</span>
      </div>}
    </div>
    </TimeStage>
  </div>
  <div className={styles.explorer}>
    <p className={styles.status} role="status">{period
      ? <><strong>{period}</strong> · {climate && mean !== null ? `mean of the ${counted} counties: ${format(layerId, mean)} ${layerId === "drought" ? "(drought index)" : layer.unit}` : layerId === "rivers" ? (mean !== null ? `median of the ${counted} counties with a gauge: ${format(layerId, mean)} ${layer.unit}` : "no gauge measured this whole year") : layerId === "groundwater" ? (mean !== null ? `median of the ${counted} counties with a reference well: ${format(layerId, mean)} ${layer.unit}` : "no reference well measured this winter") : layerId === "growth" ? `Kansas as a whole: ${format(layerId, data.kansasGrowth[year - data.growthYears[0]] ?? null)} since the 1980 census; ${shrinking} of ${counted} counties have fewer people than in 1980` : layerId === "homes" ? `${whole.format(total)} ${layer.unit} in the ${counted} counties with a reporting permit place` : layerId === "jobs" ? `${whole.format(total)} ${layer.unit} in the ${counted} counties with a published total. Jobs without a fixed county are excluded.` : layerId === "older" ? `Kansas as a whole: ${format(layerId, data.kansasOlder[year - data.olderYears[0]] ?? null)} ${layer.unit}; ${olderThanYoung} of ${counted} counties have more people 65 and older than under 20` : layerId === "uninsured" ? `Kansas as a whole: ${format(layerId, data.kansasUninsured[year - data.uninsuredYears[0]] ?? null)} ${layer.unit}; ${counted} counties with an estimate` : layerId === "poverty" ? (counted > 0 ? `Kansas as a whole: ${format(layerId, data.kansasPoverty[year - data.povertyYears[0]] ?? null)} ${layer.unit}; ${counted} counties with an estimate` : "no county estimates this year") : layerId === "density" ? `${counted} counties with a count` : `${whole.format(total)} ${layer.unit} across ${counted} counties`} · county lines as of {year > 2000 ? "today" : `the end of ${year}`}</>
      : <>{layer.label}: no figures before {layer.from}. Showing the county lines as of the end of {year}.</>}{story && <>{period ? "." : ""} {story.counties.length ? "Outlined in gold" : "Story"}: {story.title}, {story.place}.</>}</p>

    <div className={styles.legendRow}>
      <ul className={styles.legend} aria-label={`${layer.label} classes`}>
        {(layer.ramp ?? RAMP).map((color, i) => <li key={color + i}><i style={{ background: color }} aria-hidden="true" />{legend[i]}</li>)}
        <li><i style={{ background: NO_COUNT }} aria-hidden="true" />{format(layerId, null)}</li>
        {lines.some(line => line.kind === "extinct" || line.kind === "territory") && <li><i className={styles.hatch} aria-hidden="true" />County later dissolved, or now in Colorado</li>}
        {lines.some(line => line.kind === "noncounty") && <li><i className={styles.noCountySwatch} aria-hidden="true" />Not part of any county</li>}
      </ul>
      <p className={styles.note}>{layer.note}</p>
    </div>

    <TotalsStrip data={data} layer={layerId} year={year} onPick={value => { setPlaying(false); setYear(value); }} />
  </div>
  <KansasStories stories={stories} activeId={story?.id ?? null} figure={item => storyFigure(data, item)} onShow={showStory} /></>;
}

/** The released figure for a story's first county in the story's map year, or null when the layer has none. */
export function storyFigure(data: TimeData, story: KansasStory) {
  const [fips] = story.counties;
  if (!fips) return null;
  const reading = valueAt(data, story.layer, fips, story.year);
  if (!reading || reading.value === null) return null;
  const name = data.counties.find(county => county.fips === fips)!.name;
  if (story.layer === "rivers") return `At ${name}’s stream gauges, ${reading.period} ran at ${format("rivers", reading.value)} of the usual flow (each gauge’s 1991–2020 median).`;
  return story.layer === "drought"
    ? `${name} averaged ${format("drought", reading.value)} on the Palmer drought index in ${reading.period} (NOAA estimate).`
    : `${name} had ${format(story.layer, reading.value)} people in the ${reading.period}.`;
}

/** The statewide total through time for the chosen measure; the gold line is the slider's year. Click to jump. */
export function TotalsStrip({ data, layer, year, onPick }: { data: TimeData; layer: TimeLayerId; year: number; onPick: (year: number) => void }) {
  const width = 1000, height = 120, left = 8, right = 8, top = 10, bottom = 22;
  const x = (value: number) => left + ((value - data.first) / (data.last - data.first + 1)) * (width - left - right);
  const series: { at: number; span: number; value: number; label: string }[] = layer === "storms"
    ? data.stormDecades.map((decade, i) => ({ at: decade, span: Math.min(10, data.stormLast + 1 - decade), value: data.totals.storms[i], label: `${decade}s: ${whole.format(data.totals.storms[i])} storm records` }))
    : layer === "wheat" || layer === "corn"
      ? data.totals[layer].map((value, i) => ({ at: data.cropYears[0] + i, span: 1, value, label: value > 0 ? `${data.cropYears[0] + i}: ${whole.format(value)} ${LAYERS.find(item => item.id === layer)!.unit} in the counties NASS published` : `${data.cropYears[0] + i}: no county figures published` }))
        .filter(item => item.at >= LAYERS.find(spec => spec.id === layer)!.from)
    : layer === "cattle"
      ? data.totals.cattle.map((value, i) => ({ at: data.cattleYears[0] + i, span: 1, value, label: value > 0 ? `January 1, ${data.cattleYears[0] + i}: ${whole.format(value)} cattle and calves in the counties NASS published` : `${data.cattleYears[0] + i}: no county figures published` }))
        .filter(item => item.at <= data.last)
    : layer === "poverty"
      ? data.kansasPoverty.flatMap((value, i) => value === null ? [] : [{ at: data.povertyYears[0] + i, span: 1, value, label: `${data.povertyYears[0] + i}: ${value.toFixed(1)}% of Kansans in poverty (estimate)` }])
    : layer === "uninsured"
      ? data.kansasUninsured.map((value, i) => ({ at: data.uninsuredYears[0] + i, span: 1, value, label: `${data.uninsuredYears[0] + i}: ${value.toFixed(1)}% of Kansans under 65 uninsured (estimate)` }))
    : layer === "homes"
      ? data.kansasHomes.map((value, i) => ({ at: data.homesYears[0] + i, span: 1, value, label: `${data.homesYears[0] + i}: ${whole.format(value)} new homes permitted in the ${data.kansasHomesCounties[i]} counties with a reporting permit place` }))
        .filter(item => item.at <= data.last)
    : layer === "jobs"
      ? data.kansasJobs.map((value, i) => ({ at: data.jobsYears[0] + i, span: 1, value, label: `March ${data.jobsYears[0] + i}: ${whole.format(value)} paid private employees in the ${data.kansasJobsCounties[i]} counties with a published total` }))
        .filter(item => item.at <= data.last)
    : layer === "older"
      ? data.kansasOlder.map((value, i) => ({ at: data.olderYears[0] + i, span: 1, value, label: `July 1, ${data.olderYears[0] + i}: ${value.toFixed(1)}% of Kansans 65 or older (estimate)` }))
        .filter(item => item.at <= data.last)
    : layer === "quakes"
      ? data.totals.quakes.map((value, i) => ({ at: data.quakeYears[0] + i, span: 1, value, label: `${data.quakeYears[0] + i}: ${whole.format(value)} earthquakes` }))
      : data.censusYears.map((census, i) => ({ at: census, span: 10, value: data.totals.people[i], label: `${census} census: ${whole.format(data.totals.people[i])} people in the counties with a count${census < 1900 ? " (counties later dissolved are not included, so this is below the statewide count)" : ""}` }));
  if (isDiverging(layer)) return <ClimateStrip data={data} layer={layer as "temp" | "rain" | "drought" | "rivers" | "groundwater" | "growth"} year={year} onPick={onPick} />;
  const max = Math.max(...series.map(item => item.value), 1);
  const ticks = [1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000, 2020];
  return <figure className={styles.strip}>
    <figcaption>{layer === "uninsured" ? "Share of Kansans under 65 without health insurance each year, Census estimate" : layer === "homes" ? "New homes permitted each year in counties with a reporting permit place (only places that issue permits are counted)" : layer === "jobs" ? "Paid private employees each March in counties with published totals. Jobs without a fixed county are excluded even when all 105 counties report." : layer === "older" ? "Share of all Kansans 65 or older each July 1, Census estimate" : layer === "poverty" ? "Share of all Kansans in poverty each year, Census estimate (no county estimates in 1994 or 1996)" : layer === "cattle" ? "Cattle and calves on hand each January 1 in the counties NASS published separately (not a state total in years it combined counties)" : layer === "wheat" || layer === "corn" ? `Acres of ${layer === "wheat" ? "winter wheat" : "corn for grain"} harvested in the counties NASS published separately, each year (not a state total in years it combined counties)` : layer === "storms" ? "Storm records statewide, by decade" : layer === "quakes" ? "Earthquakes statewide, by year" : "People counted in today’s 105 counties, each census (early years leave out dissolved counties)"} · click to jump</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Statewide totals through time">
      {ticks.map(tick => <text key={tick} x={x(tick)} y={height - 6} textAnchor="middle" className={styles.axis}>{tick}</text>)}
      <line x1={left} x2={width - right} y1={height - bottom} y2={height - bottom} className={styles.baseline} />
      {series.map(item => {
        const h = Math.max(item.value > 0 ? 1.5 : 0, (item.value / max) * (height - top - bottom));
        const inside = year >= item.at && year < item.at + item.span;
        return <g key={item.at} className={styles.stripBar} onClick={() => onPick(item.at)}>
          <rect x={x(item.at)} y={top} width={Math.max(2, x(item.at + item.span) - x(item.at))} height={height - top - bottom} fill="transparent" />
          <rect x={x(item.at) + 1} y={height - bottom - h} width={Math.max(1.5, x(item.at + item.span) - x(item.at) - 2)} height={h} rx={item.span > 2 ? 2 : 0} className={inside ? styles.barOn : styles.bar} style={{ "--bar": (LAYERS.find(spec => spec.id === layer)?.ramp ?? RAMP)[inside ? 5 : 3] } as React.CSSProperties} />
          <title>{item.label}</title>
        </g>;
      })}
      <line x1={x(year + 0.5)} x2={x(year + 0.5)} y1={top - 4} y2={height - bottom} className={styles.cursor} />
    </svg>
  </figure>;
}

/**
 * Layers against a normal: one bar per year above or below the reference, colored on the layer's scale. Climate bars are
 * the mean of the counties; river bars are the median of the counties with a gauge, on an ordinary
 * scale, with no bar where no gauge measured the year. Groundwater bars are the median of the
 * counties with a reference well, in feet from the 1961–1970 level.
 */
function ClimateStrip({ data, layer, year, onPick }: { data: TimeData; layer: "temp" | "rain" | "drought" | "rivers" | "groundwater" | "growth"; year: number; onPick: (year: number) => void }) {
  const width = 1000, height = 120, left = 8, right = 8, top = 8, bottom = 22;
  const spec = LAYERS.find(item => item.id === layer)!;
  const x = (value: number) => left + ((value - data.first) / (data.last - data.first + 1)) * (width - left - right);
  const rivers = layer === "rivers", wells = layer === "groundwater", growth = layer === "growth";
  const start = rivers ? data.flowYears[0] : wells ? data.groundwaterYears[0] : growth ? data.growthYears[0] : data.climateYears[0];
  const values: (number | null)[] = rivers ? data.riverMedians : wells ? data.groundwaterMedians : growth ? data.kansasGrowth : data.means[layer];
  const position = (value: number) => value - (rivers || layer === "rain" ? 100 : 0);
  const reach = Math.max(...values.map(value => value === null ? 0 : Math.abs(position(value))), 1e-9);
  const mid = top + (height - top - bottom) / 2, half = (height - top - bottom) / 2;
  const ticks = [1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000, 2020];
  const [b0, b1] = data.climateBaseline, [f0, f1] = data.flowNormals, [g0, g1] = data.groundwaterReference;
  const caption = layer === "temp" ? `Mean of the counties against their ${b0}–${b1} averages, each year` : layer === "rain" ? `Mean of the counties’ precipitation as a share of their ${b0}–${b1} averages`
    : growth ? "Kansas’s population against its 1980 census count, each year (Census Bureau estimates after 1980)"
    : wells ? `Median of the counties’ water-table change from each well’s ${g0}–${g1} winter level, each winter (feet). After ${data.groundwaterFederalLast}, how far the same wells moved`
    : rivers ? `Median of the counties’ river flow as a share of each gauge’s ${f0}–${f1} median, each water year` : "Mean of the counties’ drought index, each year";
  return <figure className={styles.strip}>
    <figcaption>{caption} · click to jump</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={caption}>
      {ticks.map(tick => <text key={tick} x={x(tick)} y={height - 6} textAnchor="middle" className={styles.axis}>{tick}</text>)}
      <line x1={x(start)} x2={width - right} y1={mid} y2={mid} className={styles.baseline} />
      {values.map((value, i) => {
        if (value === null) return null;
        const at = start + i, shift = position(value), h = Math.max(1, (Math.min(Math.abs(shift), reach) / reach) * half);
        return <g key={at} className={styles.stripBar} onClick={() => onPick(at)}>
          <rect x={x(at)} y={top} width={Math.max(2, x(at + 1) - x(at))} height={height - top - bottom} fill="transparent" />
          <rect x={x(at) + 0.5} y={shift >= 0 ? mid - h : mid} width={Math.max(1.5, x(at + 1) - x(at) - 1)} height={h} fill={shadeOf(spec, value)} opacity={at === year ? 1 : 0.9} />
          <title>{`${at}: ${format(layer, value)}${layer === "drought" ? " drought index" : ""}, ${growth ? "Kansas as a whole" : rivers ? "median of the counties with a gauge" : wells ? "median of the counties with a reference well" : "mean of the counties"}`}</title>
        </g>;
      })}
      <line x1={x(year + 0.5)} x2={x(year + 0.5)} y1={top - 4} y2={height - bottom} className={styles.cursor} />
    </svg>
  </figure>;
}
