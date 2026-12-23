"use client";

// Small interactive SVG charts for the county pages. Server-rendered at a default width, then redrawn at the
// container's real width so text stays readable on phones. Every value a tooltip shows is also in the table
// beside the chart; the tooltip only adds a faster way to read it. Keyboard: focus the chart, then use the
// arrow keys (Home and End jump to the ends).
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import styles from "./counties.module.css";

export type ValueFormat = "count" | "percent" | "people" | "degrees" | "inches" | "cfs" | "feet" | "acres" | "yield" | "head" | "dollars";
export type ChartSeries = { key: string; label: string };
export type ChartRow = { x: string; values: (number | null)[]; note?: string };
export type ChartMarker = { at: string; text: string };

// Categorical slots 1–6, dark steps, validated against the page surface #101923 (adjacent CVD ΔE ≥ 10.1).
export const SERIES_COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"] as const;

const NUMBER = new Intl.NumberFormat("en-US");
export function formatValue(value: number | null, format: ValueFormat) {
  if (value === null) return "Not recorded";
  if (format === "percent") return `${value.toFixed(1)}%`;
  if (format === "degrees") return `${value.toFixed(1)} °F`;
  if (format === "inches") return `${value.toFixed(2)} in`;
  if (format === "feet") return `${value.toFixed(1)} ft`;
  if (format === "acres") return `${NUMBER.format(value)} acres`;
  if (format === "yield") return `${value.toFixed(1)} bu/acre`;
  if (format === "head") return `${NUMBER.format(value)} head`;
  if (format === "dollars") return `$${NUMBER.format(value)}`;
  if (format === "cfs") return `${value < 10 ? value.toFixed(1) : NUMBER.format(Math.round(value))} cfs`;
  return NUMBER.format(value);
}

/** Rounded axis steps: 1, 2 or 5 times a power of ten, so gridlines land on numbers people read easily. */
export function niceTicks(max: number, count = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count, power = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(f => f * power).find(s => s >= raw)!;
  const ticks = [];
  for (let value = 0; value < max + step * 0.999; value += step) ticks.push(Math.round(value * 1e6) / 1e6);
  return ticks;
}

const compact = (value: number) => value >= 1e6 ? `${+(value / 1e6).toFixed(1)}M` : value >= 1e4 ? `${+(value / 1e3).toFixed(0)}k` : value >= 1e3 ? `${+(value / 1e3).toFixed(1)}k` : NUMBER.format(value);

function useWidth(initial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => { const next = Math.round(entry.contentRect.width); if (next > 0) setWidth(Math.min(next, 760)); });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

type Props = {
  label: string;
  kind: "bars" | "stacked" | "line";
  series: ChartSeries[];
  rows: ChartRow[];
  format?: ValueFormat;
  /** Fixed top of the value axis, for shares that should read against 100%. */
  max?: number;
  marker?: ChartMarker;
  /** Show every nth x label; the rest stay in the tooltip and table. */
  labelEvery?: number;
  height?: number;
  /** Line charts: draw a dot at every value (default), or only where a value stands alone between gaps. */
  dots?: boolean;
};

export function CountyChart({ label, kind, series, rows, format = "count", max, marker, labelEvery = 1, height = 240, dots = true }: Props) {
  const [box, width] = useWidth(640);
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  const pad = { left: 46, right: 12, top: 14, bottom: 28 };
  const plotW = Math.max(120, width - pad.left - pad.right), plotH = height - pad.top - pad.bottom;
  const totals = rows.map(row => row.values.reduce<number>((sum, value) => sum + (value ?? 0), 0));
  const peak = max ?? (kind === "stacked" ? Math.max(0, ...totals) : Math.max(0, ...rows.flatMap(row => row.values.map(value => value ?? 0))));
  const ticks = max !== undefined ? niceTicks(max, 4).filter(tick => tick <= max) : niceTicks(peak);
  const top = max ?? ticks.at(-1)!;
  const y = (value: number) => pad.top + plotH - (value / top) * plotH;
  const slot = plotW / Math.max(1, rows.length);
  const centre = (index: number) => kind === "line" && rows.length > 1 ? pad.left + (index / (rows.length - 1)) * plotW : pad.left + slot * (index + 0.5);
  const barW = Math.max(2, Math.min(42, slot * 0.72));
  const every = Math.max(labelEvery, Math.ceil(rows.length / Math.max(2, Math.floor(plotW / 44))));

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * width;
    let best = 0;
    for (let i = 1; i < rows.length; i++) if (Math.abs(centre(i) - x) < Math.abs(centre(best) - x)) best = i;
    setActive(best);
  };
  const keys = (event: KeyboardEvent<SVGSVGElement>) => {
    const last = rows.length - 1, at = active ?? -1;
    const next = event.key === "ArrowRight" ? Math.min(last, at + 1) : event.key === "ArrowLeft" ? Math.max(0, at < 0 ? last : at - 1)
      : event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "Escape" ? null : undefined;
    if (next === undefined) return;
    event.preventDefault(); setActive(next);
  };

  const row = active === null ? null : rows[active];
  // The tooltip sits beside the hovered column, flipping to its left near the right edge, so it never covers it.
  const edge = active === null ? 0 : centre(active) + (kind === "line" ? 10 : slot / 2 + 6);
  const flip = active !== null && edge + 200 > width;
  const tipStyle = active === null ? undefined : flip ? { right: width - (centre(active) - (kind === "line" ? 10 : slot / 2 + 6)), top: pad.top } : { left: edge, top: pad.top };
  const legend = series.length > 1;
  const markerIndex = marker ? rows.findIndex(item => item.x === marker.at) : -1;

  return <figure className={styles.figure}>
    <div ref={box} className={styles.chartBox}>
      <svg
        width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.liveChart}
        role="img" aria-labelledby={titleId} tabIndex={0}
        onPointerMove={pick} onPointerLeave={() => setActive(null)} onKeyDown={keys} onBlur={() => setActive(null)}
      >
        <title id={titleId}>{`${label}. Use the arrow keys to read each value; the table below has every value.`}</title>
        {ticks.map(tick => <g key={tick}>
          <line x1={pad.left} x2={pad.left + plotW} y1={y(tick)} y2={y(tick)} className={tick === 0 ? styles.baseline : styles.grid} />
          <text x={pad.left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axis}>{format === "percent" ? `${tick}%` : format === "degrees" ? `${tick}°` : format === "inches" ? `${tick}″` : format === "feet" ? `${compact(tick)} ft` : format === "dollars" ? `$${compact(tick)}` : compact(tick)}</text>
        </g>)}
        {markerIndex >= 0 && <g className={styles.marker}>
          <line x1={centre(markerIndex) - (kind === "line" ? 0 : slot / 2)} x2={centre(markerIndex) - (kind === "line" ? 0 : slot / 2)} y1={pad.top - 4} y2={pad.top + plotH} />
          {/* A label in the right half reads leftward, so it stays inside a phone-width chart. */}
          <text x={centre(markerIndex) - (kind === "line" ? 0 : slot / 2) + (markerIndex > rows.length / 2 ? -5 : 5)} y={pad.top + 8} textAnchor={markerIndex > rows.length / 2 ? "end" : "start"} className={styles.axis}>{marker!.text}</text>
        </g>}
        {active !== null && kind !== "line" && <rect x={centre(active) - slot / 2} y={pad.top} width={slot} height={plotH} className={styles.hoverBand} />}
        {kind === "bars" && rows.map((item, index) => {
          const value = item.values[0];
          if (value === null || value === 0) return null;
          const h = Math.max(1.5, plotH - (y(value) - pad.top));
          return <path key={item.x} d={roundedTop(centre(index) - barW / 2, pad.top + plotH - h, barW, h, Math.min(4, barW / 2))}
            fill={SERIES_COLORS[0]} className={active === index ? styles.markActive : styles.mark} />;
        })}
        {kind === "stacked" && rows.map((item, index) => {
          let base = 0;
          const segments = item.values.map((value, s) => ({ value: value ?? 0, s })).filter(segment => segment.value > 0);
          return <g key={item.x} className={active === index ? styles.markActive : styles.mark}>{segments.map((segment, n) => {
            const y0 = y(base), y1 = y(base + segment.value); base += segment.value;
            const h = Math.max(1, y0 - y1 - (n < segments.length - 1 ? 1 : 0));
            const last = n === segments.length - 1;
            return <path key={segment.s} d={last ? roundedTop(centre(index) - barW / 2, y0 - h, barW, h, Math.min(4, barW / 2, h)) : `M${centre(index) - barW / 2} ${y0 - h}h${barW}v${h}h${-barW}Z`} fill={SERIES_COLORS[segment.s % SERIES_COLORS.length]} />;
          })}</g>;
        })}
        {kind === "line" && series.map((item, s) => {
          // A missing value breaks the line: the gap is drawn as a gap, never bridged.
          const at = rows.map((r, index) => r.values[s] === null ? null : { index, px: centre(index), py: y(r.values[s]!) });
          const d = at.map((point, i) => point ? `${at[i - 1] ? "L" : "M"}${point.px} ${point.py}` : "").join("");
          return <g key={item.key}>
            <path d={d} fill="none" stroke={SERIES_COLORS[s]} strokeWidth={dots ? 2.5 : 2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s > 0 ? "6 4" : undefined} />
            {at.map((point, i) => point && (dots || active === point.index || (!at[i - 1] && !at[i + 1]))
              ? <circle key={i} cx={point.px} cy={point.py} r={active === point.index ? 5.5 : dots ? 4 : 2.5} fill={SERIES_COLORS[s]} className={styles.dot} /> : null)}
          </g>;
        })}
        {kind === "line" && active !== null && <line x1={centre(active)} x2={centre(active)} y1={pad.top} y2={pad.top + plotH} className={styles.crosshair} />}
        {/* A line chart also labels its last row, unless that would crowd the regular label just before it. */}
        {rows.map((item, index) => index % every === 0 || index === rows.length - 1 && kind === "line" && index % every >= every / 2
          ? <text key={item.x} x={centre(index)} y={height - 8} textAnchor="middle" className={styles.axis}>{item.x}</text> : null)}
      </svg>
      {row && <div className={styles.tooltip} style={tipStyle} role="status" aria-live="polite">
        <strong className={styles.tooltipTitle}>{row.x}</strong>
        {kind === "stacked" && row.values.some(value => value !== null) && <div className={styles.tooltipTotal}><b>{formatValue(totals[active!], format)}</b> in all</div>}
        {series.map((item, s) => (kind !== "stacked" || (row.values[s] ?? 0) > 0) && <div key={item.key} className={styles.tooltipRow}>
          {legend && <i style={{ background: SERIES_COLORS[s] }} aria-hidden="true" />}
          <b>{formatValue(row.values[s], format)}</b> <span>{item.label}</span>
        </div>)}
        {row.note && <small>{row.note}</small>}
      </div>}
    </div>
    {legend && <figcaption className={styles.legend}>{series.map((item, s) => <span key={item.key}>
      <i className={kind === "line" ? styles.legendLine : styles.legendSwatch} style={kind === "line" ? { borderColor: SERIES_COLORS[s], borderStyle: s > 0 ? "dashed" : "solid" } : { background: SERIES_COLORS[s] }} aria-hidden="true" />{item.label}
    </span>)}</figcaption>}
  </figure>;
}

/** A bar anchored to the baseline with only its top corners rounded. */
export function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h));
  return `M${x} ${y + h}V${y + radius}Q${x} ${y} ${x + radius} ${y}H${x + w - radius}Q${x + w} ${y} ${x + w} ${y + radius}V${y + h}Z`;
}
