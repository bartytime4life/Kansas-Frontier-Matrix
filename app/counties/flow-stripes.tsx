"use client";

// River stripes: one row per stream gauge, one stripe per water year, colored by that year's flow as a share of the
// gauge's own 1991–2020 median. A year the gauge did not measure in full is left empty, so gaps in the record show as
// gaps. The exact numbers are in the readout (hover, or focus and use the arrow keys) and in the table below.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import styles from "./counties.module.css";

export type FlowStripeRow = { label: string; colors: (string | null)[]; notes: string[] };
/** `worth` is the one stripe worth pointing at, and the word for it. */
type Props = { label: string; first: number; rows: FlowStripeRow[]; worth?: { row: number; year: number; word: string }; /** A year the record passes to another source: a line is drawn before it. */ turn?: number };

export function FlowStripes({ label, first, rows, worth, turn }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<{ row: number; year: number } | null>(null);
  const titleId = useId();
  useEffect(() => {
    const node = box.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => { const next = Math.round(entry.contentRect.width); if (next > 0) setWidth(Math.min(next, 760)); });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const count = rows[0]?.colors.length ?? 0;
  const labelH = 15, bandH = 22, gap = 8, rowH = labelH + bandH + gap, axis = 18, height = rows.length * rowH + axis;
  const slot = width / Math.max(1, count);
  const ticks = Array.from({ length: count }, (_, i) => first + i).filter(year => year % (width < 420 ? 40 : 20) === 0);
  const ring = active ?? worth;
  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = height / bounds.height, y = (event.clientY - bounds.top) * scale;
    const row = Math.min(rows.length - 1, Math.max(0, Math.floor(y / rowH)));
    const year = Math.max(0, Math.min(count - 1, Math.floor(((event.clientX - bounds.left) / bounds.width) * count)));
    setActive({ row, year });
  };
  const keys = (event: KeyboardEvent<SVGSVGElement>) => {
    const at = active ?? { row: 0, year: count - 1 };
    let next: typeof active | undefined;
    if (event.key === "ArrowRight") next = active ? { ...at, year: Math.min(count - 1, at.year + 1) } : at;
    else if (event.key === "ArrowLeft") next = active ? { ...at, year: Math.max(0, at.year - 1) } : at;
    else if (event.key === "ArrowDown") next = { ...at, row: Math.min(rows.length - 1, active ? at.row + 1 : 0) };
    else if (event.key === "ArrowUp") next = { ...at, row: Math.max(0, at.row - 1) };
    else if (event.key === "Home") next = { ...at, year: 0 };
    else if (event.key === "End") next = { ...at, year: count - 1 };
    else if (event.key === "Escape") next = null;
    if (next === undefined) return;
    event.preventDefault(); setActive(next);
  };
  return <figure className={styles.figure}>
    <div ref={box} className={styles.chartBox}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.liveChart} role="img" aria-labelledby={titleId} tabIndex={0}
        onPointerDown={pick} onPointerMove={pick} onPointerLeave={event => { if (event.pointerType === "mouse") setActive(null); }} onKeyDown={keys} onBlur={() => setActive(null)}>
        <title id={titleId}>{`${label}. Use the arrow keys to read each year, up and down to change gauge; the table below the chart lists each gauge.`}</title>
        {rows.map((row, r) => {
          const top = r * rowH;
          return <g key={row.label}>
            <text x={0} y={top + 11} className={styles.axis}>{row.label}</text>
            <rect x={0} y={top + labelH} width={width} height={bandH} className={styles.flowTrack} />
            {row.colors.map((color, i) => color && <rect key={i} x={i * slot} y={top + labelH} width={slot + 0.6} height={bandH} fill={color} />)}
          </g>;
        })}
        {turn !== undefined && turn > first && <line x1={(turn - first) * slot} x2={(turn - first) * slot} y1={labelH - 3} y2={height - axis - gap + 3} className={styles.stripeTurn} />}
        {ring && <rect x={ring.year * slot - 1} y={ring.row * rowH + labelH - 1} width={slot + 2} height={bandH + 2} className={styles.stripeActive} />}
        {ticks.map(year => <text key={year} x={(year - first + 0.5) * slot} y={height - 4} textAnchor="middle" className={styles.axis}>{year}</text>)}
      </svg>
      <p className={styles.stripeReadout} role="status" aria-live="polite">{active === null
        ? worth ? <>{worth.word}: <strong>{first + worth.year}</strong> {rows[worth.row].label} {rows[worth.row].notes[worth.year]}</> : "Touch a stripe, or use the arrow keys, to read a year."
        : <><strong>{first + active.year}</strong> {rows[active.row].label} {rows[active.row].notes[active.year]}</>}</p>
    </div>
  </figure>;
}
