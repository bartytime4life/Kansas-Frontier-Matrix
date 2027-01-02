"use client";

// The Light Table without 3D graphics: a drawn stack of the same four layers, holding the same records, that opens with
// the same handle.
import { useMemo } from "react";
import { drawnLights, HEART_WIDTHS } from "../city-lights";
import type { ArriveMap } from "../arrive-model";
import { drawn, FLAT_STRETCH, lifted, LAYER_IDS, quakeDepth, threadLength, type Below, type LayerId, type Rivers, type Surface } from "../light-table-model";
import type { Touch } from "./scene";
import styles from "./light-table.module.css";

const LEAN = 0.3, FLAT = 0.42, UP: Record<LayerId, number> = { people: 640, land: 470, water: 275, deep: 60 };
// Low ground is dim and high ground bright, as in the 3D view. Towns are one light for every hundred people.
const HEIGHTS = ["#2b2413", "#41361b", "#5b4a25", "#776031", "#957a42"];
type Props = { map: ArriveMap; surface: Surface; rivers: Rivers | null; below: Below | null; feet: Record<string, number>; open: number; focus: LayerId | null; spot: { x: number; y: number } | null; found: readonly Touch[]; /** Counties to light: the chosen one, or those of a story. */ marked: readonly string[]; inset: { top: number; right: number; bottom: number; left: number }; onTouch: (x: number, y: number, light: Touch | null) => void };

export function FlatTable({ map, surface, rivers, below, feet, open, focus, spot, found, marked, inset, onTouch }: Props) {
  // A leaning view of a flat sheet: x moves right as the sheet goes back.
  const at = (x: number, y: number, down = 0): [number, number] => [x + (map.height - y) * LEAN, y * FLAT + down * 0.8];
  const sheet = `matrix(1 0 ${-LEAN} ${FLAT} ${map.height * LEAN} 0)`;
  const marks = useMemo(() => {
    const dot = ([x, y]: [number, number]) => `M${x.toFixed(1)} ${y.toFixed(1)}h.01`;
    const towns = drawnLights(map, surface.towns.map(([lon, lat, people]) => { const [x, y] = drawn(map, lon, lat); return { x, y, people }; }), at);
    let threads = "", water = ""; const quakes = ["", "", ""];
    // As in the 3D view, a depth of exactly 5 km is drawn as a ring, because it is often assigned.
    let assigned = "";
    for (const [lon, lat, feetDown] of below?.wells ?? []) { const [x, y] = drawn(map, lon, lat), top = at(x, y), end = at(x, y, threadLength(map, feetDown, FLAT_STRETCH.water)); threads += `M${top[0].toFixed(1)} ${top[1].toFixed(1)}V${end[1].toFixed(1)}`; water += dot(end); }
    for (const [lon, lat, km, magnitude] of below?.quakes ?? []) { const [x, y] = drawn(map, lon, lat), [px, py] = at(x, y, quakeDepth(map, km, FLAT_STRETCH.deep)), size = magnitude < 2.5 ? 0 : magnitude < 3.5 ? 1 : 2, r = [2, 3.2, 5][size];
      if (km === 5) assigned += `M${(px - r).toFixed(1)} ${py.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`; else quakes[size] += dot([px, py]); }
    return { towns, threads, water, quakes, assigned };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- at only depends on map
  }, [map, surface, below]);
  const streams = useMemo(() => [6, 8, 99].map((most, i) => (rivers?.rivers ?? []).filter(river => river.order <= most && river.order > [0, 6, 8][i]).flatMap(river => river.lines).map(line => `M${line.map(([lon, lat]) => at(...drawn(map, lon, lat)).map(value => value.toFixed(1)).join(" ")).join("L")}`).join("")), [map, rivers]); // eslint-disable-line react-hooks/exhaustive-deps -- at only depends on map
  const outline = useMemo(() => map.counties.map(item => item.path).join(""), [map]);
  // A narrow screen has height to spare, so the sheets stand farther apart.
  const tall = inset.left < 20 ? 1.7 : 1, rise = (id: LayerId) => UP[id] * tall * lifted(id, open), top = rise("people"), y = (id: LayerId) => top - rise(id), wide = map.width + map.height * LEAN;
  const light = (id: LayerId) => found.find(item => item.layer === id), spotAt = (id: LayerId): [number, number] | null => {
    const item = light(id), row = item && (id === "people" ? surface.towns[item.index] : id === "water" ? below?.wells[item.index] : below?.quakes[item.index]); if (!row) return null;
    return at(...drawn(map, row[0], row[1]), id === "water" ? threadLength(map, row[2], FLAT_STRETCH.water) : id === "deep" ? quakeDepth(map, row[2], FLAT_STRETCH.deep) : 0);
  };
  const touch = (event: React.MouseEvent<SVGPathElement>) => {
    const matrix = event.currentTarget.getScreenCTM(); if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()); onTouch(point.x, point.y, null);
  };
  const foot = spot && at(spot.x, spot.y);
  return <svg className={styles.flat} style={{ top: inset.top + 36, left: Math.max(16, inset.left - 90), width: `calc(100% - ${inset.right + Math.max(16, inset.left - 90)}px)`, height: `calc(100% - ${inset.top + inset.bottom + 56}px)` }} viewBox={`-20 -80 ${wide + 40} ${top + map.height * FLAT + 90 + 190 * lifted("deep", open)}`} aria-hidden="true">
    {[...LAYER_IDS].reverse().map(id => <g key={id} transform={`translate(0 ${y(id).toFixed(1)})`} opacity={(focus && focus !== id ? 0.25 : 1) * (id === "water" || id === "deep" ? lifted(id, open) : 1)} style={id === "water" || id === "deep" ? { visibility: open > 0.02 ? "visible" : "hidden" } : undefined}>
      <g transform={sheet}>
        {id === "land" ? map.counties.map(item => <path key={item.fips} d={item.path} fill={marked.includes(item.fips) ? "#e8c67d" : HEIGHTS[Math.min(4, Math.max(0, Math.floor((feet[item.fips] - 800) / 580)))]} className={styles.flatCounty} onClick={touch} />)
          : <path d={outline} className={open > 0.1 ? styles.flatSheet : styles.flatNone} fillRule="nonzero" onClick={touch} />}
      </g>
      <g className={styles.flatMarks}>
        {id === "land" && streams.map((d, i) => d && <g key={i}><path d={d} stroke="#2f9fd0" strokeWidth={[4, 6, 8][i]} opacity={0.25} /><path d={d} stroke="#8fe0f7" strokeWidth={[1, 1.6, 2.2][i]} /></g>)}
        {id === "people" && <><path d={marks.towns.hundreds} stroke="#ff9d2e" strokeWidth={7} opacity={0.06} /><path d={marks.towns.hundreds} stroke="#ffd79a" strokeWidth={1.5} opacity={0.85} />{marks.towns.hearts.map((d, i) => <g key={i}><path d={d} stroke="#ff9d2e" strokeWidth={HEART_WIDTHS[i] * 3.6} opacity={0.2} /><path d={d} stroke="#fff0cf" strokeWidth={HEART_WIDTHS[i]} /></g>)}</>}
        {id === "water" && <><path d={marks.threads} stroke="#3f7fae" strokeWidth={0.9} opacity={0.75} /><path d={marks.water} stroke="#3aa5e6" strokeWidth={6.5} opacity={0.2} /><path d={marks.water} stroke="#b4e4ff" strokeWidth={2.2} /></>}
        {id === "deep" && <>{marks.quakes.map((d, i) => <g key={i}><path d={d} stroke="#ff4a1c" strokeWidth={[4, 11, 24][i]} opacity={0.16} /><path d={d} stroke="#ff8a5e" strokeWidth={[1.6, 3.4, 6.5][i]} /></g>)}<path data-rings d={marks.assigned} stroke="#ff9474" strokeWidth={1.2} /></>}
        {spotAt(id) && <circle cx={spotAt(id)![0]} cy={spotAt(id)![1]} r={11} className={styles.flatRing} />}
      </g>
    </g>)}
    {foot && <><path d={`M${foot[0]} ${foot[1] - 24}V${foot[1] + y("deep") + 40 * lifted("deep", open)}`} className={styles.flatLine} /><path d={`M${foot[0] - 7} ${foot[1] + y("deep") + 40 * lifted("deep", open)}h14l-7 20z`} fill="#ffd98a" /></>}
  </svg>;
}
