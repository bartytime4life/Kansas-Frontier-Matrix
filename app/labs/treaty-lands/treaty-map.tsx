"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { oneOf, useKept } from "../../kept-in-address";
import { MapKey } from "../county-map";
import look from "../county-map.module.css";
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { dateAfterKey } from "../rows-over-time-model.mjs";
import { StepPlayer } from "../history-timelines/player";
import timeline from "../history-timelines/timelines.module.css";
import styles from "./treaty.module.css";
import { areaState, longDate, STANDOUT_DATE, treatyDates, type AreaState, type TreatyArea, type TreatyLands } from "./treaty-model";

const FILL: Record<AreaState, string> = { ahead: "#16212d", between: "#3f6f9f", now: "#e5c887", past: "#4c5b6b" };
const LEGEND: [string, string][] = [[FILL.now, "On this date"], [FILL.between, "Before, and again later"], [FILL.past, "All dates past"]];
const HOST: [string, string][] = [["archive.org", "Royce’s table"], ["babel.hathitrust.org", "Treaty text"]];
// Today's cities, to find your place by.
const TOWNS: [string, number, number][] = [["Topeka", 848, 166], ["Wichita", 631, 398]];
const FIRST = Date.UTC(1824, 6), LAST = Date.UTC(1882, 6), along = (value: number) => (value - FIRST) / (LAST - FIRST) * 100;

function AreaCard({ area, current, onPick }: { area: TreatyArea; current: string; onPick?: () => void }) {
  return <li className={timeline.card}>
    <h3>{area.nations.join("; ")}</h3>
    <p>Area {area.number} on Royce’s maps{area.reachesBeyond.length ? `. It continues into ${area.reachesBeyond.join(", ")}; only the Kansas part is drawn.` : "."}</p>
    <ul>{area.dates.map(item => <li key={item.date}>
      {item.date === current ? <strong>{longDate(item.date)}</strong> : longDate(item.date)}
      {[...item.royce, ...item.kappler].map((url, i) => <span key={url}> · <a href={url} target="_blank" rel="noreferrer" aria-label={`${HOST.find(([host]) => url.includes(host))?.[1] ?? "Source"}, ${longDate(item.date)}, area ${area.number}${i ? `, link ${i + 1}` : ""}`}>{HOST.find(([host]) => url.includes(host))?.[1] ?? "Source"}</a></span>)}
    </li>)}
    {area.documents.map(url => <li key={url}><a href={url} target="_blank" rel="noreferrer">Law or order for area {area.number}</a></li>)}</ul>
    {area.today.length > 0 && <details><summary>Nations today, as the Forest Service lists them ({area.today.length})</summary><p>{area.today.join("; ")}</p></details>}
    {onPick && <button type="button" className={timeline.show} onClick={onPick}>Outline area {area.number} on the map</button>}
  </li>;
}

/** Every date as one line under the map, at its real place in time. This is the part a finger or the arrow keys move. */
function Dates({ dates, counts, step, tell, onStep }: { dates: string[]; counts: number[]; step: number; tell: string; onStep: (step: number) => void }) {
  const most = Math.max(...counts), marks = dates.map(day => along(Date.parse(day))), busy = dates.filter(day => day.startsWith("1854")).length;
  const touch = (event: PointerEvent) => { if (event.type === "pointermove" && !event.buttons) return; const box = event.currentTarget.getBoundingClientRect(), at = (event.clientX - box.left) / box.width * 100; onStep(marks.reduce((best, mark, i) => Math.abs(mark - at) < Math.abs(marks[best] - at) ? i : best, 0)); };
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, step, dates.length); if (next === null) return; event.preventDefault(); onStep(next); };
  return <div className={styles.dates} role="slider" tabIndex={0} aria-label="Date of a treaty, law or order" aria-valuemin={1} aria-valuemax={dates.length} aria-valuenow={step + 1} aria-valuetext={tell} onPointerDown={touch} onPointerMove={touch} onKeyDown={keys}>
    {marks.map((mark, i) => <i key={dates[i]} data-now={i === step || undefined} style={{ left: `${mark}%`, height: `${counts[i] / most * 100}%` }} />)}
    <em style={{ left: `${along(Date.UTC(1855, 0))}%` }}>{busy} dates in 1854</em>
    {[1830, 1840, 1850, 1860, 1870, 1880].map(year => <span key={year} style={{ left: `${along(Date.UTC(year, 0))}%` }}>{year}</span>)}
  </div>;
}

export function TreatyMap({ data, counties, table, words, sources }: { data: TreatyLands; counties: string[]; table: ReactNode; words: ReactNode; sources: ReactNode }) {
  const dates = useMemo(() => treatyDates(data.areas), [data]);
  const [step, setStep] = useKept("date", dates.indexOf(STANDOUT_DATE), text => { const at = dates.indexOf(text); return at < 0 ? undefined : at; }, at => dates[at]);
  const [picked, setPicked] = useKept<string | null>("area", null, oneOf(data.areas.map(area => area.number)));
  const [over, setOver] = useState<string | null>(null), map = useRef<HTMLDivElement>(null), [scale, setScale] = useState(1);
  useEffect(() => { const watch = new ResizeObserver(([entry]) => setScale(Math.max(.2, Math.min(entry.contentRect.width / data.width, entry.contentRect.height / data.height)))); watch.observe(map.current!); return () => watch.disconnect(); }, [data]);
  const date = dates[step], named = data.areas.filter(area => areaState(area, date) === "now"), nations = [...new Set(named.flatMap(area => area.nations))];
  const chosen = data.areas.find(area => area.number === picked), seen = data.areas.find(area => area.number === over);
  const counts = dates.map(day => data.areas.filter(area => area.dates.some(item => item.date === day)).length);
  const areas = named.length === 1 ? "one area" : `${named.length} areas`, tell = `${longDate(date)}: ${nations.join(", ")}`;
  const under = (event: { target: EventTarget }) => (event.target as Element).getAttribute("data-area");

  return <div className={look.lab}>
    <LabOpening question="When did treaties divide Kansas land?">
      <LabPicture kansas="dates" note={<MapKey title="" items={LEGEND} />}>
        <div className={styles.opening}>
          <p className={styles.read} aria-hidden="true">{seen ? `Area ${seen.number}: ${seen.nations.join(", ")}` : tell}</p>
          <div ref={map} className={styles.board}>
            <svg className={styles.map} viewBox={`0 0 ${data.width} ${data.height}`} role="img" aria-label={`Map of Kansas on ${longDate(date)}. Gold areas: ${named.map(area => `${area.number}, ${area.nations.join(" and ")}`).join("; ")}.`}
              onPointerMove={event => { if (event.pointerType === "mouse") setOver(under(event)); }} onPointerLeave={() => setOver(null)} onClick={event => { const area = under(event); if (area) setPicked(area); }}>
              <defs><clipPath id="treaty-kansas">{counties.map((path, i) => <path key={i} d={path} />)}</clipPath></defs>
              {counties.map((path, i) => <path key={i} d={path} className={timeline.outline} />)}
              <g clipPath="url(#treaty-kansas)">
                {/* Largest first, so a small reserve stays visible inside an older, larger area. */}
                {data.areas.map(area => ({ area, state: areaState(area, date) })).sort((a, b) => Number(a.state === "now") - Number(b.state === "now")).map(({ area, state }) =>
                  <path key={area.number} d={area.path} fillRule="evenodd" fill={FILL[state]} fillOpacity={state === "ahead" ? 0 : 0.92} className={timeline.area} data-area={area.number} data-state={state}
                    style={state === "ahead" ? { pointerEvents: "none", stroke: "none" } : undefined} />)}
                {chosen && <path d={chosen.path} className={timeline.picked} />}
              </g>
              {counties.map((path, i) => <path key={i} d={path} className={timeline.countyLine} />)}
              {TOWNS.map(([name, x, y]) => <g key={name} className={styles.town}><circle cx={x} cy={y} r={3 / scale} /><text x={x - 7 / scale} y={y + 4 / scale} fontSize={13 / scale} strokeWidth={4 / scale}>{name}</text></g>)}
            </svg>
          </div>
          <Dates dates={dates} counts={counts} step={step} tell={tell} onStep={setStep} />
        </div>
      </LabPicture>
      <LabSay>On <strong>{longDate(date)}</strong>, a treaty, law or order named {areas}. Not every date is a loss.</LabSay>
      <LabControls>
        <label>Date<select value={date} onChange={event => setStep(dates.indexOf(event.target.value))}>{dates.map(day => <option key={day} value={day}>{longDate(day)}</option>)}</select></label>
        <label>Area<select value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}>
          <option value="">Choose, or touch the map</option>
          {[...data.areas].sort((a, b) => a.nations[0].localeCompare(b.nations[0]) || Number(a.number) - Number(b.number)).map(area => <option key={area.number} value={area.number}>{area.nations.join("; ").slice(0, 70)} · area {area.number}</option>)}
        </select></label>
      </LabControls>
      <LabMore><StepPlayer step={step} count={dates.length} label="Play through the dates" valueText={date.slice(0, 4)} playLabel="Play the treaty dates" interval={1100} onStep={setStep} /></LabMore>
    </LabOpening>

    <LabPart title="Read the treaties" hint={`${areas} on this date`}><section id="treaty-date" className={look.part}>
      <h3 className={timeline.heading}>{longDate(date)}</h3>
      <ul className={timeline.cards}>{named.map(area => <AreaCard key={area.number} area={area} current={date} onPick={() => { setPicked(area.number); map.current?.scrollIntoView({ block: "center" }); }} />)}</ul>
    </section></LabPart>
    <LabPart key={picked ?? "none"} title="Read one area" hint={chosen ? `Area ${chosen.number}` : "Choose one on the map"}><section id="treaty-area" className={look.part}>
      {chosen ? <ul className={timeline.cards}><AreaCard area={chosen} current={date} /></ul> : <p className={timeline.status}>Touch the map, or choose an area above, to see all of its dates and treaty texts.</p>}
    </section></LabPart>
    <LabPart title="What a date means" hint="Not always a loss"><section id="treaty-words" className={look.words}>{words}</section></LabPart>
    <LabPart title="Sources and method"><section id="treaty-sources" className={look.words}>{sources}</section></LabPart>
    <LabEnd>{table}</LabEnd>
  </div>;
}
