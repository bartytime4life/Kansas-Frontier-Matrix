"use client";
import { useState, type ReactNode } from "react";
import { oneOf, useKept, wholeNumber } from "../../kept-in-address";
import { CountyMap, MapKey, NO_COLOR } from "../county-map";
import look from "../county-map.module.css";
import { LabChoice, LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { StepPlayer } from "../history-timelines/player";
import { useNarrow } from "../history-timelines/narrow";
import styles from "../history-timelines/timelines.module.css";
import { amount, editionFor, PRODUCTS, ranking, shadeClass, type OilGas, type Product } from "./oil-gas-model";

type County = { fips: string; name: string; path: string; href: string };
const EDGES = { oil: ["under 50K", "50K+", "200K+", "500K+", "1M+", "2M+"], gas: ["under 0.1", "0.1+", "1+", "5+", "20+", "50+"] };
const whole = new Intl.NumberFormat("en-US"), compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** One yearly series with a year cursor; a year without a figure breaks the line. Click or drag to move the year. */
function YearLine({ values, from, unit, label, color, year, range, onYear }: { values: (number | null)[]; from: number; unit: string; label: string; color: string; year: number; range: [number, number]; onYear: (year: number) => void }) {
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
      <path d={path} className={styles.line} style={{ stroke: color }} />
      {values.map((item, i) => item !== null && (values[i - 1] ?? null) === null && (values[i + 1] ?? null) === null && <circle key={i} cx={x(from + i)} cy={y(item)} r={3} fill={color} />)}
      <line x1={x(shown)} x2={x(shown)} y1={top} y2={height - bottom} className={styles.cursor} />
      {value !== null && <circle cx={x(shown)} cy={y(value)} r={6} className={styles.dot} />}
      <rect x={left} y={0} width={width - left - right} height={height} className={styles.hit} onPointerLeave={() => setOver(null)}
        onPointerMove={event => setOver(at(event.clientX, event.currentTarget.ownerSVGElement!.getBoundingClientRect()))}
        onClick={event => onYear(Math.max(range[0], Math.min(range[1], at(event.clientX, event.currentTarget.ownerSVGElement!.getBoundingClientRect()))))} />
    </svg>
  </figure>;
}

export function OilGasMap({ data, counties, width, height, table, sources }: { data: OilGas; counties: County[]; width: number; height: number; table: ReactNode; sources: ReactNode }) {
  const [first, last] = data.years;
  const [step, setStep] = useKept("year", last - first, text => { const at = wholeNumber(first, last)(text); return at === undefined ? undefined : at - first; }, at => String(at + first));
  const [product, setProduct] = useKept<Product>("product", "oil", oneOf(Object.keys(PRODUCTS) as Product[]));
  const [picked, setPicked] = useKept<string | null>("county", null, oneOf(counties.map(county => county.fips)));
  const year = first + step, spec = PRODUCTS[product], rows = ranking(data, product, year), check = editionFor(data, product, year);
  const byFips = new Map(counties.map(county => [county.fips, county])), chosen = picked ? byFips.get(picked) : undefined, unit = product === "oil" ? "barrels" : "thousand cubic feet";
  const figure = (value: number) => {
    if (product === "oil") return value >= 1e6 ? `${(value / 1e6).toFixed(1)} million barrels` : `${whole.format(value)} barrels`;
    if (value < 100_000) return `${whole.format(value)} thousand cubic feet`;
    const billions = value / 1e6;
    return `${value >= 1e8 ? whole.format(Math.round(billions)) : billions.toFixed(value >= 1e6 ? 1 : 2)} billion cubic feet`;
  };
  const selectedValue = chosen ? amount(data, product, chosen.fips, year) : null;
  const tell = (fips: string) => { const value = amount(data, product, fips, year), name = byFips.get(fips)!.name; return `${name}, ${year}: ${value === null ? "none listed" : figure(value)}`; };
  const setYear = (next: number) => setStep(next - first);
  const top = byFips.get(rows[0].fips)!, order = [...rows.map(row => row.fips), ...counties.map(county => county.fips).filter(fips => !rows.some(row => row.fips === fips))];
  const place = chosen ? rows.findIndex(row => row.fips === chosen.fips) + 1 : 0, series = data.state[product], peak = series.indexOf(Math.max(...series));

  return <div className={look.lab}>
    <LabOpening question="Where does Kansas oil and gas come from?">
      <LabPicture kansas note={<MapKey title={product === "oil" ? "Barrels:" : "Billion cubic feet:"} items={[...spec.ramp.map((color, i): [string, string] => [color, EDGES[product][i]]), [NO_COLOR, "Zero or unlisted"]]} />}>
        <CountyMap counties={counties} width={width} height={height} order={order} picked={picked} named label={`County. The arrow keys go from the county that produced the most ${spec.label.toLowerCase()} to the least.`} tell={tell} onPick={setPicked}
          color={fips => { const shade = shadeClass(product, amount(data, product, fips, year)); return shade === null ? null : spec.ramp[shade]; }} />
      </LabPicture>
      <LabSay>{chosen ? selectedValue !== null ? <>In <strong>{year}</strong>, {chosen.name} recorded <strong>{figure(selectedValue)}</strong>.{place > 0 && (place === 1 ? " No county produced more." : ` That was number ${place} of ${rows.length} counties.`)}</> : <>In <strong>{year}</strong>, no {spec.label.toLowerCase()} is listed for {chosen.name}.</>
        : <>In <strong>{year}</strong>, {rows.length} counties produced <strong>{figure(check.printedTotal)}</strong>. {top.name} produced the most.</>}</LabSay>
      <LabControls>
        <LabChoice label="Oil or gas" value={product} options={(Object.keys(PRODUCTS) as Product[]).map(id => [id, PRODUCTS[id].label])} onChange={(id: Product) => setProduct(id)} />
        <label>Year<select value={year} onChange={event => setYear(Number(event.target.value))}>{Array.from({ length: last - first + 1 }, (_, i) => last - i).map(item => <option key={item}>{item}</option>)}</select></label>
      </LabControls>
      <LabMore>
        <label>County<select aria-label="County" value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">All of Kansas</option>{counties.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}</select></label>
        <StepPlayer step={step} count={last - first + 1} label="Play through the years" valueText={String(year)} playLabel="Play the years" interval={700} onStep={setStep} />
      </LabMore>
    </LabOpening>

    <LabPart title={`Kansas since ${data.state.years[0]}`} hint={`Most in ${data.state.years[0] + peak}`}><section id="oil-gas-state" className={look.part}>
      <YearLine values={series} from={data.state.years[0]} unit={unit} label={`Kansas ${spec.label.toLowerCase()}`} color={spec.line} year={year} range={data.years} onYear={setYear} />
      <p className={styles.note}>The county map starts in {first}. The statewide figures were revised later than most county tables, so the two can differ slightly.</p>
    </section></LabPart>
    <LabPart title="One county over time" hint={chosen ? chosen.name : top.name}><section id="oil-gas-county" className={look.part}>{(({ fips, name, href }) => <>
      {data[product][fips] ? <YearLine values={data[product][fips]} from={first} unit={unit} label={`${name} ${spec.label.toLowerCase()}`} color={spec.line} year={year} range={data.years} onYear={setYear} />
        : <p className={styles.status}>No {spec.label.toLowerCase()} production is listed for {name} in {first}–{last}.</p>}
      <p className={styles.note}>Choose another county on the map. <a href={href}>Open the {name} page</a></p></>)(chosen ?? top)}
    </section></LabPart>
    <LabPart title="Every producing county" hint={`${rows.length} in ${year}`}><section id="oil-gas-table" className={look.part}><div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">County</th><th scope="col" className={styles.number}>{spec.label}, {unit}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.fips}><td><a href={byFips.get(row.fips)!.href}>{byFips.get(row.fips)!.name}</a></td><td className={styles.number}>{whole.format(row.value)}</td></tr>)}</tbody>
    </table></div></section></LabPart>
    <LabPart title="Sources and method"><section id="oil-gas-sources" className={look.words}>
      {sources}
      <p>County figures for {year} are from the <a href={data.editions.find(row => row.edition === check.edition)!.url}>Kansas Statistical Abstract, edition {check.edition} (PDF)</a>.{check.gap < -100 ? ` Its counties add up to ${whole.format(-check.gap)} less than the total it prints.` : ""}</p>
    </section></LabPart>
    <LabEnd>{table}{chosen && <a href={chosen.href}>Open {chosen.name}</a>}</LabEnd>
  </div>;
}
