"use client";
// How a map guide opens: its map of Kansas, one sentence for the chosen county, the county list and the big map.
import type { ReactNode } from "react";
import { useState } from "react";
import { keepInAddress } from "../kept-in-address";
import { CountyMap, type MapCounty } from "../labs/county-map";
import { LabControls, LabOpening, LabPicture, LabSay } from "../labs/lab-frame.jsx";
import places from "./historic-places/historic-places.module.css";
import styles from "./county-guide.module.css";

export type GuideCounty = Readonly<{ fips: string; slug: string; name: string; /** The big map, over this county. */ map: string }>;
export type GuideFrame = Readonly<{ shapes: MapCounty[]; width: number; height: number; counties: readonly GuideCounty[]; /** The big map of all of Kansas. */ big: string; /** The county in the address. */ start: string | null }>;

export function CountyGuide({ frame: { shapes, width, height, counties, big, start }, question, note, label, order, art, tell, say, children }: { frame: GuideFrame; question: string; note: ReactNode; label: string; /** Where the arrow keys go, first to last. */ order: string[]; art: ReactNode; tell: (fips: string) => string; /** One sentence for the county, or for Kansas. */ say: (county: GuideCounty | null) => ReactNode; children?: (county: GuideCounty | null) => ReactNode }) {
  const [slug, setSlug] = useState(start), county = counties.find(item => item.slug === slug) ?? null;
  const choose = (next: string | null) => { setSlug(next); keepInAddress("county", next); };
  return <>
    <LabOpening question={question}>
      <LabPicture kansas note={note}>
        <CountyMap counties={shapes} width={width} height={height} order={order} picked={county?.fips ?? null} label={label} color={() => null} tell={tell} onPick={fips => choose(counties.find(item => item.fips === fips)!.slug)} art={<g className={styles.art}>{art}</g>} />
      </LabPicture>
      <LabSay>{say(county)}</LabSay>
      <LabControls><label>County<select value={county?.slug ?? ""} onChange={event => choose(event.target.value || null)}><option value="">All of Kansas</option>{counties.map(item => <option key={item.fips} value={item.slug}>{item.name}</option>)}</select></label>
        <a className={places.open} href={county?.map ?? big}>Open the big map</a></LabControls>
    </LabOpening>
    {children?.(county)}
  </>;
}

/** What the marks on the map are: a dot or a patch, and its words. */
export const Marks = ({ items }: { items: readonly (readonly [string, string, "dot" | "patch"])[] }) => <span className={styles.marks}>{items.map(([color, words, shape]) => <span key={words}><i data-shape={shape} style={{ background: color }} aria-hidden="true" />{words}</span>)}</span>;
