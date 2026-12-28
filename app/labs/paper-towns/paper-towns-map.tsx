"use client";
import { useState } from "react";
import { oneOf, useKept } from "../../kept-in-address";
import { hoverAt, type Hover } from "../history-timelines/pointer";
import styles from "../history-timelines/timelines.module.css";
import { CLASS_LABELS, KINDS, NONE, OFFICE_CHECKS, officeText, RAMP, select, shadeClass, yearText, type Evidence, type OfficeCheck } from "./paper-towns-model";

type County = { fips: string; name: string; path: string; href: string };
const NO_COUNTY = "none";

export function PaperTownsMap({ counties, width, height }: { counties: County[]; width: number; height: number }) {
  const [kind, setKind] = useKept<Evidence | "all">("kind", "all", oneOf(Object.keys(KINDS) as Evidence[]));
  const [office, setOffice] = useKept<OfficeCheck | "all">("office", "all", oneOf(Object.keys(OFFICE_CHECKS) as OfficeCheck[]));
  const [picked, setPicked] = useKept<string | null>("county", null, oneOf([...counties.map(county => county.fips), NO_COUNTY]));
  const [hover, setHover] = useState<Hover | null>(null);
  const byFips = new Map(counties.map(county => [county.fips, county]));
  const count = (fips: string) => select(kind, fips, office).length, listed = select(kind, picked === NO_COUNTY ? "" : picked, office), chosen = picked ? byFips.get(picked) : undefined, hovered = hover ? byFips.get(hover.id) : undefined;
  const say = (total: number) => `${total} ${total === 1 ? "town" : "towns"}`;

  return <div className={styles.stage}>
    <div className={styles.row}>
      <label className={styles.field}>Show<select aria-label="Kind of town" value={kind} onChange={event => setKind(event.target.value as Evidence | "all")}><option value="all">All three kinds</option>{(Object.keys(KINDS) as Evidence[]).map(id => <option key={id} value={id}>{KINDS[id].label}</option>)}</select></label>
      <label className={styles.field}>Post office<select aria-label="Post office" value={office} onChange={event => setOffice(event.target.value as OfficeCheck | "all")}><option value="all">Any</option>{(Object.keys(OFFICE_CHECKS) as OfficeCheck[]).map(id => <option key={id} value={id}>{OFFICE_CHECKS[id].label}</option>)}</select></label>
      <label className={styles.field}>County<select aria-label="County" value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">All, or click the map</option>{counties.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}<option value={NO_COUNTY}>County not known</option></select></label>
    </div>
    {kind !== "all" && <p className={styles.note}>{KINDS[kind].about}</p>}
    {office !== "all" && <p className={styles.note}>{OFFICE_CHECKS[office].about}</p>}
    <div className={styles.wrap}>
      <svg className={styles.map} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Kansas counties by number of listed town sites. The list below names every one." onPointerLeave={() => setHover(null)}>
        {counties.map(county => {
          const shade = shadeClass(count(county.fips));
          return <path key={county.fips} d={county.path} className={styles.county} fill={shade === null ? NONE : RAMP[shade]} data-county={county.fips} onPointerMove={event => setHover(hoverAt(county.fips, event))} onClick={() => setPicked(picked === county.fips ? null : county.fips)} />;
        })}
        {chosen && <path d={chosen.path} className={styles.picked} />}
      </svg>
      {hover && hovered && <div className={`${styles.tip} ${hover.left ? styles.tipLeft : ""}`} style={{ left: hover.x, top: hover.y }}><strong>{hovered.name}</strong><span>{say(count(hovered.fips))}</span></div>}
    </div>
    <ul className={styles.legend} aria-label="Towns in the county">{RAMP.map((color, i) => <li key={color}><i style={{ background: color }} aria-hidden="true" />{CLASS_LABELS[i]}</li>)}<li><i style={{ background: NONE }} aria-hidden="true" />None listed</li></ul>
    <section aria-label="Towns">
      <h2 className={styles.heading}>{chosen ? chosen.name : picked === NO_COUNTY ? "County not known" : "All of Kansas"}</h2>
      <p className={styles.status} role="status"><strong>{say(listed.length)}</strong>{chosen && <> · <a href={chosen.href}>Open the county page</a></>}</p>
      {listed.length > 0 && <div className={styles.scroll} role="group" tabIndex={0} aria-label="List of places"><table className={styles.table}>
        <thead><tr><th scope="col">Town</th>{!chosen && <th scope="col">County</th>}<th scope="col">Kind</th><th scope="col" style={{ minWidth: "11rem" }}>Post office</th><th scope="col" style={{ minWidth: "16rem" }}>What the 1912 list says</th></tr></thead>
        <tbody>{listed.map(town => <tr key={`${town.name}-${town.counties.join("-")}`}>
          <td>{town.name}</td>{!chosen && <td>{town.counties.length ? town.counties.map(fips => byFips.get(fips)!.name.replace(/ County$/, "")).join(" or ") : "Not known"}</td>}<td>{KINDS[town.evidence].label}</td><td>{officeText(town)}</td>
          <td>{[yearText(town), town.note, town.postOffice, town.gnis ? "A place of this name is on the federal place-name list" : ""].filter(Boolean).join(". ")}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}
