"use client";

// Where the threads come from: all of Kansas or one county. Counties with records of both things are brighter.
import { useEffect, useRef, useState } from "react";
import kansas from "../arrive/kansas.generated.json";
import own from "./loom.module.css";

export function LoomMap({ places, held, pair, onPick, onClose }: { places: readonly { id: string; name: string; both: boolean }[]; held: string; pair: string; onPick: (id: string) => void; onClose: () => void }) {
  const [near, setNear] = useState(held), dialog = useRef<HTMLDialogElement>(null), found = places.find(place => place.id === near)!, by = new Map(places.map(place => [place.id, place.both]));
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={own.map} aria-label="Choose a place" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}><div>
    <h2>{found.name}</h2><p>{found.both ? `Has records of ${pair}.` : `Doesn’t have enough records of ${pair}, so the Loom will offer what it has.`} Touch a county. The brighter ones have both.</p>
    <svg viewBox={`-6 -6 ${kansas.width + 12} ${kansas.height + 12}`} aria-hidden="true">{kansas.counties.map(county => <path key={county.fips} d={county.path} data-has={by.get(county.fips)} data-on={near === "20" || near === county.fips} onClick={() => setNear(county.fips)} />)}</svg>
    <div className={own.choose}><label>Place <select value={near} onChange={event => setNear(event.target.value)}>{places.map(place => <option key={place.id} value={place.id}>{place.id === "20" ? "All of Kansas" : place.name}</option>)}</select></label><button type="button" className={own.use} onClick={() => onPick(near)}>Use this place</button><button type="button" onClick={() => dialog.current?.close()}>Close</button></div>
  </div></dialog>;
}
