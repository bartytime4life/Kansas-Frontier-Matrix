"use client";

// Small interactive SVG charts for the county pages. Server-rendered at a default width, then redrawn at the
// container's real width so text stays readable on phones. Every value a tooltip shows is also in the table
// beside the chart; the tooltip only adds a faster way to read it. Keyboard: focus the chart, then use the
// arrow keys (Home and End jump to the ends).
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { DASHES, THING } from "../chart-colors.mjs";
import styles from "./counties.module.css";

export type ValueFormat = "count" | "percent" | "people" | "degrees" | "inches" | "cfs" | "feet" | "acres" | "yield" | "head" | "dollars";
export type ChartSeries = {
  key: string; label: string;
  /** The name written beside the line or bar, when the full one is too long for a phone. */
  short?: string;
  /** The color of the thing, from chart-colors.mjs. Left out, it has none of its own and is plain. */
  color?: string;
  /** What the place is held against, such as all of Kansas. */
  beside?: boolean;
};
export type ChartRow = { x: string; values: (number | null)[]; note?: string };
export type ChartMarker = { at: string; text: string };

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
  /** The word before the highest value, written on the chart: "Most", "Warmest". Null leaves it out. */
  high?: string | null;
};

const colorOf = (series: ChartSeries) => series.beside ? THING.beside : series.color ?? THING.plain;
/** About how wide 12 px words are. Names are kept short enough that a close guess will do. */
const wide = (text: string) => text.length * 6.9;
/** Names in a column, moved apart just enough to be read. */
export function spread(wanted: number[], gap: number, low: number, high: number) {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b]), at = [...wanted];
  order.forEach((i, n) => { at[i] = Math.max(at[i], n ? at[order[n - 1]] + gap : low); });
  [...order].reverse().forEach((i, n) => { at[i] = Math.min(at[i], n ? at[order[order.length - n]] - gap : high); });
  return at;
}

export function CountyChart({ label, kind, series, rows, format = "count", max, marker, labelEvery = 1, height = 240, dots = true, high = "Most" }: Props) {
  const [box, width] = useWidth(640);
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  const named = series.length > 1, names = series.map(item => item.short ?? item.label);
  const pad = { left: 46, right: named ? Math.min(width * 0.34, Math.max(...names.map(wide)) + 24) : 18, top: 32, bottom: 28 };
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
  // Names sit at the end of each line, or beside the last bar, so nobody has to match colors with a key.
  const lastRow = rows.findLastIndex(item => item.values.some(value => value !== null && value > 0));
  const ends = !named ? [] : series.flatMap((_, s) => {
    if (kind === "stacked") {
      const under = (rows[lastRow]?.values ?? []).slice(0, s).reduce<number>((sum, value) => sum + (value ?? 0), 0);
      return [{ s, x: centre(lastRow) + barW / 2, y: y(under + (rows[lastRow]?.values[s] ?? 0) / 2), through: null }];
    }
    const index = rows.findLastIndex(item => item.values[s] !== null);
    if (index < 0) return [];
    // Keep label strokes outside the plot so they cannot extend a series across unpublished years.
    return [{ s, x: pad.left + plotW, y: y(rows[index].values[s]!), through: index < rows.length - 1 ? rows[index].x : null }];
  });
  const nameY = spread(ends.map(end => end.y), 15, pad.top, pad.top + plotH);
  // The one thing worth seeing: the highest value of the place itself, never of what it is held against.
  const best = rows.flatMap((item, index) => kind === "stacked" ? [{ index, s: 0, value: totals[index] }] : item.values.flatMap((value, s) => value === null || series[s].beside ? [] : [{ index, s, value }]))
    .reduce<{ index: number; s: number; value: number } | null>((top, item) => item.value > (top?.value ?? 0) ? item : top, null);
  const say = high && best ? `${high}: ${named && kind !== "stacked" ? `${names[best.s]}, ` : ""}${formatValue(best.value, format)}, ${rows[best.index].x}` : "";
  const sayX = best ? Math.max(pad.left + wide(say) / 2, Math.min((named ? pad.left + plotW + 4 : width - 4) - wide(say) / 2, centre(best.index))) : 0;
  // On a line chart the words stay clear of every line they pass: just above them all, or just below, whichever is nearer.
  const passed = kind === "line" && best ? rows.flatMap((item, index) => Math.abs(centre(index) - sayX) > wide(say) / 2 + slot ? [] : item.values.flatMap(value => value === null ? [] : [y(value)])) : [];
  const point = best ? y(best.value) : 0, above = Math.min(point, ...passed) - 9, below = Math.max(point, ...passed) + 21;
  const sayY = above >= 12 && (point - above <= below - point || below > pad.top + plotH - 4) ? above : below > pad.top + plotH - 4 ? point - 9 : below;
  // Bars leave the same empty space for "none" and for "nobody wrote it down". A run with no record is hatched.
  const missing: [number, number][] = [];
  if (kind !== "line") rows.forEach((item, index) => { if (item.values.some(value => value !== null)) return; const run = missing.at(-1); if (run && run[1] === index - 1) run[1] = index; else missing.push([index, index]); });
  const markerIndex = marker ? rows.findIndex(item => item.x === marker.at) : -1;

  return <figure className={styles.figure}>
    <div ref={box} className={styles.chartBox}>
      <svg
        width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.liveChart}
        role="img" aria-labelledby={titleId} tabIndex={0}
        onPointerDown={pick} onPointerMove={pick} onPointerLeave={event => { if (event.pointerType === "mouse") setActive(null); }} onKeyDown={keys} onBlur={() => setActive(null)}
      >
        <title id={titleId}>{`${label}. Use the arrow keys to read each value; the table below has every value.`}</title>
        {ticks.map(tick => <g key={tick}>
          <line x1={pad.left} x2={pad.left + plotW} y1={y(tick)} y2={y(tick)} className={tick === 0 ? styles.baseline : styles.grid} />
          <text x={pad.left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axis}>{format === "percent" ? `${tick}%` : format === "degrees" ? `${tick}°` : format === "inches" ? `${tick}″` : format === "feet" ? `${compact(tick)} ft` : format === "dollars" ? `$${compact(tick)}` : compact(tick)}</text>
        </g>)}
        {missing.length > 0 && <defs><pattern id={`${titleId}-none`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line y2="7" className={styles.hatch} /></pattern></defs>}
        {missing.map(([from, to]) => { const x = centre(from) - slot / 2, w = (to - from + 1) * slot; return <g key={from} data-missing={to - from + 1}>
          <rect x={x} y={pad.top} width={w} height={plotH} fill={`url(#${titleId}-none)`} />
          {w > 86 && <text x={x + w / 2} y={pad.top + plotH / 2} textAnchor="middle" className={styles.said}>Not recorded</text>}
        </g>; })}
        {markerIndex >= 0 && <g className={styles.marker}>
          <line x1={centre(markerIndex) - (kind === "line" ? 0 : slot / 2)} x2={centre(markerIndex) - (kind === "line" ? 0 : slot / 2)} y1={16} y2={pad.top + plotH} />
          {/* A label in the right half reads leftward, so it stays inside a phone-width chart. */}
          <text x={centre(markerIndex) - (kind === "line" ? 0 : slot / 2) + (markerIndex > rows.length / 2 ? -5 : 5)} y={11} textAnchor={markerIndex > rows.length / 2 ? "end" : "start"} className={styles.axis}>{marker!.text}</text>
        </g>}
        {active !== null && kind !== "line" && <rect x={centre(active) - slot / 2} y={pad.top} width={slot} height={plotH} className={styles.hoverBand} />}
        {kind === "bars" && rows.map((item, index) => {
          const value = item.values[0];
          if (value === null || value === 0) return null;
          const h = Math.max(1.5, plotH - (y(value) - pad.top));
          return <path key={item.x} d={roundedTop(centre(index) - barW / 2, pad.top + plotH - h, barW, h, Math.min(4, barW / 2))}
            fill={colorOf(series[0])} className={active === index ? styles.markActive : styles.mark} />;
        })}
        {kind === "stacked" && rows.map((item, index) => {
          let base = 0;
          const segments = item.values.map((value, s) => ({ value: value ?? 0, s })).filter(segment => segment.value > 0);
          return <g key={item.x} className={active === index ? styles.markActive : styles.mark}>{segments.map((segment, n) => {
            const y0 = y(base), y1 = y(base + segment.value); base += segment.value;
            const h = Math.max(1, y0 - y1 - (n < segments.length - 1 ? 1 : 0));
            const last = n === segments.length - 1;
            return <path key={segment.s} d={last ? roundedTop(centre(index) - barW / 2, y0 - h, barW, h, Math.min(4, barW / 2, h)) : `M${centre(index) - barW / 2} ${y0 - h}h${barW}v${h}h${-barW}Z`} fill={colorOf(series[segment.s])} />;
          })}</g>;
        })}
        {kind === "line" && series.map((item, s) => {
          // A missing value breaks the line: the gap is drawn as a gap, never bridged.
          const at = rows.map((r, index) => r.values[s] === null ? null : { index, px: centre(index), py: y(r.values[s]!) });
          const d = at.map((point, i) => point ? `${at[i - 1] ? "L" : "M"}${point.px} ${point.py}` : "").join("");
          return <g key={item.key}>
            <path d={d} fill="none" stroke={colorOf(item)} strokeWidth={item.beside ? 1.75 : 2.5} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={item.beside ? "3 4" : DASHES[s % DASHES.length]} />
            {at.map((point, i) => point && (dots || active === point.index || (!at[i - 1] && !at[i + 1]))
              ? <circle key={i} cx={point.px} cy={point.py} r={active === point.index ? 5.5 : dots ? 4 : 2.5} fill={colorOf(item)} className={styles.dot} /> : null)}
          </g>;
        })}
        {kind === "line" && active !== null && <line x1={centre(active)} x2={centre(active)} y1={pad.top} y2={pad.top + plotH} className={styles.crosshair} />}
        {ends.map(({ s, x, y, through }, i) => <g key={series[s].key} className={styles.endName}>
          {through && <title>{`${series[s].label} last recorded in ${through}`}</title>}
          <path d={`M${x + 5} ${y}L${pad.left + plotW + 9} ${nameY[i]}h6`} stroke={colorOf(series[s])} />
          <text x={pad.left + plotW + 19} y={nameY[i] + 4}>{names[s]}</text>
        </g>)}
        {best && say && <g className={styles.said} data-said>
          {kind === "line" && <circle cx={centre(best.index)} cy={y(best.value)} r={5} className={styles.saidRing} />}
          <text x={sayX} y={sayY} textAnchor="middle">{say}</text>
        </g>}
        {/* A line chart also labels its last row, unless that would crowd the regular label just before it. */}
        {rows.map((item, index) => index % every === 0 || index === rows.length - 1 && kind === "line" && index % every >= every / 2 && (index % every) * (plotW / index) >= 34
          ? <text key={item.x} x={centre(index)} y={height - 8} textAnchor="middle" className={styles.axis}>{item.x}</text> : null)}
      </svg>
      {row && <div className={styles.tooltip} style={tipStyle} role="status" aria-live="polite">
        <strong className={styles.tooltipTitle}>{row.x}</strong>
        {kind === "stacked" && row.values.some(value => value !== null) && <div className={styles.tooltipTotal}><b>{formatValue(totals[active!], format)}</b> in all</div>}
        {series.map((item, s) => (kind !== "stacked" || (row.values[s] ?? 0) > 0) && <div key={item.key} className={styles.tooltipRow}>
          {named && <i style={{ background: colorOf(item) }} aria-hidden="true" />}
          <b>{formatValue(row.values[s], format)}</b> <span>{item.label}</span>
        </div>)}
        {row.note && <small>{row.note}</small>}
      </div>}
    </div>
  </figure>;
}

/** A bar anchored to the baseline with only its top corners rounded. */
export function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h));
  return `M${x} ${y + h}V${y + radius}Q${x} ${y} ${x + radius} ${y}H${x + w - radius}Q${x + w} ${y} ${x + w} ${y + radius}V${y + h}Z`;
}
