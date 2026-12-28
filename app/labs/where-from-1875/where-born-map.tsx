"use client";
import { useState } from "react";
import { oneOf, useKept } from "../../kept-in-address";
import { hoverAt, type Hover } from "../history-timelines/pointer";
import styles from "../history-timelines/timelines.module.css";
import { birthplaces, BORN_LEADERS, bornLeader, bornLeaderColor, bornName, bornShare, cameFrom, elsewhere, FEWEST, SETTLED, SHORT, WHERE_BORN, type Born } from "./where-born-model";
import type { MapProps } from "./where-from-map";
import { CLASS_LABELS, NO_TABLE, NONE, RAMP, shadeClass } from "./where-from-model";

const whole = new Intl.NumberFormat("en-US"), LEADING = "leading";
const percent = (value: number) => value > 0 && value < 0.1 ? "under 0.1%" : `${value.toFixed(1)}%`;
const NOW: Record<string, string> = { Davis: "Davis County is now Geary County.", Arapahoe: "Arapahoe is now part of Haskell County.", Buffalo: "Buffalo is now mostly part of Finney County.", Foote: "Foote is now part of Gray County.", Kansas: "Kansas County is now Morton County.", Sequoyah: "Sequoyah is now part of Finney County." };

export function WhereBornMap({ width, height, links, picked, setPicked }: MapProps) {
  const [view, setView] = useKept("born", LEADING, oneOf(WHERE_BORN.places.map(item => item.code)));
  const [hover, setHover] = useState<Hover | null>(null);
  const leading = view === LEADING, chosen = WHERE_BORN.counties.find(county => county.name === picked), hovered = hover && WHERE_BORN.counties.find(county => county.name === hover.id);
  const ranked = [...SETTLED].sort((a, b) => leading ? a.name.localeCompare(b.name) : bornShare(b, view) - bornShare(a, view));
  const text = (county: Born) => {
    if (county.counted < FEWEST) return `Only ${whole.format(county.counted)} people`;
    const code = leading ? bornLeader(county) : view;
    return `${leading ? `${bornName(code)}, ` : `${whole.format(county.born[code] ?? 0)} people, `}${percent(bornShare(county, code))}`;
  };
  const fill = (county: Born) => {
    if (county.counted < FEWEST) return NO_TABLE;
    if (leading) return bornLeaderColor(bornLeader(county));
    const shade = shadeClass(bornShare(county, view));
    return shade === null ? NONE : RAMP[shade];
  };
  const status = leading ? <>Illinois was the most common listed birthplace outside Kansas in <strong>{SETTLED.filter(county => bornLeader(county) === "IL").length}</strong> of {SETTLED.length} counties, and Ohio in <strong>{SETTLED.filter(county => bornLeader(county) === "OH").length}</strong>.</>
    : <><strong>{bornName(view)}</strong>: {whole.format(WHERE_BORN.total[view])} people statewide. The largest share was in {ranked[0].name}, {percent(bornShare(ranked[0], view))}.</>;

  return <>
    <div className={styles.row}>
      <label className={styles.field}>Show<select aria-label="What to show" value={view} onChange={event => setView(event.target.value)}><option value={LEADING}>Most common birthplace outside Kansas</option>{WHERE_BORN.places.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
      <label className={styles.field}>County<select aria-label="County" value={chosen?.name ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">Choose, or click the map</option>{WHERE_BORN.counties.map(county => <option key={county.name}>{county.name}</option>)}</select></label>
    </div>
    <p className={styles.status} role="status">{status}</p>
    <div className={styles.wrap}>
      <svg className={styles.map} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Kansas counties in 1880 by ${leading ? "most common birthplace outside Kansas" : `share of people born in ${view === "K" ? "Kansas" : bornName(view)}`}. The table below lists every county.`} onPointerLeave={() => setHover(null)}>
        {WHERE_BORN.counties.map(county => <path key={county.name} d={county.path} className={styles.county} fill={fill(county)} data-county={county.name} onPointerMove={event => setHover(hoverAt(county.name, event))} onClick={() => setPicked(county.name)} />)}
        {leading && SETTLED.map(county => <text key={county.name} x={county.at[0]} y={county.at[1]} fill="#101923" fontSize="15" fontWeight="700" textAnchor="middle" dominantBaseline="central" pointerEvents="none" aria-hidden="true">{SHORT[bornLeader(county)] ?? bornLeader(county)}</text>)}
        {chosen && <path d={chosen.path} className={styles.picked} />}
      </svg>
      {hover && hovered && <div className={`${styles.tip} ${hover.left ? styles.tipLeft : ""}`} style={{ left: hover.x, top: hover.y }}><strong>{hovered.name} County</strong><span>{text(hovered)}</span></div>}
    </div>
    <ul className={styles.legend} aria-label={leading ? "Most common birthplace" : "Share of everyone in the county"}>
      {leading ? BORN_LEADERS.map(item => <li key={item.label}><i style={{ background: item.color }} aria-hidden="true" />{item.label}</li>) : <>{RAMP.map((color, i) => <li key={color}><i style={{ background: color }} aria-hidden="true" />{CLASS_LABELS[i]}</li>)}<li><i style={{ background: NONE }} aria-hidden="true" />None</li></>}
      <li><i style={{ background: NO_TABLE }} aria-hidden="true" />Fewer than {FEWEST} people</li>
    </ul>
    {chosen && <section aria-label={`${chosen.name} County`}>
      <h2 className={styles.heading}>{chosen.name} County, 1880</h2>
      <p className={styles.status}>{whole.format(chosen.counted)} people. {whole.format(chosen.born.K ?? 0)} were born in Kansas.{NOW[chosen.name] ? ` ${NOW[chosen.name]}` : ""}</p>
      {birthplaces(chosen).length > 0 && <div className={styles.scroll}><table className={styles.table}><thead><tr><th scope="col">Born in</th><th scope="col" className={styles.number}>People, 1880</th><th scope="col" className={styles.number}>Share, 1880</th><th scope="col" className={styles.number}>Came from there, 1875</th></tr></thead>
        <tbody>{birthplaces(chosen).slice(0, 10).map(row => { const before = cameFrom(chosen, row.code); return <tr key={row.code}><td>{bornName(row.code)}</td><td className={styles.number}>{whole.format(row.people)}</td><td className={styles.number}>{percent(bornShare(chosen, row.code))}</td><td className={styles.number}>{before === null ? "–" : percent(before)}</td></tr>; })}</tbody></table></div>}
      <p className={styles.note}>{whole.format(elsewhere(chosen))} more were born in places the book does not list by county. A dash means 1875 has no matching figure. County lines may have moved between the two counts.{chosen.fips && links[chosen.fips] ? <> <a href={links[chosen.fips]}>Open the county page</a></> : null}</p>
    </section>}
    <details><summary className={styles.status}>All {SETTLED.length} counties with {FEWEST} people or more</summary><div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">County</th><th scope="col">{leading ? "Most common birthplace outside Kansas" : bornName(view)}</th><th scope="col" className={styles.number}>People in county</th></tr></thead>
      <tbody>{ranked.map(county => <tr key={county.name}><td>{county.name}</td><td>{text(county)}</td><td className={styles.number}>{whole.format(county.counted)}</td></tr>)}</tbody>
    </table></div></details>
  </>;
}
