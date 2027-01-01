"use client";

// Every dated entry of the list, in the ten years where its own date begins: people above the line, events and other topics below.
// One scale for both sides. Touch a bar, or use the arrow keys, to choose those years.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { THING } from "../../chart-colors.mjs";
import { dateAfterKey } from "../../labs/rows-over-time-model.mjs";
import { historyYearsLabel, type HistoryYearGroup } from "../../history-research-model";
import styles from "./years-line.module.css";

const EVENTS = THING.wheat, number = (value: number) => value.toLocaleString("en-US");
const counted = (value: number, one: string, many: string) => `${number(value)} ${value === 1 ? one : many}`;
export const tellYears = (group: HistoryYearGroup) => `${counted(group.people, "person", "people")}, ${counted(group.events, "event", "events")}, ${counted(group.topics, "topic", "topics")}`;

/** `years` is 'all', or the id of one group. */
export function YearsLine({ groups, entries, dated, years, onChange }: { groups: readonly HistoryYearGroup[]; entries: number; dated: number; years: string; onChange: (years: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [{ width, height }, setSize] = useState({ width: 358, height: 234 });
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize({ width: Math.max(280, Math.round(entry.contentRect.width)), height: Math.max(150, Math.round(entry.contentRect.height)) }));
    watch.observe(box.current!); return () => watch.disconnect();
  }, []);
  const at = groups.findIndex(group => group.id === years), here = groups[at];
  const top = 20, foot = 24, most = Math.max(...groups.map(group => group.people)), least = Math.max(...groups.map(group => group.events + group.topics));
  const unit = (height - top - foot - 8) / (most + least), line = top + most * unit, step = width / groups.length, gap = step < 20 ? 2 : 4;
  const read = here ? `${historyYearsLabel(here.id)}: ${tellYears(here)}` : `All years: ${number(dated)} of ${number(entries)} entries give a year`;
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    if (event.type === "pointermove" && !event.buttons) return;
    const frame = event.currentTarget.getBoundingClientRect();
    onChange(groups[Math.max(0, Math.min(groups.length - 1, Math.floor((event.clientX - frame.left) / step)))].id);
  };
  // The first place on the line is all the years together.
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = event.key === "Escape" ? 0 : dateAfterKey(event.key, at + 1, groups.length + 1); if (next === null) return;
    event.preventDefault(); onChange(next ? groups[next - 1].id : "all");
  };
  const every = width < 640 ? 50 : 20;
  return <div className={styles.line}>
    <p className={styles.read} aria-hidden="true">{read}</p>
    <div ref={box} className={styles.board}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {groups.map((group, index) => {
          const x = index * step + gap / 2, wide = step - gap, chosen = index === at;
          return <g key={group.id} opacity={here && !chosen ? .42 : 1}>
            {chosen && <rect x={index * step} y={0} width={step} height={height - foot + 4} rx={3} fill="#2a3b4c" />}
            <rect x={x} y={line - group.people * unit} width={wide} height={group.people * unit} fill={THING.people} />
            <rect x={x} y={line + 2} width={wide} height={group.events * unit} fill={EVENTS} />
            <rect x={x} y={line + 3 + group.events * unit} width={wide} height={group.topics * unit} fill={THING.plain} />
          </g>;
        })}
        <line x1={0} x2={width} y1={line + 1} y2={line + 1} stroke="#66798d" />
        {groups.map((group, index) => Number(group.id) % every === 0 && <text key={group.id} x={Math.min(width - 17, Math.max(17, index * step + step / 2))} y={height - 5} textAnchor="middle" className={styles.axis}>{group.id}</text>)}
      </svg>
      <div className={styles.touch} role="slider" tabIndex={0} aria-label="Entries by the years they begin in" aria-valuemin={0} aria-valuemax={groups.length} aria-valuenow={at + 1} aria-valuetext={read} onPointerDown={pick} onPointerMove={pick} onKeyDown={keys} />
    </div>
  </div>;
}
export const YearsKey = () => <span className={styles.key}><span><i style={{ background: THING.people }} />People, above the line</span><span><i style={{ background: EVENTS }} />Events</span><span><i style={{ background: THING.plain }} />Other topics, below</span></span>;
