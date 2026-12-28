"use client";
import { useEffect, useRef, useState } from "react";
import { oneOf, useKept, wholeNumber } from "../../kept-in-address";
import timeline from "../history-timelines/timelines.module.css";
import styles from "./crops.module.css";
import { axis, CROPS, cropRank, cropValue, DOWNLOAD, ERAS, FIRST_YEAR, LAST_YEAR, MEASURES, MOMENTS, ordinal, startYear, WHEAT_HISTORY, type Crop, type Measure } from "./crops-model";

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }), compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);

function Lines({ crops, measure, year, onYear, onHover }: { crops: Crop[]; measure: Measure; year: number; onYear: (year: number) => void; onHover: (year: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  // Drawn at its real width, so labels keep their size on a phone.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  const narrow = width < 640, height = narrow ? 340 : 460, left = 46, right = narrow ? 70 : 84, top = 14, bottom = 56, base = height - bottom;
  const spec = MEASURES.find(item => item.id === measure)!, scale = axis(crops, measure);
  const x = (at: number) => left + (at - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR) * (width - left - right), y = (value: number) => top + (1 - value / scale.top) * (base - top);
  const shown = CROPS.filter(crop => crops.includes(crop.id));
  const lines = shown.map(crop => ({ ...crop, points: YEARS.flatMap(at => { const value = cropValue(crop.id, measure, at); return value === null ? [] : [`${x(at).toFixed(1)} ${y(value).toFixed(1)}`]; }) }));
  // Names at the line ends, moved apart where lines finish close together.
  const names = shown.map(crop => ({ ...crop, at: y(cropValue(crop.id, measure, LAST_YEAR)!) })).sort((a, b) => a.at - b.at);
  names.forEach((name, i) => { if (i) name.at = Math.max(name.at, names[i - 1].at + 16); });
  const over = Math.max(0, (names.at(-1)?.at ?? 0) - base);
  const yearAt = (clientX: number) => { const bounds = box.current!.getBoundingClientRect(); return Math.max(FIRST_YEAR, Math.min(LAST_YEAR, Math.round(FIRST_YEAR + (clientX - bounds.left - left) / (width - left - right) * (LAST_YEAR - FIRST_YEAR)))); };
  return <div ref={box} className={styles.plot}>
    <svg className={styles.svg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${spec.label} in Kansas, ${FIRST_YEAR} to ${LAST_YEAR}, in ${spec.unit}: ${shown.map(crop => crop.label.toLowerCase()).join(", ")}. The table below lists every year.`}>
      {Array.from({ length: Math.round(scale.top / scale.step) + 1 }, (_, i) => i * scale.step).map(tick => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className={timeline.grid} /><text x={left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axis}>{compact.format(tick)}</text></g>)}
      {YEARS.filter(at => at % (narrow ? 40 : 20) === 0).map(at => <text key={at} x={x(at)} y={base + 18} textAnchor="middle" className={styles.axis}>{at}</text>)}
      {ERAS.map((era, i) => { const from = x(era.from), to = i + 1 < ERAS.length ? x(ERAS[i + 1].from) : width - right; return <g key={era.from}>
        <rect x={from} y={base + 28} width={to - from - 2} height={22} rx={3} className={styles.era} /><text x={(from + to) / 2} y={base + 43} textAnchor="middle" className={styles.eraText}>{narrow ? era.short : era.label}</text>
      </g>; })}
      <line x1={x(year)} x2={x(year)} y1={top} y2={base} className={timeline.cursor} />
      {lines.map(line => <path key={line.id} d={`M${line.points.join("L")}`} className={styles.line} stroke={line.color} data-crop={line.id} />)}
      {shown.map(crop => { const value = cropValue(crop.id, measure, year); return value !== null && <circle key={crop.id} cx={x(year)} cy={y(value)} r={5} fill={crop.color} className={styles.dot} />; })}
      {names.map(name => <text key={name.id} x={width - right + 8} y={name.at - over + 4} className={styles.name}>{name.label}</text>)}
      <rect x={left} y={0} width={width - left - right} height={base} className={styles.hit} onPointerLeave={() => onHover(null)}
        onPointerMove={event => { if (event.pointerType === "mouse") onHover(yearAt(event.clientX)); }} onClick={event => onYear(yearAt(event.clientX))} />
    </svg>
  </div>;
}

function Reading({ crop, measure, year }: { crop: (typeof CROPS)[number]; measure: Measure; year: number }) {
  const spec = MEASURES.find(item => item.id === measure)!, value = cropValue(crop.id, measure, year), rank = cropRank(crop.id, measure, year);
  return <li className={timeline.card} style={{ borderTop: `3px solid ${crop.color}` }}>
    <h2 className={styles.crop}>{crop.label}</h2>
    {value === null ? <p>No figure. These records start in {startYear(crop.id, measure)}.</p>
      : <><p className={styles.value}><strong>{whole.format(value)}</strong> {spec.unit}</p><p>{rank!.place === 1 ? `The ${spec.high}` : `${ordinal(rank!.place)} ${spec.high}`} of {rank!.of} years</p></>}
  </li>;
}

const EVERY_CROP = CROPS.map(crop => crop.id).join(".");
const cropList = (text: string): Crop[] => CROPS.map(crop => crop.id).filter(id => text.split(".").includes(id));

export function CropsChart() {
  const [measure, setMeasure] = useKept<Measure>("measure", "harvested", oneOf(MEASURES.map(item => item.id))), [year, setYear] = useKept<number>("year", LAST_YEAR, wholeNumber(FIRST_YEAR, LAST_YEAR)), [over, setOver] = useState<number | null>(null);
  const [kept, setKept] = useKept("crops", EVERY_CROP, text => cropList(text).join(".") || undefined), crops = cropList(kept);
  const setCrops = (next: Crop[] | ((now: Crop[]) => Crop[])) => setKept(now => (typeof next === "function" ? next(cropList(now)) : next).join("."));
  const stage = useRef<HTMLDivElement>(null);
  const spec = MEASURES.find(item => item.id === measure)!, shown = over ?? year;
  const toggle = (id: Crop) => setCrops(now => now.includes(id) ? now.length > 1 ? now.filter(item => item !== id) : now : [...now, id]);
  return <div className={timeline.stage} ref={stage}>
    <div className={styles.measures} role="group" aria-label="What to show">{MEASURES.map(item => <button key={item.id} type="button" aria-pressed={measure === item.id} onClick={() => setMeasure(item.id)}>{item.label}</button>)}</div>
    <div className={styles.toggles} role="group" aria-label="Crops shown">{CROPS.map(crop => <button key={crop.id} type="button" aria-pressed={crops.includes(crop.id)} onClick={() => toggle(crop.id)}><i style={{ background: crops.includes(crop.id) ? crop.color : "transparent", borderColor: crop.color }} aria-hidden="true" />{crop.label}</button>)}</div>
    <Lines crops={crops} measure={measure} year={shown} onYear={setYear} onHover={setOver} />
    <p className={timeline.note}>{spec.label}, in {spec.unit}. The gray band shows how the numbers were gathered; see “Can 1880 be compared with today?” below.</p>
    <div className={styles.year}><span className={timeline.readout}>{shown}</span><input className={timeline.slider} type="range" min={FIRST_YEAR} max={LAST_YEAR} value={year} aria-label="Year" onChange={event => { setOver(null); setYear(Number(event.target.value)); }} /></div>
    <ul className={styles.readings} aria-label={`${spec.label} in ${shown}`}>{CROPS.filter(crop => crops.includes(crop.id)).map(crop => <Reading key={crop.id} crop={crop} measure={measure} year={shown} />)}</ul>
    <h2 className={timeline.heading}>Years worth a stop</h2>
    <ul className={timeline.cards}>{MOMENTS.map(moment => <li key={moment.year} className={timeline.card}>
      <h3>{moment.year}: {moment.title}</h3><p>{moment.text}</p>
      {moment.wheatHistory && <p><a href={WHEAT_HISTORY}>Kansas Wheat History (PDF)</a></p>}
      {moment.story && <p><a href="/kansas-through-time">Read the grasshopper story in Kansas through time</a></p>}
      <button type="button" className={timeline.show} aria-label={`Show ${moment.year} on the chart`} onClick={() => { setMeasure(moment.measure); setYear(moment.year); setCrops(CROPS.map(crop => crop.id)); stage.current?.scrollIntoView({ block: "start" }); }}>Show on the chart</button>
    </li>)}</ul>
    <details><summary className={timeline.status}>Every year in a table: {spec.label.toLowerCase()}, in {spec.unit}</summary><div className={styles.tall} tabIndex={0} role="region" aria-label="Every year"><table className={timeline.table}>
      <thead><tr><th scope="col">Year</th>{CROPS.map(crop => <th key={crop.id} scope="col" className={timeline.number}>{crop.label}</th>)}</tr></thead>
      <tbody>{YEARS.toReversed().map(at => <tr key={at}><th scope="row">{at}</th>{CROPS.map(crop => { const value = cropValue(crop.id, measure, at); return <td key={crop.id} className={timeline.number}>{value === null ? "–" : whole.format(value)}</td>; })}</tr>)}</tbody>
    </table></div></details>
    <p className={timeline.note}><a href={DOWNLOAD} download>Download every figure (CSV)</a></p>
  </div>;
}
