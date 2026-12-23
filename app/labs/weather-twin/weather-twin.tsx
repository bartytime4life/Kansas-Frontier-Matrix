"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import timeline from "../history-timelines/timelines.module.css";
import crops from "../harvest-since-1866/crops.module.css";
import styles from "./twin.module.css";
import { areaById, BYS, closerPairs, decemberCheck, DOWNLOAD, FIRST_YEAR, FULL_YEARS, gap, LAST_FULL_YEAR, LAST_YEAR, matches, MONTHS, monthsIn, NEAR_TIE, reading, REGIONS, regionSlug, STATE, totals, usual, viewQuery, YEARS, type Match, type View } from "./twin-model";

export type Place = { slug: string; name: string; area: string };
type Area = typeof STATE;
const degrees = (value: number) => `${value.toFixed(1)}°F`, inches = (value: number) => `${value.toFixed(value < 10 ? 2 : 1)} inches`;
const joined = (items: (string | number)[]) => items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

function useWidth() {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(1000);
  // Drawn at its real width, so labels keep their size on a phone.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return [box, width] as const;
}

function MonthChart({ area, measure, year, other }: { area: Area; measure: "temp" | "precip"; year: number; other: number }) {
  const [box, width] = useWidth();
  const temp = measure === "temp", height = temp ? 260 : 210, left = 40, right = 8, top = 12, base = height - 26, range = usual(area, measure);
  const values = (of: number) => MONTHS.map((_, month) => reading(area, measure, of, month));
  const shown = [values(other), values(year)], all = [...shown.flat().filter(value => value !== null), ...range.flatMap(item => [item.low, item.high])];
  const step = temp ? 20 : Math.max(...all) > 8 ? 4 : 2, floor = temp ? Math.floor(Math.min(...all) / step) * step : 0, ceiling = Math.ceil(Math.max(...all) / step) * step;
  const slot = (width - left - right) / 12, x = (month: number) => left + (month + 0.5) * slot, y = (value: number) => top + (ceiling - value) / (ceiling - floor) * (base - top);
  const band = `M${range.map((item, month) => `${x(month)} ${y(item.high)}`).join("L")}L${range.map((item, month) => `${x(month)} ${y(item.low)}`).toReversed().join("L")}Z`;
  const bar = Math.min(18, slot * 0.32), classes = [styles.twin, styles.chosen];
  return <div ref={box} className={crops.plot}>
    <svg className={crops.svg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${temp ? "Average temperature" : "Rain and snow"} by month in ${year} and ${other}. The table below lists every month.`}>
      {Array.from({ length: Math.round((ceiling - floor) / step) + 1 }, (_, i) => floor + i * step).map(tick => <g key={tick}><line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} className={timeline.grid} /><text x={left - 6} y={y(tick) + 4} textAnchor="end" className={crops.axis}>{tick}{temp ? "°" : ""}</text></g>)}
      {MONTHS.map((name, month) => <text key={name} x={x(month)} y={base + 18} textAnchor="middle" className={crops.axis}>{name.slice(0, width < 480 ? 1 : 3)}</text>)}
      {temp ? <path d={band} className={styles.band} /> : range.map((item, month) => <rect key={month} x={x(month) - bar - 4} width={bar * 2 + 8} y={y(item.high)} height={y(item.low) - y(item.high)} className={styles.band} />)}
      {shown.map((series, i) => temp
        ? <g key={i} className={classes[i]}><path d={`M${series.flatMap((value, month) => value === null ? [] : [`${x(month)} ${y(value)}`]).join("L")}`} className={styles.line} />{series.map((value, month) => value !== null && <circle key={month} cx={x(month)} cy={y(value)} r={3.5} className={styles.point}><title>{`${MONTHS[month]} ${i ? year : other}: ${degrees(value)}`}</title></circle>)}</g>
        : <g key={i} className={classes[i]}>{series.map((value, month) => value !== null && <rect key={month} x={i ? x(month) - bar - 1 : x(month) + 1} width={bar} y={y(value)} height={base - y(value)} className={styles.bar}><title>{`${MONTHS[month]} ${i ? year : other}: ${inches(value)}`}</title></rect>)}</g>)}
    </svg>
  </div>;
}

/** Every full year as a dot: the higher, the more alike. */
function AllYears({ ranked, year, other, onPick }: { ranked: Match[]; year: number; other: number; onPick: (year: number) => void }) {
  const [box, width] = useWidth(), [over, setOver] = useState<number | null>(null);
  const height = 210, left = 10, right = 10, top = 26, base = height - 26, best = ranked[0].score, worst = ranked.at(-1)!.score;
  const x = (at: number) => left + (at - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR) * (width - left - right), y = (score: number) => top + (score - best) / (worst - best) * (base - top - 8);
  const yearAt = (clientX: number) => { const wanted = FIRST_YEAR + (clientX - box.current!.getBoundingClientRect().left - left) / (width - left - right) * (LAST_YEAR - FIRST_YEAR); return ranked.reduce((near, item) => Math.abs(item.year - wanted) < Math.abs(near.year - wanted) ? item : near).year; };
  // The hovered year may just have become the chosen year, which is not among the dots.
  const dot = ranked.find(item => item.year === over) ?? ranked.find(item => item.year === other)!, marked = dot.year, near = x(marked);
  return <div ref={box} className={crops.plot}>
    <svg className={crops.svg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`How much each year from ${FIRST_YEAR} to ${LAST_FULL_YEAR} was like ${year}. The closest was ${ranked[0].year} and the least alike was ${ranked.at(-1)!.year}.`}>
      <text x={left} y={12} className={crops.axis}>↑ More alike</text><line x1={left} x2={width - right} y1={base} y2={base} className={timeline.grid} />
      {YEARS.filter(at => at % (width < 640 ? 40 : 20) === 0).map(at => <text key={at} x={x(at)} y={base + 18} textAnchor="middle" className={crops.axis}>{at}</text>)}
      {ranked.map(item => <circle key={item.year} cx={x(item.year)} cy={y(item.score)} r={3} className={styles.dot} />)}
      <line x1={near} x2={near} y1={y(dot.score)} y2={base} className={styles.stem} /><circle cx={near} cy={y(dot.score)} r={6} className={styles.dotOn} />
      <text x={near + (near > width - 60 ? -10 : 10)} y={y(dot.score) - 6} textAnchor={near > width - 60 ? "end" : "start"} className={crops.name}>{marked}</text>
      <rect x={0} y={0} width={width} height={base} className={crops.hit} onPointerLeave={() => setOver(null)} onPointerMove={event => { if (event.pointerType === "mouse") setOver(yearAt(event.clientX)); }} onClick={event => onPick(yearAt(event.clientX))} />
    </svg>
  </div>;
}

export function WeatherTwin({ counties, initial }: { counties: Place[]; initial: View }) {
  const [view, setView] = useState(initial), { place, year, by } = view;
  const change = (part: Partial<View>) => setView(now => ({ ...now, other: null, ...part }));
  useEffect(() => { window.history.replaceState(window.history.state, "", `${window.location.pathname}${viewQuery(view)}`); }, [view]);

  const county = counties.find(item => item.slug === place), area = county ? areaById(county.area)! : REGIONS.find(region => regionSlug(region) === place) ?? STATE;
  const ranked = useMemo(() => matches(area, year, by), [area, year, by]), rank = useMemo(() => closerPairs(area, year, by), [area, year, by]);
  const best = ranked[0], other = view.other ?? best.year, months = monthsIn(year), partial = months < 12, period = partial ? `January to ${MONTHS[months - 1]}` : "the year";
  const ties = ranked.slice(1).filter(item => item.score - best.score <= NEAR_TIE).slice(0, 3).map(item => item.year), top = ranked.slice(0, 5), last = ranked.at(-1)!;
  const where = area === STATE ? "Kansas" : `${area.name} Kansas`, mine = totals(area, year, months), theirs = totals(area, other, months);
  const check = months === 11 ? decemberCheck(area, by) : null;
  const ends = top.map(item => reading(area, "temp", item.year, 11)!), warmer = mine.temp - theirs.temp, wetter = mine.precip - theirs.precip;
  const likeness = ranked.findIndex(item => item.year === other) + 1;

  return <div className={timeline.stage}>
    <div className={styles.fields}>
      <label className={timeline.field}>Place <select value={place} onChange={event => change({ place: event.target.value })}>
        <option value="">All of Kansas</option>
        <optgroup label="Climate regions">{REGIONS.map(region => <option key={region.id} value={regionSlug(region)}>{region.name}</option>)}</optgroup>
        <optgroup label="Counties">{counties.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</optgroup>
      </select></label>
      <label className={timeline.field}>Year <select value={year} onChange={event => change({ year: Number(event.target.value) })}>{YEARS.toReversed().map(at => <option key={at} value={at}>{at}{monthsIn(at) < 12 ? ` (through ${MONTHS[monthsIn(at) - 1]})` : ""}</option>)}</select></label>
    </div>
    <div className={crops.measures} role="group" aria-label="What to match on">{BYS.map(item => <button key={item.id} type="button" aria-pressed={by === item.id} onClick={() => change({ by: item.id })}>{item.label}</button>)}</div>

    <section className={styles.answer} aria-live="polite">
      <p>{where}, {partial ? `${period} ` : ""}{year}</p>
      <h2>Closest match: {best.year}</h2>
      {ties.length > 0 && <p><strong>{joined(ties)}</strong> {ties.length === 1 ? "was" : "were"} almost as close.</p>}
      <p>{rank.closer === 0 ? "No other year has a closer match than this." : rank.closer > rank.of / 2 ? `This is a loose match. ${rank.closer} of the other ${rank.of} years have a closer one.` : `This is a closer match than most years have. Only ${rank.closer} of the other ${rank.of} years have a closer one.`} The year least like {year} was {last.year}.</p>
      {county && <p>These are figures for NOAA’s {area.name} region, which includes {county.name}.</p>}
    </section>

    <h2 className={timeline.heading}>The five closest years</h2>
    <ol className={styles.five}>{top.map((item, i) => { const from = gap(area, year, item.year, months); return <li key={item.year}><button type="button" aria-pressed={item.year === other} onClick={() => setView(now => ({ ...now, other: i ? item.year : null }))}><strong>{item.year}</strong><span>Months differ by {degrees(from.temp)} and {from.precip.toFixed(2)} inches on average</span></button></li>; })}</ol>

    <div className={timeline.row}><h2 className={timeline.heading}>{year} beside {other}</h2>
      <label className={timeline.field}>Compare with <select value={other} onChange={event => setView(now => ({ ...now, other: Number(event.target.value) }))}>{FULL_YEARS.toReversed().filter(at => at !== year).map(at => <option key={at} value={at}>{at}</option>)}</select></label></div>
    <p className={timeline.status}>Over {partial ? period : "the year"}, {year} was {Math.abs(warmer) < 0.05 ? "as warm as" : `${degrees(Math.abs(warmer))} ${warmer > 0 ? "warmer" : "cooler"} than`} {other} and had {Math.abs(wetter) < 0.05 ? "the same rain and snow" : `${inches(Math.abs(wetter))} ${wetter > 0 ? "more" : "less"} rain and snow`}. {other} is number {likeness} of {ranked.length} in likeness.</p>
    <ul className={timeline.legend}><li><i className={styles.keyChosen} />{year}</li><li><i className={styles.keyTwin} />{other}</li><li><i className={styles.keyBand} />Usual range: 8 years in 10</li></ul>
    <h3 className={styles.small}>Average temperature, °F</h3><MonthChart area={area} measure="temp" year={year} other={other} />
    <h3 className={styles.small}>Rain and snow, inches</h3><MonthChart area={area} measure="precip" year={year} other={other} />

    <h2 className={timeline.heading}>Every year, by how much it was like {year}</h2>
    <AllYears ranked={ranked} year={year} other={other} onPick={at => setView(now => ({ ...now, other: at }))} />
    <p className={timeline.note}>Each dot is a year. Pick one to compare it above.</p>

    {check && <section className={timeline.card}>
      <h3>Does the match say what December will be like?</h3>
      <p>No. In the five closest years, December averaged anywhere from {degrees(Math.min(...ends))} to {degrees(Math.max(...ends))}.</p>
      <p>We also checked every year from {FIRST_YEAR} to {LAST_FULL_YEAR}: find its closest match from January to November, then see how well that match’s December fits. It missed by {degrees(check.twin.temp)} on average. Expecting a plain average December missed by {degrees(check.average.temp)}{check.twin.temp > check.average.temp ? ", which is better" : ""}.</p>
    </section>}

    <details><summary className={timeline.status}>{year} and {other} in a table</summary><div className={timeline.scroll} tabIndex={0} role="region" aria-label="Month by month"><table className={timeline.table}>
      <thead><tr><th scope="col">Month</th>{["°F", "in"].flatMap(unit => [year, other].map(at => <th key={unit + at} scope="col" className={timeline.number}>{at}, {unit}</th>))}</tr></thead>
      <tbody>{MONTHS.map((name, month) => <tr key={name}><th scope="row">{name}</th>{(["temp", "precip"] as const).flatMap(measure => [year, other].map(at => { const value = reading(area, measure, at, month); return <td key={measure + at} className={timeline.number}>{value === null ? "–" : value.toFixed(measure === "temp" ? 1 : 2)}</td>; }))}</tr>)}</tbody>
    </table></div></details>
    <p className={timeline.note}><a href={DOWNLOAD} download>Download every month for Kansas and its regions (CSV)</a></p>
  </div>;
}
