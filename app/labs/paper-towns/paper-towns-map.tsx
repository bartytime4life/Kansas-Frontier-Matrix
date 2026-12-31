"use client";
import type { ReactNode } from "react";
import { oneOf, useKept } from "../../kept-in-address";
import { CountyMap, MapKey } from "../county-map";
import look from "../county-map.module.css";
import styles from "../history-timelines/timelines.module.css";
import { LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { KINDS, OFFICE_CHECKS, officeText, RAMP, select, shadeClass, TOWNS, yearText, type Evidence, type OfficeCheck } from "./paper-towns-model";

type County = { fips: string; name: string; path: string; href: string };
const NO_COUNTY = "none";
const say = (total: number) => `${total} ${total === 1 ? "town" : "towns"}`;

export function PaperTownsMap({ counties, width, height, empty, offices, sources, links }: { counties: County[]; width: number; height: number; empty: ReactNode; offices: ReactNode; sources: ReactNode; links: ReactNode }) {
  const [kind, setKind] = useKept<Evidence | "all">("kind", "all", oneOf(Object.keys(KINDS) as Evidence[]));
  const [office, setOffice] = useKept<OfficeCheck | "all">("office", "all", oneOf(Object.keys(OFFICE_CHECKS) as OfficeCheck[]));
  const [picked, setPicked] = useKept<string | null>("county", null, oneOf([...counties.map(county => county.fips), NO_COUNTY]));
  const byFips = new Map(counties.map(county => [county.fips, county])), counts = new Map(counties.map(county => [county.fips, select(kind, county.fips, office).length]));
  const count = (fips: string) => counts.get(fips)!, order = counties.map(county => county.fips).sort((a, b) => count(b) - count(a)), most = byFips.get(order[0])!, tied = order.filter(fips => count(fips) === count(order[0])).length;
  const listed = select(kind, picked === NO_COUNTY ? "" : picked, office), chosen = picked ? byFips.get(picked) : undefined, filtered = kind !== "all" || office !== "all";

  return <div className={look.lab}>
    <LabOpening question="Which Kansas towns never took hold?">
      <LabPicture kansas note={<MapKey title="Numbers are towns in each county." items={[]} />}>
        <CountyMap counties={counties} width={width} height={height} order={order} picked={chosen ? picked : null} label="County. The arrow keys go from the county with the most listed towns to the least." tell={fips => `${byFips.get(fips)!.name}: ${count(fips) ? say(count(fips)) : "none listed"}`} onPick={setPicked}
          color={fips => { const shade = shadeClass(count(fips)); return shade === null ? null : RAMP[shade]; }} mark={fips => count(fips) ? String(count(fips)) : ""} />
      </LabPicture>
      <LabSay>{chosen ? listed.length ? <><strong>{chosen.name}</strong> has {listed.length}: {listed.map(town => town.name).join(", ")}.</> : <>No {filtered ? "matching " : ""}towns are listed in <strong>{chosen.name}</strong>.</>
        : picked === NO_COUNTY ? <>For <strong>{say(listed.length)}</strong>, the 1912 list gives no usable county.</>
        : filtered ? <><strong>{listed.length}</strong> of the {TOWNS.length} towns match.{tied === 1 && count(most.fips) > 0 && ` ${most.name} has the most, ${count(most.fips)}.`}</>
        : <><strong>{TOWNS.length} towns</strong> were planned or legally cancelled, and no later count of people was found. {most.name} has the most, {count(most.fips)}.</>}</LabSay>
      <LabControls>
        <label>County<select aria-label="County" value={picked ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">All of Kansas</option>{counties.map(county => <option key={county.fips} value={county.fips}>{county.name}</option>)}<option value={NO_COUNTY}>County not known</option></select></label>
        <label>Kind of town<select value={kind} onChange={event => setKind(event.target.value as Evidence | "all")}><option value="all">All three kinds</option>{(Object.keys(KINDS) as Evidence[]).map(id => <option key={id} value={id}>{KINDS[id].label}</option>)}</select></label>
      </LabControls>
      <LabMore>
        <label>Post office<select value={office} onChange={event => setOffice(event.target.value as OfficeCheck | "all")}><option value="all">Any</option>{(Object.keys(OFFICE_CHECKS) as OfficeCheck[]).map(id => <option key={id} value={id}>{OFFICE_CHECKS[id].label}</option>)}</select></label>
        <p className={styles.note}>{office === "all" ? "Mail is good evidence that people were there." : OFFICE_CHECKS[office].about}</p>
      </LabMore>
    </LabOpening>

    <LabPart title="The towns" hint={`${say(listed.length)}${chosen ? ` in ${chosen.name}` : ""}`}><section id="paper-town-list" className={look.part}>
      {kind !== "all" && <p className={styles.note}>{KINDS[kind].about}</p>}
      {listed.length > 0 ? <div className={styles.scroll} role="group" tabIndex={0} aria-label="List of places"><table className={styles.table}>
        <thead><tr><th scope="col">Town</th>{!chosen && <th scope="col">County</th>}<th scope="col">Kind</th><th scope="col" style={{ minWidth: "11rem" }}>Post office</th><th scope="col" style={{ minWidth: "16rem" }}>What the 1912 list says</th></tr></thead>
        <tbody>{listed.map(town => <tr key={`${town.name}-${town.counties.join("-")}`}>
          <td>{town.name}</td>{!chosen && <td>{town.counties.length ? town.counties.map(fips => byFips.get(fips)!.name.replace(/ County$/, "")).join(" or ") : "Not known"}</td>}<td>{KINDS[town.evidence].label}</td><td>{officeText(town)}</td>
          <td>{[yearText(town), town.note, town.postOffice, town.gnis ? "A place of this name is on the federal place-name list" : ""].filter(Boolean).join(". ")}</td>
        </tr>)}</tbody>
      </table></div> : <p className={styles.status}>No towns match.</p>}
    </section></LabPart>
    <LabPart title="Was every one of these empty?" hint="No"><section id="paper-town-empty" className={look.words}>{empty}</section></LabPart>
    <LabPart title="Did they have a post office?" hint="About half did"><section id="paper-town-mail" className={look.words}>{offices}</section></LabPart>
    <LabPart title="Sources and method"><section id="paper-town-sources" className={look.words}>{sources}</section></LabPart>
    <LabEnd>{links}{chosen && <a href={chosen.href}>Open {chosen.name}</a>}</LabEnd>
  </div>;
}
