"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { anyText, oneOf, useKept, wholeNumber } from "../../kept-in-address";
import look from "../county-map.module.css";
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { dateAfterKey } from "../rows-over-time-model.mjs";
import { StepPlayer } from "../history-timelines/player";
import styles from "../history-timelines/timelines.module.css";
import local from "./congress.module.css";
import { biographyUrl, FIRST_YEAR, LAST_YEAR, matches, PARTY_COLORS, seatLabel, seatLanes, servedIn, SHORT_SEATS, STANDOUT_YEAR, type Congress, type Span } from "./congress-model";

const FROM = Date.UTC(FIRST_YEAR - 1, 11, 1), TO = Date.UTC(2030, 0), WORDS: Record<string, [string, string]> = { Republican: ["Republican", "Republicans"], Democrat: ["Democrat", "Democrats"], Populist: ["Populist", "Populists"], "Ind. Republican": ["Independent Republican", "Independent Republicans"] };
const key = (span: Span) => `${span.id}-${span.seat}-${span.start}`;
const years = (span: Span) => { const a = span.start.slice(0, 4), b = span.end.slice(0, 4); return a === b ? a : `${a}–${b}`; };
/** Everyone who served in a year, by party, the largest first. */
const byParty = (people: Span[]) => Object.keys(PARTY_COLORS).map(party => ({ party, many: new Set(people.filter(span => span.party === party).map(span => span.id)).size })).filter(row => row.many).sort((a, b) => b.many - a.many);

function Member({ span }: { span: Span }) {
  return <li className={styles.card}><h3>{span.name}</h3><p>{seatLabel(span.seat)} · {span.party} · {years(span)} · {span.terms === 1 ? "one term" : `${span.terms} terms`} on record</p>
    <a href={biographyUrl(span.id)} target="_blank" rel="noreferrer">Congress biography of {span.name}</a></li>;
}

/** One row for each seat, one bar for each member. Populist bars are striped, so color is not the only sign. */
function Seats({ data, year, picked, lit, tell, onYear, onPick }: { data: Congress; year: number; picked: string | null; lit: (span: Span) => boolean; tell: string; onYear: (year: number) => void; onPick: (span: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null), [{ width, height }, setSize] = useState({ width: 358, height: 230 }), rows = useMemo(() => seatLanes(data.spans), [data]);
  useEffect(() => { const watch = new ResizeObserver(([entry]) => setSize({ width: Math.max(260, Math.round(entry.contentRect.width)), height: Math.max(180, Math.round(entry.contentRect.height)) })); watch.observe(box.current!); return () => watch.disconnect(); }, []);
  const wide = width > 640, left = wide ? 150 : 76, bottom = 20, tall = (height - bottom) / rows.length, x = (at: number) => left + (Math.max(FROM, at) - FROM) / (TO - FROM) * (width - left), day = (date: string) => x(Date.parse(date));
  const bar = (span: Span, row: number, lane: number, lanes: number) => { const deep = (tall - 3) / lanes; return { x: day(span.start), y: row * tall + lane * deep, width: Math.max(1.5, day(span.end) - day(span.start) - 1), height: Math.max(1.5, deep - (lanes > 1 ? .6 : 0)) }; };
  const touch = (event: PointerEvent) => {
    if (event.type === "pointermove" && !event.buttons) return;
    const bounds = event.currentTarget.getBoundingClientRect(), across = event.clientX - bounds.left, down = event.clientY - bounds.top;
    onYear(Math.max(FIRST_YEAR, Math.min(LAST_YEAR, new Date(FROM + (across - left) / (width - left) * (TO - FROM)).getUTCFullYear())));
    const row = Math.floor(down / tall), lanes = rows[row]?.lanes ?? [], hit = lanes.flatMap((lane, i) => lane.map(span => ({ span, ...bar(span, row, i, lanes.length) }))).find(item => across >= item.x - 1 && across <= item.x + item.width + 1 && down >= item.y && down <= item.y + item.height + 1);
    onPick(hit ? key(hit.span) : null);
  };
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, year - FIRST_YEAR, LAST_YEAR - FIRST_YEAR + 1); if (next === null) return; event.preventDefault(); onYear(FIRST_YEAR + next); };
  const mark = x(Date.UTC(year, 6));
  return <div className={local.opening}>
    <p className={local.read} aria-hidden="true">{tell}</p>
    <div ref={box} className={local.board} role="slider" tabIndex={0} aria-label="Year. Who held each Kansas seat in Congress." aria-valuemin={FIRST_YEAR} aria-valuemax={LAST_YEAR} aria-valuenow={year} aria-valuetext={tell} onPointerDown={touch} onPointerMove={touch} onKeyDown={keys}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <defs><pattern id="populist" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill={PARTY_COLORS.Populist} /><rect width="1.6" height="5" fill="#d8fff5" /></pattern></defs>
        {(wide ? [1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000, 2020] : [1860, 1900, 1940, 1980, 2020]).map(item => <g key={item}><line x1={x(Date.UTC(item, 0))} x2={x(Date.UTC(item, 0))} y1={0} y2={height - bottom} className={styles.grid} /><text x={x(Date.UTC(item, 0))} y={height - 5} textAnchor="middle" className={local.axis}>{item}</text></g>)}
        {rows.map((row, i) => <g key={row.seat}>
          <text x={0} y={i * tall + tall / 2 + 3} className={local.seat}>{wide ? row.label : SHORT_SEATS[row.seat] ?? row.label.replace("House, district", "House")}</text>
          {row.lanes.map((lane, j) => lane.map(span => <rect key={key(span)} {...bar(span, i, j, row.lanes.length)} rx={1.5} fill={span.party === "Populist" ? "url(#populist)" : PARTY_COLORS[span.party]} opacity={lit(span) ? 1 : .18} stroke={picked === key(span) ? "#fff" : "none"} strokeWidth={2} />))}
        </g>)}
        <line x1={mark} x2={mark} y1={0} y2={height - bottom} className={styles.cursor} />
      </svg>
    </div>
  </div>;
}

export function CongressTimeline({ data, table, sources }: { data: Congress; table: ReactNode; sources: ReactNode }) {
  const [year, setYear] = useKept("year", STANDOUT_YEAR, wholeNumber(FIRST_YEAR, LAST_YEAR)), [query, setQuery] = useKept("name", "", anyText(60)), [picked, setPicked] = useKept<string | null>("entry", null, oneOf(data.spans.map(key)));
  const serving = servedIn(data.spans, year), searching = query.trim() !== "", found = searching ? data.spans.filter(span => matches(span, query)) : [], chosen = data.spans.find(span => key(span) === picked);
  const parties = byParty(serving), total = new Set(serving.map(span => span.id)).size, twice = parties.reduce((sum, row) => sum + row.many, 0) - total, count = (row: { party: string; many: number }) => `${row.many} ${WORDS[row.party][row.many === 1 ? 0 : 1]}`;
  const list = parties.map(count).join(", "), tell = parties.length ? `${year}: ${list}` : `${year}: no one on record`, people = searching ? found : serving, names = [...new Set(found.map(span => span.name))];
  const change = (next: number) => { setYear(next); if (chosen && !servedIn([chosen], next).length) setPicked(null); };
  return <div className={look.lab}>
    <LabOpening question="Who has spoken for Kansas in Congress?">
      <LabPicture note={<span className={local.key}>{Object.entries(PARTY_COLORS).map(([party, color]) => <span key={party}><i data-striped={party === "Populist" || undefined} style={{ background: color }} aria-hidden="true" />{WORDS[party][0]}</span>)}</span>}>
        <Seats data={data} year={year} picked={picked} lit={span => !searching || matches(span, query)} tell={chosen ? `${chosen.name}, ${years(chosen)}` : tell} onYear={change} onPick={setPicked} />
      </LabPicture>
      <LabSay>{searching ? names.length ? <><strong>{names.length === 1 ? names[0] : `${names.length} people`}</strong> {names.length === 1 ? `held ${found.length === 1 ? "one seat" : `${found.length} seats or runs of terms`}, ${found.map(years).join(" and ")}.` : "match that name."}</> : <>No one in these records matches “{query.trim()}”.</>
        : chosen ? <><strong>{chosen.name}</strong>, {chosen.party}, held {seatLabel(chosen.seat)} in {years(chosen)}.</>
        : year === STANDOUT_YEAR ? <>In <strong>{year}</strong>, {parties[0].many} of the {total} people serving were Populists, a farmers’ party.</>
        : parties.length ? <>In <strong>{year}</strong>, {total} {total === 1 ? "person" : "people"} served: {list}.{twice > 0 && ` ${twice === 1 ? "One is" : `${twice} are`} counted under two parties, because the records list both.`}</> : <>No one is on record for <strong>{year}</strong>.</>}</LabSay>
      <LabControls>
        <label>Year<select value={year} onChange={event => { setPicked(null); setYear(Number(event.target.value)); }}>{Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => LAST_YEAR - i).map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Find a name<input type="search" value={query} maxLength={60} placeholder="Dole" onChange={event => setQuery(event.target.value)} /></label>
      </LabControls>
      <LabMore><StepPlayer step={year - FIRST_YEAR} count={LAST_YEAR - FIRST_YEAR + 1} label="Play through the years" valueText={String(year)} playLabel="Play the years" interval={350} onStep={step => change(FIRST_YEAR + step)} /></LabMore>
    </LabOpening>

    <LabPart title={searching ? "Matching names" : `Who served in ${year}`} hint={`${people.length} ${people.length === 1 ? "entry" : "entries"}`}><section id="congress-people" className={look.part}>
      {chosen && !people.includes(chosen) && <ul className={styles.cards}><Member span={chosen} /></ul>}
      {people.length ? <ul className={styles.cards}>{people.map(span => <Member key={key(span)} span={span} />)}</ul> : <p className={styles.status}>No one is on record.</p>}
    </section></LabPart>
    <LabPart title="Sources and method"><section id="congress-sources" className={look.words}>{sources}</section></LabPart>
    <LabEnd>{table}</LabEnd>
  </div>;
}
