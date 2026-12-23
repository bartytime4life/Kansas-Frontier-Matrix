"use client";

import { useId, useState } from "react";
import { displacement, motionArrow, projectScene, rotationColumn } from "../hazard-geometry";
import { STORM_RADARS, type StormFrame } from "../nexrad-storms";

/** A single radar at a time. Do not register different stations' height datums
 * onto a common terrain surface or infer echo volumes from the base image. */
export function StormGeometry({ frame }: { frame: StormFrame }) {
  const arrowId = useId().replace(/:/g, "");
  const [site, setSite] = useState("");
  const [yaw, setYaw] = useState(20);
  const [elevation, setElevation] = useState(28);
  const [gain, setGain] = useState(5);
  const [pick, setPick] = useState("");
  const points = frame.data.features.flatMap(f => {
    const p = f.properties;
    if (f.geometry?.type !== "Point" || !p || (p.kind !== "cell" && p.kind !== "rotation")) return [];
    const station = STORM_RADARS.find(s => s.site === p.radar);
    if (!station) return [];
    const [lon, lat] = f.geometry.coordinates;
    const v = displacement([station.lon, station.lat], [lon, lat]);
    if (!v) return [];
    const angle = (v.bearing ?? 0) * Math.PI / 180;
    return [{ station, east: v.km * Math.sin(angle), north: v.km * Math.cos(angle), distance: v.km,
      column: p.kind === "rotation" ? rotationColumn(p.baseKft, p.depthKft) : null,
      arrow: p.kind === "cell" ? motionArrow(p.towardDeg, p.speedMph) : null,
      info: p, key: [p.radar, p.kind, p.volumeTime, p.stormId, lon, lat].join("/") }];
  });
  const active = site || points.find(x => x.column)?.station.site || points[0]?.station.site;
  const rows = points.filter(x => x.station.site === active);
  const selected = rows.find(x => x.key === pick) ?? rows.find(x => x.column) ?? rows[0];
  const extent = rows.reduce((r, x) => Math.max(r, x.distance + Math.hypot(x.arrow?.east ?? 0, x.arrow?.north ?? 0),
    Math.hypot(x.distance, gain * (x.column?.top ?? 0))), 100);
  const project = (x: number, y: number, z = 0) => {
    const p = projectScene(x, y, z, yaw, elevation, gain);
    return { x: 180 + p.x * 145 / extent, y: 165 + p.y * 145 / extent, depth: p.depth };
  };
  const north = project(0, extent);
  return <details>
    <summary>Explore radar detections in 3D</summary>
    <p>Level III · one station · {frame.time} · external context</p>
    <label>Station <select value={active ?? ""} onChange={e => { setSite(e.target.value); setPick(""); }}>
      {!active && <option value="">No station</option>}
      {STORM_RADARS.map(s => <option key={s.site} value={s.site}>{s.site} · {s.name}</option>)}
    </select></label>
    {!selected ? <p>No displayed detections here in this frame. Check scan availability below.</p> : <>
      <svg viewBox="0 0 360 330" role="img" aria-label="Radar-relative rotation heights and cell motion vectors" style={{ width: "100%", background: "#061521", touchAction: "pan-y", borderRadius: 10 }}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setYaw(value => (value + Math.round(e.movementX) % 360 + 360) % 360);
        }}>
        <defs><marker id={arrowId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#92f3ee" /></marker></defs>
        {[50, 100, 150, 200, 250, 300].filter(r => r <= extent).map(r => <ellipse key={r} cx="180" cy="165" rx={145*r/extent} ry={145*r/extent*Math.sin(elevation*Math.PI/180)} fill="none" stroke="#31536a" />)}
        <line x1="180" y1="165" x2={north.x} y2={north.y} stroke="#7397ac" strokeDasharray="4 4" />
        <text x={north.x} y={north.y} fill="#ffffff" textAnchor="middle" fontSize="12">N</text>
        <circle cx="180" cy="165" r="3" fill="#fff" />
        {rows.map(x => ({ ...x, p: project(x.east, x.north) })).sort((a,b) => b.p.depth - a.p.depth).map((x,i) => {
          const bottom = project(x.east, x.north, x.column?.bottom);
          const top = project(x.east, x.north, x.column?.top);
          const tip = project(x.east + (x.arrow?.east ?? 0), x.north + (x.arrow?.north ?? 0));
          return <g key={x.key + i}>
            {x.column && <><line x1={x.p.x} y1={x.p.y} x2={bottom.x} y2={bottom.y} stroke="#bca080" strokeDasharray="2 3" />
              <line x1={bottom.x} y1={bottom.y} x2={top.x} y2={top.y} stroke="#ffa360" strokeWidth="5" strokeLinecap="round" /></>}
            {x.arrow && <line x1={x.p.x} y1={x.p.y} x2={tip.x} y2={tip.y} stroke="#92f3ee" strokeWidth="1.6" markerEnd={`url(#${arrowId})`} />}
            <circle cx={x.p.x} cy={x.p.y} r={selected.key === x.key ? 5 : 2.5} stroke={selected.key === x.key ? "#fff" : "none"} fill={x.info.kind === "rotation" ? "#ffa360" : "#92f3ee"} />
          </g>;
        })}
      </svg>
      <div style={{ display: "grid", gap: 6 }}>
        <label>Rotate {yaw}° <input type="range" min="0" max="359" value={yaw} onChange={e => setYaw(e.target.valueAsNumber)} /></label>
        <label>Elevation {elevation}° <input type="range" min="5" max="90" value={elevation} onChange={e => setElevation(e.target.valueAsNumber)} /></label>
        <label>Vertical scale {gain}× <input type="range" min="1" max="12" value={gain} onChange={e => setGain(e.target.valueAsNumber)} /></label>
        <label>Detection <select style={{maxWidth:"100%"}} value={selected.key} onChange={e => setPick(e.target.value)}>
          {rows.map((x,i) => <option key={x.key+i} value={x.key}>{x.info.kind} {x.info.stormId ?? "—"} · {x.distance.toFixed(1)} km</option>)}
        </select></label>
      </div>
      <p>{selected.info.volumeTime} · {selected.distance.toFixed(1)} km from {active}. {selected.info.kind === "rotation"
        ? `Reported base ${selected.info.baseKft} kft · depth ${selected.info.depthKft} kft. ${selected.column ? "Orange span uses reported heights." : "Exact vertical span unavailable."}`
        : selected.arrow ? `Toward ${selected.info.towardDeg}° at approximately ${selected.info.speedMph} mph.` : "No nonzero motion vector available."}</p>
      <p>50 km rings · cyan arrows show ten minutes of motion at the reported speed and heading, for scale only. Dots mark horizontal locations. Heights retain the product reference. These are detections, not a reflectivity volume, forecast or confirmed tornado.</p>
    </>}
  </details>;
}
