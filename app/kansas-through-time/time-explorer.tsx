"use client";

// One year slider for every released county table: the map redraws the county lines in force that year (Newberry
// atlas, to 2000) and shades them by the chosen measure; the strip under it is the statewide total through time.
// Nothing is interpolated: a year between censuses shows the latest census before it, and is labelled that way.
import { lazy, Suspense, useEffect, useMemo, useState, type PointerEvent } from "react";
import type { TimeData, TimeLayerId } from "../kansas-through-time";
import type { MapCounty, MapEra } from "../kansas-county-map";
import { ERA_KIND_LABELS, eraViewBox } from "../kansas-county-map-view";
import styles from "./through-time.module.css";

const Skyline = lazy(() => import("./skyline-3d").then(module => ({ default: module.Skyline3D })));

export type TimeMap = { width: number; height: number; counties: MapCounty[]; eras: MapEra[]; through: string };

// Sequential blue on the dark page; the lowest class recedes toward the surface (validated with the county pages).
export const RAMP = ["#123f78", "#1b5fb4", "#257de0", "#519ced", "#84b9f3", "#c4dffb"] as const;
export const NO_COUNT = "#1c2733";

export const LAYERS: { id: TimeLayerId; label: string; unit: string; edges: number[]; from: number; to: (data: TimeData) => number; note: string }[] = [
  { id: "people", label: "People", unit: "people counted", edges: [1000, 3000, 10000, 30000, 100000], from: 1860, to: data => data.censusYears.at(-1)!, note: "Census counts, 1860–2020, for each county as it existed that year." },
  { id: "density", label: "People per square mile", unit: "people per square mile", edges: [2, 6, 18, 50, 150], from: 1860, to: data => data.censusYears.at(-1)!, note: "Census count divided by the area of the boundary in force on census day." },
  { id: "storms", label: "Storm records", unit: "NOAA records that decade", edges: [10, 30, 60, 120, 250], from: 1950, to: data => data.stormDecades.at(-1)! + 9, note: "NOAA Storm Events records by decade. Only tornadoes were recorded in 1950–54, then tornado, hail and wind until 1995." },
  { id: "quakes", label: "Earthquakes", unit: "earthquakes that year", edges: [1, 3, 10, 30, 100], from: 1973, to: data => data.quakeYears[1], note: "USGS earthquakes centered in the county. Few small Kansas earthquakes were located before 2014." },
];

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const tenth = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** The value a county shows in a year, and the period it comes from; null when the layer has nothing for that year. */
export function valueAt(data: TimeData, layer: TimeLayerId, fips: string, year: number): { value: number | null; period: string } | null {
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

export function classOf(edges: number[], value: number) {
  const index = edges.findIndex(edge => value < edge);
  return index === -1 ? edges.length : index;
}

/** Class labels. Counts get closed ranges ("0", "1–2", "3–9"); density shares its edges. */
export function legendLabels(layer: TimeLayerId, edges: number[]) {
  const counts = layer !== "density";
  const range = (from: number, to: number) => from === to ? format(layer, from) : `${format(layer, from)} – ${format(layer, to)}`;
  return [
    counts ? range(0, edges[0] - 1) : `Under ${format(layer, edges[0])}`,
    ...edges.slice(0, -1).map((edge, i) => counts ? range(edge, edges[i + 1] - 1) : `${format(layer, edge)} – ${format(layer, edges[i + 1])}`),
    `${format(layer, edges.at(-1)!)} or more`,
  ];
}

export const format = (layer: TimeLayerId, value: number | null) => value === null ? "No count" : layer === "density" ? tenth.format(value) : whole.format(value);

/** Boundary versions in force at the end of a year; after the atlas ends (2000), today's lines. */
export function linesFor(map: TimeMap, year: number) {
  if (year > Number(map.through.slice(0, 4))) return map.counties.map((county): MapEra => ({ id: county.fips, name: county.name.replace(/ County$/, ""), kind: "county", fips: county.fips, path: county.path, start: "", end: "", box: [0, 0, 0, 0] }));
  const day = `${year}-12-31`;
  return map.eras.filter(era => era.start <= day && era.end >= day);
}

export function TimeExplorer({ data, map }: { data: TimeData; map: TimeMap }) {
  const [year, setYear] = useState(1890);
  const [layerId, setLayerId] = useState<TimeLayerId>("people");
  const [playing, setPlaying] = useState(false);
  const [view, setView] = useState<"map" | "3d">("map");
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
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

  const lines = linesFor(map, year);
  const shades = new Map<string, string>(), values = new Map<string, ReturnType<typeof valueAt>>();
  for (const line of lines) {
    if (!line.fips) continue;
    const reading = valueAt(data, layerId, line.fips, year);
    values.set(line.fips, reading);
    shades.set(line.fips, !reading || reading.value === null ? NO_COUNT : RAMP[classOf(layer.edges, reading.value)]);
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
  const legend = legendLabels(layerId, layer.edges);

  return <div className={styles.explorer}>
    <div className={styles.controls}>
      <button type="button" className={styles.play} onClick={() => { if (year >= data.last) setYear(data.first); setPlaying(!playing); }} aria-label={playing ? "Pause" : "Play the years"}>{playing ? "❚❚" : "▶"}</button>
      <span className={styles.year} aria-live="polite">{year}</span>
      <input className={styles.slider} type="range" min={data.first} max={data.last} value={year} aria-label="Year" onChange={event => { setPlaying(false); setYear(Number(event.target.value)); }} />
    </div>
    <div className={styles.toolbar}>
      <div className={styles.chips} role="group" aria-label="Measure">
        {LAYERS.map(item => <button key={item.id} type="button" aria-pressed={item.id === layerId} onClick={() => {
          setLayerId(item.id);
          if (year < item.from || year > item.to(data)) setYear(item.id === "quakes" ? 2015 : item.from);
        }}>{item.label}<small>{item.from}–{item.to(data)}</small></button>)}
      </div>
      <div className={styles.segmented} role="group" aria-label="View">
        <button type="button" aria-pressed={view === "map"} onClick={() => setView("map")}>Map</button>
        <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D skyline</button>
      </div>
    </div>
    <p className={styles.status} role="status">{period
      ? <><strong>{period}</strong> · {layerId === "density" ? `${counted} counties with a count` : `${whole.format(total)} ${layer.unit} across ${counted} counties`} · county lines as of {year > 2000 ? "today" : `the end of ${year}`}</>
      : <>{layer.label}: no figures before {layer.from}. Showing the county lines as of the end of {year}.</>}</p>

    {view === "map" ? <div className={styles.mapWrap}>
      <svg className={styles.map} viewBox={eraViewBox(map.width, map.height, lines)} role="img" aria-label={`Kansas counties at the end of ${year}, shaded by ${layer.label.toLowerCase()}`} onPointerLeave={() => setHover(null)}>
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
      </svg>
      {hovered && hover && <div className={styles.tip} style={{ left: hover.x, top: hover.y }}>
        <strong>{hovered.fips ? names.get(hovered.fips)?.name ?? hovered.name : hovered.kind === "noncounty" ? hovered.name : `${hovered.name} County`}</strong>
        {hovered.fips ? <b>{hoveredReading ? format(layerId, hoveredReading.value) : "–"}</b> : null}
        <span>{hovered.fips ? hoveredReading ? `${layer.unit} · ${hoveredReading.period}` : `no ${layer.label.toLowerCase()} figures for ${year}` : `${ERA_KIND_LABELS[hovered.kind]}. The census table has no counts for it.`}</span>
      </div>}
    </div> : <Suspense fallback={<div className={styles.sceneFallback}>Loading the 3D scene…</div>}>
      <Skyline counties={map.counties} heights={Object.fromEntries(map.counties.map(county => {
        const reading = valueAt(data, layerId, county.fips, year);
        return [county.fips, reading ? reading.value : null];
      }))} colors={Object.fromEntries(map.counties.map(county => {
        const reading = valueAt(data, layerId, county.fips, year);
        return [county.fips, !reading || reading.value === null ? NO_COUNT : RAMP[classOf(layer.edges, reading.value)]];
      }))} scaleMax={layer.edges.at(-1)! * 4} names={Object.fromEntries(data.counties.map(county => [county.fips, county.name]))} unit={layer.unit} />
    </Suspense>}

    <div className={styles.legendRow}>
      <ul className={styles.legend} aria-label={`${layer.label} classes`}>
        {RAMP.map((color, i) => <li key={color}><i style={{ background: color }} aria-hidden="true" />{legend[i]}</li>)}
        <li><i style={{ background: NO_COUNT }} aria-hidden="true" />No count</li>
        {lines.some(line => line.kind === "extinct" || line.kind === "territory") && <li><i className={styles.hatch} aria-hidden="true" />County later dissolved, or now in Colorado</li>}
        {lines.some(line => line.kind === "noncounty") && <li><i className={styles.noCountySwatch} aria-hidden="true" />Not part of any county</li>}
      </ul>
      <p className={styles.note}>{layer.note} {view === "3d" && "The 3D view stands each county on today's outline; height grows with the value (square-root scale)."}</p>
    </div>

    <TotalsStrip data={data} layer={layerId} year={year} onPick={value => { setPlaying(false); setYear(value); }} />
  </div>;
}

/** The statewide total through time for the chosen measure; the gold line is the slider's year. Click to jump. */
export function TotalsStrip({ data, layer, year, onPick }: { data: TimeData; layer: TimeLayerId; year: number; onPick: (year: number) => void }) {
  const width = 1000, height = 120, left = 8, right = 8, top = 10, bottom = 22;
  const x = (value: number) => left + ((value - data.first) / (data.last - data.first + 1)) * (width - left - right);
  const series: { at: number; span: number; value: number; label: string }[] = layer === "storms"
    ? data.stormDecades.map((decade, i) => ({ at: decade, span: Math.min(10, data.last + 1 - decade), value: data.totals.storms[i], label: `${decade}s: ${whole.format(data.totals.storms[i])} storm records` }))
    : layer === "quakes"
      ? data.totals.quakes.map((value, i) => ({ at: data.quakeYears[0] + i, span: 1, value, label: `${data.quakeYears[0] + i}: ${whole.format(value)} earthquakes` }))
      : data.censusYears.map((census, i) => ({ at: census, span: 10, value: data.totals.people[i], label: `${census} census: ${whole.format(data.totals.people[i])} people in Kansas` }));
  const max = Math.max(...series.map(item => item.value), 1);
  const ticks = [1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000, 2020];
  return <figure className={styles.strip}>
    <figcaption>{layer === "storms" ? "Storm records statewide, by decade" : layer === "quakes" ? "Earthquakes statewide, by year" : "Kansas population, each census"} · click to jump</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Statewide totals through time">
      {ticks.map(tick => <text key={tick} x={x(tick)} y={height - 6} textAnchor="middle" className={styles.axis}>{tick}</text>)}
      <line x1={left} x2={width - right} y1={height - bottom} y2={height - bottom} className={styles.baseline} />
      {series.map(item => {
        const h = Math.max(item.value > 0 ? 1.5 : 0, (item.value / max) * (height - top - bottom));
        const inside = year >= item.at && year < item.at + item.span;
        return <g key={item.at} className={styles.stripBar} onClick={() => onPick(item.at)}>
          <rect x={x(item.at)} y={top} width={Math.max(2, x(item.at + item.span) - x(item.at))} height={height - top - bottom} fill="transparent" />
          <rect x={x(item.at) + 1} y={height - bottom - h} width={Math.max(1.5, x(item.at + item.span) - x(item.at) - 2)} height={h} rx={item.span > 2 ? 2 : 0} className={inside ? styles.barOn : styles.bar} />
          <title>{item.label}</title>
        </g>;
      })}
      <line x1={x(year + 0.5)} x2={x(year + 0.5)} y1={top - 4} y2={height - bottom} className={styles.cursor} />
    </svg>
  </figure>;
}
