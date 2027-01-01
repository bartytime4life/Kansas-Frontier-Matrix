"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { oneOf, useKept, wholeNumber } from "../../kept-in-address";
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { dateAfterKey } from "../rows-over-time-model.mjs";
import timeline from "../history-timelines/timelines.module.css";
import { HARVEST_YEARS } from "../harvest-history/harvest-model.mjs";
import styles from "./crops.module.css";
import { axis, CROPS, cropRank, cropValue, DOWNLOAD, ERAS, FIRST_YEAR, LAST_YEAR, MEASURES, MOMENTS, ordinal, STANDOUT, startYear, WHEAT_HISTORY, type Crop, type Measure } from "./crops-model";

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }), compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);

function Lines({ crops, measure, year, tell, onYear, onHover }: { crops: Crop[]; measure: Measure; year: number; tell: (year: number) => string; onYear: (year: number) => void; onHover: (year: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 1000, height: 320 });
  // Drawn at its real size, so labels keep their size on a phone.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.max(280, Math.round(entry.contentRect.width)), height: Math.max(150, Math.round(entry.contentRect.height)) }));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  const narrow = width < 640, left = 46, right = narrow ? 72 : 84, top = 24, bottom = narrow ? 24 : 56, base = height - bottom;
  const spec = MEASURES.find(item => item.id === measure)!, scale = axis(crops, measure);
  const x = (at: number) => left + (at - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR) * (width - left - right), y = (value: number) => top + (1 - value / scale.top) * (base - top);
  const shown = CROPS.filter(crop => crops.includes(crop.id));
  const lines = shown.map(crop => ({ ...crop, points: YEARS.flatMap(at => { const value = cropValue(crop.id, measure, at); return value === null ? [] : [`${x(at).toFixed(1)} ${y(value).toFixed(1)}`]; }) }));
  // Names at the line ends, moved apart where lines finish close together.
  const names = shown.map(crop => ({ ...crop, at: y(cropValue(crop.id, measure, LAST_YEAR)!) })).sort((a, b) => a.at - b.at);
  names.forEach((name, i) => { if (i) name.at = Math.max(name.at, names[i - 1].at + 16); });
  const over = Math.max(0, (names.at(-1)?.at ?? 0) - base);
  const yearAt = (clientX: number) => { const bounds = box.current!.getBoundingClientRect(); return Math.max(FIRST_YEAR, Math.min(LAST_YEAR, Math.round(FIRST_YEAR + (clientX - bounds.left - left) / (width - left - right) * (LAST_YEAR - FIRST_YEAR)))); };
  const move = (event: PointerEvent) => { if (event.type === "pointerdown") onYear(yearAt(event.clientX)); else if (event.pointerType === "mouse") onHover(yearAt(event.clientX)); else if (event.buttons) onYear(yearAt(event.clientX)); };
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, year - FIRST_YEAR, YEARS.length); if (next === null) return; event.preventDefault(); onHover(null); onYear(YEARS[next]); };
  const stop = STANDOUT[measure], stopAt = crops.includes(stop.crop) ? y(cropValue(stop.crop, measure, stop.year)!) : null;
  return <div className={styles.opening}>
    <p className={styles.read} aria-hidden="true">{tell(year)}</p>
    <div ref={box} className={styles.plot}>
    <svg className={styles.svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {Array.from({ length: Math.round(scale.top / scale.step) + 1 }, (_, i) => i * scale.step).map(tick => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className={timeline.grid} /><text x={left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axis}>{compact.format(tick)}</text></g>)}
      {YEARS.filter(at => at % (narrow ? 40 : 20) === 0).map(at => <text key={at} x={x(at)} y={base + 18} textAnchor="middle" className={styles.axis}>{at}</text>)}
      {!narrow && ERAS.map((era, i) => { const from = x(era.from), to = i + 1 < ERAS.length ? x(ERAS[i + 1].from) : width - right; return <g key={era.from}>
        <rect x={from} y={base + 28} width={to - from - 2} height={22} rx={3} className={styles.era} /><text x={(from + to) / 2} y={base + 43} textAnchor="middle" className={styles.eraText}>{era.label}</text>
      </g>; })}
      <line x1={x(year)} x2={x(year)} y1={top} y2={base} className={timeline.cursor} />
      {lines.map(line => <path key={line.id} d={`M${line.points.join("L")}`} className={styles.line} stroke={line.color} data-crop={line.id} />)}
      {shown.map(crop => { const value = cropValue(crop.id, measure, year); return value !== null && <circle key={crop.id} cx={x(year)} cy={y(value)} r={5} fill={crop.color} className={styles.dot} />; })}
      {names.map(name => <text key={name.id} x={width - right + 8} y={name.at - over + 4} className={styles.name} style={{ fill: name.color }}>{name.label}</text>)}
      {stopAt !== null && <g><line x1={x(stop.year)} x2={x(stop.year)} y1={top - 4} y2={stopAt} stroke="#e6edf5" strokeDasharray="2 3" /><text x={narrow ? left : x(stop.year)} y={top - 10} textAnchor={narrow ? "start" : "middle"} className={styles.stop}>{stop.words}</text></g>}
    </svg>
    <div className={styles.touch} role="slider" tabIndex={0} aria-label={`${spec.label} in Kansas, by year`} aria-valuemin={FIRST_YEAR} aria-valuemax={LAST_YEAR} aria-valuenow={year} aria-valuetext={tell(year)} onPointerDown={move} onPointerMove={move} onPointerLeave={event => { if (event.pointerType === "mouse") onHover(null); }} onKeyDown={keys} />
    </div>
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

/** A figure as it stands in the line above the picture: millions for acres and bushels, plain for a yield. */
const brief = (value: number, measure: Measure) => measure === "yield" ? whole.format(value) : value < 1e6 ? (value / 1e6).toFixed(2) : whole.format(Math.round(value / 1e5) / 10);
const best = (crop: Crop, measure: Measure) => YEARS.reduce((top, at) => (cropValue(crop, measure, at) ?? 0) > (cropValue(crop, measure, top) ?? 0) ? at : top, LAST_YEAR);
function Say({ measure }: { measure: Measure }) {
  const of = (crop: Crop, at: number, by = measure) => brief(cropValue(crop, by, at)!, by);
  if (measure === "harvested") return <LabSay>After <strong>1917</strong>, Kansas never again harvested more corn than wheat, by acres. In {LAST_YEAR} it was <strong>{of("wheat", LAST_YEAR)} million acres</strong> of wheat and {of("corn", LAST_YEAR)} of corn.</LabSay>;
  if (measure === "production") return <LabSay>The biggest wheat crop was <strong>{of("wheat", best("wheat", measure))} million bushels</strong>, in {best("wheat", measure)}. The biggest corn crop was <strong>{of("corn", best("corn", measure))} million</strong>, in {best("corn", measure)}.</LabSay>;
  if (measure === "yield") return <LabSay>An acre of corn made <strong>{of("corn", 1913)} bushels</strong> in 1913 and <strong>{of("corn", LAST_YEAR)}</strong> in {LAST_YEAR}. An acre of wheat went from {of("wheat", 1913)} to {of("wheat", LAST_YEAR)}.</LabSay>;
  return <LabSay>In 1917, farmers planted <strong>{of("wheat", 1917)} million acres</strong> of wheat and harvested only <strong>{of("wheat", 1917, "harvested")} million</strong>.</LabSay>;
}

export function CropsChart({ sources }: { sources: ReactNode }) {
  const [measure, setMeasure] = useKept<Measure>("measure", "harvested", oneOf(MEASURES.map(item => item.id))), [asked, setYear] = useKept<number | null>("year", null, wholeNumber(FIRST_YEAR, LAST_YEAR)), [over, setOver] = useState<number | null>(null);
  const [kept, setKept] = useKept("crops", EVERY_CROP, text => cropList(text).join(".") || undefined), crops = cropList(kept);
  const setCrops = (next: Crop[] | ((now: Crop[]) => Crop[])) => setKept(now => (typeof next === "function" ? next(cropList(now)) : next).join("."));
  const stage = useRef<HTMLDivElement>(null);
  // With no year in the address, the picture, the figures and the slider all start on the same standout year.
  const spec = MEASURES.find(item => item.id === measure)!, year = asked ?? STANDOUT[measure].year, shown = over ?? year;
  const toggle = (id: Crop) => setCrops(now => now.includes(id) ? now.length > 1 ? now.filter(item => item !== id) : now : [...now, id]);
  const tell = (at: number) => `${at}: ${CROPS.filter(crop => crops.includes(crop.id)).flatMap(crop => { const value = cropValue(crop.id, measure, at); return value === null ? [] : [`${crop.id === "soybeans" ? "soy" : crop.id} ${brief(value, measure)}`]; }).join(" · ") || "no record"}`;
  return <div className={styles.lab} ref={stage}>
    <LabOpening question="When did Kansas turn from corn to wheat?">
      <LabPicture note={`In ${measure === "yield" ? "bushels an acre" : `millions of ${spec.unit}`}. Touch a year to read it.`}>
        <Lines crops={crops} measure={measure} year={shown} tell={tell} onYear={setYear} onHover={setOver} />
      </LabPicture>
      <Say measure={measure} />
      <LabControls><label>What to show<select value={measure} onChange={event => setMeasure(event.target.value as Measure)}>{MEASURES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label></LabControls>
      <LabMore><div className={styles.toggles} role="group" aria-label="Crops shown">{CROPS.map(crop => <button key={crop.id} type="button" aria-pressed={crops.includes(crop.id)} onClick={() => toggle(crop.id)}><i style={{ background: crops.includes(crop.id) ? crop.color : "transparent", borderColor: crop.color }} aria-hidden="true" />{crop.label}</button>)}</div></LabMore>
    </LabOpening>

    <LabPart title="Years worth a stop" hint={`${MOMENTS.length} of them`}><ul id="crop-moments" className={timeline.cards}>{MOMENTS.map(moment => <li key={moment.year} className={timeline.card}>
      <h3>{moment.year}: {moment.title}</h3><p>{moment.text}</p>
      {moment.wheatHistory && <p><a href={WHEAT_HISTORY}>Kansas Wheat History (PDF)</a></p>}
      {moment.story && <p><a href="/kansas-through-time">Read the grasshopper story in Kansas through time</a></p>}
      <button type="button" className={timeline.show} aria-label={`Show ${moment.year} on the chart`} onClick={() => { setMeasure(moment.measure); setYear(moment.year); setCrops(CROPS.map(crop => crop.id)); stage.current?.scrollIntoView({ block: "start" }); }}>Show on the chart</button>
    </li>)}</ul></LabPart>
    <LabPart title="One year up close" hint="And where it ranks"><section id="crop-year" className={styles.part}>
      <div className={styles.year}><span className={timeline.readout}>{shown}</span><input className={timeline.slider} type="range" min={FIRST_YEAR} max={LAST_YEAR} value={year} aria-label="Year" onChange={event => { setOver(null); setYear(Number(event.target.value)); }} /></div>
      <ul className={styles.readings} aria-label={`${spec.label} in ${shown}`}>{CROPS.filter(crop => crops.includes(crop.id)).map(crop => <Reading key={crop.id} crop={crop} measure={measure} year={shown} />)}</ul>
    </section></LabPart>
    <LabPart title="Every year" hint={spec.label}><section id="crop-table" className={styles.part}>
      <p className={timeline.note}>{spec.label}, in {spec.unit}.</p>
      <div className={styles.tall} tabIndex={0} role="region" aria-label="Every year"><table className={timeline.table}>
        <thead><tr><th scope="col">Year</th>{CROPS.map(crop => <th key={crop.id} scope="col" className={timeline.number}>{crop.label}</th>)}</tr></thead>
        <tbody>{YEARS.toReversed().map(at => <tr key={at}><th scope="row">{at}</th>{CROPS.map(crop => { const value = cropValue(crop.id, measure, at); return <td key={crop.id} className={timeline.number}>{value === null ? "–" : whole.format(value)}</td>; })}</tr>)}</tbody>
      </table></div>
    </section></LabPart>
    <LabPart title="Sources and method"><section id="crop-sources" className={styles.words}>{sources}</section></LabPart>
    <LabEnd>
      <a href={DOWNLOAD} download>Download every figure (CSV)</a>
      <a href="/labs/harvest-history">Compare two harvests, {HARVEST_YEARS[0]}–{HARVEST_YEARS.at(-1)}</a>
    </LabEnd>
  </div>;
}
