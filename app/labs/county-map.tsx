"use client";
// The county map a lab opens on. A touch picks a county, a mouse reads it, and the arrow keys walk the counties in the
// order the lab gives, usually from most to least. Drawn so that its words keep their size on a phone.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { dateAfterKey } from "./rows-over-time-model.mjs";
import styles from "./county-map.module.css";

export type MapCounty = { fips: string; name: string; path: string };
export const NO_COLOR = "#1c2733";

/** The middle of a county's box, for a word or a number on it. */
export function middleOfPath(path: string): [number, number] {
  const points = [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)], along = points.map(point => Number(point[1])), down = points.map(point => Number(point[2]));
  return [(Math.min(...along) + Math.max(...along)) / 2, (Math.min(...down) + Math.max(...down)) / 2];
}

export function CountyMap({ counties, width, height, order, picked, label, tell, color, mark, dots, art, named = false, onPick }: {
  counties: MapCounty[]; width: number; height: number; order: string[]; picked: string | null; label: string;
  tell: (fips: string) => string; color: (fips: string) => string | null; mark?: (fips: string) => string; /** Places on the map, as one path of round dots. */ dots?: string; /** Drawn over the counties and under the chosen one, in the map's own units. */ art?: ReactNode; named?: boolean; onPick: (fips: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null), [scale, setScale] = useState(1), [over, setOver] = useState<string | null>(null);
  useEffect(() => { const watch = new ResizeObserver(([entry]) => setScale(Math.max(.2, Math.min(entry.contentRect.width / width, entry.contentRect.height / height)))); watch.observe(box.current!); return () => watch.disconnect(); }, [width, height]);
  const here = over ?? picked ?? order[0], at = Math.max(0, order.indexOf(here)), chosen = counties.find(county => county.fips === here);
  const under = (event: { target: EventTarget }) => (event.target as Element).getAttribute("data-county");
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, at, order.length); if (next === null) return; event.preventDefault(); setOver(null); onPick(order[next]); };
  const [x, y] = chosen ? middleOfPath(chosen.path) : [0, 0];
  return <div className={styles.opening}>
    <p className={styles.read} aria-hidden="true">{tell(here)}</p>
    <div ref={box} className={styles.board} role="slider" tabIndex={0} aria-label={label} aria-valuemin={1} aria-valuemax={order.length} aria-valuenow={at + 1} aria-valuetext={tell(here)} onKeyDown={keys}>
      <svg className={styles.map} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" onPointerMove={(event: PointerEvent) => { if (event.pointerType === "mouse") setOver(under(event)); }} onPointerLeave={() => setOver(null)} onClick={event => { const fips = under(event); if (fips) { setOver(null); onPick(fips); } }}>
        {counties.map(county => <path key={county.fips} d={county.path} className={styles.county} fill={color(county.fips) ?? NO_COLOR} data-county={county.fips} />)}
        {art}
        {dots && <path d={dots} className={styles.dots} />}
        {mark && counties.map(county => { const words = mark(county.fips), [left, top] = middleOfPath(county.path); return words && <text key={county.fips} x={left} y={top + 4.5 / scale} fontSize={12.5 / scale} className={styles.mark}>{words}</text>; })}
        {chosen && art && <path d={chosen.path} className={styles.edge} />}
        {chosen && <path d={chosen.path} className={styles.here} />}
        {named && chosen && <text x={Math.max(48 / scale, Math.min(width - 48 / scale, x))} y={y + 5 / scale} fontSize={14 / scale} strokeWidth={4 / scale} className={styles.name}>{chosen.name.replace(/ County$/, "")}</text>}
      </svg>
    </div>
  </div>;
}

/** What each color stands for, in one line: a swatch and its words. */
export function MapKey({ title, items }: { title: ReactNode; items: [string, string][] }) {
  return <span className={styles.key}>{title}{items.map(([color, words]) => <span key={words}><i style={{ background: color }} aria-hidden="true" />{words}</span>)}</span>;
}
