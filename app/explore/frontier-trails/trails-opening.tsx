"use client";
// The trails the National Park Service draws across Kansas. A touch picks the nearest one, and the arrow keys walk them.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { oneOf, useKept } from "../../kept-in-address";
import { NO_COLOR, type MapCounty } from "../../labs/county-map";
import map from "../../labs/county-map.module.css";
import { LabControls, LabOpening, LabPart, LabPicture, LabSay } from "../../labs/lab-frame.jsx";
import { dateAfterKey } from "../../labs/rows-over-time-model.mjs";
import places from "../historic-places/historic-places.module.css";
import { TOWN_SIDE, TRAILS, WIDE_ONLY, trailsNear, type Trail } from "./trails";
import styles from "./trails.module.css";

export function TrailsOpening({ shapes, width, height, trails, towns, links, big }: { shapes: MapCounty[]; width: number; height: number; trails: readonly Trail[]; towns: readonly { name: string; at: [number, number] }[]; /** Each county's page. */ links: Readonly<Record<string, string>>; big: string }) {
  const [id, setId] = useKept<string | null>("trail", null, oneOf(trails.map(trail => trail.id))), [over, setOver] = useState<string | null>(null), box = useRef<HTMLDivElement>(null), [scale, setScale] = useState(1);
  useEffect(() => { const watch = new ResizeObserver(([entry]) => setScale(Math.max(.2, Math.min(entry.contentRect.width / width, entry.contentRect.height / height)))); watch.observe(box.current!); return () => watch.disconnect(); }, [width, height]);
  const chosen = trails.find(trail => trail.id === id) ?? null, here = trails.find(trail => trail.id === over) ?? chosen, crossed = new Set(here?.counties), names = new Map(shapes.map(shape => [shape.fips, shape.name.replace(/ County$/, "")]));
  const tell = here ? `${TRAILS[here.id].name}: ${here.counties.length} counties` : `${trails.length} trails, each where the Park Service draws it`;
  const keys = (event: KeyboardEvent) => { const next = dateAfterKey(event.key, chosen ? trails.indexOf(chosen) : -1, trails.length); if (next === null) return; event.preventDefault(); setOver(null); setId(trails[next].id); };
  // Where trails share a path, the chosen one answers the mouse, and each further tap goes on to the next of them.
  const near = (event: MouseEvent<SVGSVGElement>) => { const at = event.currentTarget.getScreenCTM(); if (!at) return []; const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(at.inverse()); return trailsNear(trails, [x, y], 13 / scale, 3 / scale); };
  const under = (event: MouseEvent<SVGSVGElement>) => { const found = near(event); return id && found.includes(id) ? id : found[0] ?? null; }, next = (event: MouseEvent<SVGSVGElement>) => { const found = near(event); return found[(found.indexOf(id ?? "") + 1) % found.length] ?? null; };
  const small = scale < .5;
  return <>
    <LabOpening question="Where did the old trails cross Kansas?">
      <LabPicture kansas note={<span className={styles.key}><span><i />Trail named by Congress</span><span><i data-cattle />Cattle trail</span></span>}>
        <div className={map.opening}>
          <p className={map.read} aria-hidden="true">{tell}</p>
          <div ref={box} className={map.board} role="slider" tabIndex={0} aria-label="Trails across Kansas" aria-valuemin={0} aria-valuemax={trails.length} aria-valuenow={chosen ? trails.indexOf(chosen) + 1 : 0} aria-valuetext={tell} onKeyDown={keys}>
            <svg className={`${map.map} ${styles.land}`} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" onPointerMove={event => { if (event.pointerType === "mouse") setOver(under(event)); }} onPointerLeave={() => setOver(null)} onClick={event => { const found = next(event); setOver(null); setId(found); }} data-over={over ? true : undefined}>
              {shapes.map(shape => <path key={shape.fips} d={shape.path} className={styles.county} fill={crossed.has(shape.fips) ? "#2f4a63" : NO_COLOR} />)}
              {[...trails].sort((a, b) => Number(a === here) - Number(b === here)).map(trail => <path key={trail.id} d={trail.path} className={styles.trail} data-cattle={trail.cattle || undefined} data-here={trail === here || undefined} data-quiet={here && trail !== here || undefined} />)}
              {towns.filter(town => !small || (here ? TRAILS[here.id].towns.includes(town.name) : !WIDE_ONLY.has(town.name))).map(({ name, at: [x, y] }) => { const side = TOWN_SIDE[name]; return <g key={name} className={styles.town}><circle cx={x} cy={y} r={3.5 / scale} /><text x={side === "right" ? x + 8 / scale : x} y={y + (side === "right" ? 4 : side === "above" ? -8 : 15) / scale} data-side={side} fontSize={12.5 / scale} strokeWidth={4 / scale}>{name}</text></g>; })}
              {trails.filter(trail => here ? trail === here : !small || TRAILS[trail.id].first).map(trail => { const [x, y] = TRAILS[trail.id].label.at; return <text key={trail.id} className={styles.name} data-here={trail === here || undefined} x={x} y={y} fontSize={(here ? 15 : 13) / scale} strokeWidth={4.5 / scale}>{TRAILS[trail.id].brief}</text>; })}
            </svg>
          </div>
        </div>
      </LabPicture>
      <LabSay>{chosen ? <>{TRAILS[chosen.id].say} On this map the <strong>{TRAILS[chosen.id].name}</strong> runs through <strong>{chosen.counties.length} counties</strong> of today.</> : <>Traders, emigrants, mail riders and cattle drives crossed Kansas on <strong>six mapped trails</strong>. Choose one to follow it.</>}</LabSay>
      <LabControls><label>Trail<select value={chosen?.id ?? ""} onChange={event => setId(event.target.value || null)}><option value="">All six</option>{trails.map(trail => <option key={trail.id} value={trail.id}>{TRAILS[trail.id].name}</option>)}</select></label>
        <a className={places.open} href={big}>Open the big map</a></LabControls>
    </LabOpening>
    <LabPart title={chosen ? `Counties on the ${TRAILS[chosen.id].name}` : "Counties on each trail"} hint={chosen ? `${chosen.counties.length} counties` : "Today’s counties"}>
      <dl id="trail-counties" className={styles.counties}>{(chosen ? [chosen] : trails).map(trail => <div key={trail.id}><dt>{TRAILS[trail.id].name}</dt><dd>{trail.counties.map(fips => <a key={fips} href={links[fips]}>{names.get(fips)}</a>)}</dd></div>)}</dl>
    </LabPart>
  </>;
}
