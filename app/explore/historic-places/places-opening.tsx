"use client";
// Where the listed old places of Kansas stand, one dot for each, and the list for one county.
import { useEffect, useMemo, useRef, useState } from "react";
import { keepInAddress } from "../../kept-in-address";
import { CountyMap, type MapCounty } from "../../labs/county-map";
import { LabControls, LabOpening, LabPart, LabPicture, LabSay } from "../../labs/lab-frame.jsx";
import styles from "./historic-places.module.css";

export type Place = Readonly<{ name: string; kind: string; city: string | null; county: string; listed: string | null; landmark?: boolean; record?: string }>;
export type PlaceCounty = Readonly<{ fips: string; slug: string; name: string; count: number; /** The first one listed. */ first: Readonly<{ name: string; city: string | null; year: string }> | null; /** The big map, over this county. */ map: string }>;
const counted = (count: number) => count === 0 ? "no listed places" : count === 1 ? "1 listed place" : `${count} listed places`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const when = (listed: string | null) => { if (!listed) return "Date not given"; const [year, month] = listed.split("-"); return `Listed ${month ? `${MONTHS[Number(month) - 1]} ` : ""}${year}`; };

/** The whole list is only fetched when someone opens it. */
function PlaceList({ county }: { county: PlaceCounty }) {
  const [places, setPlaces] = useState<readonly Place[] | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let gone = false;
    import("./places.generated.json").then(file => { if (!gone) { setFailed(false); setPlaces(file.default.places as unknown as Place[]); } }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [attempt]);
  if (failed) return <p>The list did not load. <button type="button" onClick={() => setAttempt(count => count + 1)}>Try again</button></p>;
  if (!places) return <p role="status">Loading…</p>;
  const here = places.filter(place => place.county === county.fips);
  return here.length ? <ul className={styles.places}>{here.map((place, at) => <li key={at}><strong>{place.record ? <a href={place.record}>{place.name}</a> : place.name}</strong><span>{[place.city, when(place.listed), place.landmark && "National Historic Landmark"].filter(Boolean).join(" · ")}</span></li>)}</ul>
    : <p>No place in {county.name} is on the public list used here.</p>;
}

export function PlacesOpening({ shapes, width, height, counties, dots, total, start }: { shapes: MapCounty[]; width: number; height: number; counties: readonly PlaceCounty[]; /** Every place as one path of round dots. */ dots: string; total: number; /** The county in the address. */ start: string | null }) {
  const [slug, setSlug] = useState(start), [open, setOpen] = useState(false), byFips = useMemo(() => new Map(counties.map(item => [item.fips, item])), [counties]);
  // For a link to the list, a browser opens the part by itself, sometimes before this page can hear it.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { const frame = requestAnimationFrame(() => { if (list.current?.closest("details")?.open) setOpen(true); }); return () => cancelAnimationFrame(frame); }, []);
  const order = useMemo(() => [...counties].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map(item => item.fips), [counties]);
  const county = counties.find(item => item.slug === slug) ?? null, shown = county ?? byFips.get(order[0])!, { count, first } = shown;
  const choose = (next: string | null) => { setSlug(next); keepInAddress("county", next); };
  return <>
    <LabOpening question="Which old places are near you?">
      <LabPicture kansas note="One dot is one building, bridge or district on the National Register.">
        <CountyMap counties={shapes} width={width} height={height} order={order} picked={county?.fips ?? null} label="Kansas counties, from the most listed places to the fewest"
          color={() => "#26384a"} tell={fips => `${byFips.get(fips)!.name}: ${counted(byFips.get(fips)!.count)}`} onPick={fips => choose(byFips.get(fips)!.slug)} dots={dots} />
      </LabPicture>
      <LabSay>{!county ? <>Kansas has <strong>{total.toLocaleString("en-US")} listed places</strong>. {shown.name} has the most, with {count}.</>
        : !first ? <>{county.name} has <strong>no listed places</strong> on the public list.</>
        : <>{county.name} has <strong>{counted(count)}</strong>. {count === 1 ? "It is" : "The first listed was"} {first.name}{first.city && ` in ${first.city}`}{count === 1 ? ", listed in " : ", in "}{first.year}.</>}</LabSay>
      <LabControls><label>County<select value={county?.slug ?? ""} onChange={event => choose(event.target.value || null)}><option value="">All of Kansas</option>{[...counties].sort((a, b) => a.name.localeCompare(b.name)).map(item => <option key={item.fips} value={item.slug}>{item.name}</option>)}</select></label>
        <a className={styles.open} href={shown.map}>Open the big map</a></LabControls>
    </LabOpening>
    <LabPart title={`The places in ${shown.name}`} hint={counted(count)} onToggle={setOpen}><div ref={list} id="county-places">{open && <PlaceList county={shown} />}</div></LabPart>
  </>;
}
