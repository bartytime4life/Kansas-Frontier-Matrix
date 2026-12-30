"use client";
import { useState } from "react";
import { oneOf, useKept, wholeNumber } from "../../kept-in-address";
import { hoverAt, type Hover } from "../history-timelines/pointer";
import { StepPlayer } from "../history-timelines/player";
import { useNarrow } from "../history-timelines/narrow";
import styles from "../history-timelines/timelines.module.css";
import { amount, editionFor, PRODUCTS, ranking, shadeClass, type OilGas, type Product } from "./oil-gas-model";

type County = { fips: string; name: string; path: string; href: string };
const RAMP = ["#123f78", "#1b5fb4", "#257de0", "#519ced", "#84b9f3", "#c4dffb"], NONE = "#1c2733";
const whole = new Intl.NumberFormat("en-US"), compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** One yearly series with a year cursor; a year without a figure breaks the line. Click or drag to move the year. */
function YearLine({ values, from, unit, label, year, range, onYear }: { values: (number | null)[]; from: number; unit: string; label: string; year: number; range: [number, number]; onYear: (year: number) => void }) {
  const narrow = useNarrow(), width = narrow ? 400 : 1000, height = 210, left = narrow ? 46 : 62, right = 14, top = 14, bottom = 30, end = from + values.length - 1;
  const [over, setOver] = useState<number | null>(null);
  const peak = Math.max(1, ...values.map(value => value ?? 0)), power = 10 ** Math.floor(Math.log10(peak)), max = Math.ceil(peak / power * 2) / 2 * power;
  const x = (at: number) => left + (at - from) / (end - from) * (width - left - right), y = (value: number) => top + (1 - value / max) * (height - top - bottom);
  let path = "", open = false;
  values.forEach((value, i) => { if (value === null) { open = false; return; } path += `${open ? "L" : "M"}${x(from + i).toFixed(1)} ${y(value).toFixed(1)}`; open = true; });
  const shown = over ?? year, value = values[shown - from] ?? null;
  const at = (clientX: number, box: DOMRect) => Math.max(from, Math.min(end, Math.round(from + ((clientX - box.left) / box.width * width - left) / (width - left - right) * (end - from))));
  return <figure style={{ margin: 0 }}>
    <figcaption className={styles.status}>{label}. <strong>{shown}</strong>: {value === null ? "no figure" : `${whole.format(value)} ${unit}`}</figcaption>
    <svg className={`${styles.chart} ${narrow ? styles.narrow : ""}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}, ${from} to ${end}, in ${unit}`}>
      {[0, max / 2, max].map(tick => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className={styles.grid} /><text x={left - 8} y={y(tick) + 4} textAnchor="end" className={styles.axis}>{compact.format(tick)}</text></g>)}
      {Array.from({ length: end - from + 1 }, (_, i) => from + i).filter(item => item % (narrow ? 10 : 5) === 0).map(item => <text key={item} x={x(item)} y={height - 8} textAnchor={item === end ? "end" : "middle"} className={`${styles.axis} ${!narrow && (end - item) % 10 ? styles.odd : ""}`}>{item}</text>)}
      <path d={path} className={styles.line} />
      {values.map((item, i) => item !== null && (values[i - 1] ?? null) === null && (values[i + 1] ?? null) === null && <circle key={i} cx={x(from + i)} cy={y(item)} r={3} fill="#519ced" />)}
      <line x1={x(shown)} x2={x(shown)} y1={top} y2={height - bottom} className={styles.cursor} />
      {value !== null && <circle cx={x(shown)} cy={y(value)} r={6} className={styles.dot} />}
      <rect x={left} y={0} width={width - left - right} height={height} className={styles.hit} onPointerLeave={() => setOver(null)}
        onPointerMove={event => setOver(at(event.clientX, event.currentTarget.ownerSVGElement!.getBoundingClientRect()))}
        onClick={event => onYear(Math.max(range[0], Math.min(range[1], at(event.clientX, event.currentTarget.ownerSVGElement!.getBoundingClientRect()))))} />
    </svg>
  </figure>;
}

export function OilGasMap({ data, counties, width, height }: { data: OilGas; counties: County[]; width: number; height: number }) {
  const [first, last] = data.years;
  const [step, setStep] = useKept("year", last - first, text => { const at = wholeNumber(first, last)(text); return at === undefined ? undefined : at - first; }, at => String(at + first));
  const [product, setProduct] = useKept<Product>("product", "oil", oneOf(Object.keys(PRODUCTS) as Product[]));
  const [picked, setPicked] = useKept<string | null>("county", null, oneOf(counties.map(county => county.fips)));
  const [hover, setHover] = useState<Hover | null>(null);
  const year = first + step, spec = PRODUCTS[product], rows = ranking(data, product, year), check = editionFor(data, product, year);
  const byFips = new Map(counties.map(county => [county.fips, county])), hovered = hover ? byFips.get(hover.id) : undefined, chosen = picked ? byFips.get(picked) : undefined;
  const text = (fips: string) => { const value = amount(data, product, fips, year); return value === null ? "None listed" : `${whole.format(value)} ${spec.unit}`; };
  const setYear = (next: number) => setStep(next - first);
  const top = rows[0] && byFips.get(rows[0].fips);

  return <div className={styles.stage}>
    <StepPlayer step={step} count={last - first + 1} label="Year" valueText={String(year)} playLabel="Play the years" interval={700} onStep={setStep} />
    <div className={styles.row}>
      <div className={styles.segmented} role="group" aria-label="Product">{(Object.keys(PRODUCTS) as Product[]).map(id => <button key={id} type="button" aria-pressed={product === id} onClick={() => setProduct(id)}>{PRODUCTS[id].label}</button>)}</div>
      <label className={styles.field}>County<select aria-label="County" value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">Choose, or click the map</option>{counties.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}</select></label>
    </div>
    <p className={styles.status} role="status"><strong>{year}</strong>: {whole.format(check.printedTotal)} {spec.unit} from {rows.length} counties{top ? `. ${top.name} produced the most.` : "."}</p>
    <div className={styles.wrap}>
      <svg className={styles.map} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Kansas counties by ${spec.label.toLowerCase()} production in ${year}. The table below lists every producing county.`} onPointerLeave={() => setHover(null)}>
        {counties.map(county => {
          const shade = shadeClass(product, amount(data, product, county.fips, year));
          return <path key={county.fips} d={county.path} className={styles.county} fill={shade === null ? NONE : RAMP[shade]} data-county={county.fips} onPointerMove={event => setHover(hoverAt(county.fips, event))} onClick={() => setPicked(county.fips)} />;
        })}
        {chosen && <path d={chosen.path} className={styles.picked} />}
      </svg>
      {hover && hovered && <div className={`${styles.tip} ${hover.left ? styles.tipLeft : ""}`} style={{ left: hover.x, top: hover.y }}><strong>{hovered.name}</strong><span>{text(hovered.fips)}</span><span>{year}</span></div>}
    </div>
    <ul className={styles.legend} aria-label={`${spec.label} classes, ${spec.unit}`}>{RAMP.map((color, i) => <li key={color}><i style={{ background: color }} aria-hidden="true" />{spec.labels[i]}</li>)}<li><i style={{ background: NONE }} aria-hidden="true" />None listed</li></ul>
    <p className={styles.note}>{spec.unit === "barrels" ? "Barrels in the year." : "Thousand cubic feet in the year."}</p>
    {chosen && <section aria-label={chosen.name}>
      <h2 className={styles.heading}>{chosen.name}</h2>
      {data[product][chosen.fips] ? <YearLine values={data[product][chosen.fips]} from={first} unit={spec.unit} label={`${chosen.name} ${spec.label.toLowerCase()}`} year={year} range={data.years} onYear={setYear} />
        : <p className={styles.status}>No {spec.label.toLowerCase()} production is listed for {chosen.name} in {first}–{last}.</p>}
      <p className={styles.note}><a href={chosen.href}>Open the {chosen.name} page</a></p>
    </section>}
    <section aria-label="Statewide">
      <h2 className={styles.heading}>Statewide since {data.state.years[0]}</h2>
      <YearLine values={data.state[product]} from={data.state.years[0]} unit={spec.unit} label={`Kansas ${spec.label.toLowerCase()}`} year={year} range={data.years} onYear={setYear} />
      <p className={styles.note}>The county map starts in {first}. The statewide series was revised later than most county tables, so the two can differ slightly.</p>
    </section>
    <details><summary className={styles.status}>All producing counties, {year}</summary><div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">County</th><th scope="col" className={styles.number}>{spec.label}, {spec.unit}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.fips}><td><a href={byFips.get(row.fips)!.href}>{byFips.get(row.fips)!.name}</a></td><td className={styles.number}>{whole.format(row.value)}</td></tr>)}</tbody>
    </table></div></details>
    <p className={styles.note}>County figures for {year} are from the <a href={data.editions.find(row => row.edition === check.edition)!.url}>Kansas Statistical Abstract, edition {check.edition} (PDF)</a>.{check.gap < -100 ? ` Its counties add up to ${whole.format(-check.gap)} less than the total it prints.` : ""}</p>
  </div>;
}
