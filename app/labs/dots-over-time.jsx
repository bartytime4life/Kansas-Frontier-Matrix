'use client';

// One dot for each sample, at its real date and on an ordinary scale from zero. A sample with too little to measure is an open
// ring at the smallest amount the test could show, never a zero. Touch a dot, or use the arrow keys, to read it.
import { useEffect, useRef, useState } from 'react';
import { dateAfterKey } from './rows-over-time-model.mjs';
import { nearestDot, yearStarts } from './dots-over-time-model.mjs';
import styles from './dots-over-time.module.css';

/** dots: { date, value, ring, color, dim }. middles: { from, to, at, label, labelAt, color, dim }. The dim ones are drawn but not read. */
export default function DotsOverTime({ dots, from, to, max, ticks, middles = [], name, tell, start }) {
  const box = useRef(null), [{ width, height }, setSize] = useState({ width: 358, height: 230 }), [spot, setSpot] = useState(null);
  useEffect(() => { const watch = new ResizeObserver(([entry]) => setSize({ width: Math.max(280, Math.round(entry.contentRect.width)), height: Math.max(150, Math.round(entry.contentRect.height)) })); watch.observe(box.current); return () => watch.disconnect(); }, []);
  const live = dots.filter(dot => !dot.dim), found = live.findIndex(dot => dot.date === (spot ?? start)), at = Math.max(0, found), here = live[at];
  const left = 34, right = 12, top = 12, base = height - 24, first = Date.parse(from), long = Date.parse(to) - first;
  const x = date => left + (Date.parse(date) - first) / long * (width - left - right), y = value => base - value / max * (base - top), size = width < 640 ? 5 : 7;
  const under = event => { const frame = event.currentTarget.getBoundingClientRect(); return live[nearestDot(live.map(dot => [x(dot.date), y(dot.value)]), event.clientX - frame.left, event.clientY - frame.top)].date; };
  const move = event => { if (event.type === 'pointermove' && !event.buttons && event.pointerType !== 'mouse') return; setSpot(under(event)); };
  const keys = event => { const next = dateAfterKey(event.key, at, live.length); if (next === null) return; event.preventDefault(); setSpot(live[next].date); };
  const mark = (dot, chosen) => <circle key={dot.date} cx={x(dot.date)} cy={y(dot.value)} r={chosen ? size + 3 : size} fill={dot.ring ? '#131e2a' : chosen ? '#ffe2a0' : dot.color} stroke={dot.ring ? chosen ? '#ffe2a0' : dot.color : '#0f1722'} strokeWidth={dot.ring ? 2.5 : 1.5} opacity={dot.dim ? 0.28 : 1} />;
  return <div className={styles.dots}>
    <p className={styles.read} aria-hidden="true">{tell(here)}</p>
    <div ref={box} className={styles.board}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <rect x={left} y={top} width={width - left - right} height={base - top} fill="#131e2a" />
        {ticks.map(tick => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke={tick ? '#2c3b4a' : '#66798d'} /><text x={left - 7} y={y(tick) + 4.5} textAnchor="end" className={styles.axis}>{tick}</text></g>)}
        {yearStarts(from, to).map((year, i, all) => <text key={year.text} x={(x(year.from) + x(all[i + 1]?.from ?? to)) / 2} y={height - 5} textAnchor="middle" className={styles.axis}>{year.text}</text>)}
        {middles.map(item => <g key={item.label} opacity={item.dim ? 0.28 : 1}><line x1={x(item.from)} x2={x(item.to)} y1={y(item.at)} y2={y(item.at)} stroke={item.color} strokeWidth="2" strokeDasharray="7 5" /></g>)}
        {dots.map(dot => mark(dot, false))}
        {middles.map(item => <text key={item.label} x={(x(item.from) + x(item.to)) / 2} y={y(item.labelAt)} textAnchor="middle" className={styles.named} fill={item.color} opacity={item.dim ? 0.4 : 1}>{item.label}</text>)}
        <line x1={x(here.date)} x2={x(here.date)} y1={y(here.value)} y2={base} stroke="#ffe2a0" opacity=".6" />{mark(here, true)}
      </svg>
      <div className={styles.touch} role="slider" tabIndex={0} aria-label={name} aria-valuemin={1} aria-valuemax={live.length} aria-valuenow={at + 1} aria-valuetext={tell(here)} onPointerDown={move} onPointerMove={move} onKeyDown={keys} />
    </div>
  </div>;
}
