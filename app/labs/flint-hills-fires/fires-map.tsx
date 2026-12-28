"use client";
import { useCallback, useEffect, useState } from "react";
import { oneOf, useKept, wholeNumber } from "../../kept-in-address";
import { hoverAt, type Hover } from "../history-timelines/pointer";
import { StepPlayer } from "../history-timelines/player";
import styles from "../history-timelines/timelines.module.css";
import local from "./fires.module.css";
import { acresIn, BURNED_COUNTIES, FIRES, FIRST, FOLDER, FREQUENCY, HALF, LAST, PARTIAL_COLOR, percentOf, RANKED, SPAN, WHOLE_COLOR, WHOLE_FROM, yearImage, yearRow } from "./fires-model";

const whole = new Intl.NumberFormat("en-US"), compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const acresText = (acres: number) => `${whole.format(acres)} acres`;
const percent = (value: number) => value > 0 && value < 0.1 ? "under 0.1%" : `${value.toFixed(1)}%`;
const MINOR_TOWNS = new Set(["Cottonwood Falls", "Council Grove", "Sedan"]), LEFT_LABEL = new Set(["Cottonwood Falls", "Junction City", "Topeka"]);

/** Acres burned per year. Gray bars are years with single fires only; years without a record have no bar. */
function YearBars({ fips, name, year, onYear }: { fips: string | null; name: string; year: number | null; onYear: (year: number) => void }) {
  const [over, setOver] = useState<number | null>(null);
  const width = 520, height = 230, left = 60, right = 6, top = 12, bottom = 28, slot = (width - left - right) / SPAN.length;
  const values = SPAN.map(item => acresIn(item, fips)), peak = Math.max(1, ...values.map(value => value ?? 0)), power = 10 ** Math.floor(Math.log10(peak)), max = Math.ceil(peak / power * 2) / 2 * power;
  const y = (value: number) => top + (1 - value / max) * (height - top - bottom), shown = over ?? year ?? LAST, value = acresIn(shown, fips);
  return <figure style={{ margin: 0 }}>
    <figcaption className={styles.status}>{name}. <strong>{shown}</strong>: {value === null ? "no record" : `${acresText(value)}${shown < WHOLE_FROM ? ", from single fires only" : ""}`}</figcaption>
    <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Acres mapped as burned in ${name}, ${FIRST} to ${LAST}. The table below has every figure.`} onPointerLeave={() => setOver(null)}>
      {[0, max / 2, max].map(tick => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className={styles.grid} /><text x={left - 6} y={y(tick) + 4} textAnchor="end" className={local.axis}>{compact.format(tick)}</text></g>)}
      {SPAN.map((item, i) => {
        const amount = values[i], x = left + i * slot;
        return <g key={item}>
          {amount !== null && amount > 0 && <rect x={x + 1} width={slot - 2} y={Math.min(y(amount), y(0) - 1)} height={Math.max(1, y(0) - y(amount))} rx={2} fill={item < WHOLE_FROM ? PARTIAL_COLOR : WHOLE_COLOR} />}
          {item === year && <rect x={x} width={slot} y={y(0) + 2} height={3} fill="#e5c887" />}
          {((item % 10 === 0 && item < LAST - 6) || item === LAST) && <text x={x + slot / 2} y={height - 8} textAnchor={item === LAST ? "end" : "middle"} className={local.axis}>{item}</text>}
          <rect x={x} width={slot} y={0} height={height - bottom + 6} className={local.barHit} data-year={item} onPointerMove={() => setOver(item)} onClick={() => onYear(item)} />
        </g>;
      })}
    </svg>
    <ul className={styles.legend} aria-label="Bar colors"><li><i style={{ background: WHOLE_COLOR }} aria-hidden="true" />Whole region mapped</li><li><i style={{ background: PARTIAL_COLOR }} aria-hidden="true" />Single fires only, most burning missing</li></ul>
  </figure>;
}

export function FiresMap({ links }: { links: Record<string, string> }) {
  const [year, setYear] = useKept<number | null>("year", null, wholeNumber(FIRST, LAST));
  const [picked, setPicked] = useKept<string | null>("county", null, oneOf(BURNED_COUNTIES.map(county => county.fips)));
  const [hover, setHover] = useState<Hover | null>(null);
  const chosen = BURNED_COUNTIES.find(county => county.fips === picked), hovered = hover && FIRES.counties.find(county => county.fips === hover.id);
  const row = year === null ? null : yearRow(year), image = year === null ? `${FOLDER}/frequency.png` : yearImage(year);
  const onStep = useCallback((step: number) => setYear(FIRST + step), [setYear]);
  // Fetch the next drawing early so playing does not blink.
  useEffect(() => {
    const next = year === null ? null : [year + 1, year + 2].map(yearImage).find(Boolean);
    if (next) new Image().src = next;
  }, [year]);

  const text = (fips: string) => {
    const county = FIRES.counties.find(item => item.fips === fips)!;
    if (!county.burned) return "No fires in this dataset";
    if (year === null) return `${percent(percentOf(county.ever, county))} burned at least once since ${WHOLE_FROM}`;
    const acres = acresIn(year, fips);
    return acres === null ? "No record" : `${acresText(acres)}, ${percent(percentOf(acres, county))} of the county`;
  };
  const status = year === null ? <>How many of the {FIRES.springs} springs from {WHOLE_FROM} to {LAST} each piece of ground burned.</>
    : !row ? <><strong>{year}</strong>: this dataset has no fires for this year. That does not mean nothing burned.</>
    : !row.whole ? <><strong>{year}</strong>: {row.acres ? <>{acresText(row.acres)} in Kansas from single mapped fires. Most of the year’s burning is missing.</> : <>every mapped fire was in Oklahoma. That does not mean nothing burned in Kansas.</>}</>
    : <><strong>{year}</strong>: {acresText(row.acres)} mapped as burned in Kansas, from {row.records} satellite images.</>;

  return <div className={styles.stage}>
    <div className={styles.row}>
      <div className={styles.segmented} role="group" aria-label="View"><button type="button" aria-pressed={year === null} onClick={() => setYear(null)}>How often</button><button type="button" aria-pressed={year !== null} onClick={() => setYear(current => current ?? LAST)}>Year by year</button></div>
      <label className={styles.field}>County<select aria-label="County" value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">Choose, or click the map</option>{BURNED_COUNTIES.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}</select></label>
    </div>
    {year !== null && <StepPlayer step={year - FIRST} count={SPAN.length} label="Year" valueText={String(year)} playLabel="Play the years" interval={900} onStep={onStep} />}
    <p className={styles.status} role="status">{status}</p>
    <div className={local.columns}>
      <div className={styles.stage} style={{ margin: 0 }}>
        <div className={local.mapWrap}>
          <svg className={local.map} viewBox={`0 0 ${FIRES.width} ${FIRES.height}`} role="img" aria-label={year === null ? `Map of the Kansas Flint Hills showing how many springs each area burned, ${WHOLE_FROM} to ${LAST}. The table below lists every county.` : `Map of areas burned in the Kansas Flint Hills in ${year}.`} onPointerLeave={() => setHover(null)}>
            {image && <image href={image} width={FIRES.width} height={FIRES.height} />}
            {FIRES.counties.map(county => <path key={county.fips} d={county.path} className={`${local.county} ${county.burned ? local.burned : ""}`} data-county={county.fips} onPointerMove={event => setHover(hoverAt(county.fips, event))} onClick={() => county.burned && setPicked(county.fips)} />)}
            {chosen && <path d={chosen.path} className={styles.picked} />}
            {FIRES.towns.map(({ name, at: [x, y] }) => <g key={name} className={MINOR_TOWNS.has(name) ? local.minor : undefined} pointerEvents="none"><circle cx={x} cy={y} r={9} className={local.town} /><text x={LEFT_LABEL.has(name) ? x - 18 : x + 18} y={y + 10} textAnchor={LEFT_LABEL.has(name) ? "end" : "start"} className={local.name}>{name}</text></g>)}
          </svg>
          {hover && hovered && <div className={`${styles.tip} ${hover.left ? styles.tipLeft : ""}`} style={{ left: hover.x, top: hover.y }}><strong>{hovered.name} County</strong><span>{text(hovered.fips)}</span></div>}
        </div>
        {year === null && <ul className={styles.legend} aria-label={`Springs burned, out of ${FIRES.springs}`}>{FREQUENCY.map(item => <li key={item.color}><i style={{ background: item.color }} aria-hidden="true" />{item.label}</li>)}</ul>}
        <p className={styles.note}>North is up. The map stops at the Oklahoma line. Each dot of color is about 500 feet across.</p>
      </div>
      <div className={local.side}>
        <h2 className={styles.heading}>{chosen ? `${chosen.name} County` : "Acres burned each year"}</h2>
        <YearBars fips={chosen?.fips ?? null} name={chosen ? `${chosen.name} County` : "Kansas Flint Hills"} year={year} onYear={setYear} />
        {chosen ? <>
          <p className={styles.status}>{chosen.ever ? <>Since {WHOLE_FROM}, <strong>{percent(percentOf(chosen.ever, chosen))}</strong> of the county burned at least once, and {percent(percentOf(chosen.half, chosen))} burned in {HALF} or more of the {FIRES.springs} springs.</> : <>No burned ground was mapped here from {WHOLE_FROM} to {LAST}. The county had single fires in earlier years.</>}</p>
          <p className={styles.note}><button type="button" className={styles.show} onClick={() => setPicked(null)}>Show all of Kansas</button>{" "}<a href={links[chosen.fips]} style={{ marginLeft: 12 }}>Open the county page</a></p>
        </> : <p className={styles.note}>Click a bar to see that year on the map.</p>}
        <h2 className={styles.heading}>Where it burns most</h2>
        <div className={styles.scroll}><table className={styles.table}><thead><tr><th scope="col">County</th><th scope="col" className={styles.number}>Burned in an average spring</th></tr></thead>
          <tbody>{RANKED.slice(0, 5).map(({ county, average }) => <tr key={county.fips}><td>{county.name}</td><td className={styles.number}>{percent(average)}</td></tr>)}</tbody></table></div>
        <p className={styles.note}>Share of the whole county, {WHOLE_FROM}–{LAST}.</p>
      </div>
    </div>
    <details><summary className={styles.status}>All {RANKED.length} counties, {WHOLE_FROM}–{LAST}</summary><div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">County</th><th scope="col" className={styles.number}>Average spring</th><th scope="col" className={styles.number}>Burned at least once</th><th scope="col" className={styles.number}>Burned in {HALF} or more springs</th></tr></thead>
      <tbody>{RANKED.map(({ county, average }) => <tr key={county.fips}><td>{county.name}</td><td className={styles.number}>{percent(average)}</td><td className={styles.number}>{percent(percentOf(county.ever, county))}</td><td className={styles.number}>{percent(percentOf(county.half, county))}</td></tr>)}</tbody>
    </table></div></details>
    <details><summary className={styles.status}>Every year for {chosen ? `${chosen.name} County` : "Kansas"}</summary><div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">Year</th><th scope="col">What was mapped</th><th scope="col" className={styles.number}>Acres burned</th></tr></thead>
      <tbody>{SPAN.map(item => { const acres = acresIn(item, chosen?.fips ?? null); return <tr key={item}><td>{item}</td><td>{acres === null ? "No record" : item < WHOLE_FROM ? "Single fires" : "Whole region"}</td><td className={styles.number}>{acres === null ? "" : whole.format(acres)}</td></tr>; })}</tbody>
    </table></div></details>
  </div>;
}
