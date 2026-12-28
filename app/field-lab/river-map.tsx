"use client";

// Every river gauge with 30 full years or more, on one map. Touch near one, or pick it from the list by county.
import { useEffect, useMemo, useRef, useState } from "react";
import kansas from "../arrive/kansas.generated.json";
import records from "../light-table/records.generated.json";
import type { Gauge } from "./river-model";
import own from "./river.module.css";

export function RiverMap({ gauges, held, onPick, onClose }: { gauges: readonly Gauge[]; held: string; onPick: (id: string) => void; onClose: () => void }) {
  const [near, setNear] = useState(held), [streams, setStreams] = useState(""), dialog = useRef<HTMLDialogElement>(null), found = gauges.find(gauge => gauge.id === near)!, land = useMemo(() => kansas.counties.map(county => county.path).join(""), []);
  const counties = useMemo(() => Object.entries(Object.groupBy(gauges, gauge => gauge.county)).sort(([a], [b]) => a.localeCompare(b)), [gauges]);
  useEffect(() => { dialog.current?.showModal(); let gone = false; const { at } = kansas; void fetch(records.hrefs.rivers).then(response => response.json()).then((file: { rivers: { lines: [number, number][][] }[] }) => { if (!gone) setStreams(file.rivers.flatMap(river => river.lines).map(line => `M${line.map(([lon, lat]) => `${(at.x + (lon - at.lon) * at.perLon).toFixed(1)} ${(at.y + (at.lat - lat) * at.perLat).toFixed(1)}`).join("L")}`).join("")); }).catch(() => { /* The gauges can be picked without the rivers drawn. */ }); return () => { gone = true; }; }, []);
  const touch = (event: React.PointerEvent<SVGSVGElement>) => { const box = event.currentTarget.getBoundingClientRect(), scale = kansas.width / box.width, x = (event.clientX - box.left) * scale, y = (event.clientY - box.top) * scale; setNear(gauges.reduce((best, gauge) => Math.hypot(gauge.x - x, gauge.y - y) < Math.hypot(best.x - x, best.y - y) ? gauge : best).id); };
  return <dialog ref={dialog} className={own.map} aria-label="Choose a river gauge" onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}><div>
    <h2>{found.river} {found.where}</h2><p>{found.county} County. Touch the map to find a gauge near you.</p>
    <svg viewBox={`-6 -6 ${kansas.width + 12} ${kansas.height + 12}`} aria-hidden="true" onPointerDown={touch} onPointerMove={event => { if (event.buttons) touch(event); }}><path d={land} className={own.land} /><path d={streams} className={own.streams} />{gauges.map(gauge => <circle key={gauge.id} cx={gauge.x} cy={gauge.y} r={gauge.id === near ? 14 : 6.5} data-on={gauge.id === near} />)}</svg>
    <div className={own.choose}><label>By county <select value={near} onChange={event => setNear(event.target.value)}>{counties.map(([county, list]) => <optgroup key={county} label={`${county} County`}>{list!.map(gauge => <option key={gauge.id} value={gauge.id}>{gauge.river} {gauge.where}</option>)}</optgroup>)}</select></label><button type="button" className={own.use} onClick={() => onPick(near)}>Use this river</button><button type="button" onClick={() => dialog.current?.close()}>Close</button></div>
  </div></dialog>;
}
