"use client";

// A row of colored stripes, one per year: the "warming stripes" form. Each stripe's color is its class on a diverging
// scale; the exact value is in the readout (hover, or focus and use the arrow keys) and in the table under the
// section. Server-rendered at a default width, then redrawn at the container's width.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import styles from "./counties.module.css";

type Props = {
  label: string;
  first: number;
  colors: string[];
  /** Readout text per stripe, e.g. "54.3 °F · 0.4 °F warmer than 1901–2000". */
  notes: string[];
  height?: number;
  /** The one stripe worth pointing at, and the word for it. It is ringed and read out until somebody picks another. */
  worth?: { index: number; word: string };
};

export function ClimateStripes({ label, first, colors, notes, height = 84, worth }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  useEffect(() => {
    const node = box.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => { const next = Math.round(entry.contentRect.width); if (next > 0) setWidth(Math.min(next, 760)); });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const axis = 18, slot = width / colors.length;
  const ticks = colors.map((_, i) => first + i).filter(year => year % (width < 420 ? 40 : 20) === 0);
  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(colors.length - 1, Math.floor(((event.clientX - bounds.left) / bounds.width) * colors.length))));
  };
  const keys = (event: KeyboardEvent<SVGSVGElement>) => {
    const last = colors.length - 1, at = active ?? -1;
    const next = event.key === "ArrowRight" ? Math.min(last, at + 1) : event.key === "ArrowLeft" ? Math.max(0, at < 0 ? last : at - 1)
      : event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "Escape" ? null : undefined;
    if (next === undefined) return;
    event.preventDefault(); setActive(next);
  };
  return <figure className={styles.figure}>
    <div ref={box} className={styles.chartBox}>
      <svg width={width} height={height + axis} viewBox={`0 0 ${width} ${height + axis}`} className={styles.liveChart} role="img" aria-labelledby={titleId} tabIndex={0}
        onPointerDown={pick} onPointerMove={pick} onPointerLeave={event => { if (event.pointerType === "mouse") setActive(null); }} onKeyDown={keys} onBlur={() => setActive(null)}>
        <title id={titleId}>{`${label}. Use the arrow keys to read each year; the table below the section has decade averages.`}</title>
        {colors.map((color, i) => <rect key={i} x={i * slot} y={0} width={slot + 0.6} height={height} fill={color} />)}
        {(active ?? worth?.index) !== undefined && <rect x={(active ?? worth!.index) * slot - 1} y={-1} width={slot + 2} height={height + 2} className={styles.stripeActive} />}
        {ticks.map(year => <text key={year} x={(year - first + 0.5) * slot} y={height + 14} textAnchor="middle" className={styles.axis}>{year}</text>)}
      </svg>
      <p className={styles.stripeReadout} role="status" aria-live="polite">{active === null ? worth ? <>{worth.word}: <strong>{first + worth.index}</strong> {notes[worth.index]}</> : "Touch a stripe, or use the arrow keys, to read a year." : <><strong>{first + active}</strong> {notes[active]}</>}</p>
    </div>
  </figure>;
}
