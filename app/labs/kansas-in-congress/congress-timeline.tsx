"use client";
import { useMemo, useState } from "react";
import { anyText, oneOf, useKept, wholeNumber } from "../../kept-in-address";
import { hoverAt, type Hover } from "../history-timelines/pointer";
import { StepPlayer } from "../history-timelines/player";
import styles from "../history-timelines/timelines.module.css";
import { biographyUrl, matches, PARTY_COLORS, seatLabel, seatLanes, servedIn, type Congress, type Span } from "./congress-model";

const FIRST = 1854, LAST = 2026, WIDTH = 1140, LEFT = 192, RIGHT = 12, TOP = 26, LANE = 17, GAP = 9;
const key = (span: Span) => `${span.id}-${span.seat}-${span.start}`;
const years = (span: Span) => { const a = span.start.slice(0, 4), b = span.end.slice(0, 4); return a === b ? a : `${a}–${b}`; };
const x = (date: string) => LEFT + (Math.max(Date.UTC(FIRST - 1, 11, 1), Date.parse(date)) - Date.UTC(FIRST - 1, 11, 1)) / (Date.UTC(2030, 0) - Date.UTC(FIRST - 1, 11, 1)) * (WIDTH - LEFT - RIGHT);

function Member({ span }: { span: Span }) {
  return <li className={styles.card}><h3>{span.name}</h3><p>{seatLabel(span.seat)} · {span.party} · {years(span)} · {span.terms === 1 ? "one term" : `${span.terms} terms`} on record</p>
    <a href={biographyUrl(span.id)} target="_blank" rel="noreferrer">Congress biography of {span.name}</a></li>;
}

export function CongressTimeline({ data }: { data: Congress }) {
  const [step, setStep] = useKept("year", LAST - FIRST, text => { const at = wholeNumber(FIRST, LAST)(text); return at === undefined ? undefined : at - FIRST; }, at => String(at + FIRST)), [query, setQuery] = useKept("name", "", anyText(60)), [picked, setPicked] = useKept<string | null>("entry", null, oneOf(data.spans.map(key))), [hover, setHover] = useState<Hover | null>(null);
  const rows = useMemo(() => {
    const seats = seatLanes(data.spans);
    return seats.map((row, i) => ({ ...row, top: TOP + seats.slice(0, i).reduce((sum, above) => sum + above.lanes.length * LANE + GAP, 0) }));
  }, [data]);
  const height = rows.at(-1)!.top + rows.at(-1)!.lanes.length * LANE + 30;
  const year = FIRST + step, serving = servedIn(data.spans, year), searching = query.trim() !== "", found = searching ? data.spans.filter(span => matches(span, query)) : [];
  const chosen = data.spans.find(span => key(span) === picked), hovered = data.spans.find(span => key(span) === hover?.id), middle = x(`${year}-07-01`);
  return <div className={styles.stage}>
    <StepPlayer step={step} count={LAST - FIRST + 1} label="Year" valueText={String(year)} playLabel="Play the years" interval={350} onStep={setStep} />
    <div className={styles.row}>
      <ul className={styles.legend} aria-label="Party in the record">{Object.entries(PARTY_COLORS).map(([party, color]) => <li key={party}><i style={{ background: color }} aria-hidden="true" />{party === "Ind. Republican" ? "Independent Republican" : party}</li>)}</ul>
      <label className={styles.field}>Find a name<input type="search" value={query} maxLength={60} onChange={event => setQuery(event.target.value)} /></label>
    </div>
    <p className={styles.status} role="status">{searching ? <><strong>{found.length}</strong> {found.length === 1 ? "entry matches" : "entries match"} “{query.trim()}”.</> : <><strong>{year}</strong>: {serving.length} {serving.length === 1 ? "entry" : "entries"} on record.</>}</p>
    <div className={styles.wrap}><div className={styles.scroll} tabIndex={0} role="region" aria-label="Seat timeline, scroll sideways on a small screen">
      <svg className={styles.chart} viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={`Kansas seats in Congress from ${FIRST} to ${LAST}, one row per seat, colored by party. The cards below name everyone serving in the chosen year.`} onPointerLeave={() => setHover(null)}>
        {[1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000, 2020].map(item => <g key={item}><line x1={x(`${item}-01-01`)} x2={x(`${item}-01-01`)} y1={TOP - 6} y2={height - 24} className={styles.grid} /><text x={x(`${item}-01-01`)} y={height - 8} textAnchor="middle" className={styles.axis}>{item}</text><text x={x(`${item}-01-01`)} y={12} textAnchor="middle" className={styles.axis}>{item}</text></g>)}
        {rows.map(row => <g key={row.seat}>
          <text x={LEFT - 12} y={row.top + row.lanes.length * LANE / 2 + 3} textAnchor="end" className={styles.seat}>{row.label}</text>
          {row.lanes.map((lane, i) => lane.map(span => <rect key={key(span)} x={x(span.start)} y={row.top + i * LANE} width={Math.max(2, x(span.end) - x(span.start) - 1.5)} height={LANE - 3} rx={2} fill={PARTY_COLORS[span.party]}
            stroke={picked === key(span) ? "#ffffff" : "none"} strokeWidth={2} className={`${styles.bar} ${searching && !matches(span, query) ? styles.dim : ""}`} data-member={span.id}
            onPointerMove={event => setHover(hoverAt(key(span), event))} onClick={() => setPicked(key(span))} />))}
        </g>)}
        <line x1={middle} x2={middle} y1={TOP - 6} y2={height - 24} className={styles.cursor} />
      </svg></div>
      {hovered && <p className={styles.status} aria-hidden="true"><strong>{hovered.name}</strong> · {seatLabel(hovered.seat)} · {hovered.party} · {years(hovered)}</p>}
    </div>
    {chosen && <><h2 className={styles.heading}>Selected</h2><ul className={styles.cards}><Member span={chosen} /></ul></>}
    <h2 className={styles.heading}>{searching ? "Matching names" : `Serving in ${year}`}</h2>
    {!searching && serving.length === 0 && <p className={styles.status}>No one is on record for {year}.</p>}
    <ul className={styles.cards}>{(searching ? found : serving).map(span => <Member key={key(span)} span={span} />)}</ul>
  </div>;
}
