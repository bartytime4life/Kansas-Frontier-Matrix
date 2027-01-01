"use client";
// Walk-in hunting tracts as dots and public wildlife areas as their own shapes, and what one county has.
import { LabPart } from "../../labs/lab-frame.jsx";
import { CountyGuide, Marks, type GuideFrame } from "../county-guide";
import styles from "../county-guide.module.css";

export type WildlifeCounty = Readonly<{ tracts: number; acres: number; archery: number; areas: readonly Readonly<{ name: string; hunting: "yes" | "no" | "part" | null; rules: readonly string[] }>[] }>;
const number = (value: number) => value.toLocaleString("en-US"), some = (count: number, one: string, many: string) => count === 0 ? `no ${many}` : `${number(count)} ${count === 1 ? one : many}`;
const HUNTING = { yes: "Hunting recorded as allowed", no: "Hunting recorded as not allowed", part: "Hunting differs from one part to another" };

export function WildlifeOpening({ frame, tracts, acres, areas, figures }: { frame: GuideFrame; tracts: number; acres: number; areas: number; figures: Readonly<Record<string, WildlifeCounty>> }) {
  const order = Object.keys(figures).sort((a, b) => figures[b].tracts - figures[a].tracts || a.localeCompare(b)), names = new Map(frame.counties.map(county => [county.fips, county.name]));
  return <CountyGuide frame={frame} question="Where can the public hunt?" label="Kansas counties, from the most walk-in tracts to the fewest" order={order} tell={fips => `${names.get(fips)}: ${some(figures[fips].tracts, "walk-in tract", "walk-in tracts")}, ${some(figures[fips].areas.length, "area", "areas")}`}
    note={<Marks items={[["#f0c25c", "Walk-in hunting tract", "dot"], ["#3fae7c", "Public wildlife area", "patch"]]} />} art={<image href="/explore/wildlife.svg" width={frame.width} height={frame.height} />}
    say={county => { const own = county && figures[county.fips]; return <>{own ? <>{county.name} has <strong>{some(own.tracts, "walk-in tract", "walk-in tracts")}</strong>{own.tracts > 0 && <> on about {number(own.acres)} acres</>} and <strong>{some(own.areas.length, "wildlife area", "wildlife areas")}</strong>.</> : <>Kansas has <strong>{number(tracts)} walk-in tracts</strong> on about {number(Math.round(acres / 1000) * 1000)} acres, and <strong>{number(areas)} wildlife areas</strong>.</>} Walk-in land is private and opens only in its season.</>; }}>
    {county => { const own = county && figures[county.fips]; return <>
      <LabPart title={county ? `Wildlife areas in ${county.name}` : "Wildlife areas by county"} hint={own ? some(own.areas.length, "area", "areas") : "Choose a county first"}><div id="wildlife-areas">{!own ? <p>Choose a county on the map or in the list, and its wildlife areas are named here.</p>
        : own.areas.length ? <ul className={styles.list}>{own.areas.map(area => <li key={area.name}><strong>{area.name}</strong><span>{area.hunting ? HUNTING[area.hunting] : "Hunting not stated in the record"}{area.rules.length > 0 && `. The record adds: ${area.rules.join("; ")}`}.</span></li>)}</ul> : <p>The public list used here shows no wildlife area in {county.name}.</p>}</div></LabPart>
      <LabPart title="Before you go" hint="Rules, seasons and whose land it is"><div id="before-you-go" className={styles.words}>
        <p><strong>Walk-in land is private.</strong> Its owner has enrolled it so the public may hunt there on foot during the posted season. Without a walk-in sign it is not open, and anything but hunting needs the owner&rsquo;s permission.</p>
        {own ? own.archery > 0 && <p>{own.archery === own.tracts ? "All" : number(own.archery)} of the walk-in tracts in {county.name} {own.archery === 1 ? "is" : "are"} for archery only.</p> : null}
        <p><strong>Wildlife areas have their own rules.</strong> Some are refuges, some allow archery only, and some close for part of the year.</p>
        <p>You still need the right license. Read the signs at the gate, and check the state wildlife department&rsquo;s <a href="https://ksoutdoors.gov/Hunting/Where-to-Hunt-in-Kansas">current atlas</a> and <a href="https://ksoutdoors.gov/Services/Private-Landowner-Assistance/Wildlife-Biologists/Walk-in-Hunting-Access-Program/WIHA-Area-Rules">walk-in rules</a> before you go. This map can be out of date.</p>
      </div></LabPart></>; }}
  </CountyGuide>;
}
