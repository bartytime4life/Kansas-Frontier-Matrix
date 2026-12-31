"use client";

// A year on one screen: a row for each month and a tile for each day. Touch a tile, or use the arrow keys, to read it.
import { useMemo, useState } from "react";
import { CATEGORY_COLORS } from "./air-words.mjs";
import styles from "./daily-air-quality.module.css";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export default function AirYear({ days, month, marked, onPick, name }) {
  // A newly chosen day replaces the one being read. The picture itself stays, so the arrow keys keep working.
  const [spot, setSpot] = useState(null), [was, setWas] = useState(marked);
  if (marked !== was) { setWas(marked); setSpot(null); }
  const at = Math.max(0, days.findIndex((day) => day.date === (spot ?? marked))), here = days[at];
  const tiles = useMemo(() => days.map((day) => <i key={day.date} data-none={day.missing || undefined} data-high={day.meets || undefined} data-off={(month > 0 && Number(day.date.slice(5, 7)) !== month) || undefined} style={{ gridColumn: Number(day.date.slice(8)) + 1, gridRow: Number(day.date.slice(5, 7)), background: day.missing ? undefined : CATEGORY_COLORS[day.category] }} />), [days, month]);
  const read = (day) => `${MONTHS[Number(day.date.slice(5, 7)) - 1]} ${Number(day.date.slice(8))}: ${day.missing ? "no reading" : `${day.aqi}, ${day.category}`}`;
  const under = (event) => { const box = event.currentTarget.getBoundingClientRect(), of = (from, size, many) => Math.max(1, Math.min(many, Math.ceil((from / size) * many))); const row = of(event.clientY - box.top, box.height, 12), column = of(event.clientX - box.left, box.width, 31); return days.findLast((day) => Number(day.date.slice(5, 7)) === row && Number(day.date.slice(8)) <= column); };
  const keys = (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onPick(here.date); return; }
    const row = Number(here.date.slice(5, 7)), same = (to) => days.findLastIndex((day) => Number(day.date.slice(5, 7)) === to && day.date.slice(8) <= here.date.slice(8));
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: row < 12 ? same(row + 1) : at, ArrowUp: row > 1 ? same(row - 1) : at, Home: 0, End: days.length - 1 }[event.key];
    if (to === undefined) return; event.preventDefault(); setSpot(days[Math.max(0, Math.min(days.length - 1, to))].date);
  };
  return <div className={styles.year}>
    <p className={styles.yearRead} aria-hidden="true">{read(here)}</p>
    <div className={styles.yearGrid} aria-hidden="true">{MONTHS.map((label, index) => <span key={label} style={{ gridRow: index + 1 }}>{label.slice(0, 3)}</span>)}{tiles}<b style={{ gridColumn: Number(here.date.slice(8)) + 1, gridRow: Number(here.date.slice(5, 7)) }} /></div>
    <div className={styles.yearTouch} role="slider" tabIndex={0} aria-label={name} aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={at + 1} aria-valuetext={read(here)} onPointerMove={(event) => { if (event.pointerType !== "mouse" && !event.buttons) return; const day = under(event); if (day) setSpot(day.date); }} onPointerLeave={(event) => { if (event.pointerType === "mouse") setSpot(null); }} onClick={(event) => { const day = under(event); if (day) { setSpot(day.date); onPick(day.date); } }} onKeyDown={keys} />
  </div>;
}
