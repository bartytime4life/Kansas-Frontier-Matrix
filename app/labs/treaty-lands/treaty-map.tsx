"use client";
import { useMemo, useRef, useState } from "react";
import { oneOf, useKept } from "../../kept-in-address";
import { hoverAt, type Hover } from "../history-timelines/pointer";
import { StepPlayer } from "../history-timelines/player";
import { useNarrow } from "../history-timelines/narrow";
import styles from "../history-timelines/timelines.module.css";
import { areaState, longDate, treatyDates, type AreaState, type TreatyArea, type TreatyLands } from "./treaty-model";

const FILL: Record<AreaState, string> = { ahead: "#22303f", between: "#257de0", now: "#e5c887", past: "#5d6f82" };
const LEGEND: [AreaState, string][] = [["now", "Has this date"], ["between", "Has an earlier date and a later one"], ["past", "Its last date has passed"], ["ahead", "Its first date is still to come"]];
const HOST: [string, string][] = [["archive.org", "Royce’s table"], ["babel.hathitrust.org", "Treaty text"]];

function AreaCard({ area, current, onPick }: { area: TreatyArea; current: string; onPick?: () => void }) {
  return <li className={styles.card}>
    <h3>{area.nations.join("; ")}</h3>
    <p>Area {area.number} on Royce’s maps{area.reachesBeyond.length ? `. It continues into ${area.reachesBeyond.join(", ")}; only the Kansas part is drawn.` : "."}</p>
    <ul>{area.dates.map(item => <li key={item.date}>
      {item.date === current ? <strong>{longDate(item.date)}</strong> : longDate(item.date)}
      {[...item.royce, ...item.kappler].map((url, i) => <span key={url}> · <a href={url} target="_blank" rel="noreferrer" aria-label={`${HOST.find(([host]) => url.includes(host))?.[1] ?? "Source"}, ${longDate(item.date)}, area ${area.number}${i ? `, link ${i + 1}` : ""}`}>{HOST.find(([host]) => url.includes(host))?.[1] ?? "Source"}</a></span>)}
    </li>)}
    {area.documents.map(url => <li key={url}><a href={url} target="_blank" rel="noreferrer">Law or order for area {area.number}</a></li>)}</ul>
    {area.today.length > 0 && <details><summary>Nations today, as the Forest Service lists them ({area.today.length})</summary><p>{area.today.join("; ")}</p></details>}
    {onPick && <button type="button" className={styles.show} onClick={onPick}>Outline area {area.number} on the map</button>}
  </li>;
}

export function TreatyMap({ data, counties }: { data: TreatyLands; counties: string[] }) {
  const dates = useMemo(() => treatyDates(data.areas), [data]);
  const [step, setStep] = useKept("date", 0, text => { const at = dates.indexOf(text); return at < 0 ? undefined : at; }, at => dates[at]);
  const [picked, setPicked] = useKept<string | null>("area", null, oneOf(data.areas.map(area => area.number)));
  const [hover, setHover] = useState<Hover | null>(null);
  const map = useRef<HTMLDivElement>(null);
  const date = dates[step], named = data.areas.filter(area => areaState(area, date) === "now");
  const chosen = data.areas.find(area => area.number === picked), hovered = data.areas.find(area => area.number === hover?.id);

  const narrow = useNarrow(), width = narrow ? 400 : 1000, height = 120, first = Date.UTC(1825, 0), last = Date.UTC(1882, 0);
  const x = (value: string | number) => 12 + ((typeof value === "number" ? value : Date.parse(value)) - first) / (last - first) * (width - 24);
  const counts = dates.map(day => data.areas.filter(area => area.dates.some(item => item.date === day)).length), most = Math.max(...counts);
  const nearest = (clientX: number, box: DOMRect) => {
    const at = (clientX - box.left) / box.width * width;
    return dates.reduce((best, day, i) => Math.abs(x(day) - at) < Math.abs(x(dates[best]) - at) ? i : best, 0);
  };

  return <div className={styles.stage}>
    <StepPlayer step={step} count={dates.length} label="Treaty date" valueText={longDate(date)} playLabel="Play the treaty dates" interval={1100} onStep={setStep} />
    <p className={styles.status} role="status"><strong>{longDate(date)}</strong>: {named.length === 1 ? "one area" : `${named.length} areas`} · {[...new Set(named.flatMap(area => area.nations))].join("; ")}</p>
    <div className={styles.wrap} ref={map}>
      <svg className={styles.map} viewBox={`0 0 ${data.width} ${data.height}`} role="img" aria-label={`Map of Kansas on ${longDate(date)}. Gold areas: ${named.map(area => `${area.number}, ${area.nations.join(" and ")}`).join("; ")}. The cards below list the same areas.`} onPointerLeave={() => setHover(null)}>
        <defs><clipPath id="treaty-kansas">{counties.map((path, i) => <path key={i} d={path} />)}</clipPath></defs>
        {counties.map((path, i) => <path key={i} d={path} className={styles.outline} />)}
        <g clipPath="url(#treaty-kansas)">
          {/* Largest first, so a small reserve stays visible inside an older, larger area. */}
          {data.areas.map(area => ({ area, state: areaState(area, date) })).sort((a, b) => Number(a.state === "now") - Number(b.state === "now")).map(({ area, state }) =>
            <path key={area.number} d={area.path} fillRule="evenodd" fill={FILL[state]} fillOpacity={state === "ahead" ? 0 : 0.92} className={styles.area} data-area={area.number} data-state={state}
              style={state === "ahead" ? { pointerEvents: "none", stroke: "none" } : undefined}
              onPointerMove={event => setHover(hoverAt(area.number, event))} onClick={() => setPicked(area.number)} />)}
          {chosen && <path d={chosen.path} className={styles.picked} />}
        </g>
        {counties.map((path, i) => <path key={i} d={path} className={styles.countyLine} />)}
      </svg>
      {hover && hovered && <div className={`${styles.tip} ${hover.left ? styles.tipLeft : ""}`} style={{ left: hover.x, top: hover.y }}><strong>{hovered.nations.join("; ")}</strong><span>Area {hovered.number}</span><span>{hovered.dates.map(item => item.date.slice(0, 4)).join(", ")}</span></div>}
    </div>
    <ul className={styles.legend} aria-label="Map colors">{LEGEND.map(([state, label]) => <li key={state}><i style={{ background: state === "ahead" ? "#16212d" : FILL[state] }} aria-hidden="true" />{label}</li>)}</ul>
    <div className={styles.row}><h2 className={styles.heading}>Read one area</h2><label className={styles.field}>Area<select aria-label="Area" value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}>
      <option value="">Choose an area, or click the map</option>
      {[...data.areas].sort((a, b) => a.nations[0].localeCompare(b.nations[0]) || Number(a.number) - Number(b.number)).map(area => <option key={area.number} value={area.number}>{area.nations.join("; ").slice(0, 70)} · area {area.number}</option>)}
    </select></label></div>
    {chosen && <ul className={styles.cards}><AreaCard area={chosen} current={date} /></ul>}
    <figure style={{ margin: 0 }}>
      <figcaption className={styles.note}>All {dates.length} dates. A taller line means more areas share that date. Click the timeline to jump.</figcaption>
      <svg className={`${styles.chart} ${narrow ? styles.narrow : ""}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Timeline of ${dates.length} dates from ${longDate(dates[0])} to ${longDate(dates.at(-1)!)}`}>
        {[1830, 1840, 1850, 1860, 1870, 1880].map(year => <g key={year}><line x1={x(Date.UTC(year, 0))} x2={x(Date.UTC(year, 0))} y1={6} y2={96} className={styles.grid} /><text x={x(Date.UTC(year, 0))} y={114} textAnchor="middle" className={styles.axis}>{year}</text></g>)}
        {dates.map((day, i) => <line key={day} x1={x(day)} x2={x(day)} y1={94} y2={88 - counts[i] / most * 74} className={`${styles.stem} ${i === step ? styles.stemOn : ""}`} />)}
        <rect x={0} y={0} width={width} height={height} className={styles.hit} onClick={event => setStep(nearest(event.clientX, event.currentTarget.getBoundingClientRect()))} />
      </svg>
    </figure>
    <h2 className={styles.heading}>{longDate(date)}</h2>
    <ul className={styles.cards}>{named.map(area => <AreaCard key={area.number} area={area} current={date} onPick={() => { setPicked(area.number); map.current?.scrollIntoView({ block: "center" }); }} />)}</ul>
  </div>;
}
