"use client";

// The /counties map: pick a measure to shade all 105 counties, or play the county boundaries from 1855 to 2000.
// Every county is a link to its page. The ranked table under the map holds every value the tooltip shows.
// A link can bring its own measure: /counties?by=wheat#county-atlas. The chat's answers link here this way.
import { RAMP, THING } from "../chart-colors.mjs";
import { useEffect, useMemo, useState, type PointerEvent } from "react";
import { oneOf, useKept, wholeNumber } from "../kept-in-address";
import type { AtlasCounty, AtlasFormat, AtlasMetric } from "../county-atlas";
import type { EraKind, MapCounty, MapEra } from "../kansas-county-map";
import { ERA_KIND_LABELS, eraViewBox, isCounty } from "../kansas-county-map-view";
import styles from "./counties.module.css";

type Props = { counties: AtlasCounty[]; metrics: AtlasMetric[]; map: { width: number; height: number; counties: MapCounty[] }; eras: MapEra[]; through: string };

// Little to much. Dark recedes toward the page and light is most. A thing with a color of its own keeps it here.
export const SEQUENTIAL = RAMP.plain;
const OWN: Readonly<Record<string, readonly string[]>> = { population: RAMP.people, age: RAMP.people, wheat: RAMP.wheat, corn: RAMP.corn, sorghum: RAMP.sorghum, soybeans: RAMP.soybeans, rain: RAMP.water, temperature: RAMP.heat, warming: RAMP.heat, tornadoes: RAMP.shaken, hail: RAMP.shaken, earthquakes: RAMP.shaken };
// People lost are slate, small to large. The county still at its peak in 2020 is in the color of people.
export const LOSS = ["#48596a", "#64788c", "#8699ab", "#a9bccd", "#e3eaf1"] as const;
export const AT_PEAK = THING.people;
const LOSS_EDGES = [-10, -25, -50, -75];
// Loss and growth around zero: dark on both sides of it, brighter the more a county changed.
export const CHANGE = [
  { from: 4, color: "#fad3e2", text: "Grew 4% or more" },
  { from: 2, color: "#e58fb1", text: "Grew 2 to 4%" },
  { from: 0, color: "#985873", text: "Same, or grew up to 2%" },
  { from: -2, color: "#48596a", text: "Lost up to 2%" },
  { from: -4, color: "#8699ab", text: "Lost 2 to 4%" },
  { from: -Infinity, color: "#e3eaf1", text: "Lost more than 4%" },
] as const;
const SIDE_LIST = 8;

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export function atlasValue(value: number | null | undefined, format: AtlasFormat) {
  if (value === null || value === undefined) return "No figure";
  switch (format) {
    case "percent": return `${value.toFixed(1)}%`;
    case "signedPercent": return value === 0 ? "At its peak in 2020" : `${value.toFixed(1)}%`;
    case "change": return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;
    case "dollars": return `$${whole.format(value)}`;
    case "year": return String(value);
    case "years": return `${value.toFixed(1)} years`;
    case "degrees": return `${value.toFixed(1)} °F`;
    case "degreesDelta": return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)} °F`;
    case "inches": return `${value.toFixed(1)} in`;
    case "squareMiles": return `${whole.format(value)} sq mi`;
    default: return whole.format(value);
  }
}

/** Six classes with about the same number of counties in each, so a few large counties do not wash out the rest. */
export function quantileBreaks(values: number[], classes = SEQUENTIAL.length) {
  const sorted = values.slice().sort((a, b) => a - b);
  const breaks: number[] = [];
  for (let i = 1; i < classes; i++) {
    const cut = sorted[Math.min(sorted.length - 1, Math.floor((i * sorted.length) / classes))];
    // A cut at the minimum would make an empty first class (common when many counties have zero).
    if (cut > sorted[0] && (!breaks.length || cut > breaks.at(-1)!)) breaks.push(cut);
  }
  return breaks;
}

export function shade(metric: AtlasMetric, breaks: number[], value: number | null) {
  if (value === null) return "transparent";
  if (metric.scale === "change") return CHANGE.find(step => value >= step.from)!.color;
  if (metric.scale === "diverging") {
    if (value >= 0) return AT_PEAK;
    const step = LOSS_EDGES.findIndex(edge => value > edge);
    return LOSS[step === -1 ? LOSS.length - 1 : step];
  }
  const index = breaks.findIndex(edge => value < edge);
  const steps = breaks.length + 1, at = index === -1 ? steps - 1 : index;
  const ramp = OWN[metric.id] ?? SEQUENTIAL;
  return ramp[Math.round((at / Math.max(1, steps - 1)) * (ramp.length - 1))];
}

/** The place of every county, best first. Counties with the same figure share a place, and the next place is skipped. */
export function places(ordered: { fips: string; value: number | null }[]) {
  const at = new Map<string, number>();
  ordered.forEach((item, index) => at.set(item.fips, index && ordered[index - 1].value === item.value ? at.get(ordered[index - 1].fips)! : index + 1));
  return at;
}

function legendItems(metric: AtlasMetric, breaks: number[], values: number[]) {
  if (metric.scale === "change") return CHANGE.map(({ color, text }) => ({ color, text }));
  if (metric.scale === "diverging") {
    return [
      { color: AT_PEAK, text: "At peak in 2020" },
      { color: LOSS[0], text: "0 to −10%" }, { color: LOSS[1], text: "−10 to −25%" }, { color: LOSS[2], text: "−25 to −50%" },
      { color: LOSS[3], text: "−50 to −75%" }, { color: LOSS[4], text: "More than −75%" },
    ];
  }
  const low = Math.min(...values), high = Math.max(...values), edges = [low, ...breaks, high];
  // Whole-number measures get closed ranges ("1 – 6", then "7 – 2,723"); others share their edges.
  const whole = values.every(Number.isInteger);
  return edges.slice(0, -1).map((from, i) => {
    const last = i === edges.length - 2, to = last ? high : whole ? edges[i + 1] - 1 : edges[i + 1];
    return { color: shade(metric, breaks, from), text: from === to ? atlasValue(from, metric.format) : `${atlasValue(from, metric.format)} – ${atlasValue(to, metric.format)}` };
  });
}

export function CountyAtlasMap({ counties, metrics, map, eras, through }: Props) {
  const [mode, setMode] = useKept<"compare" | "time">("map", "compare", oneOf(["time"]));
  const [metricId, setMetricId] = useKept<string>("by", metrics[0].id, oneOf(metrics.map(item => item.id)));
  const [hover, setHover] = useState<{ fips: string; x: number; y: number } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  // Whoever follows a link to one measure came for the ranking, so the whole list is open for them.
  useEffect(() => {
    const by = new URLSearchParams(location.search).get("by");
    if (metrics.some(item => item.id === by)) setListOpen(true); // eslint-disable-line react-hooks/set-state-in-effect -- the address is only known in the browser
  }, [metrics]);
  const metric = metrics.find(item => item.id === metricId) ?? metrics[0];
  const groups = [...new Set(metrics.map(item => item.group))];
  const byFips = useMemo(() => new Map(counties.map(county => [county.fips, county])), [counties]);
  const values = useMemo(() => Object.values(metric.values).filter((value): value is number => value !== null), [metric]);
  const breaks = useMemo(() => quantileBreaks(values), [values]);
  const legend = legendItems(metric, breaks, values);
  // The side list reads from the end of the ranking the measure names. Counts, dollars and shares draw bars from
  // zero; years and changes draw them from the far end of the range, so the differences show.
  const [ordered, without] = useMemo(() => {
    const all = counties.map(county => ({ ...county, value: metric.values[county.fips] ?? null })), up = metric.rank.order === "high" ? -1 : 1;
    return [all.filter(item => item.value !== null).sort((a, b) => up * (a.value! - b.value!) || a.name.localeCompare(b.name)), all.filter(item => item.value === null)];
  }, [counties, metric]);
  const place = useMemo(() => places(ordered), [ordered]);
  const top = ordered.slice(0, SIDE_LIST), tied = ordered.slice(SIDE_LIST).filter(item => item.value === top.at(-1)?.value).length;
  const far = metric.rank.order === "high" ? Math.min(...values) : Math.max(...values);
  const fromZero = ["count", "dollars", "percent", "change", "squareMiles"].includes(metric.format);
  const span = Math.max(...top.map(item => Math.abs((fromZero ? 0 : far) - (item.value ?? 0))), 1e-9);
  const barShare = (value: number | null) => (fromZero ? 0 : 12) + (Math.abs((fromZero ? 0 : far) - (value ?? 0)) / span) * (fromZero ? 100 : 88);

  const move = (fips: string) => (event: PointerEvent<SVGElement>) => {
    const bounds = (event.currentTarget.ownerSVGElement ?? event.currentTarget as unknown as SVGSVGElement).getBoundingClientRect();
    setHover({ fips, x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  };
  const hovered = hover ? byFips.get(hover.fips) : null;

  return <section className={styles.atlas} aria-labelledby="county-atlas">
    <div className={styles.atlasHead}>
      <h2 id="county-atlas">Kansas, county by county</h2>
      <div className={styles.segmented} role="group" aria-label="Map view">
        <button type="button" aria-pressed={mode === "compare"} onClick={() => setMode("compare")}>Compare counties</button>
        <button type="button" aria-pressed={mode === "time"} onClick={() => setMode("time")}>Boundaries through time</button>
      </div>
    </div>
    {mode === "compare" ? <>
      <label className={styles.measure}>Color the map by
        <select value={metric.id} onChange={event => setMetricId(event.target.value)}>
          {groups.map(group => <optgroup key={group} label={group}>
            {metrics.filter(item => item.group === group).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </optgroup>)}
        </select>
      </label>
      <div className={styles.atlasBody}>
        <div className={styles.atlasMapWrap}>
          <a className="skip-link" href="#after-atlas-map">Skip the county map</a>
          <svg className={styles.atlasMap} viewBox={`0 0 ${map.width} ${map.height}`} role="group" aria-label={`Map of Kansas counties shaded by ${metric.legend.toLowerCase()}`} onPointerLeave={() => setHover(null)}>
            {map.counties.map(shape => {
              const county = byFips.get(shape.fips), value = metric.values[shape.fips] ?? null;
              return <a key={shape.fips} href={county?.href} aria-label={`${county?.name}: ${atlasValue(value, metric.format)}`}
                onFocus={() => setHover({ fips: shape.fips, x: (shape.label[0] / map.width) * 100, y: -1 })} onBlur={() => setHover(null)}>
                <path d={shape.path} fill={shade(metric, breaks, value)} className={`${hover?.fips === shape.fips ? styles.atlasCountyActive : styles.atlasCounty}${value === null ? ` ${styles.atlasCountyNone}` : ""}`} onPointerMove={move(shape.fips)} />
              </a>;
            })}
            {hover && <path d={map.counties.find(shape => shape.fips === hover.fips)?.path} className={styles.atlasOutline} aria-hidden="true" />}
          </svg>
          <span id="after-atlas-map" tabIndex={-1} />
          {hovered && hover && <div className={styles.mapTip} style={hover.y < 0 ? { left: `${hover.x}%`, top: 8 } : { left: hover.x, top: hover.y }} role="status">
            <strong>{hovered.name}</strong>
            <b>{atlasValue(metric.values[hovered.fips], metric.format)}</b>
            <span>{metric.values[hovered.fips] === null ? metric.legend : `#${place.get(hovered.fips)} of ${values.length} by ${metric.rank.heading.toLowerCase()} · ${metric.legend}`}</span>
          </div>}
        </div>
        <aside className={styles.atlasSide}>
          <h3>{metric.legend}</h3>
          <ul className={styles.mapLegend}>
            {legend.map(item => <li key={item.text}><i style={{ background: item.color }} aria-hidden="true" />{item.text}</li>)}
            {without.length > 0 && <li><i className={styles.swatchNone} aria-hidden="true" />No figure published: {without.length} {without.length === 1 ? "county" : "counties"}</li>}
          </ul>
          <h4>{metric.rank.heading}</h4>
          <ol className={styles.rankBars}>{top.map(item => <li key={item.fips} onPointerEnter={() => setHover({ fips: item.fips, x: 0, y: -1 })} onPointerLeave={() => setHover(null)}>
            <a href={item.href}>{item.name.replace(/ County$/, "")}</a>
            <span className={styles.rankTrack}><span style={{ width: `${barShare(item.value)}%` }} /></span>
            <b>{atlasValue(item.value, metric.format)}</b>
          </li>)}</ol>
          {tied > 0 && <p className={styles.tied}>{tied} more {tied === 1 ? "county has" : "counties have"} the same figure as {top.at(-1)!.name}.</p>}
          <p className={styles.source}>Source: {metric.source}. County outlines: Newberry Library Atlas of Historical County Boundaries, simplified. Click a county to open its page.</p>
        </aside>
      </div>
      <details className={styles.atlasTable} open={listOpen} onToggle={event => setListOpen(event.currentTarget.open)}>
        <summary>All 105 counties, ranked: {metric.rank.heading.toLowerCase()} first</summary>
        <table className={styles.table}>
          <thead><tr><th scope="col">Rank</th><th scope="col">County</th><th scope="col">{metric.legend}</th></tr></thead>
          <tbody>{[...ordered, ...without].map(item => <tr key={item.fips}><td>{place.get(item.fips) ?? "–"}</td><td><a href={item.href}>{item.name}</a></td><td>{atlasValue(item.value, metric.format)}</td></tr>)}</tbody>
        </table>
      </details>
    </> : <BoundaryPlayer map={map} eras={eras} byFips={byFips} through={through} />}
  </section>;
}

const FIRST_YEAR = 1855, LAST_YEAR = 2000;
const ERA_CLASS: Record<EraKind, string> = { county: styles.eraCounty, extinct: styles.eraGone, territory: styles.eraGone, noncounty: styles.eraNone };

function BoundaryPlayer({ map, eras, byFips, through }: { map: Props["map"]; eras: MapEra[]; byFips: Map<string, AtlasCounty>; through: string }) {
  const [year, setYear] = useKept<number>("year", 1855, wholeNumber(FIRST_YEAR, LAST_YEAR));
  const [playing, setPlaying] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setYear(current => {
      if (current >= LAST_YEAR) { setPlaying(false); return current; }
      // The map changes most before 1890; after that, move faster through quiet decades.
      return current < 1890 ? current + 1 : Math.min(LAST_YEAR, current + 5);
    }), 260);
    return () => clearInterval(timer);
  }, [playing, setYear]);
  const day = `${year}-12-31`;
  const shown = eras.filter(era => era.start <= day && era.end >= day);
  const born = eras.filter(era => era.start.startsWith(`${year}-`) && isCounty(era));
  const counties = shown.filter(isCounty), today = counties.filter(era => era.fips).length;
  const gone = counties.length - today, unorganized = shown.length - counties.length;
  const hovered = hover ? shown.find(era => era.id === hover) : null;
  return <div className={styles.player}>
    <div className={styles.playerControls}>
      <button type="button" className={styles.playButton} onClick={() => { if (year >= LAST_YEAR) setYear(FIRST_YEAR); setPlaying(!playing); }} aria-label={playing ? "Pause" : "Play the years"}>{playing ? "❚❚" : "▶"}</button>
      <label className={styles.yearSlider}>
        <span className={styles.yearReadout}>{year}</span>
        <input type="range" min={FIRST_YEAR} max={LAST_YEAR} value={year} onChange={event => { setPlaying(false); setYear(Number(event.target.value)); }} aria-label="Year" />
      </label>
    </div>
    <p className={styles.playerStatus} role="status">{counties.length} {counties.length === 1 ? "county" : "counties"} at the end of {year}{gone > 0 && `, ${gone} of them since dissolved or merged`}{unorganized > 0 && `, plus ${unorganized === 1 ? "an area" : `${unorganized} areas`} in no county`}.{born.length > 0 && ` Changes this year: ${[...new Set(born.map(era => era.name))].slice(0, 8).join(", ")}${born.length > 8 ? " and more" : ""}.`}</p>
    <div className={styles.atlasMapWrap}>
      <a className="skip-link" href="#after-era-map">Skip the county map</a>
      <svg className={styles.atlasMap} viewBox={eraViewBox(map.width, map.height, shown)} role="group" aria-label={`Kansas county boundaries at the end of ${year}`}>
        {map.counties.map(shape => <path key={shape.fips} d={shape.path} className={styles.ghostCounty} />)}
        {shown.map(era => {
          const county = era.fips ? byFips.get(era.fips) : undefined;
          const shapeEl = <path d={era.path} className={ERA_CLASS[era.kind]} data-active={hover === era.id || undefined}
            onPointerEnter={() => setHover(era.id)} onPointerLeave={() => setHover(null)}><title>{`${era.name}, ${era.start.slice(0, 4)}–${era.end >= through ? "today" : era.end.slice(0, 4)}: ${ERA_KIND_LABELS[era.kind].toLowerCase()}`}</title></path>;
          return county ? <a key={era.id} href={county.href} aria-label={`${era.name} County`}>{shapeEl}</a> : <g key={era.id}>{shapeEl}</g>;
        })}
      </svg>
      <span id="after-era-map" tabIndex={-1} />
      {hovered && <div className={styles.mapTip} style={{ left: 12, top: 12 }}><strong>{hovered.name}{isCounty(hovered) ? " County" : ""}</strong><span>{hovered.start.slice(0, 4)} – {hovered.end >= through ? "today" : hovered.end.slice(0, 4)}{hovered.kind !== "county" && ` · ${ERA_KIND_LABELS[hovered.kind].replace(/^A /, "a ").toLowerCase()}`}</span></div>}
    </div>
    <ul className={styles.mapLegend} aria-label="Legend">
      <li><i className={styles.swatchEra} aria-hidden="true" />{ERA_KIND_LABELS.county}</li>
      <li><i className={styles.swatchGone} aria-hidden="true" />{ERA_KIND_LABELS.extinct}, or a Kansas Territory county now in Colorado</li>
      <li><i className={styles.swatchNone} aria-hidden="true" />{ERA_KIND_LABELS.noncounty}</li>
      <li><i className={styles.swatchGhost} aria-hidden="true" />Today&rsquo;s lines</li>
    </ul>
    <p className={styles.source}>Boundaries from the Newberry Library&rsquo;s Atlas of Historical County Boundaries, simplified for drawing. The atlas runs to 2000. Most of today&rsquo;s lines were in place by the 1890s; later changes were small adjustments along a few of them.</p>
  </div>;
}
