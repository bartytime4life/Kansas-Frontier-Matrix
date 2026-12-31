"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { oneOf, useKept, wholeNumber } from "../../kept-in-address";
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { dateAfterKey } from "../rows-over-time-model.mjs";
import { StepPlayer } from "../history-timelines/player";
import styles from "../history-timelines/timelines.module.css";
import local from "./fires.module.css";
import { acresIn, burnedAtLeast, BURNED_COUNTIES, averagePercent, DOWNLOAD, middleOf, FIRES, FIRST, FOLDER, FREQUENCY, HALF, LAST, PARTIAL_COLOR, percentOf, RANKED, SPAN, WHOLE_COLOR, WHOLE_FROM, yearImage, yearRow } from "./fires-model";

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

/** Counties in the order the arrow keys walk them: the ones that burn most come first. */
const ORDER = [...RANKED.map(item => item.county), ...BURNED_COUNTIES.filter(county => county.ever === 0)];
const share = (value: number) => value < 1 ? percent(value) : `${Math.round(value)}%`;
const million = (acres: number) => `${(acres / 1e6).toFixed(1)} million acres`, thousand = (acres: number) => whole.format(Math.round(acres / 1000) * 1000);

function Ground({ image, picked }: { image: string | null; picked: string | null }) {
  const chosen = FIRES.counties.find(county => county.fips === picked);
  return <>
    {image && <image href={image} width={FIRES.width} height={FIRES.height} />}
    {FIRES.counties.map(county => <path key={county.fips} d={county.path} className={`${local.county} ${county.burned ? local.burned : ""}`} data-county={county.fips} />)}
    {chosen && <path d={chosen.path} className={styles.picked} />}
    {FIRES.towns.map(({ name, at: [x, y] }) => <g key={name} className={MINOR_TOWNS.has(name) ? local.minor : undefined} pointerEvents="none"><circle cx={x} cy={y} r={9} className={local.town} /><text x={LEFT_LABEL.has(name) ? x - 18 : x + 18} y={y + 10} textAnchor={LEFT_LABEL.has(name) ? "end" : "start"} className={local.name}>{name}</text></g>)}
  </>;
}

/** The map fills its frame. Where the frame is wider than the land is tall, it shows the middle and moves to the county being read. */
function OpeningMap({ image, picked, tell, onPick }: { image: string | null; picked: string | null; tell: (fips: string) => string; onPick: (fips: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [seen, setSeen] = useState(FIRES.height), [over, setOver] = useState<string | null>(null);
  useEffect(() => { const watch = new ResizeObserver(([entry]) => setSeen(Math.min(FIRES.height, FIRES.width * entry.contentRect.height / Math.max(1, entry.contentRect.width)))); watch.observe(box.current!); return () => watch.disconnect(); }, []);
  const here = over ?? picked ?? ORDER[0].fips, at = Math.max(0, ORDER.findIndex(county => county.fips === here));
  const middle = picked ? middleOf(ORDER.find(county => county.fips === picked)!) : FIRES.height / 2, shift = Math.max(seen / 2, Math.min(FIRES.height - seen / 2, middle)) - FIRES.height / 2;
  const under = (event: PointerEvent) => { const fips = (event.target as Element).getAttribute("data-county"); return ORDER.some(county => county.fips === fips) ? fips : null; };
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, at, ORDER.length); if (next === null) return; event.preventDefault(); setOver(null); onPick(ORDER[next].fips); };
  return <div className={local.opening}>
    <p className={local.read} aria-hidden="true">{tell(here)}</p>
    <div ref={box} className={local.board} role="slider" tabIndex={0} aria-label="County. The arrow keys go from the county that burns most to the one that burns least." aria-valuemin={1} aria-valuemax={ORDER.length} aria-valuenow={at + 1} aria-valuetext={tell(here)} onKeyDown={keys}>
      <svg className={local.whole} viewBox={`0 ${shift} ${FIRES.width} ${FIRES.height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" onPointerMove={event => { if (event.pointerType === "mouse") setOver(under(event)); }} onPointerLeave={() => setOver(null)} onClick={event => { const fips = under(event as unknown as PointerEvent); if (fips) { setOver(null); onPick(fips); } }}>
        <Ground image={image} picked={here} />
      </svg>
    </div>
  </div>;
}

export function FiresMap({ links, look, sources }: { links: Record<string, string>; look: ReactNode; sources: ReactNode }) {
  const [year, setYear] = useKept<number | null>("year", null, wholeNumber(FIRST, LAST));
  const [picked, setPicked] = useKept<string | null>("county", null, oneOf(BURNED_COUNTIES.map(county => county.fips)));
  const chosen = BURNED_COUNTIES.find(county => county.fips === picked);
  const row = year === null ? null : yearRow(year), image = year === null ? `${FOLDER}/frequency.png` : yearImage(year);
  const onStep = useCallback((step: number) => setYear(FIRST + step), [setYear]);
  // Fetch the next drawing early so playing does not blink.
  useEffect(() => {
    const next = year === null ? null : [year + 1, year + 2].map(yearImage).find(Boolean);
    if (next) new Image().src = next;
  }, [year]);

  const tell = (fips: string) => {
    const county = BURNED_COUNTIES.find(item => item.fips === fips)!, name = `${county.name} County`;
    if (year === null) return county.ever ? `${name}: ${share(averagePercent(county))} burns in an average spring` : `${name}: nothing mapped since ${WHOLE_FROM}`;
    const acres = acresIn(year, fips);
    return acres === null ? `${year}, ${name}: no record` : `${year}, ${name}: ${acresText(acres)}, ${share(percentOf(acres, county))}`;
  };
  const say = chosen && year === null ? chosen.ever ? <>Since {WHOLE_FROM}, <strong>{share(percentOf(chosen.ever, chosen))}</strong> of {chosen.name} County burned at least once. <strong>{share(percentOf(chosen.half, chosen))}</strong> burned in {HALF} or more of the {FIRES.springs} springs.</> : <>No burned ground was mapped in {chosen.name} County from {WHOLE_FROM} to {LAST}. It had single fires in earlier years.</>
    : year === null ? <>From {WHOLE_FROM} to {LAST}, about <strong>{million(burnedAtLeast(1))}</strong> of Kansas burned at least once. About <strong>{thousand(burnedAtLeast(HALF))}</strong> burned in {HALF} or more of those {FIRES.springs} springs.</>
    : !row ? <><strong>{year}</strong> has no fires in these records. That does not mean nothing burned.</>
    : !row.whole ? row.acres ? <>In <strong>{year}</strong>, only single fires were mapped: {acresText(row.acres)}. Most of the year’s burning is missing.</> : <>In <strong>{year}</strong>, every mapped fire was in Oklahoma. That does not mean nothing burned in Kansas.</>
    : <>In the spring of <strong>{year}</strong>, satellites saw about <strong>{thousand(row.acres)} acres</strong> of Kansas burn.</>;

  // On a wide screen the bars stand beside the map; on a phone they wait in the first part.
  const bars = <>
    <YearBars fips={chosen?.fips ?? null} name={chosen ? `${chosen.name} County` : "Kansas Flint Hills"} year={year} onYear={setYear} />
    <p className={styles.note}>Touch a bar to see that year on the map.</p>
  </>;

  return <div className={local.lab}>
    <LabOpening beside question="How often do the Flint Hills burn?">
      <LabPicture note={year === null ? <span className={local.key}>Springs burned:{FREQUENCY.map(item => <span key={item.color}><i style={{ background: item.color }} aria-hidden="true" />{item.label.replace(" springs", "").replace(" or more", "+")}</span>)}</span> : <span className={local.key}><span><i style={{ background: WHOLE_COLOR }} aria-hidden="true" />Burned in {year}</span></span>}>
        <OpeningMap image={image} picked={picked} tell={tell} onPick={setPicked} />
      </LabPicture>
      <LabSay>{say}</LabSay>
      <LabControls>
        <label>Springs<select value={year ?? ""} onChange={event => setYear(event.target.value ? Number(event.target.value) : null)}><option value="">All {FIRES.springs} together</option>{SPAN.toReversed().map(item => <option key={item} value={item}>{item}{yearRow(item) ? item < WHOLE_FROM ? ", single fires" : "" : ", no record"}</option>)}</select></label>
        <label>County<select value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">All of Kansas</option>{BURNED_COUNTIES.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}</select></label>
      </LabControls>
      <LabMore><StepPlayer step={(year ?? WHOLE_FROM) - FIRST} count={SPAN.length} label="Year" valueText={String(year ?? "All")} playLabel="Play the years" interval={900} onStep={onStep} /></LabMore>
      <div className={local.wide}>{bars}</div>
    </LabOpening>

    <LabPart title="Acres burned each year" hint={`${FIRST} to ${LAST}`}><section id="fire-years" className={local.part}>
      <div className={local.narrow}>{bars}</div>
      <div className={styles.scroll}><table className={styles.table}>
        <caption className="sr-only">Acres burned each year in {chosen ? `${chosen.name} County` : "Kansas"}</caption>
        <thead><tr><th scope="col">Year</th><th scope="col">What was mapped</th><th scope="col" className={styles.number}>Acres burned</th></tr></thead>
        <tbody>{SPAN.map(item => { const acres = acresIn(item, chosen?.fips ?? null); return <tr key={item}><td>{item}</td><td>{acres === null ? "No record" : item < WHOLE_FROM ? "Single fires" : "Whole region"}</td><td className={styles.number}>{acres === null ? "" : whole.format(acres)}</td></tr>; })}</tbody>
      </table></div>
    </section></LabPart>
    <LabPart title="Where it burns most" hint={`${RANKED.length} counties`}><section id="fire-counties" className={local.part}>
      <p className={styles.note}>Each share is of the whole county, {WHOLE_FROM}–{LAST}.</p>
      <div className={styles.scroll}><table className={styles.table}>
        <thead><tr><th scope="col">County</th><th scope="col" className={styles.number}>Average spring</th><th scope="col" className={styles.number}>Burned at least once</th><th scope="col" className={styles.number}>Burned in {HALF} or more springs</th></tr></thead>
        <tbody>{RANKED.map(({ county, average }) => <tr key={county.fips}><td><a href={links[county.fips]}>{county.name}</a></td><td className={styles.number}>{percent(average)}</td><td className={styles.number}>{percent(percentOf(county.ever, county))}</td><td className={styles.number}>{percent(percentOf(county.half, county))}</td></tr>)}</tbody>
      </table></div>
    </section></LabPart>
    <LabPart title="The whole map" hint="And what to look for"><section id="fire-map" className={local.part}>
      {look}
      <svg className={local.map} viewBox={`0 0 ${FIRES.width} ${FIRES.height}`} role="img" aria-label={year === null ? `Map of the Kansas Flint Hills showing how many springs each area burned, ${WHOLE_FROM} to ${LAST}.` : `Map of areas burned in the Kansas Flint Hills in ${year}.`}><Ground image={image} picked={picked} /></svg>
      <p className={styles.note}>North is up. The map stops at the Oklahoma line. Each dot of color is about 500 feet across.</p>
    </section></LabPart>
    <LabPart title="Sources and method"><section id="fire-sources" className={local.words}>{sources}</section></LabPart>
    <LabEnd>
      <a href={DOWNLOAD} download>Download the table (CSV)</a>
      <a href={`${FOLDER}/source_records.csv`} download>Download the list of fires (CSV)</a>
      {chosen && <a href={links[chosen.fips]}>Open {chosen.name} County</a>}
    </LabEnd>
  </div>;
}
