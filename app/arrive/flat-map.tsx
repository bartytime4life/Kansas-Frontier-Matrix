"use client";

// The model without 3D: the same land, colors, rivers, town lights and names, drawn flat.
import { useEffect, useMemo, useState } from "react";
import { drawn, gaugeLight, lightsOn, sunFrom, type ArriveMap, type gaugesNow, type Town } from "../arrive-model";
import { drawnLights, HEART_WIDTHS } from "../city-lights";
import type { Rivers } from "../light-table-model";
import type { Tag } from "./model";
import type { Paint } from "./scene";
import styles from "./model.module.css";

// Bluestem green on the low ground in the east, wheat gold and then clay red as the land climbs west, as in the 3D view.
const HEIGHTS = ["#5f6f22", "#8b7d2b", "#b8923a", "#bf8936", "#b47134"];
type Props = { map: ArriveMap; towns: readonly Town[]; feet: Record<string, number>; ms: number; picked: string | null; other: string | null; names: readonly Tag[]; gauges: ReturnType<typeof gaugesNow>; paint: Paint | null; rivers: boolean; lights: boolean; riversHref: string; onPick: (fips: string) => void };
export function FlatMap({ map, towns, feet, ms, picked, other, names, gauges, paint, rivers: wet, lights, riversHref, onPick }: Props) {
  const [rivers, setRivers] = useState<Rivers | null>(null), own = map.counties.find(county => county.fips === picked), second = map.counties.find(county => county.fips === other), night = paint ? 0 : lightsOn(sunFrom(ms).altitude), power = 0.55 + 0.45 * night;
  useEffect(() => { let gone = false; void fetch(riversHref).then(response => response.json()).then((value: Rivers) => { if (!gone) setRivers(value); }).catch(() => { /* The map is whole without its rivers. */ }); return () => { gone = true; }; }, [riversHref]);
  const lit = useMemo(() => drawnLights(map, towns.filter(town => town[5]).map(([, , , lon, lat, people]) => { const [x, y] = drawn(map, lon, lat); return { x, y, people: people! }; })), [map, towns]);
  const streams = useMemo(() => (rivers?.rivers ?? []).flatMap(river => river.lines).map(line => `M${line.map(([lon, lat]) => drawn(map, lon, lat).map(value => value.toFixed(1)).join(" ")).join("L")}`).join(""), [map, rivers]);
  const outline = useMemo(() => map.counties.map(county => county.path).join(""), [map]);
  const fill = (fips: string) => paint ? paint.shapes ? "transparent" : paint.fills[fips] ?? paint.blank : HEIGHTS[Math.min(4, Math.max(0, Math.floor((feet[fips] - 800) / 580)))];
  return <svg className={styles.flat} viewBox={`-8 -40 ${map.width + 16} ${map.height + 70}`} aria-hidden="true">
    <path d={outline} transform="translate(0 16)" className={styles.edge} />
    {paint?.shapes && <g pointerEvents="none"><path d={outline} fill={paint.blank} />{paint.shapes.map((shape, i) => <path key={i} d={shape.path} fill={shape.fill} className={styles.era} />)}</g>}
    {map.counties.map(county => <path key={county.fips} d={county.path} fill={fill(county.fips)} pointerEvents="all" style={{ filter: `brightness(${1.05 - 0.62 * night})` }} onClick={() => onPick(county.fips)}><title>{county.name}</title></path>)}
    {second && <path d={second.path} className={styles.second} />}{own && <path d={own.path} className={styles.own} />}
    <g className={styles.marks} pointerEvents="none">
      {wet && <><path d={streams} stroke="#2f9fd0" strokeWidth={5} opacity={0.22} /><path d={streams} stroke="#8fe0f7" strokeWidth={1.3} /></>}
      {lights && <g opacity={power}><path d={lit.hundreds} stroke="#ff9d2e" strokeWidth={7} opacity={0.06} /><path d={lit.hundreds} stroke="#ffd79a" strokeWidth={1.5} opacity={0.85} />{lit.hearts.map((d, i) => <g key={i}><path d={d} stroke="#ff9d2e" strokeWidth={HEART_WIDTHS[i] * 3.6} opacity={0.2} /><path d={d} stroke="#fff0cf" strokeWidth={HEART_WIDTHS[i]} /></g>)}</g>}
      {gauges.map(gauge => { const [x, y] = drawn(map, gauge.lon, gauge.lat); return <circle key={gauge.site} cx={x} cy={y} r={gaugeLight(gauge.flow) / 2.6} className={styles.water} />; })}
    </g>
    <g pointerEvents="none">{names.map((item, i) => { const [x, y] = drawn(map, item.lon, item.lat); if (names.slice(0, i).some(before => { const [ox, oy] = drawn(map, before.lon, before.lat); return Math.abs(ox - x) < 200 && Math.abs(oy - y) < 60; })) return null; const half = item.name.length * 10 + 8, middle = Math.max(half, Math.min(map.width - half, x)); return <text key={item.id} x={middle} y={Math.max(20, y - 6)}>{item.value !== null && <tspan x={middle} dy="-1.05em" className={styles.degrees}>{item.value}</tspan>}<tspan x={middle} dy={item.value === null ? 0 : "1.05em"}>{item.name}</tspan></text>; })}</g>
  </svg>;
}
