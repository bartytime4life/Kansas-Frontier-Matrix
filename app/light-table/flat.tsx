"use client";

// The Light Table without 3D graphics: a drawn stack of the same four layers, holding the same records, that opens with
// the same handle.
import { useMemo } from "react";
import type { ArriveMap } from "../arrive-model";
import { drawn, lifted, LAYER_IDS, quakeDepth, threadLength, type Below, type LayerId, type Surface } from "../light-table-model";
import type { Touch } from "./scene";
import styles from "./light-table.module.css";

const LEAN = 0.3, FLAT = 0.36, UP: Record<LayerId, number> = { people: 640, land: 470, water: 275, deep: 60 };
const HEIGHTS = ["#3f5741", "#546440", "#786f45", "#94804f", "#b19a70"];
type Props = { map: ArriveMap; surface: Surface; below: Below | null; feet: Record<string, number>; open: number; focus: LayerId | null; spot: { x: number; y: number } | null; found: readonly Touch[]; county: string | null; inset: { top: number; right: number; bottom: number; left: number }; onTouch: (x: number, y: number, light: Touch | null) => void };

export function FlatTable({ map, surface, below, feet, open, focus, spot, found, county, inset, onTouch }: Props) {
  // A leaning view of a flat sheet: x moves right as the sheet goes back.
  const at = (x: number, y: number, down = 0): [number, number] => [x + (map.height - y) * LEAN, y * FLAT + down * 0.8];
  const sheet = `matrix(1 0 ${-LEAN} ${FLAT} ${map.height * LEAN} 0)`;
  const marks = useMemo(() => {
    const towns: string[] = ["", "", "", ""], dot = ([x, y]: [number, number]) => `M${x.toFixed(1)} ${y.toFixed(1)}h.01`;
    for (const [lon, lat, people] of surface.towns) towns[people < 1000 ? 0 : people < 10000 ? 1 : people < 60000 ? 2 : 3] += dot(at(...drawn(map, lon, lat)));
    let threads = "", water = ""; const quakes = ["", "", ""];
    // As in the 3D view, a depth of exactly 5 km is drawn as a ring, because it is often assigned.
    let assigned = "";
    for (const [lon, lat, feetDown] of below?.wells ?? []) { const [x, y] = drawn(map, lon, lat), top = at(x, y), end = at(x, y, threadLength(map, feetDown)); threads += `M${top[0].toFixed(1)} ${top[1].toFixed(1)}V${end[1].toFixed(1)}`; water += dot(end); }
    for (const [lon, lat, km, magnitude] of below?.quakes ?? []) { const [x, y] = drawn(map, lon, lat), [px, py] = at(x, y, quakeDepth(map, km)), size = magnitude < 2.5 ? 0 : magnitude < 3.5 ? 1 : 2, r = [2, 3.2, 5][size];
      if (km === 5) assigned += `M${(px - r).toFixed(1)} ${py.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`; else quakes[size] += dot([px, py]); }
    return { towns, threads, water, quakes, assigned };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- at only depends on map
  }, [map, surface, below]);
  const outline = useMemo(() => map.counties.map(item => item.path).join(""), [map]);
  // A narrow screen has height to spare, so the sheets stand farther apart.
  const tall = inset.left < 20 ? 1.7 : 1, rise = (id: LayerId) => UP[id] * tall * lifted(id, open), top = rise("people"), y = (id: LayerId) => top - rise(id), wide = map.width + map.height * LEAN;
  const light = (id: LayerId) => found.find(item => item.layer === id), spotAt = (id: LayerId): [number, number] | null => {
    const item = light(id), row = item && (id === "people" ? surface.towns[item.index] : id === "water" ? below?.wells[item.index] : below?.quakes[item.index]); if (!row) return null;
    return at(...drawn(map, row[0], row[1]), id === "water" ? threadLength(map, row[2]) : id === "deep" ? quakeDepth(map, row[2]) : 0);
  };
  const touch = (event: React.MouseEvent<SVGPathElement>) => {
    const matrix = event.currentTarget.getScreenCTM(); if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()); onTouch(point.x, point.y, null);
  };
  const foot = spot && at(spot.x, spot.y);
  return <svg className={styles.flat} style={{ top: inset.top + 36, left: Math.max(16, inset.left - 90), width: `calc(100% - ${inset.right + Math.max(16, inset.left - 90)}px)`, height: `calc(100% - ${inset.top + inset.bottom + 56}px)` }} viewBox={`-20 -30 ${wide + 40} ${top + map.height * FLAT + 40 + 190 * lifted("deep", open)}`} aria-hidden="true">
    {[...LAYER_IDS].reverse().map(id => <g key={id} transform={`translate(0 ${y(id).toFixed(1)})`} opacity={(focus && focus !== id ? 0.25 : 1) * (id === "water" || id === "deep" ? lifted(id, open) : 1)} style={id === "water" || id === "deep" ? { visibility: open > 0.02 ? "visible" : "hidden" } : undefined}>
      <g transform={sheet}>
        {id === "land" ? map.counties.map(item => <path key={item.fips} d={item.path} fill={item.fips === county ? "#e8c67d" : HEIGHTS[Math.min(4, Math.max(0, Math.floor((feet[item.fips] - 800) / 580)))]} className={styles.flatCounty} onClick={touch} />)
          : <path d={outline} className={open > 0.1 ? styles.flatSheet : styles.flatNone} fillRule="nonzero" onClick={touch} />}
      </g>
      <g className={styles.flatMarks}>
        {id === "people" && marks.towns.map((d, i) => <path key={i} d={d} stroke="#ffd27a" strokeWidth={[2.6, 5, 9, 17][i]} />)}
        {id === "water" && <><path d={marks.threads} stroke="#3f7fae" strokeWidth={0.9} opacity={0.75} /><path d={marks.water} stroke="#8fd0f5" strokeWidth={3} /></>}
        {id === "deep" && <>{marks.quakes.map((d, i) => <path key={i} d={d} stroke="#ee6a49" strokeWidth={[2, 4.4, 9][i]} opacity={0.75} />)}<path data-rings d={marks.assigned} stroke="#ff9474" strokeWidth={1.2} /></>}
        {spotAt(id) && <circle cx={spotAt(id)![0]} cy={spotAt(id)![1]} r={11} className={styles.flatRing} />}
      </g>
    </g>)}
    {foot && <><path d={`M${foot[0]} ${foot[1] - 24}V${foot[1] + y("deep") + 40 * lifted("deep", open)}`} className={styles.flatLine} /><path d={`M${foot[0] - 7} ${foot[1] + y("deep") + 40 * lifted("deep", open)}h14l-7 20z`} fill="#ffd98a" /></>}
  </svg>;
}
