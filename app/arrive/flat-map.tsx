"use client";

// The model without 3D: the same land, colors, rivers, town lights and names, drawn flat.
import { useEffect, useMemo, useState } from "react";
import { drawn, gaugeLight, lightsOn, sunFrom, type ArriveMap, type gaugesNow, type Town } from "../arrive-model";
import { NO_LOG, SHOWN_FEET } from "./cuts";
import { drawnLights, HEART_WIDTHS } from "../city-lights";
import type { Rivers } from "../light-table-model";
import type { Tag } from "./model";
import type { Cut, Paint, Tracks, Weather } from "./scene";
import { NAMED, WARNED } from "./signs";
import { windArrow } from "./weather";
import { TRACK_KINDS, TRACK_WIDTHS, trackKind } from "./tornadoes";
import styles from "./model.module.css";

// Bluestem green on the low ground in the east, wheat gold and then clay red as the land climbs west, as in the 3D view.
const HEIGHTS = ["#5f6f22", "#8b7d2b", "#b8923a", "#bf8936", "#b47134"];
/** How tall 300 feet of ground are drawn. */
const DEEP = 200;
type Props = { map: ArriveMap; towns: readonly Town[]; feet: Record<string, number>; ms: number; picked: string | null; other: string | null; /** Counties outlined as well: the places of a story. */ marked: readonly string[]; names: readonly Tag[]; gauges: ReturnType<typeof gaugesNow>; paint: Paint | null; weather: Weather | null; tracks: Tracks | null; /** The ground is cut along this line, and its logs hang under it. */ cut: Cut | null; onCut: (place: number) => void; rivers: boolean; lights: boolean; riversHref: string; onPick: (fips: string) => void };
export function FlatMap({ map, towns, feet, ms, picked, other, marked, names, gauges, paint, weather, tracks, cut, onCut, rivers: wet, lights, riversHref, onPick }: Props) {
  const [rivers, setRivers] = useState<Rivers | null>(null), own = map.counties.find(county => county.fips === picked), second = map.counties.find(county => county.fips === other), night = paint ? 0 : lightsOn(sunFrom(ms).altitude), power = 0.55 + 0.45 * night;
  useEffect(() => { let gone = false; void fetch(riversHref).then(response => response.json()).then((value: Rivers) => { if (!gone) setRivers(value); }).catch(() => { /* The map is whole without its rivers. */ }); return () => { gone = true; }; }, [riversHref]);
  const lit = useMemo(() => drawnLights(map, towns.filter(town => town[5]).map(([, , , lon, lat, people]) => { const [x, y] = drawn(map, lon, lat); return { x, y, people: people! }; })), [map, towns]);
  const streams = useMemo(() => (rivers?.rivers ?? []).flatMap(river => river.lines).map(line => `M${line.map(([lon, lat]) => drawn(map, lon, lat).map(value => value.toFixed(1)).join(" ")).join("L")}`).join(""), [map, rivers]);
  const outline = useMemo(() => map.counties.map(county => county.path).join(""), [map]);
  const fill = (fips: string) => paint ? paint.shapes ? "transparent" : paint.fills[fips] ?? paint.blank : HEIGHTS[Math.min(4, Math.max(0, Math.floor((feet[fips] - 800) / 580)))];
  const rain = useMemo(() => weather?.rain?.toDataURL() ?? null, [weather?.rain]), arrow = (corners: readonly (readonly [number, number])[], x: number, y: number) => Array.from({ length: corners.length / 3 }, (_, i) => `M${corners.slice(i * 3, i * 3 + 3).map(([dx, dy]) => `${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}`).join("L")}Z`).join("");
  const logs = useMemo(() => cut?.picture?.toDataURL() ?? null, [cut?.picture]), south = cut?.y ?? 0, inView = names.filter(item => !cut || drawn(map, item.lon, item.lat)[1] <= cut.y + 6);
  return <svg className={styles.flat} viewBox={`-8 -40 ${map.width + 16} ${(cut ? 522 + DEEP : map.height) + 70}`} aria-hidden="true">
    {cut && <><clipPath id="arrive-north"><path d={`M-20 -60H1020V${south}H-20Z`} /></clipPath><rect x={7} y={south} width={984} height={DEEP} fill={NO_LOG} />
      {logs && <image href={logs} y={south} width={map.width} height={DEEP} preserveAspectRatio="none" className={styles.logs} pointerEvents="all" onClick={event => { const box = event.currentTarget.getBoundingClientRect(); onCut(((event.clientX - box.left) / box.width) * map.width); }} />}
      <g className={styles.feet}>{[100, 200, 300].map(feet => <text key={feet} x={12} y={south + (feet / SHOWN_FEET) * DEEP - 5}>{feet} ft</text>)}</g></>}
    <g className={styles.land} clipPath={cut ? "url(#arrive-north)" : undefined}>
    <path d={outline} transform="translate(0 16)" className={styles.edge} />
    {paint?.shapes && <g pointerEvents="none"><path d={outline} fill={paint.blank} />{paint.shapes.map((shape, i) => <path key={i} d={shape.path} fill={shape.fill} className={styles.era} />)}</g>}
    {map.counties.map(county => <path key={county.fips} d={county.path} fill={fill(county.fips)} pointerEvents="all" style={{ filter: `brightness(${1.05 - 0.62 * night})` }} onClick={() => onPick(county.fips)}><title>{county.name}</title></path>)}
    {tracks && <g pointerEvents="none" strokeLinecap="round" clipPath="url(#arrive-land)"><clipPath id="arrive-land"><path d={outline} /></clipPath>{[...tracks.list].sort((a, b) => a[4] - b[4]).map(([x1, y1, x2, y2, rating], i) => <path key={i} d={`M${x1 / 10} ${y1 / 10}L${x2 / 10} ${y2 / 10}`} stroke={TRACK_KINDS[trackKind(rating)][0]} strokeWidth={TRACK_WIDTHS[Math.max(0, rating)] + 0.4} />)}</g>}
    {weather && <g pointerEvents="none">
      <g fill={NAMED} fillOpacity={0.4} stroke={NAMED}>{map.counties.filter(county => weather.warnings.named.has(county.fips)).map(county => <path key={county.fips} d={county.path} />)}</g>
      {rain && <image href={rain} width={map.width} height={map.height} opacity={0.92} />}
      <clipPath id="arrive-state"><path d={outline} /></clipPath><g clipPath="url(#arrive-state)" fill={WARNED} fillOpacity={0.16} stroke={WARNED} strokeWidth={3}>{weather.warnings.shapes.map(path => <path key={path} d={path} />)}</g>
      {weather.winds.map(wind => { const [x, y] = drawn(map, wind.lon, wind.lat); return <path key={wind.station} d={arrow(windArrow(wind, 1.6), x, y)} fill="#fff" stroke="#0a1426" strokeWidth={1.5} paintOrder="stroke" />; })}
    </g>}
    {map.counties.filter(county => marked.includes(county.fips) && county.fips !== picked && county.fips !== other).map(county => <path key={county.fips} d={county.path} className={styles.own} data-marked />)}{second && <path d={second.path} className={styles.second} />}{own && <path d={own.path} className={styles.own} data-lit={!paint && !weather || undefined} />}
    <g className={styles.marks} pointerEvents="none">
      {wet && <><path d={streams} stroke="#2f9fd0" strokeWidth={5} opacity={0.22} /><path d={streams} stroke="#8fe0f7" strokeWidth={1.3} /></>}
      {lights && <g opacity={power}><path d={lit.hundreds} stroke="#ff9d2e" strokeWidth={7} opacity={0.06} /><path d={lit.hundreds} stroke="#ffd79a" strokeWidth={1.5} opacity={0.85} />{lit.hearts.map((d, i) => <g key={i}><path d={d} stroke="#ff9d2e" strokeWidth={HEART_WIDTHS[i] * 3.6} opacity={0.2} /><path d={d} stroke="#fff0cf" strokeWidth={HEART_WIDTHS[i]} /></g>)}</g>}
      {gauges.map(gauge => { const [x, y] = drawn(map, gauge.lon, gauge.lat); return <circle key={gauge.site} cx={x} cy={y} r={gaugeLight(gauge.flow) / 2.6} className={styles.water} />; })}
    </g>
    </g>
    <g pointerEvents="none">{inView.map((item, i) => { const [x, y] = drawn(map, item.lon, item.lat); if (inView.slice(0, i).some(before => { const [ox, oy] = drawn(map, before.lon, before.lat); return Math.abs(ox - x) < 200 && Math.abs(oy - y) < 60; })) return null; const half = item.name.length * 10 + 8, middle = Math.max(half, Math.min(map.width - half, x)); return <text key={item.id} x={middle} y={Math.max(20, y - 6)}>{item.value !== null && <tspan x={middle} dy="-1.05em" className={styles.degrees}>{item.value}</tspan>}<tspan x={middle} dy={item.value === null ? 0 : "1.05em"}>{item.name}</tspan></text>; })}</g>
  </svg>;
}
