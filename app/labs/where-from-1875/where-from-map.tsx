"use client";
import { useState } from "react";
import { oneOf, useKept } from "../../kept-in-address";
import { hoverAt, type Hover } from "../history-timelines/pointer";
import styles from "../history-timelines/timelines.module.css";
import { CLASS_LABELS, COUNTED, gap, isCounted, leader, leaderColor, LEADERS, NO_TABLE, NONE, originName, OTHER_LEADER, RAMP, shadeClass, share, sources, WHERE_FROM } from "./where-from-model";

const whole = new Intl.NumberFormat("en-US"), LEADING = "leading";
const percent = (value: number) => value > 0 && value < 0.1 ? "under 0.1%" : `${value.toFixed(1)}%`;

export type MapProps = { width: number; height: number; links: Record<string, string>; picked: string | null; setPicked: (name: string | null) => void };

export function WhereFromMap({ width, height, links, picked, setPicked }: MapProps) {
  const [view, setView] = useKept("from", LEADING, oneOf(WHERE_FROM.origins.map(item => item.code)));
  const [hover, setHover] = useState<Hover | null>(null);
  const leading = view === LEADING, chosen = COUNTED.find(county => county.name === picked), hovered = hover && WHERE_FROM.counties.find(county => county.name === hover.id);
  const ranked = leading ? [] : COUNTED.map(county => ({ county, value: share(county, view) })).sort((a, b) => b.value - a.value);
  const text = (county: (typeof COUNTED)[number]) => { if (!leading) return `${whole.format(county.from[view] ?? 0)} people, ${percent(share(county, view))}`; const code = leader(county); return `${originName(code)}, ${percent(share(county, code))}`; };
  const fill = (county: (typeof WHERE_FROM.counties)[number]) => {
    if (!isCounted(county)) return NO_TABLE;
    if (leading) return leaderColor(leader(county));
    const shade = shadeClass(share(county, view));
    return shade === null ? NONE : RAMP[shade];
  };
  const status = leading ? <>Illinois was the most common starting point in <strong>{COUNTED.filter(county => leader(county) === "IL").length}</strong> of {COUNTED.length} counties.</>
    : <><strong>{originName(view)}</strong>: {whole.format(WHERE_FROM.total[view])} people in the {COUNTED.length} counties. The largest share was in {ranked[0].county.name}, {percent(ranked[0].value)}.</>;

  return <>
    <div className={styles.row}>
      <label className={styles.field}>Show<select aria-label="What to show" value={view} onChange={event => setView(event.target.value)}><option value={LEADING}>Most common origin in each county</option>{WHERE_FROM.origins.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
      <label className={styles.field}>County<select aria-label="County" value={chosen?.name ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">Choose, or click the map</option>{COUNTED.map(county => <option key={county.name}>{county.name}</option>)}</select></label>
    </div>
    <p className={styles.status} role="status">{status}</p>
    <div className={styles.wrap}>
      <svg className={styles.map} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Kansas counties in 1875 by ${leading ? "most common origin" : `share of people from ${originName(view)}`}. The table below lists every county.`} onPointerLeave={() => setHover(null)}>
        {WHERE_FROM.counties.map(county => <path key={county.name} d={county.path} className={styles.county} fill={fill(county)} data-county={county.name} onPointerMove={event => setHover(hoverAt(county.name, event))} onClick={() => isCounted(county) && setPicked(county.name)} />)}
        {chosen && <path d={chosen.path} className={styles.picked} />}
      </svg>
      {hover && hovered && <div className={`${styles.tip} ${hover.left ? styles.tipLeft : ""}`} style={{ left: hover.x, top: hover.y }}><strong>{hovered.name} County</strong><span>{isCounted(hovered) ? text(hovered) : "No table in the book"}</span></div>}
    </div>
    {leading ? <ul className={styles.legend} aria-label="Most common origin">{[...LEADERS, OTHER_LEADER].map(item => <li key={item.label}><i style={{ background: item.color }} aria-hidden="true" />{item.label}</li>)}<li><i style={{ background: NO_TABLE }} aria-hidden="true" />No table</li></ul>
      : <ul className={styles.legend} aria-label="Share of everyone counted in the county">{RAMP.map((color, i) => <li key={color}><i style={{ background: color }} aria-hidden="true" />{CLASS_LABELS[i]}</li>)}<li><i style={{ background: NONE }} aria-hidden="true" />None printed</li><li><i style={{ background: NO_TABLE }} aria-hidden="true" />No table</li></ul>}
    {chosen && <section aria-label={`${chosen.name} County`}>
      <h2 className={styles.heading}>{chosen.name} County, 1875</h2>
      <p className={styles.status}>{whole.format(chosen.counted)} people in the table. {whole.format(chosen.from.K ?? 0)} were born in Kansas.{chosen.name === "Davis" ? " Davis County is now Geary County." : ""}{chosen.name === "Wabaunsee" ? " The Nebraska figure cannot be read in either scan and is left out." : ""}</p>
      {gap(chosen) !== 0 && <p className={styles.note}>The book’s own figures do not agree here. The table adds up to {whole.format(Math.abs(gap(chosen)))} {gap(chosen) < 0 ? "fewer" : "more"} than the {whole.format(chosen.beside)} males and females printed beside it.</p>}
      <div className={styles.scroll}><table className={styles.table}><thead><tr><th scope="col">Came from</th><th scope="col" className={styles.number}>People</th><th scope="col" className={styles.number}>Share</th></tr></thead>
        <tbody>{sources(chosen).slice(0, 10).map(row => <tr key={row.code}><td>{originName(row.code)}</td><td className={styles.number}>{whole.format(row.people)}</td><td className={styles.number}>{percent(share(chosen, row.code))}</td></tr>)}</tbody></table></div>
      <p className={styles.note}>{sources(chosen).length > 10 ? "The ten largest are shown. All are in the download. " : ""}<a href={chosen.page}>See the page scan</a> · <a href={links[chosen.fips]}>Open the county page</a></p>
    </section>}
    <details><summary className={styles.status}>All {COUNTED.length} counties</summary><div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">County</th><th scope="col">{leading ? "Most common origin" : originName(view)}</th><th scope="col" className={styles.number}>People in table</th></tr></thead>
      <tbody>{(leading ? COUNTED : ranked.map(row => row.county)).map(county => <tr key={county.name}><td>{county.name}</td><td>{text(county)}</td><td className={styles.number}>{whole.format(county.counted)}</td></tr>)}</tbody>
    </table></div></details>
  </>;
}
